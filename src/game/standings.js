// Места игроков для боковой панели очков. Только для показа: сами очки считает game.js.

// Лидер сверху, выбывшие внизу. Пока идёт обычный раунд, штраф за ошибку виден сразу,
// не дожидаясь конца раунда. В финале очки не меняются.
export function standings({ phase, final, round, scores, removedIds, leftIds }) {
  const isLive = phase === 'round' && !final;
  return Object.keys(scores)
    .map((id) => ({
      id,
      score: scores[id] + (isLive ? round.scores[id] ?? 0 : 0),
      isOut: removedIds.includes(id) || leftIds.includes(id),
    }))
    .sort((a, b) => a.isOut - b.isOut || b.score - a.score);
}
