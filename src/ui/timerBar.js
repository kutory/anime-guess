// Полоска таймера. Рисунок полоски не сжимается: она обрезается справа налево,
// и видна только оставшаяся часть времени.

// Значение clip-path для полоски: что осталось от времени (msLeft) из полного (totalMs).
// Полное время - вся полоска, ноль - пусто.
export function timerClipPath(msLeft, totalMs) {
  const share = Math.min(1, Math.max(0, msLeft / totalMs));
  const hiddenPercent = ((1 - share) * 100).toFixed(2);
  return `inset(0 ${hiddenPercent}% 0 0)`;
}
