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
  if (view.querySelectorAll('.btn-cta').length > 1) { failures++; console.log(`✗ Más de un botón coral en ${path}`); }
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
check(view.querySelector('.hero .btn-cta')?.textContent === 'Importar aprendizaje' && view.querySelectorAll('.btn-cta').length === 1, 'Primer uso: el botón coral es importar aprendizaje');
check(nav.querySelectorAll('.nav-inner a').length === 5 && !nav.hidden, 'Barra inferior con 5 pestañas');
check(nav.querySelector('.nav-brand')?.textContent.includes('Polski Lab') && nav.querySelectorAll('.nav-extra a').length === 7, 'La navegación incluye la marca y los accesos secundarios (visibles en escritorio)');
check([...nav.querySelectorAll('.nav-inner a')].every((a) => a.querySelector('svg') && a.querySelector('span').textContent.length > 2), 'Cada pestaña lleva icono y etiqueta');
check(view.querySelector('h1 .brand .logo-mark') && view.querySelector('h1').textContent.includes('Polski Lab'), 'Inicio muestra la marca con el nombre');

await imp.applyImport(ctx.db, await imp.analyzeImport(ctx.db, JSON.stringify(seed)));
await visit('/ajustes'); await visit('/inicio');
check(text().includes('Empezar sesión'), 'Inicio muestra "Empezar sesión"');
// --- Rediseño, etapa 3: dashboard ---
check(/^(Buenos días|Buenas tardes|Buenas noches)$/.test(view.querySelector('.greet-title')?.textContent), 'Saludo según la hora (sin nombre todavía)');
check(view.querySelector('.greet .badge')?.textContent === 'Nivel A1', 'Muestra el nivel declarado');
check(view.querySelector('.hero')?.textContent.includes('Hoy toca') && view.querySelectorAll('.btn-cta').length === 1, 'Tarjeta principal con UN solo botón coral');
check(view.querySelectorAll('.stat').length === 2 && view.querySelector('.progress-card .ring') && view.querySelectorAll('.quick-grid .quick').length === 6, 'Tarjetas de repaso y errores, progreso con anillo y 6 accesos rápidos');
check(view.querySelector('.progress-card').textContent.includes('dominad') && !/%/.test(view.querySelector('.progress-card').textContent), 'El progreso se expresa en elementos dominados, sin porcentajes');
btn('Empezar sesión', view).click(); await sleep(250);
check(location.hash.startsWith('#/sesion/'), 'El botón coral empieza la sesión recomendada directamente');
for (const sx of await ctx.db.getAll('sessions')) if (!sx.finishedAt) await ctx.db.put('sessions', { ...sx, finishedAt: new Date().toISOString() });
await visit('/ajustes');
const nameIn = view.querySelector('input[name=name]');
check(nameIn && text().includes('no se incluye en los backups'), 'Ajustes tiene el campo «Tu nombre» y explica su privacidad');
nameIn.value = '  Francisco '; nameIn.dispatchEvent(new Event('input', { bubbles: true }));
check(JSON.parse(localStorage.getItem('polski-lab:settings')).name === 'Francisco', 'El nombre se guarda limpio');
await visit('/inicio');
check(/^(Buenos días|Buenas tardes|Buenas noches), Francisco$/.test(view.querySelector('.greet-title')?.textContent), 'El saludo incluye el nombre');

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

// Inicio: bloque «Hoy» con el reto y la sesión breve, sin sumar otro botón coral
await visit('/inicio');
check(text().includes('Reto del día') && text().includes('Sesión de 5 minutos') && view.querySelectorAll('.btn-cta').length === 1, 'Inicio: «Hoy» ofrece el reto del día y 5 minutos (un solo botón coral)');

check(view.querySelectorAll('.week-strip .wk-day').length === 7 && text().includes('Tu semana'), 'Inicio: «Tu semana» con los 7 días');

await visit('/conjugacion');
check(text().includes('Ronda rápida de 5') && view.querySelectorAll('.btn-cta').length <= 1, 'Conjugación ofrece la ronda rápida sin sumar otro botón coral');

// Sesión completa: acierta, falla y usa fichas
await visit('/practicar');
check(text().includes('Reto del día') && text().includes('Sesión de 5 minutos') && text().includes('Sesión de estudio') && text().includes('Constructor de frases'), 'Practicar ofrece el reto, la sesión breve y los demás modos');
// La sesión de estudio es la tarjeta con el botón coral.
view.querySelector('.card .btn-cta').click(); await sleep(150);
check(location.hash.startsWith('#/sesion/') && nav.hidden, 'La sesión abre a pantalla completa (sin barra inferior)');
const sid = decodeURIComponent(location.hash.split('/')[2]);
let steps = 0; let wrongGiven = 0; let fbOk = false; let fbBad = false; let learnSeen = false; let qSeen = false;
for (let guard = 0; guard < 40 && !text().includes('Sesión terminada'); guard++) {
  const session = await ctx.db.get('sessions', sid);
  const step = session.queue[session.index];
  const e = step.exercise;
  check(!/null|undefined|\[object/.test(text()), `Sin textos basura en el paso ${guard} (${step.step}/${e.kind})`);
  if (e.kind === 'learn') { if (!learnSeen) { learnSeen = true; check(view.querySelector('.vocab-card .vocab-pl') && view.querySelectorAll('.btn-cta').length === 1 && view.querySelector('.btn-cta').textContent === 'Entendido', 'Tarjeta nueva: vocabulario destacado y botón coral «Entendido»'); } btn('Entendido', view).click(); }
  else {
    const wrong = steps % 3 === 1; // falla uno de cada tres
    if (view.querySelector('.tokens')) {
      const words = wrong ? [...e.words].reverse() : e.answers[0].split(' ');
      const used = new Set();
      for (const w of words) {
        const tok = [...view.querySelectorAll('.tokens .token')].find((t) => t.textContent === w && !t.disabled && !used.has(t));
        tok.click(); used.add(tok);
      }
    } else if (e.kind === 'match') {
      // Emparejar: se toca cada palabra y su traducción; termina con «Continuar» y nunca crea un error.
      for (const p of e.pairs) {
        [...view.querySelectorAll('.match-col:first-child .match-btn')].find((b) => b.textContent === p.pl).click();
        [...view.querySelectorAll('.match-col:last-child .match-btn')].find((b) => b.textContent === p.es).click();
      }
      check(view.querySelector('.card.ok') && view.querySelectorAll('.btn-cta').length === 1, 'Emparejar: al terminar hay «Continuar»');
      btn('Continuar', view).click(); await sleep(80); steps++; continue;
    } else if (e.kind === 'choice') {
      // Elegir: la respuesta se da al tocar la opción (correcta o no).
      const opts = [...view.querySelectorAll('.options .option')];
      check(opts.length === 4, 'Elegir: cuatro opciones');
      (wrong ? opts.find((o) => !e.answers.includes(o.textContent)) : opts.find((o) => e.answers.includes(o.textContent))).click();
      await sleep(20);
      if (view.querySelector('.card.ok')) btn('Bien', view).click();
      else { wrongGiven++; btn('Continuar', view).click(); }
      steps++; await sleep(80); continue;
    } else view.querySelector('input.answer-input').value = wrong ? 'zzz' : e.answers[0].toLowerCase();
    if (!qSeen) { qSeen = true; check(view.querySelector('.q-card .prompt') && view.querySelectorAll('.btn-cta').length === 1 && view.querySelector('.btn-cta').textContent === 'Comprobar', 'Pregunta destacada y botón coral «Comprobar»'); }
    btn('Comprobar', view).click(); await sleep(20);
    if (view.querySelector('.card.ok')) {
      if (!fbOk) { fbOk = true; check(view.querySelector('.card.ok .fb-head svg') && view.querySelectorAll('.btn-cta').length === 1 && view.querySelector('.btn-cta').textContent === 'Bien', 'Acierto: icono + texto y un único botón coral («Bien»)'); }
      btn('Bien', view).click();
    } else {
      if (!fbBad) { fbBad = true; check(view.querySelector('.card.bad .fb-head svg') && view.querySelector('.card.bad .fb-head strong') && view.querySelectorAll('.btn-cta').length === 1 && view.querySelector('.btn-cta').textContent === 'Continuar', 'Error: icono + texto y un único botón coral («Continuar»)'); }
      if (view.querySelector('.built .token') && !globalThis.__markChecked) { globalThis.__markChecked = true; check(view.querySelector('.built .token.right, .built .token.wrong') && view.querySelector('.token-tools button[aria-pressed]'), 'Fallo con fichas: se marcan las bien/mal colocadas y hay opción de oír cada palabra'); }
      wrongGiven++; btn('Continuar', view).click();
    }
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
check(text().includes('Tu actividad') && view.querySelectorAll('.hm-col').length === 5 && view.querySelectorAll('.heatmap .hm-cell').length === 35 && text().includes('Repasos de los últimos 7 días') && text().includes('Copia de seguridad'), 'Progreso renderiza estadísticas y el mapa de actividad (5 semanas × 7 días)');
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
check(view.querySelector('.pron .pron-approx')?.textContent === 'yen-KU-ye', 'La aproximación va destacada en su propio bloque');
check(view.querySelector('.vocab-card .vocab-pl')?.textContent === 'Dziękuję' && view.querySelector('.vocab-card .vocab-es')?.textContent === 'Gracias', 'Detalle: palabra polaca destacada y traducción diferenciada');
check(view.querySelector('.vocab-card .mastery')?.getAttribute('aria-label')?.startsWith('Dominio: ') && view.querySelectorAll('.vocab-card .mastery i').length === 4, 'Detalle: indicador de dominio de 4 puntos con texto accesible');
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
check(!view.querySelector('.player').classList.contains('playing'), 'Sin evento de inicio no se muestra el indicador');
spoken[1].onstart(); await sleep(10);
check(view.querySelector('.player').classList.contains('playing') && view.querySelector('.player .eq'), 'Indicador de reproducción al empezar a sonar');
spoken[0].onend(); await sleep(10);
check(view.querySelector('.player').classList.contains('playing'), 'El final tardío de una reproducción anterior no apaga la nueva');
spoken[1].onend(); await sleep(10);
check(!view.querySelector('.player').classList.contains('playing'), 'El indicador se apaga al terminar');
btn('Escuchar', view).click(); await sleep(40); spoken[2].onstart(); await sleep(10);
view.querySelector('[aria-label="Detener"]').click(); await sleep(10);
check(!view.querySelector('.player').classList.contains('playing'), 'Detener apaga el indicador');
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
check(text().includes('6 de 15 sonidos tienen contenido'), 'Indica cuántos sonidos tienen contenido');
await visit('/sonidos/' + encodeURIComponent('ś'));
check(text().includes('Texto de prueba del sonido.') && text().includes('środa'), 'Detalle de un sonido con su contenido');
await visit('/sonidos/' + encodeURIComponent('sz'));
check(text().includes('Aún no hay contenido'), 'Un sonido sin contenido lo dice');
await visit('/sonidos/' + encodeURIComponent('ą'));
check(!text().includes('Aún no hay contenido') && view.querySelectorAll('.list .row button').length === 3, 'Un sonido con grabaciones no dice «sin contenido» y las lista');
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
// Diario guiado (etapa 2): temas, preguntas, niveles; el editor sigue siendo libre.
await visit('/diario/nuevo');
check(view.querySelectorAll('.chips button').length >= 8 && text().includes('Mój dzień') && text().includes('Moje wspomnienia') && !view.querySelector('.guide-card'), 'Nuevo: 8 temas y sin pregunta hasta elegir uno');
const editor = () => view.querySelector('textarea[aria-label="Tu entrada del diario"]');
btn('Mój dzień', view).click(); await sleep(30);
check(view.querySelector('.guide-q')?.textContent === 'Co dzisiaj robiłeś?' && text().includes('¿Qué hiciste hoy?') && text().includes('Pregunta 1 de 6'), 'Muestra una pregunta con su traducción');
const ans = () => view.querySelector('textarea[aria-label="Tu respuesta"]');
type(ans(), 'Pracowałem w domu.');
btn('Añadir al texto', view).click(); await sleep(20);
check(editor().value === 'Pracowałem w domu.', 'Añadir al texto agrega la respuesta al editor');
btn('Siguiente', view).click(); await sleep(20);
check(text().includes('Pregunta 2 de 6') && ans().value === '', 'Siguiente cambia de pregunta sin obligar a responder');
btn('Siguiente', view).click(); btn('Siguiente', view).click(); await sleep(20);
type(ans(), 'W domu.'); btn('Anterior', view).click(); await sleep(20); btn('Siguiente', view).click(); await sleep(20);
btn('Escribir libremente', view).click(); await sleep(20);
check(!view.querySelector('.guide-card') && editor().value === 'Pracowałem w domu.', 'Escribir libremente cierra la guía y conserva el texto');
btn('Mój dzień', view).click(); await sleep(20);
type(ans(), 'Pracowałem w domu.');
btn('Intermedio', view).click(); await sleep(20);
check(view.querySelectorAll('.chip-help').length === 5 && text().includes('ponieważ'), 'Nivel 2 ofrece los 5 conectores');
editor().focus(); editor().setSelectionRange(editor().value.length, editor().value.length);
btn('ale', view).click(); await sleep(20);
check(editor().value === 'Pracowałem w domu. ale', 'Tocar un conector lo inserta en el cursor');
check(localStorage.getItem('polski-lab:diario-nivel') === '2', 'Recuerda el nivel elegido en este dispositivo');
btn('Guardar', view).click(); await sleep(150);
const guided = (await ctx.db.getAll('journal')).find((e) => e.topic === 'moj-dzien');
check(guided && guided.level === 2 && guided.original === 'Pracowałem w domu. ale' && guided.answers?.length === 1 && guided.answers[0].a === 'Pracowałem w domu.', 'Guarda tema, nivel y respuestas con la entrada');
check(text().includes('Mój dzień') && text().includes('Nivel 2 · Intermedio') && text().includes('Respuestas guiadas (1)'), 'La entrada muestra tema, nivel y respuestas');
// Banco de verbos (etapa 3): consultar sin salir del editor e insertar una forma en el cursor.
await visit('/diario/nuevo'); await sleep(60);
check(view.querySelector('.verb-bank')?.textContent.includes('Banco de verbos'), 'El editor ofrece el banco de verbos');
btn('mieć', view.querySelector('.verb-bank')).click(); await sleep(20);
check(view.querySelectorAll('.verb-form').length === 3 && view.querySelector('.verb-detail').textContent.includes('tener'), 'Muestra la ficha del verbo con las formas de su tabla (sin inventar)');
const ed3 = view.querySelector('textarea[aria-label="Tu entrada del diario"]');
type(ed3, 'Dzisiaj ja '); ed3.setSelectionRange(ed3.value.length, ed3.value.length);
[...view.querySelectorAll('.verb-form')].find((b) => b.textContent.includes('mam')).click(); await sleep(20);
check(ed3.value === 'Dzisiaj ja mam' && localStorage.getItem('polski-lab:diario-borrador') === 'Dzisiaj ja mam', 'Insertar una forma la pone en el texto y actualiza el borrador');
type(view.querySelector('.verb-bank input[type="search"]'), 'zzz'); await sleep(20);
check(!view.querySelector('.verb-detail') && view.querySelector('.verb-bank').textContent.includes('Ningún verbo coincide'), 'La búsqueda filtra los verbos');
type(ed3, ''); 
// Diccionario contextual (etapa 4): consultar, insertar y guardar en el vocabulario, sin tocar el texto solo.
{
  const { readFileSync: rf } = await import('node:fs');
  globalThis.fetch = async (u) => (String(u).includes('expresiones-diario') ? { ok: true, json: async () => JSON.parse(rf(new URL('../docs/packs/expresiones-diario-a1.json', import.meta.url), 'utf8')) } : { ok: false });
}
await visit('/diario/nuevo'); await sleep(40);
const dict = view.querySelector('.dict');
check(dict?.textContent.includes('Diccionario'), 'El editor ofrece el diccionario');
dict.open = true; dict.dispatchEvent(new window.Event('toggle')); await sleep(80);
const ed4 = view.querySelector('textarea[aria-label="Tu entrada del diario"]');
type(ed4, 'Dzisiaj jest mucho calor.');
const textBeforeLookup = ed4.value;
type(dict.querySelector('input[type="search"]'), 'mucho calor'); await sleep(20);
check(dict.querySelector('.dict-card .verb-pl')?.textContent === 'bardzo gorąco' && dict.textContent.includes('Dzisiaj jest bardzo gorąco.') && dict.textContent.includes('Hoy hace mucho calor.'), 'Consultar «mucho calor» da bardzo gorąco con ejemplo y traducción');
check(ed4.value === textBeforeLookup, 'Consultar no cambia el texto escrito');
ed4.setSelectionRange(13, 24);
btn('Consultar lo que tengo seleccionado', dict).click(); await sleep(20);
check(dict.querySelector('input[type="search"]').value === 'mucho calor', 'Puede consultar el texto seleccionado');
btn('Insertar en el texto', dict).click(); await sleep(20);
check(ed4.value === 'Dzisiaj jest bardzo gorąco.', 'Insertar reemplaza solo la selección consultada');
btn('Guardar en mi vocabulario', dict).click(); await sleep(150);
check((await ctx.db.get('items', 'phrase-bardzo-goraco'))?.es === 'mucho calor' && !btn('Guardar en mi vocabulario', dict), 'Guardar lo añade al vocabulario y deja de ofrecerse');
type(dict.querySelector('input[type="search"]'), 'xyzzy'); await sleep(20);
check(dict.textContent.includes('No encontré'), 'Sin resultados lo dice claramente');
btn('Guardar', view).click(); await sleep(150);
const withWords = (await ctx.db.getAll('journal')).find((e) => e.newWords?.length);
check(withWords?.newWords[0] === 'phrase-bardzo-goraco' && text().includes('Palabras nuevas') && text().includes('bardzo gorąco'), 'La entrada anota las palabras guardadas y las muestra');
await ctx.db.remove('journal', withWords.id); await ctx.db.remove('items', 'phrase-bardzo-goraco');
localStorage.removeItem('polski-lab:diario-borrador');
// Corrector (etapa 5): reglas locales, aceptar/rechazar, guardar sin tocar el original y puente con ChatGPT.
{
  const { readFileSync: rf } = await import('node:fs');
  const J5 = await import('../js/services/journal.js');
  const verbs5 = JSON.parse(rf(new URL('../docs/packs/verbos-diario-a1.json', import.meta.url), 'utf8')).items;
  for (const v of verbs5) await ctx.db.put('items', v);
  const original5 = 'Dzisiaj ja pracować i potem jeść obiad.';
  const e5 = await J5.createEntry(ctx.db, { original: original5, level: 1 });
  await visit('/inicio'); // otra ruta primero: si el id coincide con la entrada anterior, la ruta no cambiaría
  await visit(`/diario/${encodeURIComponent(e5.id)}`);
  check(btn('Corregir mi texto', view) && !view.querySelector('.corrector'), 'La entrada ofrece «Corregir mi texto» (cerrado hasta pedirlo)');
  btn('Corregir mi texto', view).click(); await sleep(100);
  const cor = () => view.querySelector('.corrector');
  check(cor().querySelectorAll('.sug').length === 3 && cor().textContent.includes('pracuję') && cor().textContent.includes('Revisa') && cor().textContent.includes('Quitar'), 'Muestra las sugerencias (pracować → pracuję, jeść, pronombre)');
  const resultCard = () => cor().querySelector('.compare .card:last-child p').textContent;
  check(resultCard() === original5, 'Sin aceptar nada, el texto corregido es igual al original');
  btn('Aceptar todas estas', cor()).click(); await sleep(20);
  check(resultCard() === 'Dzisiaj ja pracuję i potem jeść obiad.', 'Aceptar las de gramática cambia solo eso (el infinitivo avisado no se toca solo)');
  [...cor().querySelectorAll('.sug-options .chip')].find((b) => b.textContent.startsWith('ja: jem')).click(); await sleep(20);
  const styleCard = [...cor().querySelectorAll('.sug')].find((c) => c.textContent.includes('Quitar'));
  [...styleCard.querySelectorAll('button')].find((b) => b.textContent === 'Aceptar').click(); await sleep(20);
  check(resultCard() === 'Dzisiaj pracuję i potem jem obiad.', 'Con el aviso elegido y el estilo aceptado: el resultado del ejemplo');
  check(cor().querySelector('.compare .card p').textContent === original5, 'El original se ve intacto al lado');
  const cb = cor().querySelector('input[type="checkbox"]');
  check(cb && !cb.checked, 'Añadir a Errores es opcional y empieza desmarcado');
  cb.click(); await sleep(10);
  btn('Guardar corrección', cor()).click(); await sleep(200);
  const saved5 = await ctx.db.get('journal', e5.id);
  const mk5 = (await ctx.db.getAll('mistakes')).filter((m) => m.journalId === e5.id);
  check(saved5.original === original5 && saved5.corrected === 'Dzisiaj pracuję i potem jem obiad.' && saved5.corrections.length === 1 && saved5.corrections[0].explanations.length === 3, 'Guarda la corrección aparte y conserva el original');
  check(mk5.length === 2 && mk5.every((m) => m.detection === 'rule' && m.category === 'conjugacion' && m.tense === 'present' && m.itemId), 'Los errores aceptados entran en Errores con detección «rule», tiempo y persona');
  check(text().includes('Historial de correcciones (1)') && text().includes('Dzisiaj pracuję i potem jem obiad.'), 'La entrada muestra la corrección y su historial');

  // Puente con ChatGPT.
  btn('Corregir mi texto', view).click(); await sleep(100);
  btn('Copiar el prompt', cor()).click(); await sleep(30);
  check(cor().querySelector('textarea[aria-label="Prompt para ChatGPT"]').value.includes(original5), 'Sin portapapeles, muestra el prompt para copiarlo a mano');
  type(cor().querySelector('textarea[aria-label="Respuesta de ChatGPT"]'), 'basura');
  btn('Leer la respuesta', cor()).click(); await sleep(20);
  check(!cor().querySelector('.seg'), 'Una respuesta inválida no cambia nada');
  const reply5 = { corrected: 'Dzisiaj pracuję i potem jem obiad.', errors: [{ from: 'ja pracować', to: 'pracuję', kind: 'gramatica', category: 'conjugacion', explanation: 'Infinitivo → primera persona.' }], improved: 'Dzisiaj pracuję, a potem jem obiad w domu.', translation: 'Hoy trabajo y después almuerzo en casa.', newWords: [{ pl: 'w domu', es: 'en casa' }] };
  type(cor().querySelector('textarea[aria-label="Respuesta de ChatGPT"]'), JSON.stringify(reply5));
  btn('Leer la respuesta', cor()).click(); await sleep(30);
  check(cor().querySelector('.seg') && cor().textContent.includes('Versión mejorada') && cor().textContent.includes('Hoy trabajo y después almuerzo en casa.'), 'Una respuesta válida muestra sugerencias, versión mejorada y traducción');
  btn('Guardar', cor().querySelector('.card .example') ?? cor()).click(); await sleep(150);
  const w5 = (await ctx.db.getAll('items')).find((i) => i.pl === 'w domu');
  check(w5?.source === 'chatgpt' && w5.tags.includes('borrador-sin-revisar'), 'El vocabulario nuevo se guarda como borrador sin revisar');
  for (const m of await ctx.db.getAll('mistakes')) if (m.journalId === e5.id) await ctx.db.remove('mistakes', m.id);
  await ctx.db.remove('journal', e5.id);
  for (const v of verbs5) await ctx.db.remove('items', v.id);
  if (w5) await ctx.db.remove('items', w5.id);
}
// Progreso del diario (etapa 6): cifras, comparación y verbos usados.
{
  const { readFileSync: rf } = await import('node:fs');
  const J6 = await import('../js/services/journal.js');
  await ctx.db.remove('journal', guided.id); // la entrada de la prueba guiada ya no hace falta y alteraría las cifras
  const verbs6 = JSON.parse(rf(new URL('../docs/packs/verbos-diario-a1.json', import.meta.url), 'utf8')).items;
  for (const v of verbs6) await ctx.db.put('items', v);
  const a6 = await J6.createEntry(ctx.db, { original: 'Jem chleb. Piję wodę.', date: '2026-10-01' });
  const b6 = await J6.createEntry(ctx.db, { original: 'Dzisiaj pracuję, ponieważ chcę jeść obiad. Potem czytam książkę.', date: '2026-10-20', newWords: ['word-obiad'] });
  await visit('/inicio'); await visit('/diario');
  const tiles6 = [...view.querySelectorAll('.tiles .tile')].map((t) => t.textContent);
  check(tiles6.length === 4 && tiles6[0].startsWith('2') && tiles6[1].startsWith('13') && tiles6[2].startsWith('5') && tiles6[3].startsWith('1'), 'La lista muestra entradas, palabras, verbos y palabras nuevas con cifras reales');
  check(view.querySelectorAll('.bars .bar').length === 2 && view.textContent.includes('jeść · 2 entradas'), 'Muestra barras por entrada y los verbos usados');
  const cmp = view.querySelector('.cmp');
  check(cmp && cmp.textContent.includes('Comparar entradas') && cmp.textContent.includes('+5') && cmp.textContent.includes('5 palabras más'), 'Compara por defecto la más antigua con la más reciente');
  const sel = cmp.querySelector('select[aria-label="Primera entrada a comparar"]');
  sel.value = b6.id; sel.dispatchEvent(new window.Event('change', { bubbles: true })); await sleep(20);
  check(cmp.textContent.includes('Elige dos entradas distintas'), 'Dos veces la misma entrada no se compara');
  check((await ctx.db.get('journal', a6.id)).original === 'Jem chleb. Piję wodę.', 'Las entradas no se modifican');
  await ctx.db.remove('journal', a6.id); await ctx.db.remove('journal', b6.id);
  for (const v of verbs6) await ctx.db.remove('items', v.id);
}
await ctx.db.remove('journal', guided.id);
localStorage.removeItem('polski-lab:diario-nivel');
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
// Diálogo interactivo: la otra persona habla (burbujas) y tú respondes tu turno.
check(btn('Practicar como Klient', view) && btn('Practicar como Kasjer', view), 'Detalle: se puede practicar el diálogo en cada papel');
const mistakesBefore = await ctx.db.count('mistakes');
const reviewsBefore = await ctx.db.count('reviews');
btn('Practicar como Klient', view).click(); await sleep(200);
check(location.hash.startsWith('#/sesion/'), 'Practicar un diálogo abre una sesión');
const dsid = decodeURIComponent(location.hash.split('/')[2]);
for (let guard = 0; guard < 12 && !text().includes('Diálogo terminado'); guard++) {
  const ds = await ctx.db.get('sessions', dsid);
  const e = ds.queue[ds.index].exercise;
  check(view.querySelector('.chat') && /Tu turno/.test(text()), `Diálogo: paso ${guard} con la conversación y «Tu turno»`);
  if (e.kind === 'choice') [...view.querySelectorAll('.options .option')].find((o) => o.textContent === e.answers[0]).click();
  else if (e.kind === 'order') {
    const used = new Set();
    for (const w of e.answers[0].split(' ')) { const t = [...view.querySelectorAll('.tokens .token')].find((x) => x.textContent === w && !x.disabled && !used.has(x)); t.click(); used.add(t); }
    btn('Comprobar', view).click();
  } else { view.querySelector('input.answer-input').value = e.answers[0]; btn('Comprobar', view).click(); }
  await sleep(30);
  btn('Bien', view).click(); await sleep(80);
}
check(text().includes('Diálogo terminado'), 'El diálogo termina con su resumen');
check((await ctx.db.count('mistakes')) === mistakesBefore && (await ctx.db.count('reviews')) === reviewsBefore, 'Un diálogo no toca repasos ni crea errores');
const dDone = await ctx.db.get('sessions', dsid);
check(dDone.mode === 'dialogue' && dDone.role === 'Klient' && dDone.results.length === 2 && dDone.finishedAt, 'La sesión de diálogo guarda papel y respuestas');
await visit('/supervivencia/s/sit-supermercado');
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

// --- Rediseño, etapa 2: navegación ---
await visit('/inicio');
check(!nav.hasAttribute('data-extra') && nav.querySelector('.nav-inner a[aria-current="page"]')?.dataset.tab === 'inicio' && !document.body.classList.contains('no-nav'), 'Inicio resalta su pestaña');
await visit('/diario');
check(!nav.hasAttribute('data-extra') && nav.querySelector('.nav-inner a[aria-current="page"]')?.dataset.tab === 'diario' && nav.querySelector('.nav-inner a[data-tab="diario"] span')?.textContent === 'Diario', 'Diario tiene su pestaña en la barra, justo tras Inicio, y se marca activa');
await visit('/conjugacion');
check(nav.hasAttribute('data-extra') && nav.querySelector('.nav-extra a[aria-current="page"]')?.textContent.includes('Conjugación') && nav.querySelector('.nav-inner a[aria-current="page"]')?.dataset.tab === 'practicar', 'Un acceso secundario activo se marca (y la pestaña de su sección sigue activa en móvil)');
await visit('/sesion/ses-pron');
check(document.body.classList.contains('no-nav') && nav.hidden, 'La sesión a pantalla completa quita la navegación (también la barra lateral)');
await visit('/inicio');
check(!document.body.classList.contains('no-nav') && !nav.hidden, 'Al salir de la sesión vuelve la navegación');

// --- Rediseño, etapa 4: experiencias de aprendizaje ---
await visit('/biblioteca');
check(view.querySelector('.list .row-meta .mastery') && [...view.querySelectorAll('.list .row-meta .badge')].some((b) => b.textContent === 'A1'), 'Lista de vocabulario: nivel e indicador de dominio en cada fila');
await visit('/progreso');
check(view.querySelector('.progress-card .ring') && view.querySelectorAll('.btn-cta').length === 1, 'Progreso: anillo de elementos dominados y una sola acción principal');
await visit('/mapa');
check(view.querySelectorAll('.list .cat-icon svg').length === 8, 'Mapa: cada categoría con su icono');
await visit('/sonidos');
check(view.querySelectorAll('.sound-tile').length === 15, 'Sonidos: 15 fichas');
btn('Empezar', view).click(); await sleep(150);
const optBtns = [...view.querySelectorAll('.listen-options button')];
optBtns.find((b) => ['dziekuje', 'laska'].includes(b.textContent)).click(); await sleep(80);
check(view.querySelector('.listen-options .right') && view.querySelector('.listen-options .wrong') && view.querySelector('.card.bad .fb-head svg') && view.querySelectorAll('.btn-cta').length === 1, 'Escuchar y elegir: respuesta correcta e incorrecta marcadas con icono, texto y un botón coral');

// --- Rediseño, etapa 5: tema y barra del navegador ---
const metas = () => [...document.head.querySelectorAll('meta[name=theme-color]')].map((m) => m.getAttribute('content'));
await visit('/ajustes');
btn('Oscuro', view).click();
check(document.documentElement.dataset.theme === 'dark' && metas().every((c) => c === '#0f1b1e'), 'Tema oscuro forzado: la barra del navegador también');
btn('Claro', view).click();
check(document.documentElement.dataset.theme === 'light' && metas().every((c) => c === '#faf6ee'), 'Tema claro forzado: la barra del navegador también');
btn('Automático', view).click();
check(!document.documentElement.dataset.theme && metas().join() === '#faf6ee,#0f1b1e', 'Automático: cada barra sigue a su tema del sistema');

// --- Rediseño, etapa 5: auditoría de todas las pantallas ---
const ROUTES = ['/inicio', '/practicar', '/biblioteca', '/biblioteca/nuevo', '/biblioteca/editar/word-kot', '/biblioteca/item/word-kot', '/biblioteca/item/verb-miec',
  '/errores', '/progreso', '/mapa', '/mapa/vocabulario', '/mapa/genero', '/objetivos', '/informe', '/ajustes', '/importar', '/exportar', '/bandeja', '/buscar',
  '/historial', '/diario', '/diario/nuevo', '/sonidos', '/sonidos/' + encodeURIComponent('ś'), '/supervivencia', '/supervivencia/c/' + encodeURIComponent('Supermercado'),
  '/supervivencia/s/sit-supermercado'];
const nameOf = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim();
const problems = [];
for (const route of ROUTES) {
  await visit(route === '/inicio' ? '/ajustes' : '/inicio'); await visit(route); await sleep(60);
  const bad = (msg) => problems.push(`${route}: ${msg}`);
  if (view.querySelectorAll('h1').length !== 1) bad(`h1 = ${view.querySelectorAll('h1').length}`);
  for (const el of view.querySelectorAll('button, a[href], [role=button]')) if (!nameOf(el)) bad(`control sin nombre accesible (${el.outerHTML.slice(0, 60)})`);
  for (const el of view.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea')) {
    if (!(el.getAttribute('aria-label') || el.closest('label') || el.getAttribute('aria-labelledby'))) bad(`campo sin etiqueta (${el.outerHTML.slice(0, 60)})`);
  }
  for (const el of view.querySelectorAll('input[type=file]')) if (!el.getAttribute('aria-label')) bad('selector de archivo sin etiqueta');
  for (const el of view.querySelectorAll('svg')) if (el.getAttribute('aria-hidden') !== 'true' && !(el.getAttribute('role') === 'img' && el.getAttribute('aria-label'))) bad('svg sin aria-hidden ni etiqueta');
  for (const el of view.querySelectorAll('[style]')) if (!/^(width|height):\s*[\d.]+%;?$/.test(el.getAttribute('style'))) bad(`estilo en línea (${el.getAttribute('style')})`);
  if (view.querySelectorAll('.btn-cta').length > 1) bad('más de un botón coral');
  if (/null|undefined|\[object/.test(view.textContent)) bad('texto basura');
}
check(problems.length === 0, `Auditoría de ${ROUTES.length} pantallas (un h1, nombres accesibles, campos etiquetados, iconos decorativos, sin estilos en línea, un botón coral)`);
for (const m of problems) console.log(`   · ${m}`);

console.log(failures ? `\n${failures} comprobaciones fallidas` : '\nTodas las comprobaciones de interfaz pasaron');
process.exit(failures ? 1 : 0);
