import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceGame, pressGameBuzzer, shiftDeadlines, COUNTDOWN_MS } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';
import { updateHostGame, turnKey } from '../src/online/hostGame.js';
import { countdownText } from '../src/ui/countdown.js';

const ANIME = Array.from({ length: 40 }, (_, i) => i + 1);
const START = 1_000_000;

const newGame = (countdownMs = COUNTDOWN_MS) =>
  createGame({ rules: classicRules, animeIds: ANIME, playerIds: ['anna', 'boris'], totalRounds: 10, now: START, countdownMs });

test('без отсчёта игра сразу идёт, как раньше', () => {
  const game = newGame(0);
  assert.equal(game.phase, 'round');
  assert.equal(game.countdownEndsAt, null);
  assert.equal(game.round.deadline, START + classicRules.cardMs);
});

test('с отсчётом первый раунд начинается только после него', () => {
  const game = newGame();
  assert.equal(game.phase, 'countdown');
  assert.equal(advanceGame(game, START + COUNTDOWN_MS - 1).phase, 'countdown');
  const started = advanceGame(game, START + COUNTDOWN_MS);
  assert.equal(started.phase, 'round');
  assert.equal(started.round.deadline, START + COUNTDOWN_MS + classicRules.cardMs);
});

test('во время отсчёта таймер раунда не идёт и карточка не открыта', () => {
  const game = advanceGame(newGame(), START + 2_000);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.round.openCards, 1);
  assert.equal(game.round.phase, 'cards');
  assert.equal(game.round.answeringId, null);
});

test('пробел во время отсчёта не работает, ни в игре, ни в ходе хоста', () => {
  const game = newGame();
  const pressed = pressGameBuzzer(game, 'anna', START + 1_000);
  assert.equal(pressed.round.answeringId, null);
  assert.equal(pressed.phase, 'countdown');

  // Хост получил нажатие позже, уже после отсчёта: оно всё равно не засчитывается.
  const turns = { [turnKey(game)]: { press: { id: 'anna', at: START + 1_000 } } };
  const now = START + COUNTDOWN_MS + 5_000;
  const afterStart = updateHostGame(game, turns, now);
  const later = updateHostGame(afterStart, turns, now); // здесь нажатие уже разбирается
  assert.equal(later.phase, 'round');
  assert.equal(later.round.answeringId, null);
  assert.equal(later.round.blockedIds.length, 0);
});

test('пробел после отсчёта работает как обычно', () => {
  const game = newGame();
  const pressed = pressGameBuzzer(game, 'anna', START + COUNTDOWN_MS + 50);
  assert.equal(pressed.round.answeringId, 'anna');
});

test('подписи отсчёта: 3, 2, 1 по секунде, потом «Старт!» на полсекунды', () => {
  assert.equal(countdownText(3_500), '3');
  assert.equal(countdownText(2_501), '3');
  assert.equal(countdownText(2_500), '2');
  assert.equal(countdownText(1_500), '1');
  assert.equal(countdownText(501), '1');
  assert.equal(countdownText(500), 'Старт!');
  assert.equal(countdownText(0), 'Старт!');
});

test('пауза во время отсчёта сдвигает и отсчёт, и запрет на пробел', () => {
  const shifted = shiftDeadlines(newGame(), 10_000);
  assert.equal(shifted.phase, 'countdown');
  assert.equal(shifted.deadline, START + COUNTDOWN_MS + 10_000);
  assert.equal(shifted.countdownEndsAt, shifted.deadline);
  assert.equal(shifted.round.deadline, shifted.deadline + classicRules.cardMs);
});
