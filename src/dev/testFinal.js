// ВРЕМЕННО, только для проверки: игра сразу перед финалом на двух игроков
// за одним компьютером. Когда заработает онлайн, этот файл можно удалить
// вместе с кнопкой в src/main.js.
import { createGame } from '../game/game.js';

export const TEST_PLAYERS = [
  { id: 'p1', name: 'Игрок 1', key: 'Space', keyName: 'ПРОБЕЛ' },
  { id: 'p2', name: 'Игрок 2', key: 'ArrowRight', keyName: 'стрелка →' },
];

// Показывает последнюю таблицу, где у обоих по 8 очков. У игрока 1 на одну ошибку
// больше, поэтому, если в финалах никто не ответит, победит игрок 2.
export function createTestFinal({ rules, animeIds, now }) {
  const totalRounds = rules.roundOptions[0];
  const game = createGame({ rules, animeIds, playerIds: TEST_PLAYERS.map(({ id }) => id), totalRounds, now });
  return {
    ...game,
    // Раунды уже «сыграны», поэтому их аниме можно отдать финалам.
    finalAnimeIds: game.animeIds.slice(0, rules.final.quickCount + 1),
    roundNumber: totalRounds,
    phase: 'scoreboard',
    deadline: now + rules.scoreboardMs,
    round: { ...game.round, phase: 'finished', deadline: null, finishedAt: now, result: { reason: 'timeUp', winnerId: null } },
    scores: { p1: 8, p2: 8 },
    mistakes: { p1: 1, p2: 0 },
  };
}
