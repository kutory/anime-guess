// Числа обычного режима. У нового режима будет свой такой файл.
export const classicRules = {
  // Карточки в порядке открытия. id совпадают с уровнями в anime.json.
  cards: [
    { id: 'hard', points: 4 },
    { id: 'medium', points: 3 },
    { id: 'easy', points: 2 },
    { id: 'superEasy', points: 1 },
  ],
  cardMs: 10_000,
  answerMs: 15_000,
  wrongPoints: -1,
  roundOptions: [5, 10, 15],
  defaultRounds: 10,
  revealMs: 5_000, // показ ответа после раунда
  scoreboardMs: 5_000, // таблица очков после ответа
  // Финал при ничьей: сначала быстрые (только первая карточка), потом один решающий,
  // как обычный раунд.
  final: { quickCount: 3, quickCardMs: 25_000 },
  // AFK: после скольких пропусков подряд предупредить и после скольких убрать.
  // Зависит от числа раундов в игре.
  afkByRounds: {
    5: { warnAt: 2, removeAt: 3 },
    10: { warnAt: 3, removeAt: 5 },
    15: { warnAt: 3, removeAt: 5 },
  },
  afkPoints: -1, // за каждый пропуск после предупреждения
  // Обрывы связи в игре по сети.
  awayRemoveMs: 120_000, // сколько ждём отключившегося игрока
  aloneMs: 5_000, // сколько ждём, если на связи остался только один
};
