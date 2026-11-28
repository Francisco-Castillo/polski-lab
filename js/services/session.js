// Sesiones de estudio: construir la cola, guardar el avance (interrumpible) y registrar respuestas.
// Cada respuesta se guarda en una sola transacción (repaso + estado + error + sesión).
import { buildDueQueue, gradeReview, newReview, nextStatus, RECALL_TYPES } from './srs.js';
import * as ex from './exercises.js';
import { frequentItems, newMistake, resolveOps } from './mistakes.js';

export const MODES = {
  study: 'Sesión de estudio',
  review: 'Repaso',
  errors: 'Práctica de errores',
  sentences: 'Constructor de frases',
};

export const STEP_LABELS = {
  review: 'Repaso',
  retrieval: 'Recuperación',
  errors: 'Errores frecuentes',
  sentences: 'Construcción de frases',
  new: 'Contenido nuevo',
};

const LIMITS = { review: 6, retrieval: 3, errors: 3, sentences: 3 };
const nowIso = (now) => new Date(now ?? Date.now()).toISOString();

async function loadAll(db) {
  const [items, reviews, mistakes] = await Promise.all(['items', 'reviews', 'mistakes'].map((s) => db.getAll(s)));
  return { items, reviews, mistakes, byId: new Map(items.map((i) => [i.id, i])) };
}

const step = (name, exercise) => ({ step: name, exercise });

function reviewSteps({ items, reviews }, { limit, used, now, rng }) {
  return buildDueQueue({ items, reviews, now, limit, exclude: used }).map(({ item }) => {
    used.add(item.id);
    return step('review', ex.recallExercise(item, rng() < 0.5 ? 'es-pl' : 'pl-es'));
  });
}

function retrievalSteps({ items }, { limit, used, rng }) {
  const pool = ex.shuffle(items.filter((i) => i.status === 'learning' && RECALL_TYPES.includes(i.type)
    && ex.canRecall(i) && !used.has(i.id)), rng).slice(0, limit);
  return pool.map((item) => {
    used.add(item.id);
    return step('retrieval', (item.type === 'verb' && ex.fillVerbExercise(item, rng)) || ex.recallExercise(item, 'pl-es'));
  });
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
    else if (m.category === 'conjugacion' && item.type === 'verb') exercise = ex.fillVerbExercise(item, rng);
    else if (m.category === 'orden' && item.type === 'phrase') exercise = ex.orderExercise(item, rng);
    exercise ??= ex.exerciseForItem(item, rng);
    if (!exercise) continue;
    used.add(item.id);
    out.push(step('errors', { ...exercise, itemId: exercise.itemId ?? item.id }));
  }
  return out;
}

function sentenceSteps({ items }, { limit, used, rng }) {
  const learned = items.filter((i) => i.type === 'phrase' && i.status !== 'pending' && ex.canRecall(i) && !used.has(i.id));
  const exercises = items.filter((i) => i.type === 'exercise');
  const candidates = [
    ...exercises.map((i) => ex.fromExerciseItem(i, rng)),
    ...learned.map((i) => ex.orderExercise(i, rng) ?? ex.buildExercise(i)),
  ].filter(Boolean);
  return ex.shuffle(candidates, rng).slice(0, limit).map((e) => step('sentences', e));
}

/** Contenido nuevo: elementos pendientes, los más antiguos primero. */
export function newSteps({ items }, { limit, used }) {
  return items
    .filter((i) => i.status === 'pending' && RECALL_TYPES.includes(i.type) && ex.canRecall(i) && !used.has(i.id))
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .slice(0, limit)
    .map((i) => { used.add(i.id); return step('new', ex.learnCard(i)); });
}

/** Construye la cola de pasos según el modo. No guarda nada. */
export async function buildQueue(db, mode = 'study', { now = new Date(), rng = Math.random, newCount = 0 } = {}) {
  const data = await loadAll(db);
  const used = new Set();
  const o = (limit) => ({ limit, used, now, rng });
  switch (mode) {
    case 'review': return reviewSteps(data, o(15));
    case 'errors': return errorSteps(data, o(10));
    case 'sentences': return sentenceSteps(data, o(8));
    case 'study': return [
      ...reviewSteps(data, o(LIMITS.review)),
      ...errorSteps(data, o(LIMITS.errors)),
      ...retrievalSteps(data, o(LIMITS.retrieval)),
      ...sentenceSteps(data, o(LIMITS.sentences)),
      ...(newCount > 0 ? newSteps(data, o(newCount)) : []),
    ];
    default: throw new Error(`Modo de práctica desconocido: ${mode}`);
  }
}

/** Crea y guarda una sesión. Devuelve null si no hay nada que practicar. */
export async function startSession(db, mode, opts = {}) {
  const queue = await buildQueue(db, mode, opts);
  if (!queue.length) return null;
  const startedAt = nowIso(opts.now);
  const session = {
    id: `ses-${new Date(startedAt).getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode, startedAt, updatedAt: startedAt, queue, index: 0, results: [],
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
export async function submitAnswer(db, session, { result, userAnswer = '', category, now = new Date() }) {
  const current = session.queue[session.index];
  if (!current) throw new Error('La sesión no tiene más pasos.');
  const e = current.exercise;
  const stamp = nowIso(now);
  const ops = [];

  const itemIds = e.kind === 'learn' ? [e.itemId] : (e.itemId ? [e.itemId] : e.itemIds ?? []);
  const reviews = new Map((await db.getAll('reviews')).map((r) => [r.itemId, r]));
  const byId = new Map((await db.getAll('items')).map((i) => [i.id, i]));

  for (const id of itemIds) {
    const item = byId.get(id);
    if (!item) continue;
    const review = gradeReview(reviews.get(id) ?? newReview(id, now), e.kind === 'learn' ? 'good' : result, now);
    ops.push({ store: 'reviews', op: 'put', value: review });
    const status = e.kind === 'learn' ? 'learning' : nextStatus(item.status, review, result);
    if (status !== item.status) ops.push({ store: 'items', op: 'put', value: { ...item, status, updatedAt: stamp } });
  }

  if (e.kind !== 'learn') {
    if (result === 'again') {
      const m = newMistake({
        itemId: itemIds[0], exerciseId: e.exerciseItemId, userAnswer,
        category: category ?? e.defaultCategory ?? 'vocabulario', expected: e.answers[0],
      }, now);
      ops.push({ store: 'mistakes', op: 'put', value: m });
    } else if (current.step === 'errors') {
      const mistakes = await db.getAll('mistakes');
      for (const id of itemIds) ops.push(...resolveOps(mistakes, id));
    }
  }

  const next = {
    ...session, index: session.index + 1, updatedAt: stamp,
    results: [...session.results, { index: session.index, result, itemId: itemIds[0] ?? null, at: stamp }],
  };
  ops.push({ store: 'sessions', op: 'put', value: next });
  await db.batch(ops);
  return next;
}

export function sessionSummary(session) {
  const total = session.results.length;
  const wrong = session.results.filter((r) => r.result === 'again').length;
  return { total, wrong, right: total - wrong, finished: session.index >= session.queue.length };
}
