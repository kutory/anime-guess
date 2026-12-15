// Ряд кнопок, где выбрана одна: число раундов, сложность и фильтры.
import { element } from './helpers.js';

export function createRoundChoice({ options, onChange }) {
  return createChoice({ name: 'rounds', legend: 'Сколько раундов играем?', options, onChange });
}

// options - числа или строки, text - как подписать кнопку.
export function createChoice({ name, legend, options, text = String, onChange }) {
  const node = element('fieldset', 'round-choice');
  node.append(element('legend', '', legend));
  const radios = options.map((value) => {
    const label = element('label', 'round-option');
    const radio = element('input', '');
    radio.type = 'radio';
    radio.name = name;
    radio.value = value;
    radio.addEventListener('change', () => onChange(value));
    label.append(radio, element('span', '', text(value)));
    node.append(label);
    return radio;
  });
  return {
    node,
    select(value) {
      for (const radio of radios) radio.checked = radio.value === String(value);
    },
  };
}
