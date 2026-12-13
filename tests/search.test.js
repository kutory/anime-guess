import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSearch } from '../src/game/search.js';

const { anime } = JSON.parse(readFileSync(new URL('../public/data/anime.json', import.meta.url), 'utf8'));
const search = createSearch(anime);
const best = (text) => search(text)[0]?.titles.ru;

const cases = {
  'по-русски': [['Атака титанов', 'Атака титанов'], ['тетрадь', 'Тетрадь смерти'], ['НАРУТО', 'Наруто']],
  'по-английски': [['attack on', 'Атака титанов'], ['one piece', 'Ван-Пис'], ['brotherhood', 'Стальной алхимик: Братство']],
  'на ромадзи': [['shingeki', 'Атака титанов'], ['hagane no', 'Стальной алхимик: Братство']],
  'по коротким названиям': [['AoT', 'Атака титанов'], ['Ванпис', 'Ван-Пис'], ['fmab', 'Стальной алхимик: Братство'], ['dn', 'Тетрадь смерти']],
  'со слова из середины и в другом порядке': [['титанов атака', 'Атака титанов'], ['смерти', 'Тетрадь смерти']],
  'без пробелов и с лишними знаками': [['onepiece', 'Ван-Пис'], ['  ван - пис! ', 'Ван-Пис']],
  'с опечатками': [
    ['атака тетанов', 'Атака титанов'], // не та буква
    ['нарто', 'Наруто'], // пропущена буква
    ['нарруто', 'Наруто'], // лишняя буква
    ['наурто', 'Наруто'], // буквы местами
    ['стальной алхемик', 'Стальной алхимик: Братство'],
    ['deth note', 'Тетрадь смерти'],
    ['shingeky no kyojin', 'Атака титанов'],
  ],
};

for (const [name, pairs] of Object.entries(cases)) {
  test(`поиск ${name}`, () => {
    for (const [text, expected] of pairs) assert.equal(best(text), expected, text);
  });
}

test('пустой и непохожий текст ничего не находит', () => {
  for (const text of ['', '   ', '!!!', 'покемон', 'xyz', 'нат']) assert.deepEqual(search(text), [], text);
});

test('ё и е не различаются, пустые названия не мешают', () => {
  const find = createSearch([{ id: 1, titles: { ru: 'Чёрный клевер', en: null, romaji: 'Black Clover' }, aliases: [] }]);
  assert.equal(find('черный').length, 1);
  assert.equal(find('чёрный').length, 1);
});

test('точное совпадение выше похожих, список ограничен', () => {
  const list = ['Наруто: Ураганные хроники', 'Наруто', 'Нарута', 'Наруто 3', 'Наруто 4', 'Наруто 5', 'Наруто 6'];
  const find = createSearch(list.map((ru, id) => ({ id, titles: { ru, en: null, romaji: ru }, aliases: [] })));
  const found = find('наруто');
  assert.equal(found[0].titles.ru, 'Наруто');
  assert.equal(found.length, 5);
  assert.equal(find('наруто', 2).length, 2);
});
