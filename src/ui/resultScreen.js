// Экран в конце игры: победитель и итоговая таблица.
import { element } from './helpers.js';
import { createScoreTable } from './scoreTable.js';

export function showResultScreen(root, { game, players, playerNames, restartText = 'Играть ещё', onRestart }) {
  const panel = element('section', 'panel');
  panel.append(
    element('p', 'muted', 'Игра окончена'),
    element('h1', '', `Победитель: ${playerNames[game.winnerId]}`),
  );
  if (game.isWalkover) {
    panel.append(element('p', 'muted', 'Остальные игроки отключились или выбыли'));
  } else if (game.final) {
    const reason = game.final.winnerId !== null
      ? 'Очков было поровну, всё решил финал'
      : 'В финале никто не угадал: решило, у кого меньше ошибок и кто раньше набрал очки';
    panel.append(element('p', 'muted', reason));
  }
  if (players.length === 1 && game.removedIds.includes(players[0].id)) {
    panel.append(element('p', 'warning', 'Вас убрали из игры: вы несколько раундов подряд не нажимали пробел.'));
  }
  if (players.length === 1 && game.leftIds.includes(players[0].id)) {
    panel.append(element('p', 'warning', 'Вы выбыли из игры: вас не было больше 2 минут.'));
  }
  const restart = element('button', 'main-button', restartText);
  restart.type = 'button';
  restart.addEventListener('click', onRestart);
  panel.append(createScoreTable(game, playerNames), restart);

  root.replaceChildren(panel);
}
