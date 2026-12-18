import test from 'node:test';
import assert from 'node:assert/strict';
import { FLASH_MS, recentAnswers } from '../src/ui/answerFlash.js';

const round = {
  answeredAt: { anna: 1_000, boris: 2_500 },
  scores: { anna: 2, boris: -1 },
};

test('ответ показывается ровно FLASH_MS после нажатия', () => {
  assert.deepEqual(recentAnswers(round, 1_000), [{ id: 'anna', points: 2, at: 1_000 }]);
  assert.deepEqual(recentAnswers(round, 1_000 + FLASH_MS).map(({ id }) => id), ['boris']);
});

test('свежие ответы идут первыми', () => {
  const ids = recentAnswers(round, 3_000).map(({ id }) => id);
  assert.deepEqual(ids, ['boris']);
  const both = recentAnswers(round, 2_600).map(({ id }) => id);
  assert.deepEqual(both, ['boris', 'anna']);
});

test('до ответа подсветки нет', () => {
  assert.deepEqual(recentAnswers({ answeredAt: {}, scores: {} }, 5_000), []);
});
