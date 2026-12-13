// Числа обычного режима. У нового режима будет свой такой файл.
export const classicRules = {
  // Карточки в порядке открытия. id совпадают с уровнями в anime.json.
  cards: [
    { id: 'hard', points: 4 },
    { id: 'medium', points: 3 },
    { id: 'easy', points: 2 },
    { id: 'superEasy', points: 1 },
  ],
  cardMs: 15_000,
  answerMs: 10_000,
  wrongPoints: -1,
  roundOptions: [5, 10, 15],
  defaultRounds: 10,
  revealMs: 5_000, // показ ответа после раунда
  scoreboardMs: 5_000, // таблица очков после ответа
};
