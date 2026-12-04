// Diario personal en polaco. Sin DOM. El texto ORIGINAL nunca se corrige ni se reemplaza: la versión
// corregida y las explicaciones son campos aparte que escribe la persona (o pega de otra fuente).
import { validateJournalEntry } from '../data/validate.js';
import { newMistake } from './mistakes.js';
import { dayKey } from './stats.js';
import { normalizeLoose } from './text.js';

export const RECOMMENDED_SENTENCES = { min: 3, max: 5 };

export class JournalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JournalError';
  }
}

// Lo único que puede cambiar tras crear la entrada: el original, la fecha y el id nunca.
const UPDATABLE_FIELDS = ['corrected', 'explanations', 'corrections', 'newWords'];

const nowIso = (now) => new Date(now ?? Date.now()).toISOString();

/** Cuenta frases (terminadas en . ! ? … o el final del texto). Solo orienta: no impone nada. */
export function countSentences(text) {
  return String(text ?? '').split(/[.!?…]+(?:\s+|$)/).filter((s) => s.trim()).length;
}

export const countWords = (text) => (String(text ?? '').match(/\S+/g) ?? []).length;

/** Mensaje de orientación según el número de frases (3 a 5 recomendadas). */
export function sentenceHint(n) {
  const { min, max } = RECOMMENDED_SENTENCES;
  if (n === 0) return `Escribe de ${min} a ${max} frases.`;
  if (n < min) return `${n} ${n === 1 ? 'frase' : 'frases'}. Recomendado: de ${min} a ${max}.`;
  if (n > max) return `${n} frases. Recomendado: de ${min} a ${max}, pero puedes escribir las que quieras.`;
  return `${n} frases.`;
}

function newId(date, taken) {
  const base = `diario-${date}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** Guarda una entrada nueva. `date` (YYYY-MM-DD) por defecto es hoy. */
export async function createEntry(db, { original, date, now, topic, level, answers, newWords } = {}) {
  const text = String(original ?? '').trim();
  if (!text) throw new JournalError('Escribe algo antes de guardar.');
  const stamp = nowIso(now);
  const day = date ?? dayKey(now ?? Date.now());
  const taken = new Set((await db.getAll('journal')).map((e) => e.id));
  const entry = { id: newId(day, taken), date: day, createdAt: stamp, updatedAt: stamp, original: text, source: 'manual' };
  // Escritura guiada (opcionales): solo se guardan si la persona los usó.
  if (topic) entry.topic = topic;
  if (level) entry.level = level;
  if (answers?.length) entry.answers = answers;
  if (newWords?.length) entry.newWords = [...new Set(newWords)];
  const { errors } = validateJournalEntry(entry);
  if (errors.length) throw new JournalError(errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
  await db.put('journal', entry);
  return entry;
}

/**
 * Actualiza la versión corregida, las explicaciones, las correcciones del entrenador y las palabras nuevas. El original, la fecha y el id son
 * inmutables: intentar cambiarlos es un error, no se ignora en silencio.
 */
export async function updateEntry(db, id, changes, { now } = {}) {
  const current = await db.get('journal', id);
  if (!current) throw new JournalError('No existe esa entrada.');
  for (const k of Object.keys(changes)) {
    if (!UPDATABLE_FIELDS.includes(k)) throw new JournalError(`El campo «${k}» no se puede modificar: el texto original se conserva tal como lo escribiste.`);
  }
  const next = { ...current, ...changes, updatedAt: nowIso(now) };
  if (typeof next.corrected === 'string' && !next.corrected.trim()) delete next.corrected;
  else if (typeof next.corrected === 'string') next.corrected = next.corrected.trim();
  const { errors } = validateJournalEntry(next);
  if (errors.length) throw new JournalError(errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
  await db.put('journal', next);
  return next;
}

/**
 * Marca un error en una entrada: crea un error (detección «user», con `journalId`) para que cuente en
 * Errores y, si hay explicación, la añade también a la entrada. Una sola transacción.
 */
export async function addJournalMistake(db, entryId, { fragment, expected, category, explanation, now }) {
  const entry = await db.get('journal', entryId);
  if (!entry) throw new JournalError('No existe esa entrada.');
  if (!String(fragment ?? '').trim() || !String(expected ?? '').trim()) throw new JournalError('Indica lo que escribiste y cómo debería ser.');
  const mistake = newMistake({
    category, userAnswer: fragment, expected: String(expected).trim(), explanation: explanation?.trim() || undefined,
    detection: 'user', exerciseKind: 'journal',
  }, now ?? new Date());
  mistake.journalId = entryId;
  const next = { ...entry, updatedAt: nowIso(now) };
  if (explanation?.trim()) next.explanations = [...(entry.explanations ?? []), { text: explanation.trim(), mistakeId: mistake.id }];
  await db.batch([{ store: 'mistakes', op: 'put', value: mistake }, { store: 'journal', op: 'put', value: next }]);
  return { entry: next, mistake };
}

/** Más recientes primero. */
export async function listEntries(db) {
  return (await db.getAll('journal')).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** Errores marcados en una entrada. */
export async function mistakesOf(db, entryId) {
  return (await db.getAll('mistakes')).filter((m) => m.journalId === entryId).sort((a, b) => a.at.localeCompare(b.at));
}

/** Borra la entrada (los errores marcados se conservan como historial). La interfaz debe pedir confirmación. */
export async function deleteEntry(db, id) {
  await db.remove('journal', id);
}

/** Cifras reales de una entrada para compararlas en el tiempo (sin puntuaciones ni notas). */
export function entryStats(entry, mistakes = []) {
  return {
    sentences: countSentences(entry.original),
    words: countWords(entry.original),
    distinctWords: new Set((entry.original.match(/[\p{L}]+/gu) ?? []).map((w) => normalizeLoose(w))).size,
    markedErrors: mistakes.filter((m) => m.journalId === entry.id).length,
    corrected: Boolean(entry.corrected),
  };
}

/**
 * Guarda una corrección en la entrada, en una sola transacción. El original no se toca: `corrected` es
 * un campo aparte y la corrección se añade al historial (`corrections`). Si se piden, crea también los
 * errores aceptados (detección `rule` o `external`) para que cuenten en Errores y en la práctica.
 * `mistakes`: [{ category, fragment, expected, explanation, detection, itemId?, tense?, person? }].
 */
export async function saveCorrection(db, entryId, { corrected, explanations = [], improved, translation, newWords = [], newWordIds = [], mistakes = [], now } = {}) {
  const entry = await db.get('journal', entryId);
  if (!entry) throw new JournalError('No existe esa entrada.');
  const fixed = typeof corrected === 'string' && corrected.trim() && corrected.trim() !== entry.original.trim() ? corrected.trim() : null;
  if (!fixed && !improved) throw new JournalError('No hay nada que guardar: acepta alguna sugerencia o usa una versión mejorada.');
  if ((entry.corrections ?? []).length >= 50) throw new JournalError('Esta entrada ya tiene el máximo de 50 correcciones.');
  const record = { text: fixed ?? entry.corrected ?? entry.original };
  if (explanations.length) record.explanations = explanations;
  if (improved) record.improved = improved;
  if (translation) record.translation = translation;
  if (newWords.length) record.newWords = newWords;
  record.at = nowIso(now);
  const next = { ...entry, updatedAt: record.at, corrections: [...(entry.corrections ?? []), record] };
  if (fixed) next.corrected = fixed;
  if (newWordIds.length) next.newWords = [...new Set([...(entry.newWords ?? []), ...newWordIds])];
  const { errors } = validateJournalEntry(next);
  if (errors.length) throw new JournalError(errors.map((e) => `${e.path}: ${e.message}`).join(' | '));
  const created = mistakes.map((m) => ({
    ...newMistake({
      category: m.category, userAnswer: m.fragment, expected: m.expected, explanation: m.explanation, detection: m.detection,
      exerciseKind: 'journal', itemId: m.itemId, tense: m.tense, person: m.person,
    }, now ?? new Date()),
    journalId: entryId,
  }));
  await db.batch([...created.map((value) => ({ store: 'mistakes', op: 'put', value })), { store: 'journal', op: 'put', value: next }]);
  return { entry: next, mistakes: created };
}
