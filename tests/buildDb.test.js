import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cleanTitle, collectAliases, continuesTitle, findConnected, findRussianName,
  findSimilarRussianName, isGuest, isUsable, pickCharacters,
} from '../scripts/rules.js';
import { createSearch } from '../src/game/search.js';

const IMAGE = 'https://example.test/b1.png';
const person = (name, fans, role = 'SUPPORTING', image = IMAGE) => ({ name, fans, role, image });

test('не берём заглушки, рассказчика, массовку и совсем неизвестных', () => {
  assert.equal(isUsable(person('Rock Lee', 500)), true);
  assert.equal(isUsable(person('Naruto Uzumaki', 500, 'MAIN')), true); // имя из названия не мешает
  assert.equal(isUsable(person('Rock Lee', 500, 'SUPPORTING', 'https://example.test/default.jpg')), false);
  assert.equal(isUsable(person('Narrator', 500)), false);
  assert.equal(isUsable(person('Rock Lee', 500, 'BACKGROUND')), false);
  assert.equal(isUsable(person('Rock Lee', 3)), false);
});

test('гости из других аниме не подходят, свои персонажи подходят', () => {
  const own = new Set([1, 2]);
  const guest = person('Yukari Yukino', 400);
  const at = (malId, role, date) => ({ malId, role, date });
  // Раньше была главной в другом аниме.
  assert.equal(isGuest(guest, [at(1, 'SUPPORTING', 201608), at(9, 'MAIN', 201305)], own), true);
  // Другое аниме известнее.
  assert.equal(isGuest(guest, [at(9, 'SUPPORTING', 201305), at(1, 'SUPPORTING', 201608)], own), true);
  // Кроссовер вышел позже.
  assert.equal(isGuest(guest, [at(1, 'SUPPORTING', 201701), at(9, 'MAIN', 201904)], own), false);
  assert.equal(isGuest(guest, [at(1, 'SUPPORTING', 201608), at(2, 'MAIN', 201305)], own), false);
  assert.equal(isGuest(person('Hero', 400, 'MAIN'), [at(9, 'MAIN', 201305)], own), false);
});

test('персонажи раскладываются от редкого к самому известному', () => {
  const cast = [
    person('Friend', 900), person('Hero', 1000, 'MAIN'), person('Second Hero', 400, 'MAIN'),
    person('Teacher', 110), person('Neighbour', 21), person('Rival', 60),
  ];
  const picked = pickCharacters(cast);
  assert.equal(picked.superEasy.name, 'Hero');
  assert.equal(picked.easy.name, 'Second Hero');
  assert.equal(picked.medium.name, 'Teacher');
  assert.equal(picked.hard.name, 'Neighbour');
});

test('super easy - главный герой, даже если есть персонаж известнее, hard - второго плана, если такой есть', () => {
  const cast = [person('Star', 5000), person('Hero', 1000, 'MAIN'), person('Old', 200), person('Twin', 100, 'MAIN')];
  const picked = pickCharacters([...cast, person('Cook', 90)]);
  assert.equal(picked.superEasy.name, 'Hero');
  assert.equal(picked.hard.role, 'SUPPORTING');
  const onlyMain = ['A', 'B', 'C', 'D'].map((name, i) => person(name, 1000 - i * 100, 'MAIN'));
  assert.equal(pickCharacters(onlyMain).hard.name, 'D');
});

test('если персонажей не хватает, аниме не подходит', () => {
  assert.equal(pickCharacters([person('A', 100, 'MAIN'), person('B', 50), person('C', 30)]), null);
  assert.equal(pickCharacters([person('A', 100), person('B', 50), person('C', 30), person('D', 25)]), null);
});

test('русское имя находится при другом порядке слов и написании', () => {
  const list = [
    { name: 'Satoru Gojo', russian: 'Сатору Годзё' },
    { name: 'Suguru Geto', russian: 'Сугуру Гэто' },
    { name: 'All Might', russian: 'Всемогущий', synonyms: ['Toshinori Yagi, Number One'] },
  ];
  assert.equal(findRussianName('Gojou Satoru', [], list), 'Сатору Годзё');
  assert.equal(findRussianName('Toshinori Yagi', [], list), 'Всемогущий');
  assert.equal(findRussianName('Yagi', ['All Might'], list), 'Всемогущий');
  assert.equal(findRussianName('Satoru Fujinuma', [], list), null); // совпало только имя
});

test('берётся самое полное совпадение', () => {
  const list = [{ name: 'Cheol-Jin Lee', russian: 'Чхольджин Ли' }, { name: 'Jin-Cheol Woo', russian: 'Джинчхоль У' }];
  assert.equal(findRussianName('Jin-Cheol U', ['Woo Jin-Cheol'], list), 'Джинчхоль У');
  assert.equal(findRussianName('C.C.', [], [{ name: 'C.C.', russian: 'С.С.' }]), 'С.С.');
});

test('прозвища не путают разных персонажей', () => {
  const list = [
    { name: 'Vampire of the Blue Moon', russian: 'Вампир Голубой Луны', synonyms: ['Vanitas, Luna'] },
    { name: 'Vanitas', russian: 'Ванитас', synonyms: ['Quack'] },
    { name: 'Takt Asahina', russian: 'Такт Асахина', synonyms: ['Maestro'] },
  ];
  assert.equal(findRussianName('Vanitas', ['The Vampire of the Blue Moon'], list), 'Ванитас');
  assert.equal(findRussianName('Lenny', ['Maestro'], list), null);
  assert.equal(findRussianName('Hanako', ['Number 7'], [{ name: 'Number 3', russian: 'Третий' }]), null);
  assert.equal(findRussianName('Artoria Pendragon', ['Saber (セイバー)'], [{ name: 'Saber', russian: 'Сэйбер' }]), 'Сэйбер');
});

test('похожее русское имя: без фамилии или с разницей в одну букву', () => {
  const list = [
    { name: 'Thorfinn', russian: 'Торфинн' },
    { name: 'Ebisu', russian: 'Эбису' },
    { name: 'Catarina Claes', russian: 'Катарина Клаес' },
    { name: 'Keith Claes', russian: 'Кит Клаес' },
  ];
  assert.equal(findSimilarRussianName('Thorfinn Karlsefni', list), 'Торфинн');
  assert.equal(findSimilarRussianName('Katarina Claes', list), 'Катарина Клаес');
  assert.equal(findSimilarRussianName('Keith', list), 'Кит Клаес');
  assert.equal(findSimilarRussianName('Claes', list), null); // таких двое
  assert.equal(findSimilarRussianName('Kofuku Ebisu', list), null); // совпала фамилия, человек другой
});

test('части франшизы: сюжетные связи считаются, общие гости нет', () => {
  const media = [
    { idMal: 1, relations: [{ type: 'SEQUEL', malId: 2 }, { type: 'OTHER', malId: 4 }] },
    { idMal: 2, relations: [] },
    { idMal: 3, relations: [{ type: 'PREQUEL', malId: 2 }] },
    { idMal: 4, relations: [{ type: 'CHARACTER', malId: 1 }] },
  ];
  assert.deepEqual([...findConnected(1, media)].sort(), [1, 2, 3]);
  assert.equal(continuesTitle({ name: 'One Piece: Recap' }, { name: 'One Piece' }), true);
  assert.equal(continuesTitle({ name: 'Tenki no Ko' }, { name: 'Kimi no Na wa.' }), false);
});

test('названия: без года, повторов и чужих алфавитов', () => {
  assert.equal(cleanTitle('Hunter x Hunter (2011)'), 'Hunter x Hunter');
  assert.equal(cleanTitle('Little Witch Academia (TV)'), 'Little Witch Academia');
  assert.equal(cleanTitle(null), null);
  const titles = { ru: 'Наруто', en: 'Naruto', romaji: 'NARUTO' };
  assert.deepEqual(collectAliases(['Naruto', 'ナルト', 'Наруто 2', 'наруто-2', null, '!!!', 'НХ'], titles), ['Наруто 2', 'НХ']);
});

test('собранная база подходит для игры', () => {
  const { formatVersion, anime } = JSON.parse(readFileSync(new URL('../public/data/anime.json', import.meta.url), 'utf8'));
  assert.equal(formatVersion, 1);
  assert.ok(anime.length >= 34); // 30 раундов и 4 финала
  assert.equal(new Set(anime.map(({ id }) => id)).size, anime.length);
  const search = createSearch(anime);
  for (const { id, year, titles, characters } of anime) {
    assert.ok(year === null || Number.isInteger(year), titles.romaji);
    assert.ok(titles.romaji);
    assert.deepEqual(Object.keys(characters), ['hard', 'medium', 'easy', 'superEasy']);
    const images = Object.values(characters).map(({ image }) => image);
    assert.ok(images.every((image) => image.startsWith('https://') && !image.includes('/default.')), titles.romaji);
    assert.equal(new Set(images).size, 4);
    assert.ok(Object.values(characters).every(({ name }) => name.en));
    const main = titles.ru ?? titles.en ?? titles.romaji;
    assert.ok(search(main).some((found) => found.id === id), main);
  }
});
