// Таблица очков: лидеры сверху, убранные за AFK внизу.
import { element, formatScore } from './helpers.js';

export function createScoreTable(game, playerNames) {
  const isRemoved = (id) => game.removedIds.includes(id);
  const isLeader = (id) => game.leaderIds?.includes(id) ?? false;
  const ids = Object.keys(game.scores).sort(
    (a, b) =>
      isLeader(b) - isLeader(a) || isRemoved(a) - isRemoved(b) || game.scores[b] - game.scores[a],
  );

  const table = element('table', 'score-table');
  for (const id of ids) {
    const row = table.insertRow();
    const name = isRemoved(id) ? `${playerNames[id]} (AFK)` : playerNames[id];
    row.append(element('td', '', name), element('td', 'score', formatScore(game.scores[id])));
  }
  return table;
}
