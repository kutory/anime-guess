// Маленькая панель очков сбоку, видна всю игру. Строка на секунду подсвечивается,
// когда игрок получил или потерял очки.
import { standings } from '../game/standings.js';
import { element, formatScore, setText } from './helpers.js';
import { playerNote } from './scoreTable.js';

const HIGHLIGHT_MS = 1_000;

export function createScorePanel(playerNames) {
  const list = element('ol', 'score-list');
  const node = element('aside', 'score-panel');
  node.append(element('h2', '', 'Очки'), list);

  const rows = new Map(); // { id игрока: строка }
  let shownOrder;

  function createRow(id) {
    const name = element('span', 'score-name', playerNames[id]);
    const note = element('span', 'player-away');
    const who = element('span', 'score-who');
    who.append(name, note);
    const value = element('strong', 'score-value');
    const item = element('li', 'score-row');
    item.append(who, value);
    const row = { item, note, value, score: undefined, timer: undefined };
    rows.set(id, row);
    return row;
  }

  return {
    node,
    update(game, awayIds) {
      const places = standings(game);
      for (const { id, score, isOut } of places) {
        const row = rows.get(id) ?? createRow(id);
        setText(row.note, playerNote(game, id, awayIds));
        row.item.classList.toggle('is-out', isOut);
        if (row.score === score) continue;
        setText(row.value, formatScore(score));
        if (row.score !== undefined) {
          clearTimeout(row.timer);
          row.item.classList.add('is-changed');
          row.timer = setTimeout(() => row.item.classList.remove('is-changed'), HIGHLIGHT_MS);
        }
        row.score = score;
      }
      const order = places.map(({ id }) => id).join();
      if (order !== shownOrder) {
        shownOrder = order;
        list.replaceChildren(...places.map(({ id }) => rows.get(id).item));
      }
    },
  };
}
