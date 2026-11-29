// Etapa 3: dominio por elemento, errores enriquecidos, superados, temas débiles y transformaciones.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { validateEnvelope } from '../js/data/validate.js';
import { gradeReview, newReview, reviewCounts, priority, buildDueQueue } from '../js/services/srs.js';
import { masteryOf, trailingSuccesses, MASTERY_LEVELS, MASTERY_RULES } from '../js/services/mastery.js';
import { checkAnswer, detectionOf } from '../js/services/answers.js';
import * as M from '../js/services/mistakes.js';
import * as ex from '../js/services/exercises.js';
import * as session from '../js/services/session.js';
import * as items from '../js/services/items.js';
import * as exporter from '../js/services/exporter.js';
import * as importer from '../js/services/importer.js';

const rngOf = (seed = 5) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const hist = (...results) => results.map((result, i) => ({ at: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`, result }));
const T = (s) => new Date(s);

// --- Dominio ---
test('dominio: aciertos seguidos al final del historial (difícil, bien y fácil cuentan; fallo corta)', () => {
  assertEqual(trailingSuccesses([]), 0);
  assertEqual(trailingSuccesses(hist('good', 'again', 'hard', 'easy')), 2);
  assertEqual(trailingSuccesses(hist('good', 'again')), 0);
});

test('dominio: cada nivel responde a su regla documentada', () => {
  const level = (history, intervalDays = 0, extra = {}) => masteryOf({ history, intervalDays, ...extra }).level;
  assertEqual(masteryOf(undefined).level, 'new');
  assertEqual(masteryOf({ history: [] }).level, 'new');
  assertEqual(level(hist('good', 'again')), 'forgotten');
  assertEqual(level(hist('again', 'good', 'again', 'good', 'good'), 3), 'forgotten', '2 fallos en los últimos 5:');
  assertEqual(level(hist('again', 'good', 'good'), 3), 'consolidating');
  assertEqual(level(hist('good'), 1), 'learning');
  assertEqual(level(hist('again', 'good'), 1), 'learning');
  assertEqual(level(hist('good', 'good', 'good'), 21), 'mastered');
  assertEqual(level(hist('good', 'good', 'good'), 20), 'consolidating', 'falta intervalo:');
  assertEqual(level(hist('good', 'good'), 30), 'consolidating', 'faltan aciertos seguidos:');
  assertEqual(level(hist('again', 'good', 'good', 'good', 'good', 'good'), 30), 'mastered', 'un fallo antiguo no impide dominarlo:');
});

test('dominio: el motivo y los conteos salen de datos reales; todas las reglas están documentadas', () => {
  const m = masteryOf({ history: hist('again', 'good', 'good', 'good'), intervalDays: 25, lastReviewedAt: 'x', dueAt: 'y' });
  assertEqual([m.level, m.correct, m.incorrect, m.streak, m.intervalDays], ['mastered', 3, 1, 3, 25]);
  assert(m.reason.includes('25') && m.reason.includes('3'));
  assertEqual(MASTERY_RULES.map(([k]) => k).sort(), [...MASTERY_LEVELS].sort());
  assertEqual(masteryOf(undefined).correct, 0);
});

test('repaso: contadores de aciertos y fallos acumulados (también más allá de los 50 del historial)', () => {
  let r = newReview('a', T('2026-11-01'));
  for (let i = 0; i < 60; i++) r = gradeReview(r, i % 4 === 0 ? 'again' : 'good', T(`2026-11-${String((i % 28) + 1).padStart(2, '0')}`));
  assertEqual(r.history.length, 50);
  assertEqual([r.correctCount, r.incorrectCount], [45, 15]);
  assertEqual(reviewCounts(r), { correct: 45, incorrect: 15 });
});

test('repaso: un repaso anterior sin contadores se completa desde su historial', () => {
  const old = { itemId: 'a', ease: 2.5, intervalDays: 3, history: hist('good', 'again', 'good') };
  assertEqual(reviewCounts(old), { correct: 2, incorrect: 1 });
  const next = gradeReview(old, 'good', T('2026-12-01'));
  assertEqual([next.correctCount, next.incorrectCount], [3, 1]);
});

test('prioridad: los errores sin resolver suben la prioridad de un elemento vencido', () => {
  const now = T('2026-12-01');
  const mk = (id) => ({ id, type: 'word', pl: id, es: id, status: 'learning' });
  const reviews = ['a', 'b'].map((id) => ({ ...newReview(id, T('2026-11-20')), dueAt: '2026-11-30T00:00:00.000Z' }));
  const base = buildDueQueue({ items: [mk('a'), mk('b')], reviews, now });
  const boosted = buildDueQueue({ items: [mk('a'), mk('b')], reviews, now, mistakes: [{ itemId: 'b', resolved: false }, { itemId: 'b', resolved: false }, { itemId: 'a', resolved: true }] });
  assertEqual(boosted[0].item.id, 'b');
  assert(boosted[0].score > base.find((x) => x.item.id === 'b').score);
  assertEqual(priority(reviews[0], mk('a'), now), priority(reviews[0], mk('a'), now, 0));
});

// --- Errores enriquecidos ---
test('detección: usuario > regla > esperado; nunca se afirma verificación gramatical', () => {
  assertEqual(detectionOf(checkAnswer('mam kotu', ['Mam kota.'])), 'rule', 'una letra de diferencia:');
  assertEqual(detectionOf(checkAnswer('kota mam', ['Mam kota'])), 'rule');
  assertEqual(detectionOf(checkAnswer('woda', ['Mam kota'])), 'expected');
  assertEqual(detectionOf({ skipped: true }), 'expected');
  assertEqual(detectionOf(checkAnswer('woda', ['Mam kota']), { suggested: 'vocabulario', chosen: 'genero' }), 'user');
  assertEqual(detectionOf(checkAnswer('woda', ['Mam kota']), { suggested: 'vocabulario', chosen: 'vocabulario' }), 'expected');
});

const mistakeEnv = (mistakes) => ({ format: 'polski-lab', schemaVersion: 2, items: [], mistakes });
const base = { id: 'e1', category: 'genero', userAnswer: 'a', expected: 'b', at: '2026-11-01T00:00:00Z' };

test('errores: campos nuevos opcionales, validados, y los repasos antiguos siguen siendo válidos', () => {
  assertEqual(validateEnvelope(mistakeEnv([base])).errors, []);
  assertEqual(validateEnvelope(mistakeEnv([{ ...base, explanation: 'x', detection: 'rule', exerciseKind: 'fill', journalId: 'd1', overcomeAt: '2026-11-05T00:00:00Z' }])).errors, []);
  const p = validateEnvelope(mistakeEnv([{ ...base, detection: 'magia', overcomeAt: 'ayer', explanation: 7 }])).errors.map((e) => e.path);
  for (const k of ['detection', 'overcomeAt', 'explanation']) assert(p.includes(`mistakes[0].${k}`), k);
  const r = validateEnvelope({ ...mistakeEnv([]), reviews: [{ itemId: 'a', repetitions: 1 }, { itemId: 'b', correctCount: -1, incorrectCount: 1.5 }] });
  assertEqual(r.errors.map((e) => e.path).sort(), ['reviews[1].correctCount', 'reviews[1].incorrectCount']);
});

test('errores: newMistake guarda explicación, detección y tipo de ejercicio solo si existen', () => {
  const m = M.newMistake({ itemId: 'x', category: 'orden', userAnswer: 'q', expected: 'w', detection: 'rule', exerciseKind: 'order', explanation: 'porque sí' });
  assertEqual([m.detection, m.exerciseKind, m.explanation], ['rule', 'order', 'porque sí']);
  const plain = M.newMistake({ itemId: 'x', category: 'orden', userAnswer: 'q', expected: 'w' });
  assert(!('detection' in plain) && !('explanation' in plain) && !('exerciseKind' in plain));
});

test('errores: el backup conserva los campos nuevos (ida y vuelta)', async () => {
  const db = await freshDb();
  await db.put('mistakes', { ...base, explanation: 'ojo', detection: 'user', overcomeAt: '2026-11-09T00:00:00Z', campoFuturo: 1 });
  await db.put('items', { id: 'a', type: 'word', pl: 'a', es: 'b' });
  await db.put('reviews', { itemId: 'a', correctCount: 4, incorrectCount: 1, repetitions: 2 });
  const file = JSON.parse(exporter.serialize(await exporter.exportBackup(db)));
  const other = await freshDb();
  const plan = await importer.analyzeImport(other, JSON.stringify(file));
  assertEqual(plan.validation.errors, []);
  await importer.restoreReplace(other, plan);
  const m = await other.get('mistakes', 'e1');
  assertEqual([m.explanation, m.detection, m.overcomeAt, m.campoFuturo], ['ojo', 'user', '2026-11-09T00:00:00Z', 1]);
  assertEqual((await other.get('reviews', 'a')).correctCount, 4);
  db.close(); other.close();
});

// --- Superados ---
test('superados: 3 aciertos seguidos posteriores al error lo superan (y resuelven); menos o anteriores, no', () => {
  const m = { id: 'e', itemId: 'a', category: 'orden', userAnswer: '', expected: '', at: '2026-11-04T00:00:00.000Z' };
  const rev = (h) => ({ itemId: 'a', history: h });
  const ops = (h) => M.overcomeOps([m], 'a', rev(h), '2026-11-20T00:00:00.000Z');
  assertEqual(ops(hist('good', 'again', 'good', 'good')).length, 0, 'solo 2:');
  assertEqual(ops(hist('good', 'good', 'good')).length, 0, 'aciertos anteriores al error no cuentan:');
  const done = ops(hist('again', 'good', 'good', 'good', 'good', 'good', 'good'));
  assertEqual(done.length, 1);
  assertEqual([done[0].value.resolved, done[0].value.overcomeAt], [true, '2026-11-20T00:00:00.000Z']);
  assertEqual(M.overcomeOps([{ ...m, overcomeAt: 'x' }], 'a', rev(hist('good', 'good', 'good', 'good', 'good', 'good')), 's').length, 0, 'no se repite:');
  assertEqual(M.OVERCOME_STREAK, 3);
});

test('superados: en una sesión real, 3 aciertos seguidos superan el error y fallar de nuevo crea otro', async () => {
  const db = await freshDb();
  await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato', status: 'learning' });
  await db.put('mistakes', { ...base, id: 'viejo', itemId: 'word-kot', category: 'vocabulario', at: '2026-11-01T00:00:00.000Z' });
  const ask = { step: 'review', exercise: { kind: 'translate', itemId: 'word-kot', lang: 'pl', prompt: 'gato', answers: ['kot'], defaultCategory: 'vocabulario' } };
  let s = { id: 's1', startedAt: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', index: 0, results: [], queue: [ask, ask, ask, ask, ask] };
  for (let n = 0; n < 2; n++) s = await session.submitAnswer(db, s, { result: 'good', now: T(`2026-11-1${n}T10:00:00Z`) });
  assertEqual((await db.get('mistakes', 'viejo')).overcomeAt, undefined, 'con 2 aciertos aún no:');
  s = await session.submitAnswer(db, s, { result: 'good', now: T('2026-11-12T10:00:00Z') });
  const m = await db.get('mistakes', 'viejo');
  assertEqual([m.resolved, Boolean(m.overcomeAt)], [true, true]);
  s = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'kott', category: 'ortografia', detection: 'rule', now: T('2026-11-13T10:00:00Z') });
  const all = await M.listMistakes(db);
  assertEqual(all.length, 2);
  const fresh = all.find((x) => x.id !== 'viejo');
  assertEqual([fresh.detection, fresh.exerciseKind, fresh.resolved, fresh.overcomeAt], ['rule', 'translate', false, undefined]);
  assertEqual((await db.get('mistakes', 'viejo')).overcomeAt !== undefined, true, 'el superado sigue superado:');
  const r = await db.get('reviews', 'word-kot');
  assertEqual([r.correctCount, r.incorrectCount], [3, 1]);
  db.close();
});

test('superados: la práctica de errores resuelve y supera a la vez sin perder ninguna marca', async () => {
  const db = await freshDb();
  await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato', status: 'learning' });
  await db.put('mistakes', { ...base, id: 'm', itemId: 'word-kot', at: '2026-11-01T00:00:00.000Z' });
  await db.put('reviews', { itemId: 'word-kot', ease: 2.5, intervalDays: 1, repetitions: 2, lapses: 1, dueAt: '2026-11-02T00:00:00Z',
    history: hist('again', 'good', 'good').map((x) => ({ ...x, at: x.at.replace('2026-11-0', '2026-11-1') })) });
  const step = { step: 'errors', exercise: { kind: 'translate', itemId: 'word-kot', lang: 'pl', prompt: 'gato', answers: ['kot'] } };
  await session.submitAnswer(db, { id: 's', startedAt: 'x', updatedAt: 'x', index: 0, results: [], queue: [step] }, { result: 'good', now: T('2026-11-20T10:00:00Z') });
  const m = await db.get('mistakes', 'm');
  assertEqual([m.resolved, Boolean(m.overcomeAt)], [true, true]);
  db.close();
});

// --- Temas débiles y evolución ---
test('temas débiles: ordenados por errores sin resolver, con tendencia de 14 días y solo los que tienen pendientes', () => {
  const now = T('2026-12-01T12:00:00Z');
  const day = (n) => new Date(now.getTime() - n * 86400000).toISOString();
  const mk = (category, ageDays, resolved = false) => ({ id: `${category}${ageDays}${Math.random()}`, category, at: day(ageDays), resolved });
  const list = [mk('genero', 1), mk('genero', 2), mk('genero', 20), mk('orden', 3), mk('casos', 5, true), mk('numero', 20), mk('numero', 21), mk('numero', 3)];
  const weak = M.weakTopics(list, { now });
  assertEqual(weak.map((w) => w.category), ['genero', 'numero', 'orden']);
  assertEqual(weak.map((w) => w.trend), ['up', 'down', 'up']);
  assertEqual(weak[0], { category: 'genero', active: 3, recent: 2, previous: 1, trend: 'up' });
});

test('evolución: errores registrados y superados por semana (últimas 6, la más antigua primero)', () => {
  const now = T('2026-12-02T12:00:00'); // miércoles; semana del lunes 30-nov
  const evo = M.evolution([
    { at: T('2026-12-01T09:00:00').toISOString(), overcomeAt: T('2026-12-02T09:00:00').toISOString() },
    { at: T('2026-11-25T09:00:00').toISOString() },
    { at: T('2026-11-26T09:00:00').toISOString() },
    { at: T('2026-09-01T09:00:00').toISOString() },
  ], { now });
  assertEqual(evo.length, 6);
  assertEqual(evo[5].week, '2026-11-30');
  assertEqual([evo[5].recorded, evo[5].overcome, evo[4].recorded], [1, 1, 2]);
  assertEqual(evo.reduce((n, w) => n + w.recorded, 0), 3, 'lo anterior a las 6 semanas no cuenta:');
});

test('recomendaciones: cada categoría apunta a un modo o pantalla que existe', () => {
  assertEqual(Object.keys(M.RECOMMENDATIONS).sort(), ['casos', 'comprension', 'conjugacion', 'genero', 'numero', 'ortografia', 'orden', 'vocabulario'].sort());
  for (const r of Object.values(M.RECOMMENDATIONS)) assert(r.route ? r.route.startsWith('/') : Boolean(session.MODES[r.mode]), JSON.stringify(r));
});

// --- Transformaciones ---
const miec = { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', status: 'learning', data: { infinitive: 'mieć', conjugation: {
  present: { ja: 'mam', ty: 'masz', on_ona_ono: 'ma', my: 'mamy' }, past: { ja: 'miałem/miałam', ty: 'miałeś/miałaś' } } } };
const kot = { id: 'word-kot', type: 'word', pl: 'kot', es: 'gato', status: 'learned', data: { plural: 'koty' } };

test('transformar: el pronombre se cambia solo con formas de la tabla y acepta la forma con o sin pronombre', () => {
  for (let seed = 1; seed < 30; seed++) {
    const e = ex.pronounChangeExercise(miec, rngOf(seed));
    assertEqual([e.kind, e.transform, e.itemId, e.defaultCategory], ['fill', 'pronoun', 'verb-miec', 'conjugacion']);
    const conj = miec.data.conjugation;
    const forms = Object.values(conj).flatMap((t) => Object.values(t)).flatMap((f) => f.split('/'));
    assert(e.answers.every((a) => forms.some((f) => a === f || a.endsWith(` ${f}`))), JSON.stringify(e.answers));
  }
  const e = ex.pronounChangeExercise({ ...miec, data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz' } } } }, () => 0);
  assertEqual(e.prompt, 'Cambia a «Ty»: Ja mam');
  assertEqual(e.answers, ['masz', 'ty masz']);
  assert(checkAnswer('Ty masz', e.answers).correct && checkAnswer('masz', e.answers).correct);
  assert(!checkAnswer('mam', e.answers).correct);
});

test('transformar: el cambio de tiempo exige dos tiempos con la misma persona; formas alternativas válidas', () => {
  const e = ex.tenseChangeExercise({ ...miec, data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam' }, past: { ja: 'miałem/miałam' } } } }, () => 0);
  assertEqual(e.prompt, 'Cambia a pasado: Ja mam');
  assertEqual(e.answers, ['miałem', 'miałam', 'ja miałem', 'ja miałam']);
  assertEqual(ex.tenseChangeExercise({ ...miec, data: { conjugation: { present: { ja: 'mam', ty: 'masz' } } } }), null);
  assertEqual(ex.tenseChangeExercise({ ...miec, data: { conjugation: { present: { ja: 'mam' }, past: { ty: 'miałeś' } } } }), null);
  assertEqual(ex.pronounChangeExercise({ ...miec, data: { conjugation: { present: { ja: 'mam' } } } }), null);
  assertEqual(ex.pronounChangeExercise({ ...miec, data: { conjugation: { present: { ja: 'x', ty: 'x' } } } }), null, 'formas iguales no sirven:');
  assertEqual(ex.pronounChangeExercise({ ...miec, data: {} }), null);
});

test('transformar: el número solo sale de palabras que documentan su plural', () => {
  const plural = ex.numberChangeExercise(kot, () => 0);
  assertEqual([plural.prompt, plural.answers, plural.defaultCategory], ['Plural de «kot»', ['koty'], 'numero']);
  const singular = ex.numberChangeExercise(kot, () => 0.9);
  assertEqual([singular.prompt, singular.answers], ['Singular de «koty»', ['kot']]);
  assertEqual(ex.numberChangeExercise({ ...kot, data: {} }), null);
  assertEqual(ex.numberChangeExercise({ ...kot, type: 'phrase' }), null);
  assertEqual(ex.transformExercise({ id: 'g', type: 'grammar', pl: 'x' }), null);
  assert(ex.transformExercise(kot, rngOf()) && ex.transformExercise(miec, rngOf()));
});

test('modo transformar: solo contenido conocido (no pendiente) y ejercicios documentados de «transformaciones»', async () => {
  const db = await freshDb();
  for (const it of [miec, kot, { ...kot, id: 'word-pies', pl: 'pies', data: { plural: 'psy' }, status: 'pending' }]) await db.put('items', it);
  await db.put('items', { id: 'ex-pregunta', type: 'exercise', pl: 'Pregunta', category: 'Transformaciones', data: { kind: 'translate', prompt: 'Haz pregunta: Masz kota.', answers: ['Czy masz kota?'] } });
  await db.put('items', { id: 'ex-otro', type: 'exercise', pl: 'Otro', category: 'otra', data: { kind: 'translate', prompt: 'p', answers: ['a'] } });
  const queue = await session.buildQueue(db, 'transform', { rng: rngOf(), now: T('2026-12-01') });
  assert(queue.length >= 3 && queue.every((q) => q.step === 'transform'));
  const ids = queue.map((q) => q.exercise.itemId ?? q.exercise.exerciseItemId);
  assert(!ids.includes('word-pies'), 'lo pendiente no se usa:');
  assert(!ids.includes('ex-otro'));
  assert(ids.includes('ex-pregunta') && ids.includes('verb-miec') && ids.includes('word-kot'));
  assertEqual(queue.find((q) => q.exercise.transform === 'documented').exercise.answers, ['Czy masz kota?']);
  assert(session.MODES.transform && session.STEP_LABELS.transform);
  const s = await session.startSession(db, 'transform', { rng: rngOf() });
  assertEqual(s.mode, 'transform');
  db.close();
});

test('modo transformar: sin datos suficientes no hay sesión (no se inventa nada)', async () => {
  const db = await freshDb();
  await db.put('items', { id: 'word-a', type: 'word', pl: 'a', es: 'b', status: 'learning' });
  assertEqual(await session.startSession(db, 'transform'), null);
  db.close();
});

test('transformar: un fallo se registra con su categoría y tipo de ejercicio, y repasa el elemento', async () => {
  const db = await freshDb();
  await db.put('items', miec);
  const e = ex.pronounChangeExercise(miec, rngOf());
  let s = { id: 't', startedAt: 'x', updatedAt: 'x', index: 0, results: [], queue: [{ step: 'transform', exercise: e }] };
  s = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'zzz', category: 'conjugacion', detection: 'expected' });
  const [m] = await M.listMistakes(db);
  assertEqual([m.category, m.exerciseKind, m.detection, m.itemId], ['conjugacion', 'fill', 'expected', 'verb-miec']);
  assertEqual((await db.get('reviews', 'verb-miec')).incorrectCount, 1);
  db.close();
});
