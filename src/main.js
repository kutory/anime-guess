// Отсюда начинается программа. Пока здесь только проверка, что проект запускается.
const app = document.querySelector('#app');

const title = document.createElement('h1');
title.textContent = 'Угадай аниме по персонажам';

const status = document.createElement('p');
status.textContent = 'Проект запущен. Игры пока нет, она появится на следующих шагах.';

app.append(title, status);
