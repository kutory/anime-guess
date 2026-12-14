// Отсюда начинается программа: загружает базу аниме, переключает экраны
// (ник и лобби, выбор раундов, игра, победитель) и связывает логику (src/game) с экраном (src/ui).
import { createTestFinal, TEST_PLAYERS } from './dev/testFinal.js';
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from './game/game.js';
import { classicRules } from './game/modes/classic.js';
import { createSearch } from './game/search.js';
import { startOnlineFlow } from './onlineFlow.js';
import { createGameScreen } from './ui/gameScreen.js';
import { showResultScreen } from './ui/resultScreen.js';
import { showSetupScreen } from './ui/setupScreen.js';

// Одиночная игра. По сети сама игра пока не подключена, готово только лобби.
const SOLO_PLAYERS = [{ id: 'me', name: 'Вы', key: 'Space', keyName: 'ПРОБЕЛ' }];

const root = document.querySelector('#app');

try {
  const animeList = await loadAnime();
  showStart(animeList);
} catch (error) {
  console.error(error);
  root.textContent = 'Не удалось запустить игру. Обновите страницу (F5).';
}

async function loadAnime() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/anime.json`);
  if (!response.ok) throw new Error(`База аниме не загрузилась: ${response.status}`);
  return (await response.json()).anime;
}

function showStart(animeList) {
  startOnlineFlow(root, { rules: classicRules, onSolo: () => showSetup(animeList) });
}

function showSetup(animeList) {
  const animeIds = animeList.map(({ id }) => id);
  const startTestFinal = () =>
    playGame(animeList, TEST_PLAYERS, createTestFinal({ rules: classicRules, animeIds, now: Date.now() }));
  showSetupScreen(root, {
    rules: classicRules,
    animeCount: animeList.length,
    onStart: (totalRounds) => {
      const playerIds = SOLO_PLAYERS.map(({ id }) => id);
      playGame(animeList, SOLO_PLAYERS, createGame({ rules: classicRules, animeIds, playerIds, totalRounds, now: Date.now() }));
    },
    extraButtons: [
      { text: 'На главную', onClick: () => showStart(animeList) },
      // Временная кнопка. Видна только при запуске у себя, на готовом сайте её не будет.
      ...(import.meta.env.DEV ? [{ text: 'Тест: финал на двоих', onClick: startTestFinal }] : []),
    ],
  });
}

// players - кто играет за этим компьютером, у каждого своя клавиша.
function playGame(animeList, players, startingGame) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  const playerNames = Object.fromEntries(players.map(({ id, name }) => [id, name]));
  let game = startingGame;
  const render = createGameScreen(root, {
    rules: classicRules,
    players,
    playerNames,
    search: createSearch(animeList),
    onAnswer: (animeId) => {
      game = submitGameAnswer(game, game.round.answeringId, animeId, Date.now());
    },
  });

  function onKeyDown(event) {
    const player = players.find(({ key }) => key === event.code);
    if (!player) return;
    // В поле ответа это обычная клавиша. Но если его зажали ещё до появления
    // поля, повторы (repeat) печатать не нужно.
    if (event.target instanceof HTMLInputElement && !event.repeat) return;
    event.preventDefault(); // чтобы страница не прокручивалась
    if (!event.repeat) game = pressGameBuzzer(game, player.id, Date.now());
  }
  window.addEventListener('keydown', onKeyDown);

  function frame() {
    const now = Date.now();
    game = advanceGame(game, now);
    // Рисуем и последний кадр: он закрывает поле ответа и выключает микрофон.
    render(game, animeById.get(game.round.animeId), now);
    if (game.phase !== 'finished') {
      requestAnimationFrame(frame);
      return;
    }
    window.removeEventListener('keydown', onKeyDown);
    showResultScreen(root, {
      game,
      players,
      playerNames,
      onRestart: () => showSetup(animeList),
    });
  }
  frame();
}
