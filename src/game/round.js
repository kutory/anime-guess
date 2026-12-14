// Логика одного раунда. Ничего не знает об экране и сама не смотрит на часы:
// текущее время (now, в миллисекундах) всегда передаётся снаружи.
// Функции не меняют старое состояние, а возвращают новое. Состояние состоит
// из простых данных, поэтому его можно будет передавать по сети.
//
// phase (что сейчас происходит):
//   'cards'     - карточки открываются, можно жать пробел
//   'answering' - игрок answeringId вводит ответ, таймер карточки на паузе
//   'finished'  - раунд окончен, итог лежит в result

export function createRound({ rules, animeId, playerIds, now }) {
  return {
    rules,
    animeId,
    playerIds: [...playerIds],
    phase: 'cards',
    openCards: 1, // первая карточка открыта сразу
    deadline: now + rules.cardMs, // когда истечёт текущий таймер
    cardMsLeft: null, // остаток таймера карточки, пока он на паузе
    answeringId: null,
    blockedIds: [], // кто уже ошибся в этом раунде
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])), // очки за этот раунд
    answeredAt: {}, // кто когда ответил (или не успел): { id игрока: время }
    finishedAt: null, // когда раунд закончился
    result: null, // { reason: 'correct' | 'allWrong' | 'timeUp' | 'lastLeft', winnerId }
  };
}

// Применяет всё, что должно было случиться к моменту now.
export function advance(round, now) {
  let current = round;
  while (current.phase !== 'finished' && now >= current.deadline) {
    if (current.phase === 'answering') {
      current = applyWrongAnswer(current, current.deadline);
    } else if (current.openCards < current.rules.cards.length) {
      current = {
        ...current,
        openCards: current.openCards + 1,
        deadline: current.deadline + current.rules.cardMs,
      };
    } else {
      current = finish(current, current.deadline, 'timeUp');
    }
  }
  return current;
}

// Игрок нажал пробел. Если сейчас нельзя, нажатие ничего не меняет.
export function pressBuzzer(round, playerId, now) {
  const current = advance(round, now);
  const allowed =
    current.phase === 'cards' &&
    current.playerIds.includes(playerId) &&
    !current.blockedIds.includes(playerId);
  if (!allowed) return current;

  return {
    ...current,
    phase: 'answering',
    answeringId: playerId,
    cardMsLeft: current.deadline - now,
    deadline: now + current.rules.answerMs,
  };
}

// Игрок выбрал аниме из подсказок. Опоздавший или чужой ответ не принимается.
export function submitAnswer(round, playerId, animeId, now) {
  const current = advance(round, now);
  if (current.phase !== 'answering' || current.answeringId !== playerId) return current;
  if (animeId !== current.animeId) return applyWrongAnswer(current, now);

  const { points } = current.rules.cards[current.openCards - 1];
  return finish(addPoints(current, playerId, points, now), now, 'correct', playerId);
}

// Убирает игроков, которые выбыли из игры посреди раунда.
export function removeFromRound(round, ids, now) {
  if (round.phase === 'finished') return round;
  // Кто отвечал и выбыл, тот не ответил.
  const current = ids.includes(round.answeringId) ? applyWrongAnswer(round, now) : round;
  if (current.phase === 'finished') return current;

  const next = { ...current, playerIds: current.playerIds.filter((id) => !ids.includes(id)) };
  const left = next.playerIds.filter((id) => !next.blockedIds.includes(id));
  if (left.length === 0) return finish(next, now, 'allWrong');
  if (left.length === 1 && next.rules.lastLeftWins) return finish(next, now, 'lastLeft', left[0]);
  return next;
}

function applyWrongAnswer(round, at) {
  const playerId = round.answeringId;
  const next = {
    ...addPoints(round, playerId, round.rules.wrongPoints, at),
    blockedIds: [...round.blockedIds, playerId],
  };
  const left = next.playerIds.filter((id) => !next.blockedIds.includes(id));
  if (left.length === 0) return finish(next, at, 'allWrong');
  // В финале последний, кто не ошибся, побеждает сразу.
  if (left.length === 1 && next.rules.lastLeftWins) return finish(next, at, 'lastLeft', left[0]);

  return {
    ...next,
    phase: 'cards',
    answeringId: null,
    deadline: at + round.cardMsLeft,
    cardMsLeft: null,
  };
}

function addPoints(round, playerId, points, at) {
  return {
    ...round,
    scores: { ...round.scores, [playerId]: round.scores[playerId] + points },
    answeredAt: { ...round.answeredAt, [playerId]: at },
  };
}

function finish(round, at, reason, winnerId = null) {
  return {
    ...round,
    phase: 'finished',
    answeringId: null,
    deadline: null,
    cardMsLeft: null,
    finishedAt: at,
    result: { reason, winnerId },
  };
}
