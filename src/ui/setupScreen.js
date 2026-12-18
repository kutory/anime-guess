// Экран перед одиночной игрой: число раундов, сложность и фильтры.
// animeList - база аниме. onStart(число раундов, номера подходящих аниме) вызывается по кнопке.
// extraButtons - дополнительные маленькие кнопки: [{ text, onClick }].
import { animePool, chosenFilter, poolProblem } from '../game/filters.js';
import { createFilterChoice } from './filterChoice.js';
import { element, isTouchScreen, smallButton } from './helpers.js';
import { createRoundChoice } from './roundChoice.js';

export function showSetupScreen(root, { rules, animeList, onStart, extraButtons }) {
  let totalRounds = rules.defaultRounds;
  const settings = {
    difficulty: rules.defaultDifficulty,
    topAnime: rules.defaultTop,
    yearFrom: rules.defaultYearFrom,
  };
  const pool = () => animePool(animeList, chosenFilter(rules, settings));

  const form = element('form', 'panel');
  const rounds = createRoundChoice({
    options: rules.roundOptions,
    onChange: (count) => {
      totalRounds = count;
      update();
    },
  });
  rounds.select(totalRounds);
  const filters = createFilterChoice({
    rules,
    animeCount: animeList.length,
    onChange: (changes) => {
      Object.assign(settings, changes);
      update();
    },
  });
  const warning = element('p', 'warning');
  const start = element('button', 'main-button', 'Начать игру');

  function update() {
    filters.select(settings);
    const problem = poolProblem(rules, pool().length, totalRounds);
    warning.textContent = problem ?? '';
    warning.hidden = !problem;
    start.disabled = Boolean(problem);
  }
  update();

  form.append(
    element('h1', '', 'Игра на одном компьютере'),
    element('p', 'muted', `Карточки открываются от сложной к лёгкой. Узнали аниме — ${isTouchScreen() ? 'нажмите кнопку' : 'жмите ПРОБЕЛ'}.`),
    rounds.node,
    filters.node,
    warning,
    start,
    ...extraButtons.map(({ text, onClick }) => smallButton(text, onClick)),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onStart(totalRounds, pool());
  });

  root.replaceChildren(form);
}
