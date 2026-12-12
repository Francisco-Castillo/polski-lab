// Sesiones de estudio: construir la cola, guardar el avance (interrumpible) y registrar respuestas.
// Cada respuesta se guarda en una sola transacción (repaso + estado + error + sesión).
import { buildDueQueue, gradeReview, newReview, nextStatus, RECALL_TYPES } from './srs.js';
import * as ex from './exercises.js';
import { transformExercise } from './exercises.js';
import { frequentItems, newMistake, resolveOps, overcomeOps } from './mistakes.js';
import { normalizeLoose } from './text.js';
import { situationSteps, dialogueSteps, defaultRole } from './survival.js';
import { masteryOf, masteryFill } from './mastery.js';
import { weakTargets } from './conjugation.js';
import { polishVoiceReady } from './speech.js';
import { dayKey } from './stats.js';
import { seededRng, interleave, dailyStatus, DAILY_SIZE, QUICK_SIZE } from './daily.js';

export const MODES = {
  daily: 'Reto del día',
  quick: 'Sesión de 5 minutos',
  study: 'Sesión de estudio',
  review: 'Repaso',
  errors: 'Práctica de errores',
  sentences: 'Constructor de frases',
  transform: 'Transformar frases',
  conjugation: 'Práctica de conjugación',
};

export const STEP_LABELS = {
  review: 'Repaso',
  retrieval: 'Recuperación',
  errors: 'Errores frecuentes',
  sentences: 'Construcción de frases',
  new: 'Contenido nuevo',
  match: 'Emparejar',
  listening: 'Escucha',
  retry: 'Otra vez',
  dialogue: 'Diálogo',
  transform: 'Transformación',
  conjugation: 'Conjugación',
  situation: 'Situación',
};

const LIMITS = { review: 6, retrieval: 3, errors: 3, sentences: 3, transform: 8, match: 1 };
const nowIso = (now) => new Date(now ?? Date.now()).toISOString();

async function loadAll(db) {
  const [items, reviews, mistakes] = await Promise.all(['items', 'reviews', 'mistakes'].map((s) => db.getAll(s)));
  return { items, reviews, mistakes, byId: new Map(items.map((i) => [i.id, i])) };
}

const step = (name, exercise) => ({ step: name, exercise });

const levelOf = (reviews, id) => masteryOf(reviews.find((r) => r.itemId === id)).level;

/** Contexto de los ejercicios adaptativos: elementos para distractores y si hay voz para dictados. */
const adaptive = ({ items }, { rng, voice }) => ({ pool: items.filter((i) => RECALL_TYPES.includes(i.type)), rng, voice });

function reviewSteps(data, { limit, used, now, rng, voice }) {
  const { items, reviews, mistakes } = data;
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  return buildDueQueue({ items, reviews, mistakes, now, limit, exclude: used }).map(({ item }) => {
    used.add(item.id);
    return step('review', ex.adaptiveRecall(item, masteryOf(reviewOf.get(item.id)).level, adaptive(data, { rng, voice })));
  });
}

function retrievalSteps(data, { limit, used, rng, voice }) {
  const { items, reviews } = data;
  const pool = ex.shuffle(items.filter((i) => i.status === 'learning' && RECALL_TYPES.includes(i.type)
    && ex.canRecall(i) && !used.has(i.id)), rng).slice(0, limit);
  return pool.map((item) => {
    used.add(item.id);
    return step('retrieval', (item.type === 'verb' && ex.fillVerbExercise(item, rng))
      || ex.adaptiveRecall(item, levelOf(reviews, item.id), adaptive(data, { rng, voice })));
  });
}

/** Un ejercicio de emparejar con vocabulario que aún se está aprendiendo (si hay al menos 4 pares distintos). */
function matchSteps({ items }, { limit, used, rng }) {
  if (limit < 1) return [];
  const pool = items.filter((i) => i.type === 'word' && (i.status === 'learning' || i.status === 'pending') && ex.canRecall(i) && !used.has(i.id));
  const e = ex.matchExercise(pool, rng);
  if (!e) return [];
  e.itemIds.forEach((id) => used.add(id));
  return [step('match', e)];
}

function errorSteps({ mistakes, byId }, { limit, used, rng }) {
  const out = [];
  for (const f of frequentItems(mistakes, 50)) {
    if (out.length >= limit) break;
    const item = byId.get(f.itemId);
    if (!item || used.has(item.id)) continue;
    const m = f.lastMistake;
    let exercise = null;
    if (m.exerciseId && byId.has(m.exerciseId)) exercise = ex.fromExerciseItem(byId.get(m.exerciseId), rng);
    else if (m.category === 'conjugacion' && item.type === 'verb') {
      exercise = (m.tense && m.person && ex.conjugationFillExercise(item, rng, { tense: m.tense, person: m.person })) || ex.fillVerbExercise(item, rng);
    }
    else if (m.category === 'orden' && item.type === 'phrase') exercise = ex.orderExercise(item, rng);
    exercise ??= ex.exerciseForItem(item, rng);
    if (!exercise) continue;
    used.add(item.id);
    out.push(step('errors', { ...exercise, itemId: exercise.itemId ?? item.id }));
  }
  return out;
}

function sentenceSteps({ items, reviews }, { limit, used, rng }) {
  const learned = items.filter((i) => i.type === 'phrase' && i.status !== 'pending' && ex.canRecall(i) && !used.has(i.id));
  const exercises = items.filter((i) => i.type === 'exercise');
  const phrases = items.filter((i) => i.type === 'phrase' && i.pl);
  // Lo que ya se domina se ordena con 1 o 2 palabras de más; lo que se está aprendiendo, sin distractores.
  const withExtra = (i) => (['consolidating', 'mastered'].includes(levelOf(reviews, i.id)) ? 1 + (rng() < 0.4 ? 1 : 0) : 0);
  const candidates = [
    ...exercises.map((i) => ex.fromExerciseItem(i, rng)),
    ...learned.map((i) => ex.orderExercise(i, rng, { distractors: withExtra(i), pool: phrases }) ?? ex.buildExercise(i)),
  ].filter(Boolean);
  return ex.shuffle(candidates, rng).slice(0, limit).map((e) => step('sentences', e));
}

/**
 * Transformaciones sobre contenido ya conocido (en aprendizaje o aprendido): cambio de pronombre,
 * de tiempo y de número a partir de los datos documentados de la biblioteca, más los ejercicios
 * documentados con categoría «transformaciones» (género, preguntas, etc.).
 */
function transformSteps({ items }, { limit, rng }) {
  const known = items.filter((i) => i.status !== 'pending');
  const generated = known.map((i) => transformExercise(i, rng)).filter(Boolean);
  const documented = items
    .filter((i) => i.type === 'exercise' && normalizeLoose(i.category ?? '') === 'transformaciones')
    .map((i) => ({ ...ex.fromExerciseItem(i, rng), transform: 'documented' }))
    .filter((e) => e.answers);
  return ex.shuffle([...generated, ...documented], rng).slice(0, limit).map((e) => step('transform', e));
}

/** Conjugación de lo que se ha fallado: cada error sin resolver con tiempo y persona, del más frecuente al menos. */
function weakSteps({ mistakes, byId }, { limit, rng }) {
  const out = [];
  for (const t of weakTargets(mistakes, byId)) {
    const e = ex.conjugationFillExercise(t.item, rng, { tense: t.tense, person: t.person });
    if (e) out.push(step('errors', e));
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Conjugación: de un verbo concreto (con persona opcional) o, sin `itemId`, de los verbos con tabla
 * que menos domina la persona (en un solo reparto por verbo para no centrarse en uno).
 */
// Cuánto de la práctica de conjugación se hace eligiendo (más fácil) según el dominio del verbo.
const CHOICE_RATE = { new: 0.7, forgotten: 0.7, learning: 0.6, consolidating: 0.3, mastered: 0 };

function conjugationSteps({ items, reviews, mistakes, byId }, { limit, rng }, { itemId, person, tense, withPair, weak } = {}) {
  if (weak) return weakSteps({ mistakes, byId }, { limit, rng });
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const rate = (v) => CHOICE_RATE[masteryOf(reviewOf.get(v.id)).level] ?? 0;
  if (itemId) {
    const item = items.find((i) => i.id === itemId && i.type === 'verb');
    if (!item) return [];
    // Con su par de aspecto (si está en la biblioteca) se mezclan las formas de los dos verbos.
    const other = withPair && item.data?.aspectPair?.itemId ? items.find((i) => i.id === item.data.aspectPair.itemId && i.type === 'verb') : null;
    const exercises = other
      ? ex.conjugationPairExercises(item, other, rng, { count: limit, person, tense, choiceRate: rate(item) })
      : ex.conjugationExercises(item, rng, { count: limit, person, tense, choiceRate: rate(item) });
    return exercises.map((e) => step('conjugation', e));
  }
  const verbs = ex.shuffle(items.filter((i) => i.type === 'verb'), rng)
    .map((v) => ({ v, fill: masteryFill(masteryOf(reviewOf.get(v.id)).level) }))
    .sort((a, b) => a.fill - b.fill).slice(0, 5)
    .map(({ v }) => ex.conjugationExercises(v, rng, { count: 3, choiceRate: rate(v) }))
    .filter((pack) => pack.length);
  const out = [];
  for (let round = 0; round < 3; round++) for (const pack of verbs) if (pack[round]) out.push(pack[round]);
  return out.slice(0, limit).map((e) => step('conjugation', e));
}

/** Contenido nuevo: elementos pendientes, los más antiguos primero. */
export const RETRY_GAP = 3; // pasos que se esperan antes de reintentar un fallo

export function newSteps({ items }, { limit, used }) {
  return items
    .filter((i) => i.status === 'pending' && RECALL_TYPES.includes(i.type) && ex.canRecall(i) && !used.has(i.id))
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .slice(0, limit)
    .map((i) => { used.add(i.id); return step('new', ex.learnCard(i)); });
}

/** Un dictado con una palabra que ya se estudia (solo si hay voz polaca; si no, no hay paso). */
function listeningSteps({ items }, { limit, used, rng, voice }) {
  if (!voice || limit < 1) return [];
  const pool = ex.shuffle(items.filter((i) => RECALL_TYPES.includes(i.type) && i.type !== 'situation' && i.status !== 'pending' && ex.canRecall(i) && !used.has(i.id)), rng);
  for (const item of pool) {
    const e = ex.dictationExercise(item);
    if (e) { used.add(item.id); return [step('listening', e)]; }
  }
  return [];
}

/** Sesión breve: unos 8 pasos mezclando repaso, errores, frases y conjugación (con tope duro). */
function quickSteps(data, o) {
  const steps = interleave([reviewSteps(data, o(4)), errorSteps(data, o(2)), retrievalSteps(data, o(2)),
    sentenceSteps(data, o(1)), conjugationSteps(data, o(1), {})]).slice(0, QUICK_SIZE);
  return steps.length ? steps : newSteps(data, o(3));
}

/** Reto del día: 5 preguntas, una de cada tipo cuando hay datos, siempre las mismas para la misma fecha. */
function dailySteps(data, o) {
  const steps = interleave([reviewSteps(data, o(2)), errorSteps(data, o(1)), conjugationSteps(data, o(1), {}),
    listeningSteps(data, o(1)), sentenceSteps(data, o(1))]).slice(0, DAILY_SIZE);
  if (steps.length < DAILY_SIZE) steps.push(...interleave([retrievalSteps(data, o(DAILY_SIZE)), reviewSteps(data, o(DAILY_SIZE))]).slice(0, DAILY_SIZE - steps.length));
  return steps.length ? steps : newSteps(data, o(3));
}

/** Construye la cola de pasos según el modo. No guarda nada. */
export async function buildQueue(db, mode = 'study', { now = new Date(), rng = Math.random, newCount = 0, itemId, person, weak, quick = false, voice = false, tense, withPair = false } = {}) {
  const data = await loadAll(db);
  const used = new Set();
  const o = (limit) => ({ limit, used, now, rng, voice });
  switch (mode) {
    case 'quick': return quickSteps(data, o);
    case 'daily': { const drng = seededRng(dayKey(now)); return dailySteps(data, (limit) => ({ limit, used, now, rng: drng, voice })); }
    case 'review': return reviewSteps(data, o(15));
    case 'errors': return errorSteps(data, o(10));
    case 'sentences': return sentenceSteps(data, o(8));
    case 'transform': return transformSteps(data, o(LIMITS.transform));
    case 'conjugation': return conjugationSteps(data, o(quick ? 5 : itemId ? 8 : 10), { itemId, person, tense, withPair, weak });
    case 'study': {
      // Con 5 o más errores abiertos se da más sitio a la práctica de errores (5+ → +1, 10+ → +2) y se genera
      // primero, para que esos elementos reciban su ejercicio específico en vez de un repaso genérico. El orden
      // de la sesión no cambia (repaso, errores, recuperación, frases, nuevo).
      const open = data.mistakes.filter((m) => !m.resolved).length;
      const extra = open >= 10 ? 2 : open >= 5 ? 1 : 0;
      const errorsFirst = extra ? errorSteps(data, o(LIMITS.errors + extra)) : null;
      const review = reviewSteps(data, o(LIMITS.review - extra));
      return [
        ...review,
        ...(errorsFirst ?? errorSteps(data, o(LIMITS.errors))),
        ...retrievalSteps(data, o(LIMITS.retrieval)),
        ...matchSteps(data, o(LIMITS.match)),
        ...sentenceSteps(data, o(LIMITS.sentences)),
        ...(newCount > 0 ? newSteps(data, o(newCount)) : []),
      ];
    }
    default: throw new Error(`Modo de práctica desconocido: ${mode}`);
  }
}

/** Nombre de un modo de sesión (incluye el de situaciones, que no está en la lista de modos elegibles). */
export const modeLabel = (mode) => (mode === 'situation' ? 'Práctica de una situación' : mode === 'dialogue' ? 'Diálogo' : mode === 'listen' ? 'Escuchar y elegir' : MODES[mode] ?? 'Sesión');

/** Sesión de práctica de una situación del modo supervivencia. Devuelve null si no hay nada que practicar. */
export async function startSituationSession(db, situationId, { now, rng = Math.random } = {}) {
  const situation = await db.get('items', situationId);
  if (!situation) return null;
  const queue = situationSteps(situation, await db.getAll('items'), { rng });
  if (!queue.length) return null;
  const startedAt = nowIso(now);
  const session = {
    id: `ses-${new Date(startedAt).getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode: 'situation', situationId, startedAt, updatedAt: startedAt, queue, index: 0, results: [],
  };
  await db.put('sessions', session);
  return session;
}

/** Sesión de un diálogo de una situación en un papel (por defecto, quien responde primero). Null si no se puede practicar. */
export async function startDialogueSession(db, situationId, dialogueIndex, { role, now, rng = Math.random } = {}) {
  const situation = await db.get('items', situationId);
  const dl = situation?.data?.dialogues?.[dialogueIndex];
  if (!dl) return null;
  const me = role ?? defaultRole(dl);
  const queue = dialogueSteps(situation, dialogueIndex, { role: me, rng });
  if (!queue.length) return null;
  const startedAt = nowIso(now);
  const session = {
    id: `ses-${new Date(startedAt).getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode: 'dialogue', situationId, dialogueIndex, role: me, startedAt, updatedAt: startedAt, queue, index: 0, results: [],
  };
  await db.put('sessions', session);
  return session;
}

/**
 * Registra (o actualiza) una ronda de «Escuchar y elegir» como sesión ya terminada, para que sus
 * aciertos y fallos cuenten en el mapa de conocimientos y en los objetivos. No toca los repasos.
 * `answers`: [{ question: { itemId, audio, answer }, chosen, at }] en orden.
 */
export async function saveListenSession(db, id, answers, { startedAt }) {
  const last = answers[answers.length - 1]?.at ?? startedAt;
  const session = {
    id, mode: 'listen', startedAt, updatedAt: last, finishedAt: last, index: answers.length,
    queue: answers.map((a) => ({ step: 'listen', exercise: { kind: 'listen', itemId: a.question.itemId, prompt: a.question.audio, answers: [a.question.answer] } })),
    results: answers.map((a, i) => ({ index: i, result: a.chosen === a.question.answer ? 'good' : 'again', itemId: a.question.itemId, at: a.at })),
  };
  await db.put('sessions', session);
  return session;
}

/** Crea y guarda una sesión. Devuelve null si no hay nada que practicar. */
export async function startSession(db, mode, opts = {}) {
  if (mode === 'daily') {
    const today = dailyStatus(await db.getAll('sessions'), opts.now);
    if (today.state === 'doing') return today.session; // el reto de hoy se retoma, no se duplica
    if (today.state === 'done') return null;
  }
  const queue = await buildQueue(db, mode, { voice: polishVoiceReady(), ...opts });
  if (!queue.length) return null;
  const startedAt = nowIso(opts.now);
  const session = {
    id: `ses-${new Date(startedAt).getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode, startedAt, updatedAt: startedAt, queue, index: 0, results: [],
    ...(mode === 'daily' ? { dayKey: dayKey(opts.now ?? new Date()) } : {}),
  };
  await db.put('sessions', session);
  return session;
}

/** Sesión sin terminar más reciente (para retomarla). */
export async function getUnfinishedSession(db) {
  const all = await db.getAll('sessions');
  return all.filter((s) => !s.finishedAt && s.queue).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

export async function finishSession(db, session, now) {
  const done = { ...session, finishedAt: nowIso(now), updatedAt: nowIso(now) };
  await db.put('sessions', done);
  return done;
}

/** Descarta una sesión sin terminar (el avance ya quedó registrado en los repasos). */
export async function abandonSession(db, session, now) {
  return finishSession(db, { ...session, abandoned: true }, now);
}

/** Añade contenido nuevo al final de una sesión (paso opcional). Devuelve la sesión o null si no hay. */
export async function addNewToSession(db, session, count = 3, now) {
  const data = await loadAll(db);
  const used = new Set(session.queue.map((q) => q.exercise.itemId).filter(Boolean));
  const added = newSteps(data, { limit: count, used });
  if (!added.length) return null;
  const next = { ...session, queue: [...session.queue, ...added], finishedAt: undefined, updatedAt: nowIso(now) };
  delete next.finishedAt;
  await db.put('sessions', next);
  return next;
}

/**
 * Registra la respuesta del paso actual y avanza.
 * result: again | hard | good | easy. En "again" se guarda el error con la categoría elegida.
 */
export async function submitAnswer(db, session, { result, userAnswer = '', category, detection, now = new Date() }) {
  const current = session.queue[session.index];
  if (!current) throw new Error('La sesión no tiene más pasos.');
  const e = current.exercise;
  const stamp = nowIso(now);
  const ops = [];

  const itemIds = e.kind === 'learn' ? [e.itemId] : (e.itemId ? [e.itemId] : e.itemIds ?? []);

  // Un reintento (paso «Otra vez») es solo práctica: no cambia el repaso ni crea errores ni cuenta en el mapa.
  // Un turno de diálogo tampoco toca repasos ni crea errores (no es un elemento de la biblioteca), pero sí cuenta
  // como respuesta en el mapa y en la actividad.
  if (current.retry || e.dialogue) {
    const done = {
      ...session, index: session.index + 1, updatedAt: stamp,
      results: [...session.results, { index: session.index, result, itemId: itemIds[0] ?? null, at: stamp, ...(current.retry ? { retry: true } : {}) }],
    };
    await db.put('sessions', done);
    return done;
  }
  const reviews = new Map((await db.getAll('reviews')).map((r) => [r.itemId, r]));
  const byId = new Map((await db.getAll('items')).map((i) => [i.id, i]));
  const newReviews = new Map();

  for (const id of itemIds) {
    const item = byId.get(id);
    if (!item) continue;
    const review = gradeReview(reviews.get(id) ?? newReview(id, now), e.kind === 'learn' ? 'good' : result, now);
    newReviews.set(id, review);
    ops.push({ store: 'reviews', op: 'put', value: review });
    const status = e.kind === 'learn' ? 'learning' : nextStatus(item.status, review, result);
    if (status !== item.status) ops.push({ store: 'items', op: 'put', value: { ...item, status, updatedAt: stamp } });
  }

  if (e.kind !== 'learn') {
    if (result === 'again') {
      const m = newMistake({
        itemId: itemIds[0], exerciseId: e.exerciseItemId, userAnswer, detection, exerciseKind: e.kind,
        tense: e.tense, person: e.person,
        category: category ?? e.defaultCategory ?? 'vocabulario', expected: e.answers[0],
      }, now);
      ops.push({ store: 'mistakes', op: 'put', value: m });
    } else {
      // Resolver (práctica de errores) y dar por superado (3 aciertos seguidos) pueden tocar el mismo
      // error: se combinan para escribir cada uno una sola vez.
      const mistakes = await db.getAll('mistakes');
      const changed = new Map();
      const collect = (list) => { for (const o of list) changed.set(o.value.id, { ...(changed.get(o.value.id) ?? o.value), ...o.value }); };
      if (current.step === 'errors') for (const id of itemIds) collect(resolveOps(mistakes, id));
      for (const [id, review] of newReviews) collect(overcomeOps(mistakes, id, review, stamp));
      for (const value of changed.values()) ops.push({ store: 'mistakes', op: 'put', value });
    }
  }

  const next = {
    ...session, index: session.index + 1, updatedAt: stamp,
    results: [...session.results, { index: session.index, result, itemId: itemIds[0] ?? null, at: stamp }],
  };
  // Un fallo se reintenta unos pasos más tarde (una sola vez por elemento y sesión), siempre después del paso actual.
  const retryTarget = (q) => q.exercise.itemId ?? q.exercise.itemIds?.[0];
  if (result === 'again' && e.kind !== 'learn' && e.kind !== 'match' && itemIds[0]
    && !session.queue.some((q) => q.retry && retryTarget(q) === itemIds[0])) {
    const item = byId.get(itemIds[0]);
    const exercise = ex.retryExercise(e, item, [...byId.values()].filter((i) => RECALL_TYPES.includes(i.type)));
    const at = Math.min(session.index + 1 + RETRY_GAP, session.queue.length);
    next.queue = [...session.queue.slice(0, at), { step: 'retry', retry: true, exercise }, ...session.queue.slice(at)];
  }
  ops.push({ store: 'sessions', op: 'put', value: next });
  await db.batch(ops);
  return next;
}

export function sessionSummary(session) {
  const results = session.results.filter((r) => !r.retry);
  const total = results.length;
  const wrong = results.filter((r) => r.result === 'again').length;
  return { total, wrong, right: total - wrong, finished: session.index >= session.queue.length };
}
