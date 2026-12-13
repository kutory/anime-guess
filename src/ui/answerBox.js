import { createVoice } from './voice.js';

// Подпись под полем для каждого состояния микрофона.
const VOICE_NOTES = {
  unsupported: 'Голосовой ввод в этом браузере не работает',
  off: 'Микрофон выключен',
  on: 'Микрофон включён, говорите название',
  denied: 'Нет доступа к микрофону. Разрешите его в настройках браузера',
  noMic: 'Микрофон не найден',
  failed: 'Распознать речь не получилось. Введите название вручную',
};

const MICROPHONE_ICON = `
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
       stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>`;

// Поле ответа с кнопкой микрофона и списком подсказок под ним.
// search(текст) возвращает список аниме, onAnswer(id) вызывается при выборе варианта.
export function createAnswerBox({ search, onAnswer }) {
  const node = document.createElement('div');
  node.className = 'answer';
  node.hidden = true;

  const input = document.createElement('input');
  input.className = 'answer-input';
  input.type = 'text';
  input.placeholder = 'Название аниме';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', 'Название аниме');
  input.setAttribute('aria-controls', 'answer-list');
  input.setAttribute('aria-autocomplete', 'list');

  const list = document.createElement('ul');
  list.className = 'answer-list';
  list.id = 'answer-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Подсказки');
  const empty = document.createElement('p');
  empty.className = 'answer-empty';
  empty.textContent = 'Ничего не найдено';

  const microphone = document.createElement('button');
  microphone.className = 'answer-microphone';
  microphone.type = 'button';
  microphone.tabIndex = -1; // с клавиатуры не выбирается: только мышка
  microphone.innerHTML = MICROPHONE_ICON;
  const note = document.createElement('p');
  note.className = 'answer-note';

  const row = document.createElement('div');
  row.className = 'answer-row';
  row.append(input, microphone);
  node.append(row, note, list, empty);

  const voice = createVoice({
    Recognition: window.SpeechRecognition ?? window.webkitSpeechRecognition,
    onText(text) {
      input.value = text;
      update();
    },
    onChange(state) {
      microphone.disabled = state === 'unsupported';
      microphone.classList.toggle('is-on', state === 'on');
      microphone.setAttribute('aria-pressed', String(state === 'on'));
      microphone.setAttribute('aria-label', state === 'on' ? 'Выключить микрофон' : 'Включить микрофон');
      note.textContent = VOICE_NOTES[state];
    },
  });
  // Щелчок по кнопке не должен забирать курсор из поля.
  microphone.addEventListener('mousedown', (event) => event.preventDefault());
  microphone.addEventListener('click', (event) => {
    // detail = 0 значит, что «щелчок» пришёл с клавиатуры, а не от мышки.
    if (event.detail > 0) voice.toggle();
  });

  let found = [];
  let selected = 0;

  function update() {
    found = search(input.value);
    selected = 0;
    list.replaceChildren(...found.map(createOption));
    empty.hidden = found.length > 0 || input.value.trim() === '';
    input.setAttribute('aria-expanded', String(found.length > 0));
    markSelected();
  }

  function createOption(anime, index) {
    const { ru, en, romaji } = anime.titles;
    const title = ru ?? en ?? romaji;
    const second = en ?? romaji;
    const option = document.createElement('li');
    option.className = 'answer-option';
    option.id = `answer-option-${index}`;
    option.setAttribute('role', 'option');
    option.append(title);
    if (second !== title) {
      const hint = document.createElement('span');
      hint.className = 'answer-option-second';
      hint.textContent = second;
      option.append(' ', hint);
    }
    option.addEventListener('mousemove', () => select(index));
    option.addEventListener('click', () => onAnswer(anime.id));
    return option;
  }

  function select(index) {
    if (index === selected) return;
    selected = index;
    markSelected();
  }

  function markSelected() {
    [...list.children].forEach((option, index) => {
      option.setAttribute('aria-selected', String(index === selected));
    });
    if (found.length > 0) input.setAttribute('aria-activedescendant', `answer-option-${selected}`);
    else input.removeAttribute('aria-activedescendant');
  }

  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    if (found.length === 0) return;
    if (event.key === 'ArrowDown') select((selected + 1) % found.length);
    else if (event.key === 'ArrowUp') select((selected - 1 + found.length) % found.length);
    else if (event.key === 'Enter') onAnswer(found[selected].id);
    else return;
    event.preventDefault();
  });
  // Щелчок по списку не должен забирать курсор из поля.
  list.addEventListener('mousedown', (event) => event.preventDefault());

  return {
    node,
    setOpen(open) {
      if (open === !node.hidden) return;
      node.hidden = !open;
      input.value = '';
      update();
      if (open) input.focus();
      else input.blur();
      voice.setActive(open);
    },
  };
}
