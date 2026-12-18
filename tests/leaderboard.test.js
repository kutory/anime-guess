import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leaderboardRow, rankLeaderboard } from '../src/online/leaderboard.js';

const row = (nick, wins, points) => ({ nick, wins, games: 9, points });

test('в строке таблицы только ник и цифры, без игр строки нет', () => {
  const profile = { nick: 'Аня', registeredAt: 5, games: 1, wins: 1, points: 3, counted: { ABCDEF: 1 } };
  assert.deepEqual(leaderboardRow(profile), { nick: 'Аня', wins: 1, games: 1, points: 3 });
  assert.equal(leaderboardRow({ ...profile, games: 0 }), null);
  assert.equal(leaderboardRow(null), null);
});

test('сначала победы, при равенстве очки', () => {
  const { top } = rankLeaderboard({ a: row('а', 1, 50), b: row('б', 2, -3), c: row('в', 1, 60) });
  assert.deepEqual(top.map(({ nick, place }) => [place, nick]), [[1, 'б'], [2, 'в'], [3, 'а']]);
});

test('в топ-20 моя строка отмечена, отдельно не повторяется', () => {
  const { top, me } = rankLeaderboard({ a: row('а', 1, 1), b: row('б', 2, 1) }, 'a');
  assert.deepEqual(top.map(({ isMe }) => isMe), [false, true]);
  assert.equal(me, null);
});

test('если я ниже двадцатого места, моя строка отдельно с моим местом', () => {
  const rows = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`p${i}`, row(`и${i}`, 100 - i, 0)]));
  const { top, me } = rankLeaderboard(rows, 'p22');
  assert.equal(top.length, 20);
  assert.equal(me.place, 23);
  assert.equal(rankLeaderboard(rows, 'гость').me, null);
});

test('пустая база - пустая таблица', () => {
  assert.deepEqual(rankLeaderboard(null, 'a'), { top: [], me: null });
});
