// Помнит, кем этот браузер был в каждой комнате: { code, id, nick }. По номеру (id)
// игрок возвращается в свою игру, даже если закрыл вкладку.
//
// Вкладка «занимает» номер замком браузера (Web Locks). Замок сам снимается, когда
// вкладку закрыли. Поэтому две открытые вкладки - это два разных игрока.
import { randomCode } from './lobby.js';

const KEY = 'guess-anime.rooms';
const MAX_ROOMS = 20;
const RETRIES = 5; // при обновлении страницы прежний замок снимается не мгновенно
const RETRY_MS = 200;

// session - память вкладки, local - память всего браузера (там же, где ник).
export function createIdentity({ session, local, locks, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  let mine = null; // { id, release } - номер, который занимает эта вкладка

  // Кем эта вкладка была в комнате. null - никем, нужен новый номер.
  async function recall(code) {
    const own = load(session).find((record) => record.code === code);
    if (own && (await take(own.id, RETRIES))) return own;
    for (const record of load(local)) {
      if (record.code === code && record.id !== own?.id && locks && (await take(record.id, 0))) return record;
    }
    return null;
  }

  async function createId() {
    const id = randomCode(20);
    await take(id, 0);
    return id;
  }

  // Занимает номер. false - он занят другой вкладкой.
  async function take(id, retries) {
    if (mine?.id === id) return true;
    if (!locks) {
      mine = { id, release() {} };
      return true;
    }
    for (let attempt = 0; ; attempt += 1) {
      const release = await requestLock(`guess-anime.player.${id}`);
      if (release) {
        mine?.release();
        mine = { id, release };
        return true;
      }
      if (attempt >= retries) return false;
      await wait(RETRY_MS);
    }
  }

  function requestLock(name) {
    return new Promise((resolve, reject) => {
      locks
        .request(name, { ifAvailable: true }, (lock) => {
          if (!lock) return resolve(null);
          return new Promise((release) => resolve(release)); // держим, пока не вызовут release
        })
        .catch(reject);
    });
  }

  function remember(record) {
    for (const storage of [session, local]) {
      save(storage, [record, ...load(storage).filter(({ id }) => id !== record.id)].slice(0, MAX_ROOMS));
    }
  }

  // Игрок сам вышел из комнаты.
  function forget(id) {
    for (const storage of [session, local]) save(storage, load(storage).filter((record) => record.id !== id));
    mine?.release();
    mine = null;
  }

  return { recall, createId, remember, forget };
}

function load(storage) {
  try {
    const records = JSON.parse(storage.getItem(KEY));
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

function save(storage, records) {
  try {
    storage.setItem(KEY, JSON.stringify(records));
  } catch {
    // Браузер запретил хранилище: вернуться в игру не получится, остальное работает.
  }
}
