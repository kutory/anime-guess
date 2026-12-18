// Отсюда начинается программа: загружает базу аниме, переключает экраны
// (ник и лобби, выбор раундов, игра, победитель) и связывает логику (src/game) с экраном (src/ui).
import { createTestFinal, TEST_PLAYERS } from './dev/testFinal.js';
import { COUNTDOWN_MS, createGame, advanceGame, nextAnimeId, pressGameBuzzer, submitGameAnswer, togglePause } from './game/game.js';
import { classicRules } from './game/modes/classic.js';
import { loadPlayed } from './game/history.js';
import { createSearch } from './game/search.js';
import { startOnlineFlow } from './onlineFlow.js';
import { listenToBuzzer, listenToPauseKey } from './ui/buzzer.js';
import { createGameScreen } from './ui/gameScreen.js';
import { isTouchScreen } from './ui/helpers.js';
import { showResultScreen } from './ui/resultScreen.js';
import { showSetupScreen } from './ui/setupScreen.js';

// Игра на одном компьютере. Игра по сети лежит в onlineFlow.js и onlineGame.js.
const SOLO_PLAYERS = [{ id: 'me', name: 'Вы', key: 'Space', keyName: isTouchScreen() ? 'кнопку' : 'ПРОБЕЛ' }];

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
  startOnlineFlow(root, { rules: classicRules, animeList, onSolo: () => showSetup(animeList) });
}

function showSetup(animeList) {
  const animeIds = animeList.map(({ id }) => id);
  const startTestFinal = () =>
    playGame(animeList, TEST_PLAYERS, createTestFinal({ rules: classicRules, animeIds, now: Date.now() }));
  showSetupScreen(root, {
    rules: classicRules,
    animeList,
    onStart: (totalRounds, poolIds) => {
      const playerIds = SOLO_PLAYERS.map(({ id }) => id);
      playGame(animeList, SOLO_PLAYERS, createGame({ rules: classicRules, animeIds: poolIds, playerIds, totalRounds, now: Date.now(), recentIds: loadPlayed(), countdownMs: COUNTDOWN_MS }));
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
  const press = (playerId) => {
    game = pressGameBuzzer(game, playerId, Date.now());
  };
  const pause = () => {
    game = togglePause(game, Date.now());
  };
  const render = createGameScreen(root, {
    rules: classicRules,
    players,
    playerNames,
    search: createSearch(animeList),
    onAnswer: (animeId) => {
      game = submitGameAnswer(game, game.round.answeringId, animeId, Date.now());
    },
    onPress: press,
    onPause: pause,
  });

  const stopBuzzer = listenToBuzzer(players, press);
  const stopPauseKey = listenToPauseKey(pause);

  function frame() {
    const now = Date.now();
    game = advanceGame(game, now);
    // Рисуем и последний кадр: он закрывает поле ответа и выключает микрофон.
    render(game, animeById.get(game.round.animeId), now, { nextAnime: animeById.get(nextAnimeId(game)), canPause: true });
    if (game.phase !== 'finished') {
      requestAnimationFrame(frame);
      return;
    }
    stopBuzzer();
    stopPauseKey();
    showResultScreen(root, {
      game,
      players,
      playerNames,
      onRestart: () => showSetup(animeList),
    });
  }
  frame();
}
