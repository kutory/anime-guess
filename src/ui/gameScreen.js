// Экран игры. Только показывает состояние из src/game, сам ничего не решает.

import { createAnswerBox } from './answerBox.js';

const LEVEL_NAMES = {
  hard: 'HARD',
  medium: 'MEDIUM',
  easy: 'EASY',
  superEasy: 'SUPER EASY',
};

// Создаёт экран внутри root. Возвращает функцию render, которую нужно вызывать
// с текущим состоянием игры, аниме этого раунда и временем.
// playerId - кто сидит за этим экраном. search и onAnswer нужны полю ответа.
export function createGameScreen(root, { rules, playerId, search, onAnswer }) {
  const roundLabel = element('p', 'round-label');
  const timerText = element('p', 'timer-text');
  const timerFill = element('div', 'timer-fill');
  const timer = element('div', 'timer');
  timer.append(timerFill);

  const header = element('header', 'top');
  const labels = element('div', 'top-labels');
  labels.append(roundLabel, timerText);
  header.append(labels, timer);

  const cards = rules.cards.map(createCard);
  const grid = element('section', 'cards');
  grid.append(...cards.map((card) => card.node));

  const status = element('p', 'status');

  const answerBox = createAnswerBox({ search, onAnswer });

  root.replaceChildren(header, grid, status, answerBox.node);

  return function render(game, anime, now) {
    const { round } = game;
    setText(roundLabel, `Раунд ${game.roundNumber} из ${game.totalRounds}`);

    const msLeft = cardMsLeft(round, now);
    timerFill.style.transform = `scaleX(${msLeft / rules.cardMs})`;
    timer.classList.toggle('is-paused', round.phase === 'answering');
    setText(timerText, timerLabel(round, msLeft));

    cards.forEach((card, index) => {
      card.show(index < round.openCards ? anime.characters[card.level] : null);
    });
    setText(status, statusText(game, playerId, now));
    answerBox.setOpen(round.answeringId === playerId);
  };
}

function createCard({ id, points }) {
  const node = element('article', 'card');
  node.dataset.level = id;

  const title = element('h2', 'card-title');
  title.append(element('span', '', LEVEL_NAMES[id]), element('span', 'card-points', `+${points}`));
  const body = element('div', 'card-body');
  node.append(title, body);

  let shown; // что сейчас на карточке, чтобы не перерисовывать её каждый кадр
  return {
    node,
    level: id,
    // character = null: карточка закрыта
    show(character) {
      if (character === shown) return;
      shown = character;
      node.classList.toggle('is-open', character !== null);
      body.replaceChildren(character ? createPicture(character) : element('span', 'card-closed', '?'));
    },
  };
}

// Картинка персонажа, а если её нет, цветная заглушка с именем.
function createPicture(character) {
  const name = character.name.ru ?? character.name.en;
  if (!character.image) return element('span', 'card-placeholder', name);
  const image = element('img', 'card-image');
  image.src = character.image;
  image.alt = name;
  return image;
}

function cardMsLeft(round, now) {
  if (round.phase === 'cards') return Math.max(0, round.deadline - now);
  if (round.phase === 'answering') return round.cardMsLeft;
  return 0;
}

function timerLabel(round, msLeft) {
  if (round.phase === 'finished') return '';
  if (round.phase === 'answering') return 'Пауза';
  const isLast = round.openCards === round.rules.cards.length;
  return `${isLast ? 'До конца раунда' : 'До следующей карточки'}: ${seconds(msLeft)} с`;
}

function statusText(game, playerId, now) {
  if (game.phase === 'finished') return 'Игра окончена. Чтобы начать заново, обновите страницу (F5)';
  if (game.phase === 'round') {
    if (game.round.phase === 'answering') return `Вы отвечаете… ${seconds(game.round.deadline - now)} с`;
    return 'Знаете аниме? Нажмите ПРОБЕЛ';
  }
  const verdict = verdictText(game.round, playerId);
  if (game.roundNumber === game.totalRounds) return `${verdict}. Это был последний раунд`;
  const extraMs = game.phase === 'reveal' ? game.rules.scoreboardMs : 0;
  return `${verdict}. Следующий раунд через ${seconds(game.deadline + extraMs - now)} с`;
}

// Чем закончился раунд для этого игрока.
function verdictText(round, playerId) {
  const points = round.scores[playerId] ?? 0;
  if (points > 0) return `Верно! +${points}`;
  if (points < 0) return `Не угадали: −${-points}`;
  return 'Раунд закончен';
}

function seconds(ms) {
  return Math.max(0, Math.ceil(ms / 1000));
}

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
