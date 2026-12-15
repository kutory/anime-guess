import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';
import { standings } from '../src/game/standings.js';

const START = 1_000_000;
const at = (seconds) => START + seconds * 1000;
const ANIME = Array.from({ length: 40 }, (_, i) => i + 1);
const WRONG = 999;

const newGame = (options = {}) =>
  createGame({
    rules: classicRules,
    animeIds: ANIME,
    playerIds: ['anna', 'boris'],
    totalRounds: 10,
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
    now += 5_000; // 5 секунд ответ
    current = advanceGame(current, now);
  }
  return current;
}

test('по умолчанию 20 раундов, можно 10, 20 и 30', () => {
  assert.equal(newGame({ totalRounds: undefined }).totalRounds, 20);
  for (const totalRounds of [10, 20, 30]) {
    assert.equal(newGame({ totalRounds }).animeIds.length, totalRounds);
  }
  for (const totalRounds of [5, 7, 15]) {
    assert.throws(() => newGame({ totalRounds }), /число раундов/);
  }
});

test('если аниме в базе не хватает, игра не начинается', () => {
  assert.throws(() => newGame({ animeIds: [1, 2, 3, 4] }), /Не хватает аниме/);
  assert.throws(() => newGame({ animeIds: [1, 1, 2, 3, 4] }), /Не хватает аниме/);
});

test('аниме не повторяются и берутся из базы', () => {
  for (let i = 0; i < 100; i += 1) {
    const { animeIds } = newGame({ totalRounds: 30 });
    assert.equal(new Set(animeIds).size, 30);
    assert.ok(animeIds.every((id) => ANIME.includes(id)));
  }
});

test('порядок аниме случайный', () => {
  const first = newGame({ random: () => 0 }).animeIds;
  const second = newGame({ random: () => 0.99 }).animeIds;
  assert.notDeepEqual(first, second);
});

test('после раунда 5 секунд ответ, потом сразу новый раунд с другим аниме', () => {
  let game = newGame();
  const firstAnime = game.round.animeId;
  game = answer(game, 'anna', firstAnime, at(2));
  assert.equal(game.phase, 'reveal');
  assert.equal(advanceGame(game, at(6.999)).phase, 'reveal');

  game = advanceGame(game, at(7));
  assert.equal(game.phase, 'round');
  assert.equal(game.roundNumber, 2);
  assert.equal(game.round.animeId, game.animeIds[1]);
  assert.notEqual(game.round.animeId, firstAnime);
  assert.equal(game.round.openCards, 1);
  assert.equal(game.round.deadline, at(17));
});

test('очки складываются между раундами, сумма может быть меньше нуля', () => {
  let game = answer(newGame(), 'boris', WRONG, at(1));
  game = answer(game, 'anna', game.round.animeId, at(2));
  assert.deepEqual(game.scores, { anna: 4, boris: -1 });

  game = advanceGame(game, at(7)); // второй раунд
  game = answer(game, 'boris', WRONG, at(8));
  game = answer(game, 'anna', game.round.animeId, at(23)); // открыты две карточки
  assert.deepEqual(game.scores, { anna: 7, boris: -2 });
});

test('кто ошибся в прошлом раунде, в новом снова может отвечать', () => {
  let game = answer(newGame(), 'boris', WRONG, at(1));
  game = answer(game, 'anna', game.round.animeId, at(2));
  game = pressGameBuzzer(game, 'boris', at(12));
  assert.equal(game.round.answeringId, 'boris');
});

test('пока показывают ответ, пробел и ответы не работают', () => {
  const game = answer(newGame(), 'anna', WRONG, at(1));
  const reveal = answer(game, 'boris', game.round.animeId, at(2));
  assert.equal(pressGameBuzzer(reveal, 'anna', at(3)), reveal);
  assert.equal(answer(reveal, 'anna', game.round.animeId, at(3)), reveal);
});

test('после последнего раунда игра заканчивается, побеждает лучший', () => {
  const five = ['anna', 'boris', 'anna', 'anna', 'boris'];
  const game = playAll(newGame(), [...five, ...five]);
  assert.equal(game.phase, 'finished');
  assert.equal(game.roundNumber, 10);
  assert.deepEqual(game.scores, { anna: 24, boris: 16 });
  assert.equal(game.winnerId, 'anna');
  assert.equal(pressGameBuzzer(game, 'anna', at(1000)), game);
});

test('один игрок тоже может играть (для проверки на одном компьютере)', () => {
  const game = answer(newGame({ playerIds: ['anna'] }), 'anna', WRONG, at(1));
  assert.equal(game.phase, 'reveal');
  assert.deepEqual(game.scores, { anna: -1 });
});

test('долгий пропуск времени обрабатывается по порядку', () => {
  // Раунд без ответов длится 40 секунд, ответ ещё 5.
  const game = advanceGame(newGame(), at(45 + 11));
  assert.equal(game.roundNumber, 2);
  assert.equal(game.round.openCards, 2);
});

test('при ничьей перед финалом 5 секунд показывают таблицу очков', () => {
  const winners = ['anna', 'boris', 'anna', 'boris', 'anna', 'boris', 'anna', 'boris', 'anna'];
  let game = playAll(newGame(), winners);
  game = answer(game, 'boris', game.round.animeId, at(45));
  assert.equal(advanceGame(game, at(50)).phase, 'scoreboard');
  assert.equal(advanceGame(game, at(54.999)).phase, 'scoreboard');
  const final = advanceGame(game, at(55));
  assert.equal(final.phase, 'round');
  assert.equal(final.final.number, 1);
});

test('панель очков: лидер сверху, штраф виден сразу, выбывшие внизу', () => {
  const game = answer(newGame(), 'anna', WRONG, at(1));
  assert.deepEqual(game.scores, { anna: 0, boris: 0 }); // раунд ещё идёт
  assert.deepEqual(standings(game).map(({ id, score }) => [id, score]), [['boris', 0], ['anna', -1]]);
  const reveal = answer(game, 'boris', game.round.animeId, at(2));
  assert.deepEqual(standings(reveal).map(({ id, score }) => [id, score]), [['boris', 4], ['anna', -1]]);
  assert.deepEqual(standings({ ...reveal, removedIds: ['boris'] }).map(({ id }) => id), ['anna', 'boris']);
});

test('старое состояние не меняется и переживает превращение в текст', () => {
  const game = newGame();
  const copy = JSON.parse(JSON.stringify(game));
  const next = answer(game, 'anna', game.round.animeId, at(1));
  assert.deepEqual(game, copy);
  assert.deepEqual(answer(copy, 'anna', copy.round.animeId, at(1)), next);
});
