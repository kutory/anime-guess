import test from 'node:test';
import assert from 'node:assert/strict';
import { timerClipPath } from '../src/ui/timerBar.js';

test('полное время: полоска видна вся', () => {
  assert.equal(timerClipPath(10_000, 10_000), 'inset(0 0.00% 0 0)');
});

test('половина времени: справа обрезана половина, слева остаётся', () => {
  assert.equal(timerClipPath(5_000, 10_000), 'inset(0 50.00% 0 0)');
});

test('время вышло: полоски не видно', () => {
  assert.equal(timerClipPath(0, 10_000), 'inset(0 100.00% 0 0)');
});

test('лишнее время и отрицательное значение не выходят за пределы', () => {
  assert.equal(timerClipPath(12_000, 10_000), 'inset(0 0.00% 0 0)');
  assert.equal(timerClipPath(-500, 10_000), 'inset(0 100.00% 0 0)');
});
