// Gestión de contenidos de la biblioteca. Sin DOM; usa la API de persistencia (db).
import { validateItem } from '../data/validate.js';
import { normalizeLoose, slugify } from './text.js';
import { recordChangeOps, sameVersioned } from './changes.js';

export { CONTENT_FIELDS, sameContent } from './changes.js';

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
  // Si cambia el contenido, la versión anterior se guarda en la misma transacción.
  const ops = sameVersioned(current, item) ? [] : await recordChangeOps(db, current, 'edit', now);
  await db.batch([...ops, { store: 'items', op: 'put', value: item }]);
  return item;
}

export const setStatus = (db, id, status, now) => updateItem(db, id, { status }, now);

/**
 * Borra el elemento y su estado de repaso. Los errores registrados se conservan como historial
 * y el elemento queda guardado en el historial de cambios (se puede restaurar).
 */
export async function deleteItem(db, id, now = nowIso()) {
  const current = await db.get('items', id);
  const keep = current ? await recordChangeOps(db, current, 'delete', now) : [];
  await db.batch([
    ...keep,
    { store: 'items', op: 'delete', key: id },
    { store: 'reviews', op: 'delete', key: id },
  ]);
}

/**
 * Filtros: type, category, status, tag, source, level, favorite, since (ISO; por fecha de creación)
 * y search (sin distinguir diacríticos ni mayúsculas).
 */
export async function listItems(db, { type, category, status, tag, source, level, favorite, since, search } = {}) {
  const q = search ? normalizeLoose(search) : '';
  const items = await db.getAll('items');
  return items
    .filter((i) => (!type || i.type === type)
      && (!category || i.category === category)
      && (!status || i.status === status)
      && (!tag || (i.tags ?? []).includes(tag))
      && (!source || i.source === source)
      && (!level || i.level === level)
      && (!favorite || i.favorite === true)
      && (!since || (i.createdAt ?? '') >= since)
      && (!q || [i.pl, i.es, ...(i.tags ?? [])].some((t) => t && normalizeLoose(t).includes(q))))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export async function listTags(db) {
  const items = await db.getAll('items');
  return [...new Set(items.flatMap((i) => i.tags ?? []))].sort((a, b) => a.localeCompare(b, 'es'));
}

export async function listCategories(db) {
  const items = await db.getAll('items');
  return [...new Set(items.map((i) => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
}
