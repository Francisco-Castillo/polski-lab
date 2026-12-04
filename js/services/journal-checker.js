// Corrector del diario. Dos fuentes de sugerencias, ambas opcionales y revisables una a una:
//  1) reglas locales que solo corrigen lo que pueden garantizar con los datos de la biblioteca
//     (formas de los verbos, vocabulario conocido); no revisan casos, género ni orden de palabras;
//  2) una respuesta pegada de ChatGPT (puente manual: la app no envía nada), validada antes de usarla.
// Sin DOM. Las sugerencias nunca modifican el original: solo producen un texto corregido aparte.
import { normalizeLoose, stripDiacritics } from './text.js';
import { bankVerbs } from './journal-verbs.js';
import { formsOf } from './verbs.js';
import { MISTAKE_CATEGORIES } from '../data/schema.js';

export const KINDS = ['gramatica', 'ortografia', 'estilo'];
export const KIND_LABELS = { gramatica: 'Gramática', ortografia: 'Ortografía', estilo: 'Estilo', aviso: 'Revisa' };
const PRIORITY = { gramatica: 4, ortografia: 3, aviso: 2, estilo: 1 };

const PRONOUN_PERSON = new Map(Object.entries({ ja: 'ja', ty: 'ty', on: 'on_ona_ono', ona: 'on_ona_ono', ono: 'on_ona_ono', my: 'my', wy: 'wy', oni: 'oni_one', one: 'oni_one' }));
const PERSON_ES = {
  ja: 'la primera persona del singular (yo)', ty: 'la segunda persona del singular (tú)', on_ona_ono: 'la tercera persona del singular (él/ella)',
  my: 'la primera persona del plural (nosotros)', wy: 'la segunda persona del plural (vosotros)', oni_one: 'la tercera persona del plural (ellos/ellas)',
};
const PERSON_SHORT = { ja: 'ja', ty: 'ty', on_ona_ono: 'on/ona/ono', my: 'my', wy: 'wy', oni_one: 'oni/one' };
const PERSON_ORDER = ['ja', 'ty', 'on_ona_ono', 'my', 'wy', 'oni_one'];
// El pronombre solo es opcional cuando la forma verbal ya identifica a la persona.
const OPTIONAL_PRONOUN = new Set(['ja', 'ty', 'my', 'wy']);

// Verbos que suelen llevar otro verbo en infinitivo: sirve solo para no avisar de más.
const INFINITIVE_TRIGGERS = new Set(`chcę chcesz chce chcemy chcecie chcą lubię lubisz lubi lubimy lubicie lubią
  muszę musisz musi musimy musicie muszą mogę możesz może możemy możecie mogą umiem umiesz umie umiemy umiecie umieją
  wolę wolisz woli wolimy wolicie wolą zaczynam zaczynasz zaczyna zaczynamy zaczynacie zaczynają
  nie żeby aby by lubić chcieć móc musieć umieć woleć zacząć`.split(/\s+/));

const lower = (w) => w.toLowerCase().normalize('NFC');
const hasDiacritics = (w) => stripDiacritics(w) !== w;

// --- Conocimiento (a partir de la biblioteca) ------------------------------------------------

const wordsIn = (s) => (String(s ?? '').match(/\p{L}+/gu) ?? []).map(lower);

/** Índices que usan las reglas: verbos con presente, formas conocidas y vocabulario con diacríticos. */
export function buildKnowledge(items) {
  const verbs = bankVerbs(items).map(({ item, rows }) => ({
    id: item.id, inf: lower(item.pl), forms: Object.fromEntries(rows.map((r) => [r.person, r.text])),
  }));
  const infinitives = new Map(verbs.map((v) => [v.inf, v]));
  const formIndex = new Map();
  for (const v of verbs) {
    for (const [person, text] of Object.entries(v.forms)) {
      const k = lower(text);
      formIndex.set(k, [...(formIndex.get(k) ?? []), { verb: v, person }]);
    }
  }
  const vocab = new Set();
  const addWords = (s) => wordsIn(s).forEach((w) => vocab.add(w));
  for (const i of items) {
    addWords(i.pl);
    (i.examples ?? []).forEach((x) => addWords(x.pl));
    for (const tense of Object.values(i.data?.conjugation ?? {})) for (const f of Object.values(tense ?? {})) formsOf(f).forEach(addWords);
  }
  const accented = new Map();
  for (const w of vocab) {
    if (!hasDiacritics(w)) continue;
    const k = normalizeLoose(w);
    accented.set(k, new Set([...(accented.get(k) ?? []), w]));
  }
  return { verbs, infinitives, formIndex, vocab, accented };
}

// --- Reglas locales ----------------------------------------------------------------------------

function tokenize(text) {
  return [...String(text).matchAll(/\p{L}+/gu)].map((m, i) => ({ i, word: m[0], low: lower(m[0]), start: m.index, end: m.index + m[0].length }));
}
const onlySpaces = (text, a, b) => /^[ \t]+$/.test(text.slice(a, b));
const sentenceStarts = (text, t, prev) => !prev || /[.!?…\n]/.test(text.slice(prev.end, t.start));
const matchCase = (orig, repl) => (orig[0] !== orig[0].toLowerCase() ? repl[0].toUpperCase() + repl.slice(1) : repl);

/** Persona de la que se está hablando antes de `idx`, dentro de la misma frase (pronombre o forma verbal inequívoca). */
function personBefore(text, tokens, idx, k) {
  for (let j = idx - 1; j >= 0; j--) {
    if (j < idx - 1 && /[.!?…\n]/.test(text.slice(tokens[j].end, tokens[j + 1].start))) break;
    const pr = PRONOUN_PERSON.get(tokens[j].low);
    if (pr) return pr;
    const persons = new Set((k.formIndex.get(tokens[j].low) ?? []).map((m) => m.person));
    if (persons.size === 1) return [...persons][0];
  }
  return null;
}

/**
 * Sugerencias locales sobre `text`: [{ id, kind, start, end, from, to, explanation, ... }] ordenadas por posición.
 * `knowledge` sale de buildKnowledge. Las sugerencias que se pisan se resuelven por prioridad.
 */
export function checkText(text, knowledge) {
  const k = knowledge;
  const src = String(text ?? '');
  const tokens = tokenize(src);
  const out = [];
  const used = new Set(); // tokens ya tratados por una regla gramatical

  tokens.forEach((t, idx) => {
    const person = PRONOUN_PERSON.get(t.low);
    const next = tokens[idx + 1];
    if (!person || !next || !onlySpaces(src, t.end, next.start)) return;
    const inf = k.infinitives.get(next.low);
    const matches = k.formIndex.get(next.low) ?? [];
    let verb = null;
    let why = null;
    if (inf && inf.forms[person]) {
      verb = inf;
      why = `«${next.word}» es el infinitivo. Con «${t.word}» necesitamos ${PERSON_ES[person]}: «${inf.forms[person]}».`;
    } else if (matches.length && !matches.some((m) => m.person === person)) {
      const cands = [...new Map(matches.filter((m) => m.verb.forms[person]).map((m) => [m.verb.forms[person], m])).values()];
      if (cands.length === 1) {
        verb = cands[0].verb;
        why = `«${next.word}» es la forma de ${PERSON_ES[cands[0].person]}. Con «${t.word}» se usa «${verb.forms[person]}».`;
      }
    }
    if (!verb) return;
    used.add(next.i);
    out.push({
      kind: 'gramatica', start: next.start, end: next.end, from: next.word, to: matchCase(next.word, verb.forms[person]), explanation: why,
      mistake: { category: 'conjugacion', itemId: verb.id, tense: 'present', person },
    });
    // Estilo (aparte): el pronombre suele omitirse. No si abre la frase (habría que cambiar la mayúscula).
    if (OPTIONAL_PRONOUN.has(person) && !sentenceStarts(src, t, tokens[idx - 1])) {
      out.push({
        kind: 'estilo', start: t.start, end: next.start, from: `${t.word} `, to: '',
        explanation: `En polaco el pronombre «${t.word}» suele omitirse porque la forma «${verb.forms[person]}» ya indica la persona. No es un error: es más natural.`,
      });
    }
  });

  // Infinitivo suelto: no se corrige, se ofrecen las formas posibles para que elija la persona.
  tokens.forEach((t, idx) => {
    const verb = k.infinitives.get(t.low);
    if (!verb || used.has(t.i)) return;
    const prev = tokens[idx - 1];
    if (!prev || sentenceStarts(src, t, prev)) return; // al abrir frase puede ser el sujeto («Palić jest…»)
    if (INFINITIVE_TRIGGERS.has(prev.low) || k.formIndex.has(prev.low) || PRONOUN_PERSON.get(prev.low)) return;
    const guess = personBefore(src, tokens, idx, k);
    const order = guess && verb.forms[guess] ? [guess, ...PERSON_ORDER.filter((p) => p !== guess)] : PERSON_ORDER;
    const options = order.filter((p) => verb.forms[p]).map((p) => ({
      text: matchCase(t.word, verb.forms[p]), label: `${PERSON_SHORT[p]}: ${verb.forms[p]}${p === guess ? ' (como antes en la frase)' : ''}`,
      mistake: { category: 'conjugacion', itemId: verb.id, tense: 'present', person: p },
    }));
    if (!options.length) return;
    out.push({
      kind: 'aviso', start: t.start, end: t.end, from: t.word, to: null, options,
      explanation: `«${t.word}» está en infinitivo. Si aquí hablas de alguien, necesita una forma conjugada; elige la persona. Si es correcto (por ejemplo tras otro verbo), recházalo.`,
    });
  });

  // Ortografía: falta de diacríticos con una única lectura conocida. Informativo, no es un error.
  tokens.forEach((t) => {
    if (used.has(t.i) || hasDiacritics(t.low) || k.vocab.has(t.low)) return;
    const cands = k.accented.get(normalizeLoose(t.low));
    if (!cands || cands.size !== 1) return;
    const right = [...cands][0];
    out.push({
      kind: 'ortografia', info: true, start: t.start, end: t.end, from: t.word, to: matchCase(t.word, right),
      explanation: `Se escribe «${right}» (con los signos propios del polaco). Escribir sin ellos es normal con un teclado sin caracteres polacos; esta es la escritura correcta. Si querías escribir otra palabra (a veces cambia el significado), rechaza la sugerencia.`,
    });
  });

  // Palabra repetida.
  tokens.forEach((t, idx) => {
    const prev = tokens[idx - 1];
    if (!prev || prev.low !== t.low || t.low.length < 2 || !onlySpaces(src, prev.end, t.start)) return;
    out.push({ kind: 'estilo', start: prev.end, end: t.end, from: ` ${t.word}`, to: '', explanation: `«${t.word}» aparece repetida seguida. Quizá fue un descuido.` });
  });

  // Mayúscula al abrir frase.
  tokens.forEach((t, idx) => {
    if (!sentenceStarts(src, t, tokens[idx - 1])) return;
    if (t.word[0] === t.word[0].toLowerCase() && t.word[0] !== t.word[0].toUpperCase()) {
      out.push({ kind: 'estilo', start: t.start, end: t.end, from: t.word, to: t.word[0].toUpperCase() + t.word.slice(1), explanation: 'Las frases empiezan con mayúscula.' });
    }
  });

  // Signo final por línea.
  let offset = 0;
  for (const line of src.split('\n')) {
    const body = line.replace(/\s+$/, '');
    if (/\p{L}/u.test(body) && !/[.!?…:;]$/.test(body)) {
      const pos = offset + body.length;
      out.push({ kind: 'estilo', start: pos, end: pos, from: '', to: '.', explanation: 'Falta un signo al final de la frase (por ejemplo, un punto).' });
    }
    offset += line.length + 1;
  }

  return finalize(resolveOverlaps(out), 'local');
}

const overlaps = (a, b) => {
  if (a.start === a.end && b.start === b.end) return a.start === b.start;
  if (a.start === a.end) return b.start < a.start && a.start < b.end;
  if (b.start === b.end) return a.start < b.start && b.start < a.end;
  return a.start < b.end && b.start < a.end;
};

/** Si dos sugerencias se pisan, gana la de más prioridad (gramática > ortografía > aviso > estilo). */
function resolveOverlaps(list) {
  const kept = [];
  for (const s of [...list].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind] || a.start - b.start)) {
    if (!kept.some((o) => overlaps(o, s))) kept.push(s);
  }
  return kept;
}

function finalize(list, source) {
  return list.sort((a, b) => a.start - b.start || a.end - b.end).map((s, i) => ({ ...s, source, id: `${source}-${i + 1}` }));
}

/**
 * Aplica al texto las sugerencias aceptadas. `accepted` es un Map id → texto de reemplazo (para una
 * sugerencia normal, su `to`; para un aviso, la opción elegida). No toca el original: devuelve otro texto.
 */
export function applyAccepted(text, suggestions, accepted) {
  let out = String(text ?? '');
  const picked = suggestions.filter((s) => accepted.has(s.id) && !s.manual).sort((a, b) => b.start - a.start);
  let limit = Infinity;
  for (const s of picked) {
    if (s.end > limit) continue; // por seguridad: nunca aplicar dos que se pisen
    out = out.slice(0, s.start) + accepted.get(s.id) + out.slice(s.end);
    limit = s.start;
  }
  return out;
}

// --- Puente con ChatGPT ------------------------------------------------------------------------

const LEVEL_TEXT = { 1: 'básico (frases cortas, presente)', 2: 'intermedio (conectores como i, ale, ponieważ, potem, również)', 3: 'expresivo (opiniones, sentimientos, experiencias)' };

/** Prompt para pegar en ChatGPT. Incluye el texto del estudiante: copiarlo es decisión de la persona. */
export function buildPrompt({ text, level = 1 }) {
  return `Eres un profesor de polaco para un hispanohablante de nivel A1-A2 (nivel de escritura elegido: ${LEVEL_TEXT[level] ?? LEVEL_TEXT[1]}).
Corrige el siguiente texto que escribí en polaco.

Reglas:
- Adáptate a A1-A2: no conviertas un texto sencillo en uno avanzado.
- No añadas información que yo no escribí.
- Explica cada error en español, de forma breve y comprensible.
- Distingue los errores gramaticales o de ortografía de las simples alternativas de estilo (kind = "estilo").
- "from" debe ser un fragmento EXACTO de mi texto y aparecer una sola vez.
- "improved" es una versión ligeramente mejorada (mismo contenido, nivel A1-A2) con su "translation" al español.
- "newWords" son las palabras nuevas que aparecen en "improved" y que yo no usé.
- Responde SOLO con un objeto JSON, sin texto antes ni después.

Formato:
{
  "corrected": "texto corregido completo",
  "errors": [
    { "from": "fragmento exacto", "to": "fragmento corregido", "kind": "gramatica | ortografia | estilo",
      "category": "vocabulario | conjugacion | genero | numero | casos | orden | ortografia | comprension",
      "explanation": "explicación breve en español" }
  ],
  "improved": "versión ligeramente mejorada",
  "translation": "traducción al español de la versión mejorada",
  "newWords": [ { "pl": "palabra o expresión", "es": "traducción" } ]
}

Mi texto:
"""
${String(text ?? '').trim()}
"""`;
}

const MAX_REPLY = 30000;
const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);

/**
 * Lee y valida la respuesta pegada de ChatGPT. Nunca ejecuta nada: es JSON y todo se trata como texto.
 * Devuelve { ok: true, suggestions, corrected, improved, translation, newWords, notes } o { ok: false, error }.
 */
export function parseReply(raw, original) {
  let s = String(raw ?? '').trim();
  if (!s) return { ok: false, error: 'Pega primero la respuesta de ChatGPT.' };
  if (s.length > MAX_REPLY) return { ok: false, error: 'La respuesta es demasiado larga.' };
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return { ok: false, error: 'No encuentro un objeto JSON en la respuesta. Pide a ChatGPT que responda solo con el JSON.' };
  let data;
  try { data = JSON.parse(s.slice(a, b + 1)); } catch { return { ok: false, error: 'La respuesta no es un JSON válido. Cópiala completa, de { a }.' }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'La respuesta no tiene la forma esperada.' };

  const notes = [];
  const src = String(original ?? '');
  const errors = Array.isArray(data.errors) ? data.errors.slice(0, 50) : [];
  const raws = [];
  let unplaced = 0;
  for (const e of errors) {
    if (!e || typeof e !== 'object') continue;
    const from = typeof e.from === 'string' ? e.from : null;
    const to = typeof e.to === 'string' ? e.to : null;
    const explanation = str(e.explanation, 500);
    if (!from || to === null || from.length > 500 || to.length > 500 || from === to || !from.trim()) { unplaced += 1; continue; }
    const kind = KINDS.includes(normalizeLoose(String(e.kind ?? ''))) ? normalizeLoose(e.kind) : 'estilo';
    const category = MISTAKE_CATEGORIES.includes(e.category) ? e.category : null;
    const first = src.indexOf(from);
    const found = first >= 0 && src.indexOf(from, first + 1) < 0;
    const sug = { kind, from, to, explanation: explanation ?? 'Sin explicación.' };
    if (kind !== 'estilo' && category) sug.mistake = { category };
    if (found) { sug.start = first; sug.end = first + from.length; } else { sug.start = 0; sug.end = 0; sug.manual = true; }
    raws.push(sug);
  }
  const placed = resolveOverlaps(raws.filter((x) => !x.manual));
  const manual = raws.filter((x) => x.manual);
  if (manual.length) notes.push(`${manual.length} ${manual.length === 1 ? 'sugerencia no se puede aplicar sola' : 'sugerencias no se pueden aplicar solas'}: su fragmento no aparece exactamente una vez en tu texto. Se muestran para que las apliques tú.`);
  if (unplaced) notes.push(`${unplaced} ${unplaced === 1 ? 'elemento' : 'elementos'} de la respuesta no se pudo leer y se omitió.`);
  const suggestions = [...finalize(placed, 'chatgpt'), ...manual.map((m, i) => ({ ...m, source: 'chatgpt', id: `chatgpt-m${i + 1}` }))];

  const newWords = (Array.isArray(data.newWords) ? data.newWords : []).slice(0, 30)
    .map((w) => ({ pl: str(w?.pl, 100), es: str(w?.es, 200) })).filter((w) => w.pl && w.es);
  return {
    ok: true, suggestions, notes, newWords,
    corrected: str(data.corrected, MAX_REPLY), improved: str(data.improved, 5000), translation: str(data.translation, 5000),
  };
}

/** Elemento de la biblioteca para una palabra nueva de la respuesta (borrador sin revisar). */
export const newWordItem = (w) => ({
  type: w.pl.includes(' ') ? 'phrase' : 'word', pl: w.pl, es: w.es, level: 'A1', category: 'del diario', tags: ['diario', 'borrador-sin-revisar'],
});
