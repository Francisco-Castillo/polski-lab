// CSV para vocabulario y frases. Es una vista simplificada y con pérdida del formato JSON
// (no incluye conjugaciones, historial ni estadísticas).
import { stripDiacritics } from './text.js';
import { FORMAT_NAME, SCHEMA_VERSION, LIMITS } from '../data/schema.js';

export const CSV_COLUMNS = ['id', 'tipo', 'polaco', 'español', 'ejemplo_pl', 'ejemplo_es', 'categoria', 'nivel', 'etiquetas', 'origen'];

/** Analiza CSV (RFC 4180): comillas, saltos de línea dentro de campos, BOM y delimitador , ; o tabulador. */
export function parseCsv(input) {
  let text = String(input).replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function toCsv(rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function itemsToCsv(items) {
  const rows = [CSV_COLUMNS];
  for (const i of items) {
    const ex = i.examples?.[0];
    rows.push([i.id, i.type, i.pl, i.es ?? '', ex?.pl ?? '', ex?.es ?? '', i.category ?? '', i.level ?? '', (i.tags ?? []).join('|'), i.source ?? '']);
  }
  return toCsv(rows);
}

const norm = (s) => stripDiacritics(s).toLowerCase().trim();
const HEADERS = {
  id: 'id',
  tipo: 'type', type: 'type',
  polaco: 'pl', pl: 'pl', polish: 'pl',
  espanol: 'es', es: 'es', spanish: 'es', traduccion: 'es',
  ejemplo_pl: 'examplePl', ejemplo_es: 'exampleEs',
  categoria: 'category', category: 'category',
  nivel: 'level', level: 'level',
  etiquetas: 'tags', tags: 'tags',
  origen: 'source', source: 'source',
};
const TYPES = {
  word: 'word', palabra: 'word', vocabulario: 'word',
  phrase: 'phrase', frase: 'phrase',
  verb: 'verb', verbo: 'verb',
  grammar: 'grammar', gramatica: 'grammar', note: 'note', apunte: 'note', situation: 'situation', situacion: 'situation',
};

export class CsvError extends Error {}

/**
 * Convierte CSV a un sobre JSON estándar para que pase por la misma validación,
 * vista previa y detección de duplicados que cualquier otra importación.
 * Devuelve { envelope, warnings }.
 */
export function csvToEnvelope(text, { defaultType = 'word' } = {}) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new CsvError('El CSV necesita una fila de encabezados y al menos una fila de datos.');
  if (rows.length - 1 > LIMITS.maxItems) throw new CsvError(`El CSV supera el máximo de ${LIMITS.maxItems} filas.`);

  const cols = rows[0].map((h) => HEADERS[norm(h)] ?? null);
  if (!cols.includes('pl')) throw new CsvError('No se encontró la columna "polaco" en los encabezados.');

  const items = [];
  const warnings = [];
  rows.slice(1).forEach((r, n) => {
    const v = {};
    cols.forEach((c, i) => { if (c && (r[i] ?? '').trim() !== '') v[c] = r[i].trim(); });
    if (!v.pl) { warnings.push({ row: n + 2, message: 'Fila sin texto en polaco: se omite.' }); return; }
    const type = v.type ? TYPES[norm(v.type)] : defaultType;
    if (!type) { warnings.push({ row: n + 2, message: `Tipo desconocido "${v.type}": se omite.` }); return; }
    const item = { type, pl: v.pl };
    if (v.id) item.id = v.id;
    if (v.es) item.es = v.es;
    if (v.examplePl) item.examples = [{ pl: v.examplePl, ...(v.exampleEs ? { es: v.exampleEs } : {}) }];
    if (v.category) item.category = v.category;
    if (v.level) item.level = v.level.toUpperCase();
    if (v.tags) item.tags = v.tags.split('|').map((t) => t.trim()).filter(Boolean);
    if (v.source) item.source = v.source.toLowerCase();
    items.push(item);
  });
  return { envelope: { format: FORMAT_NAME, schemaVersion: SCHEMA_VERSION, source: 'imported', items }, warnings };
}
