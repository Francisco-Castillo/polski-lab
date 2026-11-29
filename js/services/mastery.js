// Dominio de cada elemento a partir de su historial de repasos. Funciones puras.
// No hay porcentajes inventados: el nivel sale de reglas explícitas (abajo) sobre datos reales
// (resultados, intervalo, fallos), y siempre se puede mostrar el motivo y los conteos.
import { reviewCounts } from './srs.js';

export const MASTERY_LEVELS = ['new', 'forgotten', 'learning', 'consolidating', 'mastered'];
export const MASTERY_LABELS = {
  new: 'Nuevo', forgotten: 'Olvidado', learning: 'En aprendizaje', consolidating: 'Consolidando', mastered: 'Dominado',
};

/** Reglas, en el orden en que se evalúan (se muestran tal cual en la pantalla del elemento). */
export const MASTERY_RULES = [
  ['new', 'Sin repasos todavía.'],
  ['forgotten', 'El último repaso fue un fallo, o hubo 2 o más fallos en los últimos 5 repasos.'],
  ['mastered', 'Intervalo de 21 días o más y al menos 3 aciertos seguidos.'],
  ['consolidating', '2 o más aciertos seguidos e intervalo menor de 21 días.'],
  ['learning', 'Menos de 2 aciertos seguidos.'],
];

export const MASTERED_INTERVAL_DAYS = 21;

/** Puntos rellenos (de 4) del indicador visual de dominio. Solo representa el nivel calculado; no añade información. */
export const MASTERY_DOTS = 4;
export const masteryFill = (level) => ({ new: 0, forgotten: 1, learning: 2, consolidating: 3, mastered: 4 })[level] ?? 0;

/** Aciertos seguidos al final del historial (hard, good y easy cuentan como acierto). */
export function trailingSuccesses(history = []) {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && history[i].result !== 'again'; i--) n += 1;
  return n;
}

/**
 * Dominio de un elemento. `review` puede ser undefined (nunca repasado).
 * Devuelve { level, label, reason, correct, incorrect, streak, intervalDays, lastAt, dueAt }.
 */
export function masteryOf(review) {
  const hist = review?.history ?? [];
  const { correct, incorrect } = review ? reviewCounts(review) : { correct: 0, incorrect: 0 };
  const streak = trailingSuccesses(hist);
  const interval = review?.intervalDays ?? 0;
  const base = { correct, incorrect, streak, intervalDays: interval, lastAt: review?.lastReviewedAt ?? null, dueAt: review?.dueAt ?? null };

  let level; let reason;
  const recentFails = hist.slice(-5).filter((x) => x.result === 'again').length;
  if (!review || (!hist.length && correct + incorrect === 0)) {
    level = 'new'; reason = 'Aún no lo has repasado.';
  } else if (hist[hist.length - 1]?.result === 'again') {
    level = 'forgotten'; reason = 'Fallaste en el último repaso.';
  } else if (recentFails >= 2) {
    level = 'forgotten'; reason = `${recentFails} fallos en los últimos 5 repasos.`;
  } else if (interval >= MASTERED_INTERVAL_DAYS && streak >= 3) {
    level = 'mastered'; reason = `Intervalo de ${interval} días y ${streak} aciertos seguidos.`;
  } else if (streak >= 2) {
    level = 'consolidating'; reason = `${streak} aciertos seguidos; falta llegar a ${MASTERED_INTERVAL_DAYS} días de intervalo (ahora ${interval}) y 3 aciertos seguidos.`;
  } else {
    level = 'learning'; reason = streak ? '1 acierto seguido; hacen falta al menos 2.' : 'Aún sin aciertos seguidos.';
  }
  return { ...base, level, label: MASTERY_LABELS[level], reason };
}
