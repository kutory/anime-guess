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
    leaderIds: null, // у кого больше всех очков в конце; при ничьей их несколько, если убрали всех - пусто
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
  for (const id of game.playerIds) scores[id] += round.scores[id];

  const next = applyAfk({
    ...game,
    round,
    phase: 'reveal',
    deadline: round.finishedAt + game.rules.revealMs,
    scores,
  });
  const someoneRemoved = next.playerIds.length < game.playerIds.length;
  return someoneRemoved && next.playerIds.length <= 1 ? finishGame(next) : next;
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

function finishGame(game) {
  return { ...game, phase: 'finished', deadline: null, leaderIds: findLeaders(game) };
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

function findLeaders({ playerIds, scores }) {
  const best = Math.max(...playerIds.map((id) => scores[id]));
  return playerIds.filter((id) => scores[id] === best);
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
