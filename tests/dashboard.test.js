// Dashboard de Inicio: saludo, nombre, resumen de dominio y recomendación de la siguiente práctica.
import { test, assert, assertEqual } from './runner.js';
import { greeting, masterySummary, recommendNext, topMistakeCategories } from '../js/services/dashboard.js';
import { cleanName, getSettings, saveSettings, exportableSettings, applyImportedSettings, DEFAULTS, EXPORTABLE_KEYS } from '../js/services/settings.js';

const at = (h, m = 0) => new Date(2026, 11, 1, h, m);
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('saludo: según la hora local (días 5–11, tardes 12–20, noches 21–4)', () => {
  assertEqual([greeting(at(4, 59)), greeting(at(5)), greeting(at(11, 59)), greeting(at(12)), greeting(at(20, 59)), greeting(at(21)), greeting(at(0))],
    ['Buenas noches', 'Buenos días', 'Buenos días', 'Buenas tardes', 'Buenas tardes', 'Buenas noches', 'Buenas noches']);
});

test('saludo: con nombre si lo hay (limpio) y sin él si está vacío', () => {
  assertEqual(greeting(at(9), '  Francisco  '), 'Buenos días, Francisco');
  assertEqual(greeting(at(15), 'Ana   María'), 'Buenas tardes, Ana María');
  assertEqual([greeting(at(9), ''), greeting(at(9), '   '), greeting(at(9), null), greeting(at(9))], Array(4).fill('Buenos días'));
});

test('nombre: se limpia (espacios, caracteres de control, máx. 40) y es texto, nunca HTML', () => {
  assertEqual(cleanName('  Ola\u0000\u0007\n  Kowalska '), 'Ola Kowalska');
  assertEqual(cleanName('x'.repeat(60)).length, 40);
  assertEqual(cleanName(undefined), '');
  assertEqual(cleanName('<b>Ola</b>'), '<b>Ola</b>', 'no se interpreta: la interfaz lo inserta como texto');
});

test('nombre: se guarda en el dispositivo y NO viaja en backups ni se aplica desde un archivo', () => {
  const st = mem();
  assertEqual(DEFAULTS.name, '');
  saveSettings({ name: 'Francisco' }, st);
  assertEqual(getSettings(st).name, 'Francisco');
  assert(!EXPORTABLE_KEYS.includes('name') && !('name' in exportableSettings(st)), 'no se exporta');
  applyImportedSettings({ name: 'Intruso', theme: 'dark' }, st);
  assertEqual([getSettings(st).name, getSettings(st).theme], ['Francisco', 'dark'], 'un archivo no cambia el nombre:');
});

const item = (id, type, extra = {}) => ({ id, type, pl: id, es: id, status: 'learning', ...extra });
const hist = (...r) => r.map((result, i) => ({ at: `2026-11-${10 + i}T10:00:00.000Z`, result }));

test('progreso: cuenta elementos repasables dominados, en aprendizaje y sin empezar (la gramática no cuenta)', () => {
  const items = [item('a', 'word'), item('b', 'word'), item('c', 'verb'), item('d', 'phrase'), item('g', 'grammar'), item('s', 'situation', { es: undefined })];
  const reviews = [
    { itemId: 'a', intervalDays: 30, history: hist('good', 'good', 'good') },   // dominado
    { itemId: 'b', intervalDays: 1, history: hist('again') },                    // olvidado → en aprendizaje
  ];
  assertEqual(masterySummary(items, reviews), { total: 4, mastered: 1, inProgress: 1, notStarted: 2 });
  assertEqual(masterySummary([], []), { total: 0, mastered: 0, inProgress: 0, notStarted: 0 });
});

const stats = (over = {}) => ({ unresolvedMistakes: 0, dueNow: 0, ...over });
const base = { unfinished: null, stats: stats(), items: [], settings: { newItemsPerSession: 3 } };

test('recomendación: sesión a medias → errores → repasos → contenido nuevo → frases → vacío (en ese orden)', () => {
  const unfinished = { index: 2, queue: [1, 2, 3, 4] };
  const all = { ...base, unfinished, stats: stats({ unresolvedMistakes: 2, dueNow: 5 }), items: [item('p', 'word', { status: 'pending' }), item('f', 'phrase')] };
  assertEqual(recommendNext(all).kind, 'resume');
  assertEqual(recommendNext(all).detail, 'Vas por 2 de 4.');
  const errors = recommendNext({ ...all, unfinished: null });
  assertEqual([errors.kind, errors.mode, errors.detail], ['errors', 'errors', '2 errores sin resolver.']);
  assertEqual(recommendNext({ ...all, unfinished: null, stats: stats({ unresolvedMistakes: 1, dueNow: 5 }) }).detail, '1 error sin resolver.');
  const due = recommendNext({ ...all, unfinished: null, stats: stats({ dueNow: 5 }) });
  assertEqual([due.kind, due.mode, due.title], ['study', 'study', 'Repaso del día']);
  assert(due.detail.includes('5 elementos') && due.detail.includes('10–15 minutos'));
  assertEqual(recommendNext({ ...all, unfinished: null, stats: stats({ dueNow: 1 }) }).detail.startsWith('1 elemento '), true);
  const fresh = recommendNext({ ...all, unfinished: null, stats: stats() });
  assertEqual([fresh.kind, fresh.mode, fresh.newCount], ['new', 'study', 1], 'solo hay 1 pendiente: no se piden 3');
  const sentences = recommendNext({ ...base, items: [item('f', 'phrase')] });
  assertEqual([sentences.kind, sentences.mode], ['sentences', 'sentences']);
  assertEqual(recommendNext(base).kind, 'empty');
});

test('recomendación: el contenido nuevo respeta el ajuste (0 = nunca) y los pendientes no repasables no cuentan', () => {
  const pending = [item('p1', 'word', { status: 'pending' }), item('p2', 'word', { status: 'pending' }), item('p3', 'word', { status: 'pending' }), item('p4', 'word', { status: 'pending' })];
  assertEqual(recommendNext({ ...base, items: pending, settings: { newItemsPerSession: 2 } }).newCount, 2);
  assertEqual(recommendNext({ ...base, items: pending, settings: { newItemsPerSession: 0 } }).kind, 'empty');
  assertEqual(recommendNext({ ...base, items: [item('g', 'grammar', { status: 'pending' })] }).kind, 'empty');
});

test('errores: las categorías con más pendientes, de mayor a menor', () => {
  assertEqual(topMistakeCategories({ genero: 1, casos: 4, orden: 0, numero: 2 }), ['casos', 'numero']);
  assertEqual(topMistakeCategories({ genero: 1, casos: 4, numero: 2 }, 3), ['casos', 'numero', 'genero']);
  assertEqual(topMistakeCategories({ genero: 0 }), []);
});
