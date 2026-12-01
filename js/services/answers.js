// Validación de respuestas. Separa la ortografía (diacríticos) de la gramática (palabras).
import { normalizeStrict, stripDiacritics, stripAccentsKeepEnye, editDistance } from './text.js';

const stripFor = (lang) => (lang === 'es' ? stripAccentsKeepEnye : stripDiacritics);

// Cada carácter escrito debe ser el esperado o su versión sin diacrítico en esa misma posición.
// "mam kota" vs "mam kotą" → compatible; "ó" donde va "o" → no (diferencia real).
function compatible(input, expected, strip) {
  if (input.length !== expected.length) return false;
  for (let i = 0; i < input.length; i++) {
    if (input[i] !== expected[i] && input[i] !== strip(expected[i])) return false;
  }
  return true;
}

/**
 * Compara la respuesta con una lista de respuestas válidas.
 * Devuelve:
 *  - correct: se acepta.
 *  - exact: coincide incluyendo diacríticos.
 *  - diacriticsMissing: se acepta, pero faltan diacríticos (mostrar la forma correcta en `matched`).
 *  - ambiguous: sin diacríticos podría ser otra palabra (confusables); no se acepta automáticamente.
 *  - matched: respuesta válida más cercana.
 */
export function checkAnswer(input, answers, { lang = 'pl', confusables = [] } = {}) {
  const strip = stripFor(lang);
  const given = normalizeStrict(input ?? '');
  if (!given) return { correct: false, empty: true, matched: answers[0] };

  const cands = answers.map((raw) => ({ raw, strict: normalizeStrict(raw) }));
  const bad = confusables.map(normalizeStrict);

  const exact = cands.find((c) => c.strict === given);
  if (exact) return { correct: true, exact: true, matched: exact.raw };

  // Escribió exactamente otra palabra que se confunde con la esperada.
  if (bad.includes(given)) {
    return { correct: false, confusable: true, matched: cands[0].raw };
  }

  const loose = cands.find((c) => compatible(given, c.strict, strip));
  if (loose) {
    const looksLikeOther = bad.some((b) => strip(b) === strip(given));
    if (looksLikeOther) return { correct: false, ambiguous: true, matched: loose.raw };
    return { correct: true, exact: false, diacriticsMissing: true, matched: loose.raw };
  }

  // Incorrecta: calcular la respuesta válida más cercana para el diagnóstico.
  let closest = cands[0];
  let distance = Infinity;
  for (const c of cands) {
    const d = editDistance(strip(given), strip(c.strict));
    if (d < distance) { distance = d; closest = c; }
  }
  const tokens = (s) => strip(s).split(' ').sort().join(' ');
  return {
    correct: false,
    matched: closest.raw,
    distance,
    sameWordsDifferentOrder: tokens(given) === tokens(closest.strict) && given !== closest.strict,
    sameLetters: strip(given) === strip(closest.strict),
  };
}

/**
 * Cómo se detectó el error (campo `detection`):
 *  - user: la persona cambió la categoría sugerida.
 *  - rule: una regla simple y verificable (mismas letras sin diacríticos, otra palabra que se confunde,
 *    mismas palabras en otro orden o una errata de una letra).
 *  - expected: simplemente no coincide con ninguna respuesta esperada documentada.
 * La app no analiza gramática compleja: nunca se presenta una detección como verificación gramatical.
 */
export function detectionOf(result, { suggested, chosen } = {}) {
  if (chosen && suggested && chosen !== suggested) return 'user';
  if (result.sameWordsDifferentOrder || result.sameLetters || result.confusable || result.ambiguous || result.distance === 1) return 'rule';
  return 'expected';
}

/** Categoría de error sugerida (el usuario la confirma o cambia con un toque). */
export function suggestMistakeCategory(result, exercise = {}) {
  if (result.sameWordsDifferentOrder) return 'orden';
  if (result.sameLetters || result.confusable || result.ambiguous) return 'ortografia';
  if (result.distance === 1 && ['translate', 'recall', 'dictation', 'cloze'].includes(exercise.kind)) return 'ortografia';
  return exercise.defaultCategory ?? 'vocabulario';
}
