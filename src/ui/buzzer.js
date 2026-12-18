// Esc - пауза. Возвращает функцию, которая выключает слежение.
export function listenToPauseKey(onPause) {
  function onKeyDown(event) {
    if (event.key !== 'Escape' || event.repeat) return;
    event.preventDefault();
    onPause();
  }
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}

// Следит за клавишами игроков. onPress(id игрока) вызывается при нажатии.
// players: [{ id, key }]. Возвращает функцию, которая выключает слежение.
export function listenToBuzzer(players, onPress) {
  function onKeyDown(event) {
    const player = players.find(({ key }) => key === event.code);
    if (!player) return;
    // В поле ответа это обычная клавиша. Но если его зажали ещё до появления
    // поля, повторы (repeat) печатать не нужно.
    if (event.target instanceof HTMLInputElement && !event.repeat) return;
    event.preventDefault(); // чтобы страница не прокручивалась
    if (!event.repeat) onPress(player.id);
  }
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
