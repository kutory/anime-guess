// Профиль игрока, вошедшего через Google: что в нём лежит и когда считать игру.
// Здесь нет ни экрана, ни Firebase, поэтому всё проверяется тестами.
//
// В базе: users/{id входа} = { nick, registeredAt, games, wins, points }.
// Почта, имя и фото из Google в базу не попадают.

const COUNTED_KEY = 'guess-anime.countedGames';
const MAX_COUNTED = 100;

export function newProfile(nick, registeredAt) {
  return { nick, registeredAt, games: 0, wins: 0, points: 0 };
}

// Итог законченной игры для одного игрока. null - игра не закончена или он только смотрел.
export function gameResult(game, playerId) {
  if (game.phase !== 'finished' || !(playerId in game.scores)) return null;
  return { isWin: game.winnerId === playerId, points: game.scores[playerId] };
}

export function addResult(profile, { nick, isWin, points }) {
  return {
    ...profile,
    nick,
    games: profile.games + 1,
    wins: profile.wins + (isWin ? 1 : 0),
    points: profile.points + points,
  };
}

// Считает каждую законченную игру один раз, даже если её экран открыли снова.
// storage - память браузера. getUserId() - номер вошедшего через Google или null.
// save(userId, result) - записать в базу.
export function createStatsRecorder({ storage, getUserId, save }) {
  return async function record({ gameId, game, playerId, nick }) {
    const result = gameResult(game, playerId);
    if (!result) return;
    const userId = await getUserId();
    // Проверка и отметка идут подряд, без await: два вызова не посчитают игру дважды.
    // Игру отмечаем и без входа: если войти позже, она не засчитается.
    const counted = load(storage);
    if (counted.includes(gameId)) return;
    store(storage, [gameId, ...counted].slice(0, MAX_COUNTED));
    if (!userId) return;
    try {
      await save(userId, { nick, ...result });
    } catch (error) {
      store(storage, load(storage).filter((id) => id !== gameId)); // попробуем в следующий раз
      throw error;
    }
  };
}

// Открывает окно Google. Анонимный профиль привязывается к Google. Если у этого Google
// уже есть свой, открывается он. api - функции Firebase Auth.
// Окно открывается сразу, без await перед этим, иначе браузер его заблокирует.
export async function signInGoogle(api, auth) {
  const provider = new api.GoogleAuthProvider();
  if (!auth.currentUser) return (await api.signInWithPopup(auth, provider)).user;
  try {
    return (await api.linkWithPopup(auth.currentUser, provider)).user;
  } catch (error) {
    if (error.code !== 'auth/credential-already-in-use') throw error;
    const credential = api.GoogleAuthProvider.credentialFromError(error);
    return (await api.signInWithCredential(auth, credential)).user;
  }
}

export function isGoogleUser(user) {
  return Boolean(user?.providerData.some(({ providerId }) => providerId === 'google.com'));
}

// Что сказать игроку, если войти не получилось. Пустая строка - он сам закрыл окно.
export function signInProblem(error) {
  switch (error.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return '';
    case 'auth/popup-blocked':
      return 'Браузер не дал открыть окно входа. Разрешите всплывающие окна и нажмите ещё раз.';
    case 'auth/unauthorized-domain':
      return 'Этот адрес сайта не разрешён в Firebase (Authorized domains).';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Вход через Google ещё не включён в консоли Firebase.';
    case 'auth/network-request-failed':
      return 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
    default:
      return 'Не получилось войти. Попробуйте ещё раз.';
  }
}

function load(storage) {
  try {
    const ids = JSON.parse(storage.getItem(COUNTED_KEY));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function store(storage, ids) {
  try {
    storage.setItem(COUNTED_KEY, JSON.stringify(ids));
  } catch {
    // Браузер запретил хранилище: игра может посчитаться повторно после обновления страницы.
  }
}
