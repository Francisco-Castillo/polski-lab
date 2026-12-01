// Reto del día: 5 preguntas fijadas por la fecha local. Sin rachas ni castigos: si un día no se hace, no pasa nada.
// El reto es una sesión normal (mode "daily") con su `dayKey`; no hay almacén nuevo ni dato propio.
import { dayKey } from './stats.js';

export const DAILY_SIZE = 5;
export const QUICK_SIZE = 8;

/** Generador pseudoaleatorio determinista (mulberry32) a partir de un texto: la misma fecha da el mismo reto. */
export function seededRng(text) {
  let h = 1779033703;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 3432918353) << 13 | h >>> 19;
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** Reparte los elementos de varias listas por turnos (uno de cada una) para mezclar tipos de ejercicio. */
export function interleave(lists) {
  const out = [];
  for (let i = 0; Math.max(0, ...lists.map((l) => l.length)) > i; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/**
 * Estado del reto de hoy: 'todo' (sin empezar), 'doing' (a medias) o 'done' (terminado).
 * Una sesión descartada no cuenta: se puede volver a intentar.
 */
export function dailyStatus(sessions, now = new Date()) {
  const key = dayKey(now);
  const today = sessions.filter((s) => s.mode === 'daily' && s.dayKey === key && !s.abandoned)
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  const finished = today.find((s) => s.finishedAt);
  if (finished) return { state: 'done', session: finished, dayKey: key };
  const open = today.find((s) => s.queue);
  return open ? { state: 'doing', session: open, dayKey: key } : { state: 'todo', session: null, dayKey: key };
}
