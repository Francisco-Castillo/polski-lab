// Importación: validar → migrar → detectar duplicados/conflictos → vista previa → confirmar.
// analyzeImport() no modifica nada; applyImport() y restoreReplace() escriben de forma atómica.
import { LIMITS, FORMAT_NAME, SCHEMA_VERSION } from '../data/schema.js';
import { validateEnvelope } from '../data/validate.js';
import { migrate, MigrationError } from '../data/migrations.js';
import { csvToEnvelope, CsvError } from './csv.js';
import { verifyChecksum } from './exporter.js';
import { slugId, uniqueId, duplicateKey, sameContent } from './items.js';
import { recordChangeOps } from './changes.js';

export class ImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportError';
  }
}

const nowIso = (now) => new Date(now ?? Date.now()).toISOString();

/** Acciones que el usuario puede elegir para cada estado (la primera es la de por defecto). */
export function allowedActions(status) {
  switch (status) {
    case 'new': return ['add', 'skip'];
    case 'conflict': return ['keep', 'replace', 'both'];
    case 'possible-duplicate': return ['skip', 'add'];
    default: return ['skip']; // same, duplicate-in-file, invalid
  }
}

function parseInput(text, filename) {
  if (new TextEncoder().encode(text).length > LIMITS.maxFileBytes) {
    throw new ImportError(`El archivo supera el límite de ${LIMITS.maxFileBytes / 1024 / 1024} MB.`);
  }
  if (!text.trim()) throw new ImportError('El contenido está vacío.');
  if (/\.csv$/i.test(filename)) {
    try {
      const { envelope, warnings } = csvToEnvelope(text);
      return { raw: envelope, csvWarnings: warnings };
    } catch (err) {
      if (err instanceof CsvError) throw new ImportError(err.message);
      throw err;
    }
  }
  if (/\.(md|markdown|txt)$/i.test(filename)) {
    throw new ImportError('La importación de Markdown/TXT aún no está disponible. Usa JSON o CSV.');
  }
  try {
    return { raw: JSON.parse(text.replace(/^﻿/, '')), csvWarnings: [] };
  } catch (err) {
    const fromLines = linesToEnvelope(text);
    if (fromLines) return { raw: fromLines, csvWarnings: [] };
    throw new ImportError(`El texto no es JSON válido: ${err.message}`);
  }
}

/**
 * Texto simple: una entrada por línea con el formato `polaco = español`.
 * Devuelve null si alguna línea no lo cumple (entonces se informa del error de JSON).
 * El tipo es una suposición (varias palabras o puntuación final → frase; si no, palabra): la
 * persona puede corregirlo en la bandeja antes de aprobar.
 */
export function linesToEnvelope(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || lines.length > LIMITS.maxItems) return null;
  const items = [];
  for (const line of lines) {
    const m = line.match(/^(.+?)\s+=\s+(.+)$/);
    if (!m) return null;
    const pl = m[1].trim();
    items.push({ type: /\s|[.?!]$/.test(pl) ? 'phrase' : 'word', pl, es: m[2].trim() });
  }
  return { format: FORMAT_NAME, schemaVersion: SCHEMA_VERSION, items };
}

/** Índices para clasificar elementos frente a la biblioteca actual. */
export function libraryIndex(items) {
  return { byId: new Map(items.map((i) => [i.id, i])), byKey: new Map(items.map((i) => [duplicateKey(i), i])) };
}

/** Estado de un elemento frente a la biblioteca: new | same | conflict | possible-duplicate. */
export function classifyAgainst(item, { byId, byKey }) {
  if (byId.has(item.id)) {
    const existing = byId.get(item.id);
    return { status: sameContent(item, existing) ? 'same' : 'conflict', existing };
  }
  const dup = byKey.get(duplicateKey(item));
  return dup ? { status: 'possible-duplicate', existing: dup } : { status: 'new', existing: null };
}

const hasPathIndex = (path, collection, i) => {
  const base = `${collection}[${i}]`;
  return path === base || path.startsWith(`${base}.`);
};

/**
 * Lee, migra y valida un archivo sin tocar la base de datos (para verificar un backup).
 * Lanza ImportError si no se puede ni leer.
 */
export async function inspectEnvelope(text, filename = '') {
  const { raw } = parseInput(text, filename);
  const checksum = await verifyChecksum(raw);
  let migrated;
  try {
    migrated = migrate(raw);
  } catch (err) {
    if (err instanceof MigrationError) throw new ImportError(err.message);
    throw err;
  }
  return { envelope: migrated.envelope, migration: migrated, checksum, validation: validateEnvelope(migrated.envelope) };
}

/**
 * Analiza el contenido sin modificar nada. Devuelve el plan para la vista previa.
 * Lanza ImportError si no se puede ni leer (JSON inválido, versión futura, tamaño…).
 */
export async function analyzeImport(db, text, { filename = '' } = {}) {
  const { raw, csvWarnings } = parseInput(text, filename);
  const checksum = await verifyChecksum(raw);

  let migrated;
  try {
    migrated = migrate(raw);
  } catch (err) {
    if (err instanceof MigrationError) throw new ImportError(err.message);
    throw err;
  }
  const envelope = migrated.envelope;
  const validation = validateEnvelope(envelope);

  // Errores que afectan al archivo entero (no a un elemento concreto) bloquean la importación.
  const fatalErrors = validation.errors.filter((e) => !/^(items|reviews|mistakes|sessions|journal|changes)\[/.test(e.path));
  const plan = {
    envelope, migration: { from: migrated.from, to: migrated.to, applied: migrated.applied },
    checksum, validation, csvWarnings, fatalErrors, blocked: fatalErrors.length > 0,
    entries: [], extras: { reviews: [], mistakes: [], sessions: [], journal: [], changes: [], settings: null },
    counts: { new: 0, same: 0, conflict: 0, 'possible-duplicate': 0, 'duplicate-in-file': 0, invalid: 0 },
    invalidExtras: 0,
  };
  if (plan.blocked) return plan;

  const existing = await db.getAll('items');
  const { byId, byKey } = libraryIndex(existing);
  const seenKeys = new Set();
  const defaultSource = envelope.source ?? 'imported';

  envelope.items.forEach((rawItem, index) => {
    const errors = validation.errors.filter((e) => hasPathIndex(e.path, 'items', index));
    const entry = { index, item: null, existing: null, status: 'invalid', errors, selected: true, category: '(sin categoría)' };
    if (errors.length) {
      entry.item = rawItem;
    } else {
      const item = { ...rawItem, source: rawItem.source ?? defaultSource, id: rawItem.id ?? slugId(rawItem.type, rawItem.pl) };
      entry.item = item;
      entry.category = item.category || '(sin categoría)';
      const key = duplicateKey(item);
      const found = classifyAgainst(item, { byId, byKey });
      entry.status = found.status;
      entry.existing = found.existing;
      if (found.status === 'new' && seenKeys.has(key)) entry.status = 'duplicate-in-file';
      seenKeys.add(key);
    }
    entry.action = allowedActions(entry.status)[0];
    plan.counts[entry.status] += 1;
    plan.entries.push(entry);
  });

  for (const key of ['reviews', 'mistakes', 'sessions', 'journal', 'changes']) {
    (envelope[key] ?? []).forEach((value, i) => {
      if (validation.errors.some((e) => hasPathIndex(e.path, key, i))) plan.invalidExtras += 1;
      else plan.extras[key].push(value);
    });
  }
  plan.extras.settings = envelope.settings ?? null;
  return plan;
}

/** Categorías del archivo con su número de elementos importables (para la vista previa). */
export function previewCategories(plan) {
  const map = new Map();
  for (const e of plan.entries) {
    if (e.status === 'invalid') continue;
    map.set(e.category, (map.get(e.category) ?? 0) + 1);
  }
  return [...map].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function setCategorySelected(plan, category, selected) {
  for (const e of plan.entries) if (e.category === category) e.selected = selected;
}

export function setAction(entry, action) {
  if (!allowedActions(entry.status).includes(action)) throw new ImportError(`Acción no permitida para "${entry.status}": ${action}`);
  entry.action = action;
}

function assertApplicable(plan, allowBadChecksum) {
  if (plan.blocked) throw new ImportError('El archivo tiene errores que impiden importarlo.');
  if (plan.checksum.present && plan.checksum.valid === false && !allowBadChecksum) {
    throw new ImportError('La huella de integridad no coincide: el archivo pudo dañarse o modificarse. Confirma explícitamente para importarlo igualmente.');
  }
}

const emptyReport = () => ({
  added: 0, replaced: 0, keptBoth: 0, skipped: 0, invalid: 0,
  reviewsAdded: 0, mistakesAdded: 0, sessionsAdded: 0, journalAdded: 0, changesAdded: 0, details: [],
});

/**
 * Fusiona el archivo con la biblioteca. Nunca borra ni sobrescribe sin que el usuario lo haya
 * elegido ("replace"); los repasos y errores existentes se conservan. Todo en una transacción.
 */
export async function applyImport(db, plan, { allowBadChecksum = false, now } = {}) {
  const { ops, report } = await buildImportOps(db, plan, { allowBadChecksum, now });
  await db.batch(ops);
  return report;
}

/**
 * Calcula las operaciones de escritura de una fusión sin ejecutarlas (así otros módulos, como la
 * bandeja, pueden añadir sus propias operaciones y escribir todo en una única transacción).
 */
export async function buildImportOps(db, plan, { allowBadChecksum = false, now } = {}) {
  assertApplicable(plan, allowBadChecksum);
  const stamp = nowIso(now);
  const report = emptyReport();
  const ops = [];
  const [items, reviews, mistakes, sessions] = await Promise.all(
    ['items', 'reviews', 'mistakes', 'sessions'].map((s) => db.getAll(s)),
  );
  const takenIds = new Set(items.map((i) => i.id));
  const presentIds = new Set(takenIds);

  for (const e of plan.entries) {
    const action = e.selected ? e.action : 'skip';
    if (e.status === 'invalid') { report.invalid += 1; continue; }
    if (!allowedActions(e.status).includes(action) || action === 'skip' || action === 'keep') {
      report.skipped += 1; continue;
    }
    const base = { ...e.item, createdAt: e.item.createdAt ?? stamp, updatedAt: e.item.updatedAt ?? stamp };
    if (action === 'add') {
      ops.push({ store: 'items', op: 'put', value: base });
      takenIds.add(base.id); presentIds.add(base.id); report.added += 1;
    } else if (action === 'replace') {
      const old = e.existing;
      ops.push(...await recordChangeOps(db, old, 'replace', stamp)); // la versión reemplazada queda en el historial
      ops.push({ store: 'items', op: 'put', value: {
        ...base, createdAt: old.createdAt ?? base.createdAt, updatedAt: stamp,
        status: e.item.status ?? old.status, notes: e.item.notes ?? old.notes,
      } });
      report.replaced += 1;
      report.details.push(`Reemplazado: ${old.pl}`);
    } else if (action === 'both') {
      const id = uniqueId(`${base.id}-importado`, takenIds);
      ops.push({ store: 'items', op: 'put', value: { ...base, id } });
      takenIds.add(id); presentIds.add(id); report.keptBoth += 1;
    }
  }

  const reviewIds = new Set(reviews.map((r) => r.itemId));
  for (const r of plan.extras.reviews) {
    if (reviewIds.has(r.itemId) || !presentIds.has(r.itemId)) continue;
    ops.push({ store: 'reviews', op: 'put', value: r });
    reviewIds.add(r.itemId); report.reviewsAdded += 1;
  }
  const mistakeIds = new Set(mistakes.map((m) => m.id));
  for (const m of plan.extras.mistakes) {
    if (mistakeIds.has(m.id)) continue;
    ops.push({ store: 'mistakes', op: 'put', value: m });
    mistakeIds.add(m.id); report.mistakesAdded += 1;
  }
  const sessionIds = new Set(sessions.map((s) => s.id));
  for (const s of plan.extras.sessions) {
    if (sessionIds.has(s.id) || !s.finishedAt) continue; // las sesiones sin terminar no se mezclan
    ops.push({ store: 'sessions', op: 'put', value: s });
    sessionIds.add(s.id); report.sessionsAdded += 1;
  }

  const journalIds = new Set((await db.getAll('journal')).map((j) => j.id));
  for (const j of plan.extras.journal) {
    if (journalIds.has(j.id)) continue; // nunca se sobrescribe una entrada del diario
    ops.push({ store: 'journal', op: 'put', value: j });
    journalIds.add(j.id); report.journalAdded += 1;
  }
  const changeIds = new Set((await db.getAll('changes')).map((c) => c.id));
  for (const c of plan.extras.changes) {
    if (changeIds.has(c.id)) continue;
    ops.push({ store: 'changes', op: 'put', value: c });
    changeIds.add(c.id); report.changesAdded += 1;
  }

  return { ops, report };
}

/**
 * Restauración completa: reemplaza TODO el contenido por el del archivo.
 * La interfaz debe pedir confirmación explícita y ofrecer antes un backup del estado actual.
 */
export async function restoreReplace(db, plan, { allowBadChecksum = false, applySettings } = {}) {
  assertApplicable(plan, allowBadChecksum);
  const report = emptyReport();
  const ops = ['items', 'reviews', 'mistakes', 'sessions', 'journal', 'changes'].map((store) => ({ store, op: 'clear' }));
  const ids = new Set();
  for (const e of plan.entries) {
    if (e.status === 'invalid') { report.invalid += 1; continue; }
    if (e.status === 'duplicate-in-file' || ids.has(e.item.id)) { report.skipped += 1; continue; }
    ids.add(e.item.id);
    ops.push({ store: 'items', op: 'put', value: e.item });
    report.added += 1;
  }
  for (const r of plan.extras.reviews) {
    if (!ids.has(r.itemId)) continue;
    ops.push({ store: 'reviews', op: 'put', value: r }); report.reviewsAdded += 1;
  }
  for (const m of plan.extras.mistakes) { ops.push({ store: 'mistakes', op: 'put', value: m }); report.mistakesAdded += 1; }
  for (const s of plan.extras.sessions) { ops.push({ store: 'sessions', op: 'put', value: s }); report.sessionsAdded += 1; }
  for (const j of plan.extras.journal) { ops.push({ store: 'journal', op: 'put', value: j }); report.journalAdded += 1; }
  for (const c of plan.extras.changes) { ops.push({ store: 'changes', op: 'put', value: c }); report.changesAdded += 1; }

  await db.batch(ops);
  if (plan.extras.settings && applySettings) applySettings(plan.extras.settings);
  return report;
}
