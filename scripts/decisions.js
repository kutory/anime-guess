// Решения со страницы проверки (npm run review): какие картинки, персонажи и
// аниме поставить вместо выбранных скриптом. Хранятся в data/decisions.json.
// Здесь только логика, без файлов и сайтов, поэтому она проверяется тестами.
//
// Формат: {
//   removedAnime: [номер аниме],
//   anime: { номер аниме: {
//     removed: [номер персонажа],            убранные персонажи
//     cards: { hard: номер персонажа },      кто встал на место убранного
//     extra: { номер персонажа: [ссылка] },  кадры, добавленные вручную
//     images: { номер персонажа: ссылка },   выбранная картинка
//   } }
// }
export const LEVELS = ['hard', 'medium', 'easy', 'superEasy'];

export const emptyDecisions = () => ({ removedAnime: [], anime: {} });

const decisionsFor = (decisions, animeId) => ({
  removed: [], cards: {}, extra: {}, images: {}, ...decisions.anime[animeId],
});

const withAnime = (decisions, animeId, changes) => ({
  ...decisions,
  anime: { ...decisions.anime, [animeId]: { ...decisionsFor(decisions, animeId), ...changes } },
});

export const isAnimeRemoved = (decisions, animeId) => decisions.removedAnime.includes(animeId);

// Следующий по популярности на место убранного. Сначала ищем того, с кем карточки
// останутся по порядку сложности. cards: { уровень: номер персонажа }.
export function nextCharacter(characters, cards, level, removed) {
  const byId = new Map(characters.map((character) => [character.id, character]));
  const busy = new Set([...removed, ...Object.values(cards)]);
  const free = characters.filter(({ id }) => !busy.has(id)).sort((a, b) => b.fans - a.fans);
  if (level === 'superEasy') return free.find(({ role }) => role === 'MAIN') ?? free[0] ?? null;

  const { fans } = byId.get(cards[level]);
  const place = LEVELS.indexOf(level);
  const fansAt = (index) => byId.get(cards[LEVELS[index]])?.fans;
  const least = fansAt(place - 1) ?? 0;
  const most = fansAt(place + 1) ?? Infinity;
  const below = free.filter((character) => character.fans <= fans);
  const above = free.filter((character) => character.fans > fans).reverse();
  return (
    below.find((character) => character.fans >= least) ??
    above.find((character) => character.fans <= most) ??
    below[0] ?? above[0] ?? null
  );
}

// Кто в итоге на карточках: { уровень: номер персонажа } или null, если кого-то
// не хватает. entry: { id, picked: { уровень: номер }, characters: [...] }.
export function resolveCards(entry, decisions) {
  const { removed, cards: replaced } = decisionsFor(decisions, entry.id);
  const known = new Set(entry.characters.map(({ id }) => id));
  const cards = { ...entry.picked };
  const isReplaced = (level) => known.has(replaced[level]) && !removed.includes(replaced[level]);
  for (const level of LEVELS) if (isReplaced(level)) cards[level] = replaced[level];
  for (const level of LEVELS) {
    const isTwice = !isReplaced(level) && LEVELS.some((other) => other !== level && cards[other] === cards[level]);
    if (!removed.includes(cards[level]) && !isTwice) continue;
    const next = nextCharacter(entry.characters, cards, level, removed);
    if (!next) return null;
    cards[level] = next.id;
  }
  return cards;
}

// Все картинки персонажа и та, что сейчас выбрана.
export function resolveImages(entry, characterId, decisions) {
  const { extra, images } = decisionsFor(decisions, entry.id);
  const character = entry.characters.find(({ id }) => id === characterId);
  const all = [...new Set([...(extra[characterId] ?? []), ...character.images])];
  const chosen = images[characterId];
  return { all, current: all.includes(chosen) ? chosen : all[0] };
}

// ---------- Кнопки на странице проверки. Каждая возвращает новые решения. ----------

export function chooseNextImage(entry, level, decisions) {
  const id = resolveCards(entry, decisions)[level];
  const { all, current } = resolveImages(entry, id, decisions);
  const next = all[(all.indexOf(current) + 1) % all.length];
  const { images } = decisionsFor(decisions, entry.id);
  return withAnime(decisions, entry.id, { images: { ...images, [id]: next } });
}

// Меняется только эта карточка, остальные три остаются. null - запасных больше нет.
export function removeCharacter(entry, level, decisions) {
  const cards = resolveCards(entry, decisions);
  const { removed, cards: replaced } = decisionsFor(decisions, entry.id);
  const next = nextCharacter(entry.characters, cards, level, [...removed, cards[level]]);
  if (!next) return null;
  return withAnime(decisions, entry.id, {
    removed: [...removed, cards[level]],
    cards: { ...replaced, [level]: next.id },
  });
}

export function toggleAnime(entry, decisions) {
  const removedAnime = isAnimeRemoved(decisions, entry.id)
    ? decisions.removedAnime.filter((id) => id !== entry.id)
    : [...decisions.removedAnime, entry.id];
  return { ...decisions, removedAnime };
}

// ---------- Сборка базы ----------

// Запись для игры в формате public/data/anime.json.
export function toGameEntry(entry, decisions) {
  const cards = resolveCards(entry, decisions);
  if (!cards) return null;
  const characters = LEVELS.map((level) => {
    const { name } = entry.characters.find(({ id }) => id === cards[level]);
    return [level, { name, image: resolveImages(entry, cards[level], decisions).current }];
  });
  return { id: entry.id, year: entry.year ?? null, titles: entry.titles, aliases: entry.aliases, characters: Object.fromEntries(characters) };
}

// Кого сохранить для страницы проверки: четверо на карточках, прежние решения
// и по нескольку следующих на каждый уровень.
export function pickPool(entry, decisions, spare = 3) {
  const { removed } = decisionsFor(decisions, entry.id);
  const cards = resolveCards(entry, decisions);
  const pool = new Set([...Object.values(entry.picked), ...removed, ...Object.values(cards ?? {})]);
  for (const level of cards ? LEVELS : []) {
    let current = cards;
    const gone = [...removed];
    for (let i = 0; i < spare; i += 1) {
      gone.push(current[level]);
      const next = nextCharacter(entry.characters, current, level, gone);
      if (!next) break;
      pool.add(next.id);
      current = { ...current, [level]: next.id };
    }
  }
  return entry.characters.filter(({ id }) => pool.has(id));
}

// Пересобранные аниме заменяют старые, остальные остаются: сборка 20 аниме не
// должна укорачивать базу, иначе её не хватит на игру.
export function mergeBase(old, rebuilt, removedAnime, size) {
  const done = new Set([...rebuilt.map(({ id }) => id), ...removedAnime]);
  const kept = old.filter(({ id }) => !done.has(id));
  return [...rebuilt, ...kept].slice(0, Math.max(size, rebuilt.length));
}

// Убранные аниме остаются в конце страницы проверки: иначе после пересборки их
// уже не вернуть кнопкой.
export function keepRemoved(oldCandidates, rebuilt, decisions) {
  const done = new Set(rebuilt.map(({ id }) => id));
  return [...rebuilt, ...oldCandidates.filter(({ id }) => isAnimeRemoved(decisions, id) && !done.has(id))];
}
