// Diario guiado, etapa 1: campos opcionales de las entradas (tema, nivel, respuestas, correcciones,
// palabras nuevas), compatibilidad con entradas anteriores y exportación/importación.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { validateEnvelope, validateJournalEntry } from '../js/data/validate.js';
import * as J from '../js/services/journal.js';
import * as exporter from '../js/services/exporter.js';
import * as importer from '../js/services/importer.js';

const T = (s) => new Date(s);
const paths = (e) => validateJournalEntry(e).errors.map((x) => x.path);
const old = { id: 'd1', date: '2026-11-28', original: 'Mam kota.' };
const full = {
  ...old, topic: 'moj-dzien', level: 2, newWords: ['word-obiad'],
  answers: [{ q: 'Co jadłeś?', qEs: '¿Qué comiste?', a: 'Jadłem zupę.' }],
  corrections: [{ text: 'Mam kota.', explanations: ['Acusativo.'], improved: 'Mam małego kota.', translation: 'Tengo un gato pequeño.', newWords: ['mały'], at: '2026-11-28T10:00:00Z' }],
};

test('diario guiado: una entrada anterior (sin campos nuevos) sigue siendo válida', () => {
  assertEqual(validateJournalEntry(old).errors, []);
  assertEqual(validateJournalEntry({ ...old, corrected: 'Mam kota.', explanations: [{ text: 'x' }], source: 'manual' }).errors, []);
});

test('diario guiado: valida tema, nivel, respuestas, correcciones y palabras nuevas', () => {
  assertEqual(validateJournalEntry(full).errors, []);
  assertEqual(validateJournalEntry({ ...old, topic: null, level: null, answers: null, corrections: null, newWords: null }).errors, [], 'null equivale a ausente:');
  assert(paths({ ...old, level: 4 }).includes('entry.level'));
  assert(paths({ ...old, level: 'A1' }).includes('entry.level'));
  assert(paths({ ...old, topic: 5 }).includes('entry.topic'));
  assert(paths({ ...old, answers: 'x' }).includes('entry.answers'));
  assert(paths({ ...old, answers: [{ q: 'a' }] }).includes('entry.answers[0].a'));
  assert(paths({ ...old, answers: [3] }).includes('entry.answers[0]'));
  assert(paths({ ...old, corrections: [{ improved: 'x' }] }).includes('entry.corrections[0].text'));
  assert(paths({ ...old, corrections: [{ text: 'x', explanations: 'y' }] }).includes('entry.corrections[0].explanations'));
  assert(paths({ ...old, corrections: [{ text: 'x', at: 'ayer' }] }).includes('entry.corrections[0].at'));
  assert(paths({ ...old, newWords: ['ok', ''] }).includes('entry.newWords[1]'));
  assert(paths({ ...old, corrections: Array.from({ length: 51 }, () => ({ text: 'x' })) }).includes('entry.corrections'));
});

test('diario guiado: los campos desconocidos de entradas futuras no son error', () => {
  assertEqual(validateJournalEntry({ ...full, campoFuturo: { a: 1 } }).errors, []);
});

test('diario guiado: el sobre con entradas nuevas y antiguas valida', () => {
  const env = { format: 'polski-lab', schemaVersion: 2, exportKind: 'partial', items: [], journal: [old, full, { ...full, id: 'd2' }] };
  assertEqual(validateEnvelope(env).errors, []);
  const bad = { ...env, journal: [{ ...old, level: 9 }] };
  assert(validateEnvelope(bad).errors.some((e) => e.path === 'journal[0].level'));
});

test('diario guiado: guarda tema, nivel y respuestas; sin ellos la entrada queda como antes', async () => {
  const db = await freshDb();
  const plain = await J.createEntry(db, { original: 'Mam kota.', now: T('2026-11-28T10:00:00') });
  assertEqual(['topic', 'level', 'answers'].filter((k) => k in plain), [], 'no añade campos vacíos:');
  const g = await J.createEntry(db, { original: 'Jadłem zupę.', topic: 'moj-dzien', level: 1, answers: full.answers, now: T('2026-11-28T11:00:00') });
  const stored = await db.get('journal', g.id);
  assertEqual([stored.topic, stored.level, stored.answers], ['moj-dzien', 1, full.answers]);
  await assertThrows(() => J.createEntry(db, { original: 'x', level: 7 }), 'level');
  db.close();
});

test('diario guiado: se pueden añadir correcciones y palabras nuevas; el original sigue inmutable', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Dzisiaj ja pracować.' });
  const u = await J.updateEntry(db, e.id, { corrections: full.corrections, newWords: ['word-obiad'] });
  assertEqual([u.original, u.corrections.length, u.newWords], ['Dzisiaj ja pracować.', 1, ['word-obiad']]);
  assertEqual((await db.get('journal', e.id)).corrections[0].improved, 'Mam małego kota.');
  for (const k of ['original', 'topic', 'level', 'answers']) await assertThrows(() => J.updateEntry(db, e.id, { [k]: 'x' }), 'no se puede modificar');
  await assertThrows(() => J.updateEntry(db, e.id, { corrections: [{ improved: 'sin text' }] }), 'corrections');
  db.close();
});

test('diario guiado: una entrada antigua ya guardada se lee, se corrige y se exporta sin cambios', async () => {
  const db = await freshDb();
  await db.put('journal', { ...old, createdAt: '2026-11-28T10:00:00.000Z', source: 'manual' });
  assertEqual((await J.listEntries(db)).map((x) => x.id), ['d1']);
  const u = await J.updateEntry(db, 'd1', { corrected: 'Mam kota.' });
  assertEqual([u.original, u.corrected, u.topic], ['Mam kota.', 'Mam kota.', undefined]);
  assertEqual(J.entryStats(u).words, 2);
  db.close();
});

test('diario guiado: exportar e importar conserva los campos nuevos; no sobrescribe; Markdown los muestra', async () => {
  const db = await freshDb();
  await db.put('journal', full);
  const file = JSON.parse(exporter.serialize(await exporter.exportJournal(db, { now: T('2026-11-29T00:00:00') })));
  assertEqual(validateEnvelope(file).errors, []);
  const other = await freshDb();
  const rep = await importer.applyImport(other, await importer.analyzeImport(other, JSON.stringify(file)));
  assertEqual(rep.journalAdded, 1);
  assertEqual(await other.get('journal', 'd1'), full);
  const again = await importer.applyImport(other, await importer.analyzeImport(other, JSON.stringify(file)));
  assertEqual(again.journalAdded, 0);
  const md = await exporter.exportJournalMarkdown(db);
  for (const s of ['Tema: Mój dzień', 'Nivel de escritura: 2', 'Co jadłeś? (¿Qué comiste?) → Jadłem zupę.', '**Corrección**', '- Acusativo.', 'Versión mejorada: Mam małego kota. — Tengo un gato pequeño.']) assert(md.includes(s), s);
  db.close(); other.close();
});

test('diario guiado: el backup completo conserva los campos nuevos al restaurar', async () => {
  const db = await freshDb();
  await db.put('journal', full);
  const file = JSON.parse(exporter.serialize(await exporter.exportBackup(db)));
  const other = await freshDb();
  await importer.restoreReplace(other, await importer.analyzeImport(other, JSON.stringify(file)));
  assertEqual(await other.get('journal', 'd1'), full);
  db.close(); other.close();
});

// --- Etapa 2: temas, niveles y ayudas (funciones puras) ---
import * as G from '../js/services/journal-topics.js';

test('temas: los 8 temas pedidos, con preguntas en polaco y su traducción, sin ids repetidos', () => {
  assertEqual(G.TOPICS.map((t) => t.pl), ['Mój dzień', 'Moje uczucia', 'Moja rodzina', 'Moje hobby', 'Jedzenie', 'Pogoda', 'Moje plany', 'Moje wspomnienia']);
  assertEqual(new Set(G.TOPICS.map((t) => t.id)).size, 8);
  for (const t of G.TOPICS) {
    assert(t.es && t.questions.length >= 4 && t.questions.length <= 8, t.id);
    for (const q of t.questions) assert(q.pl.endsWith('?') && q.es.startsWith('¿') && q.es.endsWith('?'), q.pl);
  }
  assertEqual(G.topicById('moj-dzien').questions.map((q) => q.pl), ['Co dzisiaj robiłeś?', 'Co jadłeś?', 'Co piłeś?', 'Gdzie byłeś?', 'Jak się czujesz?', 'Co chcesz robić jutro?']);
  assertEqual(G.topicTitle('moje-hobby'), 'Moje hobby');
  assertEqual(G.topicTitle('tema-futuro'), 'tema-futuro', 'un id desconocido se muestra tal cual:');
});

test('niveles: tres niveles; el 2 trae los conectores pedidos y el 3 fórmulas de opinión', () => {
  assertEqual(G.WRITING_LEVELS.map((l) => l.level), [1, 2, 3]);
  assertEqual(G.levelInfo(2).helpers.map((x) => x.pl), ['i', 'ale', 'ponieważ', 'potem', 'również']);
  assertEqual(G.levelInfo(1).helpers, []);
  assert(G.levelInfo(3).helpers.some((x) => x.pl === 'Myślę, że'));
  assertEqual(G.levelInfo(99).level, 1, 'nivel desconocido → básico:');
  for (const l of G.WRITING_LEVELS) for (const x of l.helpers) assert(x.es && x.example && x.exampleEs, x.pl);
});

test('niveles: el empujón orienta según el texto y nunca bloquea', () => {
  assert(G.levelNudge(1, '').includes('Una idea por frase'));
  assert(G.levelNudge(1, 'Mam kota. Lubię go. Jest mały.').includes('nivel 2'));
  assert(G.levelNudge(2, 'Mam kota.').includes('i, ale o ponieważ'));
  assert(G.levelNudge(2, 'Mam kota, ale nie mam psa. Potem śpię.').includes('ale, potem'));
  assertEqual(G.usedConnectors('Lubię kawę, ponieważ jest dobra. Również herbatę.'), ['ponieważ', 'również'], 'sin diacríticos también:');
  assertEqual(G.usedConnectors('Lubie kawe, poniewaz jest dobra. Rowniez herbate.'), ['ponieważ', 'również']);
  assertEqual(G.usedConnectors('imię'), [], 'solo palabras completas:');
  assert(G.levelNudge(3, 'Mam kota.').includes('opinión o un motivo'));
  assert(G.levelNudge(3, 'Myślę, że to dobrze.').includes('Ya expresas'));
});

test('insertar: respeta el cursor y la selección, con espacios sensatos', () => {
  assertEqual(G.insertAt('Jem chleb', 9, 9, 'i'), { value: 'Jem chleb i', cursor: 11 });
  assertEqual(G.insertAt('Jem chleb piję', 9, 9, 'i'), { value: 'Jem chleb i piję', cursor: 11 });
  assertEqual(G.insertAt('', 0, 0, 'Myślę, że'), { value: 'Myślę, że', cursor: 9 });
  assertEqual(G.insertAt('Mam kota', 8, 8, 'i'), { value: 'Mam kota i', cursor: 10 });
  assertEqual(G.insertAt('Mam kota.', 8, 8, 'i'), { value: 'Mam kota i.', cursor: 10 }, 'sin espacio antes de la puntuación:');
  assertEqual(G.insertAt('Mam XXX psa', 4, 7, 'kota').value, 'Mam kota psa', 'reemplaza solo la selección:');
  assertEqual(G.insertAt('abc', 99, 99, 'x').value, 'abc x', 'cursor fuera de rango:');
});

test('respuestas: solo se guardan las que tienen contenido y se añaden al texto sin tocar lo escrito', () => {
  const t = G.topicById('moj-dzien');
  const ans = ['  Pracowałem.  ', '', undefined, 'W domu.'];
  assertEqual(G.cleanAnswers(t, ans), [
    { q: 'Co dzisiaj robiłeś?', qEs: '¿Qué hiciste hoy?', a: 'Pracowałem.' },
    { q: 'Gdzie byłeś?', qEs: '¿Dónde estuviste?', a: 'W domu.' },
  ]);
  assertEqual(G.cleanAnswers(null, ans), [], 'sin tema no hay respuestas:');
  assertEqual(G.appendAnswer('Dzisiaj pracuję.', 'Jadłem zupę.'), 'Dzisiaj pracuję.\nJadłem zupę.');
  assertEqual(G.appendAnswer('Hola  \n', ' x '), 'Hola\nx');
  assertEqual(G.appendAnswer('', 'x'), 'x');
  assertEqual(G.appendAnswer('Texto', '   '), 'Texto');
  for (const a of G.cleanAnswers(t, ans)) assertEqual(validateJournalEntry({ ...old, answers: [a] }).errors, []);
});
