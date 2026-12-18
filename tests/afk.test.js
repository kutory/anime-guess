import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

// Молчание не наказывается: ни штрафа, ни предупреждения, ни вылета из игры.

const ANIME = Array.from({ length: 40 }, (_, i) => i + 1);
const WRONG = 999;

const newGame = (totalRounds, playerIds = ['anna', 'boris', 'vera']) =>
  createGame({ rules: classicRules, animeIds: ANIME, playerIds, totalRounds, now: 0 });

// Проводит один раунд. wrong - кто нажал и ошибся, right - кто потом угадал.
// Возвращает игру сразу после окончания раунда.
function playRound(game, { wrong = [], right = null } = {}) {
  let current = game.phase === 'round' ? game : advanceGame(game, game.round.finishedAt + 10_000);
  let now = current.round.deadline - classicRules.cardMs; // начало раунда
  for (const id of wrong) {
    current = submitGameAnswer(pressGameBuzzer(current, id, now), id, WRONG, now);
  }
  if (right) {
    current = pressGameBuzzer(current, right, now);
    return submitGameAnswer(current, right, current.round.animeId, now);
  }
  while (current.phase === 'round') {
    now = current.round.deadline;
    current = advanceGame(current, now);
  }
  return current;
}

const playRounds = (game, count, actions) => {
  let current = game;
  for (let i = 0; i < count; i += 1) current = playRound(current, actions);
  return current;
};

// Анна и Борис каждый раунд жмут и ошибаются, Вера молчит.
const veraIdle = { wrong: ['anna', 'boris'] };

for (const totalRounds of [10, 20, 30]) {
  test(`${totalRounds} раундов: молчащего не штрафуют и не убирают, и предупреждения нет`, () => {
    let game = newGame(totalRounds);
    for (let round = 1; round < totalRounds; round += 1) {
      game = playRound(game, veraIdle);
      assert.deepEqual(game.playerIds, ['anna', 'boris', 'vera']);
      assert.equal(game.scores.vera, 0);
      assert.equal(game.phase, 'reveal');
    }
    assert.equal('removedIds' in game, false);
    assert.equal('missedRounds' in game, false);
    assert.equal(classicRules.afk, undefined);
  });
}

test('молчавший много раундов потом нажимает как обычно и получает очки', () => {
  let game = playRounds(newGame(10), 7, veraIdle);
  game = playRound(game, { right: 'vera' });
  assert.equal(game.scores.vera, 4);
  assert.deepEqual(game.playerIds, ['anna', 'boris', 'vera']);
});

test('нажатие, пока отвечает другой, не засчитывается', () => {
  let game = playRounds(newGame(10), 3, veraIdle);
  game = advanceGame(game, game.round.finishedAt + 10_000);
  const now = game.round.deadline - 1000;
  game = pressGameBuzzer(game, 'anna', now);
  assert.equal(pressGameBuzzer(game, 'vera', now).round.answeringId, 'anna');
});

test('если остальные выбыли, а один молчал, он остаётся в игре и очки не меняются', () => {
  const game = playRounds(newGame(10, ['anna', 'boris']), 6, { wrong: ['anna'] });
  assert.deepEqual(game.playerIds, ['anna', 'boris']);
  assert.deepEqual(game.scores, { anna: -6, boris: 0 });
  assert.equal(game.phase, 'reveal');
});

test('никто ни разу не нажал: ничья, финалы, и победитель по жребию всегда один', () => {
  const winners = new Set();
  for (let i = 0; i < 100; i += 1) {
    let game = playRounds(newGame(10), 10);
    assert.deepEqual(game.scores, { anna: 0, boris: 0, vera: 0 });
    for (let step = 0; step < 50 && game.phase !== 'finished'; step += 1) {
      game = advanceGame(game, game.deadline ?? game.round.deadline);
    }
    assert.equal(game.phase, 'finished');
    assert.equal(game.winnerId, game.lotOrder[0]);
    winners.add(game.winnerId);
  }
  assert.equal(winners.size, 3); // победить может каждый
});
