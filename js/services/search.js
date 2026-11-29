// Búsqueda global sobre la biblioteca, los errores y el diario. Sin DOM; todo en memoria (el límite es ~5000 elementos).
// Insensible a mayúsculas y diacríticos: "zolw" encuentra "żółw".
import { normalizeLoose } from './text.js';

const norm = (v) => (v == null ? '' : normalizeLoose(String(v)));

function itemFields(i) {
  return {
    // Orden = relevancia: coincidir en el polaco o la traducción pesa más que en notas o ejemplos.
    main: [i.pl, i.es, i.data?.title_es],
    other: [i.explanation, i.category, i.notes, ...(i.tags ?? []), ...(i.examples ?? []).flatMap((x) => [x.pl, x.es])],
  };
}

function score(fields, q) {
  let best = 0;
  for (const f of fields.main.map(norm)) {
    if (f === q) best = Math.max(best, 100);
    else if (f.startsWith(q)) best = Math.max(best, 80);
    else if (f.split(' ').some((w) => w.startsWith(q))) best = Math.max(best, 60);
    else if (f.includes(q)) best = Math.max(best, 50);
  }
  if (!best && fields.other.some((f) => norm(f).includes(q))) best = 20;
  return best;
}

/**
 * Busca en elementos y errores. Filtros de elementos: type, level, source, category, tag,
 * favorite y since (ISO, fecha de creación). `kinds` limita a 'items' y/o 'mistakes'.
 * Devuelve { items: [{ item, score }], mistakes: [{ mistake, item, score }], journal: [{ entry, score }] } ordenados por relevancia.
 */
export async function searchAll(db, query, { kinds = ['items', 'mistakes', 'journal'], limit = 50, ...filters } = {}) {
  const q = norm(query);
  const out = { items: [], mistakes: [], journal: [] };
  if (!q) return out;

  const allItems = await db.getAll('items');
  const byId = new Map(allItems.map((i) => [i.id, i]));
  const keep = (i) => (!filters.type || i.type === filters.type)
    && (!filters.level || i.level === filters.level)
    && (!filters.source || i.source === filters.source)
    && (!filters.category || i.category === filters.category)
    && (!filters.tag || (i.tags ?? []).includes(filters.tag))
    && (!filters.favorite || i.favorite === true)
    && (!filters.since || (i.createdAt ?? '') >= filters.since);

  if (kinds.includes('items')) {
    out.items = allItems.filter(keep)
      .map((item) => ({ item, score: score(itemFields(item), q) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || (b.item.updatedAt ?? '').localeCompare(a.item.updatedAt ?? ''))
      .slice(0, limit);
  }
  if (kinds.includes('mistakes')) {
    const since = filters.since;
    out.mistakes = (await db.getAll('mistakes'))
      .filter((m) => !since || m.at >= since)
      .map((mistake) => ({
        mistake, item: byId.get(mistake.itemId) ?? null,
        score: score({ main: [mistake.userAnswer, mistake.expected], other: [mistake.explanation, mistake.category] }, q),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || b.mistake.at.localeCompare(a.mistake.at))
      .slice(0, limit);
  }
  if (kinds.includes('journal')) {
    const since = filters.since ? filters.since.slice(0, 10) : null;
    out.journal = (await db.getAll('journal'))
      .filter((e) => !since || e.date >= since)
      .map((entry) => ({
        entry,
        score: score({ main: [entry.original, entry.corrected], other: (entry.explanations ?? []).map((x) => x.text) }, q),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || b.entry.date.localeCompare(a.entry.date))
      .slice(0, limit);
  }
  return out;
}
