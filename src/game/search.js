// Поиск аниме для подсказок. Не связан с экраном.
// Ищет по всем названиям сразу: русскому, английскому, ромадзи и коротким.

const DEFAULT_LIMIT = 5;

// Готовит базу к поиску. Вызывается один раз после загрузки.
export function createSearch(animeList) {
  const entries = animeList.map((anime) => {
    const names = [...Object.values(anime.titles), ...anime.aliases].filter(Boolean).map(prepareName);
    // Все названия с каждого слова: опечатки ищем и в середине названия.
    return { anime, names, tails: [...new Set(names.flatMap(({ tails }) => tails))] };
  });

  // Возвращает подходящие аниме, лучшие совпадения первыми.
  return function search(text, limit = DEFAULT_LIMIT) {
    const words = toWords(text);
    if (words.length === 0) return [];
    const query = words.join('');
    const scored = entries.map(({ anime, names, tails }) => ({
      anime,
      tails,
      score: Math.min(...names.map((name) => matchScore(name, words, query))),
    }));

    // Искать опечатки долго, поэтому только если точных совпадений мало.
    const allowed = allowedTypos(query);
    if (allowed > 0 && scored.filter(({ score }) => score < Infinity).length < limit) {
      for (const item of scored) {
        if (item.score === Infinity) item.score = typoScore(item.tails, query, allowed);
      }
    }
    return scored
      .filter(({ score }) => score < Infinity)
      .sort((a, b) => a.score - b.score)
      .slice(0, limit)
      .map(({ anime }) => anime);
  };
}

// Чем меньше число, тем лучше совпадение. Infinity - не подходит.
function matchScore(name, queryWords, query) {
  if (name.joined === query) return 0;
  if (name.joined.startsWith(query)) return 1;
  if (queryWords.every((part) => name.words.some((word) => word.startsWith(part)))) return 2;
  if (query.length >= 3 && name.joined.includes(query)) return 3;
  return Infinity;
}

// Совпадения с опечатками всегда хуже точных: от 4 и больше.
function typoScore(tails, query, allowed) {
  let best = Infinity;
  for (const tail of tails) {
    best = Math.min(best, typosInStart(query, tail.slice(0, query.length + allowed), allowed));
    if (best === 1) break; // лучше уже не будет
  }
  return 3 + best;
}

// В коротких словах опечатки не прощаем, иначе подойдёт почти всё.
function allowedTypos(query) {
  if (query.length < 4) return 0;
  return query.length < 8 ? 1 : 2;
}

function prepareName(name) {
  const words = toWords(name);
  return {
    words,
    joined: words.join(''), // без пробелов, чтобы «ванпис» находил «Ван-Пис»
    tails: words.map((_, i) => words.slice(i).join('')), // название с каждого слова
  };
}

// «Ван-Пис!» -> ['ван', 'пис']. Регистр, знаки, ё/е и чёрточки над буквами не важны.
export function toWords(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Сколько опечаток между query и началом target. Опечатка - лишняя, пропущенная
// или не та буква, либо две соседние буквы, набранные в обратном порядке.
// Если их больше allowed, возвращает Infinity.
function typosInStart(query, target, allowed) {
  const rows = [Array.from({ length: target.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= query.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= target.length; j += 1) {
      const same = query[i - 1] === target[j - 1];
      row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + (same ? 0 : 1));
      const swapped = i > 1 && j > 1 && query[i - 1] === target[j - 2] && query[i - 2] === target[j - 1];
      if (swapped) row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
    }
    rows.push(row);
    // Обе последние строки уже хуже допустимого: дальше будет только больше.
    if (Math.min(...row) > allowed && Math.min(...rows[i - 1]) > allowed) return Infinity;
  }
  const typos = Math.min(...rows[query.length]);
  return typos <= allowed ? typos : Infinity;
}
