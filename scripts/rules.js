// Правила сборки базы: какие названия и каких персонажей брать.
// Здесь нет обращений к сайтам, поэтому всё это проверяется тестами.
import { toWords } from '../src/game/search.js';

// Насколько известен персонаж каждого уровня: доля от числа фанатов самого
// популярного персонажа этого аниме.
const TARGET_FAME = { easy: 0.4, medium: 0.1, hard: 0.02 };
const MIN_FANS = 20; // меньше - персонажа не узнают даже фанаты

// ---------- Персонажи ----------

// Можно ли вообще показывать персонажа. Имя может совпадать с названием аниме:
// во время раунда на карточке видна только картинка.
export function isUsable(character) {
  return (
    character.role !== 'BACKGROUND' &&
    character.fans >= MIN_FANS &&
    Boolean(character.image) &&
    !/\/default\.\w+$/.test(character.image) && // стандартная заглушка AniList
    !/^narrator$/i.test(character.name)
  );
}

// Гость из другого аниме: там он известнее либо был главным ещё раньше, чем
// появился здесь. Более поздние кроссоверы (Isekai Quartet) гостем не делают.
// appearances - аниме с этим персонажем от популярных к редким:
// [{ malId, role, date }], date - год и месяц выхода числом, например 201307.
export function isGuest(character, appearances, franchiseIds) {
  if (character.role === 'MAIN' || appearances.length === 0) return false;
  const isOwn = ({ malId }) => franchiseIds.has(malId);
  if (!isOwn(appearances[0])) return true;
  const firstOwnDate = Math.min(...appearances.filter(isOwn).map(({ date }) => date));
  return appearances.some((item) => !isOwn(item) && item.role === 'MAIN' && item.date < firstOwnDate);
}

// Выбирает четырёх персонажей или возвращает null, если подходящих не хватает.
export function pickCharacters(characters) {
  const byFame = [...characters].sort((a, b) => b.fans - a.fans);
  const superEasy = byFame.find(({ role }) => role === 'MAIN');
  if (!superEasy) return null;

  const rest = byFame.filter((character) => character !== superEasy);
  const supporting = rest.filter(({ role }) => role !== 'MAIN');
  const distance = ({ fans }, level) => Math.abs(Math.log(fans / (byFame[0].fans * TARGET_FAME[level])));

  // Перебираем все тройки «известный, средний, редкий» и берём ближайшую к цели.
  const findBest = (hardOptions) => {
    let best = null;
    let bestDistance = Infinity;
    for (const hard of hardOptions) {
      const hardIndex = rest.indexOf(hard);
      for (let m = 1; m < hardIndex; m += 1) {
        for (let e = 0; e < m; e += 1) {
          const total = distance(rest[e], 'easy') + distance(rest[m], 'medium') + distance(hard, 'hard');
          if (total < bestDistance) {
            bestDistance = total;
            best = { hard, medium: rest[m], easy: rest[e], superEasy };
          }
        }
      }
    }
    return best;
  };
  // Hard - персонаж второго плана; главный только если других нет.
  return findBest(supporting) ?? findBest(rest);
}

// ---------- Русские имена ----------

const NICKNAME_SHARE = 0.7; // прозвища бывают похожими («Седьмая тайна», «Третья тайна»)

// Ищет персонажа AniList в списке Shikimori: [{ name, russian, synonyms }].
// Берёт самое полное совпадение, а при равенстве имя важнее прозвища. Прозвище с
// прозвищем не сравнивает: «Маэстро» могут звать двух разных людей.
export function findRussianName(name, nicknames, shikimoriCharacters) {
  const byName = shikimoriCharacters.map((character) => ({ ...character, names: [character.name] }));
  // Синоним из одного слова ненадёжен: так может звать и другого персонажа.
  const bySynonym = withSynonyms(shikimoriCharacters).map((character) => ({
    ...character,
    names: character.names.filter((text) => nameWords(text).length > 1),
  }));
  const matches = [
    findClosest([name], byName),
    findClosest(nicknames, byName, NICKNAME_SHARE),
    findClosest([name], bySynonym),
  ].filter(({ russian }) => russian);
  return matches.sort((a, b) => b.share - a.share)[0]?.russian ?? null;
}

// Тот же персонаж на Shikimori целиком (с номером и картинкой) или null.
export function findSameCharacter(name, nicknames, shikimoriCharacters) {
  // Поиск возвращает поле russian, поэтому кладём в него самого персонажа.
  const list = shikimoriCharacters.map((character) => ({ ...character, russian: character }));
  return (
    findRussianName(name, nicknames, list) ??
    findSimilarRussianName(name, list) ??
    findRussianNameBySynonym(name, list)
  );
}

// Последняя попытка: имя совпало с любым синонимом, даже из одного слова.
export function findRussianNameBySynonym(name, shikimoriCharacters) {
  return findClosest([name], withSynonyms(shikimoriCharacters)).russian;
}

// Синонимы на Shikimori часто записаны через запятую в одной строке.
function withSynonyms(characters) {
  return characters.map(({ russian, synonyms = [] }) => ({
    russian,
    names: synonyms.flatMap((text) => text.split(',')),
  }));
}

// Русское имя того, у кого совпала большая доля слов: обязательно больше minShare.
function findClosest(names, candidates, minShare = 0.5) {
  const variants = names.map(nameWords);
  let best = { russian: null, share: minShare };
  for (const { russian, names: otherNames } of candidates) {
    if (!russian) continue;
    for (const other of otherNames.map(nameWords)) {
      for (const words of variants) {
        const common = words.filter((word) => other.includes(word)).length;
        const share = common / new Set([...words, ...other]).size;
        if (share > best.share) best = { russian, share };
      }
    }
  }
  return best;
}

// Менее строгий поиск, только среди персонажей этого же аниме: подходит имя без
// фамилии (Thorfinn Karlsefni - Thorfinn, Rinsha - Rinsha Fana) или разница в одну букву (Catarina - Katarina).
export function findSimilarRussianName(name, shikimoriCharacters) {
  const words = nameWords(name);
  const known = shikimoriCharacters
    .filter(({ russian }) => russian)
    .map((character) => ({ russian: character.russian, words: nameWords(character.name) }));
  const sameSpelling = (other) =>
    words.join('').length >= 5 &&
    other.length === words.length &&
    words.every((word) => other.some((otherWord) => differsByOneLetter(word, otherWord)));
  const withSameWord = known.filter((character) => words.length === 1 && character.words.includes(words[0]));
  const found =
    known.find((character) => sameSpelling(character.words)) ??
    known.find((character) => character.words.length === 1 && character.words[0] === words[0]) ??
    (withSameWord.length === 1 ? withSameWord[0] : null);
  return found?.russian ?? null;
}

// Одинаковые слова или одна лишняя, пропущенная либо другая буква.
function differsByOneLetter(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  const restA = a.slice(start + (a.length >= b.length ? 1 : 0));
  const restB = b.slice(start + (b.length >= a.length ? 1 : 0));
  return restA === restB;
}

// Порядок имени и фамилии не важен, долгие гласные пишут по-разному (Gojou, Gojo).
// Японская запись в скобках не нужна: «Saber (セイバー)» - это Saber.
function nameWords(name) {
  const all = toWords(name.replace(/\(.*?\)/g, ' '));
  const long = all.filter((word) => word.length > 1 || /\d/.test(word)); // «Number 7» и «Number 3» - разные
  const words = long.length > 0 ? long : [all.join('')]; // «C.C.» целиком из коротких слов
  const simplified = words.map((word) =>
    word.replace(/ou|oo|oh$/g, 'o').replace(/uu/g, 'u').replace(/aa/g, 'a'),
  );
  return [...new Set(simplified)].filter(Boolean);
}

// ---------- Франшизы ----------

// Связи, которые значат «это та же история». CHARACTER и OTHER сюда не входят:
// так связаны, например, «Твоё имя» и «Дитя погоды» с общими гостями.
const SAME_STORY = new Set([
  'PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY', 'SPIN_OFF', 'ALTERNATIVE', 'SUMMARY', 'COMPILATION', 'CONTAINS',
]);

// Номера частей, до которых можно дойти от основной по связям.
// media - части с AniList: [{ idMal, relations: [{ type, malId }] }].
export function findConnected(mainId, media) {
  const links = new Map(media.map(({ idMal }) => [idMal, []]));
  for (const { idMal, relations } of media) {
    for (const { type, malId } of relations) {
      if (!SAME_STORY.has(type) || !links.has(malId)) continue;
      links.get(idMal).push(malId);
      links.get(malId).push(idMal);
    }
  }
  const found = new Set([mainId]);
  for (const id of found) links.get(id)?.forEach((next) => found.add(next));
  return found;
}

// Начинается ли название части с названия основного аниме. Нужно для рекапов
// и спецвыпусков, которых нет на AniList или которые там ни с чем не связаны.
export function continuesTitle(part, main) {
  const start = toWords(cleanTitle(main.name));
  const words = toWords(part.name);
  return start.every((word, i) => words[i] === word);
}

// ---------- Названия ----------

// Убирает пометки в конце: «Hunter x Hunter (2011)» -> «Hunter x Hunter», «JoJo (TV)» -> «JoJo».
export function cleanTitle(title) {
  return title?.replace(/\s*\((?:\d{4}|TV)\)\s*$/, '').trim() || null;
}

// Собирает остальные названия: без повторов и только латиницей или кириллицей.
export function collectAliases(names, titles) {
  const keyOf = (name) => toWords(name).join('');
  const seen = new Set(Object.values(titles).filter(Boolean).map(keyOf));
  const aliases = [];
  for (const raw of names) {
    const name = raw?.trim();
    if (!name || !/^[\p{Script=Latin}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\p{M}\s]+$/u.test(name)) continue;
    const key = keyOf(name);
    if (key.length < 2 || seen.has(key)) continue;
    seen.add(key);
    aliases.push(name);
  }
  return aliases;
}
