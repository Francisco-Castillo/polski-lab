// Etapa 4: diario personal y modo supervivencia (con su paquete de situaciones de ejemplo).
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { validateEnvelope, validateItem, validateJournalEntry } from '../js/data/validate.js';
import * as J from '../js/services/journal.js';
import * as survival from '../js/services/survival.js';
import * as session from '../js/services/session.js';
import * as exporter from '../js/services/exporter.js';
import * as importer from '../js/services/importer.js';
import * as inbox from '../js/services/inbox.js';
import { searchAll } from '../js/services/search.js';
import { checkAnswer } from '../js/services/answers.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
async function readJson(rel) {
  const url = new URL(`../${rel}`, import.meta.url);
  if (isNode) return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8'));
  return (await fetch(url)).json();
}
const T = (s) => new Date(s);
const rngOf = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// --- Diario ---
test('diario: cuenta frases y orienta sin imponer (3 a 5 recomendadas)', () => {
  assertEqual(J.countSentences(''), 0);
  assertEqual(J.countSentences('Mam kota'), 1);
  assertEqual(J.countSentences('Mam kota. Kot jest mały! Lubię go? Tak...'), 4);
  assertEqual(J.countSentences('Dzień dobry.\nJak się masz?'), 2);
  assertEqual(J.countWords('Mam  kota.\nTak'), 3);
  assert(J.sentenceHint(0).includes('3 a 5') && J.sentenceHint(2).includes('Recomendado'));
  assertEqual(J.sentenceHint(4), '4 frases.');
  assert(J.sentenceHint(9).includes('puedes escribir las que quieras'));
});

test('diario: guarda el texto exactamente (recortado en los bordes), con fecha, id y origen; vacío no se guarda', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: '  Mam kota.\nKot jest maly.  ', now: T('2026-11-28T20:00:00') });
  assertEqual([e.original, e.date, e.id, e.source], ['Mam kota.\nKot jest maly.', '2026-11-28', 'diario-2026-11-28', 'manual']);
  assertEqual((await db.get('journal', e.id)).original, e.original, 'queda guardado tal cual (sin diacríticos corregidos):');
  await assertThrows(() => J.createEntry(db, { original: '   ' }), 'Escribe algo');
  assertEqual(await db.count('journal'), 1);
  db.close();
});

test('diario: varias entradas el mismo día no se pisan; el orden es del más reciente al más antiguo', async () => {
  const db = await freshDb();
  const a = await J.createEntry(db, { original: 'Pierwszy.', now: T('2026-11-28T08:00:00') });
  const b = await J.createEntry(db, { original: 'Drugi.', now: T('2026-11-28T21:00:00') });
  const c = await J.createEntry(db, { original: 'Trzeci.', date: '2026-11-20', now: T('2026-11-28T22:00:00') });
  assertEqual([a.id, b.id, c.id], ['diario-2026-11-28', 'diario-2026-11-28-2', 'diario-2026-11-20']);
  assertEqual((await J.listEntries(db)).map((e) => e.id), ['diario-2026-11-28-2', 'diario-2026-11-28', 'diario-2026-11-20']);
  db.close();
});

test('diario: el original es inmutable (cambiarlo es un error, no se ignora) y la corrección es aparte', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Mam kot.' });
  for (const k of ['original', 'date', 'id', 'createdAt']) await assertThrows(() => J.updateEntry(db, e.id, { [k]: 'x' }), 'no se puede modificar');
  const u = await J.updateEntry(db, e.id, { corrected: '  Mam kota.  ' });
  assertEqual([u.original, u.corrected], ['Mam kot.', 'Mam kota.']);
  const cleared = await J.updateEntry(db, e.id, { corrected: '   ' });
  assert(!('corrected' in cleared) && cleared.original === 'Mam kot.', 'vaciar la corrección no toca el original:');
  await assertThrows(() => J.updateEntry(db, 'nope', { corrected: 'x' }), 'No existe');
  db.close();
});

test('diario: marcar un error crea el error (detección «user», con journalId) y la explicación, en una transacción', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Mam kot.' });
  const { entry, mistake } = await J.addJournalMistake(db, e.id, { fragment: 'kot', expected: 'kota', category: 'casos', explanation: 'Acusativo: mam + kota.' });
  assertEqual([mistake.journalId, mistake.detection, mistake.exerciseKind, mistake.category, mistake.explanation], [e.id, 'user', 'journal', 'casos', 'Acusativo: mam + kota.']);
  assertEqual(entry.explanations, [{ text: 'Acusativo: mam + kota.', mistakeId: mistake.id }]);
  assertEqual((await J.mistakesOf(db, e.id)).length, 1);
  assertEqual((await db.get('journal', e.id)).original, 'Mam kot.');
  await assertThrows(() => J.addJournalMistake(db, e.id, { fragment: '', expected: 'x', category: 'casos' }), 'Indica');
  await assertThrows(() => J.addJournalMistake(db, 'nope', { fragment: 'a', expected: 'b', category: 'casos' }), 'No existe');
  const sin = await J.addJournalMistake(db, e.id, { fragment: 'maly', expected: 'mały', category: 'ortografia' });
  assertEqual(sin.entry.explanations.length, 1, 'sin explicación no se añade una vacía:');
  assertEqual(validateJournalEntry(sin.entry).errors, []);
  db.close();
});

test('diario: borrar la entrada conserva los errores marcados; las cifras son reales', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Mam kota. Kot jest mały. Mam kota.' });
  const { mistake } = await J.addJournalMistake(db, e.id, { fragment: 'a', expected: 'b', category: 'vocabulario' });
  const stats = J.entryStats(e, [mistake]);
  assertEqual(stats, { sentences: 3, words: 7, distinctWords: 5, markedErrors: 1, corrected: false });
  await J.deleteEntry(db, e.id);
  assertEqual(await db.count('journal'), 0);
  assertEqual((await db.getAll('mistakes')).length, 1);
  db.close();
});

test('diario: validación de entradas, explicaciones y origen', () => {
  const ok = { id: 'd1', date: '2026-11-28', original: 'Mam kota.' };
  assertEqual(validateJournalEntry(ok).errors, []);
  const paths = (e) => validateJournalEntry(e).errors.map((x) => x.path);
  assert(paths({ ...ok, source: 'otra' }).includes('entry.source'));
  assert(paths({ ...ok, explanations: 'x' }).includes('entry.explanations'));
  assert(paths({ ...ok, explanations: [{ text: '' }, 5] }).length >= 2);
  assert(paths({ ...ok, original: '' }).includes('entry.original'));
});

test('diario: exportar JSON es un complemento importable; importar nunca sobrescribe; Markdown es legible', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Mam kot.\nTak.', now: T('2026-11-28T10:00:00') });
  await J.updateEntry(db, e.id, { corrected: 'Mam kota.\nTak.' });
  await J.addJournalMistake(db, e.id, { fragment: 'kot', expected: 'kota', category: 'casos', explanation: 'Acusativo.' });
  const file = JSON.parse(exporter.serialize(await exporter.exportJournal(db)));
  assertEqual([file.exportKind, file.items, file.journal.length], ['partial', [], 1]);
  assertEqual(validateEnvelope(file).errors, []);
  assertEqual((await exporter.verifyChecksum(file)).valid, true);
  const other = await freshDb();
  await other.put('journal', { id: e.id, date: '2026-11-28', original: 'MI TEXTO LOCAL' });
  const plan = await importer.analyzeImport(other, JSON.stringify(file));
  assertEqual((await importer.applyImport(other, plan)).journalAdded, 0);
  assertEqual((await other.get('journal', e.id)).original, 'MI TEXTO LOCAL');
  const empty = await freshDb();
  assertEqual((await importer.applyImport(empty, await importer.analyzeImport(empty, JSON.stringify(file)))).journalAdded, 1);
  const md = await exporter.exportJournalMarkdown(db);
  assert(md.includes('## 2026-11-28') && md.includes('> Mam kot.') && md.includes('**Versión corregida**') && md.includes('> Mam kota.') && md.includes('- Acusativo.'));
  db.close(); other.close(); empty.close();
});

test('búsqueda global: encuentra entradas del diario (original, corregida y explicaciones) sin distinguir diacríticos', async () => {
  const db = await freshDb();
  const e = await J.createEntry(db, { original: 'Dzisiaj jem żurek.', now: T('2026-11-28T10:00:00') });
  await J.updateEntry(db, e.id, { corrected: 'Dzisiaj jem żurek z chlebem.' });
  assertEqual((await searchAll(db, 'ZUREK')).journal.map((r) => r.entry.id), [e.id]);
  assertEqual((await searchAll(db, 'chlebem')).journal.length, 1);
  assertEqual((await searchAll(db, 'zurek', { kinds: ['items'] })).journal, []);
  assertEqual((await searchAll(db, 'zurek', { since: '2026-12-01T00:00:00Z' })).journal, []);
  assertEqual((await searchAll(db, 'noexiste')).journal, []);
  db.close();
});

// --- Supervivencia ---
const sit = (id, category, level, extra = {}) => ({ id, type: 'situation', pl: id, category, level, ...extra });

test('supervivencia: las 9 categorías siempre existen; las situaciones se ordenan por nivel; lo demás va a «Otras»', () => {
  const groups = survival.groupSituations([
    sit('b', 'Supermercado', 'A2'), sit('a', 'supermercado', 'A1'), sit('z', 'Farmacia', 'A1'), sit('x', 'Mi tema', 'A1'), { id: 'w', type: 'word', pl: 'w', category: 'Supermercado' },
  ]);
  assertEqual(groups.map((g) => g.category), [...survival.SURVIVAL_CATEGORIES, 'Otras situaciones']);
  assertEqual(groups[0].situations.map((s) => s.id), ['a', 'b'], 'se reconoce sin distinguir mayúsculas y A1 antes que A2:');
  assertEqual(groups.at(-1).situations.map((s) => s.id), ['x']);
  assertEqual(survival.groupSituations([]).length, 9, 'sin «Otras» si no hay:');
  assertEqual(survival.SURVIVAL_CATEGORIES.length, 9);
});

test('supervivencia: borrador, título en español y referencias que faltan', () => {
  assert(survival.isDraft({ tags: ['x', survival.DRAFT_TAG] }) && !survival.isDraft({ tags: [] }) && !survival.isDraft({}));
  assertEqual([survival.titleEs({ data: { title_es: 'En la tienda' } }), survival.titleEs({ es: 'Hola' }), survival.titleEs({})], ['En la tienda', 'Hola', '']);
  const items = [sit('s', 'Farmacia', 'A1', { data: { relatedItemIds: ['w1', 'fantasma'], exerciseItemIds: ['e1', 'e2'] } }),
    { id: 'w1', type: 'word', pl: 'a', es: 'b' }, { id: 'e1', type: 'exercise', pl: 'x', data: { kind: 'translate', prompt: 'p', answers: ['a'] } }];
  const r = survival.resolveSituation(items[0], items);
  assertEqual([r.related.length, r.relatedMissing, r.exercises.length, r.exercisesMissing], [1, ['fantasma'], 1, ['e2']]);
});

test('supervivencia: los pasos de práctica ponen lo nuevo como tarjeta, lo conocido como recuerdo y luego los ejercicios', () => {
  const items = [
    sit('s', 'Farmacia', 'A1', { data: { relatedItemIds: ['nuevo', 'conocido', 'sinES'], exerciseItemIds: ['e1', 'e2'] } }),
    { id: 'nuevo', type: 'word', pl: 'lek', es: 'medicamento', status: 'pending' },
    { id: 'conocido', type: 'word', pl: 'ból', es: 'dolor', status: 'learning' },
    { id: 'sinES', type: 'word', pl: 'x' },
    { id: 'e1', type: 'exercise', pl: 'x', data: { kind: 'translate', prompt: 'Me duele', answers: ['Boli'] } },
    { id: 'e2', type: 'exercise', pl: 'y', data: { kind: 'order', prompt: 'p', answers: ['a b'], words: ['b', 'a'] } },
  ];
  const steps = survival.situationSteps(items[0], items, { rng: rngOf() });
  assertEqual(steps.map((s) => [s.step, s.exercise.kind]), [['new', 'learn'], ['situation', 'translate'], ['situation', 'translate'], ['situation', 'order']]);
  assertEqual(steps[0].exercise.itemId, 'nuevo');
  assertEqual(survival.situationSteps(sit('v', 'Farmacia', 'A1'), []).length, 0);
});

test('supervivencia: sesión de una situación (se puede retomar, usa su propio nombre) y sin contenido no hay sesión', async () => {
  const db = await freshDb();
  await db.put('items', sit('s', 'Farmacia', 'A1', { data: { relatedItemIds: ['w'], exerciseItemIds: [] } }));
  await db.put('items', { id: 'w', type: 'word', pl: 'lek', es: 'medicamento', status: 'pending' });
  const s = await session.startSituationSession(db, 's');
  assertEqual([s.mode, s.situationId, s.queue.length], ['situation', 's', 1]);
  assertEqual((await session.getUnfinishedSession(db)).id, s.id);
  assertEqual(session.modeLabel('situation'), 'Práctica de una situación');
  assertEqual(session.modeLabel('study'), 'Sesión de estudio');
  const done = await session.submitAnswer(db, s, { result: 'good' });
  assertEqual((await db.get('items', 'w')).status, 'learning', 'la tarjeta nueva pasa a «en aprendizaje»:');
  assertEqual(done.index, 1);
  assertEqual(await session.startSituationSession(db, 'nope'), null);
  await db.put('items', sit('vacia', 'Farmacia', 'A1'));
  assertEqual(await session.startSituationSession(db, 'vacia'), null);
  db.close();
});

test('supervivencia: validación de los datos de una situación', () => {
  const ok = { type: 'situation', pl: 'W aptece', data: { title_es: 'En la farmacia', context: 'c', phrases: [{ pl: 'Mam ból.', es: 'Me duele.', pronunciation_approx_es: null }],
    dialogues: [{ title: 't', lines: [{ speaker: 'A', pl: 'x', es: 'y' }] }], relatedItemIds: ['a'], exerciseItemIds: [] } };
  assertEqual(validateItem(ok).errors, []);
  const p = (data) => validateItem({ type: 'situation', pl: 'x', data }).errors.map((e) => e.path.replace('item.data.', ''));
  assert(p({ phrases: 'x' }).includes('phrases') && p({ phrases: [{ es: 'x' }] }).includes('phrases[0].pl'));
  assert(p({ dialogues: [{ lines: [] }] }).includes('dialogues[0].lines') && p({ dialogues: [{ lines: [{ es: 'x' }] }] }).includes('dialogues[0].lines[0].pl'));
  assert(p({ relatedItemIds: 'a' }).includes('relatedItemIds') && p({ context: 5 }).includes('context'));
  assert(p({ phrases: [{ pl: 'a', stressed_syllable: 0 }] }).includes('phrases[0].stressed_syllable'));
  assertEqual(validateItem({ type: 'situation', pl: 'x' }).errors, [], 'una situación sin data sigue siendo válida (compatibilidad):');
});

// --- Paquete de ejemplo ---
const PACK = 'docs/packs/supervivencia-a1.json';

test('paquete A1: es válido, cubre las 9 categorías y TODO está marcado como borrador sin revisar', async () => {
  const pack = await readJson(PACK);
  const report = validateEnvelope(pack);
  assertEqual(report.errors, []);
  assertEqual(report.warnings, []);
  assert(pack.items.length > 60);
  assert(pack.items.every((i) => i.tags.includes(survival.DRAFT_TAG) && i.level === 'A1' && i.source === 'polskilab'), 'todo borrador, A1 y de origen polskilab');
  const sits = pack.items.filter((i) => i.type === 'situation');
  assertEqual(sits.map((s) => s.category).sort(), [...survival.SURVIVAL_CATEGORIES].sort());
  assert(pack.items.every((i) => !Object.keys(i).some((k) => k.startsWith('pronunciation_')) && !JSON.stringify(i.data ?? {}).includes('pronunciation_')), 'no se inventan pronunciaciones');
});

test('paquete A1: cada situación tiene contexto, expresiones, ejemplo, diálogo, vocabulario y ejercicios, y las referencias existen', async () => {
  const pack = await readJson(PACK);
  const ids = new Set(pack.items.map((i) => i.id));
  assertEqual(ids.size, pack.items.length, 'ids únicos:');
  for (const s of pack.items.filter((i) => i.type === 'situation')) {
    const d = s.data;
    assert(d.context && d.title_es && d.phrases.length >= 5 && s.examples.length >= 1, s.id);
    assert(d.dialogues.length >= 1 && d.dialogues[0].lines.length >= 4, `${s.id}: diálogo`);
    assert(d.relatedItemIds.length >= 3 && d.exerciseItemIds.length >= 2, `${s.id}: vocabulario y ejercicios`);
    for (const ref of [...d.relatedItemIds, ...d.exerciseItemIds]) assert(ids.has(ref), `${s.id} → ${ref}`);
    assert(d.relatedItemIds.every((r) => pack.items.find((i) => i.id === r).type === 'word'));
    assert(d.exerciseItemIds.every((r) => pack.items.find((i) => i.id === r).type === 'exercise'));
  }
});

test('paquete A1: los ejercicios son coherentes (cada respuesta se acepta; las palabras de «ordenar» forman la respuesta)', async () => {
  const pack = await readJson(PACK);
  for (const e of pack.items.filter((i) => i.type === 'exercise')) {
    const { kind, answers, words } = e.data;
    for (const a of answers) assertEqual(checkAnswer(a, answers).correct, true, e.id);
    if (kind === 'order') assertEqual([...words].sort().join(' '), answers[0].split(' ').sort().join(' '), e.id);
  }
  for (const w of pack.items.filter((i) => i.type === 'word')) assert(w.es && w.data.partOfSpeech, w.id);
});

test('paquete A1: se importa sin duplicados ni conflictos, pasa por la bandeja y deja 9 situaciones practicables', async () => {
  const db = await freshDb();
  const text = JSON.stringify(await readJson(PACK));
  const plan = await importer.analyzeImport(db, text, { filename: 'supervivencia-a1.json' });
  assertEqual([plan.counts.invalid, plan.counts.conflict, plan.counts['possible-duplicate'], plan.counts['duplicate-in-file']], [0, 0, 0, 0]);
  const sent = await inbox.addToInbox(db, plan);
  assertEqual(sent.added, plan.entries.length);
  assertEqual(await db.count('items'), 0, 'hasta aprobar no entra nada:');
  const pending = await inbox.listInbox(db);
  const r = await inbox.approveEntries(db, pending.map((p) => p.id));
  assertEqual([r.approved, r.undecided], [pending.length, 0]);
  const items = await db.getAll('items');
  const groups = survival.groupSituations(items);
  assertEqual(groups.map((g) => g.situations.length), Array(9).fill(1));
  for (const s of items.filter((i) => i.type === 'situation')) {
    assert(survival.situationSteps(s, items, { rng: rngOf() }).length >= 5, s.id);
    assertEqual((await session.startSituationSession(db, s.id)).mode, 'situation');
  }
  // Reimportar el mismo paquete no duplica nada
  const again = await importer.analyzeImport(db, text);
  assertEqual(again.counts.same, plan.entries.length);
  assertEqual((await inbox.addToInbox(db, again)).added, 0);
  db.close();
});
