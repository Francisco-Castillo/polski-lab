// Flujos con persistencia: exportación, importación/restauración y sesiones de estudio.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { validateEnvelope } from '../js/data/validate.js';
import * as exporter from '../js/services/exporter.js';
import * as importer from '../js/services/importer.js';
import * as items from '../js/services/items.js';
import * as session from '../js/services/session.js';
import { recordMistake, listMistakes } from '../js/services/mistakes.js';

const T0 = new Date('2026-11-28T10:00:00Z');
const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const text = (env) => JSON.stringify(env);
const word = (pl, es, extra = {}) => ({ type: 'word', pl, es, ...extra });
const env = (list, extra = {}) => ({ format: 'polski-lab', schemaVersion: 1, items: list, ...extra });

async function seedDb(db) {
  await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato', category: 'animales', status: 'learning', futuroCampo: { a: 1 } }, '2026-11-01T00:00:00.000Z');
  await items.createItem(db, { type: 'phrase', pl: 'Jak się masz?', es: '¿Cómo estás?', category: 'saludos', status: 'learned' });
  await items.createItem(db, { type: 'grammar', pl: 'Género', explanation: 'Reglas', category: 'gramática' });
  await db.put('reviews', { itemId: 'word-kot', ease: 2.5, intervalDays: 3, dueAt: '2026-12-01T00:00:00Z', repetitions: 2, lapses: 0, history: [{ at: '2026-11-28T09:00:00Z', result: 'good' }] });
  await recordMistake(db, { itemId: 'word-kot', category: 'ortografia', userAnswer: 'kott', expected: 'kot' }, T0);
  await db.put('sessions', { id: 'ses-1', startedAt: '2026-11-28T09:00:00Z', finishedAt: '2026-11-28T09:10:00Z', queue: [], index: 0, results: [], updatedAt: '2026-11-28T09:10:00Z' });
}
const snapshot = async (db) => Object.fromEntries(await Promise.all(
  ['items', 'reviews', 'mistakes', 'sessions'].map(async (s) => [s, (await db.getAll(s)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]),
));

// --- Exportación ---
test('exportar: todos los tipos de exportación producen JSON válido con huella', async () => {
  const db = await freshDb(); await seedDb(db);
  for (const e of [await exporter.exportLibrary(db), await exporter.exportItems(db, { types: ['word'] }),
    await exporter.exportItems(db, { category: 'saludos' }), await exporter.exportMistakes(db),
    await exporter.exportProgress(db), await exporter.exportBackup(db, { settings: { theme: 'dark' } })]) {
    const r = validateEnvelope(JSON.parse(exporter.serialize(e)));
    assert(r.ok, JSON.stringify(r.errors));
    assertEqual((await exporter.verifyChecksum(JSON.parse(exporter.serialize(e)))).valid, true);
  }
  assertEqual((await exporter.exportItems(db, { types: ['word'] })).items.length, 1);
  assertEqual((await exporter.exportItems(db, { category: 'saludos' })).items.map((i) => i.id), ['phrase-jak-sie-masz']);
  const b = await exporter.exportBackup(db);
  assertEqual([b.items.length, b.reviews.length, b.mistakes.length, b.sessions.length, b.exportKind], [3, 1, 1, 1, 'backup']);
  db.close();
});
test('exportar: la huella detecta archivos modificados', async () => {
  const db = await freshDb(); await seedDb(db);
  const file = JSON.parse(exporter.serialize(await exporter.exportLibrary(db)));
  file.items[0].pl = 'manipulado';
  assertEqual((await exporter.verifyChecksum(file)).valid, false);
  assertEqual((await exporter.verifyChecksum({ items: [] })).present, false);
  db.close();
});
test('exportar CSV y Markdown', async () => {
  const db = await freshDb(); await seedDb(db);
  const csv = await exporter.exportCsv(db);
  assert(csv.startsWith('﻿id,tipo,polaco') && csv.includes('Jak się masz?') && !csv.includes('Género'));
  const md = await exporter.exportMarkdown(db);
  assert(md.includes('## Género') && md.includes('Reglas') && md.includes('<!-- id: gram') && !md.includes('kot'));
  assertEqual(exporter.exportFilename('backup', 'json', new Date(2026, 10, 5)), 'polski-lab-backup-2026-11-05.json');
  db.close();
});

// --- Backup y restauración (ida y vuelta) ---
test('backup → restaurar en otra base reproduce todo el estado, incluso campos desconocidos', async () => {
  const a = await freshDb(); await seedDb(a);
  const file = exporter.serialize(await exporter.exportBackup(a, { settings: { theme: 'dark', newItemsPerSession: 4 } }));
  const b = await freshDb();
  await items.createItem(b, { type: 'word', pl: 'basura', es: 'x' }); // se descarta al restaurar
  const plan = await importer.analyzeImport(b, file, { filename: 'backup.json' });
  let applied = null;
  const report = await importer.restoreReplace(b, plan, { applySettings: (s) => { applied = s; } });
  assertEqual(await snapshot(b), await snapshot(a));
  assertEqual((await b.get('items', 'word-kot')).futuroCampo, { a: 1 });
  assertEqual([report.added, report.reviewsAdded, report.mistakesAdded, report.sessionsAdded], [3, 1, 1, 1]);
  assertEqual(applied, { theme: 'dark', newItemsPerSession: 4 });
  a.close(); b.close();
});

// --- Importación ---
test('importar: analizar no modifica la base y clasifica cada elemento', async () => {
  const db = await freshDb(); await seedDb(db);
  const before = await snapshot(db);
  const plan = await importer.analyzeImport(db, text(env([
    word('kot', 'gatito', { id: 'word-kot' }),                                                                   // conflicto (mismo id, otro contenido)
    word('Kot', 'gato', { id: 'otro-id' }),                                                                      // posible duplicado
    word('pies', 'perro'),                                                                                       // nuevo
    word('Pies', 'perro', { id: 'pies-bis' }),                                                                   // duplicado en archivo
    { type: 'word' },                                                                                            // inválido
  ])), {});
  assertEqual(plan.counts, { new: 1, same: 0, conflict: 1, 'possible-duplicate': 1, 'duplicate-in-file': 1, invalid: 1 });
  assertEqual(await snapshot(db), before);
  db.close();
});
test('importar: acciones por defecto conservan los datos del usuario (solo se añade lo nuevo)', async () => {
  const db = await freshDb(); await seedDb(db);
  const plan = await importer.analyzeImport(db, text(env([word('kot', 'OTRO', { id: 'word-kot' }), word('pies', 'perro')], { source: 'chatgpt' })));
  const report = await importer.applyImport(db, plan, { now: T0 });
  assertEqual([report.added, report.skipped], [1, 1]);
  assertEqual((await db.get('items', 'word-kot')).es, 'gato');
  const pies = await db.get('items', 'word-pies');
  assertEqual([pies.source, pies.status], ['chatgpt', undefined]);
  db.close();
});
test('importar: reemplazar conserva fecha de creación, estado y notas del usuario; "ambos" crea una copia', async () => {
  const db = await freshDb(); await seedDb(db);
  await items.updateItem(db, 'word-kot', { notes: 'mi nota', status: 'learned' });
  const plan = await importer.analyzeImport(db, text(env([word('kot', 'gato doméstico', { id: 'word-kot' })])));
  const entry = plan.entries[0];
  assertEqual(entry.status, 'conflict');
  importer.setAction(entry, 'replace');
  await importer.applyImport(db, plan, { now: T0 });
  const k = await db.get('items', 'word-kot');
  assertEqual([k.es, k.notes, k.status, k.createdAt], ['gato doméstico', 'mi nota', 'learned', '2026-11-01T00:00:00.000Z']);
  assertEqual((await db.get('reviews', 'word-kot')).repetitions, 2); // el progreso no se toca

  const plan2 = await importer.analyzeImport(db, text(env([word('kot', 'versión B', { id: 'word-kot' })])));
  importer.setAction(plan2.entries[0], 'both');
  await importer.applyImport(db, plan2, {});
  assertEqual((await db.getAll('items')).filter((i) => i.pl === 'kot').length, 2);
  assertEqual((await db.get('items', 'word-kot')).es, 'gato doméstico');
  await assertThrows(() => importer.setAction(plan2.entries[0], 'add'), 'no permitida');
  db.close();
});
test('importar: id repetido dentro del mismo archivo se marca inválido y contenido idéntico es "same"', async () => {
  const db = await freshDb(); await seedDb(db);
  const same = { ...(await db.get('items', 'word-kot')) };
  const plan = await importer.analyzeImport(db, text(env([same, word('a', 'b', { id: 'dup' }), word('c', 'd', { id: 'dup' })])));
  assertEqual([plan.entries[0].status, plan.entries[1].status, plan.entries[2].status], ['same', 'new', 'invalid']);
  db.close();
});
test('importar dos veces el mismo archivo no duplica (ids generados determinísticos)', async () => {
  const db = await freshDb();
  const file = text(env([word('łódź', 'barco'), { type: 'phrase', pl: 'Dzień dobry', es: 'Buenos días' }]));
  const r1 = await importer.applyImport(db, await importer.analyzeImport(db, file));
  const r2 = await importer.applyImport(db, await importer.analyzeImport(db, file));
  assertEqual([r1.added, r2.added, await db.count('items')], [2, 0, 2]);
  assert(await db.get('items', 'word-lodz'));
  db.close();
});
test('importar: selección por categoría y elementos inválidos se informan sin bloquear al resto', async () => {
  const db = await freshDb();
  const plan = await importer.analyzeImport(db, text(env([
    word('kot', 'gato', { category: 'animales' }), word('pies', 'perro', { category: 'animales' }),
    word('woda', 'agua', { category: 'comida' }), { type: 'xxx', pl: 'mal' },
  ])));
  assertEqual(importer.previewCategories(plan), [{ name: 'animales', count: 2 }, { name: 'comida', count: 1 }]);
  importer.setCategorySelected(plan, 'animales', false);
  const report = await importer.applyImport(db, plan);
  assertEqual([report.added, report.skipped, report.invalid], [1, 2, 1]);
  assertEqual((await db.getAll('items')).map((i) => i.pl), ['woda']);
  db.close();
});
test('importar: no se importan repasos sobre los existentes ni sesiones sin terminar', async () => {
  const db = await freshDb(); await seedDb(db);
  const plan = await importer.analyzeImport(db, text(env([word('kot', 'gato', { id: 'word-kot' }), word('pies', 'perro', { id: 'word-pies' })], {
    reviews: [{ itemId: 'word-kot', repetitions: 99 }, { itemId: 'word-pies', repetitions: 1 }, { itemId: 'fantasma', repetitions: 1 }],
    mistakes: [{ id: 'm-x', category: 'casos', userAnswer: 'a', expected: 'b', at: '2026-11-01T00:00:00Z' }],
    sessions: [{ id: 'abierta', startedAt: '2026-11-01T00:00:00Z' }, { id: 'cerrada', startedAt: '2026-11-01T00:00:00Z', finishedAt: '2026-11-01T00:10:00Z' }],
  })));
  const report = await importer.applyImport(db, plan);
  assertEqual([report.reviewsAdded, report.mistakesAdded, report.sessionsAdded], [1, 1, 1]);
  assertEqual((await db.get('reviews', 'word-kot')).repetitions, 2);
  assert(!(await db.get('reviews', 'fantasma')) && !(await db.get('sessions', 'abierta')));
  db.close();
});
test('importar: errores de lectura son mensajes claros', async () => {
  const db = await freshDb();
  await assertThrows(() => importer.analyzeImport(db, '{no json'), 'JSON válido');
  await assertThrows(() => importer.analyzeImport(db, '   '), 'vacío');
  await assertThrows(() => importer.analyzeImport(db, 'x'.repeat(5 * 1024 * 1024 + 1)), 'límite');
  await assertThrows(() => importer.analyzeImport(db, text({ ...env([]), schemaVersion: 99 })), 'más nueva');
  await assertThrows(() => importer.analyzeImport(db, text({ format: 'otro', items: [] })), 'No es un archivo');
  await assertThrows(() => importer.analyzeImport(db, '# Apuntes', { filename: 'a.md' }), 'Markdown');
  const blocked = await importer.analyzeImport(db, text({ format: 'polski-lab', schemaVersion: 1 }));
  assert(blocked.blocked);
  await assertThrows(() => importer.applyImport(db, blocked), 'errores');
  db.close();
});
test('importar: huella inválida bloquea salvo confirmación explícita', async () => {
  const db = await freshDb(); await seedDb(db);
  const file = JSON.parse(exporter.serialize(await exporter.exportLibrary(db)));
  file.items.push(word('nuevo', 'new'));
  const other = await freshDb();
  const plan = await importer.analyzeImport(other, text(file));
  assertEqual(plan.checksum, { present: true, valid: false });
  await assertThrows(() => importer.applyImport(other, plan), 'huella');
  assertEqual(await other.count('items'), 0);
  assertEqual((await importer.applyImport(other, plan, { allowBadChecksum: true })).added, 4);
  db.close(); other.close();
});
test('importar: una escritura fallida no deja datos a medias (atómico)', async () => {
  const db = await freshDb();
  const plan = await importer.analyzeImport(db, text(env([word('kot', 'gato'), word('pies', 'perro')])));
  delete plan.entries[1].item.id; // fuerza un error de escritura en el segundo elemento
  await assertThrows(() => importer.applyImport(db, plan));
  assertEqual(await db.count('items'), 0);
  db.close();
});
test('importar CSV pasa por la misma vista previa y detección de duplicados', async () => {
  const db = await freshDb(); await seedDb(db);
  const plan = await importer.analyzeImport(db, 'polaco,español,tipo\nkot,gato,palabra\nwoda,agua,palabra\n', { filename: 'vocab.csv' });
  assertEqual([plan.counts.new, plan.counts.conflict], [1, 1]); // "kot" genera el id word-kot, que ya existe con otro contenido
  assertEqual(plan.envelope.source, 'imported');
  db.close();
});

// --- Sesión de estudio ---
async function studyDb() {
  const db = await freshDb();
  await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato', status: 'learning' });
  await items.createItem(db, { type: 'verb', pl: 'mieć', es: 'tener', status: 'learning', data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz' } } } });
  await items.createItem(db, { type: 'phrase', pl: 'Jak się masz dzisiaj', es: '¿Cómo estás hoy?', status: 'learned' });
  await items.createItem(db, { type: 'word', pl: 'pies', es: 'perro' });
  await items.createItem(db, { type: 'word', pl: 'woda', es: 'agua' });
  return db;
}
test('sesión: arma pasos en orden (repaso, errores, recuperación, frases) y nuevos solo si se piden', async () => {
  const db = await studyDb();
  await recordMistake(db, { itemId: 'word-kot', category: 'vocabulario', userAnswer: 'x', expected: 'kot' });
  const q = await session.buildQueue(db, 'study', { now: T0, rng: seeded() });
  const order = q.map((s) => s.step);
  assert(order.indexOf('review') === 0, order.join());
  assert(!order.includes('new'));
  const ranks = { review: 0, errors: 1, retrieval: 2, sentences: 3 };
  assertEqual([...order].sort((a, b) => ranks[a] - ranks[b]), order);
  const withNew = await session.buildQueue(db, 'study', { now: T0, rng: seeded(), newCount: 2 });
  assertEqual(withNew.filter((s) => s.step === 'new').map((s) => s.exercise.itemId), ['word-pies', 'word-woda']);
  db.close();
});
test('sesión: sin material devuelve null; modos errores y frases', async () => {
  const db = await freshDb();
  assertEqual(await session.startSession(db, 'study'), null);
  await db.close();
  const db2 = await studyDb();
  assertEqual((await session.buildQueue(db2, 'errors')).length, 0);
  assert((await session.buildQueue(db2, 'sentences')).length >= 1);
  await assertThrows(() => session.buildQueue(db2, 'raro'), 'desconocido');
  db2.close();
});
test('sesión: responder bien actualiza repaso y estado; fallar registra el error con la categoría elegida', async () => {
  const db = await studyDb();
  let s = await session.startSession(db, 'review', { now: T0, rng: seeded() });
  const first = s.queue[0].exercise.itemId;
  s = await session.submitAnswer(db, s, { result: 'good', userAnswer: 'ok', now: T0 });
  const rv = await db.get('reviews', first);
  assertEqual([rv.repetitions, rv.intervalDays, s.index], [1, 1, 1]);

  const second = s.queue[1].exercise;
  s = await session.submitAnswer(db, s, { result: 'again', userAnswer: 'zzz', category: 'genero', now: T0 });
  const [m] = await listMistakes(db);
  assertEqual([m.category, m.userAnswer, m.itemId, m.expected], ['genero', 'zzz', second.itemId, second.answers[0]]);
  assertEqual((await db.get('reviews', second.itemId)).lapses, 1);
  assertEqual((await db.get('items', second.itemId)).status, 'learning');
  db.close();
});
test('sesión: se puede interrumpir y retomar; terminar la cierra', async () => {
  const db = await studyDb();
  let s = await session.startSession(db, 'review', { now: T0, rng: seeded() });
  s = await session.submitAnswer(db, s, { result: 'good', now: T0 });
  const resumed = await session.getUnfinishedSession(db);
  assertEqual([resumed.id, resumed.index, resumed.queue.length], [s.id, 1, s.queue.length]);
  const done = await session.finishSession(db, resumed, T0);
  assertEqual(await session.getUnfinishedSession(db), null);
  assertEqual(session.sessionSummary(done).total, 1);
  db.close();
});
test('sesión: acertar en la práctica de errores resuelve el error; el contenido nuevo pasa a "en aprendizaje"', async () => {
  const db = await studyDb();
  await recordMistake(db, { itemId: 'word-kot', category: 'vocabulario', userAnswer: 'x', expected: 'kot' });
  let s = await session.startSession(db, 'errors', { now: T0, rng: seeded() });
  assertEqual(s.queue[0].step, 'errors');
  s = await session.submitAnswer(db, s, { result: 'good', now: T0 });
  assertEqual((await listMistakes(db, { resolved: false })).length, 0);
  assertEqual((await listMistakes(db)).length, 1); // el historial se conserva

  const before = await session.startSession(db, 'review', { now: T0, rng: seeded() });
  const extended = await session.addNewToSession(db, before, 2, T0);
  const newIdx = extended.queue.findIndex((q) => q.step === 'new');
  const asNew = { ...extended, index: newIdx };
  await session.submitAnswer(db, asNew, { result: 'good', now: T0 });
  const pid = extended.queue[newIdx].exercise.itemId;
  assertEqual((await db.get('items', pid)).status, 'learning');
  assertEqual((await db.get('reviews', pid)).intervalDays, 1);
  db.close();
});
test('sesión: error de respuesta con la sesión terminada', async () => {
  const db = await studyDb();
  let s = await session.startSession(db, 'review', { now: T0, rng: seeded() });
  s = { ...s, index: s.queue.length };
  await assertThrows(() => session.submitAnswer(db, s, { result: 'good' }), 'más pasos');
  db.close();
});
