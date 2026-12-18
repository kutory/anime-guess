import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWelcomeMemory } from '../src/online/welcome.js';

const fakeStorage = () => {
  const items = new Map();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
};

test('при новом открытии сайта экран показывается', () => {
  assert.equal(createWelcomeMemory(fakeStorage).isPassed(), false);
});

test('после выбора экран не показывается, и после обновления страницы тоже', () => {
  const storage = fakeStorage();
  createWelcomeMemory(() => storage).pass();
  assert.equal(createWelcomeMemory(() => storage).isPassed(), true);
});

test('если хранилище запрещено, выбор помнится до обновления страницы', () => {
  const memory = createWelcomeMemory(() => {
    throw new Error('запрещено');
  });
  assert.equal(memory.isPassed(), false);
  memory.pass();
  assert.equal(memory.isPassed(), true);
});
