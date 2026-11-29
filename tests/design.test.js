// Sistema de diseño: tokens coherentes, contrastes accesibles, reglas de color y fuente autoalojada.
import { test, assert, assertEqual, Skip } from './runner.js';

const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
const url = (rel) => new URL(`../${rel}`, import.meta.url);
async function readText(rel) {
  if (isNode) return (await import('node:fs/promises')).readFile(url(rel), 'utf8');
  const res = await fetch(url(rel));
  if (!res.ok) throw new Error(`No se pudo leer ${rel}`);
  return res.text();
}
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

function declarations(block) {
  const out = {};
  for (const m of stripComments(block).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

async function themes() {
  const css = stripComments(await readText('css/tokens.css'));
  const light = declarations(css.match(/^:root\s*\{([\s\S]*?)\n\}/m)[1]);
  const darkAuto = declarations(css.match(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{([\s\S]*?)\n  \}/)[1]);
  const darkManual = declarations(css.match(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)[1]);
  return { light, darkAuto, darkManual, dark: { ...light, ...darkManual } };
}

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('diseño: los dos bloques del modo oscuro son idénticos (automático y manual)', async () => {
  const { darkAuto, darkManual } = await themes();
  assertEqual(darkAuto, darkManual);
  assert(Object.keys(darkManual).length > 20);
});

test('diseño: todo color y sombra del tema claro tiene su equivalente oscuro', async () => {
  const { light, darkManual } = await themes();
  const colorLike = Object.entries(light).filter(([, v]) => /^(#|rgba?\()/.test(v) || v.startsWith('0 ')).map(([k]) => k);
  assert(colorLike.length > 30);
  const missing = colorLike.filter((k) => !(k in darkManual));
  assertEqual(missing, [], 'faltan en oscuro:');
});

test('diseño: toda variable usada en el CSS y en los estilos en línea de las vistas está definida', async () => {
  const { light } = await themes();
  const sources = [];
  for (const f of ['css/base.css', 'css/components.css']) sources.push(await readText(f));
  if (isNode) {
    const { readdir, readFile } = await import('node:fs/promises');
    for (const dir of ['js/views', 'js/ui']) for (const f of await readdir(url(dir))) sources.push(await readFile(url(`${dir}/${f}`), 'utf8'));
  }
  const used = new Set();
  for (const s of sources) for (const m of s.matchAll(/var\((--[\w-]+)\s*(,|\))/g)) used.add(m[1]);
  const undefinedVars = [...used].filter((v) => !(v in light));
  assertEqual(undefinedVars, []);
  assert(used.size > 25);
});

const PAIRS = [
  ['--text', '--bg', 4.5], ['--text', '--surface', 4.5], ['--text', '--surface-2', 4.5],
  ['--muted', '--bg', 4.5], ['--muted', '--surface', 4.5], ['--muted', '--surface-2', 4.5],
  ['--primary-ink', '--primary', 4.5], ['--primary', '--bg', 4.5], ['--primary', '--surface', 4.5],
  ['--primary-soft-ink', '--primary-soft', 4.5], ['--coral-ink', '--coral', 4.5], ['--bad-ink', '--bad', 4.5],
  ['--ok', '--ok-bg', 4.5], ['--bad', '--bad-bg', 4.5], ['--warn', '--warn-bg', 4.5],
  ['--bad', '--surface', 4.5], ['--ink-text', '--ink', 4.5],
  ['--field-border', '--surface', 3], ['--primary', '--surface-2', 3],
  ['--hero-ink', '--hero-bg', 4.5], ['--hero-muted', '--hero-bg', 4.5], ['--coral', '--hero-bg', 3], ['--coral-ink', '--coral', 4.5],
];

test('diseño: los pares de color de texto y controles cumplen el contraste WCAG AA (claro y oscuro)', async () => {
  const t = await themes();
  const fails = [];
  for (const [name, map] of [['claro', t.light], ['oscuro', t.dark]]) {
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(map[fg], map[bg]);
      if (ratio < min) fails.push(`${name}: ${fg} sobre ${bg} = ${ratio.toFixed(2)} (mín. ${min})`);
    }
  }
  assertEqual(fails, []);
});

test('diseño: el coral solo se usa en la acción principal (.btn-cta) y en el botón flotante de alta', async () => {
  const css = stripComments(await readText('css/components.css') + await readText('css/base.css'));
  const offenders = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/var\(--coral/.test(m[2])) continue;
    const selectors = m[1].trim().split(',').map((s) => s.trim());
    if (!selectors.every((s) => /^\.(btn-cta|fab)(:|\b)/.test(s))) offenders.push(m[1].trim());
  }
  assertEqual(offenders, []);
  assert(/\.btn-cta\s*\{/.test(css));
});

test('diseño: sin gradientes ni efectos de cristal, y objetivos táctiles de al menos 48 px', async () => {
  const css = stripComments(await readText('css/components.css') + await readText('css/base.css') + await readText('css/tokens.css'));
  assert(!/gradient\(/.test(css) && !/backdrop-filter/.test(css), 'sin gradientes ni cristal');
  const rule = (sel) => css.match(new RegExp(`(^|\\n)${sel.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[2] ?? '';
  for (const sel of ['.btn', '.btn-icon']) {
    const h = rule(sel).match(/min-(?:height|width):\s*(\d+)px/);
    if (sel === '.btn') assert(h && Number(h[1]) >= 48, `${sel} min-height`);
  }
  assert(/min-width:\s*48px/.test(rule('.btn-icon')));
  assert(/min-height:\s*48px/.test(rule("input[type='text'], input[type='search'], input[type='number'], select, textarea").replace(/\s+/g, ' ')) || /min-height:\s*48px/.test(css));
  assert(/--nav-h:\s*64px/.test(css));
  assert(/prefers-reduced-motion/.test(css), 'respeta movimiento reducido');
});

test('fuente: Fraunces autoalojada (latín + latín extendido), cubre los 9 caracteres polacos y tiene licencia', async () => {
  const base = stripComments(await readText('css/base.css'));
  const faces = [...base.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assertEqual(faces.length, 2);
  assert(faces.every((f) => /font-family:\s*'Fraunces Variable'/.test(f) && /font-display:\s*swap/.test(f) && /url\('fonts\/[^']+\.woff2'\)/.test(f)), 'swap y archivos locales');
  assert(!/https?:\/\//.test(base), 'sin recursos externos');
  const ranges = faces.map((f) => f.match(/unicode-range:\s*([^;]+);/)[1]).join(',').split(',').map((r) => r.trim().replace('U+', '').split('-').map((h) => parseInt(h, 16)));
  const covered = (cp) => ranges.some(([a, b]) => cp >= a && cp <= (b ?? a));
  for (const ch of 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ') assert(covered(ch.codePointAt(0)), `falta ${ch}`);
  for (const ch of 'áéíñúü¿¡') assert(covered(ch.codePointAt(0)), `falta ${ch}`);
  if (!isNode) throw new Skip('comprobación de archivos solo en Node');
  const { stat } = await import('node:fs/promises');
  for (const f of ['css/fonts/fraunces-latin-wght-normal.woff2', 'css/fonts/fraunces-latin-ext-wght-normal.woff2']) {
    const size = (await stat(url(f))).size;
    assert(size > 10000 && size < 80000, `${f}: ${size} bytes`);
  }
  assert((await readText('docs/licenses/Fraunces-OFL.txt')).includes('SIL Open Font License'));
  const tokens = await readText('css/tokens.css');
  assert(/--font-display:[^;]*ui-serif[^;]*serif/.test(tokens), 'con alternativa si la fuente no carga');
});

// --- Etapa 2: marca, iconos y navegación ---
test('iconos: el set propio tiene los iconos necesarios y todo icono usado en el código existe', async () => {
  if (!isNode) throw new Skip('requiere Node');
  const { ICON_NAMES } = await import('../js/ui/dom.js');
  for (const n of ['home', 'practice', 'library', 'errors', 'progress', 'settings', 'sound', 'close', 'plus', 'back', 'forward', 'search', 'book', 'compass', 'target', 'check', 'map', 'inbox', 'star', 'history']) assert(ICON_NAMES.includes(n), n);
  const { readdir, readFile } = await import('node:fs/promises');
  const used = new Set();
  for (const dir of ['js/views', 'js/ui', 'js']) {
    for (const e of await readdir(url(dir), { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.js')) continue;
      for (const m of (await readFile(url(`${dir}/${e.name}`), 'utf8')).matchAll(/\bicon\('([a-z]+)'/g)) used.add(m[1]);
      for (const m of (await readFile(url(`${dir}/${e.name}`), 'utf8')).matchAll(/icon:\s*'([a-z]+)'/g)) used.add(m[1]);
    }
  }
  assertEqual([...used].filter((n) => !ICON_NAMES.includes(n)), [], 'iconos usados que no existen:');
  assert(used.size >= 8);
});

test('iconos: los trazos son SVG válidos (solo comandos y números de rutas)', async () => {
  if (!isNode) throw new Skip('requiere Node');
  const src = await readText('js/ui/dom.js');
  const body = src.slice(src.indexOf('const ICONS = {'), src.indexOf('export const ICON_NAMES'));
  const paths = [...body.matchAll(/^\s+[a-z]+:\s*'([^']+)',?$/gm)].map((m) => m[1]);
  assert(paths.length >= 20);
  for (const d of paths) assert(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/.test(d) && /^M/.test(d), d);
});

test('marca: el isotipo del código y el de la pantalla de arranque son el mismo y los PNG respetan la paleta', async () => {
  if (!isNode) throw new Skip('requiere Node');
  const { LOGO_BUBBLE, LOGO_L } = await import('../js/ui/dom.js');
  const html = await readText('index.html');
  assert(html.includes(`d="${LOGO_BUBBLE}"`) && html.includes(`d="${LOGO_L}"`), 'splash y logoMark() deben coincidir');
  assert(html.includes('Polski') && html.includes('Lab'));
  const { readFile } = await import('node:fs/promises');
  const { inflateSync } = await import('node:zlib');
  const decode = (buf) => {
    assertEqual(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const w = buf.readUInt32BE(16);
    let off = 8; const idat = [];
    while (off < buf.length) { const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8); if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len)); off += 12 + len; }
    const raw = inflateSync(Buffer.concat(idat));
    const px = (x, y) => { const o = y * (w * 4 + 1) + 1 + x * 4; return [raw[o], raw[o + 1], raw[o + 2], raw[o + 3]]; };
    return { w, px, raw };
  };
  for (const [file, size, rounded] of [['icon-192.png', 192, true], ['icon-512.png', 512, true], ['icon-maskable-512.png', 512, false], ['apple-touch-icon.png', 180, false]]) {
    const { w, px, raw } = decode(await readFile(url(`icons/${file}`)));
    assertEqual(w, size, file);
    assertEqual(px(Math.floor(w / 2), 2).slice(0, 3), [0x0f, 0x5a, 0x61], `${file}: fondo petróleo`);
    assertEqual(px(0, 0)[3] === 0, rounded, `${file}: esquinas ${rounded ? 'transparentes' : 'llenas'}`);
    let cream = 0;
    for (let y = 0; y < w; y += 4) for (let x = 0; x < w; x += 4) { const p = px(x, y); if (p[3] === 255 && p[0] === 0xfa && p[1] === 0xf6 && p[2] === 0xee) cream += 1; }
    const share = cream / ((w / 4) ** 2);
    assert(share > 0.08 && share < 0.4, `${file}: el globo ocupa ${(share * 100).toFixed(0)} %`);
  }
});

test('navegación: barra inferior en móvil y tablet, barra lateral solo desde 1024 px, con zonas seguras', async () => {
  const css = stripComments(await readText('css/base.css'));
  assert(/@media \(min-width: 1024px\)\s*\{[\s\S]*#nav\s*\{[^}]*top:\s*0[^}]*width:\s*var\(--rail-w\)/.test(css), 'barra lateral ≥ 1024 px');
  assert(!/@media \(min-width: (?:[1-9]\d{0,2}|10[01]\d|102[0-3])px\)\s*\{[^}]*#nav\s*\{[^}]*width:\s*var\(--rail-w\)/.test(css), 'no antes de 1024 px');
  assert(/env\(safe-area-inset-bottom\)/.test(css) && /env\(safe-area-inset-top\)/.test(css));
  assert(/#nav \.nav-brand, #nav \.nav-extra \{ display: none; \}/.test(css), 'marca y accesos secundarios ocultos en móvil');
  assert(/body\.no-nav #app/.test(css), 'sesiones a pantalla completa sin barra lateral');
  assert(/\.page-head\s*\{[^}]*position:\s*sticky/.test(css), 'cabecera fija');
  assert(/@media \(min-width: 768px\)\s*\{\s*:root\s*\{\s*--content-w:\s*720px/.test(css), 'ancho de tablet');
  const tokens = await readText('css/tokens.css');
  assert(/--rail-w:\s*248px/.test(tokens) && /--content-w:\s*640px/.test(tokens));
});

// --- Etapa 4: experiencias de aprendizaje ---
test('dominio visual: el indicador de 4 puntos refleja cada nivel calculado, de menos a más', async () => {
  const { masteryFill, MASTERY_DOTS, MASTERY_LEVELS } = await import('../js/services/mastery.js');
  assertEqual(MASTERY_DOTS, 4);
  assertEqual(MASTERY_LEVELS.map(masteryFill), [0, 1, 2, 3, 4]);
  assertEqual(masteryFill('desconocido'), 0);
});

test('aprendizaje: estilos de tarjeta de vocabulario, pregunta, feedback, pronunciación e indicador de reproducción', async () => {
  const css = stripComments(await readText('css/components.css'));
  for (const sel of ['.vocab-card', '.vocab-pl', '.vocab-es', '.q-card', '.fb-head', '.pron', '.pron-approx', '.mastery', '.eq', '.player.playing .eq', '.listen-options .btn.right', '.listen-options .btn.wrong', '.cat-icon']) {
    assert(css.includes(sel), `falta ${sel}`);
  }
  assert(/@keyframes eq\b/.test(css) && /animation:\s*eq\b/.test(css), 'animación del ecualizador');
  assert(/\.vocab-pl\s*\{[^}]*font-family:\s*var\(--font-display\)/.test(css), 'palabra polaca en serif');
  assert(/\.pron\s*\{[^}]*var\(--primary-soft\)[^}]*var\(--primary-soft-ink\)/.test(css), 'pronunciación con el par de color comprobado');
  const base = stripComments(await readText('css/base.css'));
  assert(/prefers-reduced-motion/.test(base) && /animation-duration:\s*\.01ms/.test(base), 'sin animaciones si el usuario lo pide');
});

// --- Etapa 5: pulido y verificación ---
test('pulido: ningún color suelto en base.css ni components.css (todo sale de los tokens)', async () => {
  const css = stripComments(await readText('css/base.css') + await readText('css/components.css'));
  assertEqual(css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], []);
  assert(!/\b(?:red|blue|green|black|white)\b\s*[;}]/.test(css), 'sin colores con nombre');
});

test('pulido: las vistas no llevan estilos en línea estáticos (solo anchos y alturas calculados)', async () => {
  if (!isNode) throw new Skip('requiere Node');
  const { readdir, readFile } = await import('node:fs/promises');
  const offenders = [];
  for (const dir of ['js/views', 'js/ui']) {
    for (const f of await readdir(url(dir))) {
      const src = await readFile(url(`${dir}/${f}`), 'utf8');
      for (const m of src.matchAll(/style:\s*(['"`])([^'"`]*)\1/g)) if (!/^(width|height):\$\{[^}]+\}%$/.test(m[2])) offenders.push(`${dir}/${f}: ${m[2]}`);
    }
  }
  assertEqual(offenders, []);
});

test('pulido: campos de al menos 16 px (Safari no hace zoom) y objetivos táctiles de al menos 44 px', async () => {
  const css = stripComments(await readText('css/components.css') + await readText('css/base.css'));
  assert(/body\s*\{[^}]*font:\s*17px/.test(css), 'texto base de 17 px');
  const fields = css.match(/input\[type='text'\][^{]*\{[^}]*\}/)[0];
  assert(!/font-size/.test(fields), 'los campos heredan los 17 px (sin reducirlos)');
  const minOf = (sel) => Number((css.match(new RegExp(`${sel.replace(/[.[\]'=()]/g, '\\$&')}[^{]*\\{[^}]*min-height:\\s*(\\d+)px`))?.[1]) ?? 0);
  for (const sel of ['.btn', '.chip', '.seg button', '.token', '.player .seg button']) assert(minOf(sel) >= 44, `${sel}: ${minOf(sel)} px`);
  assert(/\.btn-icon\s*\{[^}]*min-width:\s*48px/.test(css));
  assert(/\.row-touch\s*\{[^}]*min-height:\s*48px/.test(css));
});

test('pulido: el color de la barra del navegador coincide con el fondo de cada tema, también con el tema forzado', async () => {
  const { light, dark } = await themes();
  const html = await readText('index.html');
  assert(html.includes(`content="${light['--bg']}" media="(prefers-color-scheme: light)"`) && html.includes(`content="${dark['--bg']}" media="(prefers-color-scheme: dark)"`));
  const theme = await readText('js/ui/theme.js');
  assert(theme.includes(`light: '${light['--bg']}'`) && theme.includes(`dark: '${dark['--bg']}'`), 'theme.js usa los mismos colores');
  const manifest = JSON.parse(await readText('manifest.webmanifest'));
  assertEqual([manifest.theme_color, manifest.background_color], [light['--bg'], light['--bg']]);
});

test('pulido: los enlaces con clase no cambian de color al pasar el ratón por el estilo global', async () => {
  const css = stripComments(await readText('css/base.css'));
  assert(/a:not\(\[class\]\):hover/.test(css) && !/(^|\n)a:hover/.test(css));
});
