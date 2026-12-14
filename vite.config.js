import { defineConfig } from 'vite';

// На GitHub Pages сайт лежит не в корне, а в папке с именем репозитория: /anime-guess/.
// Имя подставляет .github/workflows/deploy.yml. У себя на компьютере сайт лежит в корне.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
});
