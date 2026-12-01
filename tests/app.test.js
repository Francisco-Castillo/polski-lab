// Estructura de la app y PWA: manifest, Service Worker (lista de caché) y carga de todos los módulos.
import { test, assert, assertEqual, Skip } from './runner.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
const url = (rel) => new URL(`../${rel}`, import.meta.url);

async function readText(rel) {
  if (isNode) return (await import('node:fs/promises')).readFile(url(rel), 'utf8');
  const res = await fetch(url(rel));
  if (!res.ok) throw new Error(`No se pudo leer ${rel}`);
  return res.text();
}

async function precacheList() {
  const sw = await readText('sw.js');
  const block = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)?.[1];
  assert(block, 'No se encontró PRECACHE en sw.js');
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test('sw.js: todo lo que se precachea existe', async () => {
  for (const f of await precacheList()) {
    if (f === './') continue;
    await readText(f).catch(() => assert(false, `En PRECACHE pero no existe: ${f}`));
  }
});

test('sw.js: cada archivo de js/, css/ e icons/ está en la lista de caché (si no, no funcionaría offline)', async () => {
  if (!isNode) throw new Skip('requiere acceso al sistema de archivos');
  const { readdir } = await import('node:fs/promises');
  const list = new Set(await precacheList());
  const walk = async (dir) => {
    const out = [];
    for (const e of await readdir(url(dir), { withFileTypes: true })) {
      if (e.isDirectory()) out.push(...await walk(`${dir}/${e.name}`));
      else out.push(`${dir}/${e.name}`);
    }
    return out;
  };
  const missing = [...await walk('js'), ...await walk('css'), ...await walk('icons'), ...await walk('audio')].filter((f) => !list.has(f));
  assertEqual(missing, [], 'faltan en PRECACHE:');
});

test('sw.js: versiona la caché y no borra datos (no usa IndexedDB)', async () => {
  const sw = await readText('sw.js');
  assert(/const VERSION = '[^']+'/.test(sw) && sw.includes('caches.delete'));
  assert(!/indexedDB/i.test(sw.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')), 'el Service Worker no debe tocar IndexedDB');
  assert(!sw.includes('skipWaiting()') || sw.includes('SKIP_WAITING'), 'skipWaiting solo por mensaje del usuario');
});

test('manifest: válido, con iconos 192/512/maskable existentes', async () => {
  const m = JSON.parse(await readText('manifest.webmanifest'));
  assertEqual([m.name, m.display, m.lang], ['Polski Lab', 'standalone', 'es']);
  assert(m.start_url && m.scope && m.theme_color && m.background_color);
  const sizes = m.icons.map((i) => i.sizes);
  assert(sizes.includes('192x192') && sizes.includes('512x512'));
  assert(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) await readText(i.src).catch(() => assert(false, `Falta el icono ${i.src}`));
});

test('index.html: manifest, icono de iOS, viewport y modo standalone', async () => {
  const html = await readText('index.html');
  for (const needle of ['rel="manifest"', 'rel="apple-touch-icon"', 'viewport-fit=cover', 'apple-mobile-web-app-capable', 'lang="es"', 'type="module" src="js/main.js"']) {
    assert(html.includes(needle), `falta ${needle}`);
  }
});

test('el prompt de ChatGPT existe y contiene el esquema vigente', async () => {
  const md = await readText('docs/prompt-chatgpt.md');
  const prompt = md.split('<!-- PROMPT -->')[1]?.split('<!-- /PROMPT -->')[0] ?? '';
  assert(prompt.includes('"format": "polski-lab"') && prompt.includes('"schemaVersion": 2'));
  for (const t of ['word', 'phrase', 'verb', 'grammar', 'exercise']) assert(prompt.includes(t), t);
});

test('todos los módulos de js/ se cargan sin errores de sintaxis ni importaciones rotas', async () => {
  const files = (await precacheList()).filter((f) => f.startsWith('js/') && f !== 'js/main.js');
  for (const f of files) {
    try { await import(url(f).href); } catch (err) { throw new Error(`${f}: ${err.message}`); }
  }
});

// --- Comportamiento real del Service Worker (se ejecuta su código con un entorno simulado) ---
async function loadSw({ online = true, network = {} } = {}) {
  const { readFile } = await import('node:fs/promises');
  const { runInNewContext } = await import('node:vm');
  const handlers = {};
  const stores = new Map();
  class FakeResponse {
    constructor(body, ok = true) { this.body = body; this.ok = ok; }
    clone() { return new FakeResponse(this.body, this.ok); }
    static error() { return new FakeResponse('error', false); }
  }
  class FakeRequest { constructor(url, init = {}) { this.url = new URL(url, 'https://x.test/app/').href; this.method = 'GET'; this.mode = init.mode ?? 'cors'; this.init = init; } }
  const fetched = [];
  const makeCache = (name) => {
    const entries = stores.get(name) ?? new Map(); stores.set(name, entries);
    return {
      put: async (req, res) => { entries.set(req.url ?? req, res); },
      match: async (req) => entries.get(req.url ?? new FakeRequest(req).url) ?? undefined,
      addAll: async (reqs) => { for (const r of reqs) { fetched.push(r); entries.set(r.url, new FakeResponse(`precache:${r.url}`)); } },
    };
  };
  const sandbox = {
    self: { location: { origin: 'https://x.test' }, addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting() {}, clients: { claim: async () => {} } },
    caches: { open: async (n) => makeCache(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n), match: async (req) => { for (const c of stores.values()) { const hit = c.get(req.url); if (hit) return hit; } return undefined; } },
    fetch: async (req, init) => { if (!online) throw new Error('offline'); return network[req.url] ?? new FakeResponse(`red:${req.url}`); },
    Request: FakeRequest, Response: FakeResponse, URL, Promise, setTimeout,
  };
  const swSource = await readFile(url('sw.js'), 'utf8');
  const cacheName = `polski-lab-${swSource.match(/VERSION = '([^']+)'/)[1]}`; // sigue a VERSION de sw.js
  runInNewContext(swSource, sandbox);
  const request = (path, mode) => new FakeRequest(path, { mode });
  const respond = async (req) => { let p; await handlers.fetch({ request: req, respondWith: (x) => { p = x; } }); return p; };
  return { handlers, stores, fetched, request, respond, FakeResponse, cacheName };
}

test('sw: la instalación pide los archivos a la red (cache: reload), no a la caché HTTP', async () => {
  if (!isNode) throw new Skip('requiere Node (vm)');
  const sw = await loadSw();
  let done; await sw.handlers.install({ waitUntil: (p) => { done = p; } }); await done;
  assert(sw.fetched.length > 20 && sw.fetched.every((r) => r.init.cache === 'reload'));
});

test('sw: con conexión sirve SIEMPRE lo de la red y actualiza la copia (no se queda con código viejo)', async () => {
  if (!isNode) throw new Skip('requiere Node (vm)');
  const sw = await loadSw();
  const key = sw.request('js/app.js').url;
  const store = new Map([[key, new sw.FakeResponse('VIEJO')]]);
  sw.stores.set(sw.cacheName, store);
  assertEqual((await sw.respond(sw.request('js/app.js'))).body, `red:${key}`);
  await new Promise((r) => setTimeout(r, 5));
  assertEqual(store.get(key).body, `red:${key}`, 'la copia local debe actualizarse:');
});

test('sw: sin conexión sirve la copia guardada y, para navegación, index.html', async () => {
  if (!isNode) throw new Skip('requiere Node (vm)');
  const sw = await loadSw({ online: false });
  sw.stores.set(sw.cacheName, new Map([
    [sw.request('js/app.js').url, new sw.FakeResponse('COPIA')],
    [sw.request('index.html').url, new sw.FakeResponse('INDEX')],
  ]));
  assertEqual((await sw.respond(sw.request('js/app.js'))).body, 'COPIA');
  assertEqual((await sw.respond(sw.request('otra-ruta', 'navigate'))).body, 'INDEX');
  assertEqual((await sw.respond(sw.request('no-existe.js'))).ok, false);
});
