// Migraciones del formato de intercambio (no confundir con la versión de
// IndexedDB). Cada entrada N migra un sobre de la versión N a la N+1.
// Regla: aceptar versiones anteriores (migrando), rechazar versiones futuras.
import { FORMAT_NAME, SCHEMA_VERSION } from './schema.js';

// 1→2: la versión 2 añade las colecciones "journal" (diario) y "changes" (versiones previas)
// en los backups. Un backup v1 no las tenía: se declaran vacías. No se toca nada más.
export const MIGRATIONS = {
  1: (env) => (env.exportKind === 'backup'
    ? { ...env, journal: env.journal ?? [], changes: env.changes ?? [] }
    : env),
};

export class MigrationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MigrationError';
  }
}

/**
 * Lleva un sobre a la versión `target`. No modifica el original.
 * Devuelve { envelope, from, to, applied } o lanza MigrationError.
 */
export function migrate(envelope, target = SCHEMA_VERSION, migrations = MIGRATIONS) {
  if (envelope === null || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new MigrationError('El contenido debe ser un objeto JSON.');
  }
  if (envelope.format !== FORMAT_NAME) {
    throw new MigrationError(`No es un archivo de Polski Lab (se esperaba format "${FORMAT_NAME}").`);
  }
  const from = envelope.schemaVersion;
  if (!Number.isInteger(from) || from < 1) {
    throw new MigrationError('Falta "schemaVersion" o no es un entero válido.');
  }
  if (from > target) {
    throw new MigrationError(
      `El archivo usa la versión ${from} del formato, más nueva que la que entiende esta app (${target}). Actualiza Polski Lab.`,
    );
  }

  let current = structuredClone(envelope);
  const applied = [];
  for (let v = from; v < target; v++) {
    const step = migrations[v];
    if (typeof step !== 'function') {
      throw new MigrationError(`No existe migración de la versión ${v} a la ${v + 1}.`);
    }
    current = step(current);
    current.schemaVersion = v + 1;
    applied.push(`${v}→${v + 1}`);
  }
  return { envelope: current, from, to: target, applied };
}
