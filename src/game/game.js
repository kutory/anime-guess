// Логика целой игры: раунды по очереди, общий счёт, аниме без повторов, AFK.
// Устроена так же, как round.js: время передаётся снаружи, состояние состоит
// из простых данных, функции возвращают новое состояние.
//
// phase (что сейчас происходит):
//   'round'      - идёт раунд, подробности лежат в round
//   'reveal'     - показываем ответ
//   'scoreboard' - показываем таблицу очков
//   'finished'   - игра окончена, лидеры лежат в leaderIds

import { createRound, advance, pressBuzzer, submitAnswer } from './round.js';

// animeIds - номера всех аниме из базы. random можно подменить в тестах.
export function createGame({ rules, animeIds, playerIds, totalRounds = rules.defaultRounds, now, random = Math.random }) {
  if (!rules.roundOptions.includes(totalRounds)) {
    throw new Error(`Недопустимое число раундов: ${totalRounds}`);
  }
  const uniqueIds = [...new Set(animeIds)];
  if (uniqueIds.length < totalRounds) {
    throw new Error(`Не хватает аниме: нужно ${totalRounds}, в базе ${uniqueIds.length}`);
  }

  const chosenIds = shuffle(uniqueIds, random).slice(0, totalRounds);
  return {
    rules,
    playerIds: [...playerIds], // кто сейчас в игре
    removedIds: [], // кого убрали за AFK
    missedRounds: Object.fromEntries(playerIds.map((id) => [id, 0])), // пропуски подряд
    totalRounds,
    animeIds: chosenIds, // по одному аниме на раунд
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
    leaderIds: null, // у кого больше всех очков в конце; при ничьей их несколько
  };
}

// Применяет всё, что должно было случиться к моменту now.
export function advanceGame(game, now) {
  let current = withRound(game, advance(game.round, now));
  while (current.deadline !== null && now >= current.deadline) {
    if (current.phase === 'reveal') {
      current = {
        ...current,
        phase: 'scoreboard',
        deadline: current.deadline + current.rules.scoreboardMs,
      };
    } else if (current.roundNumber < current.totalRounds) {
      current = startNextRound(current, current.deadline);
      current = withRound(current, advance(current.round, now));
    } else {
      current = finishGame(current);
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

// Нужно ли показывать игроку предупреждение об AFK.
export function hasAfkWarning(game, playerId) {
  return (
    game.playerIds.includes(playerId) &&
    game.missedRounds[playerId] >= afkLimits(game).warnAt
  );
}

// Игрок выбрал аниме из подсказок.
export function submitGameAnswer(game, playerId, animeId, now) {
  const current = advanceGame(game, now);
  return withRound(current, submitAnswer(current.round, playerId, animeId, now));
}

// Кладёт в игру новое состояние раунда и, если он закончился, подводит его итоги.
function withRound(game, round) {
  if (round === game.round) return game;
  if (round.phase !== 'finished') return { ...game, round };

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
  return someoneRemoved && next.playerIds.length === 1 ? finishGame(next) : next;
}

// Считает пропуски после законченного раунда: штрафует и убирает тех, кто AFK.
function applyAfk(game) {
  // Кто-то угадал: остальные могли не успеть нажать, пропуск им не считается.
  if (game.round.result.reason === 'correct') return game;

  const { warnAt, removeAt } = afkLimits(game);
  const missedRounds = { ...game.missedRounds };
  const scores = { ...game.scores };
  const removedNow = [];
  for (const id of game.playerIds) {
    // Раунд закончился без верного ответа, значит все нажимавшие ошиблись.
    if (game.round.blockedIds.includes(id)) continue;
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

function afkLimits(game) {
  return game.rules.afkByRounds[game.totalRounds];
}

function finishGame(game, leaderIds = findLeaders(game, game.playerIds)) {
  return { ...game, phase: 'finished', deadline: null, leaderIds };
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
// Возвращает список из одного игрока.
function breakTie(game, ids) {
  const fewestMistakes = keepLowest(ids, (id) => game.mistakes[id]);
  const earliest = keepLowest(fewestMistakes, (id) => game.scoredAt[id]);
  return keepLowest(earliest, (id) => game.lotOrder.indexOf(id));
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
