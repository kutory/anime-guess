// Какие аниме уже выпадали в этом браузере, чтобы новые игры их не повторяли.
// Список идёт от давних к недавним.
const KEY = 'guess-anime:played';
const LIMIT = 300; // около 15 игр по 20 раундов

export function loadPlayed(storage) {
  try {
    const ids = JSON.parse((storage ?? localStorage).getItem(KEY) ?? '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return []; // память браузера недоступна или испорчена: играем без неё
  }
}

export function rememberPlayed(id, storage) {
  try {
    const ids = [...loadPlayed(storage).filter((other) => other !== id), id].slice(-LIMIT);
    (storage ?? localStorage).setItem(KEY, JSON.stringify(ids));
  } catch {
    // память браузера недоступна: просто не запоминаем
  }
}

// Сначала те, что не выпадали (в прежнем порядке), потом сыгранные: самые давние раньше.
export function freshFirst(ids, played) {
  const place = new Map(played.map((id, index) => [id, index]));
  return [...ids].sort((a, b) => (place.get(a) ?? -1) - (place.get(b) ?? -1));
}
