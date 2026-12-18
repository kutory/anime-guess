// Маленькая панель очков сбоку, видна всю игру. Строка на секунду подсвечивается,
// когда игрок получил или потерял очки. Отвечающий выделен жёлтой рамкой с микрофоном,
// а после ответа его строка на 2 секунды становится зелёной (+N) или красной (-1).
// Выбывший до конца раунда (ошибся) серый и с крестиком.
import { standings } from '../game/standings.js';
import { element, formatScore, setText } from './helpers.js';
import { recentAnswers } from './answerFlash.js';
import { playerNote } from './scoreTable.js';

const HIGHLIGHT_MS = 1_000;

const MIC_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">' +
  '<path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12z"/>' +
  '</svg>';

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
    const mic = element('span', 'score-mic');
    mic.innerHTML = MIC_SVG;
    const cross = element('span', 'score-cross', '✕');
    const delta = element('span', 'score-delta');
    const value = element('strong', 'score-value');
    const item = element('li', 'score-row');
    item.append(mic, who, cross, delta, value);
    const row = { item, note, delta, value, score: undefined, timer: undefined };
    rows.set(id, row);
    return row;
  }

  return {
    node,
    update(game, awayIds, now) {
      const { round } = game;
      const places = standings(game);
      const flashes = new Map(recentAnswers(round, now).map((answer) => [answer.id, answer.points]));
      for (const { id, score, isOut } of places) {
        const row = rows.get(id) ?? createRow(id);
        setText(row.note, playerNote(game, id, awayIds));
        row.item.classList.toggle('is-out', isOut);
        row.item.classList.toggle('is-answering', round.phase === 'answering' && id === round.answeringId);
        row.item.classList.toggle('is-blocked', round.phase !== 'finished' && round.blockedIds.includes(id));

        const points = flashes.get(id);
        row.item.classList.toggle('is-gain', points !== undefined && points > 0);
        row.item.classList.toggle('is-loss', points !== undefined && points < 0);
        if (points !== undefined) setText(row.delta, formatPoints(points));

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

// +2 или −1 с правильным знаком.
function formatPoints(points) {
  return points > 0 ? `+${points}` : formatScore(points);
}
