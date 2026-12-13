// Собирает базу аниме для игры из AniList и Shikimori.
//
//   npm run db                  - около 300 аниме
//   npm run db -- --count=20    - столько, сколько указано
//   npm run db -- --fresh       - скачать всё заново, чтобы обновить базу
//
// Если сборку прервать, та же команда продолжит с того же места. Игра до конца
// сборки работает на прежней базе.
//
// Результат: public/data/anime.json. Формат описан в GAME_DESIGN.md.
import { parseArgs } from 'node:util';
import { clearProgress, loadProgress, saveProgress, writeSafely } from './progress.js';
import {
  cleanTitle, collectAliases, continuesTitle, findConnected, findRussianName,
  findRussianNameBySynonym, findSimilarRussianName, isGuest, isUsable, pickCharacters,
} from './rules.js';
import { createClient } from './sources.js';

const OUTPUT = new URL('../public/data/anime.json', import.meta.url);
const PROGRESS = new URL('../.cache/progress.json', import.meta.url);
const PAGE = 50; // больше за один запрос сайты не отдают
const SKIPPED_KINDS = new Set(['music', 'pv', 'cm']); // клипы и реклама

const { values: options } = parseArgs({
  options: { count: { type: 'string', default: '300' }, fresh: { type: 'boolean', default: false } },
});
const count = Number(options.count);
if (!Number.isInteger(count) || count < 1) throw new Error('--count должен быть целым числом больше нуля');

const progress = await loadProgress(PROGRESS, { count, fresh: options.fresh });
const fresh = progress?.fresh ?? options.fresh;
const request = createClient({ fresh });
const result = progress?.result ?? [];
const skipped = progress?.skipped ?? [];
const usedMalIds = new Set(progress?.usedMalIds); // все части уже просмотренных франшиз
if (progress) console.log(`Продолжаю прерванную сборку: уже готово ${result.length} из ${count}`);
for (let page = 1; result.length < count; page += 1) {
  const { popular, isLastPage } = await loadPopular(page);
  for (const anime of popular) {
    if (result.length === count) break;
    if (usedMalIds.has(anime.malId)) continue; // эта франшиза уже есть
    const entry = await buildEntry(anime);
    if (entry.problem) {
      skipped.push(`${anime.name}: ${entry.problem}`);
    } else {
      result.push(entry);
    }
    await saveProgress(PROGRESS, { count, fresh, result, skipped, usedMalIds: [...usedMalIds] });
    if (!entry.problem) console.log(`${result.length}/${count} ${entry.titles.ru ?? entry.titles.romaji}`);
  }
  if (isLastPage) break;
}
await save(result);
await clearProgress(PROGRESS);
console.log(`\nГотово: ${result.length} аниме в public/data/anime.json`);
if (skipped.length > 0) console.log(`Пропущены:\n  ${skipped.join('\n  ')}`);

// Страница популярных аниме. Самая популярная часть франшизы встретится первой.
async function loadPopular(page) {
  const { Page } = await request(
    'anilist',
    `query ($page: Int) { Page(page: $page, perPage: ${PAGE}) {
      pageInfo { hasNextPage }
      media(type: ANIME, sort: POPULARITY_DESC, isAdult: false, format_not: MUSIC) { id idMal }
    } }`,
    { page },
  );
  // Номера аниме на Shikimori совпадают с MyAnimeList (idMal).
  const media = Page.media.filter(({ idMal }) => idMal);
  const { animes } = await request(
    'shikimori',
    `query ($ids: String) { animes(ids: $ids, limit: ${PAGE}) { id name franchise } }`,
    { ids: media.map(({ idMal }) => idMal).join(',') },
  );
  const byMalId = new Map(animes.map((anime) => [Number(anime.id), anime]));

  const popular = media
    .filter(({ idMal }) => byMalId.has(idMal))
    .map(({ id, idMal }) => {
      const { name, franchise } = byMalId.get(idMal);
      return { anilistId: id, malId: idMal, name, franchise };
    });
  return { popular, isLastPage: !Page.pageInfo.hasNextPage };
}

async function buildEntry({ anilistId, malId, name, franchise }) {
  const allParts = await loadParts(malId, franchise);
  const allAnilistParts = await loadAnilistParts(allParts.map((part) => Number(part.id)));
  const franchiseIds = findConnected(malId, allAnilistParts);
  for (const part of allParts) {
    if (continuesTitle(part, { name })) franchiseIds.add(Number(part.id));
  }
  franchiseIds.forEach((id) => usedMalIds.add(id));
  const parts = allParts.filter((part) => franchiseIds.has(Number(part.id)));
  const anilistParts = allAnilistParts.filter((part) => franchiseIds.has(part.idMal));
  const mainPart = parts.find((part) => Number(part.id) === malId);
  const mainAnilist = anilistParts.find((part) => part.idMal === malId);

  const titles = {
    ru: cleanTitle(mainPart.russian),
    en: cleanTitle(mainAnilist.title.english ?? mainPart.english),
    romaji: cleanTitle(mainAnilist.title.romaji),
  };
  const namesOf = (part) => [part.russian, part.licenseNameRu, part.english, part.name, ...part.synonyms];
  const anilistNamesOf = (part) => [part.title.english, part.title.romaji, ...part.synonyms];
  const mainNames = [...namesOf(mainPart), ...anilistNamesOf(mainAnilist)].filter(Boolean);
  const aliases = collectAliases(
    [...mainNames, ...parts.flatMap(namesOf), ...anilistParts.flatMap(anilistNamesOf)],
    titles,
  );

  const usable = (await loadCharacters(anilistId)).filter((character) => isUsable(character));
  const appearances = await loadAppearances(usable.map(({ id }) => id));
  const picked = pickCharacters(
    usable.filter((character) => !isGuest(character, appearances.get(character.id) ?? [], franchiseIds)),
  );
  if (!picked) return { problem: 'не хватает персонажей' };

  const shikimoriCharacters = await loadShikimoriCharacters(malId);
  const toCard = async ({ name, otherNames, image }) => ({
    name: {
      ru:
        findRussianName(name, otherNames, shikimoriCharacters) ??
        findSimilarRussianName(name, shikimoriCharacters) ??
        (await searchRussianName(name)) ??
        findRussianNameBySynonym(name, shikimoriCharacters),
      en: name,
    },
    image,
  });
  return {
    id: anilistId,
    titles,
    aliases,
    characters: {
      hard: await toCard(picked.hard),
      medium: await toCard(picked.medium),
      easy: await toCard(picked.easy),
      superEasy: await toCard(picked.superEasy),
    },
  };
}

// Все части франшизы с Shikimori.
async function loadParts(malId, franchise) {
  const fields = 'id kind name russian english licenseNameRu synonyms';
  if (!franchise) {
    const { animes } = await request('shikimori', `query ($ids: String) { animes(ids: $ids) { ${fields} } }`, {
      ids: String(malId),
    });
    return animes;
  }
  const parts = [];
  for (let page = 1; ; page += 1) {
    const { animes } = await request(
      'shikimori',
      `query ($franchise: String, $page: PositiveInt) {
        animes(franchise: $franchise, page: $page, limit: ${PAGE}) { ${fields} }
      }`,
      { franchise, page },
    );
    parts.push(...animes);
    if (animes.length < PAGE) break;
  }
  return parts.filter((part) => Number(part.id) === malId || !SKIPPED_KINDS.has(part.kind));
}

async function loadAnilistParts(malIds) {
  const media = [];
  for (let i = 0; i < malIds.length; i += PAGE) {
    const { Page } = await request(
      'anilist',
      `query ($ids: [Int]) { Page(perPage: ${PAGE}) {
        media(idMal_in: $ids, type: ANIME) {
          idMal title { english romaji } synonyms
          relations { edges { relationType(version: 2) node { idMal type } } }
        }
      } }`,
      { ids: malIds.slice(i, i + PAGE) },
    );
    for (const { relations, ...part } of Page.media) {
      media.push({
        ...part,
        relations: relations.edges
          .filter(({ node }) => node.type === 'ANIME')
          .map(({ relationType, node }) => ({ type: relationType, malId: node.idMal })),
      });
    }
  }
  return media;
}

// 50 самых любимых персонажей аниме.
async function loadCharacters(anilistId) {
  const characters = new Map();
  for (const page of [1, 2]) {
    const { Media } = await request(
      'anilist',
      `query ($id: Int, $page: Int) { Media(id: $id) {
        characters(sort: FAVOURITES_DESC, perPage: 25, page: $page) {
          edges { role node { id name { full alternative } image { large } favourites } }
        }
      } }`,
      { id: anilistId, page },
    );
    for (const { role, node } of Media.characters.edges) {
      characters.set(node.id, {
        id: node.id,
        role,
        name: node.name.full.replace(/\s+/g, ' ').trim(),
        otherNames: node.name.alternative,
        image: node.image.large,
        fans: node.favourites,
      });
    }
  }
  return [...characters.values()];
}

// В каких ещё аниме есть эти персонажи: Map(номер персонажа -> список).
async function loadAppearances(characterIds) {
  if (characterIds.length === 0) return new Map();
  const { Page } = await request(
    'anilist',
    `query ($ids: [Int]) { Page(perPage: ${PAGE}) { characters(id_in: $ids) {
      id media(type: ANIME, sort: POPULARITY_DESC, perPage: 10) { edges { characterRole node { idMal startDate { year month } } } }
    } } }`,
    { ids: characterIds },
  );
  return new Map(
    Page.characters.map(({ id, media }) => [
      id,
      media.edges.map(({ characterRole, node: { idMal, startDate } }) => ({
        malId: idMal,
        role: characterRole,
        date: startDate.year ? startDate.year * 100 + (startDate.month ?? 0) : Infinity,
      })),
    ]),
  );
}

async function loadShikimoriCharacters(malId) {
  const { animes } = await request(
    'shikimori',
    'query ($ids: String) { animes(ids: $ids) { characterRoles { character { name russian synonyms } } } }',
    { ids: String(malId) },
  );
  return animes[0].characterRoles.map(({ character }) => character);
}

// Запасной способ: поиск по имени среди всех персонажей Shikimori.
async function searchRussianName(name) {
  const { characters } = await request(
    'shikimori',
    'query ($name: String) { characters(search: $name, limit: 10) { name russian synonyms } }',
    { name },
  );
  return findRussianName(name, [], characters);
}

// Одно аниме на строку: файл меньше, а в git видно, что именно изменилось.
async function save(anime) {
  const lines = anime.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n');
  await writeSafely(OUTPUT, `{\n  "formatVersion": 1,\n  "anime": [\n${lines}\n  ]\n}\n`);
}
