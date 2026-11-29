// Generación de ejercicios a partir de la biblioteca. Funciones puras (rng inyectable para pruebas).
// Un ejercicio es un objeto serializable: se guarda dentro de la sesión para poder retomarla.
import { flattenConjugation, formRows, tensesOf } from './verbs.js';
import { normalizeStrict, stripDiacritics } from './text.js';

const PRONOUNS = {
  ja: 'Ja', ty: 'Ty', on_ona_ono: 'On/Ona/Ono', my: 'My', wy: 'Wy', oni_one: 'Oni/One',
};

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** "gato / felino; minino" → ["gato","felino","minino"], y también cada una sin "(…)". */
export function splitAlternatives(text) {
  const out = new Set();
  for (const part of String(text).split(/[/;]/)) {
    const t = part.trim();
    if (!t) continue;
    out.add(t);
    const bare = t.replace(/\s*\([^)]*\)/g, '').trim();
    if (bare) out.add(bare);
  }
  return [...out];
}

export const canRecall = (item) => Boolean(item.pl && item.es);
const confusablesOf = (item) => (Array.isArray(item.data?.minimalPairs) ? item.data.minimalPairs : []);

/** Recuperación: ver español y escribir el polaco (es-pl), o al revés (pl-es). */
export function recallExercise(item, direction = 'es-pl') {
  const base = { kind: 'translate', itemId: item.id, direction, defaultCategory: 'vocabulario' };
  if (direction === 'es-pl') {
    return { ...base, lang: 'pl', prompt: item.es, answers: [item.pl], confusables: confusablesOf(item) };
  }
  return { ...base, lang: 'es', prompt: item.pl, answers: splitAlternatives(item.es), speak: item.pl };
}

/** Ordenar las palabras de una frase de al menos 3 palabras. */
export function orderExercise(item, rng = Math.random) {
  const words = item.pl.trim().split(/\s+/);
  if (words.length < 3) return null;
  let shuffled = shuffle(words, rng);
  for (let tries = 0; tries < 5 && shuffled.join(' ') === words.join(' '); tries++) shuffled = shuffle(words, rng);
  return {
    kind: 'order', itemId: item.id, lang: 'pl', defaultCategory: 'orden',
    prompt: item.es ?? '', words: shuffled, answers: [item.pl],
  };
}

/** Completar con la forma verbal de un pronombre. */
export function fillVerbExercise(item, rng = Math.random) {
  const conj = flattenConjugation(item.data?.conjugation);
  const tenses = conj ? Object.keys(conj) : [];
  if (!tenses.length) return null;
  const tense = tenses.includes('present') ? 'present' : tenses[0];
  const persons = Object.keys(conj[tense]).filter((p) => PRONOUNS[p]);
  if (!persons.length) return null;
  const person = pick(persons, rng);
  return {
    kind: 'fill', itemId: item.id, lang: 'pl', defaultCategory: 'conjugacion',
    prompt: `${PRONOUNS[person]} ___ (${item.data.infinitive ?? item.pl})`,
    hint: item.es,
    answers: splitAlternatives(conj[tense][person]),
  };
}

/** Frase en español → construir en polaco escribiendo. */
export function buildExercise(item) {
  return {
    kind: 'build', itemId: item.id, lang: 'pl', defaultCategory: 'orden',
    prompt: item.es, answers: [item.pl],
  };
}

/** Ejercicio importado (type "exercise"): se usa tal cual lo definió el usuario o ChatGPT. */
export function fromExerciseItem(item, rng = Math.random) {
  const d = item.data;
  if (!d?.kind || !d.answers?.length) return null;
  const ex = {
    kind: d.kind, exerciseItemId: item.id, itemIds: d.targetItemIds ?? [], lang: 'pl',
    prompt: d.prompt, answers: d.answers,
    defaultCategory: d.kind === 'fill' ? 'conjugacion' : d.kind === 'translate' ? 'vocabulario' : 'orden',
  };
  if (d.kind === 'order' || (d.kind === 'build' && d.words?.length)) {
    ex.words = shuffle(d.words ?? [], rng);
    if (d.kind === 'order') ex.kind = 'order';
  }
  return ex;
}

// --- Transformaciones (traductor inverso contextual) ---------------------------
// Solo se generan a partir de datos que la propia biblioteca documenta (tablas de conjugación y
// plurales): nunca se aplican reglas morfológicas generales. Las transformaciones que necesitan más
// (género, pregunta, adaptar a otra situación) existen como ejercicios documentados (type "exercise",
// categoría «transformaciones»).

// Pronombres que se aceptan escritos delante de la forma verbal.
const PRONOUN_WORDS = { ja: ['ja'], ty: ['ty'], on_ona_ono: ['on', 'ona', 'ono'], my: ['my'], wy: ['wy'], oni_one: ['oni', 'one'] };
const TENSE_NAMES = { present: 'presente', past: 'pasado', future: 'futuro' };
const tenseName = (t) => TENSE_NAMES[t] ?? t;

/** Formas válidas: la forma sola o precedida de cualquiera de los pronombres de esa persona. */
function formAnswers(person, formText) {
  const forms = splitAlternatives(formText);
  return [...forms, ...(PRONOUN_WORDS[person] ?? []).flatMap((p) => forms.map((f) => `${p} ${f}`))];
}

/** "Cambia a «ty»: Ja mam" → masz. Necesita un tiempo con al menos dos personas distintas. */
export function pronounChangeExercise(item, rng = Math.random) {
  const conj = flattenConjugation(item.data?.conjugation);
  if (!conj) return null;
  const tenses = Object.keys(conj).filter((t) => Object.keys(conj[t]).filter((p) => PRONOUNS[p] && conj[t][p]).length >= 2);
  if (!tenses.length) return null;
  const tense = pick(tenses, rng);
  const persons = Object.keys(conj[tense]).filter((p) => PRONOUNS[p] && conj[tense][p]);
  const from = pick(persons, rng);
  const targets = persons.filter((p) => p !== from && conj[tense][p] !== conj[tense][from]);
  if (!targets.length) return null;
  const to = pick(targets, rng);
  return {
    kind: 'fill', transform: 'pronoun', itemId: item.id, lang: 'pl', defaultCategory: 'conjugacion',
    prompt: `Cambia a «${PRONOUNS[to]}»: ${PRONOUNS[from]} ${splitAlternatives(conj[tense][from])[0]}`,
    hint: `${item.es ?? ''} (${item.data.infinitive ?? item.pl}) · ${tenseName(tense)}`.trim(),
    answers: formAnswers(to, conj[tense][to]),
  };
}

/** "Cambia a pasado: Ja mam" → miałem/miałam. Necesita dos tiempos con la misma persona. */
export function tenseChangeExercise(item, rng = Math.random) {
  const conj = flattenConjugation(item.data?.conjugation);
  const tenses = conj ? Object.keys(conj) : [];
  if (tenses.length < 2) return null;
  const options = [];
  for (const a of tenses) for (const b of tenses) {
    if (a === b) continue;
    for (const p of Object.keys(conj[a])) if (PRONOUNS[p] && conj[a][p] && conj[b][p] && conj[a][p] !== conj[b][p]) options.push({ a, b, p });
  }
  if (!options.length) return null;
  const { a, b, p } = pick(options, rng);
  return {
    kind: 'fill', transform: 'tense', itemId: item.id, lang: 'pl', defaultCategory: 'conjugacion',
    prompt: `Cambia a ${tenseName(b)}: ${PRONOUNS[p]} ${splitAlternatives(conj[a][p])[0]}`,
    hint: `${item.es ?? ''} (${item.data.infinitive ?? item.pl}) · ${PRONOUNS[p]}`.trim(),
    answers: formAnswers(p, conj[b][p]),
  };
}

// --- Práctica de conjugación ---------------------------------------------------
// Ejercicios por persona, tiempo y género a partir de la tabla documentada del verbo (nunca se
// generan formas). Las formas que solo se distinguen por un diacrítico (piszę ≠ pisze) se pasan como
// `confusables`: escribir la de otra persona sin acento no se acepta (cambia la persona).

/** Pronombre(s) de una forma concreta: en el pasado, el género/número elige el pronombre. */
function pronounsFor(person, key) {
  const byKey = { on_ona_ono: { m: ['on'], f: ['ona'], n: ['ono'] }, oni_one: { virile: ['oni'], nonvirile: ['one'] } };
  return byKey[person]?.[key] ?? PRONOUN_WORDS[person] ?? [];
}

const SUBJECT_NOTES = {
  ja: { m: 'hombre', f: 'mujer' }, ty: { m: 'hombre', f: 'mujer' },
  my: { virile: 'grupo con algún hombre', nonvirile: 'solo mujeres' }, wy: { virile: 'grupo con algún hombre', nonvirile: 'solo mujeres' },
};

/** Sujeto tal como se muestra en el enunciado: «Ja (mujer)», «Ona», «My (solo mujeres)». */
function subjectLabel(person, key) {
  if (key && pronounsFor(person, key).length) {
    const [pron] = pronounsFor(person, key);
    const note = SUBJECT_NOTES[person]?.[key];
    const base = pron[0].toUpperCase() + pron.slice(1);
    return note ? `${base} (${note})` : base;
  }
  const base = PRONOUNS[person];
  const note = SUBJECT_NOTES[person]?.[key];
  return note ? `${base} (${note})` : base;
}

/** Todas las formas de la tabla: [{ tense, person, key, text }] (solo las seis personas conocidas). */
function allForms(conjugation) {
  return tensesOf(conjugation).flatMap((tense) => formRows(conjugation[tense], []).filter((f) => PRONOUNS[f.person]).map((f) => ({ tense, ...f })));
}

const looseKey = (t) => stripDiacritics(normalizeStrict(t));

/** «Ja ___ (pracować)»: completar la forma de una persona, tiempo y género documentados. */
export function conjugationFillExercise(item, rng = Math.random, { person, tense } = {}) {
  const all = allForms(item.data?.conjugation);
  const forms = all.filter((f) => (!tense || f.tense === tense) && (!person || f.person === person));
  if (!forms.length) return null;
  const f = pick(forms, rng);
  const forms1 = splitAlternatives(f.text);
  const confusables = all
    .filter((x) => x.tense === f.tense && !(x.person === f.person && x.key === f.key)
      && looseKey(x.text) === looseKey(f.text) && normalizeStrict(x.text) !== normalizeStrict(f.text))
    .map((x) => x.text);
  return {
    kind: 'fill', conjugation: 'fill', tense: f.tense, person: f.person, itemId: item.id, lang: 'pl', defaultCategory: 'conjugacion',
    prompt: `${subjectLabel(f.person, f.key)} ___ (${item.data.infinitive ?? item.pl})`,
    hint: `${item.es ?? ''} · ${tenseName(f.tense)}`.trim(),
    answers: [...forms1, ...pronounsFor(f.person, f.key).flatMap((p) => forms1.map((x) => `${p} ${x}`))],
    confusables,
  };
}

/** «¿Qué pronombre va con «pracujemy»?»: de la forma a la persona (se aceptan todas las que la comparten). */
export function personOfFormExercise(item, rng = Math.random, { tense } = {}) {
  const all = allForms(item.data?.conjugation);
  const forms = all.filter((f) => !tense || f.tense === tense);
  if (!forms.length) return null;
  const f = pick(forms, rng);
  const same = all.filter((x) => x.tense === f.tense && normalizeStrict(x.text) === normalizeStrict(f.text));
  const answers = [...new Set(same.flatMap((x) => pronounsFor(x.person, x.key)))];
  if (!answers.length) return null;
  return {
    kind: 'fill', conjugation: 'person', tense: f.tense, person: f.person, itemId: item.id, lang: 'pl', defaultCategory: 'conjugacion',
    prompt: `¿Qué pronombre va con «${f.text}»?`,
    hint: `${item.es ?? ''} (${item.data.infinitive ?? item.pl}) · ${tenseName(f.tense)}`.trim(),
    answers,
  };
}

/** Tanda de práctica de un verbo: traducción del infinitivo (si no se fija una persona) y formas. */
export function conjugationExercises(item, rng = Math.random, { count = 6, person } = {}) {
  if (!allForms(item.data?.conjugation).length) return [];
  const out = [];
  const seen = new Set();
  const add = (e) => {
    if (!e || seen.has(e.prompt)) return false;
    seen.add(e.prompt); out.push(e); return true;
  };
  if (!person && canRecall(item)) add(recallExercise(item, rng() < 0.5 ? 'es-pl' : 'pl-es'));
  for (let tries = 0; out.length < count && tries < count * 8; tries++) {
    add(!person && rng() < 0.25 ? personOfFormExercise(item, rng) : conjugationFillExercise(item, rng, { person }));
  }
  return out;
}

/** Singular ↔ plural de una palabra que documenta su plural (`data.plural`). */
export function numberChangeExercise(item, rng = Math.random) {
  const plural = item.data?.plural?.trim();
  if (item.type !== 'word' || !plural || !item.pl) return null;
  const toPlural = rng() < 0.5;
  return {
    kind: 'fill', transform: 'number', itemId: item.id, lang: 'pl', defaultCategory: 'numero',
    prompt: toPlural ? `Plural de «${item.pl}»` : `Singular de «${splitAlternatives(plural)[0]}»`,
    hint: item.es,
    answers: toPlural ? splitAlternatives(plural) : [item.pl],
  };
}

/** Una transformación posible para el elemento (o null si sus datos no permiten ninguna). */
export function transformExercise(item, rng = Math.random) {
  const makers = item.type === 'verb' ? [pronounChangeExercise, tenseChangeExercise] : item.type === 'word' ? [numberChangeExercise] : [];
  for (const make of shuffle(makers, rng)) {
    const e = make(item, rng);
    if (e) return e;
  }
  return null;
}

/** Ejercicio de práctica variado para un elemento (palabra, frase o verbo). */
export function exerciseForItem(item, rng = Math.random) {
  if (item.type === 'exercise') return fromExerciseItem(item, rng);
  if (!canRecall(item)) return null;
  if (item.type === 'verb') {
    const fill = rng() < 0.5 ? fillVerbExercise(item, rng) : null;
    return fill ?? recallExercise(item, rng() < 0.5 ? 'es-pl' : 'pl-es');
  }
  if (item.type === 'phrase') {
    const roll = rng();
    if (roll < 0.35) return orderExercise(item, rng) ?? recallExercise(item, 'es-pl');
    if (roll < 0.7) return buildExercise(item);
  }
  return recallExercise(item, rng() < 0.5 ? 'es-pl' : 'pl-es');
}

/** Tarjeta de contenido nuevo (sin pregunta): se muestra y se marca como "entendido". */
export function learnCard(item) {
  return { kind: 'learn', itemId: item.id, lang: 'pl', prompt: item.pl, answers: [item.pl] };
}
