// Modo supervivencia: situaciones cotidianas en Polonia. Una situación es un elemento de la biblioteca
// (type "situation"); su contenido llega en paquetes importables, no en el código.
import { normalizeLoose } from './text.js';
import { fromExerciseItem, learnCard, recallExercise, canRecall, shuffle } from './exercises.js';
import { normalizeStrict } from './text.js';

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

// --- Diálogos interactivos ---------------------------------------------------------------
// Se practican con el contenido que ya trae la situación (`data.dialogues`: hablante, polaco, español).
// La app muestra lo que dice la otra persona y la persona responde su turno eligiendo, ordenando o escribiendo.
// Punto de extensión: una conversación libre (p. ej. con IA) sería otro origen de líneas; hoy no existe.

const validLine = (l) => typeof l?.pl === 'string' && l.pl.trim();

/** Hablantes distintos de un diálogo, en orden de aparición. */
export function dialogueSpeakers(dialogue) {
  return [...new Set((dialogue?.lines ?? []).filter(validLine).map((l) => (l.speaker ?? '').trim()).filter(Boolean))];
}

/** Papel por defecto: quien responde primero (el segundo hablante, p. ej. «Klient»). */
export function defaultRole(dialogue) {
  const sp = dialogueSpeakers(dialogue);
  return sp[1] ?? sp[0] ?? null;
}

/**
 * Pasos de un diálogo para un papel: un paso por cada línea de ese papel, con lo anterior como contexto.
 * Líneas de 3 o más palabras se ordenan; las cortas se eligen entre otras líneas de la situación (o se escriben
 * si no hay suficientes). Devuelve [] si el diálogo no tiene al menos dos hablantes.
 */
export function dialogueSteps(situation, dialogueIndex, { role, rng = Math.random } = {}) {
  const dialogues = situation.data?.dialogues ?? [];
  const dl = dialogues[dialogueIndex];
  const speakers = dialogueSpeakers(dl);
  if (speakers.length < 2) return [];
  const me = speakers.includes(role) ? role : defaultRole(dl);
  const lines = dl.lines.filter(validLine);
  const everyLine = dialogues.flatMap((d) => (d.lines ?? []).filter(validLine)).map((l) => l.pl.trim());
  const steps = [];
  lines.forEach((line, i) => {
    if ((line.speaker ?? '').trim() !== me) return;
    const answer = line.pl.trim();
    const context = lines.slice(Math.max(0, i - 3), i).map((l) => ({ speaker: (l.speaker ?? '').trim(), pl: l.pl.trim(), es: l.es ?? null }));
    const base = {
      lang: 'pl', defaultCategory: 'orden', prompt: line.es ?? '', answers: [answer],
      dialogue: { situationId: situation.id, title: dl.title ?? null, role: me, context },
    };
    const words = answer.split(/\s+/);
    if (words.length >= 3) {
      steps.push({ step: 'dialogue', exercise: { ...base, kind: 'order', words: shuffle(words, rng) } });
      return;
    }
    const seen = new Set([normalizeStrict(answer)]);
    const distractors = [];
    for (const t of shuffle(everyLine, rng)) {
      if (distractors.length === 3) break;
      if (seen.has(normalizeStrict(t))) continue;
      seen.add(normalizeStrict(t)); distractors.push(t);
    }
    steps.push({ step: 'dialogue', exercise: distractors.length === 3
      ? { ...base, kind: 'choice', options: shuffle([answer, ...distractors], rng) }
      : { ...base, kind: 'build' } });
  });
  return steps;
}
