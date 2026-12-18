// Мелочи, общие для всех экранов.

export function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// Главное название аниме и второе, если оно отличается (иначе null).
export function animeTitles({ titles: { ru, en, romaji } }) {
  const main = ru ?? en ?? romaji;
  const second = en ?? romaji;
  return { main, second: second === main ? null : second };
}

export function characterName({ name }) {
  return name.ru ?? name.en;
}

// Сенсорный экран (телефон, планшет): управление пальцем, а не мышкой. Узкое окно
// на компьютере телефоном не считается.
export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)';

export function isTouchScreen() {
  return Boolean(window.matchMedia?.(TOUCH_QUERY).matches);
}

// Число очков с настоящим минусом: −1
export function formatScore(score) {
  return String(score).replace('-', '−');
}

export function smallButton(text, onClick) {
  const button = element('button', 'small-button', text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}
