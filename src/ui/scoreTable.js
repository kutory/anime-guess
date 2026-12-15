// Таблица очков: победитель сверху, выбывшие внизу. awayIds - кто сейчас отключился.
import { element, formatScore } from './helpers.js';

// Пометка рядом с ником.
export function playerNote({ removedIds, leftIds }, id, awayIds = []) {
  if (removedIds.includes(id)) return ' (AFK)';
  if (leftIds.includes(id)) return ' (выбыл)';
  return awayIds.includes(id) ? ' (отключился)' : '';
}

export function createScoreTable(game, playerNames, awayIds = []) {
  const isRemoved = (id) => game.removedIds.includes(id) || game.leftIds.includes(id);
  const isWinner = (id) => id === game.winnerId;
  const ids = Object.keys(game.scores).sort(
    (a, b) =>
      isWinner(b) - isWinner(a) || isRemoved(a) - isRemoved(b) || game.scores[b] - game.scores[a],
  );

  const table = element('table', 'score-table');
  for (const id of ids) {
    const row = table.insertRow();
    row.append(element('td', '', playerNames[id] + playerNote(game, id, awayIds)), element('td', 'score', formatScore(game.scores[id])));
  }
  return table;
}
