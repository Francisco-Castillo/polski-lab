// Registro y consulta de errores. Los errores no se borran: se marcan como resueltos.
import { MISTAKE_CATEGORIES } from '../data/schema.js';

export function newMistake({ itemId, exerciseId, category, userAnswer, expected }, now = new Date()) {
  const at = new Date(now).toISOString();
  const m = {
    id: `err-${new Date(now).getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    userAnswer: String(userAnswer || '').trim() || '(sin respuesta)',
    expected,
    at,
    resolved: false,
  };
  if (itemId) m.itemId = itemId;
  if (exerciseId) m.exerciseId = exerciseId;
  return m;
}

export async function recordMistake(db, data, now) {
  const m = newMistake(data, now);
  await db.put('mistakes', m);
  return m;
}

export async function listMistakes(db, { category, resolved } = {}) {
  const all = await db.getAll('mistakes');
  return all
    .filter((m) => (!category || m.category === category) && (resolved === undefined || Boolean(m.resolved) === resolved))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Cantidad de errores por categoría (incluye las categorías con 0). */
export function countByCategory(mistakes, { onlyUnresolved = false } = {}) {
  const counts = Object.fromEntries(MISTAKE_CATEGORIES.map((c) => [c, 0]));
  for (const m of mistakes) {
    if (onlyUnresolved && m.resolved) continue;
    if (m.category in counts) counts[m.category] += 1;
  }
  return counts;
}

/** Elementos con más errores sin resolver, de mayor a menor. */
export function frequentItems(mistakes, limit = 10) {
  const map = new Map();
  for (const m of mistakes) {
    if (m.resolved || !m.itemId) continue;
    const e = map.get(m.itemId) ?? { itemId: m.itemId, count: 0, lastAt: '', categories: {}, lastMistake: null };
    e.count += 1;
    e.categories[m.category] = (e.categories[m.category] ?? 0) + 1;
    if (m.at >= e.lastAt) { e.lastAt = m.at; e.lastMistake = m; }
    map.set(m.itemId, e);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt)).slice(0, limit);
}

/** Marca como resueltos todos los errores pendientes de un elemento (devuelve las operaciones de batch). */
export function resolveOps(mistakes, itemId) {
  return mistakes
    .filter((m) => m.itemId === itemId && !m.resolved)
    .map((m) => ({ store: 'mistakes', op: 'put', value: { ...m, resolved: true } }));
}

export async function setResolved(db, id, resolved) {
  const m = await db.get('mistakes', id);
  if (!m) throw new Error(`No existe el error "${id}".`);
  await db.put('mistakes', { ...m, resolved });
}
