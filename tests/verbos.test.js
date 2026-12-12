// Pruebas de verbos: pasado con género/número, validación y compatibilidad con los ejercicios.
import { test, assert, assertEqual } from './runner.js';
import { validateEnvelope, validateItem } from '../js/data/validate.js';
import { formsOf, flatForm, flattenConjugation, formRows, tensesOf, conjugationTable, mergedColumns, findAspectPair, groupVerbs } from '../js/services/verbs.js';
import * as ex from '../js/services/exercises.js';
import { VERB_PERSONS } from '../js/data/schema.js';

async function loadPracowac() {
  const url = new URL('../docs/examples/ejemplo-verbo-pracowac.json', import.meta.url);
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  return (await fetch(url)).json();
}

const verbWith = (conjugation, extra = {}) => ({ type: 'verb', pl: 'pracować', es: 'trabajar', data: { conjugation, ...extra } });

test('verbos: el ejemplo pracować es válido y sin advertencias', async () => {
  const env = await loadPracowac();
  const r = validateEnvelope(env);
  assertEqual(r.errors, []);
  assertEqual(r.warnings, []);
});

test('verbos: formsOf/flatForm aceptan texto y objeto por género', () => {
  assertEqual(formsOf('pracuję'), ['pracuję']);
  assertEqual(formsOf({ m: 'pracowałem', f: 'pracowałam' }), ['pracowałem', 'pracowałam']);
  assertEqual(flatForm({ m: 'pracowałem', f: 'pracowałam' }), 'pracowałem / pracowałam');
  assertEqual(formsOf(null), []);
  assertEqual(formsOf({ m: '' }), []);
});

test('verbos: flattenConjugation no modifica la original', () => {
  const conj = { past: { ja: { m: 'a', f: 'b' } }, present: { ja: 'c' } };
  const copy = structuredClone(conj);
  assertEqual(flattenConjugation(conj), { past: { ja: 'a / b' }, present: { ja: 'c' } });
  assertEqual(conj, copy);
});

test('verbos: formRows etiqueta cada variante y respeta el orden de personas', () => {
  const rows = formRows({ on_ona_ono: { f: 'pracowała', m: 'pracował', n: 'pracowało' }, ja: { m: 'x', f: 'y' } }, VERB_PERSONS);
  assertEqual(rows.map((r) => `${r.person}:${r.key}`), ['ja:m', 'ja:f', 'on_ona_ono:m', 'on_ona_ono:f', 'on_ona_ono:n']);
});

test('verbos: validación del pasado por género', () => {
  const ok = verbWith({ past: { ja: { m: 'pracowałem', f: 'pracowałam' }, my: { virile: 'pracowaliśmy', nonvirile: 'pracowałyśmy' } } });
  assertEqual(validateItem(ok).errors, []);
  // clave que no corresponde a la persona
  assert(validateItem(verbWith({ past: { ja: { virile: 'x' } } })).errors.length === 1);
  // objeto vacío y forma vacía
  assert(validateItem(verbWith({ past: { ja: {} } })).errors.length === 1);
  assert(validateItem(verbWith({ past: { ja: { m: '' } } })).errors.length >= 1);
  // las variantes por género solo valen en el pasado
  assert(validateItem(verbWith({ present: { ja: { m: 'x' } } })).errors.length === 1);
});

test('verbos: advertencias (no errores) por datos incompletos o dudosos', () => {
  const missing = validateItem(verbWith({ past: { on_ona_ono: { m: 'pracował', f: 'pracowała' } } }));
  assertEqual(missing.errors, []);
  assert(missing.warnings.some((w) => /Faltan variantes: n/.test(w.message)));
  assert(validateItem(verbWith({ imperfect: { ja: 'x' } })).warnings.length === 1);
  assert(validateItem(verbWith({ present: { ja: 'x' } }, { aspect: 'perfective' })).warnings.length === 1);
  assert(validateItem(verbWith(undefined, { aspect: 'incoativo' })).warnings.length === 1);
  assert(validateItem(verbWith(undefined, { infinitive: 'robić' })).warnings.length === 1);
});

test('verbos: aspectPair y tenseNotes', () => {
  assertEqual(validateItem(verbWith(undefined, { aspectPair: null })).errors, []);
  assertEqual(validateItem(verbWith(undefined, { aspectPair: { pl: 'zrobić', itemId: 'verb-zrobic' } })).errors, []);
  assert(validateItem(verbWith(undefined, { aspectPair: { itemId: 'x' } })).errors.length === 1);
  assert(validateItem(verbWith(undefined, { aspectPair: 'zrobić' })).errors.length === 1);
  assert(validateItem(verbWith(undefined, { tenseNotes: 'nota' })).errors.length === 1);
  assert(validateItem(verbWith(undefined, { tenseNotes: { past: 5 } })).errors.length === 1);
});

test('verbos: los ejercicios aceptan ambos géneros del pasado y no rompen con objetos', async () => {
  const { items: [item] } = await loadPracowac();
  const e = ex.tenseChangeExercise(item, () => 0);
  assert(e && e.answers.length > 0 && e.answers.every((a) => typeof a === 'string'));
  assert(!JSON.stringify(e).includes('[object'));
  // Cambio de pronombre dentro del pasado: ambas formas válidas de la persona de destino.
  const only = { ...item, data: { ...item.data, conjugation: { past: item.data.conjugation.past } } };
  const p = ex.pronounChangeExercise(only, () => 0);
  assert(p && p.answers.every((a) => typeof a === 'string'));
  const f = ex.fillVerbExercise(only, () => 0);
  assert(f && f.answers.every((a) => typeof a === 'string'));
});

test('verbos: los verbos con presente en texto siguen funcionando igual', () => {
  const miec = { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz' } } } };
  assertEqual(ex.fillVerbExercise(miec, () => 0).answers, ['mam']);
});

test('verbos: tensesOf ordena los tiempos y conjugationTable alinea personas y variantes', async () => {
  const { items: [item] } = await loadPracowac();
  const conj = { future: { ja: 'będę' }, past: item.data.conjugation.past, present: item.data.conjugation.present };
  assertEqual(tensesOf(conj), ['present', 'past', 'future']);
  const { tenses, rows } = conjugationTable(item.data.conjugation, VERB_PERSONS);
  assertEqual(tenses, ['present', 'past']);
  assertEqual(rows.map((r) => r.person), VERB_PERSONS);
  assertEqual(rows[0].cells.present, [{ key: null, text: 'pracuję' }]);
  assertEqual(rows[0].cells.past, [{ key: 'm', text: 'pracowałem' }, { key: 'f', text: 'pracowałam' }]);
  assertEqual(rows[2].cells.past.map((c) => c.key), ['m', 'f', 'n']);
  assertEqual(rows[3].cells.past.map((c) => c.key), ['virile', 'nonvirile']);
});

test('verbos: la tabla omite personas sin formas y tolera tiempos vacíos o personas extra', () => {
  assertEqual(tensesOf(undefined), []);
  assertEqual(tensesOf({ present: {}, past: { ja: { m: 'x' } } }), ['past']);
  const { rows } = conjugationTable({ present: { ty: 'a', yo: 'b' } }, VERB_PERSONS);
  assertEqual(rows.map((r) => r.person), ['ty', 'yo']);
  // Un solo tiempo seleccionado
  const one = conjugationTable({ present: { ja: 'a' }, past: { ja: { m: 'b', f: 'c' } } }, VERB_PERSONS, ['past']);
  assertEqual(Object.keys(one.rows[0].cells), ['past']);
});

const pracowac = async () => (await loadPracowac()).items[0];
const verbosPis = { id: 'verb-pisac', type: 'verb', pl: 'pisać', es: 'escribir', data: { infinitive: 'pisać', conjugation: { present: { ja: 'piszę', ty: 'piszesz', on_ona_ono: 'pisze', my: 'piszemy', wy: 'piszecie', oni_one: 'piszą' } } } };

test('conjugación: completar respeta persona, tiempo y género', async () => {
  const item = await pracowac();
  const e = ex.conjugationFillExercise(item, () => 0, { tense: 'past', person: 'ja' });
  assertEqual(e.prompt, 'Ja (hombre) ___ (pracować)');
  assertEqual(e.answers, ['pracowałem', 'ja pracowałem']);
  assertEqual(e.hint, 'trabajar · pasado · imperfectivo'); // el ejemplo documenta el aspecto
  assertEqual([e.kind, e.itemId, e.defaultCategory], ['fill', 'verb-pracowac', 'conjugacion']);
  const f = ex.conjugationFillExercise(item, () => 0.99, { tense: 'past', person: 'ja' });
  assertEqual(f.prompt, 'Ja (mujer) ___ (pracować)');
  assertEqual(f.answers, ['pracowałam', 'ja pracowałam']);
  // El pronombre acepta solo el del género: «ona pracował» no es válido.
  const on = ex.conjugationFillExercise(item, () => 0, { tense: 'past', person: 'on_ona_ono' });
  assertEqual([on.prompt, on.answers], ['On ___ (pracować)', ['pracował', 'on pracował']]);
  const them = ex.conjugationFillExercise(item, () => 0.99, { tense: 'past', person: 'oni_one' });
  assertEqual([them.prompt, them.answers], ['One ___ (pracować)', ['pracowały', 'one pracowały']]);
});

test('conjugación: sin tabla o sin esa persona → null', () => {
  assertEqual(ex.conjugationFillExercise({ id: 'x', type: 'verb', pl: 'a' }), null);
  assertEqual(ex.personOfFormExercise({ id: 'x', type: 'verb', pl: 'a', data: {} }), null);
  assertEqual(ex.conjugationExercises({ id: 'x', type: 'verb', pl: 'a' }), []);
  assertEqual(ex.conjugationFillExercise(verbosPis, () => 0, { person: 'ja', tense: 'past' }), null);
});

test('conjugación: piszę y pisze solo se distinguen por el diacrítico y no se aceptan cambiados', async () => {
  const { checkAnswer } = await import('../js/services/answers.js');
  const e = ex.conjugationFillExercise(verbosPis, () => 0, { person: 'ja' });
  assertEqual(e.confusables, ['pisze']);
  assert(checkAnswer('piszę', e.answers, { confusables: e.confusables }).correct);
  const wrong = checkAnswer('pisze', e.answers, { confusables: e.confusables });
  assert(!wrong.correct && wrong.confusable);
  // Sin diacrítico, si no hay otra persona igual, sí se acepta (no se penaliza el teclado).
  const ty = ex.conjugationFillExercise({ ...verbosPis, data: { ...verbosPis.data, conjugation: { present: { ja: 'piszę', ty: 'piszesz' } } } }, () => 0, { person: 'ja' });
  assert(checkAnswer('pisze', ty.answers, { confusables: ty.confusables }).correct);
});

test('conjugación: de la forma al pronombre acepta todas las personas que comparten la forma', async () => {
  const item = await pracowac();
  const at = (r, tense) => ex.personOfFormExercise(item, () => r, { tense });
  const present = at(0.4, 'present'); // pracuje → on/ona/ono
  assertEqual(present.prompt, '¿Qué pronombre va con «pracuje»?');
  assertEqual(present.answers, ['on', 'ona', 'ono']);
  const past = at(0, 'past'); // pracowałem → solo «ja»
  assertEqual([past.prompt, past.answers], ['¿Qué pronombre va con «pracowałem»?', ['ja']]);
});

test('conjugación: la tanda no repite enunciados y respeta la persona fijada', async () => {
  const item = await pracowac();
  const pack = ex.conjugationExercises(item, seeded(3), { count: 6 });
  assert(pack.length >= 5 && pack.length <= 6);
  assertEqual(new Set(pack.map((e) => e.prompt)).size, pack.length);
  assert(pack.every((e) => e.itemId === 'verb-pracowac'));
  const only = ex.conjugationExercises(item, seeded(4), { count: 4, person: 'ty' });
  assert(only.every((e) => /^Ty/.test(e.prompt)));
});

test('conjugación: la cola del modo usa verbos con tabla y puede fijarse un verbo y una persona', async () => {
  const { buildQueue, MODES } = await import('../js/services/session.js');
  const item = await pracowac();
  const noTable = { id: 'verb-x', type: 'verb', pl: 'x', es: 'y' };
  const db = { getAll: async (store) => ({ items: [item, verbosPis, noTable], reviews: [], mistakes: [] })[store] };
  assert(MODES.conjugation);
  const q = await buildQueue(db, 'conjugation', { rng: seeded(7) });
  assert(q.length > 0 && q.length <= 10);
  assert(q.every((s) => s.step === 'conjugation' && s.exercise.itemId !== 'verb-x'));
  const one = await buildQueue(db, 'conjugation', { rng: seeded(7), itemId: 'verb-pisac', person: 'wy' });
  assert(one.length > 0 && one.every((s) => s.exercise.itemId === 'verb-pisac' && /^Wy/.test(s.exercise.prompt)));
  assertEqual(await buildQueue(db, 'conjugation', { itemId: 'verb-x' }), []);
  assertEqual(await buildQueue(db, 'conjugation', { itemId: 'no-existe' }), []);
});

// Generador pseudoaleatorio determinista para las pruebas.
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// --- Fase 4: persona y tiempo en errores, estadísticas y práctica de lo fallado ---
import { newMistake } from '../js/services/mistakes.js';
import { conjugationEvents, conjugationStats, weakTargets, MIN_RATED } from '../js/services/conjugation.js';

test('fase 4: los ejercicios de conjugación llevan tiempo y persona, y el error los guarda', async () => {
  const item = await pracowac();
  const e = ex.conjugationFillExercise(item, () => 0, { tense: 'past', person: 'wy' });
  assertEqual([e.tense, e.person], ['past', 'wy']);
  const p = ex.personOfFormExercise(item, () => 0, { tense: 'present' });
  assertEqual([p.tense, p.person], ['present', 'ja']);
  const m = newMistake({ itemId: item.id, category: 'conjugacion', userAnswer: 'x', expected: 'y', tense: e.tense, person: e.person });
  assertEqual([m.tense, m.person], ['past', 'wy']);
  // Sin datos no se añaden campos vacíos (compatibilidad con los errores anteriores).
  const old = newMistake({ itemId: 'a', category: 'vocabulario', userAnswer: 'x', expected: 'y' });
  assert(!('tense' in old) && !('person' in old));
});

test('fase 4: el validador acepta tense y person en los errores y avisa de personas desconocidas', () => {
  const env = (extra) => ({ format: 'polski-lab', schemaVersion: 2, items: [], mistakes: [{ id: 'err-1', category: 'conjugacion', userAnswer: 'a', expected: 'b', at: '2026-11-01T10:00:00Z', ...extra }] });
  const ok = validateEnvelope(env({ tense: 'past', person: 'ja' }));
  assert(ok.ok && ok.warnings.length === 0);
  const odd = validateEnvelope(env({ person: 'yo' }));
  assert(odd.ok && odd.warnings.length === 1);
  assert(!validateEnvelope(env({ tense: 5 })).ok);
});

const sessionWith = (answers) => ({
  id: 's1', mode: 'conjugation', startedAt: '2026-11-01T10:00:00Z', index: answers.length,
  queue: answers.map((a) => ({ step: 'conjugation', exercise: { kind: 'fill', itemId: 'verb-pracowac', ...a.ex } })),
  results: answers.map((a, i) => ({ index: i, result: a.result, itemId: 'verb-pracowac', at: `2026-11-01T10:0${i}:00Z` })),
});

test('fase 4: estadísticas por persona y tiempo salen de las sesiones; solo se valora con suficientes respuestas', () => {
  const ja = { tense: 'past', person: 'ja' };
  const answers = [
    ...Array.from({ length: MIN_RATED }, (_, i) => ({ ex: ja, result: i < 2 ? 'again' : 'good' })),
    { ex: { tense: 'present', person: 'ty' }, result: 'again' },
    { ex: { kind: 'translate' }, result: 'again' }, // sin tiempo/persona: no cuenta
  ];
  const events = conjugationEvents([sessionWith(answers)]);
  assertEqual(events.length, MIN_RATED + 1);
  const st = conjugationStats(events);
  assertEqual(st.persons.rows.map((r) => [r.key, r.right, r.total, r.rated]), [['ja', 3, 5, true], ['ty', 0, 1, false]]);
  assertEqual(st.persons.weakest, 'ja'); // ty tiene 0 de 1 pero no está valorada
  assertEqual(st.tenses.rows.map((r) => r.key), ['present', 'past']);
  assertEqual(st.tenses.weakest, 'past');
  assertEqual(conjugationStats([]).total, 0);
});

const mk = (o) => ({ id: `e${Math.random()}`, category: 'conjugacion', itemId: 'verb-pracowac', tense: 'past', person: 'ja', at: '2026-11-01T10:00:00Z', resolved: false, ...o });

test('fase 4: weakTargets agrupa errores sin resolver con tiempo y persona, del más repetido al menos', async () => {
  const item = await pracowac();
  const byId = new Map([[item.id, item], ['verb-pisac', verbosPis]]);
  const t = weakTargets([
    mk({}), mk({ at: '2026-11-02T10:00:00Z' }), mk({ person: 'wy' }),
    mk({ itemId: 'verb-pisac', tense: 'present', person: 'ja', at: '2026-11-03T10:00:00Z' }),
    mk({ resolved: true, person: 'my' }), mk({ tense: undefined }), mk({ category: 'vocabulario' }), mk({ itemId: 'borrado' }),
  ], byId);
  assertEqual(t.map((x) => [x.item.id, x.tense, x.person, x.count]), [['verb-pracowac', 'past', 'ja', 2], ['verb-pisac', 'present', 'ja', 1], ['verb-pracowac', 'past', 'wy', 1]]);
});

test('fase 4: «practicar mis errores» genera justo el tiempo y persona fallados', async () => {
  const { buildQueue } = await import('../js/services/session.js');
  const item = await pracowac();
  const db = { getAll: async (s) => ({ items: [item], reviews: [], mistakes: [mk({ person: 'wy' }), mk({ person: 'wy' }), mk({ tense: 'present', person: 'ty' })] })[s] };
  const q = await buildQueue(db, 'conjugation', { weak: true, rng: () => 0 });
  assertEqual(q.map((s) => [s.step, s.exercise.tense, s.exercise.person]), [['errors', 'past', 'wy'], ['errors', 'present', 'ty']]);
  assert(/^Wy \(grupo con algún hombre\)/.test(q[0].exercise.prompt));
  // Sin errores con tiempo y persona no hay cola.
  assertEqual(await buildQueue({ getAll: async (s) => ({ items: [item], reviews: [], mistakes: [] })[s] }, 'conjugation', { weak: true }), []);
});

test('fase 4: la práctica de errores usa el tiempo y la persona guardados; sin ellos, como antes', async () => {
  const { buildQueue } = await import('../js/services/session.js');
  const item = await pracowac();
  const mistakes = (extra) => [{ id: 'm1', itemId: item.id, category: 'conjugacion', resolved: false, at: '2026-11-01T10:00:00Z', userAnswer: 'a', expected: 'b', ...extra }];
  const run = (m) => buildQueue({ getAll: async (s) => ({ items: [item], reviews: [], mistakes: m })[s] }, 'errors', { rng: () => 0 });
  const [withData] = await run(mistakes({ tense: 'past', person: 'oni_one' }));
  assertEqual([withData.exercise.tense, withData.exercise.person], ['past', 'oni_one']);
  const [legacy] = await run(mistakes({}));
  assert(legacy.exercise.kind === 'fill' && legacy.exercise.itemId === item.id);
});

// --- Aspecto: imperfectivo y perfectivo ---------------------------------------------------
const P6 = ['ja', 'ty', 'on_ona_ono', 'my', 'wy', 'oni_one'];
const fut = (list) => Object.fromEntries(P6.map((p, i) => [p, list[i]]));
const verbJesc = {
  id: 'verb-jesc', type: 'verb', pl: 'jeść', es: 'comer',
  data: { infinitive: 'jeść', aspect: 'imperfective', aspectPair: { pl: 'zjeść', itemId: 'verb-zjesc' }, conjugation: {
    present: fut(['jem', 'jesz', 'je', 'jemy', 'jecie', 'jedzą']),
    future: fut(['będę jeść', 'będziesz jeść', 'będzie jeść', 'będziemy jeść', 'będziecie jeść', 'będą jeść']) } },
};
const verbZjesc = {
  id: 'verb-zjesc', type: 'verb', pl: 'zjeść', es: 'comer(se)',
  data: { infinitive: 'zjeść', aspect: 'perfective', aspectPair: { pl: 'jeść', itemId: 'verb-jesc' }, conjugation: {
    future: fut(['zjem', 'zjesz', 'zje', 'zjemy', 'zjecie', 'zjedzą']) } },
};

test('aspecto: el filtro de tiempo limita la práctica y la pista nombra el aspecto', () => {
  const pack = ex.conjugationExercises(verbJesc, () => 0.3, { count: 4, tense: 'present' });
  assert(pack.length > 0 && pack.every((e) => e.tense === 'present'));
  const f = ex.conjugationFillExercise(verbZjesc, () => 0, { tense: 'future', person: 'ja' });
  assertEqual(f.answers.includes('zjem'), true);
  assertEqual(f.hint, 'comer(se) · futuro · perfectivo');
  // Un perfectivo no tiene presente: no hay nada que practicar en ese tiempo.
  assertEqual(ex.conjugationExercises(verbZjesc, () => 0, { count: 4, tense: 'present' }), []);
});

test('aspecto: elegir el verbo al que pertenece una forma (solo formas documentadas)', () => {
  const e = ex.aspectChoiceExercise(verbJesc, verbZjesc, () => 0, { tense: 'future', person: 'ja' });
  assertEqual(e.kind, 'choice');
  assertEqual([e.tense, e.person, e.conjugation], ['future', 'ja', 'aspect']);
  assertEqual([...e.options].sort(), ['jeść (imperfectivo)', 'zjeść (perfectivo)']);
  const owner = e.prompt.includes('«będę jeść»') ? 'jeść (imperfectivo)' : 'zjeść (perfectivo)';
  assertEqual(e.answers, [owner]);
  assertEqual(e.itemId, owner.startsWith('jeść') ? 'verb-jesc' : 'verb-zjesc');
  // Una forma de presente solo puede ser del imperfectivo.
  const p = ex.aspectChoiceExercise(verbJesc, verbZjesc, () => 0, { tense: 'present' });
  assertEqual(p.answers, ['jeść (imperfectivo)']);
});

test('aspecto: sin par válido no hay ejercicio de aspecto', () => {
  assertEqual(ex.aspectChoiceExercise(verbJesc, null), null);
  assertEqual(ex.aspectChoiceExercise(verbJesc, verbJesc), null); // mismo aspecto
  assertEqual(ex.aspectChoiceExercise(verbJesc, { ...verbZjesc, data: { ...verbZjesc.data, aspect: undefined } }), null);
  // La misma forma en los dos verbos no tiene respuesta única.
  const twin = { ...verbZjesc, data: { ...verbZjesc.data, conjugation: { future: verbJesc.data.conjugation.future } } };
  assertEqual(ex.aspectChoiceExercise(verbJesc, twin, () => 0, { tense: 'future' }), null);
});

test('aspecto: practicar con el par mezcla los dos verbos', async () => {
  const pack = ex.conjugationPairExercises(verbJesc, verbZjesc, seeded(5), { count: 8, tense: 'future' });
  assert(pack.length > 0);
  const ids = new Set(pack.map((e) => e.itemId));
  assert(ids.has('verb-jesc') && ids.has('verb-zjesc'), 'aparecen los dos verbos');
  assert(pack.every((e) => e.tense === 'future'));
  const { buildQueue } = await import('../js/services/session.js');
  const db = { getAll: async (s) => ({ items: [verbJesc, verbZjesc], reviews: [], mistakes: [], sessions: [] })[s] ?? [] };
  const solo = await buildQueue(db, 'conjugation', { itemId: 'verb-jesc', rng: () => 0.5, withPair: false });
  assert(solo.every((s) => s.exercise.itemId === 'verb-jesc'));
  const both = await buildQueue(db, 'conjugation', { itemId: 'verb-jesc', rng: () => 0.5, withPair: true });
  assert(both.length > 0);
});

test('aspecto: la ficha une los tiempos del verbo y los de su par (sin inventar formas)', () => {
  const L = { present: 'Presente', past: 'Pasado', future: 'Futuro' };
  const A = { imperfective: 'imperfectivo', perfective: 'perfectivo' };
  const m = mergedColumns(verbJesc, verbZjesc, L, A);
  assertEqual(m.tenses, ['present', 'future', 'future:par']);
  assertEqual([m.labels.present, m.labels.future, m.labels['future:par']], ['Presente', 'Futuro imperfectivo', 'Futuro perfectivo']);
  assertEqual(m.conjugation['future:par'].ja, 'zjem');
  assertEqual(m.conjugation.future.ja, 'będę jeść');
  assertEqual(m.hasPair, true);
  // Desde el perfectivo: no tiene presente, pero sí el del par.
  const r = mergedColumns(verbZjesc, verbJesc, L, A);
  assertEqual(r.tenses, ['present:par', 'future', 'future:par']);
  assertEqual(r.labels['present:par'], 'Presente imperfectivo'); // lo del par siempre lleva su aspecto
  assertEqual(r.conjugation['present:par'].ja, 'jem');
  assertEqual(conjugationTable(m.conjugation, VERB_PERSONS, m.tenses).rows[0].cells['future:par'][0].text, 'zjem');
  // Sin par (o con un par sin tabla) todo queda como antes y no se modifica el verbo.
  const solo = mergedColumns(verbJesc, null, L, A);
  assertEqual([solo.tenses, solo.hasPair, solo.labels.future], [['present', 'future'], false, 'Futuro']);
  assertEqual(mergedColumns(verbJesc, { type: 'verb', id: 'x', data: {} }, L, A).hasPair, false);
  assertEqual(Object.keys(verbJesc.data.conjugation), ['present', 'future']);
});

test('aspecto: el par se encuentra desde cualquiera de los dos verbos, aunque solo uno lo declare', () => {
  const sinDeclarar = { ...verbZjesc, data: { ...verbZjesc.data, aspectPair: null } };   // el perfectivo no apunta de vuelta
  const verbs = [verbJesc, sinDeclarar];
  assertEqual(findAspectPair(verbJesc, verbs)?.id, 'verb-zjesc');
  assertEqual(findAspectPair(sinDeclarar, verbs)?.id, 'verb-jesc');   // por la declaración del imperfectivo
  // Por infinitivo, sin itemId.
  const porNombre = { ...verbJesc, data: { ...verbJesc.data, aspectPair: { pl: 'zjeść' } } };
  assertEqual(findAspectPair(porNombre, [porNombre, sinDeclarar])?.id, 'verb-zjesc');
  // Mismo aspecto (jeździć / jechać) o sin aspecto: no se funden.
  const jechac = { id: 'verb-jechac', type: 'verb', pl: 'jechać', data: { aspect: 'imperfective', aspectPair: { pl: 'pojechać' } } };
  const jezdzic = { id: 'verb-jezdzic', type: 'verb', pl: 'jeździć', data: { aspect: 'imperfective', aspectPair: { pl: 'jechać', itemId: 'verb-jechac' } } };
  assertEqual(findAspectPair(jezdzic, [jezdzic, jechac]), null);
  assertEqual(findAspectPair({ id: 'x', type: 'verb', pl: 'x', data: {} }, verbs), null);
});

test('aspecto: el listado agrupa cada par en una entrada y no repite verbos', () => {
  const sinDeclarar = { ...verbZjesc, data: { ...verbZjesc.data, aspectPair: null } };
  const otro = { id: 'verb-pic', type: 'verb', pl: 'pić', data: { aspect: 'imperfective' } };
  const sin = { id: 'verb-mam', type: 'verb', pl: 'mieć', data: {} };
  const groups = groupVerbs([sinDeclarar, otro, verbJesc, sin]);   // el perfectivo aparece antes que su par
  assertEqual(groups.map((g) => g.members.map((v) => v.id)), [['verb-jesc', 'verb-zjesc'], ['verb-pic'], ['verb-mam']]);
  assertEqual(groups[0].primary.id, 'verb-jesc');          // la entrada se abre por el imperfectivo
  assertEqual([groups[1].perfective, groups[2].imperfective], [null, null]);
  assertEqual(groups.reduce((n, g) => n + g.members.length, 0), 4);
});

test('aspecto: las columnas llevan el aspecto de su verbo para pintarlas', () => {
  const m = mergedColumns(verbJesc, verbZjesc, { present: 'Presente', future: 'Futuro' }, {});
  assertEqual([m.aspects.present, m.aspects.future, m.aspects['future:par']], ['imperfective', 'imperfective', 'perfective']);
});
