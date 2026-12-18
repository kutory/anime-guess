// Экран игры по сети: показывает состояние из базы и отправляет действия игрока.
// Кто и как ведёт игру, решает online/gameSession.js.
import { createGameSession } from './online/gameSession.js';
import { canPress, predictGame, turnKey } from './online/hostGame.js';
import { COUNTDOWN_MS, nextAnimeId } from './game/game.js';
import { animePool, chosenFilter } from './game/filters.js';
import { loadPlayed } from './game/history.js';
import { createSearch } from './game/search.js';
import { listenToBuzzer, listenToPauseKey } from './ui/buzzer.js';
import { createGameScreen } from './ui/gameScreen.js';
import { isTouchScreen } from './ui/helpers.js';
import { showResultScreen } from './ui/resultScreen.js';

// connection - то, что вернул enterRoom. onOpen и onClose вызываются, когда экран
// занимает игра и когда его снова нужно отдать лобби. memory - что игрок помнит об игре
// после обновления страницы: { closedGame, takeLeftAt, saveLeftAt }.
// onFinished({ gameId, game, playerId, nick }) - игра закончилась (может прийти повторно).
export function createOnlineGame(root, { rules, animeList, playerId, connection, memory, onOpen, onClose, onFinished }) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  const session = createGameSession({ playerId, connection, leftAt: memory.takeLeftAt() });
  let isConnected = true;
  let view = null; // открытый экран игры: { id, update, close }

  // Если страницу обновляет хост, игра продолжится с этого момента.
  const onPageHide = () => {
    if (session.isHosting()) memory.saveLeftAt(connection.serverNow());
  };
  window.addEventListener('pagehide', onPageHide);

  function update(room, nextConnected) {
    isConnected = nextConnected;
    session.update(room, nextConnected);
    show();
  }

  function show() {
    const current = session.read();
    if (!current || current.id === memory.closedGame) return closeView();
    if (view?.id !== current.id) {
      // Законченную игру показываем только тем, кто в ней играл.
      const isFinished = current.game.phase === 'finished';
      closeView();
      if (isFinished && !(playerId in current.game.scores)) return;
      view = openView(current);
      onOpen();
    }
    view.update(current);
  }

  function closeView() {
    if (!view) return;
    view.close();
    view = null;
    onClose();
  }

  function openView({ id, playerNames }) {
    const players = [{ id: playerId, name: playerNames[playerId], key: 'Space', keyName: isTouchScreen() ? 'кнопку' : 'ПРОБЕЛ' }];
    let game;
    let hostId;
    let frameId = null;
    let pressedTurn = null; // чтобы не отправлять одно и то же дважды
    let answeredTurn = null;
    const worker = new Worker(new URL('./online/tickWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = () => session.step();

    const render = createGameScreen(root, {
      rules,
      players,
      playerNames,
      search: createSearch(animeList),
      onAnswer: (animeId) => {
        const turn = turnKey(game);
        if (isPaused() || game.round.answeringId !== playerId || answeredTurn === turn) return;
        answeredTurn = turn;
        connection.answer(turn, animeId).catch(() => {
          answeredTurn = null;
        });
      },
      onPress: press,
      onPause: () => session.pause(),
    });
    const stopBuzzer = listenToBuzzer(players, press);
    const stopPauseKey = listenToPauseKey(() => session.pause());

    // Пробел на компьютере или кнопка «ОТВЕТИТЬ» на телефоне.
    function press() {
      const shown = shownGame();
      const turn = turnKey(shown);
      if (isPaused() || !canPress(shown, playerId) || pressedTurn === turn) return;
      pressedTurn = turn;
      connection.press(turn, playerId).catch(() => {
        pressedTurn = null;
      });
    }

    const isPaused = () => !isConnected || session.pausedAt() !== null || game.pausedAt !== null;

    // На паузе таймеры стоят.
    const shownTime = () => game.pausedAt ?? session.pausedAt() ?? connection.serverNow();

    // Карточку открываем сразу, как истёк таймер, не дожидаясь хоста. Но если игрок уже
    // нажал пробел, ждём: иначе он увидел бы следующую карточку до своего ответа.
    function shownGame() {
      const isAnswering = game.phase === 'round' && pressedTurn === turnKey(game);
      return isAnswering ? game : predictGame(game, shownTime());
    }

    // Кто отключился и когда: { id: время }. Хоста в этот список внёс бы он сам,
    // поэтому, пока его нет, добавляем его здесь.
    function findAway() {
      const hostMissingAt = session.pausedAt();
      if (hostMissingAt === null || !game.playerIds.includes(hostId)) return game.away;
      return { [hostId]: hostMissingAt, ...game.away };
    }

    function noticeText(away, now) {
      if (game.phase === 'finished') return '';
      if (!isConnected) return 'Связь пропала. Возвращаем вас в игру…';
      const awayIds = Object.keys(away);
      if (game.playerIds.length - awayIds.length < 2) {
        const until = Math.max(...Object.values(away)) + rules.awayRemoveMs;
        return `Ждём ${awayIds.map((id) => playerNames[id]).join(', ')}… ${formatTime(until - now)}`;
      }
      return session.pausedAt() === null ? '' : 'Ведущий игру отключился. Сейчас она продолжится…';
    }

    function draw() {
      const now = connection.serverNow();
      const away = game.phase === 'finished' ? {} : findAway();
      const shown = shownGame();
      render(shown, animeById.get(shown.round.animeId), shownTime(), {
        nextAnime: animeById.get(nextAnimeId(shown)),
        awayIds: Object.keys(away),
        notice: noticeText(away, now),
        isPaused: isPaused(),
        canPause: session.isHosting(),
        // Нажатие отправлено, а кто отвечает, ещё не известно.
        pressPending: !isPaused() && shown.round.phase === 'cards' && pressedTurn === turnKey(shown),
      });
    }
    function frame() {
      draw();
      frameId = requestAnimationFrame(frame);
    }
    function close() {
      cancelAnimationFrame(frameId);
      frameId = null;
      stopBuzzer();
      stopPauseKey();
      worker.terminate();
    }

    return {
      id,
      close,
      update(current) {
        const wasFinished = game?.phase === 'finished';
        game = current.game;
        hostId = current.host.id;
        if (wasFinished) return;
        if (game.phase !== 'finished') {
          if (frameId === null) frame();
          return;
        }
        draw(); // последний кадр закрывает поле ответа и выключает микрофон
        close();
        onFinished?.({ gameId: id, game, playerId, nick: playerNames[playerId] });
        showResultScreen(root, {
          game,
          players,
          playerNames,
          restartText: 'Вернуться в комнату',
          onRestart: () => {
            memory.closedGame = id;
            closeView();
          },
        });
      },
    };
  }

  return {
    start: (lobby) => {
      const { players, totalRounds } = lobby;
      const animeIds = animePool(animeList, chosenFilter(rules, lobby));
      return session.start({ players, totalRounds, rules, animeIds, recentIds: loadPlayed(), countdownMs: COUNTDOWN_MS });
    },
    update,
    isOpen: () => view !== null,
    // Игрок вышел из комнаты.
    stop() {
      window.removeEventListener('pagehide', onPageHide);
      session.stop();
      view?.close();
      view = null;
    },
  };
}

// 95000 -> «1:35»
function formatTime(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
