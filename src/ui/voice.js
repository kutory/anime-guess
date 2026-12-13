// Голосовой ввод через встроенное в браузер распознавание речи (Web Speech API).
// Recognition - класс браузера или undefined, если браузер его не поддерживает.
// onText(текст) вызывается, когда речь распознана, onChange(состояние) - при
// каждом изменении состояния:
//   'unsupported' - браузер не умеет распознавать речь
//   'off'         - выключен
//   'on'          - включён
//   'denied', 'noMic', 'failed' - выключен из-за ошибки
//
// Включённый микрофон слушает, только пока открыто поле ответа (setActive).

const RESTART_MS = 250;
const IGNORED_ERRORS = ['no-speech', 'aborted']; // тишина - это не поломка
const ERROR_STATES = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'audio-capture': 'noMic',
};

export function createVoice({ Recognition, onText, onChange, restartMs = RESTART_MS }) {
  let state = Recognition ? 'off' : 'unsupported';
  let active = false;
  let current = null; // распознавание, которое идёт сейчас

  function setState(next) {
    state = next;
    onChange(state);
    sync(); // после onChange: при сбое запуска отсюда придёт ещё одно состояние
  }

  // Запускает или останавливает распознавание, если это нужно.
  function sync() {
    const shouldListen = state === 'on' && active;
    if (shouldListen && !current) start();
    if (!shouldListen && current) {
      const stopped = current;
      current = null; // всё, что придёт от него позже, уже не нужно
      stopped.abort();
    }
  }

  function start() {
    const recognition = new Recognition();
    recognition.lang = 'ru-RU';
    recognition.continuous = true;
    recognition.interimResults = true; // показывать текст, не дожидаясь конца фразы
    recognition.onresult = (event) => {
      if (recognition !== current) return;
      // Берём только последнюю фразу: новая попытка заменяет старую.
      const text = Array.from(event.results)
        .slice(event.resultIndex)
        .map((result) => result[0].transcript)
        .join('')
        .trim();
      if (text) onText(text);
    };
    recognition.onerror = (event) => {
      if (recognition !== current || IGNORED_ERRORS.includes(event.error)) return;
      setState(ERROR_STATES[event.error] ?? 'failed');
    };
    // Браузер сам останавливается после тишины. Выключать может только игрок,
    // поэтому запускаем снова.
    recognition.onend = () => {
      if (recognition !== current) return;
      current = null;
      setTimeout(sync, restartMs);
    };
    current = recognition;
    try {
      recognition.start();
    } catch {
      setState('failed');
    }
  }

  onChange(state);
  return {
    toggle() {
      if (state !== 'unsupported') setState(state === 'on' ? 'off' : 'on');
    },
    setActive(next) {
      active = next;
      sync();
    },
  };
}
