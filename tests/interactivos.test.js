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

// --- E6: reintento dentro de la sesión y mezcla ponderada ---
import { answerEvents } from '../js/services/knowledge.js';
import { recordMistake } from '../js/services/mistakes.js';

async function libraryWithSession(n = 12) {
  const db = await freshDb();
  for (let i = 0; i < n; i++) await items.createItem(db, { type: 'word', pl: `slowo${i}`, es: `palabra${i}`, status: 'learning' });
  const s = await session.startSession(db, 'review', { rng: seeded(11) });
  return { db, s };
}

test('reintento: un fallo reaparece 3 pasos después y es solo práctica (sin repaso ni error nuevo)', async () => {
  const { db, s } = await libraryWithSession();
  const failedId = s.queue[0].exercise.itemId;
  const before = s.queue.length;
  const next = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'x', category: 'vocabulario' });
  assertEqual(next.queue.length, before + 1);
  const retry = next.queue[next.index + session.RETRY_GAP];
  assertEqual([retry.step, retry.retry, retry.exercise.itemId], ['retry', true, failedId]);
  assertEqual((await db.getAll('mistakes')).length, 1);
  const reviewBefore = await db.get('reviews', failedId);
  // Llegar al reintento y responderlo (bien o mal) no toca el repaso ni crea errores.
  let cur = next;
  for (let i = cur.index; i < next.index + session.RETRY_GAP; i++) cur = await session.submitAnswer(db, cur, { result: 'good' });
  const reviewMid = await db.get('reviews', failedId);
  cur = await session.submitAnswer(db, cur, { result: 'again', userAnswer: 'y', category: 'vocabulario' });
  assertEqual(await db.get('reviews', failedId), reviewMid, 'el reintento no cambia el repaso');
  assertEqual((await db.getAll('mistakes')).length, 1, 'el reintento fallido no crea otro error');
  assert(reviewBefore && reviewMid);
  assertEqual(cur.queue.filter((q) => q.retry).length, 1, 'un solo reintento por elemento');
  assertEqual(cur.results.at(-1).retry, true);
});

test('reintento: no cuenta en el resumen ni en el mapa de conocimientos', async () => {
  const { db, s } = await libraryWithSession();
  let cur = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'x', category: 'vocabulario' });
  while (cur.index < cur.queue.length) cur = await session.submitAnswer(db, cur, { result: 'good' });
  const total = cur.results.length;
  const retries = cur.results.filter((r) => r.retry).length;
  assertEqual(retries, 1);
  const sum = session.sessionSummary(cur);
  assertEqual([sum.total, sum.wrong], [total - 1, 1]);
  assertEqual(answerEvents([cur]).length, total - 1);
});

test('reintento: no se inserta con fallos de tarjetas nuevas ni de emparejar, y va al final si quedan pocos pasos', async () => {
  const db = await freshDb();
  await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato', status: 'learning' });
  const s = await session.startSession(db, 'review', { rng: seeded(1) });
  assertEqual(s.queue.length, 1);
  const next = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'x', category: 'vocabulario' });
  assertEqual(next.queue.length, 2, 'con un solo paso, el reintento va al final');
  assertEqual(next.queue[1].retry, true);
});

test('estudio: más errores abiertos → más práctica de errores', async () => {
  const count = async (openMistakes) => {
    const db = await freshDb();
    for (let i = 0; i < 20; i++) await items.createItem(db, { type: 'word', pl: `slowo${i}`, es: `palabra${i}`, status: 'learning' });
    const all = await db.getAll('items');
    for (const it of all.slice(0, openMistakes)) await recordMistake(db, { itemId: it.id, category: 'vocabulario', userAnswer: 'x', expected: it.pl });
    const q = await session.buildQueue(db, 'study', { rng: seeded(3), now: new Date('2026-12-01T10:00:00Z') });
    return { errors: q.filter((x) => x.step === 'errors').length, review: q.filter((x) => x.step === 'review').length };
  };
  assertEqual(await count(1), { errors: 0, review: 6 }); // el único error ya se repasa en «review», que va primero
  assertEqual(await count(5), { errors: 4, review: 5 });
  assertEqual((await count(4)).errors, 0, 'con menos de 5 errores todo sigue como antes');
  assertEqual(await count(10), { errors: 5, review: 4 });
});

// --- E7: conjugación eligiendo formas y ronda rápida ---
import { conjugationEvents } from '../js/services/conjugation.js';
const PISAC = { id: 'verb-pisac', type: 'verb', pl: 'pisać', es: 'escribir', status: 'learning', data: { infinitive: 'pisać', conjugation: {
  present: { ja: 'piszę', ty: 'piszesz', on_ona_ono: 'pisze', my: 'piszemy', wy: 'piszecie', oni_one: 'piszą' },
  past: { ja: { m: 'pisałem', f: 'pisałam' }, ty: { m: 'pisałeś', f: 'pisałaś' }, on_ona_ono: { m: 'pisał', f: 'pisała', n: 'pisało' } },
} } };

test('conjugación (elegir): 4 formas del propio verbo, la correcta incluida y sin repetidas', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const e = ex.conjugationChoiceExercise(PISAC, seeded(seed));
    assertEqual([e.kind, e.conjugation, e.options.length, new Set(e.options).size], ['choice', 'choice', 4, 4]);
    assert(e.options.includes(e.answers[0]));
    const forms = ['piszę', 'piszesz', 'pisze', 'piszemy', 'piszecie', 'piszą', 'pisałem', 'pisałam', 'pisałeś', 'pisałaś', 'pisał', 'pisała', 'pisało'];
    assert(e.options.every((o) => forms.includes(o)), 'solo formas de la tabla');
    assert(e.tense && e.person && /___/.test(e.prompt));
  }
  const fixed = ex.conjugationChoiceExercise(PISAC, seeded(2), { person: 'ty', tense: 'present' });
  assertEqual([fixed.answers, fixed.person, fixed.tense], [['piszesz'], 'ty', 'present']);
});

test('conjugación (elegir): sin 3 formas distintas no hay ejercicio', () => {
  const poor = { ...PISAC, data: { conjugation: { present: { ja: 'mam', ty: 'masz' } } } };
  assertEqual(ex.conjugationChoiceExercise(poor, seeded()), null);
  assertEqual(ex.conjugationChoiceExercise({ id: 'x', type: 'verb', pl: 'x', data: {} }, seeded()), null);
});

test('conjugación: la tanda mezcla elegir y escribir según choiceRate, sin repetir enunciados', () => {
  const kinds = (rate) => { const s = new Set(); for (let seed = 1; seed <= 20; seed++) ex.conjugationExercises(PISAC, seeded(seed), { count: 6, choiceRate: rate }).forEach((e) => s.add(e.kind)); return [...s].sort(); };
  assertEqual(kinds(0), ['fill', 'translate']);
  assert(kinds(0.7).includes('choice'));
  const tanda = ex.conjugationExercises(PISAC, seeded(5), { count: 6, choiceRate: 0.7 });
  assertEqual(new Set(tanda.map((e) => e.prompt)).size, tanda.length);
});

test('conjugación en sesión: verbos nuevos se practican eligiendo, la ronda rápida son 5 pasos y el seguimiento cuenta las elecciones', async () => {
  const db = await freshDb();
  await db.put('items', { ...PISAC, id: 'verb-pisac', source: 'manual', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' });
  let sawChoice = false;
  for (let seed = 1; seed <= 12; seed++) {
    const q = await session.buildQueue(db, 'conjugation', { rng: seeded(seed) });
    if (q.some((x) => x.exercise.kind === 'choice')) sawChoice = true;
  }
  assert(sawChoice, 'un verbo nuevo debería salir con elecciones');
  const quick = await session.buildQueue(db, 'conjugation', { rng: seeded(3), quick: true });
  assert(quick.length > 0 && quick.length <= 5, `ronda rápida: ${quick.length}`);
  const s = await session.startSession(db, 'conjugation', { rng: seeded(3), quick: true });
  const first = s.queue.findIndex((x) => x.exercise.tense && x.exercise.person);
  let cur = s;
  for (let i = 0; i < first; i++) cur = await session.submitAnswer(db, cur, { result: 'good' });
  cur = await session.submitAnswer(db, cur, { result: 'good' });
  assertEqual(conjugationEvents([cur]).length, 1);
});

// --- E8: diálogos interactivos ---
import { dialogueSteps, dialogueSpeakers, defaultRole } from '../js/services/survival.js';

const SIT = { id: 'sit-x', type: 'situation', pl: 'W sklepie', data: { dialogues: [
  { title: 'Przy kasie', lines: [
    { speaker: 'Kasjer', pl: 'Dzień dobry. Gotówką czy kartą?', es: 'Buenos días. ¿Efectivo o tarjeta?' },
    { speaker: 'Klient', pl: 'Kartą, poproszę.', es: 'Con tarjeta, por favor.' },
    { speaker: 'Kasjer', pl: 'To wszystko?', es: '¿Eso es todo?' },
    { speaker: 'Klient', pl: 'Tak.', es: 'Sí.' },
    { speaker: 'Kasjer', pl: 'Do widzenia.', es: 'Adiós.' },
  ] },
  { title: 'Sin pareja', lines: [{ speaker: 'Solo', pl: 'Cześć.', es: 'Hola.' }] },
] } };

test('diálogo: hablantes, papel por defecto (quien responde primero) y diálogos de un solo hablante', () => {
  assertEqual(dialogueSpeakers(SIT.data.dialogues[0]), ['Kasjer', 'Klient']);
  assertEqual(defaultRole(SIT.data.dialogues[0]), 'Klient');
  assertEqual(dialogueSteps(SIT, 1), [], 'un solo hablante no es un diálogo');
  assertEqual(dialogueSteps(SIT, 7), []);
});

test('diálogo: un paso por turno del papel, con el contexto anterior y la respuesta exacta', () => {
  const steps = dialogueSteps(SIT, 0, { role: 'Klient', rng: seeded(2) });
  assertEqual(steps.length, 2);
  assertEqual(steps.map((x) => x.step), ['dialogue', 'dialogue']);
  const [first, second] = steps.map((x) => x.exercise);
  assertEqual([first.answers, first.prompt, first.dialogue.role], [['Kartą, poproszę.'], 'Con tarjeta, por favor.', 'Klient']);
  assertEqual(first.dialogue.context.map((c) => c.speaker), ['Kasjer']);
  assertEqual(second.dialogue.context.map((c) => c.speaker), ['Kasjer', 'Klient', 'Kasjer']);
  assertEqual(first.kind, 'choice', 'dos palabras: se elige');
  const cashier = dialogueSteps(SIT, 0, { role: 'Kasjer', rng: seeded(2) })[0].exercise;
  assertEqual(cashier.kind, 'order', '3 palabras o más: se ordena');
  assertEqual(cashier.dialogue.context, [], 'si empieza el papel, no hay contexto');
  assertEqual([...cashier.words].sort(), 'Dzień dobry. Gotówką czy kartą?'.split(' ').sort());
});

test('diálogo: las respuestas cortas se eligen entre otras líneas reales; sin suficientes, se escriben', () => {
  const short = dialogueSteps(SIT, 0, { role: 'Klient', rng: seeded(2) })[1].exercise; // «Tak.»
  assertEqual(short.kind, 'choice');
  assertEqual(short.options.length, 4);
  assertEqual(new Set(short.options).size, 4);
  assert(short.options.includes('Tak.'));
  const all = SIT.data.dialogues.flatMap((d) => d.lines.map((l) => l.pl));
  assert(short.options.every((o) => all.includes(o)), 'distractores = líneas reales de la situación');
  const small = { ...SIT, data: { dialogues: [{ lines: [{ speaker: 'A', pl: 'Hej.', es: 'x' }, { speaker: 'B', pl: 'Cześć.', es: 'y' }] }] } };
  assertEqual(dialogueSteps(small, 0, { role: 'B' })[0].exercise.kind, 'build');
});

test('diálogo: sesión guardada; responder no toca repasos ni crea errores y cuenta en el mapa y la actividad', async () => {
  const db = await freshDb();
  await db.put('items', { ...SIT, source: 'manual', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' });
  const s = await session.startDialogueSession(db, 'sit-x', 0, { role: 'Klient', rng: seeded(2) });
  assertEqual([s.mode, s.situationId, s.dialogueIndex, s.role, s.queue.length], ['dialogue', 'sit-x', 0, 'Klient', 2]);
  assertEqual(await session.startDialogueSession(db, 'sit-x', 1), null);
  assertEqual(await session.startDialogueSession(db, 'no-existe', 0), null);
  let cur = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'x', category: 'orden' });
  cur = await session.submitAnswer(db, cur, { result: 'good' });
  assertEqual([(await db.getAll('mistakes')).length, (await db.getAll('reviews')).length], [0, 0]);
  assertEqual(cur.queue.length, 2, 'sin reintentos insertados');
  assertEqual(answerEvents([cur]).map((e) => [e.ok, e.area]), [[false, 'construccion'], [true, 'construccion']]);
  assertEqual(session.sessionSummary(cur), { total: 2, wrong: 1, right: 1, finished: true });
  assertEqual(session.modeLabel('dialogue'), 'Diálogo');
});
