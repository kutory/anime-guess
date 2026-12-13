import test from 'node:test';
import assert from 'node:assert/strict';
import { createRound, advance, pressBuzzer, submitAnswer } from '../src/game/round.js';
import { classicRules } from '../src/game/modes/classic.js';

const RIGHT = 100;
const WRONG = 200;
const START = 1_000_000;
const at = (seconds) => START + seconds * 1000;

const newRound = (playerIds = ['anna', 'boris']) =>
  createRound({ rules: classicRules, animeId: RIGHT, playerIds, now: START });

test('в начале открыта одна карточка, у всех 0 очков', () => {
  const round = newRound();
  assert.equal(round.phase, 'cards');
  assert.equal(round.openCards, 1);
  assert.deepEqual(round.scores, { anna: 0, boris: 0 });
});

test('карточки открываются каждые 15 секунд', () => {
  const round = newRound();
  assert.equal(advance(round, at(14.999)).openCards, 1);
  assert.equal(advance(round, at(15)).openCards, 2);
  assert.equal(advance(round, at(30)).openCards, 3);
  assert.equal(advance(round, at(45)).openCards, 4);
});

test('после последней карточки время выходит, очков никто не получает', () => {
  assert.equal(advance(newRound(), at(59.999)).phase, 'cards');
  const round = advance(newRound(), at(60));
  assert.equal(round.phase, 'finished');
  assert.deepEqual(round.result, { reason: 'timeUp', winnerId: null });
  assert.deepEqual(round.scores, { anna: 0, boris: 0 });
});

for (const [seconds, points] of [[1, 4], [16, 3], [31, 2], [46, 1]]) {
  test(`правильный ответ на ${seconds}-й секунде даёт +${points}`, () => {
    let round = pressBuzzer(newRound(), 'anna', at(seconds));
    round = submitAnswer(round, 'anna', RIGHT, at(seconds + 1));
    assert.equal(round.phase, 'finished');
    assert.deepEqual(round.result, { reason: 'correct', winnerId: 'anna' });
    assert.deepEqual(round.scores, { anna: points, boris: 0 });
  });
}

test('отвечает тот, кто нажал первым, второе нажатие не считается', () => {
  let round = pressBuzzer(newRound(), 'anna', at(1));
  round = pressBuzzer(round, 'boris', at(2));
  assert.equal(round.answeringId, 'anna');
  assert.equal(round.deadline, at(11));
});

test('чужой ответ и ответ без нажатия пробела не принимаются', () => {
  const idle = newRound();
  assert.equal(submitAnswer(idle, 'anna', RIGHT, at(1)), idle);
  const answering = pressBuzzer(idle, 'anna', at(1));
  assert.equal(submitAnswer(answering, 'boris', RIGHT, at(2)), answering);
});

test('посторонний не может нажать пробел', () => {
  assert.equal(pressBuzzer(newRound(), 'stranger', at(1)).phase, 'cards');
});

test('пока игрок отвечает, таймер карточки стоит, потом идёт с того же места', () => {
  let round = pressBuzzer(newRound(), 'anna', at(10)); // до карточки оставалось 5 секунд
  assert.equal(advance(round, at(18)).openCards, 1);
  round = submitAnswer(round, 'anna', WRONG, at(18));
  assert.equal(round.phase, 'cards');
  assert.equal(advance(round, at(22.999)).openCards, 1);
  assert.equal(advance(round, at(23)).openCards, 2);
});

test('ошибка: −1 очко, игрок заблокирован, остальные продолжают', () => {
  let round = pressBuzzer(newRound(), 'anna', at(1));
  round = submitAnswer(round, 'anna', WRONG, at(2));
  assert.equal(round.scores.anna, -1);
  assert.equal(pressBuzzer(round, 'anna', at(3)).phase, 'cards');

  round = pressBuzzer(round, 'boris', at(4));
  round = submitAnswer(round, 'boris', RIGHT, at(5));
  assert.deepEqual(round.scores, { anna: -1, boris: 4 });
});

test('не успел за 10 секунд: то же, что ошибка', () => {
  let round = pressBuzzer(newRound(), 'anna', at(1));
  assert.equal(advance(round, at(10.999)).phase, 'answering');
  round = submitAnswer(round, 'anna', RIGHT, at(11)); // опоздал
  assert.equal(round.phase, 'cards');
  assert.equal(round.scores.anna, -1);
  assert.deepEqual(round.blockedIds, ['anna']);
});

test('если ошиблись все, раунд заканчивается', () => {
  let round = pressBuzzer(newRound(), 'anna', at(1));
  round = submitAnswer(round, 'anna', WRONG, at(2));
  round = pressBuzzer(round, 'boris', at(3));
  round = submitAnswer(round, 'boris', WRONG, at(4));
  assert.equal(round.phase, 'finished');
  assert.deepEqual(round.result, { reason: 'allWrong', winnerId: null });
  assert.deepEqual(round.scores, { anna: -1, boris: -1 });
});

test('долгий пропуск времени обрабатывается по порядку', () => {
  // Нажал на 10-й, не ответил до 20-й, осталось 5 секунд: карточка 2 на 25-й, 3 на 40-й.
  const round = advance(pressBuzzer(newRound(), 'anna', at(10)), at(41));
  assert.equal(round.scores.anna, -1);
  assert.equal(round.openCards, 3);
});

test('после конца раунда ничего не меняется', () => {
  const round = advance(newRound(), at(60));
  assert.equal(pressBuzzer(round, 'anna', at(61)), round);
  assert.equal(submitAnswer(round, 'anna', RIGHT, at(62)), round);
});

test('старое состояние не меняется и переживает превращение в текст', () => {
  const round = newRound();
  const copy = JSON.parse(JSON.stringify(round));
  const pressed = pressBuzzer(round, 'anna', at(1));
  assert.deepEqual(round, copy);
  assert.deepEqual(pressBuzzer(copy, 'anna', at(1)), pressed);
});
