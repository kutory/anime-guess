// Как браузер хоста ведёт игру по сети. Сами правила лежат в src/game, здесь только
// связь между ними и тем, что игроки записали в базу. Ни экрана, ни Firebase тут нет,
// поэтому всё проверяется тестами.
//
// В комнате игра лежит так:
//   game: {
//     id       - номер игры, у каждой новой игры свой
//     host     - { id, key }: чей браузер ведёт игру и его ключ
//     state    - { key, json }. json - это { game, playerNames } одной строкой: Firebase
//                не хранит null и пустые списки. Записывает только хост. База принимает
//                запись, только если key совпал с ключом хоста. Поэтому записи прежнего
//                хоста, застрявшие при обрыве связи, игру не испортят.
//     turns    - действия игроков: { [ход]: { press: { id, at }, answer: { animeId, at } } }
//   }
// Ход - это один раз, когда можно нажать пробел. В каждом ходе база принимает только
// первое нажатие, поэтому двое отвечать не могут. at - время сервера Firebase.

import {
  advanceGame, pressGameBuzzer, RESUME_MS, restartRound, shiftDeadlines, submitGameAnswer, updateConnected,
} from '../game/game.js';

// Хост немного ждёт, прежде чем открыть карточку или закончить время: нажатие,
// сделанное в последний момент, ещё может быть в пути.
export const WAIT_MS = 400;

// Если таймер истёк настолько раньше паузы, значит хост завис ещё до неё
// и продолжать эту карточку нечестно.
const LATE_MS = 3_000;

// Название текущего хода. Меняется с новым раундом, финалом, после каждой ошибки
// когда раунд начинают заново и после паузы хоста (нажатие, застрявшее в пути
// во время паузы, не должно занять ход).
export function turnKey({ roundNumber, final, round, restarts, holds = 0 }) {
  return `${roundNumber}-${final?.number ?? 0}-${restarts + holds}-${round.blockedIds.length}`;
}

// Может ли игрок сейчас нажать пробел.
export function canPress({ phase, round, holdAt }, playerId) {
  return (
    holdAt == null &&
    phase === 'round' &&
    round.phase === 'cards' &&
    round.playerIds.includes(playerId) &&
    !round.blockedIds.includes(playerId)
  );
}

// Что показать игроку, пока новое состояние от хоста ещё в пути: если таймер истёк,
// сам открывает следующую карточку или экран. Только на один шаг вперёд. Чем закончится
// раунд или ответ, решает хост, поэтому этого не предсказывает.
export function predictGame(game, now) {
  if (game.phase === 'finished' || game.pausedAt !== null) return game;
  if (game.holdAt != null) {
    const isOver = game.resumeEndsAt != null && now >= game.resumeEndsAt;
    return isOver ? advanceGame(game, game.resumeEndsAt) : game;
  }
  const { round } = game;
  const isRound = game.phase === 'round';
  if (isRound && (round.phase !== 'cards' || round.openCards === round.rules.cards.length)) return game;
  const deadline = isRound ? round.deadline : game.deadline;
  if (now < deadline) return game;
  const next = advanceGame(game, deadline);
  return next.phase === 'finished' ? game : next;
}

// Применяет обрывы связи, действия игроков и прошедшее время. Если ничего
// не случилось, возвращает тот же самый объект.
export function updateHostGame(game, turns, now, connectedIds = game.playerIds) {
  const connected = updateConnected(game, connectedIds, now);
  if (connected.pausedAt !== null) return connected;
  const current = applyTurns(connected, turns);
  return advanceGame(current, now - WAIT_MS);
}

// Продолжает игру после того, как хоста не было с pausedAt до now.
// hostId - хост, который пропал. connectedIds - кто на связи сейчас.
export function resumeHostGame({ game, turns, hostId, connectedIds, pausedAt, now }) {
  if (game.phase === 'finished') return game;
  // Действия, которые прежний хост мог не успеть обработать.
  let current = game.pausedAt === null ? applyTurns(game, turns, pausedAt) : game;
  // Прежний хост отключился раньше, чем это заметили остальные.
  if (!connectedIds.includes(hostId)) {
    current = updateConnected(current, current.playerIds.filter((id) => id !== hostId && !(id in current.away)), pausedAt);
  }
  if (current.phase === 'finished') return current;
  // На паузе хоста таймеры посчитает она сама. Отсчёт после паузы начинаем заново.
  if (current.holdAt != null) {
    return current.resumeEndsAt == null ? current : { ...current, resumeEndsAt: now + RESUME_MS };
  }

  const deadline = current.phase === 'round' ? current.round.deadline : current.deadline;
  const isLate = current.phase === 'round' && (game.pausedAt ?? pausedAt) - deadline > LATE_MS;
  // Без прежнего хоста играть не с кем: игра останется на паузе, а таймеры сдвинутся,
  // когда кто-то вернётся.
  if (current.pausedAt !== null) return isLate ? restartRound(current, current.pausedAt) : current;
  if (current.phase !== 'round') return shiftDeadlines(current, now - Math.min(pausedAt, deadline));

  const { answeringId } = current.round;
  const answererLeft = answeringId !== null && !connectedIds.includes(answeringId);
  return isLate || answererLeft ? restartRound(current, now) : shiftDeadlines(current, now - pausedAt);
}

// until - действия позже этого времени пока не трогать.
function applyTurns(game, turns, until = Infinity) {
  let current = game;
  for (;;) {
    const next = applyTurn(current, turns?.[turnKey(current)], until);
    if (next === current) return current;
    current = next;
  }
}

function applyTurn(game, turn, until) {
  if (game.phase !== 'round' || !turn?.press || turn.press.at > until) return game;
  const { round } = game;
  if (round.phase === 'cards') {
    // Нажатие во время отсчёта не засчитывается, даже если хост обработал его позже.
    if (turn.press.at < game.countdownEndsAt) return game;
    // Если нажатие шло дольше WAIT_MS, карточка уже открылась: считаем, что нажали сразу после.
    const cardOpenedAt = round.deadline - round.rules.cardMs;
    return pressGameBuzzer(game, turn.press.id, Math.max(turn.press.at, cardOpenedAt));
  }
  if (round.phase === 'answering' && turn.answer && turn.answer.at <= until) {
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

// За кем в комнате держат место и ник: игроки незаконченной игры, даже если они
// сейчас отключились. Возвращает { [id]: ник }.
export function reservedNicks(gameNode) {
  if (!gameNode?.state?.json) return {};
  const { game, playerNames } = unpackState(gameNode.state.json);
  if (game.phase === 'finished') return {};
  return Object.fromEntries(game.playerIds.map((id) => [id, playerNames[id]]));
}
