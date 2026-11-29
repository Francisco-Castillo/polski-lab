// Datos de pronunciación y entrenamiento de sonidos. Funciones puras, sin DOM.
// La app NO genera aproximaciones, sílabas ni IPA: solo muestra lo que aporta la persona,
// ChatGPT o un paquete de contenido. Si no hay datos, lo dice.
import { normalizeStrict } from './text.js';
import { shuffle } from './exercises.js';

export const PRONUNCIATION_FIELDS = [
  'pronunciation_available', 'pronunciation_language', 'pronunciation_approx_es', 'pronunciation_ipa',
  'syllable_breakdown', 'stressed_syllable', 'pronunciation_notes', 'audio_source',
];

export const APPROX_DISCLAIMER = 'Aproximación para hispanohablantes: es una ayuda, no una transcripción fonética exacta.';

const filled = (v) => typeof v === 'string' ? v.trim() !== '' : Array.isArray(v) ? v.length > 0 : v != null;

/** ¿Tiene algún dato de pronunciación que mostrar? (elemento o ejemplo) */
export function hasPronunciationData(obj) {
  return ['pronunciation_approx_es', 'pronunciation_ipa', 'syllable_breakdown', 'pronunciation_notes'].some((k) => filled(obj?.[k]));
}

/** Sílabas como [{ text, stressed }] (la tónica según `stressed_syllable`, índice desde 1). */
export function syllablesOf(obj) {
  const list = Array.isArray(obj?.syllable_breakdown) ? obj.syllable_breakdown : [];
  const stress = Number.isInteger(obj?.stressed_syllable) ? obj.stressed_syllable : null;
  return list.map((text, i) => ({ text, stressed: stress === i + 1 }));
}

/** Datos de pronunciación listos para mostrar; cada línea solo aparece si existe el dato. */
export function pronunciationLines(obj) {
  const lines = [];
  if (filled(obj?.pronunciation_approx_es)) lines.push({ label: 'Se pronuncia (aprox.)', value: obj.pronunciation_approx_es });
  const syl = syllablesOf(obj);
  if (syl.length) lines.push({ label: 'Sílabas', syllables: syl });
  if (Number.isInteger(obj?.stressed_syllable)) {
    const s = obj.syllable_breakdown?.[obj.stressed_syllable - 1];
    lines.push({ label: 'Sílaba tónica', value: s ? `${obj.stressed_syllable}.ª (${s})` : `${obj.stressed_syllable}.ª` });
  }
  if (filled(obj?.pronunciation_ipa)) lines.push({ label: 'IPA', value: obj.pronunciation_ipa });
  if (filled(obj?.pronunciation_notes)) lines.push({ label: 'Sonidos difíciles', value: obj.pronunciation_notes });
  return lines;
}

/**
 * Trozos para repetir una frase por partes. División puramente mecánica del texto (no fonética):
 * primero por puntuación; los trozos de más de 4 palabras se cortan en grupos de 3
 * (si sobra una sola palabra, se une al grupo anterior). Devuelve [] si no hay nada que partir.
 */
export function splitIntoParts(text) {
  const parts = [];
  for (const chunk of String(text ?? '').split(/[,;:.!?…¿¡]+/).map((c) => c.trim()).filter(Boolean)) {
    const words = chunk.split(/\s+/);
    if (words.length <= 4) { parts.push(chunk); continue; }
    const groups = [];
    for (let i = 0; i < words.length; i += 3) groups.push(words.slice(i, i + 3));
    if (groups.length > 1 && groups[groups.length - 1].length === 1) groups[groups.length - 2].push(...groups.pop());
    parts.push(...groups.map((g) => g.join(' ')));
  }
  return parts.length > 1 ? parts : [];
}

// --- Entrenamiento de sonidos ---
export const SOUNDS = ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż', 'sz', 'cz', 'rz', 'dz', 'dź', 'dż'];

/**
 * Contenido de cada sonido: apuntes (`type: "note"`) con `category: "sonidos"` y `pl` igual al sonido
 * (p. ej. "ś"). Devuelve [{ sound, item }] con item = null si aún no hay contenido importado.
 */
export function soundEntries(items) {
  const notes = items.filter((i) => i.type === 'note' && normalizeStrict(i.category ?? '') === 'sonidos');
  return SOUNDS.map((sound) => ({ sound, item: notes.find((n) => normalizeStrict(n.pl ?? '') === sound) ?? null }));
}

/**
 * Discriminación auditiva: se oye una palabra y se elige entre ella y otra con la que se confunde.
 * Solo usa pares documentados en `data.minimalPairs`. Devuelve [{ itemId, audio, options, answer }].
 */
export function buildDiscrimination(items, { count = 10, rng = Math.random } = {}) {
  const questions = [];
  for (const item of items) {
    if (item.type !== 'word' || !item.pl) continue;
    const pairs = (item.data?.minimalPairs ?? []).filter((p) => typeof p === 'string' && p.trim() && p.trim() !== item.pl);
    if (!pairs.length) continue;
    const other = pairs[Math.floor(rng() * pairs.length)].trim();
    questions.push({ itemId: item.id, audio: item.pl, options: shuffle([item.pl, other], rng), answer: item.pl });
  }
  return shuffle(questions, rng).slice(0, count);
}
