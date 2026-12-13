// Отсюда начинается программа: загружает базу аниме, переключает экраны
// (выбор раундов, игра, победитель) и связывает логику (src/game) с экраном (src/ui).
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from './game/game.js';
import { classicRules } from './game/modes/classic.js';
import { createSearch } from './game/search.js';
import { createGameScreen } from './ui/gameScreen.js';
import { showResultScreen } from './ui/resultScreen.js';
import { showSetupScreen } from './ui/setupScreen.js';

const PLAYER_ID = 'me'; // пока игрок один
const PLAYER_NAMES = { [PLAYER_ID]: 'Вы' }; // ники появятся вместе с онлайном

const root = document.querySelector('#app');

try {
  const animeList = await loadAnime();
  showSetup(animeList);
} catch (error) {
  console.error(error);
  root.textContent = 'Не удалось запустить игру. Обновите страницу (F5).';
}

async function loadAnime() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/anime.json`);
  if (!response.ok) throw new Error(`База аниме не загрузилась: ${response.status}`);
  return (await response.json()).anime;
}

function showSetup(animeList) {
  showSetupScreen(root, {
    rules: classicRules,
    animeCount: animeList.length,
    onStart: (totalRounds) => startGame(animeList, totalRounds),
  });
}

function startGame(animeList, totalRounds) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  let game = createGame({
    rules: classicRules,
    animeIds: [...animeById.keys()],
    playerIds: [PLAYER_ID],
    totalRounds,
    now: Date.now(),
  });
  const render = createGameScreen(root, {
    rules: classicRules,
    playerId: PLAYER_ID,
    playerNames: PLAYER_NAMES,
    search: createSearch(animeList),
    onAnswer: (animeId) => {
      game = submitGameAnswer(game, PLAYER_ID, animeId, Date.now());
    },
  });

  function onKeyDown(event) {
    if (event.code !== 'Space') return;
    // В поле ответа пробел - обычная буква. Но если его зажали ещё до появления
    // поля, повторы (repeat) печатать не нужно.
    if (event.target instanceof HTMLInputElement && !event.repeat) return;
    event.preventDefault(); // чтобы страница не прокручивалась
    if (!event.repeat) game = pressGameBuzzer(game, PLAYER_ID, Date.now());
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
      playerId: PLAYER_ID,
      playerNames: PLAYER_NAMES,
      onRestart: () => showSetup(animeList),
    });
  }
  frame();
}
