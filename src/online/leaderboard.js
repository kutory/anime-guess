// Таблица рекордов: что в ней лежит и в каком порядке игроки. Здесь нет ни экрана,
// ни Firebase, поэтому всё проверяется тестами.
//
// В базе: leaderboard/{id входа} = { nick, wins, games, points }. Этот список читают все,
// поэтому ничего другого о игроке в нём нет.

export const TOP_SIZE = 20;

// Строка игрока из его профиля. null - ни одной игры, в таблицу рано.
export function leaderboardRow(profile) {
  if (!profile || profile.games < 1) return null;
  const { nick, wins, games, points } = profile;
  return { nick, wins, games, points };
}

// Больше побед - выше, при равенстве - у кого больше очков.
// Возвращает { top, me }. me - строка игрока myId, если он не попал в top, иначе null.
export function rankLeaderboard(rows, myId, size = TOP_SIZE) {
  const ranked = Object.entries(rows ?? {})
    .sort(([idA, a], [idB, b]) => b.wins - a.wins || b.points - a.points || idA.localeCompare(idB))
    .map(([id, row], index) => ({ ...row, place: index + 1, isMe: id === myId }));
  return { top: ranked.slice(0, size), me: ranked.slice(size).find(({ isMe }) => isMe) ?? null };
}
