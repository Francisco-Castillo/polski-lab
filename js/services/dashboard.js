// Lógica de presentación del dashboard (sin DOM): saludo, resumen de dominio y siguiente práctica recomendada.
import { itemArea } from './knowledge.js';
import { masteryOf } from './mastery.js';
import { cleanName } from './settings.js';

/** «Buenos días / Buenas tardes / Buenas noches» según la hora local, con el nombre si lo hay. */
export function greeting(date = new Date(), name = '') {
  const hour = new Date(date).getHours();
  const base = hour >= 5 && hour < 12 ? 'Buenos días' : hour >= 12 && hour < 21 ? 'Buenas tardes' : 'Buenas noches';
  const who = cleanName(name);
  return who ? `${base}, ${who}` : base;
}

/** Elementos repasables dominados / en aprendizaje (conteos reales, sin porcentajes). */
export function masterySummary(items, reviews) {
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const out = { total: 0, mastered: 0, inProgress: 0, notStarted: 0 };
  for (const item of items) {
    if (!itemArea(item)) continue;
    out.total += 1;
    const level = masteryOf(reviewOf.get(item.id)).level;
    if (level === 'mastered') out.mastered += 1;
    else if (level === 'new') out.notStarted += 1;
    else out.inProgress += 1;
  }
  return out;
}

/**
 * Qué practicar ahora. Reglas, por orden: sesión a medias → errores sin resolver → repasos vencidos →
 * contenido nuevo → práctica de frases → nada (añadir contenido). Devuelve { kind, mode, newCount, title, detail }.
 */
export function recommendNext({ unfinished, stats, items, settings }) {
  if (unfinished) return { kind: 'resume', title: 'Retoma donde lo dejaste', detail: `Vas por ${unfinished.index} de ${unfinished.queue.length}.` };
  if (stats.unresolvedMistakes > 0) {
    const n = stats.unresolvedMistakes;
    return { kind: 'errors', mode: 'errors', title: 'Refuerza tus errores', detail: `${n} ${n === 1 ? 'error' : 'errores'} sin resolver.` };
  }
  if (stats.dueNow > 0) {
    return { kind: 'study', mode: 'study', title: 'Repaso del día', detail: `${stats.dueNow} ${stats.dueNow === 1 ? 'elemento' : 'elementos'} para repasar · unos 10–15 minutos.` };
  }
  const pending = items.filter((i) => i.status === 'pending' && itemArea(i)).length;
  if (pending > 0 && (settings.newItemsPerSession ?? 3) > 0) {
    const n = Math.min(pending, settings.newItemsPerSession ?? 3);
    return { kind: 'new', mode: 'study', newCount: n, title: 'Aprende algo nuevo', detail: `${n} ${n === 1 ? 'elemento nuevo' : 'elementos nuevos'} de tu biblioteca.` };
  }
  if (items.some((i) => i.type === 'phrase' || i.type === 'exercise')) {
    return { kind: 'sentences', mode: 'sentences', title: 'Construye frases', detail: 'Ordena palabras y escribe frases en polaco.' };
  }
  return { kind: 'empty', title: 'Añade contenido', detail: 'Importa lo que aprendiste o escribe tus primeras palabras.' };
}

/** Categorías de error con más pendientes (para la tarjeta de errores). */
export function topMistakeCategories(mistakesByCategory, limit = 2) {
  return Object.entries(mistakesByCategory).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([category]) => category);
}
