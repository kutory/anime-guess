// Запросы к AniList, Shikimori и MyAnimeList (через Jikan): с паузами, повторами и запоминанием ответов.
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
  // Jikan: не больше 60 запросов в минуту.
  jikan: { url: 'https://api.jikan.moe/v4', pauseMs: 1100, headers: {} },
  // Сами файлы картинок.
  images: { url: '', pauseMs: 250, headers: { 'User-Agent': 'guess-anime-db-builder' } },
};
const lastRequestAt = {};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// fresh = true: не брать старые ответы из .cache.
export function createClient({ fresh }) {
  let isJikanDown = false;

  // Запрос к AniList или Shikimori.
  function request(siteName, query, variables = {}) {
    const body = JSON.stringify({ query, variables });
    return remember(siteName + body, () =>
      download(siteName, '', { method: 'POST', body }, async (response) => {
        const { data, errors } = JSON.parse(await response.text());
        if (errors) throw Object.assign(new Error(JSON.stringify(errors).slice(0, 300)), { final: true });
        return data;
      }),
    );
  }

  // Ссылки на картинки персонажа с MyAnimeList. null - Jikan не работает: база
  // собирается без него, а следующая сборка спросит снова.
  async function loadMalPictures(malId) {
    const path = `/characters/${malId}/pictures`;
    try {
      return await remember(`jikan${path}`, () => {
        if (isJikanDown) throw new Error('Jikan не работает');
        return download('jikan', path, {}, async (response) =>
          response.status === 404 ? [] : (await response.json()).data.map(({ jpg }) => jpg.image_url), 2);
      });
    } catch (error) {
      if (!isJikanDown) console.log(`  ${error.message}. Дальше без картинок MyAnimeList`);
      isJikanDown = true;
      return null;
    }
  }

  // Отпечаток файла: у одинаковых картинок он один. null - картинка не открывается.
  async function fingerprint(url, { recheck = false } = {}) {
    try {
      return await remember(`image${url}`, () =>
        download('images', url, {}, async (response) => {
          if (!response.headers.get('content-type')?.startsWith('image/')) {
            throw Object.assign(new Error('это не картинка'), { final: true });
          }
          return createHash('sha1').update(Buffer.from(await response.arrayBuffer())).digest('hex');
        }, 2), recheck);
    } catch {
      return null;
    }
  }

  return { request, loadMalPictures, fingerprint };

  async function remember(key, load, recheck = false) {
    const file = new URL(`${createHash('sha1').update(key).digest('hex')}.json`, CACHE_DIR);
    if (!fresh && !recheck) {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch {
        // в .cache такого ответа нет, спрашиваем сайт
      }
    }
    const data = await load();
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, JSON.stringify(data));
    return data;
  }
}

async function download(siteName, path, init, read, maxTries = MAX_TRIES) {
  const site = SITES[siteName];
  let problem;
  for (let attempt = 1; attempt <= maxTries; attempt += 1) {
    await sleep(Math.max(0, (lastRequestAt[siteName] ?? 0) + site.pauseMs - Date.now()));
    lastRequestAt[siteName] = Date.now();

    let waitMs = attempt * 5000;
    try {
      const response = await fetch(site.url + path, {
        ...init,
        headers: { ...(init.body && { 'Content-Type': 'application/json', Accept: 'application/json' }), ...site.headers },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok || (siteName === 'jikan' && response.status === 404)) return await read(response);
      problem = `код ${response.status}: ${(await response.text()).slice(0, 200)}`;
      // 429 - слишком часто, 5xx - сайт временно не работает. Остальное не исправится само.
      if (response.status !== 429 && response.status < 500) throw Object.assign(new Error(problem), { final: true });
      if (response.status === 429) waitMs = (Number(response.headers.get('retry-after')) || 60) * 1000;
    } catch (error) {
      if (error.final) throw new Error(`${siteName}: ${error.message}`);
      problem = error.message;
    }
    if (attempt < maxTries) {
      console.log(`  ${siteName}: ${problem}. Жду ${Math.round(waitMs / 1000)} с`);
      await sleep(waitMs);
    }
  }
  throw new Error(`${siteName} не отвечает: ${problem}`);
}
