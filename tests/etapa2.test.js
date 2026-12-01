// Etapa 2: pronunciación (datos opcionales, reproductor, velocidades y entrenamiento de sonidos).
import { test, assert, assertEqual, assertThrows } from './runner.js';
import { freshDb } from './helpers.js';
import { validateEnvelope, validateItem } from '../js/data/validate.js';
import { speak, stopSpeaking, speechStatus, RATES, normalizeRate, NO_VOICE_MESSAGE } from '../js/services/speech.js';
import { getSettings, saveSettings, exportableSettings, applyImportedSettings, DEFAULTS } from '../js/services/settings.js';
import * as P from '../js/services/pronunciation.js';
import * as importer from '../js/services/importer.js';
import * as exporter from '../js/services/exporter.js';
import * as items from '../js/services/items.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
async function readExample(name) {
  const url = new URL(`../docs/examples/${name}`, import.meta.url);
  if (isNode) return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8'));
  return (await fetch(url)).json();
}
const errs = (item) => validateItem(item).errors.map((e) => `${e.path}`);
const base = { type: 'word', pl: 'kot', es: 'gato' };

// --- Datos opcionales ---
test('pronunciación: el ejemplo del anexo (con nulls) es válido', async () => {
  const report = validateEnvelope(await readExample('ejemplo-pronunciacion.json'));
  assertEqual(report.errors, []);
});

test('pronunciación: todos los campos son opcionales y admiten null; no se exige audio', () => {
  assertEqual(errs(base), []);
  assertEqual(errs({ ...base, ...Object.fromEntries(P.PRONUNCIATION_FIELDS.map((k) => [k, null])) }), []);
});

test('pronunciación: valida tipos, sílaba tónica y audio_source', () => {
  assert(errs({ ...base, pronunciation_available: 'sí' }).includes('item.pronunciation_available'));
  assert(errs({ ...base, pronunciation_approx_es: 5 }).includes('item.pronunciation_approx_es'));
  assert(errs({ ...base, syllable_breakdown: 'ku-ję' }).includes('item.syllable_breakdown'));
  assert(errs({ ...base, syllable_breakdown: ['a', ''] }).includes('item.syllable_breakdown[1]'));
  assert(errs({ ...base, stressed_syllable: 0 }).includes('item.stressed_syllable'));
  assert(errs({ ...base, stressed_syllable: 1.5 }).includes('item.stressed_syllable'));
  assert(errs({ ...base, syllable_breakdown: ['a', 'b'], stressed_syllable: 3 }).includes('item.stressed_syllable'));
  assertEqual(errs({ ...base, syllable_breakdown: ['a', 'b'], stressed_syllable: 2 }), []);
  assert(errs({ ...base, audio_source: 'x.mp3' }).includes('item.audio_source'));
  assertEqual(errs({ ...base, audio_source: { kind: 'file' } }), []);
});

test('pronunciación: también se valida en los ejemplos', () => {
  assertEqual(errs({ ...base, examples: [{ pl: 'Mam kota.', pronunciation_approx_es: 'mam KO-ta', stressed_syllable: 2, syllable_breakdown: ['ko', 'ta'] }] }), []);
  assert(errs({ ...base, examples: [{ pl: 'x', stressed_syllable: -1 }] }).includes('item.examples[0].stressed_syllable'));
});

test('pronunciación: importar y exportar conservan los campos (incluidos null y los desconocidos)', async () => {
  const db = await freshDb();
  const file = await readExample('ejemplo-pronunciacion.json');
  file.items[0].campo_futuro = { a: 1 };
  const plan = await importer.analyzeImport(db, JSON.stringify(file));
  assertEqual(plan.validation.errors, []);
  await importer.applyImport(db, plan);
  const back = JSON.parse(exporter.serialize(await exporter.exportLibrary(db)));
  const d = back.items.find((i) => i.id === 'vocab-dziekuje');
  assertEqual([d.pronunciation_approx_es, d.syllable_breakdown, d.stressed_syllable, d.pronunciation_notes, d.audio_source, d.campo_futuro],
    ['yen-KU-ye', ['dzię', 'ku', 'ję'], 2, null, null, { a: 1 }]);
  db.close();
});

test('pronunciación: editar un elemento no pierde sus datos de pronunciación', async () => {
  const db = await freshDb();
  const file = await readExample('ejemplo-pronunciacion.json');
  await importer.applyImport(db, await importer.analyzeImport(db, JSON.stringify(file)));
  await items.updateItem(db, 'vocab-dziekuje', { notes: 'mi nota' });
  const it = await db.get('items', 'vocab-dziekuje');
  assertEqual([it.pronunciation_ipa, it.stressed_syllable], ['/d͡ʑɛŋˈku.jɛ/', 2]);
  db.close();
});

// --- Presentación (sin inventar) ---
test('pronunciación: solo se muestran los datos que existen', () => {
  assertEqual(P.hasPronunciationData({}), false);
  assertEqual(P.hasPronunciationData({ pronunciation_available: true, pronunciation_approx_es: null }), false);
  assertEqual(P.pronunciationLines({}), []);
  const obj = { pronunciation_approx_es: 'yen-KU-ye', syllable_breakdown: ['dzię', 'ku', 'ję'], stressed_syllable: 2, pronunciation_ipa: '/x/' };
  const lines = P.pronunciationLines(obj);
  assertEqual(lines.map((l) => l.label), ['Se pronuncia (aprox.)', 'Sílabas', 'Sílaba tónica', 'IPA']);
  assertEqual(lines[2].value, '2.ª (ku)');
  assertEqual(P.syllablesOf(obj).map((s) => s.stressed), [false, true, false]);
  assertEqual(P.syllablesOf({}), []);
});

test('frases por partes: división mecánica por puntuación y grupos de 3 palabras', () => {
  assertEqual(P.splitIntoParts('Mam kota'), []);
  assertEqual(P.splitIntoParts('Dzień dobry, jak się masz dzisiaj, przyjacielu?'), ['Dzień dobry', 'jak się masz dzisiaj', 'przyjacielu']);
  assertEqual(P.splitIntoParts('a b c d e f g'), ['a b c', 'd e f g']);
  assertEqual(P.splitIntoParts('a b c d e f'), ['a b c', 'd e f']);
  assertEqual(P.splitIntoParts(null), []);
});

// --- Voz y velocidades ---
const voices = [{ lang: 'pl-PL', voiceURI: 'pl', localService: true }];
const fakeSynth = (v = voices) => ({
  getVoices: () => v, addEventListener() {}, spoken: [], cancelled: 0,
  cancel() { this.cancelled += 1; }, speak(u) { this.spoken.push(u); },
});
class Utt { constructor(t) { this.text = t; } }

test('voz: las 3 velocidades obligatorias llegan al sintetizador y el tono nunca se toca', async () => {
  assertEqual(RATES, [0.5, 0.75, 1]);
  const synth = fakeSynth();
  for (const rate of RATES) await speak('kot', { synth, Utterance: Utt, rate });
  assertEqual(synth.spoken.map((u) => u.rate), [0.5, 0.75, 1]);
  assert(synth.spoken.every((u) => u.lang === 'pl-PL' && u.voice.voiceURI === 'pl'));
  assert(synth.spoken.every((u) => !('pitch' in u)), 'no se debe establecer pitch');
  assertEqual(synth.cancelled, 3, 'cada reproducción corta la anterior:');
});

test('voz: velocidad inválida vuelve a 1 y por defecto es 1', async () => {
  assertEqual([normalizeRate(0.6), normalizeRate('x'), normalizeRate(undefined), normalizeRate('0.5')], [1, 1, 1, 0.5]);
  const synth = fakeSynth();
  await speak('kot', { synth, Utterance: Utt });
  assertEqual(synth.spoken[0].rate, 1);
});

test('voz: repetir = volver a reproducir; detener cancela; onEnd se enlaza', async () => {
  const synth = fakeSynth();
  let ended = 0;
  await speak('kot', { synth, Utterance: Utt, onEnd: () => { ended += 1; } });
  await speak('kot', { synth, Utterance: Utt });
  assertEqual(synth.spoken.length, 2);
  synth.spoken[0].onend();
  assertEqual(ended, 1);
  const before = synth.cancelled;
  stopSpeaking({ synth });
  assertEqual(synth.cancelled, before + 1);
  stopSpeaking({ synth: null }); // sin soporte: no falla
});

test('voz: sin voz polaca o sin soporte NO se finge audio (error claro y nada se reproduce)', async () => {
  const none = fakeSynth([{ lang: 'es-ES', voiceURI: 'es' }]);
  await assertThrows(() => speak('kot', { synth: none, Utterance: Utt }), 'voz polaca');
  assertEqual(none.spoken.length, 0);
  const st = await speechStatus({ synth: none });
  assertEqual([st.available, st.message], [false, NO_VOICE_MESSAGE]);
  assertEqual((await speechStatus({ synth: null })).available, false);
});

test('ajustes: la velocidad se recuerda, viaja en el backup y se valida al importar', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assertEqual(DEFAULTS.speechRate, 1);
  saveSettings({ speechRate: 0.5 }, store);
  assertEqual(getSettings(store).speechRate, 0.5);
  assertEqual(exportableSettings(store).speechRate, 0.5);
  applyImportedSettings({ speechRate: 0.75 }, store);
  assertEqual(getSettings(store).speechRate, 0.75);
  applyImportedSettings({ speechRate: 3 }, store);
  assertEqual(getSettings(store).speechRate, 0.75, 'valor inválido ignorado:');
});

// --- Sonidos ---
test('sonidos: la lista tiene los 15 sonidos del anexo', () => {
  assertEqual(P.SOUNDS, ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż', 'sz', 'cz', 'rz', 'dz', 'dź', 'dż']);
});

test('sonidos: cada sonido se enlaza con su apunte (category «sonidos», título = sonido); sin apunte → null', () => {
  const list = [
    { id: 'n1', type: 'note', pl: 'ś', category: 'Sonidos', explanation: 'x' },
    { id: 'n2', type: 'note', pl: 'sz', category: 'sonidos' },
    { id: 'n3', type: 'note', pl: 'ć', category: 'otra' },     // categoría distinta
    { id: 'n4', type: 'word', pl: 'ł', category: 'sonidos' },  // no es apunte
  ];
  const e = Object.fromEntries(P.soundEntries(list).map((x) => [x.sound, x.item?.id ?? null]));
  assertEqual([e['ś'], e.sz, e['ć'], e['ł'], e['ą']], ['n1', 'n2', null, null, null]);
  assertEqual(Object.keys(e).length, 15);
});

test('discriminación: solo con pares documentados; opciones = palabra + par; sin audio inventado', () => {
  const seed = (s = 3) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const words = [
    { id: 'w1', type: 'word', pl: 'łaska', data: { minimalPairs: ['laska'] } },
    { id: 'w2', type: 'word', pl: 'kot' },
    { id: 'w3', type: 'word', pl: 'kosz', data: { minimalPairs: ['kosz', ' ', 5, 'kos'] } }, // pares inválidos o iguales se ignoran
    { id: 'p1', type: 'phrase', pl: 'x', data: { minimalPairs: ['y'] } },
  ];
  const qs = P.buildDiscrimination(words, { rng: seed(), count: 10 });
  assertEqual(qs.map((q) => q.itemId).sort(), ['w1', 'w3']);
  for (const q of qs) {
    assertEqual(q.options.includes(q.answer), true);
    assertEqual(q.options.length, 2);
    assertEqual(q.audio, q.answer);
  }
  assertEqual(qs.find((q) => q.itemId === 'w3').options.sort(), ['kos', 'kosz']);
  assertEqual(P.buildDiscrimination(words, { count: 1 }).length, 1);
  assertEqual(P.buildDiscrimination([{ id: 'a', type: 'word', pl: 'a' }]), []);
});

test('sonidos: cada grabación declarada existe, es .m4a y los sonidos son válidos', async () => {
  const { SOUND_CLIPS, clipsFor } = await import('../js/services/sound-clips.js');
  assert(Object.keys(SOUND_CLIPS).every((k) => P.SOUNDS.includes(k)), 'sonido desconocido');
  assertEqual(clipsFor('ą').map((c) => c.url), ['audio/sonidos/maka.m4a', 'audio/sonidos/laka.m4a', 'audio/sonidos/waz.m4a']);
  assertEqual(clipsFor('sz'), []);
  if (typeof process === 'undefined') return;
  const { stat } = await import('node:fs/promises');
  for (const c of Object.values(SOUND_CLIPS).flat().map(([, , f]) => f)) {
    const size = (await stat(new URL(`../audio/sonidos/${c}.m4a`, import.meta.url))).size;
    assert(size > 5000 && size < 300000, `${c}: ${size} bytes`);
  }
});
