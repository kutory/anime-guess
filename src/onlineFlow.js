// Путь игрока: приветствие -> ник -> создать комнату или войти по ссылке -> лобби -> игра -> лобби.
import { createIdentity } from './online/identity.js';
import { rankLeaderboard } from './online/leaderboard.js';
import { cleanNick, nickProblem, parseRoomCode, readLobby } from './online/lobby.js';
import { createWelcomeMemory } from './online/welcome.js';
import { createOnlineGame } from './onlineGame.js';
import { createAccountBox } from './ui/accountBox.js';
import { showNickScreen } from './ui/nickScreen.js';
import { showLeaderboardScreen } from './ui/leaderboardScreen.js';
import { createLobbyScreen } from './ui/lobbyScreen.js';
import { showWelcomeScreen } from './ui/welcomeScreen.js';

const NICK_KEY = 'guess-anime.nick';
const CLOSED_GAME_KEY = 'guess-anime.closedGame';
const LEFT_AT_KEY = 'guess-anime.leftAt';
const DEFAULT_NICK = 'Игрок'; // под ним создаётся профиль, если ника ещё нет
const ACCOUNT_WAIT_MS = 4000; // дольше приветственный экран не ждёт ответа о входе

const welcome = createWelcomeMemory(() => sessionStorage);

// Вход загружается один раз: два анонимных входа сразу мешали бы друг другу.
let account;
function loadAccount() {
  account ??= import('./online/account.js')
    .then(({ openAccount }) => openAccount())
    .catch((error) => {
      account = undefined;
      throw error;
    });
  return account;
}

// onSolo - игрок выбрал игру на одном компьютере.
export function startOnlineFlow(root, { rules, animeList, onSolo }) {
  const identity = createIdentity({
    session: lazyStorage(() => sessionStorage),
    local: lazyStorage(() => localStorage),
    locks: navigator.locks,
  });
  const getNick = () => readStorage(localStorage, NICK_KEY) ?? '';
  const validNick = (value) => {
    const nick = cleanNick(value);
    return nickProblem(nick) ? null : nick;
  };
  // Ник по умолчанию в поле не подставляем: его игрок сам не придумывал.
  const useProfile = (profile) => {
    if (profile && profile.nick !== DEFAULT_NICK) writeStorage(localStorage, NICK_KEY, profile.nick);
  };

  const params = new URLSearchParams(location.search);
  const code = parseRoomCode(params.get('room'));
  if (code) {
    comeBack(code);
  } else {
    const problem = params.has('room') ? 'Ссылка на комнату неправильная. Попросите прислать её ещё раз.' : '';
    greet(() => showHome(problem));
  }

  // Перед next() показывает приветственный экран, если он нужен. Вошедшие через
  // Google его не видят.
  async function greet(next) {
    if (welcome.isPassed()) return next();
    const done = (profile) => {
      useProfile(profile);
      welcome.pass();
      next();
    };
    root.textContent = 'Загрузка…';
    const isSignedIn = await Promise.race([
      loadAccount().then((loaded) => loaded.isSignedIn(), () => false),
      new Promise((resolve) => setTimeout(resolve, ACCOUNT_WAIT_MS, false)),
    ]);
    if (isSignedIn) return done();
    showWelcomeScreen(root, {
      loadAccount,
      getNick: () => validNick(getNick()) ?? DEFAULT_NICK,
      onSignedIn: done,
      onGuest: done,
      onLeaderboard: () => showLeaderboard(() => greet(next)),
    });
  }

  function showLeaderboard(onBack) {
    showLeaderboardScreen(root, {
      onBack,
      load: async () => {
        const loaded = await loadAccount();
        const isSignedIn = loaded.isSignedIn();
        // Заодно обновляет мою строку, если прошлая запись не дошла.
        if (isSignedIn) await loaded.readProfile(validNick(getNick()) ?? DEFAULT_NICK).catch(console.warn);
        const { readLeaderboard } = await import('./online/account.js');
        const myId = isSignedIn ? loaded.userId() : null;
        return { ...rankLeaderboard(await readLeaderboard(), myId), isSignedIn };
      },
    });
  }

  // Если этот браузер уже был в комнате (страницу обновили или закрыли), возвращает
  // его туда тем же игроком. Если нет - спрашивает ник.
  async function comeBack(roomCode) {
    root.textContent = 'Заходим в комнату…';
    const me = await identity.recall(roomCode);
    if (!me) return greet(() => showJoin(roomCode));
    welcome.pass(); // игрок уже в комнате: не задерживаем его приветствием
    try {
      await enter(roomCode, me.nick, me.id);
    } catch (error) {
      showJoin(roomCode, error.message, me.id);
    }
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
      extraButtons: [
        { text: 'Играть одному', onClick: onSolo },
        { text: 'Таблица рекордов', onClick: () => showLeaderboard(() => showHome()) },
      ],
      createHeader: (input) => {
        const box = createAccountBox({
          loadAccount,
          getNick: () => validNick(input.value),
          defaultNick: DEFAULT_NICK,
          onProfile: (profile) => {
            useProfile(profile);
            if (profile.nick !== DEFAULT_NICK) input.value = profile.nick;
          },
        });
        input.addEventListener('input', box.showName);
        return box.node;
      },
    });
  }

  // playerId - номер, под которым этот игрок уже был в комнате.
  function showJoin(roomCode, problem, playerId) {
    showNickScreen(root, {
      title: 'Вас позвали в игру',
      hint: 'Введите ник, под которым вас увидят остальные.',
      nick: getNick(),
      buttonText: 'Войти в комнату',
      problem,
      onSubmit: (nick) => enter(roomCode, nick, playerId),
      extraButtons: [{ text: 'На главную', onClick: () => showHome() }],
    });
  }

  async function enter(roomCode, nick, knownId) {
    const playerId = knownId ?? (await identity.createId());
    let render = null; // null, пока вместо лобби открыт другой экран
    let state = { lobby: readLobby(null, rules), isConnected: true, isStarting: false, problem: '' };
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
        show({ lobby: readLobby(data, rules), isConnected });
        online?.update(data, isConnected);
      },
      onKicked: (text) => {
        render = null;
        online?.stop();
        showJoin(roomCode, text, playerId);
      },
    });
    writeStorage(localStorage, NICK_KEY, nick);
    identity.remember({ code: roomCode, id: playerId, nick });
    setAddress(roomCode);
    showLobby();
    online = createOnlineGame(root, {
      rules,
      animeList,
      playerId,
      connection: room,
      memory: createGameMemory(playerId),
      onOpen: () => {
        render = null;
        // К следующей игре нужно снова нажать «Готов».
        room.setReady(false).catch(console.error);
      },
      onClose: showLobby,
      // Статистика вошедших через Google. Ошибка не должна мешать игре.
      onFinished: (result) => {
        import('./online/account.js').then(({ recordGame }) => recordGame(result)).catch(console.warn);
      },
    });
    if (roomData) online.update(roomData, state.isConnected);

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
        onFilter: (changes) => run(room.setFilter(changes)),
        animeList,
        onRename: showRename,
        onLeave: () => {
          render = null;
          online.stop();
          identity.forget(playerId);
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
          identity.remember({ code: roomCode, id: playerId, nick: newNick });
          if (!online.isOpen()) showLobby(); // пока меняли ник, могла начаться игра
        },
        extraButtons: [{ text: 'Отмена', onClick: showLobby }],
      });
    }
  }
}

// Что игрок помнит об игре, даже если обновил или закрыл страницу.
const createGameMemory = (playerId) => ({
  // Игра, из которой игрок уже вернулся в лобби.
  get closedGame() {
    return readStorage(sessionStorage, CLOSED_GAME_KEY);
  },
  set closedGame(id) {
    writeStorage(sessionStorage, CLOSED_GAME_KEY, id);
  },
  // Когда этот игрок, будучи хостом, закрыл или обновил страницу. Читается один раз.
  takeLeftAt() {
    const [id, time] = (readStorage(localStorage, LEFT_AT_KEY) ?? '').split(' ');
    if (id !== playerId) return null;
    writeStorage(localStorage, LEFT_AT_KEY, '');
    return Number(time);
  },
  saveLeftAt(time) {
    writeStorage(localStorage, LEFT_AT_KEY, `${playerId} ${time}`);
  },
});

// Браузер может запретить даже обращение к хранилищу, поэтому обращаемся в последний момент.
function lazyStorage(getStorage) {
  return {
    getItem: (key) => getStorage().getItem(key),
    setItem: (key, value) => getStorage().setItem(key, value),
  };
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
