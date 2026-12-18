import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addResult, createStatsRecorder, gameResult, isGoogleUser, newProfile, signInGoogle, signInProblem,
} from '../src/online/profile.js';

const finished = { phase: 'finished', winnerId: 'a', playerIds: ['a', 'b'], scores: { a: 7, b: -1 } };
const call = { gameId: 'G1', game: finished, playerId: 'a', nick: 'Аня' };

function createStorage() {
  const items = {};
  return { getItem: (key) => items[key] ?? null, setItem: (key, value) => (items[key] = value) };
}

test('в новом профиле только ник, дата и три нуля', () => {
  assert.deepEqual(newProfile('Аня', 5), { nick: 'Аня', registeredAt: 5, games: 0, wins: 0, points: 0 });
});

test('итог игры: победа и очки с минусом, зритель и незаконченная игра не считаются', () => {
  assert.deepEqual(gameResult(finished, 'a'), { isWin: true, points: 7 });
  assert.deepEqual(gameResult(finished, 'b'), { isWin: false, points: -1 });
  assert.equal(gameResult(finished, 'зритель'), null);
  assert.equal(gameResult({ ...finished, phase: 'round' }, 'a'), null);
});

test('не доигранная до конца игра не считается', () => {
  assert.equal(gameResult({ ...finished, isWalkover: true }, 'a'), null);
  assert.equal(gameResult({ ...finished, playerIds: ['a'] }, 'b'), null); // b вышел и не вернулся
  assert.equal(gameResult({ ...finished, playerIds: ['a'], scores: { a: 7 } }, 'a'), null);
});

test('игра, уже записанная в профиль, второй раз не прибавляется', () => {
  const result = { gameId: 'ABCDEF', nick: 'y', isWin: true, points: 2 };
  const once = addResult(newProfile('x', 5), result);
  assert.equal(addResult(once, result), once);
});

test('в профиле остаются только последние 20 номеров игр', () => {
  let profile = newProfile('x', 5);
  for (let i = 1; i <= 25; i += 1) profile = addResult(profile, { gameId: `G${i}`, nick: 'x', isWin: false, points: 0 });
  assert.equal(Object.keys(profile.counted).length, 20);
  assert.equal(profile.counted.G5, undefined);
  assert.equal(profile.counted.G6, 6);
});

test('результат прибавляется, дата регистрации не меняется', () => {
  const before = { nick: 'x', registeredAt: 5, games: 2, wins: 1, points: 3 };
  assert.deepEqual(
    addResult(before, { gameId: 'G1', nick: 'y', isWin: true, points: -1 }),
    { nick: 'y', registeredAt: 5, games: 3, wins: 2, points: 2, counted: { G1: 3 } },
  );
});

test('одна игра считается один раз, даже при двух вызовах сразу и после перезагрузки', async () => {
  const storage = createStorage();
  const saved = [];
  const open = () =>
    createStatsRecorder({ storage, getUserId: async () => 'u', save: async (id, result) => saved.push([id, result]) });
  const record = open();
  await Promise.all([record(call), record(call)]);
  await open()(call);
  assert.deepEqual(saved, [['u', { gameId: 'G1', nick: 'Аня', isWin: true, points: 7 }]]);
});

test('без входа через Google игра не записывается, и после входа тоже', async () => {
  let userId = null;
  let saves = 0;
  const record = createStatsRecorder({ storage: createStorage(), getUserId: async () => userId, save: async () => (saves += 1) });
  await record(call);
  userId = 'u';
  await record(call);
  assert.equal(saves, 0);
});

test('если запись не удалась, игру можно посчитать снова', async () => {
  let attempts = 0;
  const record = createStatsRecorder({
    storage: createStorage(),
    getUserId: async () => 'u',
    save: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('нет связи');
    },
  });
  await assert.rejects(record(call));
  await record(call);
  await record(call);
  assert.equal(attempts, 2);
});

function createAuthApi(linkError) {
  const calls = [];
  class GoogleAuthProvider {
    static credentialFromError = () => 'ключ';
  }
  const step = (name, user) => async () => {
    calls.push(name);
    if (name === 'link' && linkError) throw linkError;
    return { user };
  };
  return {
    calls,
    api: {
      GoogleAuthProvider,
      linkWithPopup: step('link', 'привязанный'),
      signInWithPopup: step('popup', 'новый'),
      signInWithCredential: step('credential', 'прежний'),
    },
  };
}

test('анонимный профиль привязывается к Google', async () => {
  const { api, calls } = createAuthApi();
  assert.equal(await signInGoogle(api, { currentUser: {} }), 'привязанный');
  assert.deepEqual(calls, ['link']);
});

test('если у этого Google уже есть профиль, открывается он', async () => {
  const { api, calls } = createAuthApi({ code: 'auth/credential-already-in-use' });
  assert.equal(await signInGoogle(api, { currentUser: {} }), 'прежний');
  assert.deepEqual(calls, ['link', 'credential']);
});

test('без анонимного входа открывается обычное окно, другие ошибки не прячутся', async () => {
  assert.equal(await signInGoogle(createAuthApi().api, { currentUser: null }), 'новый');
  await assert.rejects(signInGoogle(createAuthApi({ code: 'auth/popup-blocked' }).api, { currentUser: {} }));
});

test('вошедшим считается только тот, у кого есть Google', () => {
  assert.equal(isGoogleUser(null), false);
  assert.equal(isGoogleUser({ providerData: [] }), false);
  assert.equal(isGoogleUser({ providerData: [{ providerId: 'google.com' }] }), true);
});

test('закрытое самим игроком окно - не ошибка', () => {
  assert.equal(signInProblem({ code: 'auth/popup-closed-by-user' }), '');
  assert.match(signInProblem({ code: 'auth/popup-blocked' }), /окн/);
});
