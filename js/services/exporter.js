// Exportación: JSON (biblioteca, partes, errores, progreso, backup completo), CSV y Markdown.
import { FORMAT_NAME, SCHEMA_VERSION } from '../data/schema.js';
import { itemsToCsv } from './csv.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Huella SHA-256 del sobre sin el campo "checksum" (null si el navegador no ofrece crypto.subtle). */
export async function computeChecksum(envelope) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const { checksum, ...rest } = envelope;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rest)));
  return `sha256:${hex(digest)}`;
}

/** { present, valid }: valid es null si no se puede calcular. */
export async function verifyChecksum(envelope) {
  if (typeof envelope?.checksum !== 'string') return { present: false, valid: null };
  const actual = await computeChecksum(envelope);
  return { present: true, valid: actual === null ? null : actual === envelope.checksum };
}

async function finalize(envelope) {
  const checksum = await computeChecksum(envelope);
  return checksum ? { ...envelope, checksum } : envelope;
}

const header = (exportKind, now) => ({
  format: FORMAT_NAME,
  schemaVersion: SCHEMA_VERSION,
  exportedAt: new Date(now).toISOString(),
  exportKind,
  source: 'polskilab',
});

/** Biblioteca completa (solo elementos). */
export async function exportLibrary(db, { now = new Date() } = {}) {
  return finalize({ ...header('library', now), items: await db.getAll('items') });
}

/** Elementos de ciertos tipos y/o de una categoría. */
export async function exportItems(db, { types, category, now = new Date() } = {}) {
  const items = (await db.getAll('items'))
    .filter((i) => (!types || types.includes(i.type)) && (!category || i.category === category));
  return finalize({ ...header('partial', now), items });
}

/** Errores registrados (complemento de una biblioteca con los mismos ids). */
export async function exportMistakes(db, { now = new Date() } = {}) {
  return finalize({ ...header('partial', now), items: [], mistakes: await db.getAll('mistakes') });
}

/** Historial de aprendizaje: repasos y sesiones (complemento de una biblioteca con los mismos ids). */
export async function exportProgress(db, { now = new Date() } = {}) {
  return finalize({
    ...header('partial', now), items: [],
    reviews: await db.getAll('reviews'), sessions: await db.getAll('sessions'),
  });
}

/** Backup completo: todo lo necesario para restaurar el estado en otro dispositivo. */
export async function exportBackup(db, { settings = {}, now = new Date() } = {}) {
  const [items, reviews, mistakes, sessions] = await Promise.all(
    ['items', 'reviews', 'mistakes', 'sessions'].map((s) => db.getAll(s)),
  );
  return finalize({ ...header('backup', now), items, reviews, mistakes, sessions, settings });
}

export const serialize = (envelope) => JSON.stringify(envelope, null, 2);

/** CSV de vocabulario y frases (con BOM para que Excel respete los acentos). */
export async function exportCsv(db, { types = ['word', 'phrase'] } = {}) {
  const items = (await db.getAll('items')).filter((i) => types.includes(i.type));
  return `﻿${itemsToCsv(items)}`;
}

/** Markdown legible de apuntes y gramática (solo exportación). */
export async function exportMarkdown(db, { types = ['grammar', 'note', 'situation'], now = new Date() } = {}) {
  const items = (await db.getAll('items')).filter((i) => types.includes(i.type));
  const lines = ['# Polski Lab — Apuntes', '', `Exportado: ${new Date(now).toISOString().slice(0, 10)}`, ''];
  for (const i of items) {
    lines.push(`## ${i.pl}`, '');
    const meta = [i.es, i.category && `Categoría: ${i.category}`, i.level && `Nivel: ${i.level}`,
      i.tags?.length && `Etiquetas: ${i.tags.join(', ')}`].filter(Boolean);
    if (meta.length) lines.push(meta.join(' · '), '');
    if (i.explanation) lines.push(i.explanation, '');
    for (const ex of i.examples ?? []) lines.push(`- ${ex.pl}${ex.es ? ` — ${ex.es}` : ''}`);
    if (i.examples?.length) lines.push('');
    if (i.notes) lines.push(`> ${i.notes.replace(/\n/g, '\n> ')}`, '');
    lines.push(`<!-- id: ${i.id} -->`, '');
  }
  return lines.join('\n');
}

export function exportFilename(label, ext = 'json', now = new Date()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `polski-lab-${label}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.${ext}`;
}
