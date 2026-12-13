// Экран перед игрой: выбор числа раундов.
// animeCount - сколько аниме в базе. onStart(число раундов) вызывается по кнопке.
import { element } from './helpers.js';

export function showSetupScreen(root, { rules, animeCount, onStart }) {
  const available = rules.roundOptions.filter((count) => count <= animeCount);
  let selected = available.includes(rules.defaultRounds) ? rules.defaultRounds : available.at(-1);

  const form = element('form', 'panel');
  const choice = element('fieldset', 'round-choice');
  choice.append(element('legend', '', 'Сколько раундов играем?'));
  for (const count of rules.roundOptions) {
    const label = element('label', 'round-option');
    const radio = element('input', '');
    radio.type = 'radio';
    radio.name = 'rounds';
    radio.value = count;
    radio.disabled = !available.includes(count);
    radio.checked = count === selected;
    radio.addEventListener('change', () => {
      selected = count;
    });
    label.append(radio, element('span', '', count));
    choice.append(label);
  }

  const start = element('button', 'main-button', 'Начать игру');
  start.disabled = available.length === 0;
  form.append(
    element('h1', '', 'Угадай аниме по персонажам'),
    element('p', 'muted', 'Карточки открываются от сложной к лёгкой. Узнали аниме — жмите ПРОБЕЛ.'),
    choice,
  );
  if (available.length < rules.roundOptions.length) {
    form.append(element('p', 'muted', `Часть вариантов недоступна: в базе пока только ${animeCount} аниме.`));
  }
  form.append(start);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onStart(selected);
  });

  root.replaceChildren(form);
}
