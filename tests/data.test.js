// Pruebas de la fase 1: esquema, validación y migraciones.
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { SCHEMA_VERSION } from '../js/data/schema.js';
import { validateEnvelope, validateItem } from '../js/data/validate.js';
import { migrate } from '../js/data/migrations.js';

const EXAMPLE_URL = new URL('../docs/examples/ejemplo-completo.json', import.meta.url);

async function loadExample() {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(EXAMPLE_URL, 'utf8'));
  }
  return (await fetch(EXAMPLE_URL)).json();
}

const minimal = (items) => ({ format: 'polski-lab', schemaVersion: SCHEMA_VERSION, items });
const pathsOf = (report) => report.errors.map((e) => e.path);

test('el ejemplo completo documentado es válido y sin errores', async () => {
  const report = validateEnvelope(await loadExample());
  assertEqual(report.errors, [], 'errores:');
  assertEqual(report.counts, { items: 6, reviews: 1, mistakes: 1, sessions: 1, journal: 1, changes: 1 });
});

test('el ejemplo cubre palabra, frase, verbo, gramática, ejercicio y error', async () => {
  const env = await loadExample();
  const types = new Set(env.items.map((i) => i.type));
  for (const t of ['word', 'phrase', 'verb', 'grammar', 'exercise']) assert(types.has(t), `falta ${t}`);
  assert(env.mistakes.length > 0, 'falta un error');
});

test('sobre mínimo (lo que produce ChatGPT) es válido', () => {
  const r = validateEnvelope(minimal([{ type: 'word', pl: 'kot', es: 'gato' }]));
  assert(r.ok, JSON.stringify(r.errors));
});

test('rechaza lo que no es objeto, formato erróneo o versión distinta', () => {
  assert(!validateEnvelope(null).ok);
  assert(!validateEnvelope([]).ok);
  assert(pathsOf(validateEnvelope({ ...minimal([]), format: 'otro' })).includes('format'));
  assert(pathsOf(validateEnvelope({ ...minimal([]), schemaVersion: 99 })).includes('schemaVersion'));
});

test('items es obligatorio y debe ser lista', () => {
  assert(pathsOf(validateEnvelope({ format: 'polski-lab', schemaVersion: 1 })).includes('items'));
  assert(pathsOf(validateEnvelope({ format: 'polski-lab', schemaVersion: 1, items: {} })).includes('items'));
});

test('type y pl son obligatorios; type debe ser válido', () => {
  const p = pathsOf(validateEnvelope(minimal([{}, { type: 'xyz', pl: 'a' }, { type: 'word', pl: '  ' }])));
  assert(p.includes('items[0].type') && p.includes('items[0].pl'));
  assert(p.includes('items[1].type'));
  assert(p.includes('items[2].pl'));
});

test('valida enums, fechas, etiquetas y ejemplos', () => {
  const p = pathsOf(validateEnvelope(minimal([{
    type: 'word', pl: 'a', es: 'b', level: 'Z9', source: 'internet', status: 'hecho',
    createdAt: 'ayer', tags: ['ok', ''], examples: [{ es: 'sin pl' }, 'texto'],
  }])));
  for (const k of ['level', 'source', 'status', 'createdAt', 'tags[1]', 'examples[0].pl', 'examples[1]']) {
    assert(p.includes(`items[0].${k}`), `debería fallar ${k}`);
  }
});

test('ids: formato inválido y duplicados dentro del archivo', () => {
  const p = pathsOf(validateEnvelope(minimal([
    { id: 'ok-1', type: 'word', pl: 'a', es: 'a' },
    { id: 'ok-1', type: 'word', pl: 'b', es: 'b' },
    { id: 'con espacios', type: 'word', pl: 'c', es: 'c' },
  ])));
  assert(p.includes('items[1].id'), 'duplicado');
  assert(p.includes('items[2].id'), 'formato');
});

test('falta de traducción en word/phrase/verb es advertencia, no error', () => {
  const r = validateEnvelope(minimal([{ type: 'word', pl: 'kot' }, { type: 'grammar', pl: 'Género' }]));
  assert(r.ok);
  assertEqual(r.warnings.map((w) => w.path), ['items[0].es']);
});

test('ejercicios: exigen data, kind, prompt y answers no vacío', () => {
  assert(pathsOf(validateEnvelope(minimal([{ type: 'exercise', pl: 'x' }]))).includes('items[0].data'));
  const p = pathsOf(validateEnvelope(minimal([{ type: 'exercise', pl: 'x', data: { kind: 'otro', answers: [] } }])));
  for (const k of ['kind', 'prompt', 'answers']) assert(p.includes(`items[0].data.${k}`), k);
});

test('ejercicio "order" requiere al menos 2 palabras', () => {
  const ex = (words) => minimal([{ type: 'exercise', pl: 'x', data: { kind: 'order', prompt: 'p', answers: ['a b'], words } }]);
  assert(pathsOf(validateEnvelope(ex(['a']))).includes('items[0].data.words'));
  assert(validateEnvelope(ex(['b', 'a'])).ok);
});

test('verbos: conjugación válida, forma vacía es error, persona desconocida es advertencia', () => {
  const v = (present) => ({ type: 'verb', pl: 'mieć', es: 'tener', data: { conjugation: { present } } });
  assert(validateItem(v({ ja: 'mam', ty: 'masz' })).errors.length === 0);
  assert(validateItem(v({ ja: '' })).errors.length === 1);
  const r = validateItem(v({ yo: 'mam' }));
  assert(r.errors.length === 0 && r.warnings.length === 1);
});

test('los campos desconocidos no son error', () => {
  const r = validateEnvelope({ ...minimal([{ type: 'word', pl: 'a', es: 'b', futuro: 1 }]), extra: true });
  assert(r.ok);
});

test('reviews, mistakes y sessions: valida estructura y referencias', () => {
  const env = {
    ...minimal([{ id: 'a', type: 'word', pl: 'a', es: 'b' }]),
    reviews: [{ itemId: 'a', intervalDays: -1, history: [{ at: '2026-01-01', result: 'genial' }] }, { itemId: 'fantasma' }],
    mistakes: [{ id: 'm1', category: 'magia', userAnswer: 'x', expected: 'y' }],
    sessions: [{ startedAt: '2026-01-01' }],
  };
  const r = validateEnvelope(env);
  const p = pathsOf(r);
  for (const k of ['reviews[0].intervalDays', 'reviews[0].history[0].result', 'mistakes[0].category', 'mistakes[0].at', 'sessions[0].id']) {
    assert(p.includes(k), `debería fallar ${k}`);
  }
  assertEqual(r.warnings.map((w) => w.path), ['reviews[1].itemId']);
});

test('límites: demasiados elementos y textos demasiado largos', () => {
  const many = Array.from({ length: 5001 }, (_, i) => ({ id: `i${i}`, type: 'note', pl: 'n' }));
  assert(pathsOf(validateEnvelope(minimal(many))).includes('items'));
  assert(pathsOf(validateEnvelope(minimal([{ type: 'note', pl: 'x'.repeat(5001) }]))).includes('items[0].pl'));
});

test('checksum: formato inválido es error', () => {
  assert(pathsOf(validateEnvelope({ ...minimal([]), checksum: 'abc' })).includes('checksum'));
  assert(validateEnvelope({ ...minimal([]), checksum: `sha256:${'a'.repeat(64)}` }).ok);
});

test('texto con HTML/código se trata como texto: no se interpreta ni falla', () => {
  assert(validateEnvelope(minimal([{ type: 'note', pl: '<script>alert(1)</script>' }])).ok);
});

// --- Migraciones ---

test('migrate: versión actual no aplica pasos y no muta el original', () => {
  const env = minimal([{ type: 'word', pl: 'kot' }]);
  const res = migrate(env);
  assertEqual(res.applied, []);
  assert(res.envelope !== env, 'debe devolver una copia');
});

test('migrate: rechaza versión más nueva, formato ajeno y versión inválida', async () => {
  await assertThrows(() => migrate({ ...minimal([]), schemaVersion: SCHEMA_VERSION + 1 }), 'más nueva');
  await assertThrows(() => migrate({ format: 'otro', schemaVersion: 1 }), 'No es un archivo');
  await assertThrows(() => migrate({ format: 'polski-lab', schemaVersion: 'x' }), 'schemaVersion');
  await assertThrows(() => migrate([]), 'objeto');
});

test('migrate: encadena pasos 1→2→3 sin mutar el original', () => {
  const steps = {
    1: (e) => ({ ...e, items: e.items.map((i) => ({ ...i, level: i.level ?? 'A1' })) }),
    2: (e) => ({ ...e, nota: 'v3' }),
  };
  const env = { format: 'polski-lab', schemaVersion: 1, items: [{ type: 'word', pl: 'a' }] };
  const res = migrate(env, 3, steps);
  assertEqual(res.applied, ['1→2', '2→3']);
  assertEqual(res.envelope.schemaVersion, 3);
  assertEqual(res.envelope.items[0].level, 'A1');
  assertEqual(env.schemaVersion, 1);
  assert(env.items[0].level === undefined, 'el original no debe cambiar');
});

test('migrate: falla si falta un paso intermedio', async () => {
  await assertThrows(() => migrate({ format: 'polski-lab', schemaVersion: 1, items: [] }, 3, { 1: (e) => e }), 'migración de la versión 2');
});

test('migrate: conserva campos desconocidos', () => {
  const res = migrate({ ...minimal([{ type: 'word', pl: 'a', futuro: 7 }]), extra: 1 }, 2, { 1: (e) => e });
  assertEqual(res.envelope.extra, 1);
  assertEqual(res.envelope.items[0].futuro, 7);
});
