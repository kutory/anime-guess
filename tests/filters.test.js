import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { animePool, chosenFilter, filterText, neededAnime, poolProblem } from '../src/game/filters.js';
import { createGame } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

// 1000 аниме по популярности: каждое десятое 1999 года, остальные 2015-го.
const base = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, year: i % 10 === 9 ? 1999 : 2015 }));
const preset = (difficulty) => chosenFilter(classicRules, { difficulty, topAnime: 150, yearFrom: 2000 });

test('готовые сложности задают только популярность, а «Своя» - то, что выбрал хост', () => {
  assert.deepEqual(preset('easy'), { top: 100, yearFrom: 0 });
  assert.deepEqual(preset('medium'), { top: 200, yearFrom: 0 });
  assert.deepEqual(preset('hard'), { top: 500, yearFrom: 0 });
  assert.deepEqual(preset('expert'), { top: 1000, yearFrom: 0 });
  assert.deepEqual(preset('custom'), { top: 150, yearFrom: 2000 });
});

test('сначала топ по популярности, потом из него нужные годы', () => {
  const recent = animePool(base, { top: 100, yearFrom: 2010 });
  assert.equal(recent.length, 90);
  assert.ok(recent.every((id) => id <= 100 && id % 10 !== 0));
  assert.equal(animePool(base, preset('easy')).length, 100);
  assert.equal(animePool(base, preset('expert')).length, 1000);
});

test('аниме без года проходит только при «все годы»', () => {
  const list = [{ id: 1, year: null }, { id: 2 }, { id: 3, year: 2020 }];
  assert.deepEqual(animePool(list, { top: 10, yearFrom: 2000 }), [3]);
  assert.deepEqual(animePool(list, { top: 10, yearFrom: 0 }), [1, 2, 3]);
});

test('раунды и запас для финалов берутся только из подходящих аниме', () => {
  const pool = animePool(base, preset('easy'));
  const game = createGame({ rules: classicRules, animeIds: pool, playerIds: ['a'], totalRounds: 30, now: 0 });
  assert.equal(game.finalAnimeIds.length, 4);
  assert.ok([...game.animeIds, ...game.finalAnimeIds].every((id) => pool.includes(id)));
});

test('если аниме не хватает на раунды и финалы, есть предупреждение', () => {
  assert.equal(neededAnime(classicRules, 30), 34);
  assert.match(poolProblem(classicRules, 33, 30), /только 33.*нужно 34/);
  assert.equal(poolProblem(classicRules, 34, 30), null);
});

test('подпись под кнопками сложности', () => {
  assert.equal(filterText(classicRules, preset('medium'), 1000), 'топ-200, все годы');
  assert.equal(filterText(classicRules, preset('expert'), 1000), 'все 1000, все годы');
  assert.equal(filterText(classicRules, preset('custom'), 1000), 'топ-150, с 2000 года');
});

test('на настоящей базе аниме хватает при любом выборе', () => {
  const { anime } = JSON.parse(readFileSync(new URL('../public/data/anime.json', import.meta.url), 'utf8'));
  const needed = neededAnime(classicRules, Math.max(...classicRules.roundOptions));
  for (const top of [100, 200, ...classicRules.topOptions]) {
    for (const yearFrom of classicRules.yearOptions) assert.ok(animePool(anime, { top, yearFrom }).length >= needed);
  }
});

test('в правилах Firebase разрешены ровно те варианты, что есть в игре', () => {
  const room = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules.rooms.$code;
  const allowed = (field) => room[field]['.validate'].match(/'\w+'|\d+/g).map((value) => value.replaceAll("'", ''));
  assert.deepEqual(allowed('difficulty'), classicRules.difficulties.map(({ id }) => id));
  assert.deepEqual(allowed('topAnime'), classicRules.topOptions.map(String));
  assert.deepEqual(allowed('yearFrom'), classicRules.yearOptions.map(String));
});
