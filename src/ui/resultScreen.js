// Экран в конце игры: победитель и итоговая таблица.
import { element } from './helpers.js';
import { createScoreTable } from './scoreTable.js';

export function showResultScreen(root, { game, playerId, playerNames, onRestart }) {
  const winners = game.leaderIds.map((id) => playerNames[id]).join(', ');
  const panel = element('section', 'panel');
  panel.append(
    element('p', 'muted', 'Игра окончена'),
    // Несколько лидеров бывает, пока не сделан финал при ничьей.
    element('h1', '', game.leaderIds.length === 1 ? `Победитель: ${winners}` : `Ничья: ${winners}`),
  );
  if (game.removedIds.includes(playerId)) {
    panel.append(element('p', 'warning', 'Вас убрали из игры: вы несколько раундов подряд не нажимали пробел.'));
  }
  const restart = element('button', 'main-button', 'Играть ещё');
  restart.type = 'button';
  restart.addEventListener('click', onRestart);
  panel.append(createScoreTable(game, playerNames), restart);

  root.replaceChildren(panel);
}
