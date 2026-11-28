// Fase 2: persistencia y servicio de contenidos.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { createDb, StorageError } from '../js/data/db.js';
import * as items from '../js/services/items.js';
import { stripDiacritics, normalizeLoose, slugify, editDistance } from '../js/services/text.js';

// --- Texto ---
test('stripDiacritics cubre los 9 diacríticos polacos (y mayúsculas)', () => {
  assertEqual(stripDiacritics('ąćęłńóśźż'), 'acelnoszz');
  assertEqual(stripDiacritics('ĄĆĘŁŃÓŚŹŻ'), 'ACELNOSZZ');
});
test('normalizeLoose y slugify', () => {
  assertEqual(normalizeLoose('  Jak się  MASZ? '), 'jak sie masz');
  assertEqual(slugify('Jak się masz?'), 'jak-sie-masz');
  assertEqual(slugify('???'), '');
});
test('editDistance', () => {
  assertEqual(editDistance('kot', 'kot'), 0);
  assertEqual(editDistance('kot', 'kota'), 1);
  assertEqual(editDistance('', 'ab'), 2);
});

// --- Persistencia ---
test('db: put/get/getAll/remove/count/clear', async () => {
  const db = await freshDb();
  await db.put('items', { id: 'a', type: 'word', pl: 'a' });
  await db.put('items', { id: 'b', type: 'word', pl: 'b' });
  assertEqual((await db.get('items', 'a')).pl, 'a');
  assertEqual(await db.count('items'), 2);
  await db.remove('items', 'a');
  assertEqual((await db.getAll('items')).length, 1);
  await db.clear('items');
  assertEqual(await db.count('items'), 0);
  db.close();
});

test('db: índices (getAllByIndex)', async () => {
  const db = await freshDb();
  await db.put('items', { id: 'a', type: 'word', pl: 'a', category: 'x' });
  await db.put('items', { id: 'b', type: 'phrase', pl: 'b', category: 'x' });
  assertEqual((await db.getAllByIndex('items', 'type', 'word')).map((i) => i.id), ['a']);
  assertEqual((await db.getAllByIndex('items', 'category', 'x')).length, 2);
  db.close();
});

test('db: batch es atómico (si una operación falla no se guarda nada)', async () => {
  const db = await freshDb();
  await assertThrows(() => db.batch([
    { store: 'items', op: 'put', value: { id: 'ok', type: 'word', pl: 'a' } },
    { store: 'items', op: 'put', value: { sinId: true } }, // clave ausente → error
  ]));
  assertEqual(await db.count('items'), 0);
  await db.batch([
    { store: 'items', op: 'put', value: { id: 'x', type: 'word', pl: 'a' } },
    { store: 'reviews', op: 'put', value: { itemId: 'x' } },
  ]);
  assertEqual([await db.count('items'), await db.count('reviews')], [1, 1]);
  db.close();
});

test('db: los datos persisten al reabrir la base (y los campos desconocidos se conservan)', async () => {
  if (!globalThis.indexedDB) return (await freshDb());
  const name = `polski-persist-${Date.now()}`;
  const a = await createDb(name);
  await a.put('items', { id: 'p', type: 'word', pl: 'kot', futuro: { x: 1 } });
  a.close();
  const b = await createDb(name);
  assertEqual((await b.get('items', 'p')).futuro, { x: 1 });
  b.close();
});

test('db: sin IndexedDB devuelve un error claro', async () => {
  await assertThrows(() => createDb('x', null), 'IndexedDB');
  assert(new StorageError('a') instanceof Error);
});

// --- Servicio de contenidos ---
test('items: crear genera id, origen manual, estado pendiente y fechas', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato' }, '2026-01-01T00:00:00.000Z');
  assertEqual([it.id, it.source, it.status, it.createdAt], ['word-kot', 'manual', 'pending', '2026-01-01T00:00:00.000Z']);
  const it2 = await items.createItem(db, { type: 'word', pl: 'Kot', es: 'gato' });
  assertEqual(it2.id, 'word-kot-2');
  db.close();
});

test('items: rechaza datos inválidos y no guarda nada', async () => {
  const db = await freshDb();
  await assertThrows(() => items.createItem(db, { type: 'cosa', pl: 'x' }), 'type');
  await assertThrows(() => items.createItem(db, { type: 'word', pl: '' }), 'pl');
  assertEqual(await db.count('items'), 0);
  db.close();
});

test('items: actualizar conserva createdAt e id; cambia updatedAt', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato' }, '2026-01-01T00:00:00.000Z');
  const up = await items.updateItem(db, it.id, { notes: 'nota', id: 'otro', createdAt: 'x' }, '2026-02-01T00:00:00.000Z');
  assertEqual([up.id, up.createdAt, up.updatedAt, up.notes], ['word-kot', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', 'nota']);
  await assertThrows(() => items.updateItem(db, 'nada', {}), 'No existe');
  await assertThrows(() => items.updateItem(db, it.id, { level: 'Z' }), 'level');
  assertEqual((await db.get('items', it.id)).notes, 'nota');
  db.close();
});

test('items: estado, filtros, búsqueda sin diacríticos y categorías', async () => {
  const db = await freshDb();
  await items.createItem(db, { type: 'word', pl: 'łódź', es: 'barco', category: 'viajes', tags: ['mar'] });
  await items.createItem(db, { type: 'phrase', pl: 'Dzień dobry', es: 'Buenos días', category: 'saludos' });
  await items.setStatus(db, 'word-lodz', 'learned');
  assertEqual((await items.listItems(db, { status: 'learned' })).length, 1);
  assertEqual((await items.listItems(db, { type: 'phrase' })).length, 1);
  assertEqual((await items.listItems(db, { search: 'lodz' })).map((i) => i.id), ['word-lodz']);
  assertEqual((await items.listItems(db, { search: 'BUENOS' })).length, 1);
  assertEqual((await items.listItems(db, { tag: 'mar' })).length, 1);
  assertEqual(await items.listCategories(db), ['saludos', 'viajes']);
  db.close();
});

test('items: borrar elimina el elemento y su repaso, pero conserva los errores', async () => {
  const db = await freshDb();
  const it = await items.createItem(db, { type: 'word', pl: 'kot', es: 'gato' });
  await db.put('reviews', { itemId: it.id });
  await db.put('mistakes', { id: 'm1', itemId: it.id, category: 'vocabulario', userAnswer: 'x', expected: 'kot', at: '2026-01-01T00:00:00Z' });
  await items.deleteItem(db, it.id);
  assertEqual([await db.count('items'), await db.count('reviews'), await db.count('mistakes')], [0, 0, 1]);
  db.close();
});
