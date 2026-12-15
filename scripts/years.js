// Год выхода аниме с AniList: по нему работает фильтр «Годы».

// ids - номера аниме на AniList. Возвращает Map(номер -> год или null).
export async function loadYears(request, ids) {
  const years = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const { Page } = await request(
      'anilist',
      `query ($ids: [Int]) { Page(perPage: 50) {
        media(id_in: $ids, type: ANIME) { id seasonYear startDate { year } }
      } }`,
      { ids: ids.slice(i, i + 50) },
    );
    for (const { id, seasonYear, startDate } of Page.media) years.set(id, startDate?.year ?? seasonYear ?? null);
  }
  return years;
}
