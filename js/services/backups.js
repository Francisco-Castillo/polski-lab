// Historial de copias de seguridad (solo metadatos), recordatorio y verificación sin restaurar.
// Los archivos de backup viven donde la persona los guarde: la app no tiene copia en la nube.
import { inspectEnvelope } from './importer.js';

const KEY = 'backups';
const MAX_HISTORY = 30;
const DAY = 24 * 60 * 60 * 1000;

export async function listBackups(db) {
  return (await db.get('meta', KEY))?.list ?? [];
}

/** Registra un backup generado: { kind: 'completo' | 'previo', filename, size, counts, checksum, at }. */
export async function recordBackup(db, info) {
  const list = [{ ...info, at: info.at ?? new Date().toISOString() }, ...(await listBackups(db))].slice(0, MAX_HISTORY);
  await db.put('meta', { key: KEY, list });
  return list;
}

/** Último backup registrado (ISO) o null. */
export async function lastBackupAt(db) {
  return (await listBackups(db))[0]?.at ?? null;
}

/** Cuántas cosas cambiaron desde la fecha dada (0 si no hay fecha: todo es "sin respaldar"). */
export async function changesSince(db, iso) {
  const [items, mistakes, sessions, reviews] = await Promise.all(
    ['items', 'mistakes', 'sessions', 'reviews'].map((s) => db.getAll(s)),
  );
  if (!iso) return items.length + mistakes.length + sessions.length;
  return items.filter((i) => (i.updatedAt ?? i.createdAt ?? '') > iso).length
    + mistakes.filter((m) => m.at > iso).length
    + sessions.filter((s) => (s.finishedAt ?? s.startedAt ?? '') > iso).length
    + reviews.filter((r) => (r.lastReviewedAt ?? '') > iso).length;
}

/**
 * ¿Hay que recordar el backup? Solo si hay algo sin respaldar y pasaron `reminderDays` días
 * (o nunca se hizo uno). `reminderDays` 0 = recordatorios desactivados.
 */
export async function backupReminder(db, { reminderDays = 7, legacyLast = null, now = new Date() } = {}) {
  // `legacyLast`: fecha guardada en ajustes por versiones anteriores, antes de existir el historial.
  const last = [await lastBackupAt(db), legacyLast].filter(Boolean).sort().pop() ?? null;
  const unsaved = await changesSince(db, last);
  const days = last ? Math.floor((new Date(now).getTime() - new Date(last).getTime()) / DAY) : null;
  const due = reminderDays > 0 && unsaved > 0 && (days === null || days >= reminderDays);
  return { due, days, unsaved, last };
}

/** Comprueba un archivo de backup SIN restaurarlo: formato, versión, estructura e integridad. */
export async function verifyBackupText(text, filename = '') {
  const info = await inspectEnvelope(text, filename);
  return {
    ok: info.validation.ok && info.checksum.valid !== false,
    version: info.envelope.schemaVersion, migrated: info.migration.applied.length > 0,
    exportKind: info.envelope.exportKind ?? null, exportedAt: info.envelope.exportedAt ?? null,
    counts: info.validation.counts, checksum: info.checksum,
    errors: info.validation.errors, warnings: info.validation.warnings,
  };
}
