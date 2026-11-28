// Validación estructural del formato de intercambio. Funciones puras, sin DOM
// ni IndexedDB. Los campos desconocidos NO son error: se preservan.
import * as S from './schema.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/;
const CHECKSUM_RE = /^sha256:[0-9a-f]{64}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNonEmptyStr = (v) => isStr(v) && v.trim() !== '';
const isInt = (v) => Number.isInteger(v);

function newReport() {
  return {
    errors: [],
    warnings: [],
    error(path, message) { this.errors.push({ path, message }); },
    warn(path, message) { this.warnings.push({ path, message }); },
  };
}

// --- Helpers de campo -------------------------------------------------------

function text(obj, key, path, r, { required = false } = {}) {
  const v = obj[key];
  if (v === undefined || v === null) {
    if (required) r.error(`${path}.${key}`, 'Campo obligatorio.');
    return;
  }
  if (!isStr(v)) return r.error(`${path}.${key}`, 'Debe ser texto.');
  if (required && v.trim() === '') r.error(`${path}.${key}`, 'No puede estar vacío.');
  if (v.length > S.LIMITS.maxText) r.error(`${path}.${key}`, `Supera ${S.LIMITS.maxText} caracteres.`);
}

function oneOf(obj, key, allowed, path, r, { required = false } = {}) {
  const v = obj[key];
  if (v === undefined || v === null) {
    if (required) r.error(`${path}.${key}`, 'Campo obligatorio.');
    return;
  }
  if (!allowed.includes(v)) r.error(`${path}.${key}`, `Valor no válido: ${JSON.stringify(v)}. Admitidos: ${allowed.join(', ')}.`);
}

function date(obj, key, path, r) {
  const v = obj[key];
  if (v === undefined || v === null) return;
  if (!isStr(v) || !ISO_RE.test(v) || Number.isNaN(Date.parse(v))) {
    r.error(`${path}.${key}`, 'Fecha no válida (se espera formato ISO 8601).');
  }
}

function stringArray(obj, key, path, r, { max = Infinity, minLength = 0 } = {}) {
  const v = obj[key];
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) return r.error(`${path}.${key}`, 'Debe ser una lista.');
  if (v.length > max) r.error(`${path}.${key}`, `Máximo ${max} elementos.`);
  if (v.length < minLength) r.error(`${path}.${key}`, `Debe tener al menos ${minLength} elemento(s).`);
  v.forEach((s, i) => {
    if (!isNonEmptyStr(s) || s.length > S.LIMITS.maxText) r.error(`${path}.${key}[${i}]`, 'Debe ser un texto no vacío.');
  });
}

// --- Elementos de la biblioteca --------------------------------------------

function validateData(item, path, r) {
  const d = item.data;
  const dp = `${path}.data`;
  if (d !== undefined && d !== null && !isObj(d)) return r.error(dp, 'Debe ser un objeto.');

  if (item.type === 'exercise') {
    if (!isObj(d)) return r.error(dp, 'Los ejercicios requieren el bloque "data".');
    oneOf(d, 'kind', S.EXERCISE_KINDS, dp, r, { required: true });
    text(d, 'prompt', dp, r, { required: true });
    if (!Array.isArray(d.answers) || d.answers.length === 0) {
      r.error(`${dp}.answers`, 'Debe ser una lista con al menos una respuesta válida.');
    } else {
      stringArray(d, 'answers', dp, r, { minLength: 1 });
    }
    stringArray(d, 'words', dp, r);
    if (d.kind === 'order' && !(Array.isArray(d.words) && d.words.length >= 2)) {
      r.error(`${dp}.words`, 'Los ejercicios "order" requieren al menos 2 palabras.');
    }
    stringArray(d, 'targetItemIds', dp, r);
    return;
  }

  if (!isObj(d)) return;

  if (item.type === 'word') {
    for (const k of ['partOfSpeech', 'gender', 'plural', 'pronunciation']) text(d, k, dp, r);
    stringArray(d, 'minimalPairs', dp, r, { max: 20 });
  }

  if (item.type === 'verb') {
    text(d, 'infinitive', dp, r);
    text(d, 'aspect', dp, r);
    const conj = d.conjugation;
    if (conj === undefined || conj === null) return;
    if (!isObj(conj)) return r.error(`${dp}.conjugation`, 'Debe ser un objeto de tiempos verbales.');
    for (const [tense, forms] of Object.entries(conj)) {
      const tp = `${dp}.conjugation.${tense}`;
      if (!isObj(forms)) { r.error(tp, 'Debe ser un objeto persona → forma.'); continue; }
      for (const [person, form] of Object.entries(forms)) {
        if (!S.VERB_PERSONS.includes(person)) r.warn(`${tp}.${person}`, `Persona desconocida (se conservará). Esperadas: ${S.VERB_PERSONS.join(', ')}.`);
        if (!isNonEmptyStr(form)) r.error(`${tp}.${person}`, 'Debe ser un texto no vacío.');
      }
    }
  }
}

/** Valida un elemento de la biblioteca. Devuelve { errors, warnings }. */
export function validateItem(item, path = 'item') {
  const r = newReport();
  checkItem(item, path, r);
  return { errors: r.errors, warnings: r.warnings };
}

function checkItem(item, path, r) {
  if (!isObj(item)) return r.error(path, 'Cada elemento debe ser un objeto.');

  if (item.id !== undefined && item.id !== null && !(isStr(item.id) && ID_RE.test(item.id))) {
    r.error(`${path}.id`, 'Identificador no válido (letras, números, "_", ".", ":" o "-"; máximo 100).');
  }
  oneOf(item, 'type', S.ITEM_TYPES, path, r, { required: true });
  text(item, 'pl', path, r, { required: true });
  text(item, 'es', path, r);
  if (['word', 'phrase', 'verb'].includes(item.type) && !isNonEmptyStr(item.es)) {
    r.warn(`${path}.es`, 'Falta la traducción al español.');
  }
  text(item, 'explanation', path, r);
  text(item, 'notes', path, r);
  text(item, 'category', path, r);
  oneOf(item, 'level', S.LEVELS, path, r);
  oneOf(item, 'source', S.SOURCES, path, r);
  oneOf(item, 'status', S.STATUSES, path, r);
  stringArray(item, 'tags', path, r, { max: S.LIMITS.maxTags });
  date(item, 'createdAt', path, r);
  date(item, 'updatedAt', path, r);

  if (item.examples !== undefined && item.examples !== null) {
    if (!Array.isArray(item.examples)) {
      r.error(`${path}.examples`, 'Debe ser una lista.');
    } else {
      if (item.examples.length > S.LIMITS.maxExamples) r.error(`${path}.examples`, `Máximo ${S.LIMITS.maxExamples} ejemplos.`);
      item.examples.forEach((ex, i) => {
        const ep = `${path}.examples[${i}]`;
        if (!isObj(ex)) return r.error(ep, 'Cada ejemplo debe ser un objeto { pl, es }.');
        text(ex, 'pl', ep, r, { required: true });
        text(ex, 'es', ep, r);
      });
    }
  }

  validateData(item, path, r);
}

// --- Colecciones auxiliares -------------------------------------------------

function checkReview(rv, path, r) {
  if (!isObj(rv)) return r.error(path, 'Debe ser un objeto.');
  if (!isNonEmptyStr(rv.itemId)) r.error(`${path}.itemId`, 'Campo obligatorio.');
  for (const k of ['intervalDays', 'ease']) {
    if (rv[k] !== undefined && !(typeof rv[k] === 'number' && Number.isFinite(rv[k]) && rv[k] >= 0)) {
      r.error(`${path}.${k}`, 'Debe ser un número mayor o igual que 0.');
    }
  }
  for (const k of ['repetitions', 'lapses']) {
    if (rv[k] !== undefined && !(isInt(rv[k]) && rv[k] >= 0)) r.error(`${path}.${k}`, 'Debe ser un entero mayor o igual que 0.');
  }
  date(rv, 'dueAt', path, r);
  date(rv, 'lastReviewedAt', path, r);
  if (rv.history !== undefined) {
    if (!Array.isArray(rv.history)) return r.error(`${path}.history`, 'Debe ser una lista.');
    rv.history.forEach((h, i) => {
      const hp = `${path}.history[${i}]`;
      if (!isObj(h)) return r.error(hp, 'Debe ser un objeto { at, result }.');
      date(h, 'at', hp, r);
      if (h.at === undefined) r.error(`${hp}.at`, 'Campo obligatorio.');
      oneOf(h, 'result', S.REVIEW_RESULTS, hp, r, { required: true });
    });
  }
}

function checkMistake(m, path, r) {
  if (!isObj(m)) return r.error(path, 'Debe ser un objeto.');
  if (!(isStr(m.id) && ID_RE.test(m.id))) r.error(`${path}.id`, 'Identificador obligatorio y válido.');
  oneOf(m, 'category', S.MISTAKE_CATEGORIES, path, r, { required: true });
  text(m, 'userAnswer', path, r, { required: true });
  text(m, 'expected', path, r, { required: true });
  date(m, 'at', path, r);
  if (m.at === undefined) r.error(`${path}.at`, 'Campo obligatorio.');
  if (m.resolved !== undefined && typeof m.resolved !== 'boolean') r.error(`${path}.resolved`, 'Debe ser verdadero o falso.');
}

function checkSession(s, path, r) {
  if (!isObj(s)) return r.error(path, 'Debe ser un objeto.');
  if (!(isStr(s.id) && ID_RE.test(s.id))) r.error(`${path}.id`, 'Identificador obligatorio y válido.');
  date(s, 'startedAt', path, r);
}

function checkCollection(env, key, checker, r) {
  const list = env[key];
  if (list === undefined || list === null) return;
  if (!Array.isArray(list)) return r.error(key, 'Debe ser una lista.');
  list.forEach((entry, i) => checker(entry, `${key}[${i}]`, r));
}

// --- Sobre de intercambio ---------------------------------------------------

/**
 * Valida un sobre ya migrado a la versión actual.
 * Devuelve { ok, errors, warnings, counts }. ok === (errors.length === 0).
 */
export function validateEnvelope(env) {
  const r = newReport();
  const counts = { items: 0, reviews: 0, mistakes: 0, sessions: 0 };

  if (!isObj(env)) {
    r.error('$', 'El contenido debe ser un objeto JSON.');
    return { ok: false, errors: r.errors, warnings: r.warnings, counts };
  }
  if (env.format !== S.FORMAT_NAME) r.error('format', `Debe ser "${S.FORMAT_NAME}".`);
  if (env.schemaVersion !== S.SCHEMA_VERSION) {
    r.error('schemaVersion', `Se esperaba la versión ${S.SCHEMA_VERSION} (migra el archivo antes de validar).`);
  }
  oneOf(env, 'exportKind', S.EXPORT_KINDS, '$', r);
  oneOf(env, 'source', S.SOURCES, '$', r);
  date(env, 'exportedAt', '$', r);
  if (env.checksum !== undefined && !(isStr(env.checksum) && CHECKSUM_RE.test(env.checksum))) {
    r.error('checksum', 'Formato esperado: "sha256:" seguido de 64 caracteres hexadecimales.');
  }
  if (env.settings !== undefined && !isObj(env.settings)) r.error('settings', 'Debe ser un objeto.');

  if (!Array.isArray(env.items)) {
    r.error('items', 'Campo obligatorio: lista de elementos.');
  } else {
    if (env.items.length > S.LIMITS.maxItems) r.error('items', `Máximo ${S.LIMITS.maxItems} elementos por archivo.`);
    counts.items = env.items.length;
    const seen = new Set();
    env.items.forEach((item, i) => {
      checkItem(item, `items[${i}]`, r);
      if (isObj(item) && isStr(item.id)) {
        if (seen.has(item.id)) r.error(`items[${i}].id`, `Identificador repetido en el archivo: "${item.id}".`);
        seen.add(item.id);
      }
    });
    if (Array.isArray(env.reviews)) {
      env.reviews.forEach((rv, i) => {
        if (isObj(rv) && isStr(rv.itemId) && !seen.has(rv.itemId)) {
          r.warn(`reviews[${i}].itemId`, `Referencia a un elemento que no está en el archivo: "${rv.itemId}".`);
        }
      });
    }
  }

  checkCollection(env, 'reviews', checkReview, r);
  checkCollection(env, 'mistakes', checkMistake, r);
  checkCollection(env, 'sessions', checkSession, r);
  for (const k of ['reviews', 'mistakes', 'sessions']) counts[k] = Array.isArray(env[k]) ? env[k].length : 0;

  return { ok: r.errors.length === 0, errors: r.errors, warnings: r.warnings, counts };
}
