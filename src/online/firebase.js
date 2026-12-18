// Связь с Firebase Realtime Database. Только этот файл знает про Firebase:
// остальная программа вызывает createRoom и enterRoom.
import { initializeApp } from 'firebase/app';
import {
  get, getDatabase, onDisconnect, onValue, ref, remove, runTransaction, serverTimestamp, set, update,
} from 'firebase/database';
import { reservedNicks } from './hostGame.js';
import { addPlayer, randomCode } from './lobby.js';

const TIMEOUT_MS = 12_000;

// Настройки лежат в .env.local, этот файл не попадает в git.
const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

// Ошибка, текст которой можно показать игроку.
export class OnlineError extends Error {}

let app;
export function openApp() {
  if (!config.apiKey || !config.databaseURL) {
    throw new OnlineError('Игра по сети ещё не настроена: нет файла .env.local с настройками Firebase.');
  }
  app ??= initializeApp(config);
  return app;
}

export function openDatabase() {
  return getDatabase(openApp());
}

// Создаёт пустую комнату и возвращает её код.
export async function createRoom({ totalRounds }) {
  const db = openDatabase();
  const code = randomCode();
  await explainErrors(set(ref(db, `rooms/${code}`), { createdAt: serverTimestamp(), totalRounds }));
  return code;
}

// Входит в комнату. onRoom(room, isConnected) вызывается при каждом изменении.
// onKicked(текст) - если после обрыва связи вернуться не получилось.
export async function enterRoom({ code, playerId, nick, onRoom, onKicked }) {
  const db = openDatabase();
  const roomRef = ref(db, `rooms/${code}`);
  const playerRef = ref(db, `rooms/${code}/players/${playerId}`);
  let room = null;
  let isConnected = false;
  let hasEntered = false;
  let hasLeft = false;
  let joining = null;
  let clockDifference = 0; // на сколько часы сервера впереди часов компьютера

  room = (await explainErrors(get(roomRef))).val();
  if (!room?.createdAt) throw new OnlineError('Такой комнаты нет. Проверьте ссылку или создайте новую комнату.');

  // Записывает игрока в комнату. Транзакция не даст двоим занять один ник
  // или последнее место одновременно.
  async function writePlayer(newNick) {
    let problem;
    const { committed } = await runTransaction(
      ref(db, `rooms/${code}/players`),
      (players) => {
        const result = addPlayer(players, { id: playerId, nick: newNick, joinedAt: serverTimestamp() }, reservedNicks(room?.game));
        problem = result.problem;
        return result.players; // undefined отменяет запись
      },
      { applyLocally: false },
    );
    if (!committed) throw new OnlineError(problem ?? 'Не получилось войти в комнату. Попробуйте ещё раз.');
    nick = newNick;
  }

  // Сначала просим сервер убрать игрока, когда связь пропадёт, и только потом входим.
  function join() {
    joining ??= onDisconnect(playerRef)
      .remove()
      .then(() => writePlayer(nick))
      .finally(() => {
        joining = null;
      });
    return joining;
  }

  // Возвращает в комнату после обрыва связи.
  function rejoinIfMissing() {
    if (!hasEntered || hasLeft || !isConnected || joining || room?.players?.[playerId]) return;
    join().catch((error) => {
      if (hasLeft) return;
      stop();
      onKicked(toOnlineError(error).message);
    });
  }

  const unsubscribes = [
    onValue(ref(db, '.info/serverTimeOffset'), (snapshot) => {
      clockDifference = snapshot.val() ?? 0;
    }),
  ];
  function stop() {
    hasLeft = true;
    for (const unsubscribe of unsubscribes) unsubscribe();
  }

  async function leave() {
    stop();
    await joining?.catch(() => {});
    await remove(playerRef);
    await onDisconnect(playerRef).cancel();
  }

  try {
    await explainErrors(join());
  } catch (error) {
    leave().catch(() => {}); // вдруг запись дойдёт до сервера позже
    throw error;
  }
  hasEntered = true;

  unsubscribes.push(
    onValue(
      roomRef,
      (snapshot) => {
        room = snapshot.val();
        onRoom(room, isConnected);
        rejoinIfMissing();
      },
      (error) => {
        stop();
        onKicked(toOnlineError(error).message);
      },
    ),
    onValue(ref(db, '.info/connected'), (snapshot) => {
      const wasConnected = isConnected;
      isConnected = snapshot.val() === true;
      if (room) onRoom(room, isConnected);
      // Новая связь ничего не знает о прежней просьбе убрать игрока при обрыве.
      if (isConnected && !wasConnected && !joining && !hasLeft) onDisconnect(playerRef).remove().catch(() => {});
      rejoinIfMissing();
    }),
  );

  return {
    // Если игрока в комнате уже нет, ничего не записываем.
    setReady: (ready) =>
      explainErrors(
        runTransaction(playerRef, (player) => (player ? { ...player, ready } : player), { applyLocally: false }),
      ),
    setTotalRounds: (totalRounds) => explainErrors(update(roomRef, { totalRounds })),
    // changes: { difficulty }, { topAnime } или { yearFrom }
    setFilter: (changes) => explainErrors(update(roomRef, changes)),
    rename: (newNick) => explainErrors(writePlayer(newNick)),
    leave,

    // Игра. Что здесь лежит, описано в hostGame.js.
    serverNow: () => Date.now() + clockDifference,
    startGame: (game) => explainErrors(set(ref(db, `rooms/${code}/game`), game)),
    // Без ограничения времени: тот, кто вызвал, сам следит, дошла ли запись.
    writeState: (state) => set(ref(db, `rooms/${code}/game/state`), state),
    // Становится хостом, если за это время им не стал кто-то другой. Возвращает true или false.
    claimHost: async (oldKey, host) => {
      const { committed } = await explainErrors(
        runTransaction(
          ref(db, `rooms/${code}/game/host`),
          (current) => (current === null || current.key === oldKey ? host : undefined),
          { applyLocally: false },
        ),
      );
      return committed;
    },
    press: (turn, id) => writeOnce(`${turn}/press`, { id, at: serverTimestamp() }),
    answer: (turn, animeId) => writeOnce(`${turn}/answer`, { animeId, at: serverTimestamp() }),
  };

  // Записывает действие, только если его место ещё свободно: первым считается тот,
  // чья запись раньше дошла до сервера. Опоздать - не ошибка.
  // Свою запись тоже показываем только после ответа сервера (applyLocally: false).
  function writeOnce(path, value) {
    return explainErrors(
      runTransaction(ref(db, `rooms/${code}/game/turns/${path}`), (current) => (current === null ? value : undefined), {
        applyLocally: false,
      }),
    );
  }
}

// Firebase без связи ждёт бесконечно, поэтому ограничиваем время сами.
export async function explainErrors(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new OnlineError('Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.')),
      TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } catch (error) {
    throw toOnlineError(error);
  } finally {
    clearTimeout(timer);
  }
}

function toOnlineError(error) {
  if (error instanceof OnlineError) return error;
  console.error(error);
  if (/permission.denied/i.test(`${error.code} ${error.message}`)) {
    return new OnlineError('База Firebase не разрешает доступ. Проверьте, что опубликованы правила из database.rules.json.');
  }
  return new OnlineError('Не получилось связаться с сервером. Попробуйте ещё раз.');
}
