// Путь игрока: ник -> создать комнату или войти по ссылке -> лобби -> игра -> лобби.
import { parseRoomCode, randomCode, readLobby } from './online/lobby.js';
import { createOnlineGame } from './onlineGame.js';
import { showNickScreen } from './ui/nickScreen.js';
import { createLobbyScreen } from './ui/lobbyScreen.js';

const NICK_KEY = 'guess-anime.nick';
const PLAYER_KEY = 'guess-anime.player';
const ROOM_KEY = 'guess-anime.room';

// onSolo - игрок выбрал игру на одном компьютере.
export function startOnlineFlow(root, { rules, animeList, onSolo }) {
  // Ник общий для всего браузера, а номер игрока у каждой вкладки свой:
  // так в двух вкладках можно проверить игру вдвоём. F5 номер не меняет.
  const playerId = readStorage(sessionStorage, PLAYER_KEY) ?? randomCode(20);
  writeStorage(sessionStorage, PLAYER_KEY, playerId);
  const getNick = () => readStorage(localStorage, NICK_KEY) ?? '';

  const params = new URLSearchParams(location.search);
  const code = parseRoomCode(params.get('room'));
  if (code && readStorage(sessionStorage, ROOM_KEY) === code && getNick()) {
    // Страницу обновили: сразу возвращаемся в ту же комнату.
    root.textContent = 'Возвращаемся в комнату…';
    enter(code, getNick()).catch((error) => showJoin(code, error.message));
  } else if (code) {
    showJoin(code);
  } else {
    showHome(params.has('room') ? 'Ссылка на комнату неправильная. Попросите прислать её ещё раз.' : '');
  }

  function showHome(problem) {
    setAddress(null);
    showNickScreen(root, {
      title: 'Угадай аниме по персонажам',
      hint: 'Придумайте ник, создайте комнату и отправьте ссылку друзьям.',
      nick: getNick(),
      buttonText: 'Создать комнату',
      problem,
      onSubmit: async (nick) => {
        const { createRoom } = await import('./online/firebase.js');
        await enter(await createRoom({ totalRounds: rules.defaultRounds }), nick);
      },
      extraButtons: [{ text: 'Играть одному', onClick: onSolo }],
    });
  }

  function showJoin(roomCode, problem) {
    showNickScreen(root, {
      title: 'Вас позвали в игру',
      hint: 'Введите ник, под которым вас увидят остальные.',
      nick: getNick(),
      buttonText: 'Войти в комнату',
      problem,
      onSubmit: (nick) => enter(roomCode, nick),
      extraButtons: [{ text: 'На главную', onClick: () => showHome() }],
    });
  }

  async function enter(roomCode, nick) {
    let render = null; // null, пока вместо лобби открыт другой экран
    let state = { lobby: readLobby(null, rules.defaultRounds), isConnected: true, isStarting: false, problem: '' };
    let roomData = null;
    let online = null; // игра по сети, появляется сразу после входа
    const show = (changes) => {
      state = { ...state, ...changes };
      render?.(state);
    };

    const { enterRoom } = await import('./online/firebase.js');
    const room = await enterRoom({
      code: roomCode,
      playerId,
      nick,
      onRoom: (data, isConnected) => {
        roomData = data;
        show({ lobby: readLobby(data, rules.defaultRounds), isConnected });
        online?.update(data);
      },
      onKicked: (text) => {
        render = null;
        online?.stop();
        forgetRoom();
        showJoin(roomCode, text);
      },
    });
    writeStorage(localStorage, NICK_KEY, nick);
    writeStorage(sessionStorage, ROOM_KEY, roomCode);
    setAddress(roomCode);
    showLobby();
    online = createOnlineGame(root, {
      rules,
      animeList,
      playerId,
      connection: room,
      onOpen: () => {
        render = null;
        // К следующей игре нужно снова нажать «Готов».
        room.setReady(false).catch(console.error);
      },
      onClose: showLobby,
      onError: (error) => show({ problem: error.message }),
    });
    if (roomData) online.update(roomData);

    // Ошибку показываем прямо в лобби.
    function run(action) {
      show({ problem: '' });
      action.catch((error) => show({ problem: error.message }));
    }

    async function startGame() {
      show({ problem: '', isStarting: true });
      try {
        await online.start(state.lobby);
      } catch (error) {
        show({ problem: error.message });
      } finally {
        show({ isStarting: false });
      }
    }

    function showLobby() {
      render = createLobbyScreen(root, {
        rules,
        link: roomLink(roomCode),
        playerId,
        onStart: startGame,
        onReady: (ready) => run(room.setReady(ready)),
        onTotalRounds: (totalRounds) => run(room.setTotalRounds(totalRounds)),
        onRename: showRename,
        onLeave: () => {
          render = null;
          online.stop();
          forgetRoom();
          room.leave().catch(console.error);
          showHome();
        },
      });
      render(state);
    }

    function showRename() {
      render = null;
      showNickScreen(root, {
        title: 'Сменить ник',
        hint: 'Вы остаётесь в комнате.',
        nick: getNick(),
        buttonText: 'Сохранить',
        onSubmit: async (newNick) => {
          await room.rename(newNick);
          writeStorage(localStorage, NICK_KEY, newNick);
          if (!online.isOpen()) showLobby(); // пока меняли ник, могла начаться игра
        },
        extraButtons: [{ text: 'Отмена', onClick: showLobby }],
      });
    }
  }
}

function forgetRoom() {
  writeStorage(sessionStorage, ROOM_KEY, '');
}

function roomLink(code) {
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  if (code) url.searchParams.set('room', code);
  return url.href;
}

// Меняет адрес в строке браузера без перезагрузки страницы.
function setAddress(code) {
  history.replaceState(null, '', roomLink(code));
}

// Браузер может запретить хранилище. Тогда ник просто не запомнится.
function readStorage(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // ничего страшного
  }
}
