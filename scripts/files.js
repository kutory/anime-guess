// Файлы базы: где лежат, как читаются и записываются.
import { readFile } from 'node:fs/promises';
import { emptyDecisions } from './decisions.js';
import { writeSafely } from './progress.js';

export const OUTPUT = new URL('../public/data/anime.json', import.meta.url); // читает игра
const CANDIDATES = new URL('../data/candidates.json', import.meta.url);
const DECISIONS = new URL('../data/decisions.json', import.meta.url);

export async function loadDecisions() {
  try {
    return JSON.parse(await readFile(DECISIONS, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return emptyDecisions(); // ещё ничего не решали
    throw new Error(`Не читается data/decisions.json: ${error.message}`);
  }
}

export const saveDecisions = (decisions) => writeSafely(DECISIONS, `${JSON.stringify(decisions, null, 2)}\n`);

export const loadCandidates = async () => JSON.parse(await readFile(CANDIDATES, 'utf8')).anime;

export const saveBase = (anime) => saveList(OUTPUT, anime);
export const saveCandidates = (anime) => saveList(CANDIDATES, anime);

// Одно аниме на строку: файл меньше, а в git видно, что именно изменилось.
async function saveList(file, anime) {
  const lines = anime.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n');
  await writeSafely(file, `{\n  "formatVersion": 1,\n  "anime": [\n${lines}\n  ]\n}\n`);
}
