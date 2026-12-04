// Progreso del diario: cifras reales de lo que escribes, sin puntuaciones ni notas. Sin DOM.
// Solo lee las entradas (nunca las modifica). «Verbos usados» se reconoce con los verbos de tu
// biblioteca que tienen tabla de presente; lo que no esté en ella no se puede contar.
import { entryStats, countWords } from './journal.js';
import { usedConnectors } from './journal-topics.js';

const wordsOf = (text) => (String(text ?? '').match(/\p{L}+/gu) ?? []).map((w) => w.toLowerCase().normalize('NFC'));

/**
 * Ids de los verbos de la biblioteca que aparecen en `text` (infinitivo o forma de presente). Una forma
 * que podría ser de dos verbos distintos no se cuenta: es mejor no contar que contar mal.
 * `knowledge` sale de buildKnowledge (journal-checker).
 */
export function verbsUsedIn(text, knowledge) {
  const found = new Set();
  for (const w of wordsOf(text)) {
    const inf = knowledge.infinitives.get(w);
    if (inf) { found.add(inf.id); continue; }
    const ids = new Set((knowledge.formIndex.get(w) ?? []).map((m) => m.verb.id));
    if (ids.size === 1) found.add([...ids][0]);
  }
  return found;
}

/** Cifras de una entrada para compararlas en el tiempo. */
export function entryMetrics(entry, knowledge, mistakes = []) {
  const s = entryStats(entry, mistakes);
  return {
    words: s.words, sentences: s.sentences, distinctWords: s.distinctWords, errors: s.markedErrors,
    verbs: verbsUsedIn(entry.original, knowledge).size, connectors: usedConnectors(entry.original).length,
    newWords: new Set(entry.newWords ?? []).size, level: entry.level ?? null,
  };
}

/**
 * Resumen general: { entries, words, newWords, verbs: [{ id, pl, entries }] (por nº de entradas, más usados
 * primero), corrected }. `newWords` cuenta ids distintos guardados desde el diario.
 */
export function progressSummary(entries, knowledge) {
  const perVerb = new Map();
  const newWords = new Set();
  let words = 0;
  let corrected = 0;
  for (const e of entries) {
    words += countWords(e.original);
    if (e.corrected) corrected += 1;
    (e.newWords ?? []).forEach((id) => newWords.add(id));
    for (const id of verbsUsedIn(e.original, knowledge)) perVerb.set(id, (perVerb.get(id) ?? 0) + 1);
  }
  const names = new Map(knowledge.verbs.map((v) => [v.id, v.inf]));
  const verbs = [...perVerb].map(([id, n]) => ({ id, pl: names.get(id) ?? id, entries: n }))
    .sort((a, b) => b.entries - a.entries || a.pl.localeCompare(b.pl, 'pl'));
  return { entries: entries.length, words, newWords: newWords.size, verbs, corrected };
}

/** Palabras por entrada, de la más antigua a la más reciente (las últimas `n`). */
export function wordsSeries(entries, n = 12) {
  return [...entries]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .slice(-n).map((e) => ({ id: e.id, date: e.date, words: countWords(e.original) }));
}

const ROWS = [
  ['words', 'Palabras'], ['sentences', 'Frases'], ['distinctWords', 'Palabras distintas'],
  ['verbs', 'Verbos distintos'], ['connectors', 'Conectores (i, ale, ponieważ…)'], ['errors', 'Errores marcados'],
];

/**
 * Compara dos entradas en orden cronológico: { older, newer, rows: [{ key, label, a, b, delta }], note }.
 * No valora: `delta` es la diferencia entre la más reciente y la más antigua.
 */
export function compareEntries(x, y, knowledge, mistakes = []) {
  const [older, newer] = [x, y].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  const a = entryMetrics(older, knowledge, mistakes);
  const b = entryMetrics(newer, knowledge, mistakes);
  const rows = ROWS.map(([key, label]) => ({ key, label, a: a[key], b: b[key], delta: b[key] - a[key] }));
  return { older, newer, rows, note: evolutionNote(rows) };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Frase breve y neutra sobre lo que creció; sin juicios si no hubo crecimiento. */
export function evolutionNote(rows) {
  const d = Object.fromEntries(rows.map((r) => [r.key, r.delta]));
  const parts = [];
  if (d.words > 0) parts.push(`${plural(d.words, 'palabra más', 'palabras más')}`);
  if (d.distinctWords > 0) parts.push(`${plural(d.distinctWords, 'palabra distinta más', 'palabras distintas más')}`);
  if (d.verbs > 0) parts.push(`${plural(d.verbs, 'verbo distinto más', 'verbos distintos más')}`);
  if (d.connectors > 0) parts.push(`${plural(d.connectors, 'conector más', 'conectores más')}`);
  return parts.length
    ? `En la entrada más reciente hay ${parts.join(', ')}.`
    : 'Sin aumentos destacados: cada entrada es distinta y no hace falta que siempre crezca.';
}
