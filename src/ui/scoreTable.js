// Таблица очков: победитель сверху, выбывшие внизу. awayIds - кто сейчас отключился.
import { element, formatScore } from './helpers.js';

export function createScoreTable(game, playerNames, awayIds = []) {
  const isRemoved = (id) => game.removedIds.includes(id) || game.leftIds.includes(id);
  const note = (id) => {
    if (game.removedIds.includes(id)) return ' (AFK)';
    if (game.leftIds.includes(id)) return ' (выбыл)';
    return awayIds.includes(id) ? ' (отключился)' : '';
  };
  const isWinner = (id) => id === game.winnerId;
  const ids = Object.keys(game.scores).sort(
    (a, b) =>
      isWinner(b) - isWinner(a) || isRemoved(a) - isRemoved(b) || game.scores[b] - game.scores[a],
  );

  const table = element('table', 'score-table');
  for (const id of ids) {
    const row = table.insertRow();
    row.append(element('td', '', playerNames[id] + note(id)), element('td', 'score', formatScore(game.scores[id])));
  }
  return table;
}
