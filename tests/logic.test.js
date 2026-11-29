// Lógica pura: repetición espaciada, validación de respuestas, ejercicios, CSV, estadísticas, voz, ajustes.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { newReview, gradeReview, isDue, buildDueQueue, nextStatus, priority } from '../js/services/srs.js';
import { checkAnswer, suggestMistakeCategory } from '../js/services/answers.js';
import * as ex from '../js/services/exercises.js';
import { parseCsv, toCsv, itemsToCsv, csvToEnvelope, CsvError } from '../js/services/csv.js';
import { computeStats, dayKey } from '../js/services/stats.js';
import { countByCategory, frequentItems, newMistake } from '../js/services/mistakes.js';
import { pickPolishVoice, speechStatus, speak, NO_VOICE_MESSAGE } from '../js/services/speech.js';
import { getSettings, saveSettings, applyImportedSettings, exportableSettings } from '../js/services/settings.js';
import { validateEnvelope } from '../js/data/validate.js';
import { stripAccentsKeepEnye } from '../js/services/text.js';
import { getSwVersion, checkForUpdate } from '../js/pwa/update.js';

const T0 = new Date('2026-11-28T10:00:00Z');
const DAY = 864e5;
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// --- SRS ---
test('srs: secuencia good → 1, 3 y luego crece con la facilidad', () => {
  let r = newReview('a', T0);
  r = gradeReview(r, 'good', T0); assertEqual(r.intervalDays, 1);
  r = gradeReview(r, 'good', T0); assertEqual(r.intervalDays, 3);
  r = gradeReview(r, 'good', T0); assert(r.intervalDays >= 7, `intervalo ${r.intervalDays}`);
  assertEqual(r.history.length, 3);
});
test('srs: again reinicia, suma fallo, baja facilidad y reprograma en minutos', () => {
  let r = gradeReview(gradeReview(newReview('a', T0), 'good', T0), 'good', T0);
  r = gradeReview(r, 'again', T0);
  assertEqual([r.repetitions, r.lapses, r.intervalDays], [0, 1, 0]);
  assert(r.ease < 2.5 && r.ease >= 1.3);
  assertEqual(new Date(r.dueAt).getTime() - T0.getTime(), 10 * 60 * 1000);
});
test('srs: facilidad nunca baja de 1.3; hard y easy; resultado inválido falla', async () => {
  let r = newReview('a', T0);
  for (let i = 0; i < 20; i++) r = gradeReview(r, 'again', T0);
  assertEqual(r.ease, 1.3);
  assert(gradeReview(newReview('a', T0), 'easy', T0).intervalDays === 3);
  assert(gradeReview({ ...newReview('a'), intervalDays: 5 }, 'hard', T0).intervalDays === 6);
  await assertThrows(() => gradeReview(newReview('a'), 'meh'), 'desconocido');
});
test('srs: el historial se limita a 50 y no muta el original', () => {
  let r = newReview('a', T0); const orig = r;
  for (let i = 0; i < 60; i++) r = gradeReview(r, 'good', T0);
  assertEqual(r.history.length, 50);
  assertEqual(orig.history.length, 0);
});
test('srs: la cola prioriza olvidados sobre antiguos, respeta el tope y excluye pendientes', () => {
  const mk = (id, status) => ({ id, type: 'word', pl: id, es: id, status });
  const items = [mk('viejo', 'learned'), mk('olvidado', 'learning'), mk('pend', 'pending'), mk('futuro', 'learning')];
  const rv = (id, dueDays, hist = []) => ({ ...newReview(id, T0), dueAt: new Date(T0 - dueDays * DAY).toISOString(), history: hist, lapses: hist.length ? 2 : 0 });
  const reviews = [rv('viejo', 5), rv('olvidado', 1, [{ at: T0.toISOString(), result: 'again' }]), rv('futuro', -3)];
  const q = buildDueQueue({ items, reviews, now: T0, limit: 10 });
  assertEqual(q.map((e) => e.item.id), ['olvidado', 'viejo']);
  assertEqual(buildDueQueue({ items, reviews, now: T0, limit: 1 }).length, 1);
  assert(isDue(reviews[0], T0) && !isDue(reviews[2], T0));
  assert(priority(reviews[1], items[1], T0) > priority(reviews[0], items[0], T0));
});
test('srs: elemento en aprendizaje sin repaso previo entra como vencido', () => {
  const q = buildDueQueue({ items: [{ id: 'x', type: 'word', pl: 'x', es: 'y', status: 'learning' }], reviews: [], now: T0 });
  assertEqual(q.length, 1);
});
test('srs: nextStatus', () => {
  assertEqual(nextStatus('pending', { intervalDays: 1 }, 'good'), 'learning');
  assertEqual(nextStatus('learning', { intervalDays: 21 }, 'good'), 'learned');
  assertEqual(nextStatus('learned', { intervalDays: 0 }, 'again'), 'learning');
});

// --- Respuestas ---
test('answers: exacta, sin diacríticos, y muestra la forma correcta', () => {
  assertEqual(checkAnswer('Mam kota.', ['Mam kota.']).exact, true);
  const r = checkAnswer('lodz', ['łódź']);
  assert(r.correct && r.diacriticsMissing && r.matched === 'łódź');
  assert(checkAnswer('  ZACZYNAM  ', ['zaczynam']).correct);
  assert(checkAnswer('Jak sie masz', ['Jak się masz?']).correct);
});
test('answers: diacrítico mal puesto no se acepta (cambia la ortografía)', () => {
  assert(!checkAnswer('kót', ['kot']).correct);
  assert(!checkAnswer('mam kotą', ['mam kota']).correct);
  assert(checkAnswer('mam kotą', ['mam kotą']).correct);
});
test('answers: pares mínimos no se aceptan automáticamente', () => {
  const opts = { confusables: ['laska'] };
  const amb = checkAnswer('laska', ['łaska'], opts);
  assert(!amb.correct && (amb.confusable || amb.ambiguous));
  assert(checkAnswer('łaska', ['łaska'], opts).correct);
  const r = checkAnswer('lask', ['łaska']);
  assert(!r.correct);
});
test('answers: varias respuestas válidas y orden de palabras', () => {
  assert(checkAnswer('kota mam', ['Mam kota.', 'Kota mam.']).correct);
  const r = checkAnswer('kota mam', ['mam kota']);
  assert(!r.correct && r.sameWordsDifferentOrder);
  assertEqual(suggestMistakeCategory(r, { defaultCategory: 'vocabulario' }), 'orden');
});
test('answers: vacío, errata y categorías sugeridas', () => {
  assert(checkAnswer('   ', ['a']).empty);
  const typo = checkAnswer('kott', ['kot']);
  assertEqual(suggestMistakeCategory(typo, { kind: 'translate' }), 'ortografia');
  const verb = checkAnswer('ma', ['masz']);
  assertEqual(suggestMistakeCategory(verb, { kind: 'fill', defaultCategory: 'conjugacion' }), 'conjugacion');
});
test('answers: en español se aceptan acentos faltantes pero la ñ se respeta', () => {
  assert(checkAnswer('cafe', ['café'], { lang: 'es' }).correct);
  assert(!checkAnswer('ano', ['año'], { lang: 'es' }).correct);
  assertEqual(stripAccentsKeepEnye('Año café'), 'Año cafe');
});

// --- Ejercicios ---
const verb = { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz', on_ona_ono: 'ma' } } } };
test('exercises: recuerdo en ambas direcciones y alternativas de traducción', () => {
  const a = ex.recallExercise({ id: 'k', pl: 'kot', es: 'gato / felino (animal)' }, 'es-pl');
  assertEqual([a.prompt, a.answers, a.lang], ['gato / felino (animal)', ['kot'], 'pl']);
  const b = ex.recallExercise({ id: 'k', pl: 'kot', es: 'gato / felino (animal)' }, 'pl-es');
  assertEqual(b.answers, ['gato', 'felino (animal)', 'felino']);
  assertEqual(ex.splitAlternatives('tener (posesión)'), ['tener (posesión)', 'tener']);
});
test('exercises: ordenar (≥3 palabras, nunca igual al original) y completar verbo', () => {
  assertEqual(ex.orderExercise({ id: 'a', pl: 'Mam kota', es: 'x' }), null);
  const o = ex.orderExercise({ id: 'a', pl: 'Jak się masz dzisiaj', es: 'x' }, seeded(3));
  assert(o.words.length === 4 && o.words.join(' ') !== 'Jak się masz dzisiaj');
  assertEqual([...o.words].sort(), ['Jak', 'dzisiaj', 'masz', 'się'].sort());
  const f = ex.fillVerbExercise(verb, seeded(5));
  assert(f.prompt.includes('___') && f.prompt.includes('(mieć)') && f.answers.length === 1);
  assertEqual(ex.fillVerbExercise({ id: 'x', type: 'verb', pl: 'a' }), null);
});
test('exercises: ejercicio importado se usa tal cual, order baraja palabras', () => {
  const item = { id: 'ex1', type: 'exercise', pl: 'x', data: { kind: 'order', prompt: 'p', answers: ['a b c'], words: ['a', 'b', 'c'], targetItemIds: ['i'] } };
  const e = ex.fromExerciseItem(item, seeded(2));
  assertEqual([e.kind, e.exerciseItemId, e.itemIds, e.answers], ['order', 'ex1', ['i'], ['a b c']]);
  assertEqual([...e.words].sort(), ['a', 'b', 'c']);
  assertEqual(ex.fromExerciseItem({ id: 'z', type: 'exercise', pl: 'z' }), null);
});
test('exercises: nunca genera preguntas para elementos sin traducción', () => {
  assertEqual(ex.exerciseForItem({ id: 'g', type: 'grammar', pl: 'Género' }), null);
  assert(ex.exerciseForItem({ id: 'k', type: 'word', pl: 'kot', es: 'gato' }, seeded(9)));
});

// --- CSV ---
test('csv: comillas, comas, saltos de línea, BOM y punto y coma', () => {
  const rows = parseCsv('﻿a;b\r\n"x;y";"di ""hola"""\r\n"l1\nl2";z\r\n');
  assertEqual(rows, [['a', 'b'], ['x;y', 'di "hola"'], ['l1\nl2', 'z']]);
  assertEqual(parseCsv(toCsv([['a,b', 'c"d', 'e']])), [['a,b', 'c"d', 'e']]);
});
test('csv: exportar e importar ida y vuelta conserva el contenido básico', () => {
  const items = [{ id: 'w1', type: 'word', pl: 'łódź', es: 'barco, bote', examples: [{ pl: 'Płyniemy łódką.', es: 'Navegamos.' }], category: 'viajes', level: 'A1', tags: ['mar', 'viaje'], source: 'chatgpt' }];
  const { envelope, warnings } = csvToEnvelope(itemsToCsv(items));
  assertEqual(warnings, []);
  const it = envelope.items[0];
  assertEqual([it.id, it.type, it.pl, it.es, it.category, it.level, it.tags, it.source], ['w1', 'word', 'łódź', 'barco, bote', 'viajes', 'A1', ['mar', 'viaje'], 'chatgpt']);
  assertEqual(it.examples, [{ pl: 'Płyniemy łódką.', es: 'Navegamos.' }]);
  assert(validateEnvelope(envelope).ok);
});
test('csv: encabezados alternativos, filas inválidas y errores claros', async () => {
  const { envelope, warnings } = csvToEnvelope('Polish,Español,Tipo\nkot,gato,palabra\n,vacío,palabra\nx,y,marciano\n');
  assertEqual(envelope.items.map((i) => i.pl), ['kot']);
  assertEqual(warnings.map((w) => w.row), [3, 4]);
  await assertThrows(() => csvToEnvelope('a,b\n1,2\n'), 'polaco');
  await assertThrows(() => csvToEnvelope('polaco\n'), 'al menos una fila');
  assert(new CsvError('x') instanceof Error);
});

// --- Errores y estadísticas ---
test('mistakes: conteo por categoría y elementos más frecuentes', () => {
  const m = (itemId, category, at, resolved = false) => ({ ...newMistake({ itemId, category, userAnswer: 'x', expected: 'y' }, at), resolved });
  const list = [m('a', 'casos', '2026-11-01T00:00:00Z'), m('a', 'casos', '2026-11-02T00:00:00Z'), m('b', 'genero', '2026-11-03T00:00:00Z'), m('c', 'orden', '2026-11-04T00:00:00Z', true)];
  const counts = countByCategory(list, { onlyUnresolved: true });
  assertEqual([counts.casos, counts.genero, counts.orden, counts.numero], [2, 1, 0, 0]);
  assertEqual(frequentItems(list).map((f) => [f.itemId, f.count]), [['a', 2], ['b', 1]]);
  assertEqual(newMistake({ category: 'orden', userAnswer: '', expected: 'a' }).userAnswer, '(sin respuesta)');
});
test('stats: racha, semana, estados, vencidos y copia de seguridad', () => {
  const items = [{ id: 'a', type: 'word', pl: 'a', es: 'a', status: 'learning' }, { id: 'b', type: 'word', pl: 'b', es: 'b', status: 'pending' }];
  const at = (d) => new Date(T0 - d * DAY).toISOString();
  const reviews = [{ ...newReview('a', T0), history: [{ at: at(0), result: 'good' }, { at: at(1), result: 'again' }, { at: at(2), result: 'good' }, { at: at(5), result: 'good' }] }];
  const s = computeStats({ items, reviews, mistakes: [], now: T0, lastBackupAt: at(12) });
  assertEqual([s.streak, s.byStatus.learning, s.byStatus.pending, s.totalReviews, s.reviewsThisWeek], [3, 1, 1, 4, 4]);
  assertEqual([s.accuracyWeek, s.daysSinceBackup, s.dueNow, s.last7.length], [75, 12, 1, 7]);
  assertEqual(computeStats({ items, reviews: [], mistakes: [], now: T0 }).streak, 0);
  assertEqual(dayKey('2026-01-05T12:00:00'), '2026-01-05');
});

// --- Voz ---
test('speech: elige voz polaca (prefiere la preferida/local) y explica si falta', async () => {
  const voices = [{ lang: 'en-US', voiceURI: 'en' }, { lang: 'pl-PL', voiceURI: 'pl-red', localService: false }, { lang: 'pl-PL', voiceURI: 'pl-local', localService: true }];
  assertEqual(pickPolishVoice(voices).voiceURI, 'pl-local');
  assertEqual(pickPolishVoice(voices, 'pl-red').voiceURI, 'pl-red');
  assertEqual(pickPolishVoice([voices[0]]), null);
  const synth = (v) => ({ getVoices: () => v, cancel() {}, speak(u) { this.spoken = u; }, addEventListener() {} });
  const none = await speechStatus({ synth: synth([voices[0]]) });
  assert(!none.available && none.message === NO_VOICE_MESSAGE);
  assert(!(await speechStatus({ synth: null })).available);
  await assertThrows(() => speak('kot', { synth: synth([]), Utterance: class {} }), 'voz polaca');
  const s = synth(voices);
  await speak('kot', { synth: s, Utterance: class { constructor(t) { this.text = t; } } });
  assertEqual([s.spoken.text, s.spoken.lang], ['kot', 'pl-PL']);
});

// --- Ajustes ---
const memStore = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
test('settings: valores por defecto, guardar, exportables y validación al importar', () => {
  const st = memStore();
  assertEqual(getSettings(st).theme, 'auto');
  saveSettings({ theme: 'dark', voiceURI: 'x' }, st);
  assertEqual(exportableSettings(st), { theme: 'dark', newItemsPerSession: 3, speechRate: 1, declaredLevel: 'A1', goals: {} });
  applyImportedSettings({ theme: 'hack', newItemsPerSession: 99, otro: 1 }, st);
  assertEqual([getSettings(st).theme, getSettings(st).newItemsPerSession], ['dark', 3]);
  applyImportedSettings({ theme: 'light', newItemsPerSession: 5 }, st);
  assertEqual([getSettings(st).theme, getSettings(st).newItemsPerSession], ['light', 5]);
  assertEqual(getSettings(null).theme, 'auto');
  assertEqual(getSettings({ getItem() { throw new Error('x'); } }).theme, 'auto');
});

// --- Actualizaciones de la app ---
const fakeWorker = (state = 'installing') => Object.assign(new EventTarget(), { state, messages: [], postMessage(m) { this.messages.push(m); } });
const fakeSw = ({ controller = {}, reg }) => ({ controller, getRegistration: async () => reg });

test('update: versión activa se pide al Service Worker; sin controlador es null', async () => {
  const controller = { postMessage(msg, [port]) { assertEqual(msg, { type: 'GET_VERSION' }); port.postMessage({ version: 'v9' }); } };
  assertEqual(await getSwVersion({ controller }), 'v9');
  assertEqual(await getSwVersion({ controller: null }), null);
  assertEqual(await getSwVersion(null), null);
  assertEqual(await getSwVersion({ controller: { postMessage() {} } }, 20), null); // no responde → tope de tiempo
});
test('update: sin soporte, sin conexión y al día', async () => {
  assertEqual((await checkForUpdate(null)).status, 'unsupported');
  assertEqual((await checkForUpdate(fakeSw({ reg: undefined }))).status, 'unsupported');
  assertEqual((await checkForUpdate(fakeSw({ reg: { update: async () => { throw new Error('offline'); } } }))).status, 'offline');
  assertEqual((await checkForUpdate(fakeSw({ reg: { update: async () => {}, waiting: null, installing: null } }))).status, 'latest');
});
test('update: versión ya descargada (waiting) se puede activar con SKIP_WAITING', async () => {
  const waiting = fakeWorker('installed');
  const r = await checkForUpdate(fakeSw({ reg: { update: async () => {}, waiting, installing: null } }));
  assertEqual(r.status, 'available');
  r.activate();
  assertEqual(waiting.messages, [{ type: 'SKIP_WAITING' }]);
});
test('update: espera a que termine de instalarse; redundante y tiempo agotado', async () => {
  const w = fakeWorker('installing');
  const reg = { update: async () => {}, waiting: null, installing: w };
  const pending = checkForUpdate(fakeSw({ reg }));
  setTimeout(() => { reg.waiting = w; w.state = 'installed'; w.dispatchEvent(new Event('statechange')); }, 5);
  assertEqual((await pending).status, 'available');

  const dead = fakeWorker('installing');
  const p2 = checkForUpdate(fakeSw({ reg: { update: async () => {}, waiting: null, installing: dead } }));
  setTimeout(() => { dead.state = 'redundant'; dead.dispatchEvent(new Event('statechange')); }, 5);
  assertEqual((await p2).status, 'latest');

  const slow = fakeWorker('installing');
  assertEqual((await checkForUpdate(fakeSw({ reg: { update: async () => {}, waiting: null, installing: slow } }), 20)).status, 'pending');
});
