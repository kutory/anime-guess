import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseNextImage, emptyDecisions, isAnimeRemoved, keepRemoved, mergeBase, pickPool, removeCharacter, resolveCards,
  resolveImages, toGameEntry, toggleAnime,
} from '../scripts/decisions.js';

// Номер персонажа - его место по популярности.
const character = (id, fans, role = 'SUPPORTING') => ({
  id, fans, role, name: { ru: null, en: `P${id}` }, images: [`${id}-a`, `${id}-b`],
});
const entry = {
  id: 7,
  titles: { ru: 'Тест', en: null, romaji: 'Test' },
  aliases: [],
  picked: { hard: 8, medium: 5, easy: 2, superEasy: 1 },
  characters: [
    character(1, 1000, 'MAIN'), character(2, 800), character(3, 700), character(4, 600, 'MAIN'),
    character(5, 100), character(6, 90), character(7, 50), character(8, 20), character(9, 10),
  ],
};
const start = emptyDecisions();

test('без решений остаётся выбор скрипта', () => {
  assert.deepEqual(resolveCards(entry, start), entry.picked);
  assert.equal(toGameEntry(entry, start).characters.hard.image, '8-a');
});

test('«Другая картинка» перебирает все по кругу и запоминается', () => {
  const second = chooseNextImage(entry, 'hard', start);
  assert.equal(toGameEntry(entry, second).characters.hard.image, '8-b');
  assert.equal(toGameEntry(entry, chooseNextImage(entry, 'hard', second)).characters.hard.image, '8-a');
  assert.deepEqual(start, emptyDecisions()); // прежние решения не испорчены, их можно вернуть
});

test('кадр, добавленный вручную, идёт первым и не теряется при переборе', () => {
  const decisions = { removedAnime: [], anime: { 7: { extra: { 8: ['frame'] } } } };
  assert.deepEqual(resolveImages(entry, 8, decisions), { all: ['frame', '8-a', '8-b'], current: 'frame' });
  assert.equal(resolveImages(entry, 8, chooseNextImage(entry, 'hard', decisions)).current, '8-a');
});

test('если выбранная картинка исчезла, берётся первая', () => {
  const decisions = { removedAnime: [], anime: { 7: { images: { 8: 'gone' } } } };
  assert.equal(resolveImages(entry, 8, decisions).current, '8-a');
});

test('«Убрать персонажа» меняет только свою карточку на следующего по популярности', () => {
  const once = removeCharacter(entry, 'easy', start);
  assert.deepEqual(resolveCards(entry, once), { ...entry.picked, easy: 3 });
  const twice = removeCharacter(entry, 'easy', once);
  assert.deepEqual(resolveCards(entry, twice), { ...entry.picked, easy: 4 });
  assert.deepEqual(resolveCards(entry, removeCharacter(entry, 'superEasy', start)), { ...entry.picked, superEasy: 4 });
});

test('порядок сложности сохраняется, пока есть из кого выбрать', () => {
  const few = { ...entry, characters: entry.characters.filter(({ id }) => ![3, 4, 9].includes(id)) };
  assert.equal(resolveCards(few, removeCharacter(few, 'hard', start)).hard, 7); // ниже никого, берём чуть известнее
  assert.equal(resolveCards(few, removeCharacter(few, 'easy', start)).easy, 6);
});

test('когда запасные кончились, убрать нельзя', () => {
  const four = { ...entry, characters: entry.characters.filter(({ id }) => [1, 2, 5, 8].includes(id)) };
  assert.equal(removeCharacter(four, 'hard', start), null);
});

test('решения переживают пересборку, даже если популярность изменилась', () => {
  const decisions = removeCharacter(entry, 'easy', start); // 2 -> 3
  const rebuilt = { ...entry, picked: { hard: 8, medium: 5, easy: 3, superEasy: 1 } };
  assert.equal(resolveCards(rebuilt, decisions).easy, 3);
  const moved = { ...entry, picked: { hard: 8, medium: 3, easy: 2, superEasy: 1 } };
  const cards = resolveCards(moved, decisions);
  assert.equal(cards.easy, 3);
  assert.equal(new Set(Object.values(cards)).size, 4);
  assert.ok(!Object.values(cards).includes(2));
});

test('в запас попадают все, кого могут показать кнопки', () => {
  const pool = { ...entry, characters: pickPool(entry, start) };
  for (const level of ['hard', 'medium', 'easy', 'superEasy']) {
    let decisions = start;
    let fromPool = start;
    for (let i = 0; i < 3; i += 1) {
      decisions = removeCharacter(entry, level, decisions) ?? decisions;
      fromPool = removeCharacter(pool, level, fromPool) ?? fromPool;
      assert.deepEqual(resolveCards(pool, fromPool), resolveCards(entry, decisions));
    }
  }
});

test('аниме можно убрать и вернуть', () => {
  const removed = toggleAnime(entry, start);
  assert.equal(isAnimeRemoved(removed, 7), true);
  assert.equal(isAnimeRemoved(toggleAnime(entry, removed), 7), false);
});

test('сборка нескольких аниме не укорачивает базу', () => {
  const old = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const rebuilt = [{ id: 1, isNew: true }, { id: 3, isNew: true }];
  assert.deepEqual(mergeBase(old, rebuilt, [2], 4), [...rebuilt, { id: 4 }]);
  assert.equal(mergeBase(old, [{ id: 8 }, { id: 9 }], [], 4).length, 4);
});

test('убранное аниме после пересборки можно вернуть, и база не теряет другие', () => {
  const removed = toggleAnime(entry, start);
  assert.deepEqual(keepRemoved([entry, { id: 1 }], [{ id: 2 }], removed), [{ id: 2 }, entry]);
  assert.deepEqual(keepRemoved([entry], [entry], removed), [entry]);
  const without = mergeBase([{ id: 7 }, { id: 8 }, { id: 9 }], [], [7], 3);
  assert.deepEqual(mergeBase(without, [{ id: 7 }], [], 3), [{ id: 7 }, { id: 8 }, { id: 9 }]);
});
