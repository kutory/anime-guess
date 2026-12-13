// Логика целой игры: раунды по очереди, общий счёт, аниме без повторов.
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
    playerIds: [...playerIds],
    totalRounds,
    animeIds: chosenIds, // по одному аниме на раунд
    roundNumber: 1,
    phase: 'round',
    round: createRound({ rules, animeId: chosenIds[0], playerIds, now }),
    deadline: null, // когда закончится показ ответа или таблицы
    scores: Object.fromEntries(playerIds.map((id) => [id, 0])), // сумма за законченные раунды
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
      current = { ...current, phase: 'finished', deadline: null, leaderIds: findLeaders(current.scores) };
    }
  }
  return current;
}

// Игрок нажал пробел.
export function pressGameBuzzer(game, playerId, now) {
  const current = advanceGame(game, now);
  return withRound(current, pressBuzzer(current.round, playerId, now));
}

// Игрок выбрал аниме из подсказок.
export function submitGameAnswer(game, playerId, animeId, now) {
  const current = advanceGame(game, now);
  return withRound(current, submitAnswer(current.round, playerId, animeId, now));
}

// Кладёт в игру новое состояние раунда. Если он закончился, прибавляет очки к общему счёту.
function withRound(game, round) {
  if (round === game.round) return game;
  if (round.phase !== 'finished') return { ...game, round };
  return {
    ...game,
    round,
    phase: 'reveal',
    deadline: round.finishedAt + game.rules.revealMs,
    scores: Object.fromEntries(
      Object.entries(game.scores).map(([id, score]) => [id, score + round.scores[id]]),
    ),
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

function findLeaders(scores) {
  const best = Math.max(...Object.values(scores));
  return Object.keys(scores).filter((id) => scores[id] === best);
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
