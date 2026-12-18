// Игра по сети без экрана: ведёт игру, если этот игрок хост, и забирает её себе,
// если хост пропал. Связь с базой передаётся снаружи, поэтому всё проверяется тестами.
import { createGame, togglePause } from '../game/game.js';
import { packState, resumeHostGame, unpackState, updateHostGame } from './hostGame.js';
import { randomCode } from './lobby.js';

export const HOST_WAIT_MS = 5_000; // сколько ждём пропавшего хоста
const NEXT_IN_LINE_MS = 3_000; // если следующий по очереди тоже молчит, пробует тот, кто за ним
const NO_ANSWER_MS = 3_000; // запись так долго без ответа сервера - связи на самом деле нет

// connection - то, что вернул enterRoom. onError(ошибка) - не получилось записать.
// leftAt - когда игрок закрыл или обновил эту страницу (null, если неизвестно).
export function createGameSession({ playerId, connection, leftAt = null, onError = console.warn }) {
  let room = null;
  let isConnected = false;
  let hosting = null; // игра, которую ведёт этот браузер: { id, key, game, playerNames }
  let isClaiming = false; // ждём ответа, стали ли хостом
  let lostAt = leftAt; // когда этот хост перестал вести игру
  let hostMissingAt = null; // когда заметили, что хоста нет в комнате
  let writesLeft = 0; // сколько записей ещё без ответа сервера
  let waitingSince = null;
  let unpacked = null; // последнее разобранное состояние, чтобы не разбирать его каждый раз

  // Игра из базы: { id, host, game, playerNames } или null.
  function read() {
    const node = room?.game;
    if (!node?.state?.json || !node.host) return null;
    if (unpacked?.json !== node.state.json) unpacked = { json: node.state.json, ...unpackState(node.state.json) };
    return { id: node.id, host: node.host, game: unpacked.game, playerNames: unpacked.playerNames };
  }

  function connectedIds() {
    return [...new Set([playerId, ...Object.keys(room.players ?? {})])];
  }

  // countdownMs - отсчёт перед первым раундом (в приложении COUNTDOWN_MS, в тестах без него).
  async function start({ players, totalRounds, rules, animeIds, recentIds, countdownMs = 0 }) {
    const playerNames = Object.fromEntries(players.map(({ id, nick }) => [id, nick]));
    const playerIds = players.map(({ id }) => id);
    const game = createGame({ rules, animeIds, recentIds, playerIds, totalRounds, now: connection.serverNow(), countdownMs });
    const current = { id: randomCode(), key: randomCode(), game, playerNames };
    hosting = current;
    lostAt = null;
    try {
      await connection.startGame({
        id: current.id,
        host: { id: playerId, key: current.key },
        state: { key: current.key, json: packState(game, playerNames) },
      });
    } catch (error) {
      if (hosting === current) hosting = null;
      throw error;
    }
  }

  // Вызывается при каждом изменении комнаты или связи.
  function update(nextRoom, nextConnected) {
    room = nextRoom;
    if (isConnected && !nextConnected) stopHosting(connection.serverNow());
    isConnected = nextConnected;
    const current = read();
    const isHostMissing = isConnected && current && !room.players?.[current.host.id];
    hostMissingAt = isHostMissing ? hostMissingAt ?? connection.serverNow() : null;
    step();
  }

  // Один шаг. Вызывается ещё и по таймеру.
  function step() {
    const current = read();
    if (!current || !isConnected) return;
    // Игру начал или забрал кто-то другой.
    if (hosting && (current.id !== hosting.id || current.host.key !== hosting.key)) hosting = null;
    if (hosting) lead();
    else if (current.game.phase !== 'finished') claimIfNeeded(current);
  }

  function lead() {
    const now = connection.serverNow();
    if (waitingSince !== null && now - waitingSince > NO_ANSWER_MS) {
      stopHosting(waitingSince);
      return;
    }
    const next = updateHostGame(hosting.game, room.game.turns, now, connectedIds());
    if (next === hosting.game) return;
    hosting.game = next;
    write(hosting);
    if (next.phase === 'finished') hosting = null;
  }

  // Кнопка «Пауза» / «Продолжить». Работает только у того, кто ведёт игру.
  function pause() {
    if (!hosting || !isConnected) return;
    const now = connection.serverNow();
    // Сначала разбираем нажатия, которые уже пришли: тогда пауза подождёт ответа.
    const current = updateHostGame(hosting.game, room.game.turns, now, connectedIds());
    const next = togglePause(current, now);
    if (next === hosting.game) return;
    hosting.game = next;
    write(hosting);
    if (next.phase === 'finished') hosting = null;
  }

  function write(current) {
    writesLeft += 1;
    waitingSince ??= connection.serverNow();
    const settle = () => {
      writesLeft -= 1;
      waitingSince = writesLeft > 0 ? connection.serverNow() : null;
    };
    connection.writeState({ key: current.key, json: packState(current.game, current.playerNames) }).then(settle, (error) => {
      settle();
      // Обычно это значит, что хостом уже стал другой. Так и задумано.
      if (hosting === current) hosting = null;
      onError(error);
    });
  }

  function stopHosting(at) {
    if (!hosting) return;
    hosting = null;
    lostAt = at;
  }

  // Становится хостом, если подошла очередь. Прежний хост, который успел вернуться, не ждёт.
  function claimIfNeeded({ id, host, game, playerNames }) {
    if (isClaiming || writesLeft > 0) return;
    const now = connection.serverNow();
    let pausedAt;
    if (host.id === playerId) {
      pausedAt = lostAt ?? now;
    } else {
      if (hostMissingAt === null) return;
      const place = findSuccessors(game, connectedIds()).indexOf(playerId);
      if (now < hostMissingAt + HOST_WAIT_MS + place * NEXT_IN_LINE_MS) return;
      pausedAt = hostMissingAt;
    }

    isClaiming = true;
    const key = randomCode();
    connection
      .claimHost(host.key, { id: playerId, key })
      .then((isMine) => {
        if (!isMine || read()?.id !== id) return;
        // Пока ждали ответа, прежний хост мог дописать последнее состояние.
        const resumed = resumeHostGame({
          game: read().game,
          turns: room.game.turns,
          hostId: host.id,
          connectedIds: connectedIds(),
          pausedAt,
          now: connection.serverNow(),
        });
        const current = { id, key, game: resumed, playerNames };
        hosting = resumed.phase === 'finished' ? null : current;
        lostAt = null;
        write(current);
      })
      .catch(onError)
      .finally(() => {
        isClaiming = false;
      });
  }

  return {
    start,
    update,
    step,
    pause,
    read,
    isHosting: () => hosting !== null,
    // С какого времени игра стоит, потому что хоста нет. null - не стоит.
    pausedAt: () => hostMissingAt,
    // Игрок вышел из комнаты.
    stop() {
      hosting = null;
      isConnected = false;
      room = null;
    },
  };
}

// Кто за кем становится хостом: сначала игроки, которые на связи, потом зрители.
function findSuccessors(game, connectedIds) {
  const players = game.playerIds.filter((id) => connectedIds.includes(id));
  const others = connectedIds.filter((id) => !players.includes(id)).sort();
  return [...players, ...others];
}
