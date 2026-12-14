import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classicRules } from '../src/game/modes/classic.js';
import { createGame, nextAnimeId, updateConnected } from '../src/game/game.js';
import { canPress, packState, predictGame, turnKey, unpackState, updateHostGame, WAIT_MS } from '../src/online/hostGame.js';

const START = 1_000_000;
const { cardMs, answerMs, revealMs } = classicRules;

function newGame(playerIds = ['a', 'b']) {
  const animeIds = Array.from({ length: 30 }, (_, i) => i + 1);
  return createGame({ rules: classicRules, animeIds, playerIds, totalRounds: 10, now: START });
}
const press = (id, at) => ({ press: { id, at } });

test('нажатие и верный ответ: очки за открытую карточку', () => {
  const game = newGame();
  const at = START + 1000;
  const answering = updateHostGame(game, { '1-0-0-0': press('b', at) }, at + 100);
  assert.equal(answering.round.answeringId, 'b');
  assert.equal(answering.round.deadline, at + answerMs);
  assert.equal(canPress(answering, 'a'), false);

  const turns = { '1-0-0-0': { ...press('b', at), answer: { animeId: game.round.animeId, at: at + 3000 } } };
  const done = updateHostGame(answering, turns, at + 3100);
  assert.equal(done.phase, 'reveal');
  assert.deepEqual(done.scores, { a: 0, b: 4 });
});

test('после ошибки начинается новый ход, и нажать может только другой игрок', () => {
  const at = START + 1000;
  const turns = { '1-0-0-0': { ...press('a', at), answer: { animeId: -1, at: at + 2000 } } };
  const game = updateHostGame(newGame(), turns, at + 2100);
  assert.equal(turnKey(game), '1-0-0-1');
  assert.equal(canPress(game, 'a'), false);
  assert.equal(canPress(game, 'b'), true);
  // Таймер продолжает с того же места.
  assert.equal(game.round.deadline, at + 2000 + (cardMs - 1000));
});

test('нажатие в последний момент засчитывается по старой карточке, даже если шло по сети', () => {
  const at = START + cardMs - 50;
  const waiting = updateHostGame(newGame(), undefined, START + cardMs + WAIT_MS - 1);
  assert.equal(waiting.round.openCards, 1);
  const game = updateHostGame(waiting, { '1-0-0-0': press('a', at) }, START + cardMs + WAIT_MS - 1);
  assert.equal(game.round.openCards, 1);
  assert.equal(game.round.answeringId, 'a');
});

test('сильно опоздавшее нажатие не удлиняет таймер карточки', () => {
  const opened = updateHostGame(newGame(), undefined, START + cardMs + WAIT_MS);
  assert.equal(opened.round.openCards, 2);
  const game = updateHostGame(opened, { '1-0-0-0': press('a', START + cardMs - 50) }, START + cardMs + 900);
  assert.equal(game.round.answeringId, 'a');
  assert.equal(game.round.cardMsLeft, cardMs);
});

test('не успел ответить: ошибка, опоздавший ответ не принимается', () => {
  const at = START + 1000;
  const turns = { '1-0-0-0': { ...press('a', at), answer: { animeId: 0, at: at + answerMs + 10 } } };
  const game = newGame();
  turns['1-0-0-0'].answer.animeId = game.round.animeId;
  const late = updateHostGame(game, turns, at + answerMs + 100);
  assert.equal(late.round.scores.a, -1);
  assert.equal(late.phase, 'round');
});

test('ничего не случилось: возвращается тот же объект, лишних записей в базу нет', () => {
  const game = newGame();
  assert.equal(updateHostGame(game, undefined, START + 500), game);
  const turns = { '1-0-0-0': press('a', START + 600) };
  const answering = updateHostGame(game, turns, START + 700);
  assert.equal(updateHostGame(answering, turns, START + 800), answering);
});

test('при ничьей начинается финал', () => {
  // Каждый раунд ошибаются оба.
  let game = newGame();
  const turns = {};
  for (let now = START; !game.final; now += 100) {
    if (game.phase === 'round') {
      const id = game.round.blockedIds.length === 0 ? 'a' : 'b';
      turns[turnKey(game)] ??= { ...press(id, now), answer: { animeId: -1, at: now + 500 } };
    }
    game = updateHostGame(game, turns, now);
  }
  assert.deepEqual(game.scores, { a: -10, b: -10 });
  assert.equal(game.final.number, 1);
  assert.equal(turnKey(game), '10-1-0-0');

  const at = game.round.deadline - 1000;
  const won = updateHostGame(game, { '10-1-0-0': { ...press('b', at), answer: { animeId: game.round.animeId, at: at + 500 } } }, at + 600);
  assert.equal(won.final.winnerId, 'b');
  const end = updateHostGame(won, undefined, at + 500 + revealMs + WAIT_MS);
  assert.equal(end.phase, 'finished');
  assert.equal(end.winnerId, 'b');
});

test('состояние переживает дорогу через базу', () => {
  const game = newGame();
  const copy = unpackState(packState(game, { a: 'Аня', b: 'Боря' }));
  assert.deepEqual(copy.game, game);
  const later = START + cardMs * 2 + WAIT_MS;
  assert.deepEqual(updateHostGame(copy.game, undefined, later), updateHostGame(game, undefined, later));
  assert.ok(packState(game, {}).length < 20_000 / 2);
});

test('состояние от хоста задержалось: карточка открывается вовремя, но только одна', () => {
  const game = newGame();
  assert.equal(predictGame(game, START + cardMs - 1), game);
  const shown = predictGame(game, START + cardMs);
  assert.equal(shown.round.openCards, 2);
  assert.equal(shown.round.deadline, START + cardMs * 2);
  assert.equal(turnKey(shown), turnKey(game)); // нажатие засчитается в том же ходе
  assert.equal(predictGame(game, START + cardMs * 2 + 100).round.openCards, 2);
  // Хост потом приходит к тому же самому.
  assert.deepEqual(updateHostGame(game, undefined, START + cardMs + WAIT_MS), shown);
});

test('показ ответа, таблица и следующий раунд тоже не ждут хоста', () => {
  const reveal = updateHostGame(newGame(), undefined, START + cardMs * 4 + WAIT_MS);
  assert.equal(reveal.phase, 'reveal');
  const scoreboard = predictGame(reveal, reveal.deadline);
  assert.equal(scoreboard.phase, 'scoreboard');
  const round = predictGame(scoreboard, scoreboard.deadline);
  assert.equal(round.phase, 'round');
  assert.equal(round.roundNumber, 2);
  assert.equal(round.round.animeId, nextAnimeId(reveal));
});

test('конец раунда, ответ, пауза и победа: решает только хост', () => {
  const lastCard = updateHostGame(newGame(), undefined, START + cardMs * 3 + WAIT_MS);
  assert.equal(predictGame(lastCard, START + cardMs * 5), lastCard);
  const answering = updateHostGame(newGame(), { '1-0-0-0': press('a', START + 1000) }, START + 1100);
  assert.equal(predictGame(answering, START + 1000 + answerMs + 5000), answering);
  const paused = updateConnected(newGame(), ['a'], START + 1000);
  assert.equal(predictGame(paused, START + cardMs), paused);
  const last = { ...newGame(), phase: 'scoreboard', roundNumber: 10, deadline: START, scores: { a: 4, b: 0 } };
  assert.equal(predictGame(last, START + 100), last);
});
