// Игра по сети в одном браузере: показывает то, что хост записал в базу, и отправляет
// действия игрока. Если этот игрок хост, ещё и ведёт игру.
import { canPress, createHostGame, packState, turnKey, unpackState, updateHostGame } from './online/hostGame.js';
import { randomCode } from './online/lobby.js';
import { createSearch } from './game/search.js';
import { listenToBuzzer } from './ui/buzzer.js';
import { createGameScreen } from './ui/gameScreen.js';
import { showResultScreen } from './ui/resultScreen.js';

// connection - то, что вернул enterRoom. onOpen и onClose вызываются, когда экран
// занимает игра и когда его снова нужно отдать лобби. onError(ошибка) - связь подвела.
export function createOnlineGame(root, { rules, animeList, playerId, connection, onOpen, onClose, onError }) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  let node = null; // room.game из базы
  let view = null; // открытый экран игры: { id, update, close }
  let closedId = null; // игра, из которой игрок уже вышел в лобби
  let hosting = null; // игра, которую ведёт этот браузер: { id, game, playerNames, worker }

  // ---------- Хост ----------

  async function start({ players, totalRounds }) {
    stopHosting();
    const playerNames = Object.fromEntries(players.map(({ id, nick }) => [id, nick]));
    const game = createHostGame({
      rules,
      animeIds: animeList.map(({ id }) => id),
      playerIds: players.map(({ id }) => id),
      totalRounds,
      now: connection.serverNow(),
    });
    const worker = new Worker(new URL('./online/tickWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = step;
    const current = { id: randomCode(), game, playerNames, worker };
    hosting = current;
    try {
      await connection.startGame({ id: current.id, hostId: playerId, state: packState(game, playerNames) });
    } catch (error) {
      if (hosting === current) stopHosting();
      throw error;
    }
  }

  // Один шаг ведения игры. Вызывается по таймеру и при каждом изменении в комнате.
  function step() {
    if (!hosting || node?.id !== hosting.id) return;
    const next = updateHostGame(hosting.game, node.turns, connection.serverNow());
    if (next === hosting.game) return;
    hosting.game = next;
    const state = packState(next, hosting.playerNames);
    if (next.phase === 'finished') stopHosting();
    connection.writeState(state).catch(onError);
  }

  function stopHosting() {
    hosting?.worker.terminate();
    hosting = null;
  }

  // ---------- Все игроки ----------

  // Вызывается при каждом изменении комнаты.
  function update(room) {
    node = room?.game ?? null;
    // Игру начал кто-то другой, нашу больше вести не нужно.
    if (hosting && node && node.id !== hosting.id) stopHosting();
    step(); // может сразу же вызвать update ещё раз, уже с новым состоянием
    show(room);
  }

  function show(room) {
    if (!node || node.id === closedId) return closeView();
    const { game, playerNames } = unpackState(node.state);
    const isFinished = game.phase === 'finished';
    if (!isFinished && node.hostId === playerId && hosting?.id !== node.id) {
      // Хост обновил страницу, вести эту игру больше некому: убираем её у всех.
      connection.removeGame().catch(onError);
      return closeView();
    }
    if (view?.id !== node.id) {
      // Законченную игру показываем только тем, у кого она уже открыта.
      if (isFinished || !isHostHere(room)) return closeView();
      closeView();
      view = openView(node.id, playerNames);
      onOpen();
    } else if (!isFinished && !isHostHere(room)) {
      return closeView();
    }
    view.update(game);
  }

  // Без хоста игра стоит на месте, поэтому её не показываем.
  function isHostHere(room) {
    return node.hostId === playerId || Boolean(room.players?.[node.hostId]);
  }

  function closeView() {
    if (!view) return;
    view.close();
    view = null;
    onClose();
  }

  function openView(id, playerNames) {
    const players = [{ id: playerId, name: playerNames[playerId], key: 'Space', keyName: 'ПРОБЕЛ' }];
    let game;
    let frameId = null;
    let pressedTurn = null; // чтобы не отправлять одно и то же дважды
    let answeredTurn = null;

    const render = createGameScreen(root, {
      rules,
      players,
      playerNames,
      search: createSearch(animeList),
      onAnswer: (animeId) => {
        const turn = turnKey(game);
        if (game.round.answeringId !== playerId || answeredTurn === turn) return;
        answeredTurn = turn;
        connection.answer(turn, animeId).catch((error) => {
          answeredTurn = null;
          onError(error);
        });
      },
    });
    const stopBuzzer = listenToBuzzer(players, () => {
      const turn = turnKey(game);
      if (!canPress(game, playerId) || pressedTurn === turn) return;
      pressedTurn = turn;
      connection.press(turn, playerId).catch((error) => {
        pressedTurn = null;
        onError(error);
      });
    });

    function draw() {
      render(game, animeById.get(game.round.animeId), connection.serverNow());
    }
    function frame() {
      draw();
      frameId = requestAnimationFrame(frame);
    }
    function close() {
      cancelAnimationFrame(frameId);
      frameId = null;
      stopBuzzer();
    }

    return {
      id,
      close,
      update(next) {
        const wasFinished = game?.phase === 'finished';
        game = next;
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
            closedId = id;
            closeView();
          },
        });
      },
    };
  }

  return {
    start,
    update,
    isOpen: () => view !== null,
    // Игрок вышел из комнаты.
    stop() {
      stopHosting();
      view?.close();
      view = null;
    },
  };
}
