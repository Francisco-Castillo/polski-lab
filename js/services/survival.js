// Modo supervivencia: situaciones cotidianas en Polonia. Una situación es un elemento de la biblioteca
// (type "situation"); su contenido llega en paquetes importables, no en el código.
import { normalizeLoose } from './text.js';
import { fromExerciseItem, learnCard, recallExercise, canRecall } from './exercises.js';

export const SURVIVAL_CATEGORIES = [
  'Supermercado', 'Transporte público', 'Estación de tren', 'Restaurante', 'Farmacia',
  'Alquiler de vivienda', 'Conversaciones con vecinos', 'Presentaciones personales', 'Conversaciones cotidianas',
];
export const OTHER_CATEGORY = 'Otras situaciones';

/** Etiqueta con la que se marcan los contenidos redactados sin revisar por una fuente fiable. */
export const DRAFT_TAG = 'borrador-sin-revisar';
export const isDraft = (item) => (item.tags ?? []).includes(DRAFT_TAG);

const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const levelRank = (i) => { const n = LEVEL_ORDER.indexOf(i.level); return n < 0 ? 99 : n; };

/** Título en español de una situación (`data.title_es`, o `es` si lo trae). */
export const titleEs = (item) => item.data?.title_es ?? item.es ?? '';

/** Agrupa las situaciones por categoría, de nivel más básico a más avanzado. Siempre incluye las 9 categorías. */
export function groupSituations(items) {
  const situations = items.filter((i) => i.type === 'situation');
  const byKey = new Map(SURVIVAL_CATEGORIES.map((c) => [normalizeLoose(c), { category: c, situations: [] }]));
  const other = { category: OTHER_CATEGORY, situations: [] };
  for (const s of situations) (byKey.get(normalizeLoose(s.category ?? '')) ?? other).situations.push(s);
  const groups = [...byKey.values(), other];
  for (const g of groups) g.situations.sort((a, b) => levelRank(a) - levelRank(b) || a.pl.localeCompare(b.pl, 'pl'));
  return groups.filter((g) => g.category !== OTHER_CATEGORY || g.situations.length);
}

/** Elementos que una situación referencia: vocabulario y ejercicios (los ids ausentes se informan). */
export function resolveSituation(situation, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const pick = (ids) => {
    const found = []; const missing = [];
    for (const id of ids ?? []) (byId.has(id) ? found : missing).push(byId.get(id) ?? id);
    return { found, missing };
  };
  const related = pick(situation.data?.relatedItemIds);
  const exercises = pick(situation.data?.exerciseItemIds);
  return { related: related.found, relatedMissing: related.missing, exercises: exercises.found, exercisesMissing: exercises.missing };
}

/**
 * Pasos de práctica de una situación: primero el vocabulario pendiente como tarjetas nuevas, luego
 * recuerdo del ya conocido y por último los ejercicios documentados de la situación.
 */
export function situationSteps(situation, items, { rng = Math.random } = {}) {
  const { related, exercises } = resolveSituation(situation, items);
  const steps = [];
  for (const it of related) {
    if (!canRecall(it)) continue;
    if (it.status === 'pending') steps.push({ step: 'new', exercise: learnCard(it) });
    else steps.push({ step: 'situation', exercise: recallExercise(it, rng() < 0.5 ? 'es-pl' : 'pl-es') });
  }
  for (const e of exercises) {
    const ex = fromExerciseItem(e, rng);
    if (ex) steps.push({ step: 'situation', exercise: ex });
  }
  return steps;
}
