import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, pressGameBuzzer, submitGameAnswer, COUNTDOWN_MS } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';
import { buzzState } from '../src/ui/buzzState.js';
import { statusText } from '../src/ui/gameScreen.js';

const ANIME = Array.from({ length: 40 }, (_, i) => i + 1);
const newGame = (countdownMs = 0) =>
  createGame({ rules: classicRules, animeIds: ANIME, playerIds: ['anna', 'boris'], totalRounds: 10, now: 0, countdownMs });

test('в раунде кнопку можно нажать', () => {
  assert.deepEqual(buzzState(newGame(), 'anna'), { hidden: false, enabled: true });
});

test('когда отвечаешь сам, кнопка убрана, а у остальных серая', () => {
  const game = pressGameBuzzer(newGame(), 'anna', 100);
  assert.deepEqual(buzzState(game, 'anna'), { hidden: true, enabled: false });
  assert.deepEqual(buzzState(game, 'boris'), { hidden: false, enabled: false });
});

test('после ошибки кнопка серая до конца раунда', () => {
  const game = submitGameAnswer(pressGameBuzzer(newGame(), 'anna', 100), 'anna', 999, 200);
  assert.deepEqual(buzzState(game, 'anna'), { hidden: false, enabled: false });
  assert.equal(buzzState(game, 'boris').enabled, true);
});

test('отсчёт, пауза и зритель: кнопка серая', () => {
  assert.equal(buzzState(newGame(COUNTDOWN_MS), 'anna').enabled, false);
  assert.equal(buzzState(newGame(), 'anna', { isPaused: true }).enabled, false);
  assert.equal(buzzState(newGame(), 'vera').enabled, false);
});

test('пока нажатие летит по сети, поле уже открыто и кнопка убрана', () => {
  assert.deepEqual(buzzState(newGame(), 'anna', { pressPending: true }), { hidden: true, enabled: false });
});

test('на телефоне вместо Пробела пишется «нажмите кнопку»', () => {
  const players = [{ id: 'anna', name: 'Анна', keyName: 'кнопку' }];
  assert.equal(statusText(newGame(), players, { anna: 'Анна' }, 0), 'Знаете аниме? Нажмите кнопку');
});
