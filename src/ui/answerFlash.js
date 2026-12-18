// Подсветка ответа: кто ответил недавно и сколько получил или потерял.
// Нужна и плашке над карточками, и строке в панели очков.

// Сколько миллисекунд держится зелёная или красная подсветка.
export const FLASH_MS = 2_000;

// Кто ответил в этом раунде меньше FLASH_MS назад, от свежего к старому.
// points - сколько очков получил (+N) или потерял (-1) за этот ответ.
export function recentAnswers(round, now) {
  return Object.entries(round.answeredAt)
    .filter(([, at]) => now >= at && now - at < FLASH_MS)
    .map(([id, at]) => ({ id, points: round.scores[id], at }))
    .sort((a, b) => b.at - a.at);
}
