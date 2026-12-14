// Выбор числа раундов: кнопки 5, 10, 15. Общий для одиночной игры и лобби.
import { element } from './helpers.js';

export function createRoundChoice({ options, isAvailable = () => true, onChange }) {
  const node = element('fieldset', 'round-choice');
  node.append(element('legend', '', 'Сколько раундов играем?'));
  const radios = options.map((count) => {
    const label = element('label', 'round-option');
    const radio = element('input', '');
    radio.type = 'radio';
    radio.name = 'rounds';
    radio.value = count;
    radio.disabled = !isAvailable(count);
    radio.addEventListener('change', () => onChange(count));
    label.append(radio, element('span', '', count));
    node.append(label);
    return radio;
  });
  return {
    node,
    select(count) {
      for (const radio of radios) radio.checked = Number(radio.value) === count;
    },
  };
}
