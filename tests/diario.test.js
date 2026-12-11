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

// --- Etapa 5: corrector (reglas locales + puente con ChatGPT) ---
import * as CK from '../js/services/journal-checker.js';

const knowledgeOf = async (extra = []) => CK.buildKnowledge([...(await readJson(PACK)).items, ...extra]);
const accept = (list, ...ids) => new Map(list.filter((s) => ids.includes(s.id)).map((s) => [s.id, s.to]));
const find = (list, from, kind) => list.find((s) => s.from.trim() === from && (!kind || s.kind === kind));

test('corrector: el ejemplo pedido (Dzisiaj ja pracować i potem jeść obiad) → pracuję / jem, conservando el pronombre', async () => {
  const k = await knowledgeOf();
  const text = 'Dzisiaj ja pracować i potem jeść obiad.';
  const list = CK.checkText(text, k);
  const prac = find(list, 'pracować', 'gramatica');
  assertEqual([prac.to, prac.mistake], ['pracuję', { category: 'conjugacion', itemId: 'verb-pracowac', tense: 'present', person: 'ja' }]);
  assert(prac.explanation.includes('infinitivo') && prac.explanation.includes('pracuję'));
  const jesc = find(list, 'jeść', 'aviso');
  assertEqual(jesc.options.map((o) => o.text), ['jem', 'jesz', 'je', 'jemy', 'jecie', 'jedzą'], 'el aviso ofrece las formas, sin corregir solo:');
  assert(jesc.options[0].label.includes('como antes'), 'la persona de «ja» va primero');
  assertEqual(CK.applyAccepted(text, list, accept(list, prac.id)), 'Dzisiaj ja pracuję i potem jeść obiad.', 'solo lo aceptado cambia:');
  const all = new Map([[prac.id, 'pracuję'], [jesc.id, 'jem'], [find(list, 'ja', 'estilo').id, '']]);
  assertEqual(CK.applyAccepted(text, list, all), 'Dzisiaj pracuję i potem jem obiad.', 'con la sugerencia de estilo, el resultado del ejemplo:');
  assertEqual(find(list, 'ja', 'estilo').to, '');
});

test('corrector: forma de otra persona con pronombre (ja pracujesz, ty mam) y sin falsos positivos', async () => {
  const k = await knowledgeOf();
  const one = (t) => CK.checkText(t, k).filter((s) => s.kind === 'gramatica').map((s) => `${s.from}→${s.to}`);
  assertEqual(one('Dzisiaj ja pracujesz.'), ['pracujesz→pracuję']);
  assertEqual(one('Dzisiaj ty mam kota.'), ['mam→masz']);
  assertEqual(one('Dzisiaj oni jedzą obiad.'), [], 'forma correcta:');
  assertEqual(one('Dzisiaj ja pracuję.'), []);
  assertEqual(one('Wczoraj ja pracowałem.'), [], 'el pasado no está en la tabla: no se toca:');
  assertEqual(one('Dzisiaj ja jest w domu.'), ['jest→jestem'], 'forma de otra persona del mismo verbo:');
});

test('corrector: no toca infinitivos legítimos ni textos correctos', async () => {
  const k = await knowledgeOf();
  const aviso = (t) => CK.checkText(t, k).filter((s) => s.kind === 'aviso' || s.kind === 'gramatica');
  assertEqual(aviso('Chcę pracować.'), []);
  assertEqual(aviso('Dzisiaj lubię jeść.'), [], 'tras un verbo que lleva infinitivo:');
  assertEqual(aviso('Nie lubię pracować.'), []);
  assertEqual(aviso('Dzisiaj idę jeść.'), [], 'tras una forma verbal conocida:');
  assertEqual(aviso('Pracować jest dobre.'), [], 'infinitivo como sujeto al abrir frase:');
  assertEqual(CK.checkText('Dzisiaj pracuję i potem jem obiad.', k), []);
  assertEqual(aviso('Dzisiaj pracować.').map((s) => s.from), ['pracować'], 'esto sí se avisa:');
});

test('corrector: sin verbos en la biblioteca no inventa nada (solo estilo)', () => {
  const k = CK.buildKnowledge([]);
  const list = CK.checkText('dzisiaj ja pracować', k);
  assertEqual([...new Set(list.map((s) => s.kind))], ['estilo']);
  assert(!list.some((s) => s.from === 'pracować'));
});

test('corrector: diacríticos solo con una lectura conocida; es informativo y no pisa palabras conocidas', () => {
  const lib = [{ id: 'a', type: 'phrase', pl: 'Piję kawę', es: 'x' }, { id: 'b', type: 'word', pl: 'łąka', es: 'prado' }, { id: 'c', type: 'word', pl: 'laka', es: 'laca' },
    { id: 'd', type: 'word', pl: 'kot', es: 'gato' }, { id: 'e', type: 'word', pl: 'się', es: 'se' }];
  const k = CK.buildKnowledge(lib);
  const o = (t) => CK.checkText(t, k).filter((s) => s.kind === 'ortografia');
  const kawe = o('Mam kawe.')[0];
  assertEqual([kawe.from, kawe.to, kawe.info], ['kawe', 'kawę', true]);
  assert(kawe.explanation.includes('teclado sin caracteres polacos') && kawe.explanation.includes('rechaza la sugerencia'));
  assertEqual(o('Pije kawe.').map((s) => s.from), ['Pije', 'kawe'], 'con poco vocabulario conocido puede sugerir de más: por eso se puede rechazar:');
  assertEqual(o('Lubie kota.'), [], 'sin candidato conocido:');
  assertEqual(o('Mam laka.'), [], 'laka es conocida: no se toca:');
  assertEqual(o('Mam kota. Kawe.').map((s) => s.to), ['Kawę'], 'conserva la mayúscula:');
  assertEqual(o('Mam sie dobrze.').map((s) => s.to), ['się']);
  assertEqual(o('Mam kawę.'), []);
});

test('corrector: palabra repetida, mayúscula y signo final son estilo y se pueden aplicar', () => {
  const k = CK.buildKnowledge([]);
  const t = 'dzisiaj jem jem obiad\nW domu.';
  const list = CK.checkText(t, k);
  assertEqual(list.map((s) => [s.kind, s.from, s.to]), [['estilo', 'dzisiaj', 'Dzisiaj'], ['estilo', ' jem', ''], ['estilo', '', '.']]);
  const all = new Map(list.map((s) => [s.id, s.to]));
  assertEqual(CK.applyAccepted(t, list, all), 'Dzisiaj jem obiad.\nW domu.');
  assertEqual(CK.applyAccepted(t, list, new Map()), t, 'sin aceptar nada, el texto no cambia:');
  assertEqual(CK.checkText('Mam kota. Jest mały.', k), []);
  assertEqual(CK.checkText('', k), []);
});

test('corrector: aplicar sugerencias no muta el original y las que se pisan se resuelven por prioridad', async () => {
  const k = await knowledgeOf([{ id: 'z', type: 'word', pl: 'obiad', es: 'almuerzo' }]);
  const t = 'ja pracować';
  const frozen = `${t}`;
  const list = CK.checkText(t, k);
  CK.applyAccepted(t, list, new Map(list.map((s) => [s.id, s.to ?? s.options[0].text])));
  assertEqual(t, frozen);
  assert(list.every((s, i) => i === 0 || list[i - 1].start <= s.start), 'ordenadas por posición:');
  const pr = find(list, 'ja');
  assertEqual(pr?.kind, 'estilo', 'mayúscula de «ja» al abrir frase');
  assert(!list.some((s) => s.kind === 'estilo' && s.from === 'ja ' ), 'no ofrece quitar el pronombre al abrir frase:');
});

test('puente: el prompt lleva el texto, el nivel y el formato de respuesta', () => {
  const p = CK.buildPrompt({ text: '  Dzisiaj ja pracować.  ', level: 2 });
  for (const s of ['A1-A2', 'intermedio', 'Dzisiaj ja pracować.', '"corrected"', '"errors"', '"improved"', '"translation"', '"newWords"', 'No añadas información', 'SOLO con un objeto JSON']) assert(p.includes(s), s);
  assert(CK.buildPrompt({ text: 'x' }).includes('básico'));
});

const REPLY = {
  corrected: 'Dzisiaj pracuję i potem jem obiad.',
  errors: [
    { from: 'ja pracować', to: 'pracuję', kind: 'gramática', category: 'conjugacion', explanation: 'Infinitivo → primera persona.' },
    { from: 'jeść', to: 'jem', kind: 'gramatica', category: 'inventada', explanation: 'Primera persona.' },
    { from: 'obiad', to: 'obiad w domu', kind: 'estilo', explanation: 'Detalle.' },
    { from: 'nie está', to: 'x', kind: 'gramatica', explanation: 'No aparece.' },
    { from: 'a', to: 'b', kind: 'gramatica' },
    { from: 5, to: 'x' },
  ],
  improved: 'Dzisiaj pracuję, a potem jem obiad w domu.', translation: 'Hoy trabajo y después almuerzo en casa.',
  newWords: [{ pl: 'w domu', es: 'en casa' }, { pl: '', es: 'x' }, { pl: 'x' }],
};
const ORIG = 'Dzisiaj ja pracować i potem jeść obiad.';

test('puente: lee una respuesta válida (con ```json), localiza fragmentos y valida cada campo', () => {
  const r = CK.parseReply('Aquí tienes:\n```json\n' + JSON.stringify(REPLY) + '\n```', ORIG);
  assertEqual(r.ok, true);
  assertEqual([r.corrected, r.improved, r.translation], [REPLY.corrected, REPLY.improved, REPLY.translation]);
  assertEqual(r.newWords, [{ pl: 'w domu', es: 'en casa' }], 'solo palabras completas:');
  const byFrom = (f) => r.suggestions.find((s) => s.from === f);
  assertEqual([byFrom('ja pracować').kind, byFrom('ja pracować').start, byFrom('ja pracować').end], ['gramatica', 8, 19], '«gramática» con acento se normaliza:');
  assertEqual(byFrom('ja pracować').mistake, { category: 'conjugacion' });
  assertEqual(byFrom('jeść').mistake, undefined, 'categoría inventada → sin error asociado:');
  assertEqual(byFrom('obiad').mistake, undefined, 'el estilo no crea errores:');
  assertEqual(byFrom('nie está').manual, true);
  assert(r.notes.some((n) => n.includes('aplicar solas')) && r.notes.some((n) => n.includes('no se pudo leer')));
  const acc = new Map(r.suggestions.filter((s) => !s.manual).map((s) => [s.id, s.to]));
  assertEqual(CK.applyAccepted(ORIG, r.suggestions, acc), 'Dzisiaj pracuję i potem jem obiad w domu.');
});

test('puente: respuestas inválidas se rechazan con un mensaje claro y el contenido nunca se ejecuta', () => {
  assert(CK.parseReply('', ORIG).error.includes('Pega'));
  assert(CK.parseReply('hola', ORIG).error.includes('JSON'));
  assert(CK.parseReply('{ esto no es json }', ORIG).error.includes('no es un JSON válido'));
  assert(CK.parseReply('[1,2]', ORIG).ok === false);
  assert(CK.parseReply(`{"x":"${'a'.repeat(31000)}"}`, ORIG).error.includes('demasiado larga'));
  const evil = CK.parseReply(JSON.stringify({ errors: [{ from: 'ja', to: '<img src=x onerror=alert(1)>', kind: 'estilo', explanation: '<script>x</script>' }], improved: '__proto__' }), ORIG);
  assertEqual(evil.ok, true);
  assertEqual(evil.suggestions[0].to, '<img src=x onerror=alert(1)>', 'se conserva como texto (la interfaz lo inserta como texto):');
  assertEqual(CK.parseReply('{"errors":"no"}', ORIG).suggestions, []);
  assertEqual(CK.parseReply(JSON.stringify({ errors: Array.from({ length: 80 }, (_, i) => ({ from: `w${i}`, to: 'x', kind: 'estilo' })) }), 'w1 w2').suggestions.filter((s) => !s.manual).length, 2);
  assertEqual(CK.newWordItem({ pl: 'w domu', es: 'en casa' }).type, 'phrase');
  assertEqual(CK.newWordItem({ pl: 'dom', es: 'casa' }).type, 'word');
});

test('corrección guardada: queda el original intacto, el texto corregido aparte y el historial; errores solo si se piden', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: ORIG, level: 1 });
  const m = { category: 'conjugacion', fragment: 'pracować', expected: 'pracuję', explanation: 'Infinitivo.', detection: 'rule', itemId: 'verb-pracowac', tense: 'present', person: 'ja' };
  const r = await J.saveCorrection(db, e.id, { corrected: 'Dzisiaj pracuję i potem jem obiad.', explanations: ['Infinitivo.'], improved: 'Dzisiaj pracuję, a potem jem obiad w domu.', translation: 'Hoy trabajo.', newWords: ['w domu'], newWordIds: ['phrase-w-domu'], mistakes: [m], now: T('2026-12-03T10:00:00Z') });
  const s = await db.get('journal', e.id);
  assertEqual([s.original, s.corrected, s.newWords], [ORIG, 'Dzisiaj pracuję i potem jem obiad.', ['phrase-w-domu']]);
  assertEqual(s.corrections, [{ text: 'Dzisiaj pracuję i potem jem obiad.', explanations: ['Infinitivo.'], improved: 'Dzisiaj pracuję, a potem jem obiad w domu.', translation: 'Hoy trabajo.', newWords: ['w domu'], at: '2026-12-03T10:00:00.000Z' }]);
  const [mk] = await J.mistakesOf(db, e.id);
  assertEqual([mk.journalId, mk.detection, mk.category, mk.itemId, mk.tense, mk.person, mk.userAnswer, mk.expected, mk.exerciseKind], [e.id, 'rule', 'conjugacion', 'verb-pracowac', 'present', 'ja', 'pracować', 'pracuję', 'journal']);
  assertEqual(r.mistakes.length, 1);
  await J.saveCorrection(db, e.id, { corrected: 'Dzisiaj pracuję i potem jeść obiad.' });
  const s2 = await db.get('journal', e.id);
  assertEqual([s2.corrections.length, (await J.mistakesOf(db, e.id)).length, s2.original], [2, 1, ORIG], 'sin mistakes pedidos no se crean:');
  assertEqual((await validateEnvelope({ format: 'polski-lab', schemaVersion: 2, exportKind: 'partial', items: [], journal: [s2] })).errors, []);
  db.close();
});

test('corrección guardada: sin cambios no se guarda; solo la versión mejorada sí; límite de 50', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Mam kota.' });
  await assertThrows(() => J.saveCorrection(db, e.id, { corrected: 'Mam kota.' }), 'nada que guardar');
  await assertThrows(() => J.saveCorrection(db, 'no-existe', { corrected: 'x' }), 'No existe');
  const r = await J.saveCorrection(db, e.id, { corrected: 'Mam kota.', improved: 'Mam małego kota.' });
  assertEqual([r.entry.corrected, r.entry.corrections[0].text, r.entry.corrections[0].improved], [undefined, 'Mam kota.', 'Mam małego kota.'], 'solo mejorada: sin texto corregido inventado:');
  await db.put('journal', { ...(await db.get('journal', e.id)), corrections: Array.from({ length: 50 }, () => ({ text: 'x' })) });
  await assertThrows(() => J.saveCorrection(db, e.id, { corrected: 'Otra cosa.' }), 'máximo de 50');
  db.close();
});

// --- Etapa 6: historial y progreso ---
import * as PG from '../js/services/journal-progress.js';

const deepFreeze = (o) => { Object.values(o).forEach((v) => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
const E1 = { id: 'd1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', original: 'Jem chleb. Piję wodę.', level: 1 };
const E2 = { id: 'd2', date: '2026-11-10', createdAt: '2026-11-10T10:00:00Z', original: 'Dzisiaj pracuję, ponieważ chcę jeść obiad. Potem czytam książkę.', level: 2, newWords: ['phrase-w-domu', 'word-obiad'], corrected: 'x' };
const E3 = { id: 'd3', date: '2026-11-12', original: 'Mam kota.', newWords: ['word-obiad'] };

test('progreso: reconoce los verbos usados por infinitivo o presente y no cuenta formas ambiguas', async () => {
  const k = await knowledgeOf();
  assertEqual([...PG.verbsUsedIn(E1.original, k)].sort(), ['verb-jesc', 'verb-pic']);
  assertEqual([...PG.verbsUsedIn(E2.original, k)].sort(), ['verb-chciec', 'verb-czytac', 'verb-jesc', 'verb-pracowac']);
  assertEqual([...PG.verbsUsedIn('Mam kota.', k)], ['verb-miec']);
  assertEqual([...PG.verbsUsedIn('Wczoraj pracowałem.', k)], [], 'el pasado no está en la tabla: no se cuenta:');
  assertEqual([...PG.verbsUsedIn('', k)], []);
  const amb = CK.buildKnowledge([
    { id: 'va', type: 'verb', pl: 'aaa', es: 'x', data: { conjugation: { present: { ja: 'xx', ty: 'azz' } } } },
    { id: 'vb', type: 'verb', pl: 'bbb', es: 'x', data: { conjugation: { present: { ja: 'bzz', ty: 'xx' } } } }]);
  assertEqual([...PG.verbsUsedIn('xx azz bbb', amb)].sort(), ['va', 'vb'], 'xx es de los dos: no cuenta; azz y bbb sí:');
  assertEqual([...PG.verbsUsedIn('xx', amb)], []);
});

test('progreso: resumen (entradas, palabras, verbos, palabras nuevas) con cifras reales y sin modificar las entradas', async () => {
  const k = await knowledgeOf();
  const entries = deepFreeze([E1, E2, E3].map((e) => ({ ...e })));
  const s = PG.progressSummary(entries, k);
  assertEqual([s.entries, s.words, s.newWords, s.corrected], [3, 4 + 9 + 2, 2, 1], 'palabras nuevas distintas (word-obiad se repite):');
  assertEqual(s.verbs.map((v) => `${v.pl}:${v.entries}`), ['jeść:2', 'chcieć:1', 'czytać:1', 'mieć:1', 'pić:1', 'pracować:1'], 'más usados primero y luego alfabético:');
  assertEqual(PG.progressSummary([], k), { entries: 0, words: 0, newWords: 0, verbs: [], corrected: 0 });
  assertEqual(PG.progressSummary(entries, CK.buildKnowledge([])).verbs, [], 'sin verbos en la biblioteca no se inventan:');
});

test('progreso: cifras por entrada y comparación cronológica sin puntuar', async () => {
  const k = await knowledgeOf();
  assertEqual(PG.entryMetrics(E2, k, []), { words: 9, sentences: 2, distinctWords: 9, errors: 0, verbs: 4, connectors: 2, newWords: 2, level: 2 });
  assertEqual(PG.entryMetrics(E3, k).level, null);
  const c = PG.compareEntries(E2, E1, k); // orden de los argumentos irrelevante
  assertEqual([c.older.id, c.newer.id], ['d1', 'd2']);
  const row = (key) => c.rows.find((r) => r.key === key);
  assertEqual([row('words').a, row('words').b, row('words').delta, row('verbs').delta, row('connectors').delta], [4, 9, 5, 2, 2]);
  assertEqual(c.note, 'En la entrada más reciente hay 5 palabras más, 5 palabras distintas más, 2 verbos distintos más, 2 conectores más.');
  const back = PG.compareEntries(E1, E2, k);
  assertEqual(back.rows, c.rows, 'mismo resultado en cualquier orden:');
  const same = PG.compareEntries(E2, { ...E1, date: '2026-12-01', original: 'Mam kota.' }, k);
  assert(same.note.startsWith('Sin aumentos destacados'), 'sin crecimiento no se juzga:');
  assert(PG.evolutionNote([{ key: 'words', delta: 1 }, { key: 'verbs', delta: 0 }, { key: 'distinctWords', delta: 0 }, { key: 'connectors', delta: 0 }]).includes('1 palabra más'));
});

test('progreso: las palabras por entrada salen en orden cronológico y limitadas', () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ id: `e${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, original: 'a '.repeat(i + 1) }));
  const s = PG.wordsSeries([...many].reverse());
  assertEqual([s.length, s[0].id, s[11].id, s[11].words], [12, 'e3', 'e14', 15]);
  assertEqual(PG.wordsSeries([]), []);
});

// --- Diferencias entre texto original y corregido ---
import { diffText } from '../js/services/text-diff.js';

test('diffText marca lo incorrecto como del y lo correcto como add, y reconstruye ambos textos', () => {
  const antes = 'Ja mam kot, i lubie pies.';
  const despues = 'Ja mam kota, i lubię psa.';
  const r = diffText(antes, despues);
  assertEqual(r.filter((p) => p.type !== 'add').map((p) => p.text).join(''), antes);
  assertEqual(r.filter((p) => p.type !== 'del').map((p) => p.text).join(''), despues);
  assertEqual(r.filter((p) => p.type === 'del').map((p) => p.text), ['kot', 'lubie', 'pies']);
  assertEqual(r.filter((p) => p.type === 'add').map((p) => p.text), ['kota', 'lubię', 'psa']);
});

test('diffText: textos iguales no tienen cambios y un añadido o quitado se detecta', () => {
  assertEqual(diffText('Cześć', 'Cześć'), [{ type: 'same', text: 'Cześć' }]);
  assertEqual(diffText('', 'tak'), [{ type: 'add', text: 'tak' }]);
  assertEqual(diffText('tak', ''), [{ type: 'del', text: 'tak' }]);
});
