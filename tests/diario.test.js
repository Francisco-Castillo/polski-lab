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

// --- Etapa 3: banco de verbos ---
import * as VB from '../js/services/journal-verbs.js';
import * as inbox from '../js/services/inbox.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
async function readJson(rel) {
  const url = new URL(`../${rel}`, import.meta.url);
  if (isNode) return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8'));
  return (await fetch(url)).json();
}
const PACK = 'docs/packs/verbos-diario-a1.json';
// Tabla de referencia escrita aparte del paquete: si alguien edita una forma por error, esta prueba falla.
const PRESENTE = {
  'być': 'jestem jesteś jest jesteśmy jesteście są', 'mieć': 'mam masz ma mamy macie mają',
  'pracować': 'pracuję pracujesz pracuje pracujemy pracujecie pracują', 'jeść': 'jem jesz je jemy jecie jedzą',
  'pić': 'piję pijesz pije pijemy pijecie piją', 'robić': 'robię robisz robi robimy robicie robią',
  'iść': 'idę idziesz idzie idziemy idziecie idą', 'jeździć': 'jeżdżę jeździsz jeździ jeździmy jeździcie jeżdżą',
  'czytać': 'czytam czytasz czyta czytamy czytacie czytają', 'oglądać': 'oglądam oglądasz ogląda oglądamy oglądacie oglądają',
  'słuchać': 'słucham słuchasz słucha słuchamy słuchacie słuchają', 'lubić': 'lubię lubisz lubi lubimy lubicie lubią',
  'chcieć': 'chcę chcesz chce chcemy chcecie chcą', 'mieszkać': 'mieszkam mieszkasz mieszka mieszkamy mieszkacie mieszkają',
  'odpoczywać': 'odpoczywam odpoczywasz odpoczywa odpoczywamy odpoczywacie odpoczywają',
};

test('verbos del diario: el paquete trae los 15 verbos pedidos, válidos, con presente completo y ejemplos traducidos', async () => {
  const pack = await readJson(PACK);
  assertEqual(validateEnvelope(pack).errors, []);
  assertEqual(pack.items.map((i) => i.pl), Object.keys(PRESENTE));
  for (const v of pack.items) {
    assertEqual(Object.values(v.data.conjugation.present).join(' '), PRESENTE[v.pl], v.pl);
    assertEqual(Object.keys(v.data.conjugation.present), ['ja', 'ty', 'on_ona_ono', 'my', 'wy', 'oni_one'], v.pl);
    assert(v.es && v.examples.length >= 2 && v.examples.every((x) => x.pl && x.es), v.pl);
    assert(v.tags.includes('borrador-sin-revisar') && v.source === 'polskilab' && v.data.infinitive === v.pl, v.pl);
  }
  assertEqual(new Set(pack.items.map((i) => i.id)).size, 15);
});

test('verbos del diario: el banco lista los verbos con presente, ordenados, con las formas tal cual están', () => {
  const items = [
    { id: 'v2', type: 'verb', pl: 'żyć', es: 'vivir', data: { conjugation: { present: { ja: 'żyję', ty: 'żyjesz' } } } },
    { id: 'v1', type: 'verb', pl: 'być', es: 'ser; estar', tags: ['-yć', 'irregular'], data: { aspect: 'imperfective', conjugation: { present: { ty: 'jesteś', ja: 'jestem' } } } },
    { id: 'v3', type: 'verb', pl: 'zrobić', es: 'hacer', data: { aspect: 'perfective', conjugation: { future: { ja: 'zrobię' } } } },
    { id: 'v4', type: 'verb', pl: 'sin tabla', es: 'x' },
    { id: 'w1', type: 'word', pl: 'kot', es: 'gato' },
  ];
  const bank = VB.bankVerbs(items);
  assertEqual(bank.map((v) => v.item.id), ['v1', 'v2']);
  assertEqual(bank[0].rows, [{ person: 'ja', label: 'Ja', text: 'jestem' }, { person: 'ty', label: 'Ty', text: 'jesteś' }], 'orden de personas, sin inventar formas:');
  assertEqual(VB.verbTypeLabel(items[1]), 'imperfectivo · irregular · grupo -yć');
  assertEqual(VB.verbTypeLabel(items[0]), '');
  assertEqual(VB.searchVerbs(bank, 'SER').map((v) => v.item.id), ['v1']);
  assertEqual(VB.searchVerbs(bank, 'zyc').map((v) => v.item.id), ['v2'], 'sin diacríticos:');
  assertEqual(VB.searchVerbs(bank, '').length, 2);
  assertEqual(VB.searchVerbs(bank, 'zzz'), []);
});

test('verbos del diario: insertar una forma conjugada respeta el cursor y lo escrito', () => {
  assertEqual(G.insertAt('Dzisiaj ja ', 11, 11, 'pracuję'), { value: 'Dzisiaj ja pracuję', cursor: 18 });
  assertEqual(G.insertAt('Dzisiaj XXX w domu.', 8, 11, 'pracuję').value, 'Dzisiaj pracuję w domu.');
});

test('verbos del diario: el paquete pasa por la bandeja sin tocar la biblioteca; uno que ya existe llega como conflicto', async () => {
  const db = await freshDb();
  const text = JSON.stringify(await readJson(PACK));
  await db.put('items', { id: 'verb-byc', type: 'verb', pl: 'być', es: 'ser', data: { conjugation: { present: { ja: 'jestem' } } } });
  const r = await inbox.addToInbox(db, await importer.analyzeImport(db, text, { filename: 'verbos-diario-a1.json' }));
  assertEqual([r.added, await db.count('inbox')], [15, 15]);
  assertEqual((await db.get('items', 'verb-byc')).es, 'ser', 'la biblioteca no se toca:');
  const byc = (await inbox.classifyInbox(db, await inbox.listInbox(db))).find((c) => c.entry.item.id === 'verb-byc');
  assert(byc.status !== 'new', 'być se marca como conflicto o duplicado para que decidas:');
  const again = await inbox.addToInbox(db, await importer.analyzeImport(db, text, { filename: 'verbos-diario-a1.json' }));
  assertEqual(again.added, 0, 'enviarlo dos veces no duplica:');
  assertEqual(VB.bankVerbs(await db.getAll('items')).length, 1, 'hasta aprobarlos no están en la biblioteca:');
  db.close();
});

// --- Etapa 4: diccionario contextual ---
import * as DI from '../js/services/journal-dictionary.js';

const EXPR = 'docs/packs/expresiones-diario-a1.json';

test('diccionario: el banco básico es válido, con ejemplos traducidos, ids únicos y marcado como borrador', async () => {
  const pack = await readJson(EXPR);
  assertEqual(validateEnvelope(pack).errors, []);
  assert(pack.items.length >= 40);
  assertEqual(new Set(pack.items.map((i) => i.id)).size, pack.items.length);
  for (const i of pack.items) {
    assert(['word', 'phrase'].includes(i.type) && i.pl && i.es && i.examples?.length && i.examples.every((x) => x.pl && x.es), i.id);
    assert(i.tags.includes('borrador-sin-revisar') && i.source === 'polskilab', i.id);
  }
  const hot = pack.items.find((i) => i.pl === 'bardzo gorąco');
  assertEqual([hot.es, hot.examples[0].pl, hot.examples[0].es], ['mucho calor', 'Dzisiaj jest bardzo gorąco.', 'Hoy hace mucho calor.'], 'el ejemplo del pedido:');
});

test('diccionario: encuentra «mucho calor» → bardzo gorąco, sin diacríticos y también desde el polaco', async () => {
  const bank = (await readJson(EXPR)).items;
  const entries = DI.dictionaryEntries([], bank);
  assertEqual(DI.searchDictionary(entries, 'mucho calor').map((e) => e.item.pl), ['bardzo gorąco']);
  assertEqual(DI.searchDictionary(entries, 'MUCHO   Calor').map((e) => e.item.pl), ['bardzo gorąco']);
  assertEqual(DI.searchDictionary(entries, 'calor')[0].item.pl, 'ciepło', 'la que empieza por la consulta va antes:');
  assert(DI.searchDictionary(entries, 'calor').some((e) => e.item.pl === 'bardzo gorąco'));
  assertEqual(DI.searchDictionary(entries, 'goraco')[0].item.pl, 'bardzo gorąco');
  assertEqual(DI.searchDictionary(entries, 'estoy cansado')[0].item.pl, 'jestem zmęczony');
  assertEqual(DI.searchDictionary(entries, 'xyzzy'), []);
  assertEqual(DI.searchDictionary(entries, '   '), []);
  assert(DI.searchDictionary(entries, 'a', { limit: 3 }).length <= 3);
});

test('diccionario: la biblioteca gana sobre el banco y los elementos sin traducción o de otro tipo no cuentan', () => {
  const lib = [
    { id: 'phrase-bardzo-goraco', type: 'phrase', pl: 'bardzo gorąco', es: 'muuucho calor (mío)' },
    { id: 'w', type: 'word', pl: 'kot', es: 'gato' }, { id: 'x', type: 'word', pl: 'pies' },
    { id: 's', type: 'situation', pl: 'Sklep', es: 'tienda' }, { id: 'g', type: 'grammar', pl: 'Casos', es: 'casos' },
  ];
  const bank = [{ id: 'phrase-bardzo-goraco', type: 'phrase', pl: 'bardzo gorąco', es: 'mucho calor' }, { id: 'phrase-zimno', type: 'phrase', pl: 'zimno', es: 'frío' }];
  const e = DI.dictionaryEntries(lib, bank);
  assertEqual(e.map((x) => `${x.origin}:${x.item.pl}`), ['library:bardzo gorąco', 'library:kot', 'bank:zimno']);
  assertEqual(DI.searchDictionary(e, 'calor')[0].item.es, 'muuucho calor (mío)');
});

test('diccionario: guardar en el vocabulario crea un elemento del usuario, conserva el borrador y no duplica', async () => {
  const db = await freshDb();
  const item = (await readJson(EXPR)).items.find((i) => i.pl === 'bardzo gorąco');
  const a = await DI.saveToVocabulary(db, item);
  assertEqual([a.created, a.item.id, a.item.source, a.item.status], [true, item.id, 'polskilab', 'pending']);
  assert(a.item.tags.includes('borrador-sin-revisar') && a.item.createdAt);
  assertEqual((await db.get('items', item.id)).es, 'mucho calor');
  const b = await DI.saveToVocabulary(db, item);
  assertEqual([b.created, await db.count('items')], [false, 1]);
  await db.put('items', { id: 'otro-id', type: 'phrase', pl: 'Bardzo goraco', es: 'mío' });
  const c = await DI.saveToVocabulary(db, { ...item, id: 'nuevo' });
  assertEqual(c.created, false, 'mismo tipo y polaco sin diacríticos = ya lo tienes:');
  db.close();
});

test('diccionario: las palabras guardadas se anotan en la entrada (newWords) sin repetirse', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Dzisiaj jest bardzo gorąco.', newWords: ['phrase-bardzo-goraco', 'phrase-bardzo-goraco', 'word-zimno'] });
  assertEqual(e.newWords, ['phrase-bardzo-goraco', 'word-zimno']);
  const plain = await J.createEntry(db, { original: 'Mam kota.', newWords: [] });
  assert(!('newWords' in plain));
  db.close();
});
