// Экран игры. Только показывает состояние из src/game, сам ничего не решает.

import { isFinalNext, isPauseOn } from '../game/game.js';
import { rememberPlayed } from '../game/history.js';
import { createAnswerBox } from './answerBox.js';
import { recentAnswers } from './answerFlash.js';
import { countdownText } from './countdown.js';
import { timerClipPath } from './timerBar.js';
import { buzzState } from './buzzState.js';
import { animeTitles, characterName, element, formatScore, isTouchScreen, setText } from './helpers.js';
import { createScorePanel } from './scorePanel.js';
import { createScoreTable } from './scoreTable.js';

const LEVEL_NAMES = {
  hard: 'HARD',
  medium: 'MEDIUM',
  easy: 'EASY',
  superEasy: 'SUPER EASY',
};

// Создаёт экран внутри root. Возвращает функцию render, которую нужно вызывать
// с текущим состоянием игры, аниме этого раунда и временем. Для игры по сети ещё
// awayIds - кто отключился, notice - важное сообщение, isPaused - игра стоит.
// players - кто сидит за этим экраном: [{ id, name, keyName }]. Обычно один человек.
// playerNames - имена всех игроков по id. search и onAnswer нужны полю ответа.
// onPress(id игрока) - то же, что нажатие Пробела: для кнопки на сенсорном экране.
// onPause - кнопка «Пауза», видна, только когда render получает canPause (это хост).
export function createGameScreen(root, { rules, players, playerNames, search, onAnswer, onPress, onPause }) {
  const touch = isTouchScreen();
  const roundLabel = element('p', 'round-label');
  const timerText = element('p', 'timer-text');
  const timerFill = element('div', 'timer-fill');
  const timer = element('div', 'timer');
  timer.append(timerFill);

  const header = element('header', 'top');
  const labels = element('div', 'top-labels');
  const pauseButton = element('button', 'small-button pause-button', 'Пауза');
  pauseButton.type = 'button';
  pauseButton.hidden = true;
  pauseButton.addEventListener('click', () => {
    pauseButton.blur(); // чтобы Пробел не нажимал эту кнопку
    onPause();
  });
  labels.append(roundLabel, timerText, pauseButton);
  header.append(labels, timer);

  const cards = rules.cards.map(createCard);
  const grid = element('section', 'cards');
  grid.append(...cards.map((card) => card.node));

  const scorePanel = createScorePanel(playerNames);
  const noticeLine = element('p', 'warning');
  // Плашка над карточками: кто отвечает, а потом верно или нет и сколько очков.
  const banner = element('p', 'answer-banner');

  const scoreboard = element('section', 'panel');
  let shownScores = null; // какая таблица нарисована

  const answerMain = element('strong', 'reveal-title');
  const answerSecond = element('span', 'muted');
  const reveal = element('p', 'reveal');
  reveal.append('Это было: ', answerMain, ' ', answerSecond);

  const status = element('p', 'status');

  const answerBox = createAnswerBox({ search, onAnswer });

  const main = element('div', 'game-main');
  main.append(header, noticeLine, banner, grid, scoreboard, reveal, status, answerBox.node);

  // Кнопка вместо Пробела. Только на сенсорном экране и когда за ним один игрок.
  let buzzButton = null;
  if (touch && players.length === 1) {
    buzzButton = element('button', 'buzz-button', 'ОТВЕТИТЬ');
    buzzButton.type = 'button';
    buzzButton.addEventListener('click', () => {
      // Поле открываем прямо в нажатии: иначе телефон не покажет клавиатуру.
      setTyping(true);
      answerBox.setOpen(true);
      onPress(players[0].id);
    });
    main.append(buzzButton);
  }
  // Отсчёт перед первым раундом: крупные 3, 2, 1, «Старт!» поверх всего экрана.
  const countdownNumber = element('strong', 'countdown-number');
  const countdownCaption = element('p', 'countdown-caption', `Приготовьтесь! Знаете аниме — жмите ${touch ? 'кнопку' : 'Пробел'}`);
  const countdown = element('div', 'countdown');
  countdown.append(countdownNumber, countdownCaption);
  countdown.hidden = true;

  // Крупная надпись на паузе, после «Продолжить» - отсчёт. Нажатиям не мешает.
  const pauseTitle = element('strong', 'pause-title');
  pauseTitle.setAttribute('role', 'status');
  pauseTitle.hidden = true;

  const layout = element('div', 'game');
  layout.append(main, scorePanel.node, countdown, pauseTitle);
  root.replaceChildren(layout);

  // Пока на телефоне набирают ответ, игра занимает только то, что не закрыто клавиатурой:
  // поле с подсказками сверху, под ним карточки в один ряд.
  function setTyping(typing) {
    layout.classList.toggle('is-typing', typing);
    const view = typing ? window.visualViewport : null;
    const top = view ? `${view.offsetTop}px` : '';
    const height = view ? `${view.height}px` : '';
    if (layout.style.top !== top) layout.style.top = top;
    if (layout.style.height !== height) layout.style.height = height;
  }

  let preloaded; // аниме, картинки которого уже загружаются

  return function render(game, anime, now, { nextAnime, awayIds = [], notice = '', isPaused = false, pressPending = false, canPause = false } = {}) {
    const { round } = game;
    // Пауза хоста: всё показываем на момент, когда остановились.
    const isHeld = game.holdAt != null;
    const time = isHeld ? game.holdAt : now;
    layout.classList.toggle('is-held', isHeld);
    pauseTitle.hidden = !isHeld;
    if (isHeld) {
      const isResuming = game.resumeEndsAt != null && !isPaused;
      pauseTitle.classList.toggle('is-count', isResuming);
      setText(pauseTitle, isResuming ? String(Math.max(1, seconds(game.resumeEndsAt - now))) : 'Пауза');
    }
    pauseButton.hidden = !canPause || game.phase === 'finished';
    setText(pauseButton, isPauseOn(game) ? 'Продолжить' : 'Пауза');
    if (anime !== preloaded) {
      preloaded = anime;
      rememberPlayed(anime.id); // у каждого игрока: хостом в следующий раз может быть любой
      preloadPictures(anime, nextAnime);
    }
    setText(roundLabel, roundText(game));

    // Во время отсчёта таймер раунда не идёт: полоска полная и без текста.
    const counting = game.phase === 'countdown';
    // На паузе отсчёт прячем, чтобы было видно, кого ждёт игра.
    countdown.hidden = !counting || isPaused || isHeld;
    if (counting) setText(countdownNumber, countdownText(game.deadline - time));

    const msLeft = counting ? round.rules.cardMs : cardMsLeft(round, time);
    timerFill.style.clipPath = timerClipPath(msLeft, round.rules.cardMs);
    timer.classList.toggle('is-paused', isPaused || isHeld || round.phase === 'answering');
    setText(timerText, isPaused || isHeld ? 'Пауза' : counting ? '' : timerLabel(round, msLeft));

    scorePanel.update(game, awayIds, time);
    const message = notice || (game.pauseRequested ? 'Пауза включится после ответа' : '');
    setText(noticeLine, message);
    noticeLine.hidden = !message;

    // Пока отвечают, карточки чуть темнеют, чтобы плашка была заметнее.
    grid.classList.toggle('is-dimmed', round.phase === 'answering');
    const content = answerBanner(game, players, playerNames, time);
    setText(banner, content.text);
    banner.dataset.state = content.state;

    const isReveal = game.phase === 'reveal';
    const isScoreboard = game.phase === 'scoreboard';

    grid.hidden = isScoreboard;
    // В быстром финале одна карточка. При показе ответа видны все четыре персонажа.
    const visibleCards = isReveal ? cards.length : round.rules.cards.length;
    grid.classList.toggle('is-single', visibleCards === 1);
    grid.classList.toggle('is-final', game.final !== null);
    cards.forEach((card, index) => {
      card.node.hidden = index >= visibleCards;
      const isOpen = !counting && (isReveal || index < round.openCards);
      card.show(isOpen ? anime.characters[card.level] : null, isReveal);
    });

    reveal.hidden = !isReveal;
    const titles = animeTitles(anime);
    // Пока раунд идёт, названия на странице быть не должно.
    setText(answerMain, isReveal ? titles.main : '');
    setText(answerSecond, isReveal ? titles.second ?? '' : '');

    scoreboard.hidden = !isScoreboard;
    const scoresKey = `${game.roundNumber} ${game.playerIds} ${awayIds}`;
    if (isScoreboard && shownScores !== scoresKey) {
      shownScores = scoresKey;
      scoreboard.replaceChildren(element('h2', '', 'Очки'), createScoreTable(game, playerNames, awayIds));
    }

    setText(status, isPaused || isHeld ? 'Игра на паузе' : counting ? '' : statusText(game, players, playerNames, time));
    const isAnswering = pressPending || players.some(({ id }) => id === round.answeringId);
    setTyping(touch && isAnswering);
    answerBox.setOpen(isAnswering);
    if (buzzButton) {
      const { hidden, enabled } = buzzState(game, players[0].id, { isPaused: isPaused || isHeld, pressPending });
      buzzButton.hidden = hidden;
      buzzButton.disabled = !enabled;
    }
  };
}

// Текст и вид плашки над карточками. state: 'answering' - отвечают, 'gain' или 'loss' -
// только что ответили верно или нет, '' - плашки не видно (место остаётся).
function answerBanner({ round }, players, playerNames, now) {
  const isMe = (id) => players.length === 1 && players[0].id === id;
  if (round.phase === 'answering') {
    const id = round.answeringId;
    return { state: 'answering', text: isMe(id) ? 'Вы отвечаете!' : `Отвечает: ${playerNames[id]}` };
  }
  const [latest] = recentAnswers(round, now);
  if (!latest) return { state: 'empty', text: '' };
  const who = isMe(latest.id) ? 'Вы' : playerNames[latest.id];
  const points = latest.points > 0 ? `+${latest.points}` : formatScore(latest.points);
  return { state: latest.points > 0 ? 'gain' : 'loss', text: `${who}: ${points}` };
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
      // Размытый фон позади картинки рисует style.css.
      body.style.setProperty('--picture', character?.image ? `url("${character.image}")` : 'none');
      body.replaceChildren(character ? createPicture(character) : element('span', 'card-closed', '?'));
      if (withName && character) body.append(element('span', 'card-name', characterName(character)));
    },
  };
}

// Картинка персонажа без имени: имя появляется только при показе ответа.
// Если картинки нет или она не загрузилась, остаётся цветная заглушка.
function createPicture(character) {
  const placeholder = element('span', 'card-placeholder', 'Нет картинки');
  if (!character.image) return placeholder;
  const image = takePicture(character.image);
  image.addEventListener('error', () => image.replaceWith(placeholder));
  return image;
}

// Картинки этого и следующего раунда: { адрес: картинка }. Загружаются заранее, чтобы
// карточки открывались без задержки.
let pictures = new Map();

function preloadPictures(anime, nextAnime) {
  const previous = pictures;
  pictures = new Map();
  const load = (someAnime) =>
    Object.values(someAnime?.characters ?? {})
      .filter(({ image }) => image)
      .map(({ image }) => {
        const picture = previous.get(image) ?? newPicture(image);
        pictures.set(image, picture);
        return picture.decode().catch(() => {}); // не загрузилась: попробуем ещё раз при показе
      });
  // Сначала картинки этого раунда, чтобы следующие им не мешали.
  const current = pictures;
  Promise.all(load(anime)).then(() => {
    if (pictures === current) load(nextAnime);
  });
}

function takePicture(src) {
  const ready = pictures.get(src);
  const hasFailed = ready?.complete && ready.naturalWidth === 0;
  return ready && !hasFailed ? ready : newPicture(src);
}

function newPicture(src) {
  const image = element('img', 'card-image');
  image.alt = ''; // имя в описании было бы подсказкой
  image.decoding = 'sync'; // показать сразу вместе с карточкой
  image.src = src;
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

function roundText({ final, rules, roundNumber, totalRounds }) {
  if (!final) return `Раунд ${roundNumber} из ${totalRounds}`;
  return final.isDecisive ? 'Решающий финал' : `Финал ${final.number} из ${rules.final.quickCount}`;
}

// Строка под карточками. Игра может закончиться посреди раунда, тогда итога раунда ещё нет.
export function statusText(game, players, playerNames, now) {
  if (game.phase === 'finished') return '';
  if (game.phase === 'round') return roundStatus(game, players, playerNames, now);
  if (game.final) return finalResultText(game, playerNames, now);

  const verdict = verdictText(game.round, playerNames);
  if (isFinalNext(game)) return `${verdict}. Очков поровну, сейчас начнётся финал!`;
  if (game.roundNumber === game.totalRounds) return `${verdict}. Это был последний раунд, сейчас узнаем победителя`;
  return `${verdict}. Следующий раунд через ${seconds(game.deadline - now)} с`;
}

// Что написать, пока идёт раунд.
function roundStatus({ round, final, scores, playerIds }, players, playerNames, now) {
  if (round.phase === 'answering') {
    const isMe = players.length === 1 && players[0].id === round.answeringId;
    const who = isMe ? 'Вы отвечаете' : `${playerNames[round.answeringId]} отвечает`;
    return `${who}… ${seconds(round.deadline - now)} с`;
  }
  const canPress = players.filter(({ id }) => round.playerIds.includes(id) && !round.blockedIds.includes(id));
  if (!players.some(({ id }) => id in scores)) return 'Игра уже идёт, вы смотрите';
  if (!players.some(({ id }) => playerIds.includes(id))) return 'Вы выбыли из игры, но можете смотреть дальше';
  if (canPress.length === 0) return final ? 'Идёт финал, вы смотрите' : 'В этом раунде вы больше не отвечаете';
  if (players.length === 1) return `Знаете аниме? Нажмите ${players[0].keyName}`;
  return `Знаете аниме? ${canPress.map(({ name, keyName }) => `${name}: ${keyName}`).join(', ')}`;
}

// Чем закончился финал.
function finalResultText({ final, round, finalAnimeIds, deadline }, playerNames, now) {
  if (final.winnerId !== null) {
    const how = round.result.reason === 'lastLeft' ? 'Соперники ошиблись' : 'Верно';
    return `${how}! Победитель: ${playerNames[final.winnerId]}`;
  }
  if (final.number >= finalAnimeIds.length) return 'Никто не угадал, сейчас узнаем победителя';
  return `Никто не угадал. Следующий финал через ${seconds(deadline - now)} с`;
}

// Чем закончился раунд: кто угадал и сколько получил.
function verdictText({ result, scores }, playerNames) {
  const { winnerId } = result;
  return winnerId === null ? 'Никто не угадал' : `${playerNames[winnerId]} +${scores[winnerId]}`;
}

function seconds(ms) {
  return Math.max(0, Math.ceil(ms / 1000));
}
