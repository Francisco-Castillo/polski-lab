// Bandeja de entrada: material incorporado que aún no forma parte de la biblioteca.
// Se revisa, se clasifica y se aprueba o descarta elemento por elemento. Nada llega a la
// biblioteca sin aprobación, y aprobar usa las mismas reglas de conflicto que la importación.
import { validateItem } from '../data/validate.js';
import { buildImportOps, libraryIndex, classifyAgainst, allowedActions, ImportError } from './importer.js';
import { slugId, duplicateKey } from './items.js';

const nowIso = (now) => new Date(now ?? Date.now()).toISOString();
const entryId = (batchId, n) => `inb-${batchId}-${n}`;

/**
 * Guarda en la bandeja los elementos seleccionados de un análisis de importación (analyzeImport).
 * Se omiten los no válidos, los idénticos a lo que ya existe y los repetidos dentro del archivo;
 * tampoco se duplica algo que ya espera en la bandeja. Devuelve un resumen.
 */
export async function addToInbox(db, plan, { now } = {}) {
  if (plan.blocked) throw new ImportError('El archivo tiene errores que impiden usarlo.');
  const stamp = nowIso(now);
  const batchId = new Date(stamp).getTime().toString(36);
  const pending = (await db.getAllByIndex('inbox', 'status', 'pending'));
  const waiting = new Set(pending.map((e) => duplicateKey(e.item)));
  const summary = { added: 0, alreadyInInbox: 0, skipped: 0, batchId };
  const ops = [];
  let n = 0;
  for (const e of plan.entries) {
    if (!e.selected || !['new', 'conflict', 'possible-duplicate'].includes(e.status)) { summary.skipped += 1; continue; }
    if (waiting.has(duplicateKey(e.item))) { summary.alreadyInInbox += 1; continue; }
    waiting.add(duplicateKey(e.item));
    ops.push({ store: 'inbox', op: 'put', value: {
      id: entryId(batchId, n++), batchId, addedAt: stamp, origin: e.item.source ?? 'imported',
      item: e.item, status: 'pending',
    } });
    summary.added += 1;
  }
  await db.batch(ops);
  return summary;
}

export async function listInbox(db, status = 'pending') {
  return (await db.getAllByIndex('inbox', 'status', status)).sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id));
}

export async function inboxCount(db) {
  return (await listInbox(db)).length;
}

/**
 * Estado actual de cada entrada pendiente frente a la biblioteca de ahora
 * (puede haber cambiado desde que se añadió a la bandeja).
 */
export async function classifyInbox(db, entries) {
  const index = libraryIndex(await db.getAll('items'));
  return entries.map((entry) => ({ entry, ...classifyAgainst(entry.item, index) }));
}

/** Clasificar: cambia tipo, categoría, nivel o etiquetas de un elemento de la bandeja y lo revalida. */
export async function updateInboxItem(db, id, changes) {
  const entry = await db.get('inbox', id);
  if (!entry) throw new Error('No existe ese elemento en la bandeja.');
  const item = { ...entry.item };
  for (const [k, v] of Object.entries(changes)) {
    if (!['type', 'category', 'level', 'tags'].includes(k)) throw new Error(`Campo no clasificable: ${k}`);
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete item[k]; else item[k] = v;
  }
  if (changes.type && changes.type !== entry.item.type && entry.item.id === slugId(entry.item.type, entry.item.pl)) {
    // El id determinístico lleva el tipo: se regenera solo si era el generado automáticamente.
    item.id = slugId(changes.type, item.pl);
  }
  const { errors } = validateItem(item);
  if (errors.length) throw new Error(errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
  const updated = { ...entry, item };
  await db.put('inbox', updated);
  return updated;
}

/**
 * Aprueba entradas. `choices` es { [entryId]: acción } para conflictos y posibles duplicados
 * (keep | replace | both | skip | add); los elementos nuevos se añaden. Todo (biblioteca, historial
 * de reemplazos y estado de la bandeja) se escribe en una única transacción.
 * "keep" y "skip" cuentan como decisión tomada: la entrada se marca descartada.
 */
export async function approveEntries(db, ids, choices = {}, { now } = {}) {
  const stamp = nowIso(now);
  const entries = (await Promise.all(ids.map((id) => db.get('inbox', id)))).filter((e) => e?.status === 'pending');
  const classified = await classifyInbox(db, entries);
  const plan = {
    blocked: false, checksum: { present: false, valid: null },
    entries: classified.map(({ entry, status, existing }) => {
      const allowed = allowedActions(status);
      const wanted = choices[entry.id];
      // Sin elección explícita: nuevo → añadir; conflicto o duplicado → se exige elegir (se omite).
      const action = allowed.includes(wanted) ? wanted : (status === 'new' ? 'add' : 'skip');
      return { item: entry.item, existing, status, action, selected: true, entryId: entry.id };
    }),
    extras: { reviews: [], mistakes: [], sessions: [], journal: [], changes: [] },
  };
  const { ops, report } = await buildImportOps(db, plan, { now: stamp });
  const outcome = { approved: 0, discarded: 0, undecided: 0 };
  for (const e of plan.entries) {
    const original = entries.find((x) => x.id === e.entryId);
    const needsChoice = ['conflict', 'possible-duplicate'].includes(e.status) && !choices[e.entryId];
    if (needsChoice) { outcome.undecided += 1; continue; } // sigue pendiente hasta que se decida
    const imported = ['add', 'replace', 'both'].includes(e.action);
    ops.push({ store: 'inbox', op: 'put', value: { ...original, status: imported ? 'approved' : 'discarded', decidedAt: stamp } });
    if (imported) outcome.approved += 1; else outcome.discarded += 1;
  }
  await db.batch(ops);
  return { ...outcome, report };
}

/** Descarta entradas (siguen en la bandeja como "descartadas" y se pueden recuperar). */
export async function discardEntries(db, ids, { now } = {}) {
  const stamp = nowIso(now);
  const entries = (await Promise.all(ids.map((id) => db.get('inbox', id)))).filter((e) => e?.status === 'pending');
  await db.batch(entries.map((e) => ({ store: 'inbox', op: 'put', value: { ...e, status: 'discarded', decidedAt: stamp } })));
  return entries.length;
}

export async function restoreEntries(db, ids) {
  const entries = (await Promise.all(ids.map((id) => db.get('inbox', id)))).filter((e) => e?.status === 'discarded');
  await db.batch(entries.map((e) => {
    const { decidedAt, ...rest } = e;
    return { store: 'inbox', op: 'put', value: { ...rest, status: 'pending' } };
  }));
  return entries.length;
}

/** Elimina del registro de la bandeja lo ya decidido (aprobado o descartado). Nunca toca la biblioteca. */
export async function clearDecided(db) {
  const decided = [...await listInbox(db, 'approved'), ...await listInbox(db, 'discarded')];
  await db.batch(decided.map((e) => ({ store: 'inbox', op: 'delete', key: e.id })));
  return decided.length;
}
