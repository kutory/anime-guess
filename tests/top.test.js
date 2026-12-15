import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../src/game/game.js';
import { classicRules } from '../src/game/modes/classic.js';

// Номера идут от самого популярного, как аниме в базе.
const animeIds = Array.from({ length: 1000 }, (_, i) => i + 1);
const start = (options) => createGame({ rules: classicRules, animeIds, playerIds: ['a'], totalRounds: 30, now: 0, ...options });

test('раунды и запас для финалов берутся только из выбранного топа', () => {
  for (const topAnime of classicRules.topOptions) {
    const game = start({ topAnime });
    assert.ok([...game.animeIds, ...game.finalAnimeIds].every((id) => id <= topAnime));
  }
});

test('недавно сыгранные не повторяются и внутри топа', () => {
  const first = start({ topAnime: 150 });
  const second = start({ topAnime: 150, recentIds: first.animeIds });
  assert.ok(second.animeIds.every((id) => id <= 150 && !first.animeIds.includes(id)));
});

test('в правилах Firebase разрешены ровно те варианты, что есть в игре', () => {
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'));
  const allowed = rules.rules.rooms.$code.topAnime['.validate'].match(/\d+/g).map(Number);
  assert.deepEqual(allowed, classicRules.topOptions);
});
