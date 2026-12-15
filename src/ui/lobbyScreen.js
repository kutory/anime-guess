// Экран лобби: ссылка, список игроков, «Готов», а для хоста выбор раундов, сложности и «Начать».
// Возвращает render({ lobby, isConnected, isStarting, problem }) - вызывать при каждом изменении.
import { MAX_PLAYERS, MIN_PLAYERS } from '../online/lobby.js';
import { element, setText, smallButton } from './helpers.js';
import { animePool, chosenFilter, poolProblem } from '../game/filters.js';
import { createFilterChoice } from './filterChoice.js';
import { createRoundChoice } from './roundChoice.js';

export function createLobbyScreen(root, { rules, link, playerId, onStart, onReady, onTotalRounds, onFilter, animeList, onRename, onLeave }) {
  const panel = element('section', 'panel');

  const linkRow = element('div', 'link-row');
  const linkInput = element('input', 'text-input');
  linkInput.value = link;
  linkInput.readOnly = true;
  linkInput.setAttribute('aria-label', 'Ссылка на комнату');
  linkInput.addEventListener('focus', () => linkInput.select());
  const copy = smallButton('Скопировать', async () => {
    try {
      await navigator.clipboard.writeText(link);
      setText(copy, 'Скопировано!');
      setTimeout(() => setText(copy, 'Скопировать'), 2000);
    } catch {
      linkInput.focus(); // ссылка выделена, можно нажать Ctrl+C
    }
  });
  linkRow.append(linkInput, copy);

  const count = element('h2', '');
  const list = element('ul', 'player-list');
  const choice = createRoundChoice({ options: rules.roundOptions, onChange: onTotalRounds });
  const filters = createFilterChoice({ rules, animeCount: animeList.length, onChange: onFilter });
  const warning = element('p', 'warning');
  const rounds = element('p', '');
  const ready = element('button', 'main-button');
  ready.type = 'button';
  let isReady = false;
  ready.addEventListener('click', () => onReady(!isReady));
  const start = element('button', 'main-button', 'Начать');
  start.type = 'button';
  start.addEventListener('click', onStart);
  const status = element('p', 'muted');
  const message = element('p', 'warning form-message');
  message.setAttribute('role', 'alert');
  const buttons = element('div', 'button-row');
  buttons.append(smallButton('Сменить ник', onRename), smallButton('Выйти из комнаты', onLeave));

  panel.append(
    element('h1', '', 'Комната'),
    element('p', 'muted', 'Отправьте эту ссылку друзьям:'),
    linkRow, count, list, choice.node, rounds, filters.node, warning, ready, start, status, message, buttons,
  );
  root.replaceChildren(panel);

  return function render({ lobby, isConnected, isStarting, problem }) {
    const me = lobby.players.find(({ id }) => id === playerId);
    const isHost = Boolean(me?.isHost);
    isReady = Boolean(me?.ready);

    setText(count, `Игроки: ${lobby.players.length} из ${MAX_PLAYERS}`);
    list.replaceChildren(...lobby.players.map((player) => createPlayerRow(player, playerId)));

    choice.node.hidden = !isHost;
    choice.select(lobby.totalRounds);
    filters.select(lobby, isHost);
    const shortage = poolProblem(rules, animePool(animeList, chosenFilter(rules, lobby)).length, lobby.totalRounds);
    warning.textContent = shortage ?? '';
    warning.hidden = !shortage;
    rounds.hidden = isHost;
    setText(rounds, `Раундов: ${lobby.totalRounds}. Число раундов выбирает хост.`);

    ready.hidden = isHost;
    ready.disabled = !me || !isConnected;
    setText(ready, isReady ? 'Я не готов' : 'Готов');
    start.hidden = !isHost;
    start.disabled = !lobby.allReady || !isConnected || isStarting || Boolean(shortage);
    setText(status, statusText(lobby, isHost));
    setText(message, isConnected ? problem : 'Связь пропала. Возвращаем вас в комнату…');
  };
}

function createPlayerRow({ id, nick, ready, isHost }, playerId) {
  const row = element('li', 'player-row');
  const name = element('span', 'player-nick', nick);
  if (id === playerId) name.append(element('span', 'muted', ' (вы)'));
  const state = isHost ? 'Хост' : ready ? 'Готов' : 'Не готов';
  const avatar = element('span', 'avatar', [...nick][0]?.toUpperCase());
  avatar.setAttribute('aria-hidden', 'true');
  row.append(avatar, name, element('span', `player-state ${ready && !isHost ? 'player-ready' : 'muted'}`, state));
  return row;
}

function statusText({ players, allReady }, isHost) {
  if (players.length < MIN_PLAYERS) return 'Ждём игроков: нужно хотя бы двое.';
  if (!allReady) return isHost ? 'Ждём, пока все нажмут «Готов».' : 'Ждём, пока все будут готовы.';
  return isHost ? 'Все готовы, можно начинать!' : 'Все готовы! Игру начинает хост.';
}
