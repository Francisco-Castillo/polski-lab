// Versiones previas de los elementos. Protege contra ediciones, reemplazos y borrados accidentales:
// antes de cambiar el contenido de un elemento se guarda la versión anterior. No es un sistema de
// versiones completo (máx. MAX_PER_ITEM por elemento) y no se registra el uso (estado, favorito…).
import { validateItem } from '../data/validate.js';

export const MAX_PER_ITEM = 20;

// Campos que definen el contenido (se ignoran estado, favorito y fechas al comparar).
export const CONTENT_FIELDS = ['type', 'pl', 'es', 'explanation', 'examples', 'category', 'level', 'tags', 'data'];
const canon = (v) => JSON.stringify(v ?? null);
export const sameContent = (a, b) => CONTENT_FIELDS.every((k) => canon(a[k]) === canon(b[k]));
// Para el historial de versiones también cuentan las notas personales.
export const sameVersioned = (a, b) => sameContent(a, b) && canon(a.notes) === canon(b.notes);

const newId = (now) => `chg-${new Date(now).getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Registro de cambio: `previous` es el elemento tal como estaba antes. */
export function buildChange(previous, reason, now = new Date()) {
  return { id: newId(now), itemId: previous.id, at: new Date(now).toISOString(), reason, previous: structuredClone(previous) };
}

/** Operaciones de batch que guardan el cambio y descartan los más antiguos que superen el límite. */
export async function recordChangeOps(db, previous, reason, now = new Date()) {
  const change = buildChange(previous, reason, now);
  const existing = (await db.getAllByIndex('changes', 'itemId', previous.id)).sort((a, b) => b.at.localeCompare(a.at));
  const ops = [{ store: 'changes', op: 'put', value: change }];
  for (const old of existing.slice(MAX_PER_ITEM - 1)) ops.push({ store: 'changes', op: 'delete', key: old.id });
  return ops;
}

/** Cambios más recientes primero. Con itemId, solo los de ese elemento. */
export async function listChanges(db, { itemId, limit } = {}) {
  const all = itemId ? await db.getAllByIndex('changes', 'itemId', itemId) : await db.getAll('changes');
  const sorted = all.sort((a, b) => b.at.localeCompare(a.at));
  return limit ? sorted.slice(0, limit) : sorted;
}

/**
 * Vuelve a una versión anterior. Si el elemento existe, su versión actual se guarda como cambio
 * ("restore"), así que restaurar también se puede deshacer. Si fue borrado, se recrea con su id.
 */
export async function restoreChange(db, changeId, now = new Date()) {
  const change = await db.get('changes', changeId);
  if (!change) throw new Error('No existe esa versión anterior.');
  const { errors } = validateItem(change.previous);
  if (errors.length) throw new Error('La versión guardada no es válida y no se puede restaurar.');
  const current = await db.get('items', change.itemId);
  const ops = current ? await recordChangeOps(db, current, 'restore', now) : [];
  const updatedAt = new Date(now).toISOString();
  let value = { ...change.previous, updatedAt };
  if (current) {
    // Solo vuelve el contenido: el estado de aprendizaje y el favorito actuales se conservan.
    value = { ...current, updatedAt };
    for (const k of [...CONTENT_FIELDS, 'notes']) {
      if (change.previous[k] === undefined) delete value[k]; else value[k] = structuredClone(change.previous[k]);
    }
  }
  ops.push({ store: 'items', op: 'put', value });
  await db.batch(ops);
  return { restored: change.previous, recreated: !current };
}
