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
const visit = async (path) => {
  location.hash = `#${path}`; await sleep(120);
  // Ninguna pantalla debe mostrar "null", "undefined" ni "[object …]" (típico de pasar null a Element.append).
  if (/null|undefined|\[object/.test(view.textContent)) { failures++; console.log(`✗ Texto basura en ${path}: ${view.textContent.match(/.{0,30}(null|undefined|\[object).{0,20}/)?.[0]}`); }
};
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
btn('Importar directamente', view).click(); await sleep(60);
check(document.querySelector('.overlay'), 'Pide confirmación antes de importar');
btn('Importar', document.querySelector('.overlay')).click(); await sleep(150);
check(text().includes('Importación completada'), 'Informe de resultados');
check((await ctx.db.get('items', 'word-chleb')).es === 'pan' && await ctx.db.get('items', 'word-ser'), 'Conserva lo existente y añade lo nuevo');
type(view.querySelector('textarea') ?? document.createElement('textarea'), '');
await visit('/importar');
type(view.querySelector('textarea'), '{roto'); btn('Validar', view).click(); await sleep(100);
check(view.querySelector('.card.bad')?.textContent.includes('JSON válido'), 'Error claro con JSON inválido');

// --- Etapa 1: bandeja, búsqueda, favoritos, historial y backups ---
await visit('/importar');
type(view.querySelector('textarea'), 'jabłko = manzana\nchleb = pan otra vez\nMam kota. = Tengo un gato.');
btn('Validar', view).click(); await sleep(150);
check(text().includes('Vista previa') && text().includes('Enviar a la bandeja'), 'Importar ofrece enviar a la bandeja (líneas «polaco = español»)');
btn('Enviar a la bandeja', view).click(); await sleep(150);
check(text().includes('Enviado a la bandeja'), 'Informe de envío a la bandeja');
const itemsBefore = await ctx.db.count('items');
await visit('/bandeja');
check(text().includes('jabłko') && text().includes('Mam kota.') && text().includes('Conflicto'), 'Bandeja lista lo pendiente y marca el conflicto');
check((await ctx.db.count('items')) === itemsBefore, 'La bandeja no toca la biblioteca');
view.querySelector('input[aria-label="Seleccionar todo"]').click(); await sleep(60);
btn('Aprobar seleccionados', view).click(); await sleep(150);
check(await ctx.db.get('items', 'word-jablko') && await ctx.db.get('items', 'phrase-mam-kota'), 'Aprobar añade a la biblioteca');
check((await ctx.db.get('items', 'word-chleb')).es === 'pan', 'Un conflicto sin decidir no sobrescribe nada');
check(text().includes('Conflicto') && text().includes('sin decidir') === false, 'El conflicto sigue pendiente en la bandeja');
await visit('/inicio');
check(text().includes('por revisar'), 'Inicio avisa de lo pendiente en la bandeja');

await visit('/buscar');
type(view.querySelector('input[type=search]'), 'JABLKO'); await sleep(100);
check(text().includes('jabłko'), 'Búsqueda global sin distinguir diacríticos');
type(view.querySelector('input[type=search]'), 'zzzz'); await sleep(100);
check(text().includes('Sin resultados'), 'Búsqueda sin resultados');

await visit('/biblioteca/item/word-kot');
btn('☆', view).click(); await sleep(80);
check((await ctx.db.get('items', 'word-kot')).favorite === true, 'Marcar favorito');
await visit('/biblioteca');
check(text().includes('★ kot'), 'Biblioteca muestra la estrella');

await visit('/biblioteca/editar/word-kot');
view.querySelector('form [name=es]').value = 'gato doméstico';
view.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(150);
await visit('/biblioteca/item/word-kot');
check(text().includes('Versiones anteriores (1)'), 'Editar deja una versión anterior en el detalle');
await visit('/historial');
check(text().includes('Editado') && text().includes('Restaurar'), 'Historial de cambios lista versiones');

await visit('/exportar');
check(text().includes('diario'), 'Exportar describe el backup con diario y versiones');
await visit('/ajustes');
check(text().includes('Copias de seguridad') && text().includes('Verificar un backup') && text().includes('Aún no has generado'), 'Ajustes: copias de seguridad');

// --- Etapa 2: pronunciación ---
await ctx.db.put('items', { id: 'word-dziekuje', type: 'word', pl: 'Dziękuję', es: 'Gracias', status: 'learning',
  pronunciation_available: true, pronunciation_language: 'es', pronunciation_approx_es: 'yen-KU-ye', pronunciation_ipa: '/d͡ʑɛŋˈku.jɛ/',
  syllable_breakdown: ['dzię', 'ku', 'ję'], stressed_syllable: 2, data: { minimalPairs: ['dziekuje'] } });
await ctx.db.put('items', { id: 'word-laska', type: 'word', pl: 'łaska', es: 'gracia', data: { minimalPairs: ['laska'] } });
await ctx.db.put('items', { id: 'note-s', type: 'note', pl: 'ś', category: 'sonidos', explanation: 'Texto de prueba del sonido.', examples: [{ pl: 'środa', es: 'miércoles' }] });
await visit('/biblioteca/item/word-dziekuje');
check(text().includes('Se pronuncia (aprox.)') && text().includes('yen-KU-ye') && text().includes('2.ª (ku)'), 'Detalle muestra la pronunciación aproximada y la sílaba tónica');
check(text().includes('no una transcripción fonética exacta'), 'La aproximación se presenta como ayuda, no como transcripción exacta');
await sleep(300);
check(text().includes('Sin audio en este dispositivo') && !view.querySelector('.player .seg'), 'Sin voz polaca el reproductor lo dice en vez de fingir audio');
// Sintetizador simulado con voz polaca
const spoken = []; let cancelled = 0;
globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
Object.defineProperty(globalThis, 'speechSynthesis', { configurable: true, value: {
  getVoices: () => [{ lang: 'pl-PL', voiceURI: 'pl', localService: true, name: 'Zosia' }],
  addEventListener() {}, removeEventListener() {}, cancel() { cancelled++; }, speak(u) { spoken.push(u); } } });
await visit('/inicio'); await visit('/biblioteca/item/word-dziekuje'); await sleep(200);
check([...view.querySelectorAll('.player .seg button')].map((b) => b.textContent).join('|') === '0,5×|0,75×|1×', 'Reproductor con 3 velocidades (0,5× · 0,75× · 1×)');
btn('0,5×', view).click();
check(JSON.parse(localStorage.getItem('polski-lab:settings')).speechRate === 0.5, 'La velocidad elegida se recuerda');
btn('Escuchar', view).click(); await sleep(60);
check(spoken.length === 1 && spoken[0].rate === 0.5 && spoken[0].lang === 'pl-PL' && spoken[0].text === 'Dziękuję' && !('pitch' in spoken[0]), 'Escuchar usa pl-PL a 0,5× sin tocar el tono');
btn('Escuchar', view).click(); await sleep(60);
check(spoken.length === 2, 'Escuchar de nuevo repite');
view.querySelector('[aria-label="Detener"]').click();
check(cancelled >= 3, 'Detener cancela la reproducción');
await visit('/inicio'); await visit('/biblioteca/item/word-dziekuje'); await sleep(200);
check([...view.querySelectorAll('.player .seg button')].find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent === '0,5×', 'Al volver se mantiene la velocidad');
await visit('/biblioteca/item/word-kot');
check(!text().includes('Se pronuncia'), 'Sin datos de pronunciación no se muestra ni se inventa nada');

await visit('/biblioteca/editar/word-kot');
const f2 = view.querySelector('form');
f2.querySelector('[name=pron_approx]').value = 'kot'; f2.querySelector('[name=pron_syl]').value = 'kot'; f2.querySelector('[name=pron_stress]').value = '1';
f2.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(150);
const kot = await ctx.db.get('items', 'word-kot');
check(kot.pronunciation_approx_es === 'kot' && kot.syllable_breakdown[0] === 'kot' && kot.stressed_syllable === 1 && kot.pronunciation_language === 'es' && kot.pronunciation_available === true, 'El formulario guarda la pronunciación');
await visit('/biblioteca/editar/word-kot');
const f3 = view.querySelector('form');
f3.querySelector('[name=pron_approx]').value = ''; f3.querySelector('[name=pron_syl]').value = ''; f3.querySelector('[name=pron_stress]').value = '';
f3.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(150);
const kot2 = await ctx.db.get('items', 'word-kot');
check(!kot2.pronunciation_approx_es && !kot2.syllable_breakdown && !kot2.pronunciation_available, 'Vaciar los campos los quita');

await visit('/practicar');
check(text().includes('Sonidos polacos'), 'Practicar ofrece el entrenamiento de sonidos');
await visit('/sonidos');
check(view.querySelectorAll('.cat-grid a').length === 15, 'Lista de los 15 sonidos');
check(text().includes('1 de 15 sonidos tienen contenido'), 'Indica cuántos sonidos tienen contenido');
await visit('/sonidos/' + encodeURIComponent('ś'));
check(text().includes('Texto de prueba del sonido.') && text().includes('środa'), 'Detalle de un sonido con su contenido');
await visit('/sonidos/' + encodeURIComponent('ą'));
check(text().includes('Aún no hay contenido'), 'Un sonido sin contenido lo dice');
await visit('/sonidos');
btn('Empezar', view).click(); await sleep(120);
check(location.hash === '#/sonidos/escuchar' && view.querySelectorAll('.listen-options button').length === 2, 'Escuchar y elegir presenta dos opciones');
for (let n = 0; n < 12 && !text().includes('Terminado'); n++) {
  // La respuesta correcta lleva diacríticos (Dziękuję, łaska): se elige la otra a propósito.
  const wrongBtn = [...view.querySelectorAll('.listen-options button')].find((b) => ['dziekuje', 'laska'].includes(b.textContent));
  wrongBtn.click(); await sleep(60);
  btn('Siguiente', view).click(); await sleep(40);
}
check(text().includes('Terminado'), 'Termina la ronda de escucha');
const before = (await ctx.db.getAll('mistakes')).filter((m) => m.category === 'comprension').length;
check(before >= 1, 'Los fallos de escucha quedan como errores de comprensión');

// Integración con ejercicios: escuchar antes/después de responder y comparar con la aproximación escrita
const t0 = new Date().toISOString();
await ctx.db.put('sessions', { id: 'ses-pron', mode: 'study', startedAt: t0, updatedAt: t0, index: 0, results: [], queue: [
  { step: 'review', exercise: { kind: 'translate', itemId: 'word-dziekuje', direction: 'pl-es', lang: 'es', prompt: 'Dziękuję', speak: 'Dziękuję', answers: ['Gracias'], defaultCategory: 'vocabulario' } },
  { step: 'review', exercise: { kind: 'translate', itemId: 'word-dziekuje', direction: 'es-pl', lang: 'pl', prompt: 'Gracias', answers: ['Dziękuję'], defaultCategory: 'vocabulario' } },
  { step: 'new', exercise: { kind: 'learn', itemId: 'word-dziekuje', lang: 'pl', prompt: 'Dziękuję', answers: ['Dziękuję'] } },
] });
await visit('/sesion/ses-pron');
check(view.querySelector('.prompt [aria-label^="Escuchar"]'), 'Se puede escuchar la palabra polaca antes de responder (pl→es)');
check(!view.querySelector('.player'), 'No se muestra el reproductor completo antes de responder');
view.querySelector('input.answer-input').value = 'gracias'; btn('Comprobar', view).click(); await sleep(80);
check(view.querySelector('.card.ok .player'), 'Tras responder se puede escuchar (con velocidades) la palabra polaca');
btn('Bien', view).click(); await sleep(120);
check(!view.querySelector('.player') && !text().includes('Se pronuncia'), 'En es→pl no se revela el audio ni la pronunciación antes de responder');
view.querySelector('input.answer-input').value = 'dziekuje'; btn('Comprobar', view).click(); await sleep(80);
check(view.querySelector('.card.ok .player') && text().includes('yen-KU-ye') && text().includes('2.ª (ku)'), 'Tras responder en es→pl: audio y aproximación escrita para compararlos');
check(text().includes('Se escribe: Dziękuję'), 'Se muestra la escritura correcta con diacríticos');
btn('Bien', view).click(); await sleep(120);
check(view.querySelector('.player') && text().includes('yen-KU-ye'), 'La tarjeta de contenido nuevo muestra reproductor y pronunciación');

// --- Etapa 3: dominio, errores enriquecidos y transformaciones ---
await visit('/inicio'); await visit('/biblioteca/item/word-kot');
check(text().includes('Dominio') && text().includes('Cómo se calcula'), 'Detalle muestra el dominio del elemento y cómo se calcula');
check(/Nuevo|Olvidado|En aprendizaje|Consolidando|Dominado/.test(text()) && text().includes('Aciertos'), 'El dominio muestra nivel y conteos reales');
await visit('/biblioteca/item/gram-genero');
check(!text().includes('Cómo se calcula'), 'La gramática no tiene dominio (no se repasa)');

await ctx.db.put('mistakes', { id: 'e-viejo', itemId: 'word-kot', category: 'genero', userAnswer: 'kota', expected: 'kot', at: new Date(Date.now() - 86400000).toISOString(), detection: 'rule' });
await ctx.db.put('mistakes', { id: 'e-sup', itemId: 'word-pies', category: 'numero', userAnswer: 'x', expected: 'pies', at: new Date(Date.now() - 5 * 86400000).toISOString(), resolved: true, overcomeAt: new Date().toISOString() });
await visit('/inicio'); await visit('/errores');
check(text().includes('Temas débiles') && text().includes('Evolución') && text().includes('No verifica gramática compleja'), 'Errores: temas débiles, evolución y aviso de alcance');
const det = [...view.querySelectorAll('li.card')].find((li) => li.textContent.includes('Tu respuesta: kota · kot')).querySelector('details');
check(det.textContent.includes('Detectado: Regla simple'), 'El error muestra cómo se detectó');
const ta = det.querySelector('textarea'); ta.value = 'Mi explicación de prueba';
btn('Guardar explicación', det).click(); await sleep(80);
check((await ctx.db.get('mistakes', 'e-viejo')).explanation === 'Mi explicación de prueba', 'Se guarda la explicación de un error');
btn('Superados', view).click(); await sleep(40);
check(text().includes('pies') && text().includes('superado'), 'Pestaña de errores superados');
btn('Activos', view).click(); await sleep(40);
check(!text().includes('Tu respuesta: x'), 'Los superados no aparecen entre los activos');

await ctx.db.put('items', { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', status: 'learned', data: { infinitive: 'mieć', conjugation: { present: { ja: 'mam', ty: 'masz', on_ona_ono: 'ma' }, past: { ja: 'miałem/miałam', ty: 'miałeś/miałaś' } } } });
await ctx.db.put('items', { id: 'word-kot', type: 'word', pl: 'kot', es: 'gato', status: 'learned', category: 'animales', data: { plural: 'koty' } });
await visit('/practicar');
check(text().includes('Transformar frases'), 'Practicar ofrece Transformar frases');
btn('Transformar frases', view); // título
const startBtns = [...view.querySelectorAll('.card')].find((c) => c.querySelector('h2')?.textContent === 'Transformar frases').querySelector('button');
startBtns.click(); await sleep(150);
check(location.hash.startsWith('#/sesion/'), 'Se abre una sesión de transformación');
const tsid = decodeURIComponent(location.hash.split('/')[2]);
let tsession = await ctx.db.get('sessions', tsid);
const t1 = tsession.queue[0].exercise;
check(text().includes(t1.prompt) && tsession.queue[0].step === 'transform', 'Muestra el enunciado de la transformación');
view.querySelector('input.answer-input').value = t1.answers[0]; btn('Comprobar', view).click(); await sleep(80);
check(view.querySelector('.card.ok'), 'Una transformación correcta se acepta');
btn('Bien', view).click(); await sleep(120);
const t2 = (await ctx.db.get('sessions', tsid)).queue[1]?.exercise;
if (t2) {
  view.querySelector('input.answer-input').value = 'zzzz'; btn('Comprobar', view).click(); await sleep(80);
  btn('Continuar', view).click(); await sleep(120);
  const last = (await ctx.db.getAll('mistakes')).filter((m) => m.exerciseKind === 'fill').pop();
  check(last && ['conjugacion', 'numero'].includes(last.category) && last.detection === 'expected', 'El fallo guarda categoría, tipo de ejercicio y detección');
}

// --- Etapa 4: diario y supervivencia ---
await visit('/practicar');
check(text().includes('Diario en polaco') && text().includes('Supervivencia en Polonia'), 'Practicar ofrece diario y supervivencia');
await visit('/diario');
check(text().includes('Aún no has escrito nada') && text().includes('nunca se corrige ni se reemplaza'), 'Diario vacío invita a escribir y promete conservar el original');
await visit('/diario/nuevo');
const ta4 = view.querySelector('textarea');
check(text().includes('Escribe de 3 a 5 frases'), 'Orienta sobre las 3 a 5 frases');
ta4.value = 'Dzisiaj mam kot. Kot jest maly.'; ta4.dispatchEvent(new Event('input', { bubbles: true }));
check(text().includes('2 frases. Recomendado'), 'Cuenta las frases mientras se escribe');
btn('Guardar', view).click(); await sleep(150);
check(location.hash.startsWith('#/diario/diario-') && text().includes('Dzisiaj mam kot. Kot jest maly.'), 'Guarda la entrada y la muestra tal cual');
const entryId = decodeURIComponent(location.hash.split('/')[2]);
check(text().includes('Añadir versión corregida') && !text().includes('Corregida'), 'Sin corrección todavía');
view.querySelector('textarea[aria-label="Versión corregida"]').value = 'Dzisiaj mam kota. Kot jest mały.';
btn('Guardar versión corregida', view).click(); await sleep(150);
const saved4 = await ctx.db.get('journal', entryId);
check(saved4.corrected === 'Dzisiaj mam kota. Kot jest mały.' && saved4.original === 'Dzisiaj mam kot. Kot jest maly.', 'La corrección se guarda aparte y el original no cambia');
check(view.querySelectorAll('.compare .card').length === 2, 'Se comparan original y corregida');
const mark = [...view.querySelectorAll('details')].find((d) => d.textContent.includes('Marcar un error'));
mark.querySelector('input[aria-label="Lo que escribiste"]').value = 'kot'; mark.querySelector('input[aria-label="Cómo debería ser"]').value = 'kota';
mark.querySelector('textarea').value = 'Acusativo.';
[...mark.querySelectorAll('.chip')].find((b) => b.textContent === 'Casos gramaticales').click();
btn('Añadir error', mark).click(); await sleep(150);
const jm = (await ctx.db.getAll('mistakes')).find((m) => m.journalId === entryId);
check(jm && jm.category === 'casos' && jm.detection === 'user' && jm.userAnswer === 'kot', 'Marcar un error lo registra en Errores con su categoría');
check(text().includes('Errores marcados (1)') && text().includes('Acusativo.'), 'La entrada muestra el error y la explicación');
await visit('/diario');
check(text().includes('Dzisiaj mam kot') && text().includes('Corregida') && text().includes('1 error'), 'El listado muestra la entrada con sus marcas');
await visit('/errores');
check(text().includes('Del diario'), 'Errores enlaza con el diario');
await visit('/buscar');
type(view.querySelector('input[type=search]'), 'MALY'); await sleep(100);
check(text().includes('Diario (1)'), 'La búsqueda global encuentra entradas del diario');
await visit('/exportar');
check(text().includes('Diario personal') && text().includes('Diario (Markdown)'), 'Exportar ofrece el diario');
await visit('/diario/' + encodeURIComponent(entryId));
btn('Eliminar entrada', view).click(); await sleep(60);
check(document.querySelector('.overlay'), 'Eliminar pide confirmación');
btn('Eliminar', document.querySelector('.overlay')).click(); await sleep(150);
check(!(await ctx.db.get('journal', entryId)) && (await ctx.db.getAll('mistakes')).some((m) => m.journalId === entryId), 'Se elimina la entrada y se conservan sus errores');

const packText = (await import('node:fs')).readFileSync(new URL('../docs/packs/supervivencia-a1.json', import.meta.url), 'utf8');
globalThis.fetch = async (u) => (String(u).includes('supervivencia-a1') ? { ok: true, text: async () => packText } : { ok: false });
await visit('/supervivencia');
check(view.querySelectorAll('.list li').length === 9 && text().includes('Supermercado') && text().includes('Conversaciones cotidianas'), 'Supervivencia lista las 9 categorías');
check(text().includes('borrador redactado sin revisión'), 'Avisa de que el paquete de ejemplo es un borrador');
btn('Enviar el paquete de ejemplo', view).click(); await sleep(400);
check(location.hash === '#/bandeja' && text().includes('por revisar'), 'El paquete va a la bandeja');
check(!(await ctx.db.get('items', 'sit-supermercado')), 'Nada entra en la biblioteca sin aprobar');
const pend = await (await import('../js/services/inbox.js')).listInbox(ctx.db);
const aprobar = await (await import('../js/services/inbox.js')).approveEntries(ctx.db, pend.filter((p) => !['word-kot', 'word-pies'].includes(p.item.id)).map((p) => p.id));
check(aprobar.approved > 60, `Se aprueba el paquete (${aprobar.approved} elementos)`);
await visit('/supervivencia');
check(text().includes('1 situación'), 'Cada categoría muestra su situación');
await visit('/supervivencia/c/' + encodeURIComponent('Supermercado'));
check(text().includes('W supermarkecie') && text().includes('Borrador') && text().includes('A1'), 'Lista de situaciones con nivel y marca de borrador');
await visit('/supervivencia/s/sit-supermercado');
check(text().includes('Borrador sin revisar') && text().includes('Contexto') && text().includes('Expresiones frecuentes') && text().includes('Poproszę chleb.'), 'Detalle: aviso de borrador, contexto y expresiones');
check(text().includes('Vocabulario relacionado') && text().includes('Diálogo: Przy kasie') && text().includes('Kasjer'), 'Detalle: vocabulario y diálogo');
check(text().includes('Ejemplos') && text().includes('Poproszę wodę.'), 'Detalle: ejemplos');
check(text().includes('Faltan en tu biblioteca'), 'Avisa de los elementos de la situación que no están en la biblioteca (duplicados sin aprobar)');
btn('Practicar (', view).click(); await sleep(200);
check(location.hash.startsWith('#/sesion/'), 'Practicar la situación abre una sesión');
const sitSession = await ctx.db.get('sessions', decodeURIComponent(location.hash.split('/')[2]));
check(sitSession.mode === 'situation' && sitSession.situationId === 'sit-supermercado' && sitSession.queue.length >= 5, 'La sesión es de la situación y trae vocabulario y ejercicios');
await visit('/inicio');
check(text().includes('Retomar: Práctica de una situación'), 'Inicio permite retomar la práctica de una situación');
await visit('/supervivencia/s/sit-supermercado');
btn('Ya lo revisé', view).click(); await sleep(60);
btn('Sí, ya lo revisé', document.querySelector('.overlay')).click(); await sleep(250);
check(!(await ctx.db.get('items', 'sit-supermercado')).tags.includes('borrador-sin-revisar') && (await ctx.db.get('items', 'vocab-mleko')).tags.includes('borrador-sin-revisar'), 'Marcar como revisado quita el borrador solo de la situación');

// --- Etapa 5: mapa, objetivos e informe ---
await visit('/progreso');
check(text().includes('Mapa de conocimientos') && text().includes('Objetivos semanales') && text().includes('Informe para ChatGPT'), 'Progreso enlaza el mapa, los objetivos y el informe');
await visit('/mapa');
check(text().includes('no tu nivel real de polaco'), 'El mapa aclara que mide la práctica, no el nivel real');
check([...view.querySelectorAll('.list li .title')].map((t) => t.textContent).join('|') === 'Vocabulario|Pronombres|Verbos|Conjugaciones|Género|Casos gramaticales|Construcción de frases|Comprensión', 'El mapa lista las 8 categorías');
check(/\d+ de \d+ dominados/.test(text()) && /Sin datos suficientes/.test(text()), 'Los indicadores llevan su base y avisan si no hay datos suficientes');
await visit('/mapa/vocabulario');
check(text().includes('Resultados') && text().includes('Conocimientos') && text().includes('Errores') && text().includes('Evolución (6 semanas)') && text().includes('Próximos ejercicios'), 'Detalle de categoría: resultados, conocimientos, errores, evolución y próximos ejercicios');
await visit('/mapa/genero');
check(text().includes('Ningún ejercicio mide esto directamente'), 'Género y casos explican que solo cuentan los errores marcados');
await visit('/mapa/comprension');
check(text().includes('Escuchar y elegir') && text().includes('comprensión') === false, 'Comprensión recomienda escuchar y elegir');

await visit('/objetivos');
check(text().includes('No hay castigos'), 'Objetivos: sin castigos');
const gf = view.querySelector('form');
gf.querySelector('[name=sessionsPerWeek]').value = '3'; gf.querySelector('[name=minutesPerSession]').value = '10'; gf.querySelector('[name=writingEntries]').value = '1';
[...gf.querySelectorAll('.chip')].find((b) => b.textContent === 'Conjugaciones').click();
gf.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true })); await sleep(120);
const goalsSaved = JSON.parse(localStorage.getItem('polski-lab:settings')).goals;
check(goalsSaved.sessionsPerWeek === 3 && goalsSaved.minutesPerSession === 10 && goalsSaved.writingEntries === 1 && goalsSaved.reinforceTopics[0] === 'conjugaciones', 'Se guardan los objetivos');
await visit('/inicio');
check(text().includes('Esta semana') && text().includes('Sesiones') && text().includes('Reforzar: Conjugaciones') && text().includes('nada se pierde'), 'Inicio muestra el avance de la semana con tono amable');
check(view.querySelectorAll('.goal [role=progressbar]').length >= 3, 'Barras de avance');

await visit('/ajustes');
const lvl = [...view.querySelectorAll('select')].find((sel) => [...sel.options].some((o) => o.value === 'C2'));
lvl.value = 'A2'; lvl.dispatchEvent(new Event('change', { bubbles: true }));
check(JSON.parse(localStorage.getItem('polski-lab:settings')).declaredLevel === 'A2' && text().includes('no estima ni verifica niveles'), 'Ajustes: nivel declarado por la persona');
await visit('/informe');
const ctxText = view.querySelector('textarea').value;
check(ctxText.startsWith('Contexto de mis clases de polaco') && ctxText.includes('Nivel declarado: A2') && ctxText.includes('Continúa mis clases desde aquí'), 'El informe genera el resumen para ChatGPT con el nivel declarado');
check(!ctxText.includes('Dzisiaj mam kot') , 'El texto del diario no se incluye');
check(text().includes('Descargar Markdown') && text().includes('Descargar JSON') && text().includes('Copiar resumen'), 'El informe ofrece copiar, Markdown y JSON');
await visit('/exportar');
check(text().includes('Informe de aprendizaje') && text().includes('no se puede restaurar'), 'Exportar enlaza el informe (que no es un backup)');

console.log(failures ? `\n${failures} comprobaciones fallidas` : '\nTodas las comprobaciones de interfaz pasaron');
process.exit(failures ? 1 : 0);
