// Поле ответа со списком подсказок под ним.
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
  node.append(input, list, empty);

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
    },
  };
}
