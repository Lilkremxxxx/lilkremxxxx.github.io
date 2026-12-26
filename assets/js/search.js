// Site search: MiniSearch (ranking, prefixes, typos) over everything on the site, in the visitor's browser.
const MINISEARCH_URL = 'https://cdn.jsdelivr.net/npm/minisearch@7.3.0/dist/es/index.js';

// Accents are optional: "duong ham" finds "đường hầm".
export const fold = (term) => term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

export async function buildSearch(entries) {
  const { default: MiniSearch } = await import(MINISEARCH_URL);
  const index = new MiniSearch({
    fields: ['title', 'text'],
    processTerm: fold,
    searchOptions: { boost: { title: 4 }, prefix: true, fuzzy: (term) => (term.length > 4 ? 0.2 : false), combineWith: 'AND' }
  });
  index.addAll(entries.map((entry, id) => ({ id, title: entry.title, text: entry.text })));
  return (query) => {
    const hits = index.search(query).slice(0, 8).map((hit) => entries[hit.id]);
    // Post bodies only count as a whole phrase: single Vietnamese syllables would match almost any long text.
    return hits.length ? hits : entries.filter((entry) => entry.body && fold(entry.body).includes(fold(query)));
  };
}
