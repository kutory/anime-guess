// Вход на главном экране: «Войти через Google» или статистика и «Выйти».
// loadAccount() - то, что возвращает openAccount. getNick() - ник из поля или null.
// onProfile(профиль) - вошедшего нужно показать под его ником.
import { element, formatScore, smallButton } from './helpers.js';

export function createAccountBox({ loadAccount, getNick, onProfile }) {
  const box = element('div', 'account-box');
  const info = element('p', 'muted');
  const message = element('p', 'warning');
  message.setAttribute('role', 'alert');
  box.hidden = true; // пока не ясно, работает ли вход, ничего не показываем

  let account;
  const signIn = smallButton('Войти через Google', async () => {
    message.textContent = '';
    const nick = getNick();
    if (!nick) {
      message.textContent = 'Сначала введите ник.';
      return;
    }
    signIn.disabled = true;
    try {
      // До открытия окна Google не должно быть ни одного await.
      showProfile(await account.signIn(nick));
    } catch (error) {
      message.textContent = error.message;
      show(null);
    }
    signIn.disabled = false;
  });
  const signOut = smallButton('Выйти', async () => {
    message.textContent = '';
    signOut.disabled = true;
    try {
      await account.signOut();
    } catch (error) {
      console.warn(error);
      message.textContent = 'Не получилось выйти. Попробуйте ещё раз.';
    }
    signOut.disabled = false;
    show(null);
  });

  // profile - null, если его не удалось прочитать или игрок не вошёл.
  function show(profile) {
    const isSignedIn = account.isSignedIn();
    signIn.hidden = isSignedIn;
    signOut.hidden = !isSignedIn;
    info.hidden = !isSignedIn;
    info.textContent = profile
      ? `Вы вошли через Google. Игр: ${profile.games}, побед: ${profile.wins}, очков: ${formatScore(profile.points)}.`
      : 'Вы вошли через Google.';
  }

  function showProfile(profile) {
    show(profile);
    if (profile) onProfile(profile);
  }

  box.append(info, signIn, signOut, message);

  async function start() {
    account = await loadAccount();
    show(null);
    box.hidden = false;
    if (!account.isSignedIn()) return;
    try {
      showProfile(await account.readProfile(getNick() ?? 'Игрок'));
    } catch (error) {
      message.textContent = error.message;
    }
  }
  // Нет настроек Firebase или связи: вход просто не показываем.
  start().catch((error) => console.warn(error.message));

  return box;
}
