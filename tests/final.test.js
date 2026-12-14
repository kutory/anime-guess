import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, advanceGame, pressGameBuzzer, submitGameAnswer, hasAfkWarning, isFinalNext,
} from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

const ANIME = Array.from({ length: 20 }, (_, i) => i + 1);
const WRONG = 999;
// Для проверки финала длина игры не важна, поэтому она короткая.
const shortRules = { ...classicRules, roundOptions: [5] };

// Жмёт пробел и сразу отвечает.
function answer(game, id, isRight, now) {
  const pressed = pressGameBuzzer(game, id, now);
  return submitGameAnswer(pressed, id, isRight ? pressed.round.animeId : WRONG, now);
}

// Начало текущего раунда, пока открыта первая карточка.
const roundStart = (game) => game.round.deadline - game.round.rules.cardMs;

// Доигрывает до таблицы после последнего раунда. winners[i] угадывает раунд i.
function playToTable({ playerIds = ['anna', 'boris', 'vera'], winners, wrong = {}, animeIds = ANIME }) {
  let game = createGame({ rules: shortRules, animeIds, playerIds, totalRounds: 5, now: 0 });
  winners.forEach((winner, i) => {
    if (i > 0) game = advanceGame(game, game.deadline);
    const now = roundStart(game);
    if (wrong[i]) game = answer(game, wrong[i], false, now);
    game = answer(game, winner, true, now);
    game = advanceGame(game, game.deadline); // показ ответа прошёл, идёт таблица
  });
  return game;
}

// Анна и Борис по 8 очков, Вера 4. Анна набрала свою сумму раньше.
const tieWinners = ['anna', 'anna', 'boris', 'boris', 'vera'];
const startFinal = (options = {}) => {
  const game = playToTable({ winners: tieWinners, ...options });
  return advanceGame(game, game.deadline);
};
// Время вышло, никто не ответил, показ ответа закончился.
const skipRound = (game) => {
  const shown = advanceGame(game, roundStart(game) + game.round.rules.cards.length * game.round.rules.cardMs);
  return advanceGame(shown, shown.deadline);
};

test('без ничьей финала нет', () => {
  let game = playToTable({ winners: ['anna', 'anna', 'anna', 'boris', 'vera'] });
  assert.equal(isFinalNext(game), false);
  game = advanceGame(game, game.deadline);
  assert.equal(game.phase, 'finished');
  assert.equal(game.final, null);
  assert.equal(game.winnerId, 'anna');
});

test('при ничьей начинается финал, играют только лидеры', () => {
  const table = playToTable({ winners: tieWinners });
  assert.equal(isFinalNext(table), true);
  const game = advanceGame(table, table.deadline);
  assert.equal(game.phase, 'round');
  assert.equal(game.winnerId, null);
  assert.deepEqual(game.final, { number: 1, isDecisive: false, finalistIds: ['anna', 'boris'], winnerId: null });
  assert.equal(pressGameBuzzer(game, 'vera', roundStart(game)).round.answeringId, null);
  assert.equal(pressGameBuzzer(game, 'boris', roundStart(game)).round.answeringId, 'boris');
});

test('ничья не на первом месте финала не даёт', () => {
  const game = startFinal({ winners: ['anna', 'anna', 'anna', 'boris', 'vera'] });
  assert.equal(game.winnerId, 'anna');
});

test('финалы 1-3: одна карточка Hard на 25 секунд, каждый раз новое аниме', () => {
  let game = startFinal();
  const used = new Set(game.animeIds);
  for (const number of [1, 2, 3]) {
    assert.equal(game.final.number, number);
    assert.equal(game.final.isDecisive, false);
    assert.deepEqual(game.round.rules.cards.map((card) => card.id), ['hard']);
    assert.equal(used.has(game.round.animeId), false);
    used.add(game.round.animeId);
    const start = roundStart(game);
    assert.equal(advanceGame(game, start + 24_999).phase, 'round');
    const shown = advanceGame(game, start + 25_000);
    assert.equal(shown.phase, 'reveal');
    assert.equal(shown.deadline, start + 30_000); // таблицы между финалами нет
    game = advanceGame(shown, shown.deadline);
  }
  assert.equal(game.final.isDecisive, true);
  assert.equal(used.has(game.round.animeId), false);
});

test('кто первым ответил верно, тот победил, очки не меняются', () => {
  let game = startFinal();
  const { scores } = game;
  game = answer(game, 'boris', true, roundStart(game) + 1000);
  assert.equal(game.phase, 'reveal');
  assert.equal(game.final.winnerId, 'boris');
  game = advanceGame(game, game.deadline);
  assert.equal(game.phase, 'finished');
  assert.equal(game.winnerId, 'boris');
  assert.deepEqual(game.scores, scores);
});

test('победить можно и во втором финале', () => {
  let game = skipRound(startFinal());
  game = answer(game, 'boris', true, roundStart(game));
  assert.equal(advanceGame(game, game.deadline).winnerId, 'boris');
});

test('двое в финале: один ошибся, второй сразу побеждает', () => {
  let game = startFinal();
  game = answer(game, 'anna', false, roundStart(game));
  assert.equal(game.phase, 'reveal');
  assert.equal(game.round.result.reason, 'lastLeft');
  game = advanceGame(game, game.deadline);
  assert.equal(game.winnerId, 'boris');
  assert.equal(game.scores.anna, 8); // штрафа в финале нет
});

test('не успел ответить за 15 секунд в финале: тоже выбывает', () => {
  let game = startFinal();
  game = pressGameBuzzer(game, 'anna', roundStart(game) + 24_000);
  game = advanceGame(game, game.round.deadline);
  assert.equal(game.final.winnerId, 'boris');
});

test('трое в финале: ошибившийся не играет и в следующих финалах', () => {
  // Каждый угадал по раунду, а в двух раундах ошиблись все: очков и ошибок поровну.
  let game = createGame({ rules: shortRules, animeIds: ANIME, playerIds: ['anna', 'boris', 'vera'], totalRounds: 5, now: 0 });
  for (const winner of ['anna', 'boris', 'vera', null, null]) {
    if (game.phase !== 'round') {
      game = advanceGame(game, game.deadline); // таблица
      game = advanceGame(game, game.deadline); // новый раунд
    }
    const now = roundStart(game);
    if (winner) game = answer(game, winner, true, now);
    else for (const id of ['anna', 'boris', 'vera']) game = answer(game, id, false, now);
  }
  game = advanceGame(game, game.deadline);
  game = advanceGame(game, game.deadline);
  assert.deepEqual(game.final.finalistIds, ['anna', 'boris', 'vera']);

  game = answer(game, 'boris', false, roundStart(game));
  assert.equal(game.phase, 'round'); // двое ещё играют
  game = advanceGame(game, game.round.deadline);
  game = advanceGame(game, game.deadline);
  assert.equal(game.final.number, 2);
  assert.deepEqual(game.round.playerIds, ['anna', 'vera']);
  game = answer(game, 'vera', false, roundStart(game));
  assert.equal(advanceGame(game, game.deadline).winnerId, 'anna');
});

test('решающий финал: все 4 карточки по 10 секунд', () => {
  let game = skipRound(skipRound(skipRound(startFinal())));
  assert.equal(game.final.number, 4);
  assert.equal(game.round.rules.cards.length, 4);
  const start = roundStart(game);
  assert.equal(advanceGame(game, start + 10_000).round.openCards, 2);
  game = answer(game, 'boris', true, start + 31_000);
  assert.equal(game.round.openCards, 4);
  assert.equal(advanceGame(game, game.deadline).winnerId, 'boris');
});

const skipAllFinals = (game) => skipRound(skipRound(skipRound(skipRound(game))));

test('никто не угадал и в решающем: побеждает тот, у кого меньше ошибок', () => {
  // Анна набрала очки раньше, но ошиблась: ошибки важнее времени.
  let game = playToTable({ winners: tieWinners, wrong: { 4: 'anna' } });
  assert.deepEqual(game.scores, { anna: 7, boris: 8, vera: 4 });
  game = { ...game, scores: { ...game.scores, anna: 8 } }; // выравниваем очки, ошибка остаётся
  game = skipAllFinals(advanceGame(game, game.deadline));
  assert.equal(game.phase, 'finished');
  assert.deepEqual(game.mistakes, { anna: 1, boris: 0, vera: 0 });
  assert.equal(game.winnerId, 'boris');
});

test('никто не угадал, ошибок поровну: побеждает тот, кто раньше набрал очки', () => {
  assert.equal(skipAllFinals(startFinal()).winnerId, 'anna');
  const later = startFinal({ winners: ['boris', 'boris', 'anna', 'anna', 'vera'] });
  assert.equal(skipAllFinals(later).winnerId, 'boris');
});

test('новых аниме не хватило: играется сколько есть, потом решают ошибки и время', () => {
  const none = playToTable({ winners: tieWinners, animeIds: ANIME.slice(0, 5) });
  assert.equal(isFinalNext(none), false);
  assert.equal(advanceGame(none, none.deadline).winnerId, 'anna');

  const one = skipRound(startFinal({ animeIds: ANIME.slice(0, 6) }));
  assert.equal(one.phase, 'finished');
  assert.equal(one.winnerId, 'anna');
});

test('AFK в финале не считается', () => {
  let game = startFinal();
  const missed = game.missedRounds;
  game = skipRound(skipRound(skipRound(game)));
  assert.deepEqual(game.missedRounds, missed);
  assert.deepEqual(game.playerIds, ['anna', 'boris', 'vera']);
  assert.equal(hasAfkWarning(game, 'anna'), false);
});

test('долгий пропуск времени проходит все финалы по порядку', () => {
  const game = startFinal();
  // Три финала по 25 + 5 секунд, решающий 40 + 5.
  const end = roundStart(game) + 3 * 30_000 + 45_000;
  assert.equal(advanceGame(game, end - 1).phase, 'reveal');
  assert.equal(advanceGame(game, end).winnerId, 'anna');
});

test('состояние финала не меняется на месте и переживает превращение в текст', () => {
  const game = startFinal();
  const copy = JSON.parse(JSON.stringify(game));
  const next = answer(game, 'anna', true, roundStart(game));
  assert.deepEqual(game, copy);
  assert.deepEqual(answer(copy, 'anna', true, roundStart(copy)), next);
});
