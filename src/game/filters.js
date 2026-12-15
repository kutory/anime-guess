// Сложность и фильтры: из каких аниме брать раунды. Числа лежат в правилах режима.

// Что действует при этом выборе: { top, yearFrom }. yearFrom = 0 - все годы.
// Ручные значения работают только при сложности «Своя».
export function chosenFilter(rules, { difficulty, topAnime, yearFrom }) {
  const preset = rules.difficulties.find(({ id }) => id === difficulty);
  return preset?.top ? { top: preset.top, yearFrom: 0 } : { top: topAnime, yearFrom };
}

// Номера подходящих аниме. animeList - база: аниме в ней стоят по популярности.
export function animePool(animeList, { top, yearFrom }) {
  return animeList
    .slice(0, top)
    .filter(({ year }) => !yearFrom || year >= yearFrom) // без года - только «все годы»
    .map(({ id }) => id);
}

// Сколько аниме нужно, чтобы хватило на все раунды и все возможные финалы.
export function neededAnime(rules, totalRounds) {
  return totalRounds + rules.final.quickCount + 1;
}

// Текст предупреждения или null, если аниме хватает.
export function poolProblem(rules, poolSize, totalRounds) {
  const needed = neededAnime(rules, totalRounds);
  if (poolSize >= needed) return null;
  return `Подходящих аниме только ${poolSize}, а на ${totalRounds} раундов с финалами нужно ${needed}. Выберите меньше раундов или другие фильтры.`;
}

// «топ-300», а самый большой вариант - вся база: «все 1000».
export function topText(rules, top, animeCount) {
  return top >= rules.topOptions.at(-1) ? `все ${Math.min(top, animeCount)}` : `топ-${top}`;
}

export const yearText = (yearFrom) => (yearFrom ? `с ${yearFrom} года` : 'все годы');

export function filterText(rules, { top, yearFrom }, animeCount) {
  return `${topText(rules, top, animeCount)}, ${yearText(yearFrom)}`;
}
