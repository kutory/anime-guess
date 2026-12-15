// Сложность и фильтры «Популярность» и «Годы». Общий блок для одиночной игры и лобби.
import { chosenFilter, filterText, topText, yearText } from '../game/filters.js';
import { element } from './helpers.js';
import { createChoice } from './roundChoice.js';

// animeCount - сколько аниме в базе. onChange получает то, что изменилось:
// { difficulty }, { topAnime } или { yearFrom }.
export function createFilterChoice({ rules, animeCount, onChange }) {
  const difficulty = createChoice({
    name: 'difficulty',
    legend: 'Сложность',
    options: rules.difficulties.map(({ id }) => id),
    text: (id) => rules.difficulties.find((item) => item.id === id).name,
    onChange: (value) => onChange({ difficulty: value }),
  });
  const summary = element('p', 'muted filter-summary');
  const top = createChoice({
    name: 'top',
    legend: 'Популярность',
    options: rules.topOptions,
    text: (value) => topText(rules, value, animeCount),
    onChange: (value) => onChange({ topAnime: value }),
  });
  const years = createChoice({
    name: 'years',
    legend: 'Годы',
    options: rules.yearOptions,
    text: yearText,
    onChange: (value) => onChange({ yearFrom: value }),
  });
  for (const choice of [difficulty, top, years]) choice.node.classList.add('is-wide');

  const node = element('div', 'filters');
  node.append(difficulty.node, summary, top.node, years.node);

  return {
    node,
    // canChange = false: гостю в лобби видно только сложность и что в неё входит.
    select(settings, canChange = true) {
      const isCustom = settings.difficulty === 'custom';
      const text = filterText(rules, chosenFilter(rules, settings), animeCount);
      const { name } = rules.difficulties.find(({ id }) => id === settings.difficulty);
      difficulty.node.hidden = !canChange;
      difficulty.select(settings.difficulty);
      summary.textContent = canChange ? text : `Сложность: ${name} (${text}). Её выбирает хост.`;
      top.node.hidden = years.node.hidden = !canChange || !isCustom;
      top.select(settings.topAnime);
      years.select(settings.yearFrom);
    },
  };
}
