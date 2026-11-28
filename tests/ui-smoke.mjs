// Prueba de humo de la interfaz con un DOM simulado (herramienta opcional de desarrollo).
// Requiere dos paquetes instalados FUERA del proyecto (la app no los usa):
//   FAKE_IDB=<ruta>/fake-indexeddb/auto/index.mjs  JSDOM=<ruta>/jsdom/lib/api.js  node tests/ui-smoke.mjs
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

if (!process.env.FAKE_IDB || !process.env.JSDOM) {
  console.log('Omitida: define FAKE_IDB y JSDOM (ver comentario del archivo).');
  process.exit(0);
}
await import(pathToFileURL(process.env.FAKE_IDB).href);
const { JSDOM } = await import(pathToFileURL(process.env.JSDOM).href);

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;
for (const k of ['window', 'document', 'location', 'history', 'localStorage', 'sessionStorage', 'Node', 'FormData', 'Event', 'File']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? window : window[k], configurable: true, writable: true });
}
globalThis.addEventListener = window.addEventListener.bind(window);
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
window.scrollTo = () => {};

const { ctx } = await import('../js/app.js');
const { createDb } = await import('../js/data/db.js');
const { startRouter } = await import('../js/router.js');
const imp = await import('../js/services/importer.js');

ctx.db = await createDb('ui-smoke');
const view = document.getElementById('view');
const nav = document.getElementById('nav');
await startRouter({ view, nav });

let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log(`✗ ${msg}`); } else console.log(`✓ ${msg}`); };
const sleep = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const text = () => view.textContent;
const btn = (label, root = document) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.includes(label));
const visit = async (path) => { location.hash = `#${path}`; await sleep(120); };
const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };

// Datos de ejemplo
const seed = {
  format: 'polski-lab', schemaVersion: 1, source: 'chatgpt',
  items: [
    { id: 'word-kot', type: 'word', pl: 'kot', es: 'gato', category: 'animales', status: 'learning', data: { gender: 'masculino' } },
    { id: 'word-pies', type: 'word', pl: 'pies', es: 'perro', category: 'animales', status: 'learning' },
    { id: 'phrase-jak', type: 'phrase', pl: 'Jak się masz dzisiaj', es: '¿Cómo estás hoy?', category: 'saludos', status: 'learned', examples: [{ pl: 'Cześć! Jak się masz?', es: 'Hola' }] },
    { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', status: 'learning', data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz', on_ona_ono: 'ma' } } } },
    { id: 'gram-genero', type: 'grammar', pl: 'Género', explanation: 'Reglas del género.' },
    { id: 'word-woda', type: 'word', pl: 'woda', es: 'agua' },
    { id: 'ex-1', type: 'exercise', pl: 'Construir', data: { kind: 'order', prompt: 'Tengo un gato', answers: ['Mam kota'], words: ['kota', 'Mam'], targetItemIds: ['word-kot'] } },
  ],
};

await visit('/inicio');
check(text().includes('Empieza tu biblioteca'), 'Inicio vacío invita a importar');
check(nav.querySelectorAll('a').length === 5 && !nav.hidden, 'Barra inferior con 5 pestañas');

await imp.applyImport(ctx.db, await imp.analyzeImport(ctx.db, JSON.stringify(seed)));
await visit('/ajustes'); await visit('/inicio');
check(text().includes('Empezar sesión'), 'Inicio muestra "Empezar sesión"');

await visit('/biblioteca');
check(text().includes('7 elementos') && text().includes('Jak się masz dzisiaj'), 'Biblioteca lista los elementos');
type(view.querySelector('input[type=search]'), 'gato'); await sleep();
check(text().includes('1 elemento') && text().includes('kot'), 'Búsqueda por traducción');
type(view.querySelector('input[type=search]'), ''); await sleep();
sessionStorage.clear();

await visit('/biblioteca/item/verb-miec');
check(text().includes('masz') && text().includes('Presente'), 'Detalle muestra la conjugación');
btn('Aprendido', view).click(); await sleep(60);
check((await ctx.db.get('items', 'verb-miec')).status === 'learned', 'Cambiar estado a aprendido');
type(view.querySelector('textarea'), 'mi nota'); btn('Guardar notas', view).click(); await sleep(60);
check((await ctx.db.get('items', 'verb-miec')).notes === 'mi nota', 'Guardar notas personales');

await visit('/biblioteca/nuevo');
const form = view.querySelector('form');
form.querySelector('[name=pl]').value = 'chleb'; form.querySelector('[name=es]').value = 'pan';
form.querySelector('[name=gender]').value = 'masculino';
form.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(120);
const created = await ctx.db.get('items', 'word-chleb');
check(created?.es === 'pan' && created.source === 'manual' && created.data.gender === 'masculino', 'Alta manual de un elemento');
await visit('/biblioteca/nuevo');
view.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(80);
check(view.querySelector('.card.bad'), 'Formulario muestra errores de validación');

// Sesión completa: acierta, falla y usa fichas
await visit('/practicar');
check(text().includes('Sesión de estudio') && text().includes('Constructor de frases'), 'Practicar ofrece los 4 modos');
btn('Empezar', view).click(); await sleep(150);
check(location.hash.startsWith('#/sesion/') && nav.hidden, 'La sesión abre a pantalla completa (sin barra inferior)');
const sid = decodeURIComponent(location.hash.split('/')[2]);
let steps = 0; let wrongGiven = 0;
for (let guard = 0; guard < 40 && !text().includes('Sesión terminada'); guard++) {
  const session = await ctx.db.get('sessions', sid);
  const step = session.queue[session.index];
  const e = step.exercise;
  check(!/null|undefined|\[object/.test(text()), `Sin textos basura en el paso ${guard} (${step.step}/${e.kind})`);
  if (e.kind === 'learn') { btn('Entendido', view).click(); }
  else {
    const wrong = steps % 3 === 1; // falla uno de cada tres
    if (view.querySelector('.tokens')) {
      const words = wrong ? [...e.words].reverse() : e.answers[0].split(' ');
      const used = new Set();
      for (const w of words) {
        const tok = [...view.querySelectorAll('.tokens .token')].find((t) => t.textContent === w && !t.disabled && !used.has(t));
        tok.click(); used.add(tok);
      }
    } else view.querySelector('input.answer-input').value = wrong ? 'zzz' : e.answers[0].toLowerCase();
    btn('Comprobar', view).click(); await sleep(20);
    if (view.querySelector('.card.ok')) btn('Bien', view).click();
    else { wrongGiven++; btn('Continuar', view).click(); }
    steps++;
  }
  await sleep(80);
}
check(text().includes('Sesión terminada'), `Sesión completada (${steps} ejercicios, ${wrongGiven} fallos)`);
check((await ctx.db.count('mistakes')) >= wrongGiven && wrongGiven > 0, 'Los fallos quedan registrados como errores');
check((await ctx.db.getAll('sessions')).every((s) => s.finishedAt), 'La sesión queda cerrada');
btn('Terminar', view).click(); await sleep(100);

await visit('/errores');
check(text().includes('Por categoría') && text().includes('Historial'), 'Errores: resumen e historial');
await visit('/progreso');
check(text().includes('Últimos 7 días') && text().includes('Copia de seguridad'), 'Progreso renderiza estadísticas');
await visit('/exportar');
check(text().includes('Backup completo') && text().includes('CSV'), 'Exportar ofrece backup, JSON, CSV y Markdown');
await visit('/ajustes');
check(text().includes('Apariencia'), 'Ajustes renderiza');
check(text().includes('Versión') && text().includes('Buscar actualización'), 'Ajustes muestra versión y botón de actualización');
btn('Buscar actualización', view).click(); await sleep(60);
check(text().includes('no admite actualizaciones'), 'Buscar actualización sin Service Worker lo explica');

// Importación con vista previa y confirmación
await visit('/importar');
const extra = { format: 'polski-lab', schemaVersion: 1, items: [{ type: 'word', pl: 'chleb', es: 'pan (otro)', id: 'word-chleb' }, { type: 'word', pl: 'ser', es: 'queso', category: 'comida' }] };
type(view.querySelector('textarea'), JSON.stringify(extra));
btn('Validar', view).click(); await sleep(150);
check(text().includes('Vista previa') && text().includes('Conflictos'), 'Importar muestra vista previa con conflictos');
btn('Importar…', view).click(); await sleep(60);
check(document.querySelector('.overlay'), 'Pide confirmación antes de importar');
btn('Importar', document.querySelector('.overlay')).click(); await sleep(150);
check(text().includes('Importación completada'), 'Informe de resultados');
check((await ctx.db.get('items', 'word-chleb')).es === 'pan' && await ctx.db.get('items', 'word-ser'), 'Conserva lo existente y añade lo nuevo');
type(view.querySelector('textarea') ?? document.createElement('textarea'), '');
await visit('/importar');
type(view.querySelector('textarea'), '{roto'); btn('Validar', view).click(); await sleep(100);
check(view.querySelector('.card.bad')?.textContent.includes('JSON válido'), 'Error claro con JSON inválido');

console.log(failures ? `\n${failures} comprobaciones fallidas` : '\nTodas las comprobaciones de interfaz pasaron');
process.exit(failures ? 1 : 0);
