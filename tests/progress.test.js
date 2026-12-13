import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { clearProgress, loadProgress, saveProgress } from '../scripts/progress.js';

test('прерванная сборка продолжается, законченная и чужая нет', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'guess-anime-'));
  t.after(() => rm(folder, { recursive: true }));
  const file = pathToFileURL(join(folder, 'cache', 'progress.json'));
  const progress = { count: 300, fresh: false, result: [{ id: 1 }], skipped: [], usedMalIds: [1, 2] };

  assert.equal(await loadProgress(file, { count: 300, fresh: false }), null);
  await saveProgress(file, progress);
  assert.deepEqual(await loadProgress(file, { count: 300, fresh: false }), progress);
  assert.equal(await loadProgress(file, { count: 20, fresh: false }), null);
  assert.equal(await loadProgress(file, { count: 300, fresh: true }), null); // просили скачать заново

  // Сборку с --fresh можно продолжить и с --fresh, и без него.
  await saveProgress(file, { ...progress, fresh: true });
  assert.equal((await loadProgress(file, { count: 300, fresh: true })).result.length, 1);
  assert.equal((await loadProgress(file, { count: 300, fresh: false })).fresh, true);

  await writeFile(file, '{"count": 300, "res'); // испорченный файл не мешает
  assert.equal(await loadProgress(file, { count: 300, fresh: false }), null);
  await clearProgress(file);
  await clearProgress(file);
});
