// Обрывы связи: отметка «отключился», выбывание, победа последнего, AFK.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advanceGame, createGame, pressGameBuzzer, restartRound, shiftDeadlines, submitGameAnswer, updateConnected,
} from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

const ANIME = Array.from({ length: 30 }, (_, i) => i + 1);
const { awayRemoveMs, aloneMs, cardMs, revealMs, scoreboardMs } = classicRules;
const ROUND_MS = cardMs * 4 + revealMs + scoreboardMs;
const newGame = (playerIds = ['a', 'b', 'c'], totalRounds = 10) =>
  createGame({ rules: classicRules, animeIds: ANIME, playerIds, totalRounds, now: 0 });

test('отключился и вернулся: очки, ошибки и место в игре сохраняются', () => {
  let game = submitGameAnswer(pressGameBuzzer(newGame(), 'b', 100), 'b', -1, 200);
  game = advanceGame(game, cardMs * 4 + 1000); // раунд закончен, у b минус очко
  const before = game;
  game = updateConnected(game, ['a', 'c'], 42_000);
  assert.deepEqual(game.away, { b: 42_000 });
  assert.equal(updateConnected(game, ['a', 'c'], 43_000), game); // ничего нового
  game = updateConnected(game, ['a', 'b', 'c'], 60_000);
  assert.deepEqual(game.away, {});
  assert.deepEqual(game.scores, before.scores);
  assert.deepEqual(game.mistakes, { a: 0, b: 1, c: 0 });
  assert.deepEqual(game.playerIds, ['a', 'b', 'c']);
});

test('не вернулся за 2 минуты: выбывает, остальные играют дальше', () => {
  let game = updateConnected(newGame(), ['a', 'c'], 1000);
  game = updateConnected(game, ['a', 'c'], 1000 + awayRemoveMs - 1);
  assert.ok(game.playerIds.includes('b'));
  game = updateConnected(game, ['a', 'c'], 1000 + awayRemoveMs);
  assert.deepEqual(game.playerIds, ['a', 'c']);
  assert.deepEqual(game.leftIds, ['b']);
  assert.deepEqual(game.removedIds, []); // это не AFK
  assert.notEqual(game.phase, 'finished');
});

test('отключившемуся не считают пропуски, остальным считают', () => {
  let game = newGame();
  for (let now = 0; now <= ROUND_MS * 2; now += 500) {
    game = advanceGame(updateConnected(game, ['a', 'c'], Math.min(now, 1000)), now);
  }
  assert.deepEqual(game.missedRounds, { a: 2, b: 0, c: 2 });
});

test('вернулся под конец раунда: этот пропуск тоже не считается, следующий уже считается', () => {
  let game = updateConnected(newGame(), ['a', 'c'], 1000);
  game = updateConnected(game, ['a', 'b', 'c'], cardMs * 4 - 100);
  game = advanceGame(game, cardMs * 4);
  assert.equal(game.missedRounds.b, 0);
  game = advanceGame(game, ROUND_MS * 2);
  assert.equal(game.missedRounds.b, 1);
});

test('на связи остался один: победа через 5 секунд, а не при каждом F5', () => {
  const game = updateConnected(newGame(['a', 'b']), ['a'], 1000);
  assert.notEqual(updateConnected(game, ['a'], 1000 + aloneMs - 1).phase, 'finished');
  assert.notEqual(updateConnected(game, ['a', 'b'], 1000 + aloneMs).phase, 'finished');
  const won = updateConnected(game, ['a'], 1000 + aloneMs);
  assert.equal(won.phase, 'finished');
  assert.equal(won.winnerId, 'a');
  assert.equal(won.isWalkover, true);
});

test('в финале выбыл один из двух финалистов: побеждает второй, а не зритель', () => {
  let game = newGame(['a', 'b', 'c'], 5);
  game = { ...game, scores: { a: 3, b: 3, c: 0 }, roundNumber: 5, rules: { ...classicRules, afkByRounds: { 5: { warnAt: 99, removeAt: 99 } } } };
  game = advanceGame(game, ROUND_MS + 1);
  assert.deepEqual(game.final.finalistIds, ['a', 'b']);
  const at = ROUND_MS + 100;
  game = updateConnected(game, ['b', 'c'], at);
  game = updateConnected({ ...game }, ['b', 'c'], at + awayRemoveMs);
  assert.equal(game.phase, 'finished');
  assert.equal(game.winnerId, 'b');
});

test('выбыл последний, кто ещё мог отвечать: раунд заканчивается', () => {
  let game = newGame();
  for (const id of ['a', 'c']) game = submitGameAnswer(pressGameBuzzer(game, id, 100), id, -1, 200);
  game = { ...game, away: { b: 200 - awayRemoveMs } };
  game = updateConnected(game, ['a', 'c'], 300);
  assert.equal(game.phase, 'reveal');
  assert.equal(game.round.result.reason, 'allWrong');
});

test('сдвиг таймеров и раунд заново не меняют счёт', () => {
  const wrong = submitGameAnswer(pressGameBuzzer(newGame(), 'a', 100), 'a', -1, 200);
  assert.equal(shiftDeadlines(wrong, 5000).round.deadline, wrong.round.deadline + 5000);
  const again = restartRound(wrong, 9000);
  assert.deepEqual(again.scores, wrong.scores);
  assert.deepEqual(again.round.blockedIds, []);
  assert.equal(again.round.openCards, 1);
  assert.equal(again.round.deadline, 9000 + cardMs);
  assert.equal(again.round.animeId, wrong.round.animeId);
  assert.equal(again.restarts, 1);
});
