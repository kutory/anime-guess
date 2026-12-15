// Экран перед одиночной игрой: выбор числа раундов и популярности аниме.
// animeCount - сколько аниме в базе. onStart(число раундов, популярность) вызывается по кнопке.
// extraButtons - дополнительные маленькие кнопки: [{ text, onClick }].
import { element, smallButton } from './helpers.js';
import { createRoundChoice, createTopChoice } from './roundChoice.js';

export function showSetupScreen(root, { rules, animeCount, onStart, extraButtons }) {
  const available = rules.roundOptions.filter((count) => count <= animeCount);
  let selected = available.includes(rules.defaultRounds) ? rules.defaultRounds : available.at(-1);

  const form = element('form', 'panel');
  const choice = createRoundChoice({
    options: rules.roundOptions,
    isAvailable: (count) => available.includes(count),
    onChange: (count) => {
      selected = count;
    },
  });
  choice.select(selected);

  let top = rules.defaultTop;
  const topChoice = createTopChoice({
    options: rules.topOptions,
    animeCount,
    onChange: (value) => {
      top = value;
    },
  });
  topChoice.select(top);

  const start = element('button', 'main-button', 'Начать игру');
  start.disabled = available.length === 0;
  form.append(
    element('h1', '', 'Игра на одном компьютере'),
    element('p', 'muted', 'Карточки открываются от сложной к лёгкой. Узнали аниме — жмите ПРОБЕЛ.'),
    choice.node,
    topChoice.node,
  );
  if (available.length < rules.roundOptions.length) {
    form.append(element('p', 'muted', `Часть вариантов недоступна: в базе пока только ${animeCount} аниме.`));
  }
  form.append(start, ...extraButtons.map(({ text, onClick }) => smallButton(text, onClick)));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onStart(selected, top);
  });

  root.replaceChildren(form);
}
