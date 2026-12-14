import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIdentity } from '../src/online/identity.js';

function createStorage() {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}

// Как navigator.locks, но только то, что нужно.
function createLocks() {
  const held = new Set();
  return {
    async request(name, options, callback) {
      if (held.has(name)) return callback(null);
      held.add(name);
      await callback({ name });
      held.delete(name);
    },
    closeTab: () => held.clear(),
  };
}

const wait = () => new Promise(setImmediate);

test('F5: вкладка остаётся тем же игроком', async () => {
  const [session, local, locks] = [createStorage(), createStorage(), createLocks()];
  const before = createIdentity({ session, local, locks, wait });
  const id = await before.createId();
  before.remember({ code: 'ABCDEF', id, nick: 'Аня' });
  locks.closeTab();
  const after = createIdentity({ session, local, locks, wait });
  assert.deepEqual(await after.recall('ABCDEF'), { code: 'ABCDEF', id, nick: 'Аня' });
  assert.equal(await after.recall('ZZZZZZ'), null);
});

test('закрытая вкладка возвращается тем же игроком, вторая открытая - новым', async () => {
  const [local, locks] = [createStorage(), createLocks()];
  const first = createIdentity({ session: createStorage(), local, locks, wait });
  const id = await first.createId();
  first.remember({ code: 'ABCDEF', id, nick: 'Аня' });

  const second = createIdentity({ session: createStorage(), local, locks, wait });
  assert.equal(await second.recall('ABCDEF'), null);

  locks.closeTab();
  const third = createIdentity({ session: createStorage(), local, locks, wait });
  assert.equal((await third.recall('ABCDEF')).id, id);
});

test('вышел из комнаты сам: в следующий раз это новый игрок', async () => {
  const [session, local, locks] = [createStorage(), createStorage(), createLocks()];
  const identity = createIdentity({ session, local, locks, wait });
  const id = await identity.createId();
  identity.remember({ code: 'ABCDEF', id, nick: 'Аня' });
  identity.forget(id);
  assert.equal(await identity.recall('ABCDEF'), null);
});
