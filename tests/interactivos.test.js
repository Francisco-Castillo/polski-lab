// Pruebas de los ejercicios interactivos (E2): elegir, emparejar, completar, dictado y selección por dominio.
import { test, assert, assertEqual } from './runner.js';
import { freshDb } from './helpers.js';
import * as ex from '../js/services/exercises.js';
import * as items from '../js/services/items.js';
import * as session from '../js/services/session.js';

const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const WORDS = [['kot', 'gato'], ['pies', 'perro'], ['dom', 'casa'], ['woda', 'agua'], ['chleb', 'pan'], ['mleko', 'leche'], ['ser', 'queso']];
const pool = WORDS.map(([pl, es], i) => ({ id: `w${i}`, type: 'word', pl, es, status: 'learning' }));

test('elegir: 4 opciones únicas, incluye la correcta y los distractores salen de la biblioteca', () => {
  for (const dir of ['es-pl', 'pl-es']) {
    const e = ex.choiceExercise(pool[0], pool, seeded(3), dir);
    assertEqual(e.kind, 'choice');
    assertEqual(e.options.length, 4);
    assertEqual(new Set(e.options).size, 4);
    assert(e.options.includes(e.answers[0]));
    const all = dir === 'es-pl' ? pool.map((w) => w.pl) : pool.map((w) => w.es);
    assert(e.options.every((o) => all.includes(o)));
  }
});

test('elegir: sin ambigüedad (ningún distractor comparte traducción) y null si faltan distractores', () => {
  const syn = [{ id: 'a', type: 'word', pl: 'kot', es: 'gato / felino' }, { id: 'b', type: 'word', pl: 'kotek', es: 'felino' },
    { id: 'c', type: 'word', pl: 'pies', es: 'perro' }, { id: 'd', type: 'word', pl: 'dom', es: 'casa' }, { id: 'e', type: 'word', pl: 'woda', es: 'agua' }];
  const e = ex.choiceExercise(syn[0], syn, seeded(), 'pl-es');
  assert(!e.options.includes('felino'), 'un sinónimo no puede ser distractor');
  assertEqual(ex.choiceExercise(pool[0], pool.slice(0, 3), seeded()), null);
});

test('emparejar: pares distintos, 4 a 5, y null con menos de 4', () => {
  const e = ex.matchExercise(pool, seeded());
  assertEqual(e.kind, 'match');
  assertEqual(e.pairs.length, 5);
  assertEqual(e.itemIds.length, 5);
  assertEqual(ex.matchExercise(pool.slice(0, 3), seeded()), null);
  const dup = [pool[0], { ...pool[0], id: 'x' }, pool[1], pool[2], pool[3]];
  assertEqual(ex.matchExercise(dup, seeded()).pairs.length, 4, 'sin pares repetidos');
});

test('completar: solo con la palabra tal cual en un ejemplo (no dentro de otra palabra ni flexionada)', () => {
  const kot = { id: 'k', type: 'word', pl: 'kot', es: 'gato', examples: [{ pl: 'Mam kota.', es: 'Tengo un gato.' }, { pl: 'Kot śpi.', es: 'El gato duerme.' }] };
  const e = ex.clozeExercise(kot, seeded());
  assertEqual([e.prompt, e.answers, e.hint], ['_____ śpi.', ['Kot'], 'El gato duerme.']);
  assertEqual(ex.clozeExercise({ ...kot, examples: [{ pl: 'Mam kota.', es: 'x' }] }), null);
  assertEqual(ex.clozeExercise({ ...kot, type: 'phrase' }), null);
});

test('dictado: palabra o frase corta; no para frases largas', () => {
  assertEqual(ex.dictationExercise(pool[0]).answers, ['kot']);
  assertEqual(ex.dictationExercise({ id: 'p', type: 'phrase', pl: 'Jak się masz dzisiaj rano', es: 'x' }), null);
});

test('adaptativo: lo nuevo se elige; lo dominado se escribe y el dictado exige voz', () => {
  let kinds = new Set();
  for (let s = 1; s <= 40; s++) kinds.add(ex.adaptiveRecall(pool[0], 'learning', { pool, rng: seeded(s) }).kind);
  assertEqual([...kinds].sort(), ['choice', 'translate']);
  kinds = new Set();
  for (let s = 1; s <= 60; s++) kinds.add(ex.adaptiveRecall(pool[0], 'mastered', { pool, rng: seeded(s) }).kind);
  assertEqual([...kinds], ['translate'], 'sin voz ni ejemplos: solo escribir');
  kinds = new Set();
  for (let s = 1; s <= 60; s++) kinds.add(ex.adaptiveRecall(pool[0], 'mastered', { pool, rng: seeded(s), voice: true }).kind);
  assert(kinds.has('dictation'));
});

test('sesión de estudio: incluye un emparejar y ejercicios de elegir con persistencia', async () => {
  const db = await freshDb();
  // Con pocas palabras el repaso las gasta todas; el emparejar necesita al menos 4 libres.
  for (let i = 0; i < 16; i++) await items.createItem(db, { type: 'word', pl: `slowo${i}`, es: `palabra${i}`, status: 'learning' });
  const q = await session.buildQueue(db, 'study', { rng: seeded(5), now: new Date('2026-12-01T10:00:00Z') });
  assertEqual(q.filter((x) => x.step === 'match').length, 1);
  assert(q.some((x) => x.exercise.kind === 'choice'), 'al menos un ejercicio de elegir');
  const s = await session.startSession(db, 'study', { rng: seeded(5) });
  const kind = s.queue.find((x) => x.step === 'match') ? 'match' : null;
  assertEqual(kind, 'match');
  // Responder un emparejar refuerza todos sus elementos y nunca crea un error.
  const idx = s.queue.findIndex((x) => x.step === 'match');
  let cur = s;
  for (let i = 0; i < idx; i++) cur = await session.submitAnswer(db, cur, { result: 'good' });
  cur = await session.submitAnswer(db, cur, { result: 'hard' });
  assertEqual((await db.getAll('mistakes')).length, 0);
  const reviewed = (await db.getAll('reviews')).map((r) => r.itemId);
  for (const id of s.queue[idx].exercise.itemIds) assert(reviewed.includes(id), `${id} sin repaso`);
});

// --- E3: sesión de 5 minutos y reto del día ---
import { seededRng, interleave, dailyStatus, DAILY_SIZE, QUICK_SIZE } from '../js/services/daily.js';

test('reto: el generador por fecha es determinista y distinto entre días', () => {
  const a = seededRng('2026-12-01'); const b = seededRng('2026-12-01'); const c = seededRng('2026-12-02');
  const xs = [a(), a(), a()]; const ys = [b(), b(), b()]; const zs = [c(), c(), c()];
  assertEqual(xs, ys);
  assert(JSON.stringify(xs) !== JSON.stringify(zs));
  assert(xs.every((x) => x >= 0 && x < 1));
});

test('reto: interleave reparte por turnos y dailyStatus distingue todo / doing / done / descartado', () => {
  assertEqual(interleave([[1, 2, 3], ['a'], []]), [1, 'a', 2, 3]);
  const now = new Date('2026-12-01T10:00:00');
  const mk = (extra) => ({ id: 's', mode: 'daily', dayKey: '2026-12-01', queue: [], updatedAt: '2026-12-01T09:00:00Z', ...extra });
  assertEqual(dailyStatus([], now).state, 'todo');
  assertEqual(dailyStatus([mk({})], now).state, 'doing');
  assertEqual(dailyStatus([mk({ finishedAt: '2026-12-01T09:30:00Z' })], now).state, 'done');
  assertEqual(dailyStatus([mk({ finishedAt: '2026-12-01T09:30:00Z', abandoned: true })], now).state, 'todo');
  assertEqual(dailyStatus([mk({ dayKey: '2026-11-30', finishedAt: 'x' })], now).state, 'todo', 'el de ayer no cuenta');
});

async function seededLibrary(db) {
  for (let i = 0; i < 16; i++) await items.createItem(db, { type: 'word', pl: `slowo${i}`, es: `palabra${i}`, status: 'learning' });
}

test('sesión de 5 minutos: nunca pasa de 8 pasos y con biblioteca vacía no hay sesión', async () => {
  const db = await freshDb();
  assertEqual(await session.startSession(db, 'quick'), null);
  await seededLibrary(db);
  const q = await session.buildQueue(db, 'quick', { rng: seeded(2), now: new Date('2026-12-01T10:00:00Z') });
  assert(q.length > 0 && q.length <= QUICK_SIZE, `pasos: ${q.length}`);
});

test('reto del día: 5 pasos como máximo, mismo reto el mismo día, se retoma y no se repite al terminar', async () => {
  const db = await freshDb();
  await seededLibrary(db);
  const now = new Date('2026-12-01T10:00:00Z');
  const a = await session.buildQueue(db, 'daily', { now });
  const b = await session.buildQueue(db, 'daily', { now });
  assert(a.length > 0 && a.length <= DAILY_SIZE);
  assertEqual(a.map((x) => x.exercise.prompt), b.map((x) => x.exercise.prompt), 'determinista por fecha');
  const s1 = await session.startSession(db, 'daily', { now });
  assertEqual(s1.dayKey, '2026-12-01');
  const again = await session.startSession(db, 'daily', { now });
  assertEqual(again.id, s1.id, 'si está a medias se retoma, no se duplica');
  await session.finishSession(db, s1, now);
  assertEqual(await session.startSession(db, 'daily', { now }), null, 'terminado: no se repite hoy');
  assert(await session.startSession(db, 'daily', { now: new Date('2026-12-02T10:00:00Z') }), 'mañana hay otro');
  assertEqual((await db.getAll('mistakes')).length, 0);
});

// --- E5: constructor de frases con palabras de más ---
const PHRASES = ['Jak się masz?', 'Mam na imię Ola.', 'Gdzie jest dworzec?', 'Poproszę wodę i chleb.'].map((pl, i) => ({ id: `p${i}`, type: 'phrase', pl, es: `frase ${i}`, status: 'learned' }));

test('ordenar: las palabras de más salen de otras frases, sin puntuación ni repetir las de la frase', () => {
  const e = ex.orderExercise(PHRASES[0], seeded(4), { distractors: 2, pool: PHRASES });
  assertEqual(e.distractors.length, 2);
  assertEqual(e.words.length, 3 + 2);
  assertEqual(e.answers, ['Jak się masz?'], 'la respuesta no cambia');
  const own = ['jak', 'się', 'masz'];
  for (const d of e.distractors) {
    assert(!/[.,!?]/.test(d), `puntuación en «${d}»`);
    assert(!own.includes(d.toLowerCase()), `«${d}» ya está en la frase`);
    assert(PHRASES.slice(1).some((p) => p.pl.includes(d)), `«${d}» no sale de otra frase`);
  }
  assertEqual([...e.words].sort(), [...PHRASES[0].pl.split(' '), ...e.distractors].sort(), 'solo las palabras de la frase y las de relleno');
});

test('ordenar: sin distractores o sin otras frases, queda como antes', () => {
  const plain = ex.orderExercise(PHRASES[0], seeded(), { pool: PHRASES });
  assertEqual([plain.words.length, plain.distractors], [3, undefined]);
  const alone = ex.orderExercise(PHRASES[0], seeded(), { distractors: 2, pool: [PHRASES[0]] });
  assertEqual([alone.words.length, alone.distractors], [3, undefined], 'nunca se inventan palabras');
});

test('frases: solo lo consolidado o dominado lleva palabras de más; lo que se aprende, no', async () => {
  const db = await freshDb();
  const made = [];
  for (const pl of ['Jak się masz?', 'Mam na imię Ola.', 'Gdzie jest dworzec?', 'Poproszę wodę i chleb.']) made.push(await items.createItem(db, { type: 'phrase', pl, es: pl, status: 'learned' }));
  const day = 86400000; const iso = (t) => new Date(t).toISOString();
  // Dominadas: intervalo ≥ 21 días y 3 aciertos seguidos.
  for (const it of made.slice(0, 2)) {
    await db.put('reviews', { itemId: it.id, ease: 2.5, intervalDays: 30, dueAt: iso(Date.now() + day), repetitions: 5, lapses: 0, correctCount: 5, incorrectCount: 0,
      history: [1, 2, 3].map((n) => ({ at: iso(Date.now() - n * day), result: 'good' })) });
  }
  const q = await session.buildQueue(db, 'sentences', { rng: seeded(9) });
  const orders = q.map((x) => x.exercise).filter((e) => e.kind === 'order');
  assert(orders.length === 4);
  for (const e of orders) {
    const mastered = made.slice(0, 2).some((m) => m.pl === e.answers[0]);
    assertEqual(Boolean(e.distractors?.length), mastered, `${e.answers[0]}: distractores solo si está dominada`);
  }
});
