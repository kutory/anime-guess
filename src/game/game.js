// Логика целой игры: раунды по очереди, общий счёт, аниме без повторов, финал.
// Устроена так же, как round.js: время передаётся снаружи, состояние состоит
// из простых данных, функции возвращают новое состояние.
//
// phase (что сейчас происходит):
//   'round'      - идёт раунд, подробности лежат в round
//   'reveal'     - показываем ответ
//   'scoreboard' - таблица очков перед финалом (только при ничьей)
//   'finished'   - игра окончена, победитель лежит в winnerId
//
// Пауза хоста (любая фаза, кроме конца игры):
//   holdAt         - с какого времени стоят таймеры (null - не стоят)
//   resumeEndsAt   - когда кончится отсчёт после «Продолжить» (null - отсчёта нет)
//   pauseRequested - паузу нажали, пока вводят ответ: включится сразу после него
//   holds          - сколько раз ставили паузу, чтобы после неё начинался новый ход
// Это не то же самое, что pausedAt: там игра ждёт отключившегося.
//
// При ничьей после последнего раунда начинается финал. Он идёт в тех же phase
// 'round' и 'reveal', а в final лежит { number, isDecisive, finalistIds, winnerId }.
// Очки в финале не меняются. Молчать можно сколько угодно: за пропущенные раунды
// ничего не отнимается и из игры не убирают. Убирают только тех, кто отключился и не вернулся.

import { freshFirst } from './history.js';
import { createRound, advance, pressBuzzer, removeFromRound, submitAnswer } from './round.js';

// animeIds - номера аниме, из которых брать раунды (уже после фильтров).
// random можно подменить в тестах.
export const COUNTDOWN_MS = 3_500; // отсчёт 3, 2, 1 и «Старт!» перед первым раундом

export const RESUME_MS = 3_000; // отсчёт 3, 2, 1 после паузы

// countdownMs - сколько идёт отсчёт перед первым раундом. По умолчанию без отсчёта.
export function createGame({ rules, animeIds, playerIds, totalRounds = rules.defaultRounds, now, random = Math.random, recentIds = [], countdownMs = 0 }) {
  if (!rules.roundOptions.includes(totalRounds)) {
    throw new Error(`Недопустимое число раундов: ${totalRounds}`);
  }
  const uniqueIds = [...new Set(animeIds)];
  if (uniqueIds.length < totalRounds) {
    throw new Error(`Не хватает аниме: нужно ${totalRounds}, в базе ${uniqueIds.length}`);
  }

  // Недавно сыгранные уходят в конец очереди.
  const shuffledIds = freshFirst(shuffle(uniqueIds, random), recentIds);
  const chosenIds = shuffledIds.slice(0, totalRounds);
  return {
    rules,
    playerIds: [...playerIds], // кто сейчас в игре
    totalRounds,
    animeIds: chosenIds, // по одному аниме на раунд
    // Запас для финалов. В маленькой базе их может быть меньше, чем нужно.
    finalAnimeIds: shuffledIds.slice(totalRounds, totalRounds + rules.final.quickCount + 1),
    final: null,
    roundNumber: 1,
    // Если есть отсчёт, первый раунд начинается после него: таймер и карточки ждут.
    phase: countdownMs > 0 ? 'countdown' : 'round',
    round: createRound({ rules, animeId: chosenIds[0], playerIds, now: now + countdownMs }),
    // Когда кончится отсчёт (только во время отсчёта) или показ ответа или таблицы.
    deadline: countdownMs > 0 ? now + countdownMs : null,
    // До этого времени нажатия не засчитываются: это отсчёт.
    countdownEndsAt: countdownMs > 0 ? now + countdownMs : null,
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])), // сумма за законченные раунды
    mistakes: Object.fromEntries(playerIds.map((id) => [id, 0])), // ошибки за всю игру
    // Когда игрок последний раз получил или потерял очки за ответ, то есть набрал
    // свою сумму. Кто не отвечал - начало игры.
    scoredAt: Object.fromEntries(playerIds.map((id) => [id, now])),
    // Жребий на случай полного равенства: побеждает тот, кто стоит раньше. Тянется
    // в начале игры, чтобы в онлайне у всех игроков получился один победитель.
    lotOrder: shuffle(playerIds, random),
    winnerId: null,
    // Только для игры по сети:
    away: {}, // кто отключился и когда: { id игрока: время }
    pausedAt: null, // с какого времени игра на паузе: на связи меньше двух игроков
    leftIds: [], // кого убрали, потому что он не вернулся
    isWalkover: false, // победа из-за того, что остальные вышли или выбыли
    restarts: 0, // сколько раз раунды начинались заново
    holdAt: null,
    resumeEndsAt: null,
    pauseRequested: false,
    holds: 0,
  };
}

// Применяет всё, что должно было случиться к моменту now.
export function advanceGame(game, now) {
  // Игра могла закончиться посреди раунда, если остальные выбыли.
  if (game.phase === 'finished') return game;
  // Пауза хоста: время стоит, пока не кончится отсчёт после «Продолжить».
  if (game.holdAt != null) {
    if (game.resumeEndsAt == null || now < game.resumeEndsAt) return game;
    game = releaseHold(game, game.resumeEndsAt);
  }
  // Отсчёт: пока он идёт, ничего не происходит. Потом начинается первый раунд.
  if (game.phase === 'countdown') {
    if (now < game.deadline) return game;
    game = { ...game, phase: 'round', deadline: null };
  }
  // Догоняет время внутри раунда, в том числе только что начатого.
  // Если после ответа ждёт пауза, дальше конца ответа время не идёт.
  const catchUp = (state) => {
    const stopsAt = state.pauseRequested && state.round.phase === 'answering' ? Math.min(now, state.round.deadline) : now;
    return withRound(state, advance(state.round, stopsAt));
  };
  let current = catchUp(game);
  while (current.holdAt == null && current.deadline !== null && now >= current.deadline) {
    if (current.final) {
      const { winnerId, finalistIds, number } = current.final;
      current = winnerId !== null
        ? finishGame(current, winnerId)
        : catchUp(startFinal(current, finalistIds, number + 1, current.deadline));
    } else if (current.phase === 'reveal' && isFinalNext(current)) {
      current = {
        ...current,
        phase: 'scoreboard',
        deadline: current.deadline + current.rules.scoreboardMs,
      };
    } else if (current.roundNumber < current.totalRounds) {
      current = catchUp(startNextRound(current, current.deadline));
    } else {
      const leaders = findLeaders(current, current.playerIds);
      current = leaders.length === 1
        ? finishGame(current, leaders[0])
        : catchUp(startFinal(current, leaders, 1, current.deadline));
    }
  }
  return current;
}

// Игрок нажал пробел.
export function pressGameBuzzer(game, playerId, now) {
  const current = advanceGame(game, now);
  // Пауза, отсчёт или показ ответа: пробел не работает.
  if (current.holdAt != null || current.phase !== 'round') return current;
  const round = pressBuzzer(current.round, playerId, now);
  if (round === current.round) return current; // нажатие не засчитано
  return { ...current, round };
}

// Аниме, которое, скорее всего, будет следующим: его картинки можно загрузить заранее.
// undefined, если следующего нет.
export function nextAnimeId({ final, animeIds, finalAnimeIds, roundNumber }) {
  return final ? finalAnimeIds[final.number] : animeIds[roundNumber] ?? finalAnimeIds[0];
}

// Будет ли после последнего раунда финал.
export function isFinalNext(game) {
  return (
    !game.final &&
    game.roundNumber === game.totalRounds &&
    game.finalAnimeIds.length > 0 &&
    findLeaders(game, game.playerIds).length > 1
  );
}

// Игрок выбрал аниме из подсказок.
export function submitGameAnswer(game, playerId, animeId, now) {
  const current = advanceGame(game, now);
  return withRound(current, submitAnswer(current.round, playerId, animeId, now));
}

// ---------- Пауза хоста ----------

// Кнопка «Пауза» / «Продолжить».
export function togglePause(game, now) {
  // Пока ждут отключившегося, таймеры и так стоят: догонять время нельзя.
  const current = game.pausedAt == null ? advanceGame(game, now) : game;
  if (current.phase === 'finished') return current;
  if (current.holdAt != null) {
    // Снова пауза, пока шёл отсчёт.
    if (current.resumeEndsAt != null) return { ...current, resumeEndsAt: null, holds: current.holds + 1 };
    // Отсчитывать нечего: игра всё равно ждёт отключившегося.
    if (current.pausedAt != null) return releaseHold(current, current.pausedAt);
    return { ...current, resumeEndsAt: now + RESUME_MS };
  }
  if (current.pauseRequested) return { ...current, pauseRequested: false };
  if (current.phase === 'round' && current.round.phase === 'answering') return { ...current, pauseRequested: true };
  return startHold(current, current.pausedAt ?? now);
}

// Показывать ли на кнопке «Продолжить».
export function isPauseOn({ holdAt, resumeEndsAt, pauseRequested }) {
  return Boolean(pauseRequested) || (holdAt != null && resumeEndsAt == null);
}

function startHold(game, at) {
  return { ...game, holdAt: at, resumeEndsAt: null, pauseRequested: false, holds: (game.holds ?? 0) + 1 };
}

// Таймеры идут дальше с того же места: at - время, когда они снова пошли.
function releaseHold(game, at) {
  return { ...shiftDeadlines(game, at - game.holdAt), holdAt: null, resumeEndsAt: null };
}

// ---------- Обрывы связи (только игра по сети) ----------

// Отмечает, кто сейчас на связи, и убирает тех, кого нет слишком долго. Если на связи
// меньше двух игроков, ставит игру на паузу, а когда кто-то вернулся - продолжает
// с того же места. Если ничего не изменилось, возвращает ту же игру.
export function updateConnected(game, connectedIds, now) {
  if (game.phase === 'finished') return game;

  const awayIds = game.playerIds.filter((id) => !connectedIds.includes(id));
  const changed = awayIds.length !== Object.keys(game.away).length || awayIds.some((id) => !(id in game.away));
  let current = game;
  if (changed) {
    current = {
      ...game,
      away: Object.fromEntries(awayIds.map((id) => [id, game.away[id] ?? now])),
    };
  }

  const expired = awayIds.filter((id) => now - current.away[id] >= game.rules.awayRemoveMs);
  if (expired.length > 0) current = removePlayers(current, expired, now);
  if (current.phase === 'finished' || current.final?.winnerId) return current;

  const shouldPause = current.playerIds.length - Object.keys(current.away).length < 2;
  if (shouldPause === (current.pausedAt !== null)) return current;
  if (shouldPause) return { ...current, pausedAt: now };
  // Во время паузы хоста таймеры сдвинет она, иначе сдвиг был бы двойным.
  // Если шёл отсчёт, начинаем его заново.
  if (current.holdAt != null) {
    return { ...current, pausedAt: null, resumeEndsAt: current.resumeEndsAt == null ? null : now + RESUME_MS };
  }
  return { ...shiftDeadlines(current, now - current.pausedAt), pausedAt: null };
}

function removePlayers(game, ids, now) {
  const isLeft = (id) => !ids.includes(id);
  const next = {
    ...game,
    playerIds: game.playerIds.filter(isLeft),
    leftIds: [...game.leftIds, ...ids],
    away: Object.fromEntries(Object.entries(game.away).filter(([id]) => isLeft(id))),
  };
  // Не вернулся никто: победителя выбираем среди них.
  if (next.playerIds.length === 0) return finishGame(next, breakTie(next, findLeaders(next, game.playerIds)));
  if (next.playerIds.length === 1) return finishWalkover(next, next.playerIds[0]);

  if (next.final && next.final.winnerId === null) {
    const finalistIds = next.final.finalistIds.filter(isLeft);
    if (finalistIds.length === 0) return finishWalkover(next, breakTie(next, findLeaders(next, next.playerIds)));
    if (finalistIds.length === 1) return finishWalkover(next, finalistIds[0]);
    next.final = { ...next.final, finalistIds };
  }
  // Во время отсчёта первый раунд уже создан, из него тоже надо убрать.
  return next.phase === 'round' || next.phase === 'countdown' ? withRound(next, removeFromRound(next.round, ids, next.holdAt ?? next.pausedAt ?? now)) : next;
}

// Сдвигает таймеры вперёд: столько времени игра стояла на паузе.
export function shiftDeadlines(game, ms) {
  const shift = (deadline) => (deadline === null ? null : deadline + ms);
  const next = { ...game, deadline: shift(game.deadline), round: { ...game.round, deadline: shift(game.round.deadline) } };
  // Пауза во время отсчёта: пробел должен молчать до нового конца отсчёта.
  if (game.phase === 'countdown') next.countdownEndsAt = next.deadline;
  return next;
}

// Начинает текущий раунд заново. Очки за него ещё не начислены, поэтому счёт не меняется.
export function restartRound(game, now) {
  const { rules, animeId } = game.round;
  const playerIds = game.final ? game.final.finalistIds : game.playerIds;
  const next = {
    ...game,
    round: createRound({ rules, animeId, playerIds, now }),
    deadline: null,
    restarts: game.restarts + 1,
  };
  return game.pauseRequested ? startHold(next, now) : next;
}

// Кладёт в игру новое состояние раунда и, если он закончился, подводит его итоги.
function withRound(game, round) {
  if (round === game.round) return game;
  const next = applyRound(game, round);
  const { phase, answeringId } = game.round;
  const hasAnswered = phase === 'answering' && round.phase !== 'answering';
  if (!hasAnswered || !game.pauseRequested || next.phase === 'finished') return next;
  return startHold(next, round.answeredAt[answeringId] ?? round.finishedAt);
}

function applyRound(game, round) {
  if (round.phase !== 'finished') return { ...game, round };
  if (game.final) return endFinalRound(game, round);

  const scores = { ...game.scores };
  const mistakes = { ...game.mistakes };
  for (const id of game.playerIds) scores[id] += round.scores[id];
  for (const id of round.blockedIds) mistakes[id] += 1;

  return {
    ...game,
    round,
    phase: 'reveal',
    deadline: round.finishedAt + game.rules.revealMs,
    scores,
    mistakes,
    scoredAt: { ...game.scoredAt, ...round.answeredAt },
  };
}

// Начинает финал с номером number. Если финалы или новые аниме закончились,
// победителя определяют ошибки и время.
function startFinal(game, finalistIds, number, now) {
  const { quickCount, quickCardMs } = game.rules.final;
  const animeId = game.finalAnimeIds[number - 1];
  if (animeId === undefined) return finishGame(game, breakTie(game, finalistIds));

  const isDecisive = number > quickCount;
  const rules = isDecisive
    ? { ...game.rules, lastLeftWins: true }
    : { ...game.rules, lastLeftWins: true, cards: game.rules.cards.slice(0, 1), cardMs: quickCardMs };
  return {
    ...game,
    phase: 'round',
    deadline: null,
    final: { number, isDecisive, finalistIds, winnerId: null },
    round: createRound({ rules, animeId, playerIds: finalistIds, now }),
  };
}

// Кто ошибся, выбывает и из следующих финалов.
function endFinalRound(game, round) {
  return {
    ...game,
    round,
    phase: 'reveal',
    deadline: round.finishedAt + game.rules.revealMs,
    final: {
      ...game.final,
      finalistIds: game.final.finalistIds.filter((id) => !round.blockedIds.includes(id)),
      winnerId: round.result.winnerId,
    },
  };
}

function finishWalkover(game, winnerId) {
  return finishGame({ ...game, isWalkover: true }, winnerId);
}

function finishGame(game, winnerId) {
  return {
    ...game, phase: 'finished', deadline: null, pausedAt: null, winnerId,
    holdAt: null, resumeEndsAt: null, pauseRequested: false,
  };
}

function startNextRound(game, now) {
  return {
    ...game,
    phase: 'round',
    deadline: null,
    roundNumber: game.roundNumber + 1,
    round: createRound({
      rules: game.rules,
      animeId: game.animeIds[game.roundNumber],
      playerIds: game.playerIds,
      now,
    }),
  };
}

// У кого из ids больше всех очков.
function findLeaders(game, ids) {
  return keepLowest(ids, (id) => -game.scores[id]);
}

// Очков поровну: побеждает тот, у кого меньше ошибок, затем кто раньше набрал сумму.
// Если равно и это (никто из них ни разу не отвечал), решает жребий.
function breakTie(game, ids) {
  const fewestMistakes = keepLowest(ids, (id) => game.mistakes[id]);
  const earliest = keepLowest(fewestMistakes, (id) => game.scoredAt[id]);
  return game.lotOrder.find((id) => earliest.includes(id));
}

function keepLowest(ids, valueOf) {
  const lowest = Math.min(...ids.map(valueOf));
  return ids.filter((id) => valueOf(id) === lowest);
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
