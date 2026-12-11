// Service Worker: caché del "app shell" para funcionar sin conexión.
// IMPORTANTE: al cambiar cualquier archivo de la app, incrementar VERSION para que se actualice.
// Solo gestiona archivos de la app; IndexedDB (los datos del usuario) nunca se toca.
const VERSION = 'v46';
const NETWORK_TIMEOUT_MS = 4000;
const CACHE = `polski-lab-${VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/base.css',
  'css/components.css',
  'css/fonts/nunito-latin-ext-wght-normal.woff2',
  'css/fonts/nunito-latin-wght-normal.woff2',
  'js/app.js',
  'js/data/db.js',
  'js/data/migrations.js',
  'js/data/schema.js',
  'js/data/validate.js',
  'js/main.js',
  'js/pwa/update.js',
  'js/router.js',
  'js/services/activity.js',
  'js/services/answers.js',
  'js/services/backups.js',
  'js/services/changes.js',
  'js/services/conjugation.js',
  'js/services/csv.js',
  'js/services/daily.js',
  'js/services/dashboard.js',
  'js/services/exercises.js',
  'js/services/exporter.js',
  'js/services/goals.js',
  'js/services/importer.js',
  'js/services/inbox.js',
  'js/services/items.js',
  'js/services/knowledge.js',
  'js/services/journal.js',
  'js/services/journal-topics.js',
  'js/services/journal-verbs.js',
  'js/services/journal-dictionary.js',
  'js/services/journal-checker.js',
  'js/services/text-diff.js',
  'js/services/journal-progress.js',
  'js/services/mastery.js',
  'js/services/mistakes.js',
  'js/services/pronunciation.js',
  'js/services/report.js',
  'js/services/search.js',
  'js/services/session.js',
  'js/services/settings.js',
  'js/services/sound-clips.js',
  'js/services/speech.js',
  'js/services/srs.js',
  'js/services/stats.js',
  'js/services/survival.js',
  'js/services/text.js',
  'js/services/verbs.js',
  'js/ui/components.js',
  'js/ui/dialog.js',
  'js/ui/dom.js',
  'js/ui/download.js',
  'js/ui/theme.js',
  'js/views/ajustes.js',
  'js/views/bandeja.js',
  'js/views/biblioteca.js',
  'js/views/buscar.js',
  'js/views/conjugacion.js',
  'js/views/detalle.js',
  'js/views/diario.js',
  'js/views/diario-guia.js',
  'js/views/diario-verbos.js',
  'js/views/diario-diccionario.js',
  'js/views/diario-corrector.js',
  'js/views/diario-progreso.js',
  'js/views/errores.js',
  'js/views/exportar.js',
  'js/views/formulario.js',
  'js/views/historial.js',
  'js/views/importar.js',
  'js/views/informe.js',
  'js/views/inicio.js',
  'js/views/mapa.js',
  'js/views/objetivos.js',
  'js/views/practicar.js',
  'js/views/progreso.js',
  'js/views/sesion.js',
  'js/views/sonidos.js',
  'js/views/supervivencia.js',
  'audio/sonidos/banka.m4a',
  'audio/sonidos/cma.m4a',
  'audio/sonidos/cwiczenie.m4a',
  'audio/sonidos/ges.m4a',
  'audio/sonidos/glowa.m4a',
  'audio/sonidos/kochac.m4a',
  'audio/sonidos/kon.m4a',
  'audio/sonidos/ladny.m4a',
  'audio/sonidos/laka.m4a',
  'audio/sonidos/lozko.m4a',
  'audio/sonidos/maka.m4a',
  'audio/sonidos/panstwo.m4a',
  'audio/sonidos/reka.m4a',
  'audio/sonidos/waz.m4a',
  'audio/sonidos/zeby.m4a',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'docs/prompt-chatgpt.md',
  'docs/packs/supervivencia-a1.json',
  'docs/packs/verbos-diario-a1.json',
  'docs/packs/expresiones-diario-a1.json',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' evita copiar versiones viejas desde la caché HTTP del navegador (GitHub Pages usa max-age=600).
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
  // Sin skipWaiting automático: la app avisa y el usuario decide cuándo actualizar.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('polski-lab-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  // Permite que la pantalla Ajustes muestre qué versión está activa.
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage({ version: VERSION });
});

// Con conexión: siempre lo más reciente (revalidando) y se actualiza la copia local.
// Sin conexión (o red lenta): se sirve la copia guardada. Así Safari nunca se queda con código viejo estando en línea.
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS)),
    ]);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === 'navigate') return (await cache.match('index.html')) ?? Response.error();
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});
