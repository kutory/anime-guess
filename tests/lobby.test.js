import test from 'node:test';
import assert from 'node:assert/strict';
import { classicRules } from '../src/game/modes/classic.js';
import { addPlayer, cleanNick, nickProblem, parseRoomCode, randomCode, readLobby } from '../src/online/lobby.js';

const player = (nick, joinedAt, ready = false) => ({ nick, joinedAt, ready });

test('ник: от 2 до 16 символов, лишние пробелы убираются', () => {
  assert.equal(cleanNick('  Аня   Котова '), 'Аня Котова');
  assert.equal(cleanNick('А​ня'), 'Аня'); // невидимый символ
  assert.match(nickProblem('А'), /короткий/);
  assert.match(nickProblem(cleanNick('     ')), /короткий/);
  assert.equal(nickProblem('Ая'), null);
  assert.equal(nickProblem('а'.repeat(16)), null);
  assert.match(nickProblem('а'.repeat(17)), /длинный/);
  assert.equal(nickProblem('😀'.repeat(16)), null); // смайлик - один символ
});

test('код комнаты случайный и проходит проверку ссылки', () => {
  const codes = new Set(Array.from({ length: 200 }, () => randomCode()));
  assert.equal(codes.size, 200);
  for (const code of codes) assert.equal(parseRoomCode(code), code);
  assert.equal(parseRoomCode(' abc234 '), 'ABC234');
  for (const bad of [null, '', 'ABC', 'ABC/23', 'ABCDEFG', 'ABC01L']) assert.equal(parseRoomCode(bad), null);
});

test('ник в комнате не повторяется, большие и маленькие буквы не различаются', () => {
  const { players } = addPlayer(null, { id: 'a', nick: 'Аня', joinedAt: 1 });
  assert.deepEqual(players, { a: player('Аня', 1) });
  assert.match(addPlayer(players, { id: 'b', nick: 'аНЯ', joinedAt: 2 }).problem, /занят/);
  assert.deepEqual(Object.keys(addPlayer(players, { id: 'b', nick: 'Боря', joinedAt: 2 }).players), ['a', 'b']);
});

test('смена ника не меняет место в очереди и готовность', () => {
  const players = { a: player('Аня', 1, true) };
  assert.deepEqual(addPlayer(players, { id: 'a', nick: 'Анна', joinedAt: 9 }).players, { a: player('Анна', 1, true) });
  assert.deepEqual(players, { a: player('Аня', 1, true) }); // старое состояние не меняется
});

test('в комнате не больше 6 игроков', () => {
  let players = null;
  for (let i = 1; i <= 6; i += 1) ({ players } = addPlayer(players, { id: `p${i}`, nick: `Игрок ${i}`, joinedAt: i }));
  assert.match(addPlayer(players, { id: 'p7', nick: 'Игрок 7', joinedAt: 7 }).problem, /мест нет/);
  assert.ok(addPlayer(players, { id: 'p6', nick: 'Новый ник', joinedAt: 8 }).players); // свой может сменить ник
});

const RULES = classicRules;

test('хост - кто раньше зашёл; если он ушёл, хостом становится следующий', () => {
  const players = { c: player('Вера', 30), a: player('Аня', 10), b: player('Боря', 20) };
  const lobby = readLobby({ totalRounds: 30, players }, RULES);
  assert.deepEqual(lobby.players.map(({ nick }) => nick), ['Аня', 'Боря', 'Вера']);
  assert.equal(lobby.hostId, 'a');
  assert.equal(lobby.totalRounds, 30);

  const { a, ...left } = players;
  assert.equal(readLobby({ players: left }, RULES).hostId, 'b');
  assert.equal(readLobby({ players: left }, RULES).totalRounds, 20);
  assert.equal(readLobby({ totalRounds: 5, players }, RULES).totalRounds, 20); // старая комната
  assert.equal(readLobby(null, RULES).hostId, null);
});

test('сложность и фильтры: выбор хоста, а без него или с чужим значением - средняя', () => {
  const chosen = readLobby({ difficulty: 'custom', topAnime: 500, yearFrom: 0 }, RULES);
  assert.deepEqual([chosen.difficulty, chosen.topAnime, chosen.yearFrom], ['custom', 500, 0]);
  for (const room of [{}, { difficulty: 'x', topAnime: 7, yearFrom: 1990 }]) {
    const lobby = readLobby(room, RULES);
    assert.deepEqual([lobby.difficulty, lobby.topAnime, lobby.yearFrom], ['medium', 150, 0]);
  }
});

test('все готовы: нужны двое, самому хосту жать «Готов» не нужно', () => {
  const ready = (players) => readLobby({ players }, RULES).allReady;
  assert.equal(ready({ a: player('Аня', 1, true) }), false);
  assert.equal(ready({ a: player('Аня', 1), b: player('Боря', 2) }), false);
  assert.equal(ready({ a: player('Аня', 1), b: player('Боря', 2, true) }), true);
});

test('место и ник отключившегося игрока держат за ним', () => {
  const reserved = { a: 'Аня', b: 'Боря' };
  const players = { b: { nick: 'Боря', joinedAt: 1, ready: false } };
  assert.ok(addPlayer(players, { id: 'x', nick: 'аня', joinedAt: 2 }, reserved).problem);
  assert.equal(addPlayer(players, { id: 'a', nick: 'Аня', joinedAt: 2 }, reserved).players.a.nick, 'Аня');
  const full = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [id, id + id]));
  assert.ok(addPlayer(players, { id: 'x', nick: 'Новый', joinedAt: 2 }, full).problem);
  assert.ok(addPlayer(players, { id: 'a', nick: 'Аня', joinedAt: 2 }, full).players);
});
