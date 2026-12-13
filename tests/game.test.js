import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

const START = 1_000_000;
const at = (seconds) => START + seconds * 1000;
const ANIME = Array.from({ length: 20 }, (_, i) => i + 1);
const WRONG = 999;

const newGame = (options = {}) =>
  createGame({
    rules: classicRules,
    animeIds: ANIME,
    playerIds: ['anna', 'boris'],
    totalRounds: 5,
    now: START,
    ...options,
  });

// Игрок жмёт пробел и сразу отвечает.
function answer(game, playerId, animeId, now) {
  return submitGameAnswer(pressGameBuzzer(game, playerId, now), playerId, animeId, now);
}

// Проводит раунды до конца игры. winners[i] - кто угадал раунд i на первой карточке.
function playAll(game, winners) {
  let current = game;
  let now = START;
  for (const winner of winners) {
    current = answer(current, winner, current.round.animeId, now);
    now += 10_000; // 5 секунд ответ и 5 секунд таблица
    current = advanceGame(current, now);
  }
  return current;
}

test('по умолчанию 10 раундов, можно 5, 10 и 15', () => {
  assert.equal(newGame({ totalRounds: undefined }).totalRounds, 10);
  for (const totalRounds of [5, 10, 15]) {
    assert.equal(newGame({ totalRounds }).animeIds.length, totalRounds);
  }
  assert.throws(() => newGame({ totalRounds: 7 }), /число раундов/);
});

test('если аниме в базе не хватает, игра не начинается', () => {
  assert.throws(() => newGame({ animeIds: [1, 2, 3, 4] }), /Не хватает аниме/);
  assert.throws(() => newGame({ animeIds: [1, 1, 2, 3, 4] }), /Не хватает аниме/);
});

test('аниме не повторяются и берутся из базы', () => {
  for (let i = 0; i < 100; i += 1) {
    const { animeIds } = newGame({ totalRounds: 15 });
    assert.equal(new Set(animeIds).size, 15);
    assert.ok(animeIds.every((id) => ANIME.includes(id)));
  }
});

test('порядок аниме случайный', () => {
  const first = newGame({ random: () => 0 }).animeIds;
  const second = newGame({ random: () => 0.99 }).animeIds;
  assert.notDeepEqual(first, second);
});

test('после раунда 5 секунд ответ, потом таблица, потом новый раунд с другим аниме', () => {
  let game = newGame();
  const firstAnime = game.round.animeId;
  game = answer(game, 'anna', firstAnime, at(2));
  assert.equal(game.phase, 'reveal');
  assert.equal(advanceGame(game, at(6.999)).phase, 'reveal');
  assert.equal(advanceGame(game, at(7)).phase, 'scoreboard');
  assert.equal(advanceGame(game, at(11.999)).phase, 'scoreboard');

  game = advanceGame(game, at(12));
  assert.equal(game.phase, 'round');
  assert.equal(game.roundNumber, 2);
  assert.equal(game.round.animeId, game.animeIds[1]);
  assert.notEqual(game.round.animeId, firstAnime);
  assert.equal(game.round.openCards, 1);
  assert.equal(game.round.deadline, at(27));
});

test('очки складываются между раундами, сумма может быть меньше нуля', () => {
  let game = answer(newGame(), 'boris', WRONG, at(1));
  game = answer(game, 'anna', game.round.animeId, at(2));
  assert.deepEqual(game.scores, { anna: 4, boris: -1 });

  game = advanceGame(game, at(12)); // второй раунд
  game = answer(game, 'boris', WRONG, at(13));
  game = answer(game, 'anna', game.round.animeId, at(28)); // открыты две карточки
  assert.deepEqual(game.scores, { anna: 7, boris: -2 });
});

test('кто ошибся в прошлом раунде, в новом снова может отвечать', () => {
  let game = answer(newGame(), 'boris', WRONG, at(1));
  game = answer(game, 'anna', game.round.animeId, at(2));
  game = pressGameBuzzer(game, 'boris', at(12));
  assert.equal(game.round.answeringId, 'boris');
});

test('пока показывают ответ и таблицу, пробел и ответы не работают', () => {
  const game = answer(newGame(), 'anna', WRONG, at(1));
  const reveal = answer(game, 'boris', game.round.animeId, at(2));
  assert.equal(pressGameBuzzer(reveal, 'anna', at(3)), reveal);
  const scoreboard = advanceGame(reveal, at(7));
  assert.equal(answer(scoreboard, 'anna', game.round.animeId, at(8)), scoreboard);
});

test('после последнего раунда игра заканчивается, лидер один', () => {
  const game = playAll(newGame(), ['anna', 'boris', 'anna', 'anna', 'boris']);
  assert.equal(game.phase, 'finished');
  assert.equal(game.roundNumber, 5);
  assert.deepEqual(game.scores, { anna: 12, boris: 8 });
  assert.deepEqual(game.leaderIds, ['anna']);
  assert.equal(pressGameBuzzer(game, 'anna', at(1000)), game);
});

test('при ничьей в списке лидеров все, у кого поровну больше всех', () => {
  const game = playAll(newGame({ playerIds: ['anna', 'boris', 'vera'] }), ['anna', 'boris', 'anna', 'boris', 'vera']);
  assert.deepEqual(game.scores, { anna: 8, boris: 8, vera: 4 });
  assert.deepEqual(game.leaderIds, ['anna', 'boris']);
});

test('один игрок тоже может играть (для проверки на одном компьютере)', () => {
  const game = answer(newGame({ playerIds: ['anna'] }), 'anna', WRONG, at(1));
  assert.equal(game.phase, 'reveal');
  assert.deepEqual(game.scores, { anna: -1 });
});

test('долгий пропуск времени обрабатывается по порядку', () => {
  // Раунд без ответов длится 60 секунд, ответ и таблица ещё 10.
  const game = advanceGame(newGame(), at(70 + 16));
  assert.equal(game.roundNumber, 2);
  assert.equal(game.round.openCards, 2);

  assert.equal(advanceGame(newGame(), at(349.999)).phase, 'scoreboard');
  assert.equal(advanceGame(newGame(), at(350)).phase, 'finished');
});

test('старое состояние не меняется и переживает превращение в текст', () => {
  const game = newGame();
  const copy = JSON.parse(JSON.stringify(game));
  const next = answer(game, 'anna', game.round.animeId, at(1));
  assert.deepEqual(game, copy);
  assert.deepEqual(answer(copy, 'anna', copy.round.animeId, at(1)), next);
});
