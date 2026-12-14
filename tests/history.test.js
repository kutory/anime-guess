import test from 'node:test';
import assert from 'node:assert/strict';
import { freshFirst, loadPlayed, rememberPlayed } from '../src/game/history.js';
import { createGame } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

const memory = () => {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
};

test('сыгранные аниме запоминаются по порядку и без повторов', () => {
  const storage = memory();
  for (const id of [1, 2, 1]) rememberPlayed(id, storage);
  assert.deepEqual(loadPlayed(storage), [2, 1]);
});

test('сначала новые аниме, потом самые давние из сыгранных', () => {
  assert.deepEqual(freshFirst([1, 2, 3, 4], [4, 2]), [1, 3, 4, 2]);
});

test('следующая игра не повторяет прошлую, пока есть новые аниме', () => {
  const animeIds = Array.from({ length: 60 }, (_, i) => i + 1);
  const start = (recentIds) => createGame({ rules: classicRules, animeIds, playerIds: ['a'], totalRounds: 20, now: 0, recentIds });
  const first = start([]);
  const second = start(first.animeIds);
  assert.equal(second.animeIds.filter((id) => first.animeIds.includes(id)).length, 0);
});
