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

// --- Pronunciación (campos opcionales, admiten null) -------------------------

/** Campos de pronunciación del anexo; se aplican a elementos y a cada ejemplo. */
function checkPronunciation(obj, path, r) {
  const a = obj.pronunciation_available;
  if (a !== undefined && a !== null && typeof a !== 'boolean') r.error(`${path}.pronunciation_available`, 'Debe ser verdadero, falso o null.');
  for (const k of ['pronunciation_language', 'pronunciation_approx_es', 'pronunciation_ipa', 'pronunciation_notes']) text(obj, k, path, r);
  stringArray(obj, 'syllable_breakdown', path, r, { max: 30 });
  const st = obj.stressed_syllable;
  if (st !== undefined && st !== null) {
    if (!isInt(st) || st < 1) r.error(`${path}.stressed_syllable`, 'Debe ser un entero desde 1 (posición de la sílaba tónica) o null.');
    else if (Array.isArray(obj.syllable_breakdown) && st > obj.syllable_breakdown.length) {
      r.error(`${path}.stressed_syllable`, 'Es mayor que el número de sílabas de "syllable_breakdown".');
    }
  }
  const src = obj.audio_source;
  if (src !== undefined && src !== null && !isObj(src)) r.error(`${path}.audio_source`, 'Debe ser null o un objeto.');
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

  if (item.type === 'situation') checkSituation(d, dp, r);

  if (item.type === 'verb') checkVerb(item, d, dp, r);
}

/** Verbos: infinitivo, aspecto, par aspectual, notas por tiempo y tablas de conjugación. */
function checkVerb(item, d, dp, r) {
  text(d, 'infinitive', dp, r);
  if (isNonEmptyStr(d.infinitive) && isNonEmptyStr(item.pl) && d.infinitive.trim() !== item.pl.trim()) {
    r.warn(`${dp}.infinitive`, `Es distinto del infinitivo del elemento ("${item.pl}").`);
  }
  text(d, 'aspect', dp, r);
  if (isNonEmptyStr(d.aspect) && !S.VERB_ASPECTS.includes(d.aspect)) {
    r.warn(`${dp}.aspect`, `Aspecto desconocido (se conservará). Esperados: ${S.VERB_ASPECTS.join(', ')}.`);
  }
  checkAspectPair(d.aspectPair, `${dp}.aspectPair`, r);

  const notes = d.tenseNotes;
  if (notes !== undefined && notes !== null) {
    if (!isObj(notes)) r.error(`${dp}.tenseNotes`, 'Debe ser un objeto { tiempo: texto }.');
    else for (const k of Object.keys(notes)) text(notes, k, `${dp}.tenseNotes`, r);
  }

  const conj = d.conjugation;
  if (conj === undefined || conj === null) return;
  if (!isObj(conj)) return r.error(`${dp}.conjugation`, 'Debe ser un objeto de tiempos verbales.');
  if (d.aspect === 'perfective' && conj.present) {
    r.warn(`${dp}.conjugation.present`, 'Un verbo perfectivo no tiene presente: sus formas con sentido de futuro van en "future".');
  }
  for (const [tense, forms] of Object.entries(conj)) {
    const tp = `${dp}.conjugation.${tense}`;
    if (!S.VERB_TENSES.includes(tense)) r.warn(tp, `Tiempo desconocido (se conservará). Esperados: ${S.VERB_TENSES.join(', ')}.`);
    if (!isObj(forms)) { r.error(tp, 'Debe ser un objeto persona → forma.'); continue; }
    for (const [person, form] of Object.entries(forms)) {
      const pp = `${tp}.${person}`;
      if (!S.VERB_PERSONS.includes(person)) r.warn(pp, `Persona desconocida (se conservará). Esperadas: ${S.VERB_PERSONS.join(', ')}.`);
      if (isObj(form)) checkVariantForms(tense, person, form, pp, r);
      else if (!isNonEmptyStr(form) || form.length > S.LIMITS.maxText) r.error(pp, 'Debe ser un texto no vacío.');
    }
    if (tense === 'past') checkPastCompleteness(forms, tp, r);
  }
}

/** Una persona con variantes de género/número (solo en el pasado). */
function checkVariantForms(tense, person, form, pp, r) {
  if (tense !== 'past') return r.error(pp, 'Solo el pasado admite variantes por género (objeto); en otros tiempos debe ser un texto.');
  const allowed = S.PAST_FORM_KEYS[person];
  const keys = Object.keys(form);
  if (!keys.length) return r.error(pp, 'No puede ser un objeto vacío.');
  for (const [k, v] of Object.entries(form)) {
    if (allowed && !allowed.includes(k)) r.error(`${pp}.${k}`, `Clave no válida para "${person}". Admitidas: ${allowed.join(', ')}.`);
    if (!isNonEmptyStr(v) || v.length > S.LIMITS.maxText) r.error(`${pp}.${k}`, 'Debe ser un texto no vacío.');
  }
}

/** Avisa si al pasado le faltan variantes (no es error: puede estar incompleto). */
function checkPastCompleteness(forms, tp, r) {
  for (const [person, allowed] of Object.entries(S.PAST_FORM_KEYS)) {
    const form = forms[person];
    if (!isObj(form)) continue;
    const missing = allowed.filter((k) => !form[k] && !(k === 'n' && person !== 'on_ona_ono'));
    if (missing.length) r.warn(`${tp}.${person}`, `Faltan variantes: ${missing.join(', ')}.`);
  }
}

function checkAspectPair(pair, path, r) {
  if (pair === undefined || pair === null) return;
  if (!isObj(pair)) return r.error(path, 'Debe ser null o un objeto { pl, itemId, note }.');
  text(pair, 'pl', path, r, { required: true });
  text(pair, 'itemId', path, r);
  text(pair, 'note', path, r);
}

/** Situaciones del modo supervivencia: contexto, expresiones, diálogos y referencias (todo opcional). */
function checkSituation(d, dp, r) {
  text(d, 'title_es', dp, r);
  text(d, 'context', dp, r);
  stringArray(d, 'relatedItemIds', dp, r, { max: 100 });
  stringArray(d, 'exerciseItemIds', dp, r, { max: 100 });
  if (d.phrases !== undefined && d.phrases !== null) {
    if (!Array.isArray(d.phrases)) r.error(`${dp}.phrases`, 'Debe ser una lista de { pl, es }.');
    else {
      if (d.phrases.length > 50) r.error(`${dp}.phrases`, 'Máximo 50 expresiones.');
      d.phrases.forEach((p, i) => {
        const pp = `${dp}.phrases[${i}]`;
        if (!isObj(p)) return r.error(pp, 'Cada expresión debe ser un objeto { pl, es }.');
        text(p, 'pl', pp, r, { required: true });
        text(p, 'es', pp, r);
        checkPronunciation(p, pp, r);
      });
    }
  }
  if (d.dialogues !== undefined && d.dialogues !== null) {
    if (!Array.isArray(d.dialogues)) r.error(`${dp}.dialogues`, 'Debe ser una lista de diálogos.');
    else {
      if (d.dialogues.length > 20) r.error(`${dp}.dialogues`, 'Máximo 20 diálogos.');
      d.dialogues.forEach((dl, i) => {
        const lp = `${dp}.dialogues[${i}]`;
        if (!isObj(dl)) return r.error(lp, 'Cada diálogo debe ser un objeto { title, lines }.');
        text(dl, 'title', lp, r);
        if (!Array.isArray(dl.lines) || !dl.lines.length) return r.error(`${lp}.lines`, 'Debe ser una lista con al menos una línea.');
        if (dl.lines.length > 50) r.error(`${lp}.lines`, 'Máximo 50 líneas por diálogo.');
        dl.lines.forEach((ln, j) => {
          const jp = `${lp}.lines[${j}]`;
          if (!isObj(ln)) return r.error(jp, 'Cada línea debe ser un objeto { speaker, pl, es }.');
          text(ln, 'speaker', jp, r);
          text(ln, 'pl', jp, r, { required: true });
          text(ln, 'es', jp, r);
        });
      });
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
  if (item.favorite !== undefined && item.favorite !== null && typeof item.favorite !== 'boolean') {
    r.error(`${path}.favorite`, 'Debe ser verdadero o falso.');
  }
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
        checkPronunciation(ex, ep, r);
      });
    }
  }

  checkPronunciation(item, path, r);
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
  for (const k of ['repetitions', 'lapses', 'correctCount', 'incorrectCount']) {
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
  text(m, 'explanation', path, r);
  text(m, 'exerciseKind', path, r);
  text(m, 'journalId', path, r);
  text(m, 'tense', path, r);
  text(m, 'person', path, r);
  if (isNonEmptyStr(m.person) && !S.VERB_PERSONS.includes(m.person)) r.warn(`${path}.person`, `Persona desconocida (se conservará). Esperadas: ${S.VERB_PERSONS.join(', ')}.`);
  oneOf(m, 'detection', S.DETECTIONS, path, r);
  date(m, 'overcomeAt', path, r);
}

function checkSession(s, path, r) {
  if (!isObj(s)) return r.error(path, 'Debe ser un objeto.');
  if (!(isStr(s.id) && ID_RE.test(s.id))) r.error(`${path}.id`, 'Identificador obligatorio y válido.');
  date(s, 'startedAt', path, r);
}

/** Campos opcionales de la escritura guiada y del corrector (todos admiten ausencia: entradas antiguas). */
function checkJournalGuided(e, path, r) {
  text(e, 'topic', path, r);
  const lv = e.level;
  if (lv !== undefined && lv !== null && !S.JOURNAL_LEVELS.includes(lv)) r.error(`${path}.level`, `Debe ser ${S.JOURNAL_LEVELS.join(', ')}.`);
  stringArray(e, 'newWords', path, r, { max: 200 });
  if (e.answers !== undefined && e.answers !== null) {
    if (!Array.isArray(e.answers)) r.error(`${path}.answers`, 'Debe ser una lista de { q, a }.');
    else {
      if (e.answers.length > 100) r.error(`${path}.answers`, 'Máximo 100 respuestas.');
      e.answers.forEach((x, i) => {
        const xp = `${path}.answers[${i}]`;
        if (!isObj(x)) return r.error(xp, 'Cada respuesta debe ser un objeto { q, a }.');
        text(x, 'q', xp, r, { required: true });
        text(x, 'a', xp, r, { required: true });
        text(x, 'qEs', xp, r);
      });
    }
  }
  if (e.corrections !== undefined && e.corrections !== null) {
    if (!Array.isArray(e.corrections)) r.error(`${path}.corrections`, 'Debe ser una lista de correcciones.');
    else {
      if (e.corrections.length > 50) r.error(`${path}.corrections`, 'Máximo 50 correcciones.');
      e.corrections.forEach((x, i) => {
        const xp = `${path}.corrections[${i}]`;
        if (!isObj(x)) return r.error(xp, 'Cada corrección debe ser un objeto.');
        text(x, 'text', xp, r, { required: true });
        text(x, 'improved', xp, r);
        text(x, 'translation', xp, r);
        stringArray(x, 'explanations', xp, r, { max: 50 });
        stringArray(x, 'newWords', xp, r, { max: 50 });
        date(x, 'at', xp, r);
      });
    }
  }
}

function checkJournal(e, path, r) {
  if (!isObj(e)) return r.error(path, 'Debe ser un objeto.');
  if (!(isStr(e.id) && ID_RE.test(e.id))) r.error(`${path}.id`, 'Identificador obligatorio y válido.');
  date(e, 'date', path, r);
  if (e.date === undefined) r.error(`${path}.date`, 'Campo obligatorio.');
  text(e, 'original', path, r, { required: true });
  text(e, 'corrected', path, r);
  oneOf(e, 'source', S.SOURCES, path, r);
  date(e, 'createdAt', path, r);
  date(e, 'updatedAt', path, r);
  checkJournalGuided(e, path, r);
  if (e.explanations !== undefined && e.explanations !== null) {
    if (!Array.isArray(e.explanations)) r.error(`${path}.explanations`, 'Debe ser una lista de { text, mistakeId }.');
    else {
      if (e.explanations.length > 100) r.error(`${path}.explanations`, 'Máximo 100 explicaciones.');
      e.explanations.forEach((x, i) => {
        const xp = `${path}.explanations[${i}]`;
        if (!isObj(x)) return r.error(xp, 'Cada explicación debe ser un objeto { text, mistakeId }.');
        text(x, 'text', xp, r, { required: true });
        text(x, 'mistakeId', xp, r);
      });
    }
  }
}

/** Valida una entrada del diario. Devuelve { errors, warnings }. */
export function validateJournalEntry(entry, path = 'entry') {
  const r = newReport();
  checkJournal(entry, path, r);
  return { errors: r.errors, warnings: r.warnings };
}

function checkChange(c, path, r) {
  if (!isObj(c)) return r.error(path, 'Debe ser un objeto.');
  if (!(isStr(c.id) && ID_RE.test(c.id))) r.error(`${path}.id`, 'Identificador obligatorio y válido.');
  if (!isNonEmptyStr(c.itemId)) r.error(`${path}.itemId`, 'Campo obligatorio.');
  date(c, 'at', path, r);
  if (c.at === undefined) r.error(`${path}.at`, 'Campo obligatorio.');
  oneOf(c, 'reason', S.CHANGE_REASONS, path, r, { required: true });
  if (!isObj(c.previous)) r.error(`${path}.previous`, 'Debe ser el elemento anterior (objeto).');
  else checkItem(c.previous, `${path}.previous`, r);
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
  const counts = { items: 0, reviews: 0, mistakes: 0, sessions: 0, journal: 0, changes: 0 };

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
  checkCollection(env, 'journal', checkJournal, r);
  checkCollection(env, 'changes', checkChange, r);
  for (const k of ['reviews', 'mistakes', 'sessions', 'journal', 'changes']) counts[k] = Array.isArray(env[k]) ? env[k].length : 0;

  return { ok: r.errors.length === 0, errors: r.errors, warnings: r.warnings, counts };
}
