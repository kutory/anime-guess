// Собирает базу аниме для игры из AniList, Shikimori и MyAnimeList (через Jikan).
//
//   npm run db                  - около 1000 аниме
//   npm run db -- --count=20    - обновить 20 самых популярных, остальные не трогать
//   npm run db -- --fresh       - скачать всё заново, чтобы обновить базу
//
// Если сборку прервать, та же команда продолжит с того же места. Игра до конца
// сборки работает на прежней базе.
//
// Результат: public/data/anime.json (для игры) и data/candidates.json (запасные
// картинки и персонажи для страницы проверки, npm run review). Решения с этой
// страницы берутся из data/decisions.json. Форматы описаны в GAME_DESIGN.md.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { isAnimeRemoved, keepRemoved, mergeBase, pickPool, resolveCards, resolveImages, toGameEntry } from './decisions.js';
import { loadCandidates, loadDecisions, OUTPUT, saveBase, saveCandidates } from './files.js';
import { clearProgress, loadProgress, saveProgress } from './progress.js';
import {
  cleanTitle, collectAliases, continuesTitle, findConnected, findRussianName,
  findRussianNameBySynonym, findSameCharacter, findSimilarRussianName, isGuest, isUsable, pickCharacters,
} from './rules.js';
import { createClient } from './sources.js';
import { loadYears } from './years.js';

const PROGRESS = new URL('../.cache/progress.json', import.meta.url);
const BASE_SIZE = 1000; // столько аниме держим в игре
const PAGE = 50; // больше за один запрос сайты не отдают
const SKIPPED_KINDS = new Set(['music', 'pv', 'cm']); // клипы и реклама

const { values: options } = parseArgs({
  options: { count: { type: 'string', default: String(BASE_SIZE) }, fresh: { type: 'boolean', default: false } },
});
const count = Number(options.count);
if (!Number.isInteger(count) || count < 1) throw new Error('--count должен быть целым числом больше нуля');

const progress = await loadProgress(PROGRESS, { count, fresh: options.fresh });
const fresh = progress?.fresh ?? options.fresh;
const { request, loadMalPictures, fingerprint } = createClient({ fresh });
const decisions = await loadDecisions();
const result = (progress?.result ?? []).filter(({ id }) => !isAnimeRemoved(decisions, id));
const skipped = progress?.skipped ?? [];
const usedMalIds = new Set(progress?.usedMalIds); // все части уже просмотренных франшиз
if (progress) console.log(`Продолжаю прерванную сборку: уже готово ${result.length} из ${count}`);
for (let page = 1; result.length < count; page += 1) {
  const { popular, isLastPage } = await loadPopular(page);
  for (const anime of popular) {
    if (result.length === count) break;
    if (usedMalIds.has(anime.malId)) continue; // эта франшиза уже есть
    const entry = await buildEntry(anime); // у убранного тоже: так пропустим все его части
    if (isAnimeRemoved(decisions, anime.anilistId)) entry.problem ??= 'убрано при проверке';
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
const { anime: oldBase } = JSON.parse(await readFile(OUTPUT, 'utf8'));
const years = await loadYears(request, [...new Set([...result, ...oldBase].map(({ id }) => id))]);
for (const entry of result) entry.year = years.get(entry.id) ?? null;
const base = mergeBase(oldBase, result.map((entry) => toGameEntry(entry, decisions)), decisions.removedAnime, BASE_SIZE)
  .map(({ id, year, ...anime }) => ({ id, year: years.get(id) ?? year ?? null, ...anime }));
await saveBase(base);
await saveCandidates(keepRemoved(await loadCandidates().catch(() => []), result, decisions));
await clearProgress(PROGRESS);
console.log(`\nГотово: пересобрано ${result.length}, всего в базе ${base.length} аниме`);
const withoutMal = result.filter(({ malMissing }) => malMissing).length;
if (withoutMal > 0) console.log(`Без картинок MyAnimeList (Jikan не ответил): ${withoutMal} аниме. Запустите сборку ещё раз позже`);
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
  const cast = usable.filter((character) => !isGuest(character, appearances.get(character.id) ?? [], franchiseIds));
  const picked = pickCharacters(cast);
  if (!picked) return { problem: 'не хватает персонажей' };
  const entry = {
    id: anilistId,
    titles,
    aliases,
    picked: Object.fromEntries(Object.entries(picked).map(([level, { id }]) => [level, id])),
    characters: cast,
  };
  if (!resolveCards(entry, decisions)) return { problem: 'не хватает персонажей после проверки' };

  const shikimoriCharacters = await loadShikimoriCharacters(malId);
  const findName = async ({ name, otherNames }) =>
    findRussianName(name, otherNames, shikimoriCharacters) ??
    findSimilarRussianName(name, shikimoriCharacters) ??
    (await searchRussianName(name)) ??
    findRussianNameBySynonym(name, shikimoriCharacters);

  entry.characters = [];
  const usedCharacters = new Set(); // номера на Shikimori
  for (const character of pickPool({ ...entry, characters: cast }, decisions)) {
    const same = findSameCharacter(character.name, character.otherNames, shikimoriCharacters);
    // Две записи об одном персонаже (например, в разном возрасте) дали бы две одинаковые карточки.
    if (same && usedCharacters.has(same.id)) continue;
    if (same) usedCharacters.add(same.id);
    const malPictures = same ? await loadMalPictures(same.id) : []; // номера персонажей там те же
    if (!malPictures) entry.malMissing = true;
    // На Shikimori обычно кадр, на AniList чаще арт или манга, поэтому он последний.
    const images = await keepDifferent([same?.poster?.originalUrl, ...(malPictures ?? []), character.image]);
    if (images.length === 0) continue;
    const { id, role, fans } = character;
    entry.characters.push({ id, name: { ru: await findName(character), en: character.name }, role, fans, images });
  }
  const known = new Set(entry.characters.map(({ id }) => id));
  const cards = resolveCards(entry, decisions);
  if (!cards || !Object.values(cards).every((id) => known.has(id))) return { problem: 'не хватает персонажей с картинками' };
  await checkChosenImages(entry);
  const shown = Object.values(resolveCards(entry, decisions)).map((id) => resolveImages(entry, id, decisions).current);
  if (new Set(shown).size < shown.length) return { problem: 'одна картинка на двух карточках' };
  return entry;
}

// Убирает картинки, которые не открываются, и одинаковые файлы с разных сайтов.
async function keepDifferent(urls) {
  const byFile = new Map();
  for (const url of urls.filter(Boolean)) {
    const file = await fingerprint(url);
    if (file && !byFile.has(file)) byFile.set(file, url);
  }
  return [...byFile.values()];
}

// Выбранная при проверке картинка могла исчезнуть с сайта или смениться.
async function checkChosenImages(entry) {
  const wanted = decisions.anime[entry.id] ?? {};
  for (const id of Object.values(resolveCards(entry, decisions))) {
    const { name } = entry.characters.find((character) => character.id === id);
    const { all, current } = resolveImages(entry, id, decisions);
    const chosen = wanted.images?.[id];
    if (chosen && !all.includes(chosen)) console.log(`  ${name.en}: выбранной картинки больше нет, взята другая`);
    if (wanted.extra?.[id]?.includes(current) && !(await fingerprint(current, { recheck: true }))) {
      console.log(`  ${name.en}: выбранный кадр не открывается, его нужно заменить: ${current}`);
    }
  }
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
    'query ($ids: String) { animes(ids: $ids) { characterRoles { character { id name russian synonyms poster { originalUrl } } } } }',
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
