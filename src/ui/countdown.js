// Что написать на отсчёте перед первым раундом. Цифры 3, 2, 1 идут по секунде каждая,
// потом «Старт!» на последние полсекунды (всего COUNTDOWN_MS из game.js).

const GO_MS = 500; // сколько показывается «Старт!»

// remainingMs - сколько осталось до начала первого раунда.
export function countdownText(remainingMs) {
  if (remainingMs <= GO_MS) return 'Старт!';
  return String(Math.ceil((remainingMs - GO_MS) / 1000));
}
