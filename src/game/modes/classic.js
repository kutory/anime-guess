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
  roundOptions: [10, 20, 30],
  defaultRounds: 20,
  // Сложность: из скольких самых популярных аниме брать раунды, годы она не
  // ограничивает. У «Своей» хост сам выбирает популярность и годы фильтрами.
  difficulties: [
    { id: 'easy', name: 'Лёгкая', top: 100 },
    { id: 'medium', name: 'Средняя', top: 200 },
    { id: 'hard', name: 'Сложная', top: 500 },
    { id: 'expert', name: 'Эксперт', top: 1000 },
    { id: 'custom', name: 'Своя' },
  ],
  defaultDifficulty: 'medium',
  // Фильтры «Популярность» и «Годы».
  topOptions: [150, 300, 500, 1000],
  yearOptions: [2010, 2005, 2000, 0],
  defaultTop: 150, // с чего начинают фильтры у «Своей»
  defaultYearFrom: 0,
  revealMs: 5_000, // показ ответа после раунда
  scoreboardMs: 5_000, // таблица очков перед финалом
  // Финал при ничьей: сначала быстрые (только первая карточка), потом один решающий,
  // как обычный раунд.
  final: { quickCount: 3, quickCardMs: 25_000 },
  // AFK: после скольких пропусков подряд предупредить и после скольких убрать.
  afk: { warnAt: 3, removeAt: 5 },
  afkPoints: -1, // за каждый пропуск после предупреждения
  // Обрывы связи в игре по сети.
  awayRemoveMs: 120_000, // сколько ждём отключившегося игрока
};
