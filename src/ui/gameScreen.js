// Экран игры. Только показывает состояние из src/game, сам ничего не решает.

import { hasAfkWarning } from '../game/game.js';
import { createAnswerBox } from './answerBox.js';
import { animeTitles, characterName, element, setText } from './helpers.js';
import { createScoreTable } from './scoreTable.js';

const LEVEL_NAMES = {
  hard: 'HARD',
  medium: 'MEDIUM',
  easy: 'EASY',
  superEasy: 'SUPER EASY',
};

// Создаёт экран внутри root. Возвращает функцию render, которую нужно вызывать
// с текущим состоянием игры, аниме этого раунда и временем.
// playerId - кто сидит за этим экраном, playerNames - имена по id. search и onAnswer нужны полю ответа.
export function createGameScreen(root, { rules, playerId, playerNames, search, onAnswer }) {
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

  const afkWarning = element('p', 'warning', 'Вы давно не нажимали пробел. Если так пойдёт дальше, вас уберут из игры.');

  const scoreboard = element('section', 'panel');
  let scoreboardRound = null; // для какого раунда нарисована таблица

  const answerMain = element('strong', 'reveal-title');
  const answerSecond = element('span', 'muted');
  const reveal = element('p', 'reveal');
  reveal.append('Это было: ', answerMain, ' ', answerSecond);

  const status = element('p', 'status');

  const answerBox = createAnswerBox({ search, onAnswer });

  root.replaceChildren(header, afkWarning, grid, scoreboard, reveal, status, answerBox.node);

  return function render(game, anime, now) {
    const { round } = game;
    setText(roundLabel, `Раунд ${game.roundNumber} из ${game.totalRounds}`);

    const msLeft = cardMsLeft(round, now);
    timerFill.style.transform = `scaleX(${msLeft / rules.cardMs})`;
    timer.classList.toggle('is-paused', round.phase === 'answering');
    setText(timerText, timerLabel(round, msLeft));

    const isReveal = game.phase === 'reveal';
    const isScoreboard = game.phase === 'scoreboard';
    afkWarning.hidden = !hasAfkWarning(game, playerId);

    grid.hidden = isScoreboard;
    cards.forEach((card, index) => {
      const isOpen = isReveal || index < round.openCards;
      card.show(isOpen ? anime.characters[card.level] : null, isReveal);
    });

    reveal.hidden = !isReveal;
    const titles = animeTitles(anime);
    // Пока раунд идёт, названия на странице быть не должно.
    setText(answerMain, isReveal ? titles.main : '');
    setText(answerSecond, isReveal ? titles.second ?? '' : '');

    scoreboard.hidden = !isScoreboard;
    if (isScoreboard && scoreboardRound !== game.roundNumber) {
      scoreboardRound = game.roundNumber;
      scoreboard.replaceChildren(element('h2', '', 'Очки'), createScoreTable(game, playerNames));
    }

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

  // Что сейчас на карточке, чтобы не перерисовывать её каждый кадр.
  let shown;
  let shownWithName;
  return {
    node,
    level: id,
    // character = null: карточка закрыта. withName - подписать имя под картинкой.
    show(character, withName) {
      if (character === shown && withName === shownWithName) return;
      shown = character;
      shownWithName = withName;
      node.classList.toggle('is-open', character !== null);
      body.replaceChildren(character ? createPicture(character) : element('span', 'card-closed', '?'));
      // На заглушке имя написано и так.
      if (withName && character?.image) body.append(element('span', 'card-name', characterName(character)));
    },
  };
}

// Картинка персонажа, а если её нет, цветная заглушка с именем.
function createPicture(character) {
  if (!character.image) return element('span', 'card-placeholder', characterName(character));
  const image = element('img', 'card-image');
  image.src = character.image;
  image.alt = ''; // имя в описании было бы подсказкой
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
  if (game.phase === 'round') {
    if (game.round.phase === 'answering') return `Вы отвечаете… ${seconds(game.round.deadline - now)} с`;
    return 'Знаете аниме? Нажмите ПРОБЕЛ';
  }
  const verdict = verdictText(game.round, playerId);
  if (game.roundNumber === game.totalRounds) return `${verdict}. Это был последний раунд, сейчас узнаем победителя`;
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
