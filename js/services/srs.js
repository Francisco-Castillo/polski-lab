// Repetición espaciada (SM-2 simplificado). Funciones puras, sin DOM ni almacenamiento.
const DAY = 24 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const HISTORY_MAX = 50;
const MAX_INTERVAL_DAYS = 365;

export const RECALL_TYPES = ['word', 'phrase', 'verb', 'situation'];

export function newReview(itemId, now = new Date()) {
  return {
    itemId,
    ease: 2.5,
    intervalDays: 0,
    dueAt: new Date(now).toISOString(),
    repetitions: 0,
    lapses: 0,
    lastReviewedAt: null,
    history: [],
  };
}

/**
 * Aciertos y fallos acumulados. Los repasos creados antes de existir los contadores se completan
 * desde `history` (que solo guarda los últimos 50 resultados: en repasos muy largos es una aproximación).
 */
export function reviewCounts(review) {
  const hist = review.history ?? [];
  return {
    correct: review.correctCount ?? hist.filter((x) => x.result !== 'again').length,
    incorrect: review.incorrectCount ?? hist.filter((x) => x.result === 'again').length,
  };
}

/** Devuelve el repaso actualizado según la autoevaluación: again | hard | good | easy. */
export function gradeReview(review, result, now = new Date()) {
  const t = new Date(now).getTime();
  let ease = review.ease ?? 2.5;
  let reps = review.repetitions ?? 0;
  let interval = review.intervalDays ?? 0;
  let lapses = review.lapses ?? 0;

  switch (result) {
    case 'again':
      lapses += 1; reps = 0; interval = 0; ease = Math.max(1.3, ease - 0.2);
      break;
    case 'hard':
      reps += 1; interval = Math.max(1, Math.round(interval * 1.2)); ease = Math.max(1.3, ease - 0.15);
      break;
    case 'good':
      reps += 1;
      interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.max(interval + 1, Math.round(interval * ease));
      break;
    case 'easy':
      reps += 1;
      interval = reps === 1 ? 3 : Math.max(interval + 2, Math.round(Math.max(interval, 1) * ease * 1.3));
      ease += 0.15;
      break;
    default:
      throw new Error(`Resultado de repaso desconocido: ${result}`);
  }

  interval = Math.min(interval, MAX_INTERVAL_DAYS);
  const at = new Date(t).toISOString();
  const counts = reviewCounts(review);
  return {
    ...review,
    correctCount: counts.correct + (result === 'again' ? 0 : 1),
    incorrectCount: counts.incorrect + (result === 'again' ? 1 : 0),
    ease: Math.round(ease * 100) / 100,
    intervalDays: interval,
    repetitions: reps,
    lapses,
    dueAt: new Date(interval > 0 ? t + interval * DAY : t + RETRY_MS).toISOString(),
    lastReviewedAt: at,
    history: [...(review.history ?? []), { at, result }].slice(-HISTORY_MAX),
  };
}

export const isDue = (review, now = new Date()) => new Date(review.dueAt).getTime() <= new Date(now).getTime();

/** Prioridad: olvidado/fallado > con errores sin resolver > vencido hace tiempo > aún no dominado. */
export function priority(review, item, now = new Date(), activeMistakes = 0) {
  const overdueDays = Math.max(0, (new Date(now).getTime() - new Date(review.dueAt).getTime()) / DAY);
  const last = review.history?.[review.history.length - 1]?.result;
  return Math.min(overdueDays, 30)
    + (review.lapses ?? 0) * 2
    + (last === 'again' ? 6 : last === 'hard' ? 2 : 0)
    + Math.min(activeMistakes, 5) // errores frecuentes sin resolver
    + (item.status === 'learning' ? 2 : 0)
    + ((review.repetitions ?? 0) < 2 ? 1 : 0);
}

/**
 * Elementos para repasar ahora, ordenados por prioridad (no por antigüedad), con tope.
 * Solo entran elementos en aprendizaje o aprendidos; sin repaso previo se consideran vencidos.
 */
export function buildDueQueue({ items, reviews, now = new Date(), limit = 15, exclude = new Set(), mistakes = [] }) {
  const active = new Map();
  for (const m of mistakes) if (m.itemId && !m.resolved) active.set(m.itemId, (active.get(m.itemId) ?? 0) + 1);
  const byItem = new Map(reviews.map((r) => [r.itemId, r]));
  return items
    .filter((i) => RECALL_TYPES.includes(i.type) && (i.status === 'learning' || i.status === 'learned')
      && i.pl && i.es && !exclude.has(i.id))
    .map((item) => ({ item, review: byItem.get(item.id) ?? newReview(item.id, now) }))
    .filter(({ review }) => isDue(review, now))
    .map((e) => ({ ...e, score: priority(e.review, e.item, now, active.get(e.item.id) ?? 0) }))
    .sort((a, b) => b.score - a.score || a.review.dueAt.localeCompare(b.review.dueAt))
    .slice(0, limit);
}

/** Estado sugerido tras un repaso: aprendido a partir de 21 días de intervalo; fallar baja a "en aprendizaje". */
export function nextStatus(current, review, result) {
  if (result === 'again') return 'learning';
  if (review.intervalDays >= 21) return 'learned';
  return current === 'pending' ? 'learning' : current;
}
