// Правила ника и лобби. Здесь нет ни экрана, ни Firebase, поэтому всё проверяется тестами.
// Комната: { createdAt, totalRounds, difficulty, topAnime, yearFrom, players: { [id]: { nick, joinedAt, ready } }, game }.
// Что лежит в game, описано в hostGame.js.

export const NICK_MIN = 2;
export const NICK_MAX = 16;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

// Без похожих букв и цифр (0 и O, 1 и L), чтобы код можно было продиктовать.
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

// ---------- Ник ----------

// Убирает невидимые символы и лишние пробелы.
export function cleanNick(text) {
  return text.normalize('NFC').replace(/\s+/gu, ' ').replace(/\p{C}/gu, '').trim();
}

// Текст ошибки или null, если ник подходит. nick - уже после cleanNick.
export function nickProblem(nick) {
  const length = [...nick].length;
  if (length < NICK_MIN) return `Слишком короткий ник: нужно хотя бы ${NICK_MIN} символа.`;
  if (length > NICK_MAX) return `Слишком длинный ник: можно не больше ${NICK_MAX} символов.`;
  return null;
}

// ---------- Комната ----------

// Случайная строка для кода комнаты и номера игрока.
export function randomCode(length = CODE_LENGTH) {
  const numbers = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(numbers, (number) => CODE_LETTERS[number % CODE_LETTERS.length]).join('');
}

// Код из ссылки или null, если он не похож на настоящий.
export function parseRoomCode(text) {
  const code = text?.trim().toUpperCase() ?? '';
  return code.length === CODE_LENGTH && [...code].every((letter) => CODE_LETTERS.includes(letter)) ? code : null;
}

// Добавляет игрока или меняет ему ник, если он уже в комнате.
// reserved - { [id]: ник } игроков, которых ждут обратно: их места и ники заняты.
// Возвращает { players } или { problem } с текстом ошибки.
export function addPlayer(players, { id, nick, joinedAt }, reserved = {}) {
  const current = players ?? {};
  const taken = { ...reserved };
  for (const [otherId, other] of Object.entries(current)) taken[otherId] = other.nick;
  delete taken[id];
  const otherNicks = Object.values(taken);
  if (otherNicks.some((other) => other?.toLowerCase() === nick.toLowerCase())) {
    return { problem: `Ник «${nick}» в этой комнате уже занят. Выберите другой.` };
  }
  if (otherNicks.length >= MAX_PLAYERS) return { problem: `В комнате уже ${MAX_PLAYERS} игроков, мест нет.` };
  const me = current[id] ?? { joinedAt, ready: false };
  return { players: { ...current, [id]: { ...me, nick } } };
}

// Готовит комнату к показу. Хост нигде не записан: это тот, кто в комнате дольше
// всех. Поэтому, когда он уходит, хостом сразу становится следующий.
export function readLobby(room, rules) {
  const { roundOptions, defaultRounds, difficulties, topOptions, yearOptions } = rules;
  const oneOf = (options, value, fallback) => (options.includes(value) ? value : fallback);
  const players = Object.entries(room?.players ?? {})
    .filter(([, { nick }]) => nick)
    .map(([id, { nick, joinedAt, ready }]) => ({ id, nick, joinedAt, ready: Boolean(ready) }))
    .sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  const hostId = players[0]?.id ?? null;
  return {
    players: players.map(({ id, nick, ready }) => ({ id, nick, ready, isHost: id === hostId })),
    hostId,
    // В старой комнате может быть записано число, которое больше нельзя выбрать.
    totalRounds: oneOf(roundOptions, room?.totalRounds, defaultRounds),
    // Пока хост ничего не выбрал, этих полей в комнате нет.
    difficulty: oneOf(difficulties.map(({ id }) => id), room?.difficulty, rules.defaultDifficulty),
    topAnime: oneOf(topOptions, room?.topAnime, rules.defaultTop),
    yearFrom: oneOf(yearOptions, room?.yearFrom, rules.defaultYearFrom),
    // Хосту жать «Готов» не нужно: он сам запускает игру.
    allReady: players.length >= MIN_PLAYERS && players.slice(1).every(({ ready }) => ready),
  };
}
