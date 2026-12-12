// Formas verbales. Funciones puras, sin DOM ni almacenamiento.
// En `data.conjugation.<tiempo>.<persona>` cada forma es un texto o, en el pasado, un objeto con
// el género/número ({ m, f, n } o { virile, nonvirile }). Este módulo es el único que conoce ambas
// formas: el resto de la app pide formas planas.
import { PAST_FORM_KEYS } from '../data/schema.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export const FORM_KEY_LABELS = {
  m: 'masc.', f: 'fem.', n: 'neutro', virile: 'masc. / mixto', nonvirile: 'sin hombres',
};

/** Formas de una persona como lista de textos: "pracuję" → ["pracuję"]; { m, f } → [m, f]. */
export function formsOf(value) {
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (!isObj(value)) return [];
  return Object.values(value).filter((v) => typeof v === 'string' && v.trim());
}

/** Forma plana para consumidores que esperan texto: { m, f } → "pracowałem / pracowałam". */
export const flatForm = (value) => formsOf(value).join(' / ');

/** Conjugación con todas las personas aplanadas a texto (no modifica la original). */
export function flattenConjugation(conjugation) {
  if (!isObj(conjugation)) return conjugation;
  const out = {};
  for (const [tense, persons] of Object.entries(conjugation)) {
    if (!isObj(persons)) continue;
    out[tense] = {};
    for (const [person, value] of Object.entries(persons)) {
      const flat = flatForm(value);
      if (flat) out[tense][person] = flat;
    }
  }
  return out;
}

/**
 * Filas para mostrar una tabla: [{ person, key, text }]. `key` es null para una forma única o el
 * género/número ('m', 'f', 'virile'…) cuando la persona tiene variantes.
 */
export function formRows(persons, order) {
  const rows = [];
  const names = [...order, ...Object.keys(persons).filter((p) => !order.includes(p))];
  for (const person of names) {
    const value = persons[person];
    if (typeof value === 'string' && value.trim()) rows.push({ person, key: null, text: value });
    else if (isObj(value)) {
      const keys = PAST_FORM_KEYS[person] ?? Object.keys(value);
      for (const key of [...keys, ...Object.keys(value).filter((k) => !keys.includes(k))]) {
        if (typeof value[key] === 'string' && value[key].trim()) rows.push({ person, key, text: value[key] });
      }
    }
  }
  return rows;
}

const TENSE_ORDER = ['present', 'past', 'future', 'imperative'];

/** Tiempos de un verbo en orden pedagógico (los desconocidos al final, en su orden). */
export function tensesOf(conjugation) {
  if (!isObj(conjugation)) return [];
  const keys = Object.keys(conjugation).filter((t) => isObj(conjugation[t]) && formRows(conjugation[t], []).length);
  return [...TENSE_ORDER.filter((t) => keys.includes(t)), ...keys.filter((t) => !TENSE_ORDER.includes(t))];
}

/**
 * Tiempos que se muestran en la ficha de un verbo: los suyos y, si su par de aspecto está en la
 * biblioteca, también los del par (clave «<tiempo>:par»). Si los dos tienen el mismo tiempo se rotulan
 * con su aspecto («Futuro imperfectivo», «Futuro perfectivo»). No se inventa ninguna forma.
 * `tenseLabels` y `aspectAdj` ({ imperfective: 'imperfectivo', ... }) los pone la vista.
 * Devuelve { conjugation, tenses, labels, notes, hasPair }.
 */
export function mergedColumns(item, pairItem, tenseLabels = {}, aspectAdj = {}) {
  const own = tensesOf(item.data?.conjugation);
  const other = pairItem?.type === 'verb' && pairItem.id !== item.id ? tensesOf(pairItem.data?.conjugation) : [];
  const conjugation = { ...item.data?.conjugation };
  const labels = {};
  const notes = {};
  const named = (t, v) => [tenseLabels[t] ?? t, aspectAdj[v.data?.aspect]].filter(Boolean).join(' ');
  for (const t of own) { labels[t] = other.includes(t) ? named(t, item) : (tenseLabels[t] ?? t); notes[t] = item.data?.tenseNotes?.[t]; }
  for (const t of other) {
    const key = `${t}:par`;
    conjugation[key] = pairItem.data.conjugation[t];
    labels[key] = named(t, pairItem);
    notes[key] = pairItem.data?.tenseNotes?.[t];
  }
  const rank = (k) => { const i = TENSE_ORDER.indexOf(k.replace(':par', '')); return (i < 0 ? TENSE_ORDER.length : i) * 2 + (k.endsWith(':par') ? 1 : 0); };
  const tenses = [...own, ...other.map((t) => `${t}:par`)].sort((a, b) => rank(a) - rank(b));
  return { conjugation, tenses, labels, notes, hasPair: other.length > 0 };
}

/**
 * Tabla de conjugación por persona. Devuelve { tenses, rows } con
 * rows = [{ person, cells: { <tiempo>: [{ key, text }] } }], solo para las personas con alguna forma.
 * `tenses` limita los tiempos incluidos (por defecto, todos).
 */
export function conjugationTable(conjugation, order, tenses = tensesOf(conjugation)) {
  const rows = [];
  for (const person of [...order, ...tenses.flatMap((t) => Object.keys(conjugation[t] ?? {})).filter((p) => !order.includes(p))]) {
    if (rows.some((r) => r.person === person)) continue;
    const cells = {};
    for (const t of tenses) {
      const forms = formRows(conjugation[t] ?? {}, []).filter((f) => f.person === person);
      if (forms.length) cells[t] = forms.map(({ key, text }) => ({ key, text }));
    }
    if (Object.keys(cells).length) rows.push({ person, cells });
  }
  return { tenses, rows };
}
