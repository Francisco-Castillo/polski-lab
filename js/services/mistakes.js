// Registro y consulta de errores. Los errores no se borran: se marcan como resueltos.
import { MISTAKE_CATEGORIES } from '../data/schema.js';

export function newMistake({ itemId, exerciseId, category, userAnswer, expected, explanation, detection, exerciseKind, tense, person }, now = new Date()) {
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
  if (explanation) m.explanation = explanation;
  if (detection) m.detection = detection;
  if (exerciseKind) m.exerciseKind = exerciseKind;
  // Conjugación: en qué tiempo y persona se falló (opcionales; permiten repasar justo eso).
  if (tense) m.tense = tense;
  if (person) m.person = person;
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

// --- Superados, temas débiles y evolución ---------------------------------

/** Aciertos seguidos (sin fallar) de un elemento necesarios para dar un error por superado. */
export const OVERCOME_STREAK = 3;

/**
 * Errores de un elemento que quedan superados: los que ocurrieron antes de una racha de
 * OVERCOME_STREAK o más repasos acertados (todos posteriores al error). Devuelve las operaciones
 * de batch; el error pasa también a resuelto.
 */
export function overcomeOps(mistakes, itemId, review, stamp) {
  const hist = review?.history ?? [];
  const run = [];
  for (let i = hist.length - 1; i >= 0 && hist[i].result !== 'again'; i--) run.push(hist[i].at);
  if (run.length < OVERCOME_STREAK) return [];
  return mistakes
    .filter((m) => m.itemId === itemId && !m.overcomeAt && run.filter((at) => at > m.at).length >= OVERCOME_STREAK)
    .map((m) => ({ store: 'mistakes', op: 'put', value: { ...m, resolved: true, overcomeAt: stamp } }));
}

export const isOvercome = (m) => Boolean(m.overcomeAt);

const DAY = 24 * 60 * 60 * 1000;

/**
 * Categorías con errores sin resolver, de más a menos, con la tendencia de los últimos
 * `windowDays` días frente a los `windowDays` anteriores (up | down | flat).
 */
export function weakTopics(mistakes, { now = new Date(), windowDays = 14 } = {}) {
  const t = new Date(now).getTime();
  const rows = new Map();
  for (const m of mistakes) {
    const row = rows.get(m.category) ?? { category: m.category, active: 0, recent: 0, previous: 0 };
    if (!m.resolved) row.active += 1;
    const age = (t - new Date(m.at).getTime()) / DAY;
    if (age <= windowDays) row.recent += 1;
    else if (age <= windowDays * 2) row.previous += 1;
    rows.set(m.category, row);
  }
  return [...rows.values()].filter((r) => r.active > 0)
    .map((r) => ({ ...r, trend: r.recent > r.previous ? 'up' : r.recent < r.previous ? 'down' : 'flat' }))
    .sort((a, b) => b.active - a.active || a.category.localeCompare(b.category));
}

/** Errores registrados y superados por semana (lunes), de las últimas `weeks` semanas, la más antigua primero. */
export function evolution(mistakes, { now = new Date(), weeks = 6 } = {}) {
  const monday = (d) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x.getTime();
  };
  const start = monday(now);
  const rows = Array.from({ length: weeks }, (_, i) => ({ weekStart: start - (weeks - 1 - i) * 7 * DAY, recorded: 0, overcome: 0 }));
  const find = (iso) => rows.find((r) => monday(iso) === monday(r.weekStart));
  for (const m of mistakes) {
    const a = find(m.at); if (a) a.recorded += 1;
    if (m.overcomeAt) { const b = find(m.overcomeAt); if (b) b.overcome += 1; }
  }
  return rows.map((r) => ({ ...r, week: new Date(r.weekStart).toISOString().slice(0, 10) }));
}

/**
 * Qué practicar según la categoría débil. Es una correspondencia fija y simple (no un diagnóstico):
 * lleva a un modo de práctica o a una pantalla que existen.
 */
export const RECOMMENDATIONS = {
  conjugacion: { mode: 'transform', label: 'Transformar frases (pronombres y tiempos)' },
  numero: { mode: 'transform', label: 'Transformar frases (singular y plural)' },
  orden: { mode: 'sentences', label: 'Constructor de frases' },
  comprension: { route: '/sonidos/escuchar', label: 'Escuchar y elegir' },
  ortografia: { mode: 'errors', label: 'Practicar mis errores' },
  vocabulario: { mode: 'review', label: 'Repaso' },
  genero: { mode: 'errors', label: 'Practicar mis errores' },
  casos: { mode: 'errors', label: 'Practicar mis errores' },
};
