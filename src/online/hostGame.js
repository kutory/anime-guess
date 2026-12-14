// Как браузер хоста ведёт игру по сети. Сами правила лежат в src/game, здесь только
// связь между ними и тем, что игроки записали в базу. Ни экрана, ни Firebase тут нет,
// поэтому всё проверяется тестами.
//
// В комнате игра лежит так:
//   game: {
//     id       - номер игры, у каждой новой игры свой
//     hostId   - чей браузер ведёт игру
//     state    - { game, playerNames } одной строкой. Записывает только хост.
//                Строка, а не объект: Firebase не хранит null и пустые списки.
//     turns    - действия игроков: { [ход]: { press: { id, at }, answer: { animeId, at } } }
//   }
// Ход - это один раз, когда можно нажать пробел. В каждом ходе база принимает только
// первое нажатие, поэтому двое отвечать не могут. at - время сервера Firebase.

import { advanceGame, createGame, pressGameBuzzer, submitGameAnswer } from '../game/game.js';

// Хост немного ждёт, прежде чем открыть карточку или закончить время: нажатие,
// сделанное в последний момент, ещё может быть в пути.
export const WAIT_MS = 400;

// AFK по сети пока выключен: пороги такие, что до них не дойти.
function withoutAfk(rules) {
  const never = { warnAt: Number.MAX_SAFE_INTEGER, removeAt: Number.MAX_SAFE_INTEGER };
  return { ...rules, afkByRounds: Object.fromEntries(rules.roundOptions.map((count) => [count, never])) };
}

export function createHostGame({ rules, ...options }) {
  return createGame({ rules: withoutAfk(rules), ...options });
}

// Название текущего хода. Меняется с новым раундом, финалом и после каждой ошибки.
export function turnKey({ roundNumber, final, round }) {
  return `${roundNumber}-${final?.number ?? 0}-${round.blockedIds.length}`;
}

// Может ли игрок сейчас нажать пробел.
export function canPress({ phase, round }, playerId) {
  return (
    phase === 'round' &&
    round.phase === 'cards' &&
    round.playerIds.includes(playerId) &&
    !round.blockedIds.includes(playerId)
  );
}

// Применяет действия игроков и прошедшее время. Если ничего не случилось,
// возвращает тот же самый объект.
export function updateHostGame(game, turns, now) {
  let current = game;
  for (;;) {
    const next = applyTurn(current, turns?.[turnKey(current)]);
    if (next === current) break;
    current = next;
  }
  return advanceGame(current, now - WAIT_MS);
}

function applyTurn(game, turn) {
  if (game.phase !== 'round' || !turn?.press) return game;
  const { round } = game;
  if (round.phase === 'cards') {
    // Если нажатие шло дольше WAIT_MS, карточка уже открылась: считаем, что нажали сразу после.
    const cardOpenedAt = round.deadline - round.rules.cardMs;
    return pressGameBuzzer(game, turn.press.id, Math.max(turn.press.at, cardOpenedAt));
  }
  if (round.phase === 'answering' && turn.answer) {
    return submitGameAnswer(game, round.answeringId, turn.answer.animeId, turn.answer.at);
  }
  return game;
}

export function packState(game, playerNames) {
  return JSON.stringify({ game, playerNames });
}

export function unpackState(text) {
  return JSON.parse(text);
}
