// Поиск аниме для подсказок. Не связан с экраном.
// Ищет по всем названиям сразу: русскому, английскому, ромадзи и коротким.

const DEFAULT_LIMIT = 5;

// Готовит базу к поиску. Вызывается один раз после загрузки.
export function createSearch(animeList) {
  const entries = animeList.map((anime) => ({
    anime,
    names: [...Object.values(anime.titles), ...anime.aliases].filter(Boolean).map(prepareName),
  }));

  // Возвращает подходящие аниме, лучшие совпадения первыми.
  return function search(text, limit = DEFAULT_LIMIT) {
    const words = toWords(text);
    if (words.length === 0) return [];
    return entries
      .map(({ anime, names }) => ({
        anime,
        score: Math.min(...names.map((name) => matchScore(name, words))),
      }))
      .filter(({ score }) => score < Infinity)
      .sort((a, b) => a.score - b.score)
      .slice(0, limit)
      .map(({ anime }) => anime);
  };
}

// Чем меньше число, тем лучше совпадение. Infinity - не подходит.
function matchScore(name, queryWords) {
  const query = queryWords.join('');
  if (name.joined === query) return 0;
  if (name.joined.startsWith(query)) return 1;
  if (queryWords.every((part) => name.words.some((word) => word.startsWith(part)))) return 2;
  if (query.length >= 3 && name.joined.includes(query)) return 3;

  const typos = Math.min(...name.tails.map((tail) => typosInStart(query, tail)));
  return typos <= allowedTypos(query) ? 3 + typos : Infinity;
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
function typosInStart(query, target) {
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
  }
  return Math.min(...rows[query.length]);
}
