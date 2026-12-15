// Логика целой игры: раунды по очереди, общий счёт, аниме без повторов, AFK, финал.
// Устроена так же, как round.js: время передаётся снаружи, состояние состоит
// из простых данных, функции возвращают новое состояние.
//
// phase (что сейчас происходит):
//   'round'      - идёт раунд, подробности лежат в round
//   'reveal'     - показываем ответ
//   'scoreboard' - показываем таблицу очков
//   'finished'   - игра окончена, победитель лежит в winnerId
//
// При ничьей после последнего раунда начинается финал. Он идёт в тех же phase
// 'round' и 'reveal', а в final лежит { number, isDecisive, finalistIds, winnerId }.
// Очки в финале не меняются, пропуски (AFK) не считаются.

import { freshFirst } from './history.js';
import { createRound, advance, pressBuzzer, removeFromRound, submitAnswer } from './round.js';

// animeIds - номера всех аниме из базы, от самого популярного. topAnime - из скольких
// первых брать аниме (фильтр «Популярность»). random можно подменить в тестах.
export function createGame({ rules, animeIds, playerIds, totalRounds = rules.defaultRounds, now, random = Math.random, recentIds = [], topAnime = Infinity }) {
  if (!rules.roundOptions.includes(totalRounds)) {
    throw new Error(`Недопустимое число раундов: ${totalRounds}`);
  }
  const uniqueIds = [...new Set(animeIds)].slice(0, topAnime);
  if (uniqueIds.length < totalRounds) {
    throw new Error(`Не хватает аниме: нужно ${totalRounds}, в базе ${uniqueIds.length}`);
  }

  // Недавно сыгранные уходят в конец очереди.
  const shuffledIds = freshFirst(shuffle(uniqueIds, random), recentIds);
  const chosenIds = shuffledIds.slice(0, totalRounds);
  return {
    rules,
    playerIds: [...playerIds], // кто сейчас в игре
    removedIds: [], // кого убрали за AFK
    missedRounds: Object.fromEntries(playerIds.map((id) => [id, 0])), // пропуски подряд
    totalRounds,
    animeIds: chosenIds, // по одному аниме на раунд
    // Запас для финалов. В маленькой базе их может быть меньше, чем нужно.
    finalAnimeIds: shuffledIds.slice(totalRounds, totalRounds + rules.final.quickCount + 1),
    final: null,
    roundNumber: 1,
    phase: 'round',
    round: createRound({ rules, animeId: chosenIds[0], playerIds, now }),
    deadline: null, // когда закончится показ ответа или таблицы
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])), // сумма за законченные раунды, вместе со штрафами за AFK
    mistakes: Object.fromEntries(playerIds.map((id) => [id, 0])), // ошибки за всю игру
    // Когда игрок последний раз получил или потерял очки за ответ, то есть набрал
    // свою сумму. Штрафы за AFK сюда не входят. Кто не отвечал - начало игры.
    scoredAt: Object.fromEntries(playerIds.map((id) => [id, now])),
    // Жребий на случай полного равенства: побеждает тот, кто стоит раньше. Тянется
    // в начале игры, чтобы в онлайне у всех игроков получился один победитель.
    lotOrder: shuffle(playerIds, random),
    winnerId: null,
    // Только для игры по сети:
    away: {}, // кто отключился и когда: { id игрока: время }
    pausedAt: null, // с какого времени игра на паузе: на связи меньше двух игроков
    excusedIds: [], // кто отключался в этом раунде: пропуск (AFK) ему не считается
    leftIds: [], // кого убрали, потому что он не вернулся
    isWalkover: false, // победа из-за того, что остальные вышли или выбыли
    restarts: 0, // сколько раз раунды начинались заново
  };
}

// Применяет всё, что должно было случиться к моменту now.
export function advanceGame(game, now) {
  // Игра могла закончиться посреди раунда, если остальные выбыли.
  if (game.phase === 'finished') return game;
  // Догоняет время внутри раунда, в том числе только что начатого.
  const catchUp = (state) => withRound(state, advance(state.round, now));
  let current = catchUp(game);
  while (current.deadline !== null && now >= current.deadline) {
    if (current.final) {
      const { winnerId, finalistIds, number } = current.final;
      current = winnerId !== null
        ? finishGame(current, winnerId)
        : catchUp(startFinal(current, finalistIds, number + 1, current.deadline));
    } else if (current.phase === 'reveal') {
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
  const round = pressBuzzer(current.round, playerId, now);
  if (round === current.round) return current; // нажатие не засчитано
  return {
    ...current,
    round,
    missedRounds: { ...current.missedRounds, [playerId]: 0 },
  };
}

// Аниме, которое, скорее всего, будет следующим: его картинки можно загрузить заранее.
// undefined, если следующего нет.
export function nextAnimeId({ final, animeIds, finalAnimeIds, roundNumber }) {
  return final ? finalAnimeIds[final.number] : animeIds[roundNumber] ?? finalAnimeIds[0];
}

// Нужно ли показывать игроку предупреждение об AFK.
export function hasAfkWarning(game, playerId) {
  return (
    !game.final &&
    game.playerIds.includes(playerId) &&
    game.missedRounds[playerId] >= game.rules.afk.warnAt
  );
}

// Будет ли после последней таблицы финал.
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
      excusedIds: [...new Set([...game.excusedIds, ...awayIds])],
    };
  }

  const expired = awayIds.filter((id) => now - current.away[id] >= game.rules.awayRemoveMs);
  if (expired.length > 0) current = removePlayers(current, expired, now);
  if (current.phase === 'finished' || current.final?.winnerId) return current;

  const shouldPause = current.playerIds.length - Object.keys(current.away).length < 2;
  if (shouldPause === (current.pausedAt !== null)) return current;
  return shouldPause
    ? { ...current, pausedAt: now }
    : { ...shiftDeadlines(current, now - current.pausedAt), pausedAt: null };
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
  return next.phase === 'round' ? withRound(next, removeFromRound(next.round, ids, next.pausedAt ?? now)) : next;
}

// Сдвигает таймеры вперёд: столько времени игра стояла на паузе.
export function shiftDeadlines(game, ms) {
  const shift = (deadline) => (deadline === null ? null : deadline + ms);
  return { ...game, deadline: shift(game.deadline), round: { ...game.round, deadline: shift(game.round.deadline) } };
}

// Начинает текущий раунд заново. Очки за него ещё не начислены, поэтому счёт не меняется.
export function restartRound(game, now) {
  const { rules, animeId } = game.round;
  const playerIds = game.final ? game.final.finalistIds : game.playerIds;
  return {
    ...game,
    round: createRound({ rules, animeId, playerIds, now }),
    deadline: null,
    restarts: game.restarts + 1,
    excusedIds: Object.keys(game.away),
  };
}

// Кладёт в игру новое состояние раунда и, если он закончился, подводит его итоги.
function withRound(game, round) {
  if (round === game.round) return game;
  if (round.phase !== 'finished') return { ...game, round };
  if (game.final) return endFinalRound(game, round);

  const scores = { ...game.scores };
  const mistakes = { ...game.mistakes };
  for (const id of game.playerIds) scores[id] += round.scores[id];
  for (const id of round.blockedIds) mistakes[id] += 1;

  const next = applyAfk({
    ...game,
    round,
    phase: 'reveal',
    deadline: round.finishedAt + game.rules.revealMs,
    scores,
    mistakes,
    scoredAt: { ...game.scoredAt, ...round.answeredAt },
  });

  if (next.playerIds.length === 0) {
    // Последних игроков убрали всех сразу: победителя выбираем среди них.
    return finishGame(next, breakTie(next, findLeaders(next, game.playerIds)));
  }
  const someoneRemoved = next.playerIds.length < game.playerIds.length;
  return someoneRemoved && next.playerIds.length === 1 ? finishWalkover(next, next.playerIds[0]) : next;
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

// Считает пропуски после законченного раунда: штрафует и убирает тех, кто AFK.
function applyAfk(game) {
  // Кто-то угадал: остальные могли не успеть нажать, пропуск им не считается.
  if (game.round.result.reason === 'correct') return game;

  const { warnAt, removeAt } = game.rules.afk;
  const missedRounds = { ...game.missedRounds };
  const scores = { ...game.scores };
  const removedNow = [];
  for (const id of game.playerIds) {
    // Раунд закончился без верного ответа, значит все нажимавшие ошиблись.
    if (game.round.blockedIds.includes(id)) continue;
    if (game.excusedIds.includes(id)) continue; // у него не было связи
    missedRounds[id] += 1;
    if (missedRounds[id] >= removeAt) removedNow.push(id);
    else if (missedRounds[id] > warnAt) scores[id] += game.rules.afkPoints;
  }
  return {
    ...game,
    missedRounds,
    scores,
    playerIds: game.playerIds.filter((id) => !removedNow.includes(id)),
    removedIds: [...game.removedIds, ...removedNow],
  };
}

function finishWalkover(game, winnerId) {
  return finishGame({ ...game, isWalkover: true }, winnerId);
}

function finishGame(game, winnerId) {
  return { ...game, phase: 'finished', deadline: null, pausedAt: null, winnerId };
}

function startNextRound(game, now) {
  return {
    ...game,
    phase: 'round',
    deadline: null,
    roundNumber: game.roundNumber + 1,
    excusedIds: Object.keys(game.away),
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
