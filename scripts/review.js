// Страница проверки базы: npm run review, затем http://localhost:5180
// Работает только на этом компьютере и на сайт игры не попадает.
// Показывает data/candidates.json, решения сразу пишет в data/decisions.json.
// В саму игру они попадут при следующей сборке: npm run db -- --count=20
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import {
  chooseNextImage, isAnimeRemoved, LEVELS, removeCharacter, resolveCards, resolveImages, toggleAnime,
} from './decisions.js';
import { loadCandidates, loadDecisions, saveDecisions } from './files.js';

const PORT = 5180;
const PAGE = new URL('./review.html', import.meta.url);
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ACTIONS = { image: chooseNextImage, character: removeCharacter, anime: (entry, _, decisions) => toggleAnime(entry, decisions) };

const history = []; // прежние решения, чтобы отменить случайное нажатие
let queue = Promise.resolve(); // нажатия выполняем по одному

const server = createServer((request, response) => {
  queue = queue.then(() => answer(request, response)).catch((error) => {
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: error.message });
  });
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Порт ${PORT} занят: страница проверки уже запущена?` : error);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Страница проверки: http://localhost:${PORT}\nОстановить: Ctrl+C`));

async function answer(request, response) {
  // Чужие сайты, открытые в браузере, не должны сюда обращаться.
  if (!HOSTS.has(request.headers.host)) return send(response, 403, { error: 'Только с этого компьютера' });
  const route = `${request.method} ${request.url.split('?')[0]}`;
  if (route === 'GET /') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return response.end(await readFile(PAGE));
  }
  if (route === 'GET /api/state') return send(response, 200, await readState());
  if (route !== 'POST /api/act') return send(response, 404, { error: 'Нет такой страницы' });
  if (request.headers['content-type'] !== 'application/json') return send(response, 415, { error: 'Нужен JSON' });

  const { action, animeId, level } = JSON.parse(await readBody(request));
  const decisions = await loadDecisions();
  if (action === 'undo') {
    if (history.length > 0) await saveDecisions(history.pop());
    return send(response, 200, await readState());
  }
  const entry = (await loadCandidates()).find(({ id }) => id === animeId);
  if (!entry || !Object.hasOwn(ACTIONS, action) || (action !== 'anime' && !LEVELS.includes(level))) {
    return send(response, 400, { error: 'Непонятное действие' });
  }
  const changed = ACTIONS[action](entry, level, decisions);
  if (!changed) return send(response, 409, { error: 'Запасных персонажей больше нет' });
  await saveDecisions(changed);
  history.push(decisions);
  return send(response, 200, await readState());
}

async function readState() {
  const decisions = await loadDecisions();
  const anime = (await loadCandidates()).map((entry) => {
    const cards = resolveCards(entry, decisions);
    return {
      id: entry.id,
      titles: entry.titles,
      isRemoved: isAnimeRemoved(decisions, entry.id),
      cards: LEVELS.map((level) => {
        const { name, fans } = entry.characters.find(({ id }) => id === cards[level]);
        const { all, current } = resolveImages(entry, cards[level], decisions);
        return { level, name, fans, image: current, number: all.indexOf(current) + 1, total: all.length };
      }),
    };
  });
  return { anime, canUndo: history.length > 0 };
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) body += chunk;
  return body;
}

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}
