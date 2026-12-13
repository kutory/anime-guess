import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoice } from '../src/ui/voice.js';

// Подделка браузерного распознавания: запоминает, что с ней делали.
function setup({ startError = false } = {}) {
  const started = [];
  class FakeRecognition {
    start() {
      if (startError) throw new Error('нельзя запустить');
      this.running = true;
      started.push(this);
    }
    abort() {
      this.running = false;
    }
  }
  const texts = [];
  const states = [];
  const voice = createVoice({
    Recognition: FakeRecognition,
    onText: (text) => texts.push(text),
    onChange: (state) => states.push(state),
    restartMs: 0,
  });
  return { voice, started, texts, states };
}

const say = (recognition, phrases, resultIndex = 0) =>
  recognition.onresult({ resultIndex, results: phrases.map((transcript) => [{ transcript }]) });
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

test('по умолчанию микрофон выключен и не слушает', () => {
  const { voice, started, states } = setup();
  voice.setActive(true);
  assert.deepEqual(states, ['off']);
  assert.equal(started.length, 0);
});

test('браузер без распознавания речи: включить нельзя', () => {
  const states = [];
  const voice = createVoice({ Recognition: undefined, onText() {}, onChange: (state) => states.push(state) });
  voice.setActive(true);
  voice.toggle();
  assert.deepEqual(states, ['unsupported']);
});

test('включается и выключается через toggle, слушает по-русски', () => {
  const { voice, started, states } = setup();
  voice.setActive(true);
  voice.toggle();
  assert.equal(started[0].running, true);
  assert.equal(started[0].lang, 'ru-RU');
  voice.toggle();
  assert.equal(started[0].running, false);
  assert.deepEqual(states, ['off', 'on', 'off']);
});

test('слушает только при открытом поле, но остаётся включённым', () => {
  const { voice, started, states } = setup();
  voice.setActive(true);
  voice.toggle();
  voice.setActive(false);
  assert.equal(started[0].running, false);
  voice.setActive(true);
  assert.equal(started.length, 2);
  assert.equal(started[1].running, true);
  assert.deepEqual(states, ['off', 'on']);
});

test('в поле попадает последняя фраза', () => {
  const { voice, started, texts } = setup();
  voice.setActive(true);
  voice.toggle();
  say(started[0], ['атака ', 'титанов']);
  say(started[0], ['атака титанов', ' наруто'], 1);
  say(started[0], ['  ']);
  assert.deepEqual(texts, ['атака титанов', 'наруто']);
});

test('опоздавший текст из закрытого поля не принимается', () => {
  const { voice, started, texts } = setup();
  voice.setActive(true);
  voice.toggle();
  voice.setActive(false);
  say(started[0], ['наруто']);
  voice.setActive(true);
  say(started[0], ['наруто']);
  assert.deepEqual(texts, []);
});

test('после тишины распознавание запускается снова', async () => {
  const { voice, started, states } = setup();
  voice.setActive(true);
  voice.toggle();
  started[0].onerror({ error: 'no-speech' });
  started[0].onend();
  await pause();
  assert.equal(started.length, 2);
  assert.deepEqual(states, ['off', 'on']);
});

test('если выключить сразу после тишины, снова не запускается', async () => {
  const { voice, started } = setup();
  voice.setActive(true);
  voice.toggle();
  started[0].onend();
  voice.toggle();
  await pause();
  assert.equal(started.length, 1);
});

test('ошибки выключают микрофон и объясняют причину, потом можно включить снова', async () => {
  for (const [error, state] of [['not-allowed', 'denied'], ['audio-capture', 'noMic'], ['network', 'failed']]) {
    const { voice, started, states } = setup();
    voice.setActive(true);
    voice.toggle();
    started[0].onerror({ error });
    started[0].onend();
    await pause();
    assert.equal(states.at(-1), state);
    assert.equal(started.length, 1);
    voice.toggle();
    assert.equal(states.at(-1), 'on');
    assert.equal(started.length, 2);
  }
});

test('если браузер не смог запустить распознавание, игра не ломается', () => {
  const { voice, states } = setup({ startError: true });
  voice.setActive(true);
  voice.toggle();
  assert.ok(states.includes('failed'));
  assert.equal(states.at(-1), 'failed');
});
