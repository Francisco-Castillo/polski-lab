// Gestión de contenidos de la biblioteca. Sin DOM; usa la API de persistencia (db).
import { validateItem } from '../data/validate.js';
import { normalizeLoose, slugify } from './text.js';

export class ValidationError extends Error {
  constructor(errors) {
    super(errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

const nowIso = () => new Date().toISOString();

/** Id determinístico a partir del tipo y el texto polaco: word + "kot" → "word-kot". */
export function slugId(type, pl) {
  const slug = slugify(pl);
  return slug ? `${type}-${slug}` : `${type}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Devuelve un id que no esté en `taken` (añade -2, -3…). */
export function uniqueId(base, taken) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** Clave para detectar duplicados entre ids distintos: tipo + polaco sin diacríticos. */
export const duplicateKey = (item) => `${item.type}|${normalizeLoose(item.pl)}`;

export async function getItem(db, id) {
  return db.get('items', id);
}

export async function createItem(db, fields, now = nowIso()) {
  const existing = new Set((await db.getAll('items')).map((i) => i.id));
  const item = {
    ...fields,
    id: fields.id ? fields.id : uniqueId(slugId(fields.type, fields.pl ?? ''), existing),
    source: fields.source ?? 'manual',
    status: fields.status ?? 'pending',
    createdAt: fields.createdAt ?? now,
    updatedAt: now,
  };
  if (existing.has(item.id)) throw new ValidationError([{ path: 'id', message: `Ya existe un elemento con el id "${item.id}".` }]);
  const { errors } = validateItem(item);
  if (errors.length) throw new ValidationError(errors);
  await db.put('items', item);
  return item;
}

export async function updateItem(db, id, changes, now = nowIso()) {
  const current = await db.get('items', id);
  if (!current) throw new Error(`No existe el elemento "${id}".`);
  const item = { ...current, ...changes, id, createdAt: current.createdAt, updatedAt: now };
  const { errors } = validateItem(item);
  if (errors.length) throw new ValidationError(errors);
  await db.put('items', item);
  return item;
}

export const setStatus = (db, id, status, now) => updateItem(db, id, { status }, now);

/** Borra el elemento y su estado de repaso. Los errores registrados se conservan como historial. */
export async function deleteItem(db, id) {
  await db.batch([
    { store: 'items', op: 'delete', key: id },
    { store: 'reviews', op: 'delete', key: id },
  ]);
}

/** Filtros: type, category, status, tag y search (sin distinguir diacríticos ni mayúsculas). */
export async function listItems(db, { type, category, status, tag, search } = {}) {
  const q = search ? normalizeLoose(search) : '';
  const items = await db.getAll('items');
  return items
    .filter((i) => (!type || i.type === type)
      && (!category || i.category === category)
      && (!status || i.status === status)
      && (!tag || (i.tags ?? []).includes(tag))
      && (!q || [i.pl, i.es, ...(i.tags ?? [])].some((t) => t && normalizeLoose(t).includes(q))))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export async function listCategories(db) {
  const items = await db.getAll('items');
  return [...new Set(items.map((i) => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}
