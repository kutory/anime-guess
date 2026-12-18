// Экран таблицы рекордов. load() возвращает { top, me, isSignedIn } (см. rankLeaderboard).
import { element, formatScore, smallButton } from './helpers.js';

export function showLeaderboardScreen(root, { load, onBack }) {
  const screen = element('div', 'panel leaderboard');
  const status = element('p', 'muted', 'Загрузка…');
  const content = element('div', 'leader-content');
  screen.append(element('h1', '', 'Таблица рекордов'), status, content, smallButton('Назад', onBack));
  root.replaceChildren(screen);

  load().then(
    ({ top, me, isSignedIn }) => {
      const hasMine = Boolean(me) || top.some(({ isMe }) => isMe);
      status.textContent = !isSignedIn
        ? 'Войдите через Google, чтобы попасть в таблицу.'
        : hasMine ? '' : 'Сыграйте игру по сети до конца, чтобы попасть в таблицу.';
      status.hidden = !status.textContent;
      if (top.length === 0) content.append(element('p', '', 'Пока никого нет.'));
      else content.append(createTable(top, me));
    },
    (error) => {
      console.warn(error);
      status.className = 'warning';
      status.textContent = `Не получилось загрузить таблицу. ${error.message}`;
    },
  );
}

function createTable(top, me) {
  const table = element('table', 'leader-table');
  const head = element('tr', '');
  head.append(...['Место', 'Ник', 'Победы', 'Игры', 'Очки'].map((text) => element('th', '', text)));
  table.append(head, ...top.map(createRow));
  if (me) {
    const gap = element('tr', 'leader-gap');
    const cell = element('td', '', '…');
    cell.colSpan = 5;
    gap.append(cell);
    table.append(gap, createRow(me));
  }
  return table;
}

function createRow({ place, nick, wins, games, points, isMe }) {
  const row = element('tr', isMe ? 'is-me' : '');
  row.append(...[place, nick, wins, games, formatScore(points)].map((value) => element('td', '', String(value))));
  return row;
}
