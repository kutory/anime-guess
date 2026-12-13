// Отсюда начинается программа: загружает базу аниме, запускает игру
// и связывает логику (src/game) с экраном (src/ui).
import { createGame, advanceGame, pressGameBuzzer, submitGameAnswer } from './game/game.js';
import { classicRules } from './game/modes/classic.js';
import { createSearch } from './game/search.js';
import { createGameScreen } from './ui/gameScreen.js';

const PLAYER_ID = 'me'; // пока игрок один
const TOTAL_ROUNDS = 5; // в тестовой базе только 5 аниме

const root = document.querySelector('#app');

try {
  startGame(await loadAnime());
} catch (error) {
  console.error(error);
  root.textContent = 'Не удалось запустить игру. Обновите страницу (F5).';
}

async function loadAnime() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/anime.json`);
  if (!response.ok) throw new Error(`База аниме не загрузилась: ${response.status}`);
  return (await response.json()).anime;
}

function startGame(animeList) {
  const animeById = new Map(animeList.map((anime) => [anime.id, anime]));
  const render = createGameScreen(root, {
    rules: classicRules,
    playerId: PLAYER_ID,
    search: createSearch(animeList),
    onAnswer: (animeId) => {
      game = submitGameAnswer(game, PLAYER_ID, animeId, Date.now());
    },
  });
  let game = createGame({
    rules: classicRules,
    animeIds: [...animeById.keys()],
    playerIds: [PLAYER_ID],
    totalRounds: TOTAL_ROUNDS,
    now: Date.now(),
  });

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return;
    // В поле ответа пробел - обычная буква. Но если его зажали ещё до появления
    // поля, повторы (repeat) печатать не нужно.
    if (event.target instanceof HTMLInputElement && !event.repeat) return;
    event.preventDefault(); // чтобы страница не прокручивалась
    if (!event.repeat) game = pressGameBuzzer(game, PLAYER_ID, Date.now());
  });

  function frame() {
    const now = Date.now();
    game = advanceGame(game, now);
    render(game, animeById.get(game.round.animeId), now);
    requestAnimationFrame(frame);
  }
  frame();
}
