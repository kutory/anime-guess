// Показывать ли приветственный экран. Гость видит его один раз за открытие сайта:
// выбор запоминается в памяти вкладки и переживает обновление страницы.

const KEY = 'guess-anime.welcomed';

// getStorage() - sessionStorage. Если браузер запретил хранилище, выбор помнится
// только до обновления страницы.
export function createWelcomeMemory(getStorage) {
  let isPassed = false;
  return {
    isPassed() {
      if (isPassed) return true;
      try {
        return getStorage().getItem(KEY) !== null;
      } catch {
        return false;
      }
    },
    pass() {
      isPassed = true;
      try {
        getStorage().setItem(KEY, '1');
      } catch {
        // ничего страшного
      }
    },
  };
}
