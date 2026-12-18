// Несколько «браузеров» и поддельная база: смена хоста, возвращение, застрявшие записи.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classicRules } from '../src/game/modes/classic.js';
import { createGameSession, HOST_WAIT_MS } from '../src/online/gameSession.js';
import { turnKey } from '../src/online/hostGame.js';

const { cardMs } = classicRules;
const ANIME = Array.from({ length: 30 }, (_, i) => i + 1);

function createServer() {
  const server = { now: 1_000_000, room: { players: {} }, clients: {} };
  const copy = () => structuredClone(server.room);
  const broadcast = () => {
    for (const client of Object.values(server.clients)) if (client.online) client.session.update(copy(), true);
  };

  // Как и настоящая база: запись хоста принимается, только если ключ ещё его.
  function applyState(state) {
    if (state.key !== server.room.game?.host.key) throw new Error('permission_denied');
    server.room.game.state = state;
    broadcast();
  }

  server.open = (id, leftAt) => {
    const client = { online: true, queue: [] };
    const connection = {
      serverNow: () => server.now,
      startGame: async (game) => {
        server.room.game = game;
        broadcast();
      },
      writeState: (state) => {
        if (client.online) return (async () => applyState(state))();
        return new Promise((resolve, reject) => client.queue.push({ state, resolve, reject }));
      },
      claimHost: async (oldKey, host) => {
        if (server.room.game.host.key !== oldKey) return false;
        server.room.game.host = host;
        broadcast();
        return true;
      },
    };
    client.session = createGameSession({ playerId: id, connection, leftAt, onError: () => {} });
    server.clients[id] = client;
    server.room.players[id] = { nick: id };
    broadcast();
  };
  // Закрыл вкладку.
  server.close = (id) => {
    delete server.clients[id];
    delete server.room.players[id];
    broadcast();
  };
  // Пропал интернет, а вкладка открыта. noticed - браузер сам это заметил.
  server.goOffline = (id, noticed = true) => {
    const client = server.clients[id];
    client.online = false;
    delete server.room.players[id];
    if (noticed) client.session.update(copy(), false);
    broadcast();
  };
  server.goOnline = (id) => {
    const client = server.clients[id];
    client.online = true;
    for (const { state, resolve, reject } of client.queue.splice(0)) {
      try {
        applyState(state);
        resolve();
      } catch (error) {
        reject(error);
      }
    }
    server.room.players[id] = { nick: id };
    broadcast();
  };
  server.wait = async (ms) => {
    for (let passed = 0; passed < ms; passed += 100) {
      server.now += 100;
      for (const client of Object.values(server.clients)) client.session.step();
      await new Promise(setImmediate);
    }
  };
  server.act = (action) => {
    const turn = turnKey(server.game());
    const turns = (server.room.game.turns ??= {});
    turns[turn] = { ...turns[turn], ...action };
    broadcast();
  };
  server.game = () => JSON.parse(server.room.game.state.json).game;
  server.hostId = () => server.room.game.host.id;
  return server;
}

async function startGame(ids = ['a', 'b', 'c']) {
  const server = createServer();
  for (const id of ids) server.open(id);
  await server.clients[ids[0]].session.start({
    players: ids.map((id) => ({ id, nick: id })), totalRounds: 10, rules: classicRules, animeIds: ANIME,
  });
  return server;
}

test('хост закрыл вкладку: через 5 секунд ведёт следующий, карточка идёт с того же места', async () => {
  const server = await startGame();
  await server.wait(4000);
  server.close('a');
  await server.wait(HOST_WAIT_MS - 200);
  assert.equal(server.hostId(), 'a');
  await server.wait(400);
  assert.equal(server.hostId(), 'b');
  const { round, away } = server.game();
  assert.equal(round.openCards, 1);
  const left = round.deadline - server.now;
  assert.ok(Math.abs(left - (cardMs - 4000)) <= 300, `осталось ${left}`);
  assert.ok('a' in away);
  await server.wait(left + 600);
  assert.equal(server.game().round.openCards, 2);
});

test('прежний хост вернулся: играет как обычный игрок с теми же очками', async () => {
  const server = await startGame();
  await server.wait(1000);
  server.act({ press: { id: 'a', at: server.now } });
  await server.wait(200);
  server.act({ answer: { animeId: server.game().round.animeId, at: server.now } });
  await server.wait(200);
  assert.equal(server.game().scores.a, 4);
  server.close('a');
  await server.wait(HOST_WAIT_MS + 500);
  server.open('a');
  await server.wait(1000);
  assert.equal(server.hostId(), 'b');
  assert.deepEqual(server.game().away, {});
  assert.equal(server.game().scores.a, 4);
  assert.equal(server.clients.a.session.isHosting(), false);
});

test('хост быстро обновил страницу: остаётся хостом, таймер продолжается', async () => {
  const server = await startGame(['a', 'b']);
  await server.wait(3000);
  const leftAt = server.now;
  server.close('a');
  await server.wait(2000);
  server.open('a', leftAt);
  await server.wait(300);
  assert.equal(server.hostId(), 'a');
  const game = server.game();
  assert.notEqual(game.phase, 'finished');
  assert.ok(Math.abs(game.round.deadline - server.now - (cardMs - 3000)) <= 400);
});

test('гость обновил страницу в игре вдвоём: игра идёт дальше', async () => {
  const server = await startGame(['a', 'b']);
  server.close('b');
  await server.wait(2000);
  assert.ok('b' in server.game().away);
  server.open('b');
  await server.wait(5000);
  assert.deepEqual(server.game().away, {});
  assert.equal(server.game().phase, 'round');
});

test('вдвоём: хост вернулся через минуту, игра идёт с того же места', async () => {
  const server = await startGame(['a', 'b']);
  await server.wait(4000);
  server.close('a');
  await server.wait(60_000);
  assert.equal(server.hostId(), 'b');
  assert.notEqual(server.game().pausedAt, null);
  server.open('a');
  await server.wait(300);
  const { round, pausedAt } = server.game();
  assert.equal(pausedAt, null);
  assert.equal(round.openCards, 1);
  assert.ok(Math.abs(round.deadline - server.now - (cardMs - 4000)) <= 400);
});

test('вдвоём: хост отключился, пока отвечал, и вернулся: отвечает дальше', async () => {
  const server = await startGame(['a', 'b']);
  await server.wait(1000);
  server.act({ press: { id: 'a', at: server.now } });
  await server.wait(5000);
  server.close('a');
  await server.wait(30_000);
  server.open('a');
  await server.wait(300);
  const { round } = server.game();
  assert.equal(round.answeringId, 'a');
  assert.ok(Math.abs(round.deadline - server.now - 10_000) <= 500);
});

test('вдвоём: сначала ушёл гость, потом хост, вернулся гость: ждёт хоста на паузе', async () => {
  const server = await startGame(['a', 'b']);
  await server.wait(2000);
  server.close('b');
  await server.wait(10_000);
  server.close('a');
  server.open('b');
  await server.wait(HOST_WAIT_MS + 500);
  assert.equal(server.hostId(), 'b');
  assert.deepEqual(Object.keys(server.game().away), ['a']);
  server.open('a');
  await server.wait(300);
  const { round } = server.game();
  assert.ok(Math.abs(round.deadline - server.now - (cardMs - 2000)) <= 400);
});

test('вдвоём: хост не вернулся за 2 минуты, оставшийся побеждает', async () => {
  const server = await startGame(['a', 'b']);
  await server.wait(1000);
  server.close('a');
  await server.wait(119_000);
  assert.notEqual(server.game().phase, 'finished');
  await server.wait(1500);
  assert.equal(server.game().phase, 'finished');
  assert.equal(server.game().winnerId, 'b');
});

test('записи прежнего хоста, застрявшие без связи, не портят игру нового', async () => {
  const server = await startGame();
  await server.wait(1000);
  server.goOffline('a', false); // браузер ещё не знает, что связи нет, и ведёт игру дальше
  await server.wait(14_000);
  assert.ok(server.clients.a.queue.length > 0);
  assert.equal(server.clients.a.session.isHosting(), false); // заметил, что ответа нет
  const before = server.room.game.state;
  assert.equal(before.key, server.room.game.host.key);
  assert.equal(server.hostId(), 'b');
  server.goOnline('a');
  assert.equal(server.room.game.state.key, before.key); // запись нового хоста, а не старого
  assert.deepEqual(server.game().round, JSON.parse(before.json).game.round);
  await server.wait(1000);
  assert.equal(server.hostId(), 'b');
  assert.deepEqual(server.game().away, {});
});

test('связь пропала и вернулась раньше, чем хоста сменили: он продолжает сам', async () => {
  const server = await startGame();
  await server.wait(2000);
  server.goOffline('a');
  await server.wait(3000);
  server.goOnline('a');
  await server.wait(300);
  assert.equal(server.hostId(), 'a');
  assert.equal(server.clients.a.session.isHosting(), true);
  assert.ok(Math.abs(server.game().round.deadline - server.now - (cardMs - 2000)) <= 400);
});

test('хост ушёл, пока отвечал: раунд заново, счёт тот же, старое нажатие не считается', async () => {
  const server = await startGame();
  await server.wait(1000);
  server.act({ press: { id: 'a', at: server.now } });
  await server.wait(500);
  assert.equal(server.game().round.answeringId, 'a');
  server.close('a');
  await server.wait(HOST_WAIT_MS + 500);
  const game = server.game();
  assert.equal(game.round.phase, 'cards');
  assert.equal(game.restarts, 1);
  assert.deepEqual(game.scores, { a: 0, b: 0, c: 0 });
  server.act({ press: { id: 'c', at: server.now } });
  await server.wait(200);
  assert.equal(server.game().round.answeringId, 'c');
});

test('ушли хост и следующий за ним: ведёт третий, через 2 минуты он побеждает', async () => {
  const server = await startGame();
  server.close('a');
  server.close('b');
  await server.wait(HOST_WAIT_MS + 300);
  assert.equal(server.hostId(), 'c');
  await server.wait(121_000);
  assert.equal(server.game().winnerId, 'c');
});

test('хост молчит всю игру, но не выбывает: игру он ведёт дальше, и хост всегда один', async () => {
  const server = await startGame();
  for (let i = 0; i < 150; i += 1) {
    const game = server.game();
    const id = ['b', 'c'].find((player) => !game.round.blockedIds.includes(player));
    const turn = server.room.game.turns?.[turnKey(game)];
    if (game.phase === 'round' && id && !turn) {
      server.act({ press: { id, at: server.now } });
      server.act({ answer: { animeId: -1, at: server.now + 100 } });
    }
    await server.wait(1000);
    const hosts = Object.values(server.clients).filter(({ session }) => session.isHosting());
    assert.ok(hosts.length <= 1);
  }
  assert.ok(server.game().playerIds.includes('a'));
  assert.deepEqual(server.game().leftIds, []);
  assert.equal(server.hostId(), 'a');
  assert.equal(server.clients.a.session.isHosting(), true);
});

test('отсчёт по сети: общее время в базе, нажатие во время отсчёта не считается', async () => {
  const server = createServer();
  for (const id of ['a', 'b']) server.open(id);
  const startedAt = server.now;
  await server.clients.a.session.start({
    players: ['a', 'b'].map((id) => ({ id, nick: id })), totalRounds: 10, rules: classicRules, animeIds: ANIME, countdownMs: 3500,
  });
  assert.equal(server.game().phase, 'countdown');
  assert.equal(server.game().deadline, startedAt + 3500);
  assert.equal(server.game().round.deadline, startedAt + 3500 + cardMs);
  server.act({ press: { id: 'b', at: server.now + 100 } });
  await server.wait(6000);
  assert.equal(server.game().phase, 'round');
  assert.equal(server.game().round.answeringId, null);
  assert.equal(server.game().round.deadline, startedAt + 3500 + cardMs);
});
