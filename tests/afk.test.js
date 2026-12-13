import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, advanceGame, pressGameBuzzer, submitGameAnswer, hasAfkWarning,
} from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

const ANIME = Array.from({ length: 20 }, (_, i) => i + 1);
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

function playRounds(game, count, actions) {
  let current = game;
  for (let i = 0; i < count; i += 1) current = playRound(current, actions);
  return current;
}

// Анна и Борис каждый раунд жмут и ошибаются, Вера не нажимает.
const veraIdle = { wrong: ['anna', 'boris'] };

for (const totalRounds of [10, 15]) {
  test(`${totalRounds} раундов: 3 пропуска - предупреждение, 4-й - штраф, 5-й - удаление`, () => {
    let game = playRounds(newGame(totalRounds), 2, veraIdle);
    assert.equal(hasAfkWarning(game, 'vera'), false);

    game = playRound(game, veraIdle);
    assert.equal(hasAfkWarning(game, 'vera'), true);
    assert.equal(hasAfkWarning(game, 'anna'), false);
    assert.equal(game.scores.vera, 0);

    game = playRound(game, veraIdle);
    assert.equal(game.scores.vera, -1);
    assert.ok(game.playerIds.includes('vera'));

    game = playRound(game, veraIdle);
    assert.deepEqual(game.playerIds, ['anna', 'boris']);
    assert.deepEqual(game.removedIds, ['vera']);
    assert.equal(game.scores.vera, -1); // в раунде удаления штрафа нет
    assert.equal(hasAfkWarning(game, 'vera'), false);
    assert.equal(game.phase, 'reveal'); // двое остались, игра идёт дальше
  });
}

test('5 раундов: 2 пропуска - предупреждение, 3-й - удаление, без штрафа', () => {
  let game = playRound(newGame(5), veraIdle);
  assert.equal(hasAfkWarning(game, 'vera'), false);
  game = playRound(game, veraIdle);
  assert.equal(hasAfkWarning(game, 'vera'), true);
  game = playRound(game, veraIdle);
  assert.deepEqual(game.removedIds, ['vera']);
  assert.equal(game.scores.vera, 0);
});

test('нажатие сразу убирает предупреждение и сбрасывает счётчик', () => {
  let game = playRounds(newGame(10), 3, veraIdle);
  game = advanceGame(game, game.round.finishedAt + 10_000);
  game = pressGameBuzzer(game, 'vera', game.round.deadline - 1000);
  assert.equal(game.round.answeringId, 'vera');
  assert.equal(hasAfkWarning(game, 'vera'), false);
  assert.equal(game.missedRounds.vera, 0);

  game = submitGameAnswer(game, 'vera', WRONG, game.round.deadline - 1);
  game = playRound(game); // доигрываем этот раунд без нажатий
  assert.equal(game.missedRounds.vera, 0);
});

test('нажатие, пока отвечает другой, не засчитывается', () => {
  let game = playRounds(newGame(10), 3, veraIdle);
  game = advanceGame(game, game.round.finishedAt + 10_000);
  const now = game.round.deadline - 1000;
  game = pressGameBuzzer(game, 'anna', now);
  assert.equal(pressGameBuzzer(game, 'vera', now).missedRounds.vera, 3);
});

test('раунд, где кто-то угадал, не считается пропуском и не сбрасывает счётчик', () => {
  let game = playRounds(newGame(10), 2, veraIdle);
  game = playRounds(game, 3, { right: 'anna' });
  assert.equal(game.missedRounds.vera, 2);
  assert.equal(hasAfkWarning(game, 'vera'), false);
  game = playRound(game, veraIdle);
  assert.equal(game.missedRounds.vera, 3);
  assert.equal(hasAfkWarning(game, 'vera'), true);
});

test('убранный игрок не может нажать, раунд идёт без него', () => {
  let game = playRounds(newGame(5), 3, veraIdle);
  game = advanceGame(game, game.round.finishedAt + 10_000);
  const now = game.round.deadline - 1000;
  assert.equal(pressGameBuzzer(game, 'vera', now).round.answeringId, null);

  game = playRound(game, veraIdle); // ошиблись оба оставшихся
  assert.equal(game.round.result.reason, 'allWrong');
  assert.equal(game.scores.vera, 0);
});

test('если остался один игрок, он сразу побеждает, даже с меньшим счётом', () => {
  let game = playRound(newGame(5, ['anna', 'boris']), { right: 'boris' });
  game = playRounds(game, 3, { wrong: ['anna'] });
  assert.equal(game.phase, 'finished');
  assert.equal(game.roundNumber, 4);
  assert.deepEqual(game.scores, { anna: -3, boris: 4 });
  assert.deepEqual(game.leaderIds, ['anna']);
});

test('убранный игрок не попадает в лидеры', () => {
  let game = playRound(newGame(5), { right: 'vera' });
  game = playRounds(game, 3, veraIdle);
  game = playRound(game, { right: 'anna' });
  game = advanceGame(game, game.round.finishedAt + 10_000);
  assert.equal(game.phase, 'finished');
  assert.deepEqual(game.scores, { anna: 1, boris: -3, vera: 4 });
  assert.deepEqual(game.leaderIds, ['anna']);
});

test('все AFK сразу: побеждает тот, у кого больше очков', () => {
  let game = playRound(newGame(10), { right: 'boris' });
  game = playRounds(game, 5);
  assert.equal(game.phase, 'finished');
  assert.deepEqual(game.playerIds, []);
  assert.deepEqual(game.scores, { anna: -1, boris: 3, vera: -1 });
  assert.deepEqual(game.leaderIds, ['boris']);
});

test('все AFK сразу, очков поровну: побеждает тот, у кого меньше ошибок', () => {
  // Анна раньше набрала 3 очка, но с ошибкой; Борис набрал 3 без ошибок.
  let game = playRound(newGame(10, ['anna', 'boris']), { wrong: ['anna'] });
  game = playRound(game, { right: 'anna' });
  game = advanceGame(game, game.round.finishedAt + 10_000);
  const now = game.round.deadline + 1; // открыта вторая карточка, она стоит 3
  game = pressGameBuzzer(game, 'boris', now);
  game = submitGameAnswer(game, 'boris', game.round.animeId, now);
  assert.deepEqual(game.scores, { anna: 3, boris: 3 });

  game = playRounds(game, 5);
  assert.deepEqual(game.mistakes, { anna: 1, boris: 0 });
  assert.deepEqual(game.leaderIds, ['boris']);
});

test('все AFK сразу, очков и ошибок поровну: побеждает тот, кто набрал сумму раньше', () => {
  for (const [first, second] of [['anna', 'boris'], ['boris', 'anna']]) {
    let game = playRound(newGame(10, ['anna', 'boris']), { right: first });
    game = playRound(game, { right: second });
    game = playRounds(game, 5); // штраф за AFK обоим приходит в один момент
    assert.deepEqual(game.scores, { anna: 3, boris: 3 });
    assert.deepEqual(game.leaderIds, [first]);
  }
});

test('кого убрали раньше, тот не побеждает, когда убирают остальных', () => {
  let game = playRound(newGame(15), { right: 'vera' });
  game = playRounds(game, 5, veraIdle);
  game = playRound(game, { right: 'anna' });
  game = playRounds(game, 5);
  assert.deepEqual(game.removedIds, ['vera', 'anna', 'boris']);
  assert.equal(game.scores.vera, 3);
  assert.deepEqual(game.leaderIds, ['anna']);
});

test('никто ни разу не нажал: победителя выбирает жребий, и он всегда один', () => {
  const winners = new Set();
  for (let i = 0; i < 200; i += 1) {
    const game = playRounds(newGame(5), 3);
    assert.equal(game.phase, 'finished');
    assert.equal(game.leaderIds.length, 1);
    assert.equal(game.leaderIds[0], game.lotOrder[0]);
    winners.add(game.leaderIds[0]);
  }
  assert.equal(winners.size, 3); // победить может каждый
});
