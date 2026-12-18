// Пауза хоста: таймеры, ответ, отсчёт, сочетание с ожиданием отключившегося.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advanceGame, createGame, isPauseOn, pressGameBuzzer, RESUME_MS, submitGameAnswer, togglePause, updateConnected,
} from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';
import { createGameSession } from '../src/online/gameSession.js';
import { canPress, predictGame, resumeHostGame, turnKey, updateHostGame } from '../src/online/hostGame.js';

const ANIME = Array.from({ length: 30 }, (_, i) => i + 1);
const { cardMs, answerMs, revealMs } = classicRules;
const newGame = (options) =>
  createGame({ rules: classicRules, animeIds: ANIME, playerIds: ['a', 'b'], totalRounds: 10, now: 0, ...options });
// Пауза в pausedAt, «Продолжить» в resumedAt.
const resumeAt = (game, resumedAt) => togglePause(game, resumedAt);

test('на паузе таймеры стоят и пробел не работает', () => {
  const held = togglePause(newGame(), 4_000);
  assert.equal(held.holdAt, 4_000);
  assert.equal(advanceGame(held, 500_000), held);
  assert.equal(pressGameBuzzer(held, 'a', 500_000).round.phase, 'cards');
  assert.equal(canPress(held, 'a'), false);
  assert.equal(predictGame(held, 500_000), held);
  assert.equal(isPauseOn(held), true);
});

test('после «Продолжить» отсчёт 3 секунды, потом карточка идёт с того же места', () => {
  const resuming = resumeAt(togglePause(newGame(), 4_000), 60_000);
  assert.equal(resuming.resumeEndsAt, 60_000 + RESUME_MS);
  assert.equal(isPauseOn(resuming), false);
  assert.equal(pressGameBuzzer(resuming, 'a', 60_000 + RESUME_MS - 1).round.phase, 'cards');
  const running = advanceGame(resuming, 60_000 + RESUME_MS);
  assert.equal(running.holdAt, null);
  assert.equal(running.round.openCards, 1);
  assert.equal(running.round.deadline, 60_000 + RESUME_MS + cardMs - 4_000);
  assert.equal(predictGame(resuming, 60_000 + RESUME_MS).holdAt, null);
  assert.equal(pressGameBuzzer(resuming, 'a', 60_000 + RESUME_MS + 1).round.answeringId, 'a');
});

test('пауза во время отсчёта после паузы снова останавливает игру', () => {
  const resuming = resumeAt(togglePause(newGame(), 4_000), 60_000);
  const again = togglePause(resuming, 61_000);
  assert.equal(again.holdAt, 4_000);
  assert.equal(again.resumeEndsAt, null);
});

test('пока вводят ответ, пауза ждёт и включается сразу после него', () => {
  const requested = togglePause(pressGameBuzzer(newGame(), 'a', 2_000), 3_000);
  assert.equal(requested.holdAt, null);
  assert.equal(requested.pauseRequested, true);

  const wrong = submitGameAnswer(requested, 'a', -1, 5_000);
  assert.equal(wrong.holdAt, 5_000);
  assert.equal(wrong.pauseRequested, false);
  assert.equal(wrong.round.deadline, 5_000 + cardMs - 2_000);

  const right = submitGameAnswer(requested, 'a', requested.round.animeId, 5_000);
  assert.equal(right.phase, 'reveal');
  assert.equal(right.holdAt, 5_000);
  assert.equal(right.deadline, 5_000 + revealMs);
});

test('время на ответ вышло: пауза с этого момента, даже если это заметили позже', () => {
  const requested = togglePause(pressGameBuzzer(newGame(), 'a', 2_000), 3_000);
  const held = advanceGame(requested, 900_000);
  assert.equal(held.holdAt, 2_000 + answerMs);
  assert.deepEqual(held.round.blockedIds, ['a']);
  assert.equal(held.round.openCards, 1);
});

test('повторное нажатие во время ответа отменяет паузу', () => {
  const answering = pressGameBuzzer(newGame(), 'a', 2_000);
  const cancelled = togglePause(togglePause(answering, 3_000), 4_000);
  assert.equal(cancelled.pauseRequested, false);
  assert.equal(submitGameAnswer(cancelled, 'a', -1, 5_000).holdAt, null);
});

test('пауза во время отсчёта перед первым раундом', () => {
  const resuming = resumeAt(togglePause(newGame({ countdownMs: 3_500 }), 1_000), 20_000);
  const counting = advanceGame(resuming, 20_000 + RESUME_MS);
  assert.equal(counting.phase, 'countdown');
  assert.equal(counting.deadline - (20_000 + RESUME_MS), 2_500);
  assert.equal(counting.countdownEndsAt, counting.deadline);
});

// Сколько осталось карточке, когда игра после всех пауз снова пошла.
const leftAt = (game, time) => game.round.deadline - time;

test('отключился во время паузы и вернулся: таймеры не сдвигаются дважды', () => {
  let game = togglePause(newGame(), 4_000);
  game = updateConnected(game, ['a'], 10_000);
  game = updateConnected(game, ['a', 'b'], 50_000);
  assert.equal(game.holdAt, 4_000);
  game = advanceGame(resumeAt(game, 60_000), 63_000);
  assert.equal(leftAt(game, 63_000), cardMs - 4_000);
});

test('пауза, пока ждут отключившегося, и возвращение после этого', () => {
  let game = updateConnected(newGame(), ['a'], 4_000);
  game = togglePause(game, 30_000);
  assert.equal(game.holdAt, 4_000);
  game = updateConnected(game, ['a', 'b'], 50_000);
  game = advanceGame(resumeAt(game, 60_000), 63_000);
  assert.equal(leftAt(game, 63_000), cardMs - 4_000);
});

test('«Продолжить», пока ждут отключившегося: пауза снята, игра всё ещё ждёт', () => {
  let game = togglePause(newGame(), 4_000);
  game = updateConnected(game, ['a'], 10_000);
  game = togglePause(game, 20_000);
  assert.equal(game.holdAt, null);
  assert.equal(game.pausedAt, 10_000);
  game = updateConnected(game, ['a', 'b'], 50_000);
  assert.equal(leftAt(game, 50_000), cardMs - 4_000);
});

test('отключился во время отсчёта после паузы: отсчёт начинается заново', () => {
  let game = resumeAt(togglePause(newGame(), 4_000), 60_000);
  game = updateConnected(game, ['a'], 61_000);
  game = updateConnected(game, ['a', 'b'], 90_000);
  assert.equal(game.resumeEndsAt, 90_000 + RESUME_MS);
  game = advanceGame(game, 90_000 + RESUME_MS);
  assert.equal(leftAt(game, 90_000 + RESUME_MS), cardMs - 4_000);
});

test('нажатие, застрявшее в пути во время паузы, не занимает следующий ход', () => {
  const game = newGame();
  const turns = { [turnKey(game)]: { press: { id: 'a', at: 4_100 } } };
  const held = togglePause(game, 4_000);
  assert.notEqual(turnKey(held), turnKey(game));
  assert.equal(updateHostGame(held, turns, 90_000), held);
});

test('новый хост получает игру на паузе с тем же остатком времени', () => {
  const held = togglePause(newGame(), 4_000);
  const taken = resumeHostGame({ game: held, turns: {}, hostId: 'a', connectedIds: ['b', 'c'], pausedAt: 100_000, now: 105_000 });
  assert.equal(taken.holdAt, 4_000);
  assert.equal(taken.round.deadline, held.round.deadline);
  assert.equal(taken.restarts, 0);
});

test('по сети паузу может поставить только тот, кто ведёт игру', async () => {
  let room = { players: { a: {}, b: {} } };
  const clients = [];
  const connection = {
    serverNow: () => 1_000,
    startGame: async (game) => (room = { ...room, game }),
    writeState: async (state) => (room = { ...room, game: { ...room.game, state } }),
  };
  const host = createGameSession({ playerId: 'a', connection });
  const guest = createGameSession({ playerId: 'b', connection });
  clients.push(host, guest);
  for (const client of clients) client.update(room, true);
  await host.start({ players: [{ id: 'a', nick: 'А' }, { id: 'b', nick: 'Б' }], totalRounds: 10, rules: classicRules, animeIds: ANIME });
  for (const client of clients) client.update(room, true);

  guest.pause();
  assert.equal(host.read().game.holdAt, null);
  host.pause();
  for (const client of clients) client.update(room, true);
  assert.equal(guest.read().game.holdAt, 1_000);
});
