// Что делать с кнопкой «ОТВЕТИТЬ» на сенсорном экране. Правила те же, что у Пробела.
import { canPress } from '../online/hostGame.js';

// isPaused - игра стоит. pressPending - нажатие уже отправлено по сети, ответа ещё нет.
// hidden: кнопку убрать (игрок сам отвечает, вместо неё поле ответа).
// enabled: можно нажать, иначе кнопка серая.
export function buzzState(game, playerId, { isPaused = false, pressPending = false } = {}) {
  const hidden = pressPending || (game.phase === 'round' && game.round.answeringId === playerId);
  return { hidden, enabled: !hidden && !isPaused && canPress(game, playerId) };
}
