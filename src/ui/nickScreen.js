// Экран с полем ника: первый экран сайта, вход по ссылке и смена ника в лобби.
// onSubmit(ник) может вернуть Promise. Если он закончился ошибкой, её текст
// показывается под полем, и ник можно исправить.
import { cleanNick, nickProblem } from '../online/lobby.js';
import { element, smallButton } from './helpers.js';

export function showNickScreen(root, { title, hint, nick, buttonText, problem = '', onSubmit, extraButtons, createHeader }) {
  const form = element('form', 'panel');
  const label = element('label', 'nick-label', 'Ваш ник');
  const input = element('input', 'text-input');
  input.value = nick;
  input.autocomplete = 'off';
  input.spellcheck = false;
  label.append(input);
  const message = element('p', 'warning form-message', problem);
  message.setAttribute('role', 'alert');
  const button = element('button', 'main-button', buttonText);

  form.append(
    element('h1', '', title),
    element('p', 'muted', hint),
    label,
    message,
    button,
    ...extraButtons.map(({ text, onClick }) => smallButton(text, onClick)),
  );
  // Дополнительный блок над заголовком. Получает поле ника.
  if (createHeader) form.prepend(createHeader(input));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const cleaned = cleanNick(input.value);
    const nickError = nickProblem(cleaned);
    message.textContent = nickError ?? '';
    if (nickError) {
      input.focus();
      return;
    }
    button.disabled = true;
    button.textContent = 'Подождите…';
    try {
      await onSubmit(cleaned);
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
      button.textContent = buttonText;
      input.focus();
    }
  });

  root.replaceChildren(form);
  input.focus();
  input.select();
}
