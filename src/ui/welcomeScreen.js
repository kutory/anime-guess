// Приветственный экран перед главным: войти через Google или играть гостем.
// loadAccount() - то, что возвращает openAccount. getNick() - ник для нового профиля.
// onSignedIn(профиль или null) и onGuest() - игрок сделал выбор. onLeaderboard() - таблица.
import { element, smallButton } from './helpers.js';

export function showWelcomeScreen(root, { loadAccount, getNick, onSignedIn, onGuest, onLeaderboard }) {
  const screen = element('div', 'panel welcome');
  const google = element('button', 'main-button google-button', 'Войти через Google');
  google.type = 'button';
  const message = element('p', 'warning form-message');
  message.setAttribute('role', 'alert');
  const guest = element('button', 'small-button', 'Играть как гость');
  guest.type = 'button';

  let account = null;
  let loadProblem = '';
  let isDone = false;
  const finish = (next, value) => {
    if (isDone) return;
    isDone = true;
    next(value);
  };

  // Окно Google открывается только прямо из нажатия, поэтому вход загружаем заранее.
  google.disabled = true;
  loadAccount().then(
    (loaded) => {
      account = loaded;
      google.disabled = false;
      // Вход мог вспомниться уже после того, как экран показали.
      if (screen.isConnected && account.isSignedIn()) finish(onSignedIn, null);
    },
    (error) => {
      loadProblem = error.message;
      google.disabled = false;
    },
  );

  google.addEventListener('click', async () => {
    message.textContent = loadProblem;
    if (!account) return;
    google.disabled = true;
    try {
      // До открытия окна Google не должно быть ни одного await.
      const profile = await account.signIn(getNick());
      if (account.isSignedIn()) return finish(onSignedIn, profile);
    } catch (error) {
      // Вошли, но профиль не прочитался: дальше всё равно пускаем.
      if (account.isSignedIn()) return finish(onSignedIn, null);
      message.textContent = error.message;
    }
    google.disabled = false;
  });
  guest.addEventListener('click', () => finish(onGuest));

  screen.append(
    element('h1', 'welcome-title', 'Угадай аниме по персонажам'),
    google,
    element('p', 'muted', 'Сохраним ваши игры, победы и очки'),
    message,
    guest,
    smallButton('Таблица рекордов', () => finish(onLeaderboard)),
  );
  root.replaceChildren(screen);
}
