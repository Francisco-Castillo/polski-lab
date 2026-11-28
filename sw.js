// Service Worker: caché del "app shell" para funcionar sin conexión.
// IMPORTANTE: al cambiar cualquier archivo de la app, incrementar VERSION para que se actualice.
// Solo gestiona archivos de la app; IndexedDB (los datos del usuario) nunca se toca.
const VERSION = 'v3';
const CACHE = `polski-lab-${VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/base.css',
  'css/components.css',
  'js/app.js',
  'js/data/db.js',
  'js/data/migrations.js',
  'js/data/schema.js',
  'js/data/validate.js',
  'js/main.js',
  'js/pwa/update.js',
  'js/router.js',
  'js/services/answers.js',
  'js/services/csv.js',
  'js/services/exercises.js',
  'js/services/exporter.js',
  'js/services/importer.js',
  'js/services/items.js',
  'js/services/mistakes.js',
  'js/services/session.js',
  'js/services/settings.js',
  'js/services/speech.js',
  'js/services/srs.js',
  'js/services/stats.js',
  'js/services/text.js',
  'js/ui/components.js',
  'js/ui/dialog.js',
  'js/ui/dom.js',
  'js/ui/download.js',
  'js/ui/theme.js',
  'js/views/ajustes.js',
  'js/views/biblioteca.js',
  'js/views/detalle.js',
  'js/views/errores.js',
  'js/views/exportar.js',
  'js/views/formulario.js',
  'js/views/importar.js',
  'js/views/inicio.js',
  'js/views/practicar.js',
  'js/views/progreso.js',
  'js/views/sesion.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'docs/prompt-chatgpt.md',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => hit
      || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => (request.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});
