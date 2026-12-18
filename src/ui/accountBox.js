// Верх главного экрана: кто вы («Гость» и «Войти» или ник и «Выйти») и статистика.
// loadAccount() - то, что возвращает openAccount. getNick() - ник из поля или сохранённый,
// null - если годного нет. onProfile(профиль) - вошедшего нужно показать под его ником.
import { element, formatScore, smallButton } from './helpers.js';

export function createAccountBox({ loadAccount, getNick, defaultNick, onProfile }) {
  const box = element('div', 'account-box');
  const bar = element('div', 'account-bar');
  const who = element('span', 'account-name', 'Гость');
  const stats = element('p', 'muted');
  const message = element('p', 'warning');
  message.setAttribute('role', 'alert');

  let account;
  const signIn = smallButton('Войти', async () => {
    message.textContent = '';
    signIn.disabled = true;
    try {
      // До открытия окна Google не должно быть ни одного await.
      showProfile(await account.signIn(getNick() ?? defaultNick));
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

  const showName = () => {
    who.textContent = account?.isSignedIn() ? (getNick() ?? defaultNick) : 'Гость';
  };

  // profile - null, если его не удалось прочитать или игрок не вошёл.
  function show(profile) {
    const isSignedIn = Boolean(account?.isSignedIn());
    // Пока вход не загрузился, кнопок нет: нажимать их ещё не на что.
    signIn.hidden = !account || isSignedIn;
    signOut.hidden = !isSignedIn;
    stats.hidden = !(isSignedIn && profile);
    if (profile) stats.textContent = `Игр: ${profile.games}, побед: ${profile.wins}, очков: ${formatScore(profile.points)}.`;
    showName();
  }

  function showProfile(profile) {
    if (profile) onProfile(profile);
    show(profile);
  }

  bar.append(who, signIn, signOut);
  box.append(bar, stats, message);
  show(null);

  async function start() {
    account = await loadAccount();
    show(null);
    if (!account.isSignedIn()) return;
    try {
      showProfile(await account.readProfile(getNick() ?? defaultNick));
    } catch (error) {
      message.textContent = error.message;
    }
  }
  // Нет настроек Firebase или связи: остаётся «Гость» без кнопки входа.
  start().catch((error) => console.warn(error.message));

  return { node: box, showName };
}
