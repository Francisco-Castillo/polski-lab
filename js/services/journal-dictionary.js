// Diccionario contextual del diario: busca una palabra o expresión (en español o en polaco) en la
// biblioteca y en un banco básico de expresiones A1-A2. Sin DOM. Solo se consulta cuando la persona
// lo pide: nada se traduce ni se reemplaza solo.
import { normalizeLoose } from './text.js';
import { createItem, duplicateKey } from './items.js';

export const DICT_PACK_URL = 'docs/packs/expresiones-diario-a1.json';
export const DICT_PACK_FILE = 'expresiones-diario-a1.json';
const SEARCHABLE = ['word', 'phrase', 'verb'];

/**
 * Entradas consultables: elementos de la biblioteca con traducción (`origin: 'library'`) y elementos
 * del banco básico que aún no están en ella (`origin: 'bank'`). Si algo está en los dos sitios gana la
 * biblioteca (mismo tipo y polaco sin diacríticos).
 */
export function dictionaryEntries(libraryItems, bankItems = []) {
  const lib = libraryItems.filter((i) => SEARCHABLE.includes(i.type) && i.pl && i.es);
  const have = new Set(libraryItems.map(duplicateKey));
  const bank = bankItems.filter((i) => SEARCHABLE.includes(i.type) && i.pl && i.es && !have.has(duplicateKey(i)));
  return [
    ...lib.map((item) => ({ origin: 'library', item })),
    ...bank.map((item) => ({ origin: 'bank', item })),
  ];
}

const tokens = (s) => normalizeLoose(s).split(' ').filter(Boolean);

/** Cuánto encaja una entrada con la consulta: 0 = no encaja; mayor = mejor. Todas las palabras deben aparecer. */
function score(entry, qTokens, qFull) {
  const fields = [entry.item.es, entry.item.pl].filter(Boolean).map(normalizeLoose);
  let best = 0;
  fields.forEach((f, i) => {
    const words = f.split(/[;]\s*|\s+/).filter(Boolean);
    if (!qTokens.every((t) => words.some((w) => w.startsWith(t)) || f.includes(t))) return;
    const parts = f.split(/\s*;\s*/);
    let s = 1;
    if (parts.some((p) => p === qFull)) s = 4;
    else if (parts.some((p) => p.startsWith(qFull))) s = 3;
    else if (f.includes(qFull)) s = 2;
    best = Math.max(best, s + (i === 0 ? 0.5 : 0));
  });
  return best;
}

/** Coincidencias ordenadas por relevancia (la biblioteca antes que el banco a igualdad). */
export function searchDictionary(entries, query, { limit = 8 } = {}) {
  const qFull = normalizeLoose(query ?? '');
  if (!qFull) return [];
  const qTokens = tokens(query);
  return entries
    .map((e) => ({ e, s: score(e, qTokens, qFull) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.e.origin === 'library' ? -1 : 1) - (b.e.origin === 'library' ? -1 : 1) || a.e.item.pl.localeCompare(b.e.item.pl, 'pl'))
    .slice(0, limit)
    .map((x) => x.e);
}

/**
 * Guarda una expresión del banco en el vocabulario personal (la biblioteca). No duplica: si ya existe un
 * elemento del mismo tipo y polaco, lo devuelve sin crear nada. Conserva la etiqueta de borrador.
 * Devuelve { item, created }.
 */
export async function saveToVocabulary(db, bankItem, { now, source = 'polskilab' } = {}) {
  const key = duplicateKey(bankItem);
  const existing = (await db.getAll('items')).find((i) => duplicateKey(i) === key);
  if (existing) return { item: existing, created: false };
  const { id, createdAt, updatedAt, ...fields } = bankItem;
  const item = await createItem(db, { ...fields, id, source, status: 'pending' }, now ? new Date(now).toISOString() : undefined);
  return { item, created: true };
}
