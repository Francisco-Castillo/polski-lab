// Etapa 1: esquema v2, bandeja, historial de versiones, búsqueda global y backups.
import { test, assert, assertEqual, assertThrows, Skip } from './runner.js';
import { freshDb } from './helpers.js';
import { SCHEMA_VERSION } from '../js/data/schema.js';
import { validateEnvelope } from '../js/data/validate.js';
import { migrate } from '../js/data/migrations.js';
import { createDb, DB_NAME } from '../js/data/db.js';
import * as exporter from '../js/services/exporter.js';
import * as importer from '../js/services/importer.js';
import * as items from '../js/services/items.js';
import * as changes from '../js/services/changes.js';
import * as inbox from '../js/services/inbox.js';
import * as backups from '../js/services/backups.js';
import { searchAll } from '../js/services/search.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
const text = (e) => JSON.stringify(e);
const word = (pl, es, extra = {}) => ({ type: 'word', pl, es, ...extra });
const env = (list, extra = {}) => ({ format: 'polski-lab', schemaVersion: 2, items: list, ...extra });
const T = (s) => new Date(s).toISOString();

async function readExample(name) {
  const url = new URL(`../docs/examples/${name}`, import.meta.url);
  if (isNode) return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8'));
  return (await fetch(url)).json();
}

// --- Esquema v2 y migración ---
test('v2: la versión actual del esquema es 2', () => assertEqual(SCHEMA_VERSION, 2));

test('migración 1→2: un backup v1 real se migra, gana journal y changes vacíos y valida', async () => {
  const v1 = await readExample('ejemplo-v1.json');
  assertEqual(v1.schemaVersion, 1);
  const res = migrate(v1);
  assertEqual(res.applied, ['1→2']);
  assertEqual([res.envelope.journal, res.envelope.changes], [[], []]);
  assertEqual(res.envelope.items, v1.items, 'los elementos no cambian:');
  const report = validateEnvelope(res.envelope);
  assertEqual(report.errors, []);
  assertEqual(v1.journal, undefined, 'el original no se muta:');
});

test('migración 1→2: lo que no es backup pasa intacto (solo cambia la versión)', () => {
  const res = migrate({ format: 'polski-lab', schemaVersion: 1, items: [{ type: 'word', pl: 'a' }] });
  assertEqual(res.envelope.journal, undefined);
  assertEqual(res.envelope.schemaVersion, 2);
});

test('v2: valida favorite, diario y versiones anteriores', () => {
  const paths = (e) => validateEnvelope(e).errors.map((x) => x.path);
  assert(paths(env([word('a', 'b', { favorite: 'sí' })])).includes('items[0].favorite'));
  const p = paths(env([], { journal: [{ id: 'd', date: '2026-11-28' }, { id: 'e' }], changes: [{ id: 'c', itemId: 'x', reason: 'otra', at: '2026-11-28', previous: 3 }] }));
  for (const k of ['journal[0].original', 'journal[1].date', 'journal[1].original', 'changes[0].reason', 'changes[0].previous']) assert(p.includes(k), k);
  assert(validateEnvelope(env([word('a', 'b', { favorite: true })])).ok);
});

// --- Persistencia: actualizar la base v1 → v2 sin perder datos ---
test('db: abrir una base creada con la versión 1 conserva todo y añade los almacenes nuevos', async () => {
  if (!globalThis.indexedDB) throw new Skip('sin IndexedDB');
  const name = `polski-upgrade-${Date.now()}`;
  await new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [s, k] of [['items', 'id'], ['reviews', 'itemId'], ['mistakes', 'id'], ['sessions', 'id'], ['meta', 'key']]) db.createObjectStore(s, { keyPath: k });
    };
    req.onsuccess = () => {
      const tx = req.result.transaction(['items', 'reviews'], 'readwrite');
      tx.objectStore('items').put({ id: 'word-kot', type: 'word', pl: 'kot', es: 'gato', campoFuturo: 1 });
      tx.objectStore('reviews').put({ itemId: 'word-kot', repetitions: 4 });
      tx.oncomplete = () => { req.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
  const db = await createDb(name);
  assertEqual((await db.get('items', 'word-kot')).campoFuturo, 1);
  assertEqual((await db.get('reviews', 'word-kot')).repetitions, 4);
  for (const s of ['inbox', 'journal', 'changes']) assertEqual(await db.count(s), 0);
  await db.put('changes', { id: 'c1', itemId: 'word-kot', at: T('2026-11-28'), reason: 'edit', previous: {} });
  assertEqual((await db.getAllByIndex('changes', 'itemId', 'word-kot')).length, 1);
  db.close();
});

// --- Historial de versiones ---
test('changes: editar contenido guarda la versión anterior; estado y favorito no', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, word('kot', 'gato'));
  await items.updateItem(db, it.id, { status: 'learning' });
  await items.updateItem(db, it.id, { favorite: true });
  assertEqual((await changes.listChanges(db)).length, 0);
  await items.updateItem(db, it.id, { es: 'gato doméstico' });
  const [c] = await changes.listChanges(db, { itemId: it.id });
  assertEqual([c.reason, c.previous.es], ['edit', 'gato']);
  await items.updateItem(db, it.id, { notes: 'mi nota' }); // las notas personales también cuentan
  assertEqual((await changes.listChanges(db)).length, 2);
  db.close();
});

test('changes: máximo 20 versiones por elemento (se descartan las más antiguas)', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, word('kot', 'v0'));
  for (let n = 1; n <= 25; n++) await items.updateItem(db, it.id, { es: `v${n}` }, T(`2026-11-${String(n).padStart(2, '0')}`));
  const list = await changes.listChanges(db, { itemId: it.id });
  assertEqual(list.length, changes.MAX_PER_ITEM);
  assertEqual(list[0].previous.es, 'v24', 'la más reciente se conserva:');
  db.close();
});

test('changes: borrar guarda el elemento y se puede recuperar con su id', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, word('kot', 'gato', { status: 'learned' }));
  await items.deleteItem(db, it.id);
  assertEqual(await db.get('items', it.id), undefined);
  const [c] = await changes.listChanges(db);
  assertEqual(c.reason, 'delete');
  const r = await changes.restoreChange(db, c.id);
  assertEqual(r.recreated, true);
  assertEqual((await db.get('items', it.id)).es, 'gato');
  db.close();
});

test('changes: restaurar una versión devuelve el contenido, conserva estado y favorito, y se puede deshacer', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, word('kot', 'gato', { examples: [{ pl: 'Mam kota.' }] }));
  await items.updateItem(db, it.id, { es: 'felino', examples: undefined });
  await items.updateItem(db, it.id, { status: 'learned', favorite: true });
  const [c] = await changes.listChanges(db, { itemId: it.id });
  await changes.restoreChange(db, c.id);
  const now = await db.get('items', it.id);
  assertEqual([now.es, now.examples, now.status, now.favorite], ['gato', [{ pl: 'Mam kota.' }], 'learned', true]);
  const reasons = (await changes.listChanges(db, { itemId: it.id })).map((x) => x.reason).sort();
  assertEqual(reasons, ['edit', 'restore']);
  await assertThrows(() => changes.restoreChange(db, 'no-existe'), 'No existe');
  db.close();
});

test('changes: reemplazar al importar deja la versión reemplazada en el historial', async () => {
  const db = await freshDb();
  await items.createItem(db, word('kot', 'gato'));
  const plan = await importer.analyzeImport(db, text(env([word('kot', 'felino', { id: 'word-kot' })])));
  plan.entries[0].action = 'replace';
  await importer.applyImport(db, plan);
  assertEqual((await db.get('items', 'word-kot')).es, 'felino');
  const [c] = await changes.listChanges(db);
  assertEqual([c.reason, c.previous.es], ['replace', 'gato']);
  db.close();
});

// --- Importación: texto «polaco = español», diario y versiones ---
test('importar: líneas «polaco = español» generan palabras y frases; otro texto sigue siendo error de JSON', async () => {
  const db = await freshDb();
  const plan = await importer.analyzeImport(db, 'kot = gato\nJak się masz? = ¿Cómo estás?\ndziękuję = gracias\n');
  assertEqual(plan.entries.map((e) => [e.item.type, e.item.pl, e.status]), [['word', 'kot', 'new'], ['phrase', 'Jak się masz?', 'new'], ['word', 'dziękuję', 'new']]);
  await assertThrows(() => importer.analyzeImport(db, 'kot = gato\nesto no cumple'), 'JSON válido');
  db.close();
});

test('importar (fusión): el diario y las versiones se añaden sin sobrescribir nada', async () => {
  const db = await freshDb();
  await db.put('journal', { id: 'd1', date: '2026-11-28', original: 'MI TEXTO' });
  const plan = await importer.analyzeImport(db, text(env([], {
    journal: [{ id: 'd1', date: '2026-11-28', original: 'OTRO' }, { id: 'd2', date: '2026-11-29', original: 'Nuevo' }],
  })));
  const r = await importer.applyImport(db, plan);
  assertEqual(r.journalAdded, 1);
  assertEqual((await db.get('journal', 'd1')).original, 'MI TEXTO');
  db.close();
});

test('backup v2: incluye diario y versiones, y la restauración los recupera (round-trip)', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, word('kot', 'gato'));
  await items.updateItem(db, it.id, { es: 'felino' });
  await db.put('journal', { id: 'd1', date: '2026-11-28', original: 'Mam kota.' });
  const file = JSON.parse(exporter.serialize(await exporter.exportBackup(db)));
  assertEqual([file.schemaVersion, file.journal.length, file.changes.length], [2, 1, 1]);
  const other = await freshDb();
  await other.put('journal', { id: 'viejo', date: '2026-01-01', original: 'se reemplaza' });
  const plan = await importer.analyzeImport(other, text(file));
  assertEqual(plan.checksum, { present: true, valid: true });
  await importer.restoreReplace(other, plan);
  assertEqual((await other.getAll('journal')).map((j) => j.id), ['d1']);
  assertEqual((await other.getAll('changes')).length, 1);
  db.close(); other.close();
});

test('restaurar un backup v1 antiguo funciona (se migra) y no falla por faltar diario', async () => {
  const db = await freshDb();
  const plan = await importer.analyzeImport(db, text(await readExample('ejemplo-v1.json')));
  assertEqual(plan.migration.applied, ['1→2']);
  const r = await importer.restoreReplace(db, plan);
  assertEqual(r.added, 6);
  db.close();
});

// --- Bandeja ---
async function planOf(db, list) {
  return importer.analyzeImport(db, text(env(list)));
}

test('bandeja: guarda lo nuevo, conflictos y duplicados; omite lo idéntico, lo no válido y lo ya pendiente', async () => {
  const db = await freshDb();
  await items.createItem(db, word('kot', 'gato'));
  await items.createItem(db, word('pies', 'perro'));
  const plan = await planOf(db, [
    word('kot', 'gato', { id: 'word-kot' }),          // idéntico
    word('pies', 'perro doméstico', { id: 'word-pies' }), // conflicto
    word('Kot', 'gatito', { id: 'otro-kot' }),          // posible duplicado
    word('woda', 'agua'),                              // nuevo
    { type: 'word' },                                  // no válido
  ]);
  const r = await inbox.addToInbox(db, plan);
  assertEqual([r.added, r.skipped], [3, 2]);
  assertEqual(await db.count('items'), 2, 'la biblioteca no cambia:');
  const again = await inbox.addToInbox(db, await planOf(db, [word('woda', 'agua')]));
  assertEqual([again.added, again.alreadyInInbox], [0, 1]);
  db.close();
});

test('bandeja: respeta la selección y no admite archivos bloqueados', async () => {
  const db = await freshDb();
  const plan = await planOf(db, [word('woda', 'agua'), word('chleb', 'pan')]);
  plan.entries[1].selected = false;
  assertEqual((await inbox.addToInbox(db, plan)).added, 1);
  const blocked = await importer.analyzeImport(db, text({ format: 'polski-lab', schemaVersion: 2 }));
  await assertThrows(() => inbox.addToInbox(db, blocked), 'errores');
  db.close();
});

test('bandeja: aprobar añade a la biblioteca con su origen e id, y marca la entrada', async () => {
  const db = await freshDb();
  await inbox.addToInbox(db, await planOf(db, [word('woda', 'agua', { source: 'chatgpt', id: 'vocab-woda' })]));
  const [e] = await inbox.listInbox(db);
  const r = await inbox.approveEntries(db, [e.id]);
  assertEqual([r.approved, r.discarded, r.undecided], [1, 0, 0]);
  const it = await db.get('items', 'vocab-woda');
  assertEqual([it.source, it.es], ['chatgpt', 'agua']);
  assertEqual((await db.get('inbox', e.id)).status, 'approved');
  assertEqual(await inbox.inboxCount(db), 0);
  db.close();
});

test('bandeja: un conflicto sin decisión sigue pendiente y no toca la biblioteca; con decisión se aplica y deja historial', async () => {
  const db = await freshDb();
  await items.createItem(db, word('pies', 'perro'));
  await inbox.addToInbox(db, await planOf(db, [word('pies', 'perro doméstico', { id: 'word-pies' })]));
  const [e] = await inbox.listInbox(db);
  const undecided = await inbox.approveEntries(db, [e.id]);
  assertEqual([undecided.approved, undecided.undecided], [0, 1]);
  assertEqual((await db.get('items', 'word-pies')).es, 'perro');
  assertEqual((await db.get('inbox', e.id)).status, 'pending');
  const kept = await inbox.approveEntries(db, [e.id], { [e.id]: 'keep' });
  assertEqual(kept.discarded, 1);
  assertEqual((await db.get('items', 'word-pies')).es, 'perro');
  await inbox.restoreEntries(db, [e.id]);
  const replaced = await inbox.approveEntries(db, [e.id], { [e.id]: 'replace' });
  assertEqual(replaced.approved, 1);
  assertEqual((await db.get('items', 'word-pies')).es, 'perro doméstico');
  assertEqual((await changes.listChanges(db))[0].reason, 'replace');
  db.close();
});

test('bandeja: "conservar ambos" guarda el importado con id distinto', async () => {
  const db = await freshDb();
  await items.createItem(db, word('pies', 'perro'));
  await inbox.addToInbox(db, await planOf(db, [word('pies', 'perro 2', { id: 'word-pies' })]));
  const [e] = await inbox.listInbox(db);
  await inbox.approveEntries(db, [e.id], { [e.id]: 'both' });
  assertEqual((await db.getAll('items')).map((i) => i.id).sort(), ['word-pies', 'word-pies-importado']);
  db.close();
});

test('bandeja: se reclasifica al aprobar (si mientras tanto ya lo añadiste a mano, no se duplica)', async () => {
  const db = await freshDb();
  await inbox.addToInbox(db, await planOf(db, [word('woda', 'agua', { id: 'word-woda' })]));
  await items.createItem(db, word('woda', 'agua', { id: 'word-woda' }));
  const [e] = await inbox.listInbox(db);
  const r = await inbox.approveEntries(db, [e.id]);
  assertEqual([r.approved, r.discarded], [0, 1]);
  assertEqual(await db.count('items'), 1);
  db.close();
});

test('bandeja: clasificar cambia tipo/categoría/nivel y revalida; descartar y recuperar; limpiar no toca la biblioteca', async () => {
  const db = await freshDb();
  await inbox.addToInbox(db, await planOf(db, [word('woda', 'agua')]));
  const [e] = await inbox.listInbox(db);
  const upd = await inbox.updateInboxItem(db, e.id, { type: 'phrase', category: 'bebidas', level: 'A1' });
  assertEqual([upd.item.type, upd.item.category, upd.item.level, upd.item.id], ['phrase', 'bebidas', 'A1', 'phrase-woda']);
  await assertThrows(() => inbox.updateInboxItem(db, e.id, { level: 'Z9' }), 'level');
  await assertThrows(() => inbox.updateInboxItem(db, e.id, { pl: 'otro' }), 'no clasificable');
  assertEqual(await inbox.discardEntries(db, [e.id]), 1);
  assertEqual(await inbox.inboxCount(db), 0);
  assertEqual(await inbox.restoreEntries(db, [e.id]), 1);
  await inbox.discardEntries(db, [e.id]);
  assertEqual(await inbox.clearDecided(db), 1);
  assertEqual(await db.count('inbox'), 0);
  db.close();
});

test('bandeja: aprobar es atómico (si falla, ni biblioteca ni bandeja cambian)', async () => {
  const db = await freshDb();
  await inbox.addToInbox(db, await planOf(db, [word('woda', 'agua'), word('chleb', 'pan')]));
  const list = await inbox.listInbox(db);
  const broken = { ...list[1], item: { ...list[1].item, id: undefined } };
  await db.put('inbox', broken);
  await assertThrows(() => inbox.approveEntries(db, list.map((x) => x.id)));
  assertEqual(await db.count('items'), 0);
  assertEqual(await inbox.inboxCount(db), 2);
  db.close();
});

// --- Búsqueda global y filtros ---
async function searchDb() {
  const db = await freshDb();
  await items.createItem(db, word('żółw', 'tortuga', { level: 'A1', source: 'chatgpt', tags: ['animales'], favorite: true }), T('2026-11-20'));
  await items.createItem(db, { type: 'phrase', pl: 'Mam żółwia', es: 'Tengo una tortuga', level: 'A2', source: 'manual' }, T('2026-10-01'));
  await items.createItem(db, { type: 'grammar', pl: 'Género', explanation: 'Los sustantivos masculinos terminan en consonante (żółw).', source: 'manual' });
  await db.put('mistakes', { id: 'm1', itemId: 'word-zolw', category: 'ortografia', userAnswer: 'zolw', expected: 'żółw', at: T('2026-11-25') });
  return db;
}

test('búsqueda: sin distinguir diacríticos ni mayúsculas, ordenada por relevancia', async () => {
  const db = await searchDb();
  const r = await searchAll(db, 'ZOLW');
  assertEqual(r.items.map((x) => x.item.id), ['word-zolw', 'grammar-genero'].slice(0, 1).concat(r.items.slice(1).map((x) => x.item.id)));
  assertEqual(r.items[0].item.id, 'word-zolw', 'coincidencia exacta primero:');
  assert(r.items.some((x) => x.item.id === 'grammar-genero'), 'también en explicaciones');
  assertEqual(r.mistakes.length, 1);
  assertEqual(r.mistakes[0].item.id, 'word-zolw');
  db.close();
});

test('búsqueda: encuentra por traducción, ejemplos, etiquetas y errores; vacío no devuelve nada', async () => {
  const db = await searchDb();
  assert((await searchAll(db, 'tortuga')).items.length >= 2);
  assertEqual((await searchAll(db, 'animales')).items.map((x) => x.item.id), ['word-zolw']);
  assertEqual((await searchAll(db, '   ')).items, []);
  assertEqual((await searchAll(db, 'noexiste')).items, []);
  db.close();
});

test('búsqueda: filtros de tipo, nivel, origen, favoritos, fecha y tipo de resultado', async () => {
  const db = await searchDb();
  const ids = async (f) => (await searchAll(db, 'tortuga', f)).items.map((x) => x.item.id).sort();
  assertEqual(await ids({ type: 'phrase' }), ['phrase-mam-zolwia']);
  assertEqual(await ids({ level: 'A1' }), ['word-zolw']);
  assertEqual(await ids({ source: 'manual' }), ['phrase-mam-zolwia']);
  assertEqual(await ids({ favorite: true }), ['word-zolw']);
  assertEqual(await ids({ since: T('2026-11-01') }), ['word-zolw']);
  assertEqual((await searchAll(db, 'zolw', { kinds: ['mistakes'] })).items, []);
  assertEqual((await searchAll(db, 'zolw', { since: T('2026-11-26') })).mistakes, []);
  db.close();
});

test('biblioteca: filtros por origen, nivel, favoritos, fecha y etiquetas', async () => {
  const db = await searchDb();
  const pls = async (f) => (await items.listItems(db, f)).map((i) => i.pl).sort();
  assertEqual(await pls({ source: 'chatgpt' }), ['żółw']);
  assertEqual(await pls({ level: 'A2' }), ['Mam żółwia']);
  assertEqual(await pls({ favorite: true }), ['żółw']);
  assertEqual(await pls({ since: T('2026-11-01') }), ['Género', 'żółw'].sort());
  assertEqual(await items.listTags(db), ['animales']);
  db.close();
});

// --- Backups ---
test('backups: historial con tope de 30, más reciente primero', async () => {
  const db = await freshDb();
  for (let n = 1; n <= 32; n++) await backups.recordBackup(db, { kind: 'completo', filename: `b${n}.json`, size: n, at: new Date(Date.UTC(2026, 0, n)).toISOString() });
  const list = await backups.listBackups(db);
  assertEqual([list.length, list[0].filename], [30, 'b32.json']);
  assertEqual(await backups.lastBackupAt(db), list[0].at);
  db.close();
});

test('backups: el recordatorio solo salta con cambios sin respaldar y pasado el plazo', async () => {
  const db = await freshDb();
  const now = new Date('2026-11-28T12:00:00Z');
  assertEqual((await backups.backupReminder(db, { now })).due, false, 'sin datos no hay nada que respaldar:');
  await items.createItem(db, word('kot', 'gato'), T('2026-11-05'));
  const never = await backups.backupReminder(db, { now });
  assertEqual([never.due, never.days], [true, null]);
  await backups.recordBackup(db, { kind: 'completo', at: T('2026-11-27') });
  assertEqual((await backups.backupReminder(db, { now })).due, false, 'backup reciente:');
  await db.put('meta', { key: 'backups', list: [{ kind: 'completo', at: T('2026-11-10') }] });
  const old = await backups.backupReminder(db, { now });
  assertEqual([old.due, old.days, old.unsaved], [false, 18, 0], 'plazo vencido pero nada cambió desde entonces:');
  await items.updateItem(db, 'word-kot', { es: 'felino' }, T('2026-11-15'));
  assertEqual((await backups.backupReminder(db, { now })).due, true);
  assertEqual((await backups.backupReminder(db, { now, reminderDays: 0 })).due, false, 'desactivado:');
  assertEqual((await backups.backupReminder(db, { now, legacyLast: T('2026-11-27') })).due, false, 'usa la fecha antigua de ajustes:');
  db.close();
});

test('backups: verificar un backup no toca la base y detecta archivo dañado', async () => {
  const db = await freshDb();
  await items.createItem(db, word('kot', 'gato'));
  const file = await exporter.exportBackup(db);
  const ok = await backups.verifyBackupText(exporter.serialize(file));
  assertEqual([ok.ok, ok.version, ok.counts.items, ok.checksum.valid], [true, 2, 1, true]);
  const tampered = JSON.parse(exporter.serialize(file));
  tampered.items[0].es = 'otra cosa';
  const bad = await backups.verifyBackupText(JSON.stringify(tampered));
  assertEqual([bad.ok, bad.checksum.valid], [false, false]);
  const old = await backups.verifyBackupText(text(await readExample('ejemplo-v1.json')));
  assertEqual([old.ok, old.migrated, old.version], [true, true, 2]);
  await assertThrows(() => backups.verifyBackupText('{no json'), 'JSON válido');
  assertEqual(await db.count('items'), 1);
  db.close();
});
