// Запросы к AniList и Shikimori: с паузами, повторами и запоминанием ответов.
// Ответы хранятся в папке .cache, чтобы после обрыва связи не начинать сначала.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const CACHE_DIR = new URL('../.cache/db/', import.meta.url);
const MAX_TRIES = 5;

const SITES = {
  // AniList сейчас разрешает 30 запросов в минуту.
  anilist: { url: 'https://graphql.anilist.co', pauseMs: 2200, headers: {} },
  // Shikimori: до 90 запросов в минуту, обязательно имя программы в User-Agent.
  shikimori: {
    url: 'https://shikimori.io/api/graphql',
    pauseMs: 1000,
    headers: { 'User-Agent': 'guess-anime-db-builder' },
  },
};
const lastRequestAt = {};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// fresh = true: не брать старые ответы из .cache.
export function createClient({ fresh }) {
  return async function request(siteName, query, variables = {}) {
    const body = JSON.stringify({ query, variables });
    const file = new URL(`${createHash('sha1').update(siteName + body).digest('hex')}.json`, CACHE_DIR);
    if (!fresh) {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch {
        // в .cache такого ответа нет, спрашиваем сайт
      }
    }
    const data = await download(siteName, body);
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, JSON.stringify(data));
    return data;
  };
}

async function download(siteName, body) {
  const site = SITES[siteName];
  let problem;
  for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
    await sleep(Math.max(0, (lastRequestAt[siteName] ?? 0) + site.pauseMs - Date.now()));
    lastRequestAt[siteName] = Date.now();

    let waitMs = attempt * 5000;
    try {
      const response = await fetch(site.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...site.headers },
        body,
        signal: AbortSignal.timeout(30_000),
      });
      const text = await response.text();
      if (response.ok) {
        const { data, errors } = JSON.parse(text);
        if (!errors) return data;
        throw Object.assign(new Error(JSON.stringify(errors).slice(0, 300)), { final: true });
      }
      problem = `код ${response.status}: ${text.slice(0, 200)}`;
      // 429 - слишком часто, 5xx - сайт временно не работает. Остальное не исправится само.
      if (response.status !== 429 && response.status < 500) throw Object.assign(new Error(problem), { final: true });
      if (response.status === 429) waitMs = (Number(response.headers.get('retry-after')) || 60) * 1000;
    } catch (error) {
      if (error.final) throw new Error(`${siteName}: ${error.message}`);
      problem = error.message;
    }
    if (attempt < MAX_TRIES) {
      console.log(`  ${siteName}: ${problem}. Жду ${Math.round(waitMs / 1000)} с`);
      await sleep(waitMs);
    }
  }
  throw new Error(`${siteName} не отвечает: ${problem}`);
}
