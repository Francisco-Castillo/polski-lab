// Importación: validar → migrar → detectar duplicados/conflictos → vista previa → confirmar.
// analyzeImport() no modifica nada; applyImport() y restoreReplace() escriben de forma atómica.
import { LIMITS } from '../data/schema.js';
import { validateEnvelope } from '../data/validate.js';
import { migrate, MigrationError } from '../data/migrations.js';
import { csvToEnvelope, CsvError } from './csv.js';
import { verifyChecksum } from './exporter.js';
import { slugId, uniqueId, duplicateKey } from './items.js';

export class ImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportError';
  }
}

const nowIso = (now) => new Date(now ?? Date.now()).toISOString();

// Campos que definen el contenido; se ignoran los de uso personal al comparar.
const CONTENT_FIELDS = ['type', 'pl', 'es', 'explanation', 'examples', 'category', 'level', 'tags', 'data'];
const canon = (v) => JSON.stringify(v ?? null);
const sameContent = (a, b) => CONTENT_FIELDS.every((k) => canon(a[k]) === canon(b[k]));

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
    throw new ImportError(`El texto no es JSON válido: ${err.message}`);
  }
}

const hasPathIndex = (path, collection, i) => {
  const base = `${collection}[${i}]`;
  return path === base || path.startsWith(`${base}.`);
};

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
  const fatalErrors = validation.errors.filter((e) => !/^(items|reviews|mistakes|sessions)\[/.test(e.path));
  const plan = {
    envelope, migration: { from: migrated.from, to: migrated.to, applied: migrated.applied },
    checksum, validation, csvWarnings, fatalErrors, blocked: fatalErrors.length > 0,
    entries: [], extras: { reviews: [], mistakes: [], sessions: [], settings: null },
    counts: { new: 0, same: 0, conflict: 0, 'possible-duplicate': 0, 'duplicate-in-file': 0, invalid: 0 },
    invalidExtras: 0,
  };
  if (plan.blocked) return plan;

  const existing = await db.getAll('items');
  const byId = new Map(existing.map((i) => [i.id, i]));
  const byKey = new Map(existing.map((i) => [duplicateKey(i), i]));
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
      if (byId.has(item.id)) {
        entry.existing = byId.get(item.id);
        entry.status = sameContent(item, entry.existing) ? 'same' : 'conflict';
      } else if (byKey.has(key)) {
        entry.existing = byKey.get(key);
        entry.status = 'possible-duplicate';
      } else if (seenKeys.has(key)) {
        entry.status = 'duplicate-in-file';
      } else {
        entry.status = 'new';
      }
      seenKeys.add(key);
    }
    entry.action = allowedActions(entry.status)[0];
    plan.counts[entry.status] += 1;
    plan.entries.push(entry);
  });

  for (const key of ['reviews', 'mistakes', 'sessions']) {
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
  reviewsAdded: 0, mistakesAdded: 0, sessionsAdded: 0, details: [],
});

/**
 * Fusiona el archivo con la biblioteca. Nunca borra ni sobrescribe sin que el usuario lo haya
 * elegido ("replace"); los repasos y errores existentes se conservan. Todo en una transacción.
 */
export async function applyImport(db, plan, { allowBadChecksum = false, now } = {}) {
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

  await db.batch(ops);
  return report;
}

/**
 * Restauración completa: reemplaza TODO el contenido por el del archivo.
 * La interfaz debe pedir confirmación explícita y ofrecer antes un backup del estado actual.
 */
export async function restoreReplace(db, plan, { allowBadChecksum = false, applySettings } = {}) {
  assertApplicable(plan, allowBadChecksum);
  const report = emptyReport();
  const ops = ['items', 'reviews', 'mistakes', 'sessions'].map((store) => ({ store, op: 'clear' }));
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

  await db.batch(ops);
  if (plan.extras.settings && applySettings) applySettings(plan.extras.settings);
  return report;
}
