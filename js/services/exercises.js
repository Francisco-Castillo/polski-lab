// Generación de ejercicios a partir de la biblioteca. Funciones puras (rng inyectable para pruebas).
// Un ejercicio es un objeto serializable: se guarda dentro de la sesión para poder retomarla.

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
  const conj = item.data?.conjugation;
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
  const conj = item.data?.conjugation;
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
  const conj = item.data?.conjugation;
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
