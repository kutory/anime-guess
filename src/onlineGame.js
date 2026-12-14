// Экран игры по сети: показывает состояние из базы и отправляет действия игрока.
// Кто и как ведёт игру, решает online/gameSession.js.
import { createGameSession } from './online/gameSession.js';
import { canPress, turnKey } from './online/hostGame.js';
import { createSearch } from './game/search.js';
import { listenToBuzzer } from './ui/buzzer.js';
import { createGameScreen } from './ui/gameScreen.js';
import { showResultScreen } from './ui/resultScreen.js';

// connection - то, что вернул enterRoom. onOpen и onClose вызываются, когда экран
// занимает игра и когда его снова нужно отдать лобби. memory - память этой вкладки:
// { closedGame, leftAt }, её можно читать и менять.
export function createOnlineGame(root, { rules, animeList, playerId, connection, memory, onOpen, onClose }) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  const session = createGameSession({ playerId, connection, leftAt: memory.leftAt });
  let isConnected = true;
  let view = null; // открытый экран игры: { id, update, close }

  // Если страницу обновляет хост, игра продолжится с этого момента.
  const onPageHide = () => {
    memory.leftAt = session.isHosting() ? connection.serverNow() : null;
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
    const players = [{ id: playerId, name: playerNames[playerId], key: 'Space', keyName: 'ПРОБЕЛ' }];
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
        if (!isConnected || game.round.answeringId !== playerId || answeredTurn === turn) return;
        answeredTurn = turn;
        connection.answer(turn, animeId).catch(() => {
          answeredTurn = null;
        });
      },
    });
    const stopBuzzer = listenToBuzzer(players, () => {
      const turn = turnKey(game);
      const isPaused = !isConnected || session.pausedAt() !== null;
      if (isPaused || !canPress(game, playerId) || pressedTurn === turn) return;
      pressedTurn = turn;
      connection.press(turn, playerId).catch(() => {
        pressedTurn = null;
      });
    });

    function draw() {
      const pausedAt = session.pausedAt();
      const awayIds = Object.keys(game.away);
      if (pausedAt !== null && !awayIds.includes(hostId) && game.playerIds.includes(hostId)) awayIds.push(hostId);
      let notice = '';
      if (!isConnected) notice = 'Связь пропала. Возвращаем вас в игру…';
      else if (pausedAt !== null) notice = 'Ведущий игру отключился. Сейчас она продолжится…';
      // Пока хоста нет, таймеры стоят.
      render(game, animeById.get(game.round.animeId), pausedAt ?? connection.serverNow(), { awayIds, notice });
    }
    function frame() {
      draw();
      frameId = requestAnimationFrame(frame);
    }
    function close() {
      cancelAnimationFrame(frameId);
      frameId = null;
      stopBuzzer();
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
    start: ({ players, totalRounds }) =>
      session.start({ players, totalRounds, rules, animeIds: animeList.map(({ id }) => id) }),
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
