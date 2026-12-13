// Прогресс сборки: после каждого аниме он записывается на диск, чтобы после
// обрыва (пропал свет, закрыли окно) продолжить с того же места.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

// Возвращает незаконченную сборку или null, если продолжать нечего.
// Если попросили --fresh, старый прогресс без --fresh не подходит.
export async function loadProgress(file, { count, fresh }) {
  try {
    const progress = JSON.parse(await readFile(file, 'utf8'));
    return progress.count === count && (progress.fresh || !fresh) ? progress : null;
  } catch {
    return null; // файла нет или он испорчен
  }
}

export async function saveProgress(file, progress) {
  await writeSafely(file, JSON.stringify(progress));
}

export async function clearProgress(file) {
  await rm(file, { force: true });
}

// Сначала пишем рядом, потом подменяем файл целиком: если свет пропадёт
// во время записи, прежний файл останется целым.
export async function writeSafely(file, text) {
  const temporary = new URL(`${file.href}.tmp`);
  await mkdir(new URL('.', file), { recursive: true });
  await writeFile(temporary, text, { flush: true });
  await rename(temporary, file);
}
