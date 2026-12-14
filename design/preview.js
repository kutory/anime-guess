// Общая разметка трёх превью дизайна. Игру не трогает: это только картинка экранов.
// Вид каждого стиля задаёт его CSS-файл.
const LEVELS = [
  { id: 'hard', name: 'HARD', points: 4 },
  { id: 'medium', name: 'MEDIUM', points: 3 },
  { id: 'easy', name: 'EASY', points: 2 },
  { id: 'superEasy', name: 'SUPER EASY', points: 1 },
];
const STYLES = [
  { file: 'neon', name: '1. Неоновый Токио' },
  { file: 'manga', name: '2. Манга-битва' },
  { file: 'guild', name: '3. Гильдия призыва' },
];
const PLAYERS = [
  ['Ты', 'Хост', 14],
  ['Sakura_chan', 'Готов', 11],
  ['Леви', 'Готов', 7],
  ['Кот Нян', 'Не готов', -1],
];

const current = document.body.dataset.style;
const { anime } = await fetch('/data/anime.json').then((response) => response.json());
const shown = anime[0]; // одно из проверенных аниме, на карточках кадры

const card = (level, isOpen, index) => `
  <article class="card ${isOpen ? 'is-open' : ''}" data-level="${level.id}" style="--order:${index}">
    <h3 class="card-title"><span>${level.name}</span><span class="card-points">+${level.points}</span></h3>
    <div class="card-body">${
      isOpen
        ? `<img class="card-blur" src="${shown.characters[level.id].image}" alt="">
           <img class="card-image" src="${shown.characters[level.id].image}" alt="">`
        : '<span class="card-closed">?</span>'
    }</div>
  </article>`;

document.querySelector('#app').innerHTML = `
  <nav class="styles">
    ${STYLES.map((s) => `<a href="./${s.file}.html" ${s.file === current ? 'aria-current="page"' : ''}>${s.name}</a>`).join('')}
  </nav>

  <section class="screen lobby">
    <p class="screen-label">Экран 1 · Лобби</p>
    <header class="logo"><h1>Угадай аниме</h1><p>по персонажам</p></header>
    <div class="panel">
      <h2>Комната</h2>
      <p class="muted">Отправь эту ссылку друзьям</p>
      <div class="link-row">
        <input class="text-input" readonly value="kutory.github.io/anime/?room=K7QF2" aria-label="Ссылка на комнату">
        <button class="small-button" type="button">Скопировать</button>
      </div>
      <h3>Игроки: ${PLAYERS.length} из 8</h3>
      <ul class="player-list">
        ${PLAYERS.map(([nick, state]) => `<li class="player-row" data-state="${state}">
          <span class="avatar">${nick[0]}</span><span class="player-nick">${nick}</span><span class="player-state">${state}</span></li>`).join('')}
      </ul>
      <fieldset class="round-choice"><legend>Сколько раундов?</legend>
        ${[10, 20, 30].map((n) => `<label class="round-option"><input type="radio" name="rounds" ${n === 20 ? 'checked' : ''}><span>${n}</span></label>`).join('')}
      </fieldset>
      <button class="main-button" type="button">Начать игру</button>
    </div>
  </section>

  <section class="screen round">
    <p class="screen-label">Экран 2 · Раунд</p>
    <header class="top">
      <div class="top-labels"><span class="round-label">Раунд 7 из 20</span><span class="timer-text">До следующей карточки: 6 с</span></div>
      <div class="timer"><div class="timer-fill"></div></div>
    </header>
    <div class="cards">${LEVELS.map((level, i) => card(level, i < 3, i)).join('')}</div>
    <p class="status">Знаешь аниме? Жми <kbd>ПРОБЕЛ</kbd></p>
    <div class="answer">
      <div class="answer-row">
        <input class="answer-input" placeholder="Название аниме" aria-label="Название аниме">
        <button class="answer-microphone" type="button" aria-label="Микрофон">🎤</button>
      </div>
      <ul class="answer-list">
        <li class="answer-option" aria-selected="true">Атака титанов <span>Shingeki no Kyojin</span></li>
        <li class="answer-option">Атака титанов: Финал <span>Attack on Titan Final</span></li>
      </ul>
    </div>
  </section>

  <section class="screen scores">
    <p class="screen-label">Экран 3 · Таблица очков</p>
    <div class="panel">
      <p class="reveal">Это было: <strong>Атака титанов</strong></p>
      <h2>Очки</h2>
      <table class="score-table">
        ${PLAYERS.map(([nick, , score], i) => `<tr><td class="place">${i + 1}</td><td>${nick}</td><td class="score">${score}</td></tr>`).join('')}
      </table>
      <p class="muted">Следующий раунд через 5 с</p>
    </div>
  </section>`;
