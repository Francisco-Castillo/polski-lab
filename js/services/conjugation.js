// Seguimiento de la conjugación: aciertos por persona y tiempo (sacados de las sesiones) y errores
// sin resolver con su tiempo y persona. Funciones puras; no se guarda nada nuevo.
import { VERB_PERSONS } from '../data/schema.js';

/** Respuestas de conjugación de las sesiones: [{ at, ok, itemId, tense, person }]. */
export function conjugationEvents(sessions) {
  const out = [];
  for (const s of sessions) {
    for (const r of s.results ?? []) {
      const e = s.queue?.[r.index]?.exercise;
      if (!e || !e.tense || !e.person || r.retry) continue;
      out.push({ at: new Date(r.at).getTime(), ok: r.result !== 'again', itemId: r.itemId ?? e.itemId ?? null, tense: e.tense, person: e.person });
    }
  }
  return out;
}

/** Con menos respuestas que esto solo se muestran las cuentas, sin valorar (como en el informe). */
export const MIN_RATED = 5;

function tally(events, key, order) {
  const map = new Map();
  for (const ev of events) {
    const row = map.get(ev[key]) ?? { key: ev[key], total: 0, wrong: 0 };
    row.total += 1;
    if (!ev.ok) row.wrong += 1;
    map.set(ev[key], row);
  }
  const rows = [...map.values()].map((r) => ({ ...r, right: r.total - r.wrong, rated: r.total >= MIN_RATED }));
  return [...order.flatMap((k) => rows.filter((r) => r.key === k)), ...rows.filter((r) => !order.includes(r.key))];
}

/**
 * Aciertos por persona y por tiempo. `weakest` es la clave con peor porcentaje entre las valoradas
 * (al menos MIN_RATED respuestas) que tienen algún fallo; null si no hay ninguna.
 */
export function conjugationStats(events) {
  const withWeakest = (rows) => {
    const rated = rows.filter((r) => r.rated && r.wrong > 0);
    const worst = rated.reduce((w, r) => (!w || r.wrong / r.total > w.wrong / w.total ? r : w), null);
    return { rows, weakest: worst?.key ?? null };
  };
  return {
    persons: withWeakest(tally(events, 'person', VERB_PERSONS)),
    tenses: withWeakest(tally(events, 'tense', ['present', 'past', 'future', 'imperative'])),
    total: events.length,
  };
}

/**
 * Errores de conjugación sin resolver con tiempo y persona, agrupados por verbo + tiempo + persona,
 * del más repetido al menos (y, a igualdad, el más reciente). Solo verbos que siguen en la biblioteca.
 */
export function weakTargets(mistakes, byId) {
  const map = new Map();
  for (const m of mistakes) {
    if (m.resolved || m.category !== 'conjugacion' || !m.itemId || !m.tense || !m.person) continue;
    const item = byId.get(m.itemId);
    if (!item || item.type !== 'verb') continue;
    const k = `${m.itemId}|${m.tense}|${m.person}`;
    const t = map.get(k) ?? { item, tense: m.tense, person: m.person, count: 0, lastAt: '' };
    t.count += 1;
    if (m.at > t.lastAt) t.lastAt = m.at;
    map.set(k, t);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
}
