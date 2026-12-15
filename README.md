# Угадай аниме по персонажам

Игра: https://kutory.github.io/anime-guess/

Правила игры описаны в [GAME_DESIGN.md](GAME_DESIGN.md).

## Как продолжить работу на другом компьютере (Windows)

Всё делается в PowerShell, по одной команде.

1. Поставить Git и Node.js (один раз), потом закрыть PowerShell и открыть заново.

```powershell
winget install Git.Git
```

```powershell
winget install OpenJS.NodeJS
```

2. Скачать проект и перейти в его папку.

```powershell
git clone https://github.com/kutory/anime-guess.git
```

```powershell
cd anime-guess
```

3. Поставить то, что нужно проекту.

```powershell
npm ci
```

4. Создать файл настроек Firebase. Он не хранится в git.

```powershell
notepad .env.local
```

В него нужно вписать пять строк вида `ИМЯ=значение`. Имена и значения лежат на GitHub: репозиторий → Settings → Secrets and variables → Actions → вкладка Variables.

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

Без этого файла игра на ноутбуке запустится только без сети. Сайт в интернете от него не зависит.

5. Запустить игру у себя: http://localhost:5173

```powershell
npm run dev
```

## Чтобы изменения не потерялись

Перед началом работы забрать свежую версию:

```powershell
git pull
```

После работы отправить изменения на GitHub (тогда обновится и сайт):

```powershell
git push
```

При первой отправке Git попросит войти в GitHub в браузере.
