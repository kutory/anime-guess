// Ряд кнопок, где выбрана одна. Им выбирают число раундов и фильтр «Популярность»
// в одиночной игре и в лобби.
import { element } from './helpers.js';

export function createRoundChoice({ options, isAvailable = () => true, onChange }) {
  return createChoice({ name: 'rounds', legend: 'Сколько раундов играем?', options, isAvailable, onChange });
}

// animeCount - сколько аниме в базе.
export function createTopChoice({ options, animeCount, onChange }) {
  const choice = createChoice({
    name: 'top',
    legend: 'Популярность аниме',
    options,
    text: (top) => topText(top, options, animeCount),
    onChange,
  });
  choice.node.classList.add('is-wide');
  return choice;
}

// «топ-150», а последний вариант - вся база: «все 1000».
export function topText(top, options, animeCount) {
  return top === options.at(-1) ? `все ${Math.min(top, animeCount)}` : `топ-${top}`;
}

function createChoice({ name, legend, options, isAvailable = () => true, text = String, onChange }) {
  const node = element('fieldset', 'round-choice');
  node.append(element('legend', '', legend));
  const radios = options.map((value) => {
    const label = element('label', 'round-option');
    const radio = element('input', '');
    radio.type = 'radio';
    radio.name = name;
    radio.value = value;
    radio.disabled = !isAvailable(value);
    radio.addEventListener('change', () => onChange(value));
    label.append(radio, element('span', '', text(value)));
    node.append(label);
    return radio;
  });
  return {
    node,
    select(value) {
      for (const radio of radios) radio.checked = Number(radio.value) === value;
    },
  };
}
