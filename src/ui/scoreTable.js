// Таблица очков: победитель сверху, убранные за AFK внизу.
import { element, formatScore } from './helpers.js';

export function createScoreTable(game, playerNames) {
  const isRemoved = (id) => game.removedIds.includes(id);
  const isWinner = (id) => id === game.winnerId;
  const ids = Object.keys(game.scores).sort(
    (a, b) =>
      isWinner(b) - isWinner(a) || isRemoved(a) - isRemoved(b) || game.scores[b] - game.scores[a],
  );

  const table = element('table', 'score-table');
  for (const id of ids) {
    const row = table.insertRow();
    const name = isRemoved(id) ? `${playerNames[id]} (AFK)` : playerNames[id];
    row.append(element('td', '', name), element('td', 'score', formatScore(game.scores[id])));
  }
  return table;
}
