// Helpers de DOM. Todo el contenido dinámico se inserta como texto (nunca como HTML).
const SVG_NS = 'http://www.w3.org/2000/svg';

function append(el, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) child.forEach((c) => append(el, c));
  else el.append(child instanceof Node ? child : document.createTextNode(String(child)));
}

/** h('button', { class: 'btn', onclick: fn }, 'Texto') */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list' && key !== 'form') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

/** Como parent.append, pero ignora null/false y aplana listas (el append nativo escribiría "null"). */
export function add(parent, ...children) {
  append(parent, children);
  return parent;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// Iconografía propia de Polski Lab: trazos de línea sobre una rejilla de 24 px (trazo redondeado de 1,75).
const ICONS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  practice: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5v7l6-3.5z',
  library: 'M3 5.5C5.6 4.4 9 4.6 12 6.6c3-2 6.4-2.2 9-1.1v13c-2.6-1.1-6-.9-9 1.1-3-2-6.4-2.2-9-1.1zM12 6.6v13',
  errors: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16.5h.01',
  progress: 'M5 20v-7M12 20V5M19 20V10',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-4l-.3 3a7 7 0 0 0-1.7 1l-2.4-1-2 3.4L6.1 11a7 7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 3h4l.3-3a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6c.1-.3.1-.7.1-1z',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  book: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8z',
  layers: 'M12 4l9 4.5-9 4.5-9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5',
  refresh: 'M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5',
  blocks: 'M4 6h7v5H4zM13 6h7v5h-7zM8 13h8v5H8z',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
  table: 'M4 5h16v14H4zM4 10h16M10 10v9',
  bolt: 'M13 3L5 13h6l-1 8 8-10h-6z',
  lifebuoy: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6',
  timer: 'M9 3h6M12 8v5l3 2M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  history: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
};
export const ICON_NAMES = Object.keys(ICONS);

export function icon(name, size = 22) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICONS[name] ?? '');
  svg.append(path);
  return svg;
}

/**
 * Marca de Polski Lab: un globo de conversación con la «ł» (la letra polaca que no existe en español).
 * Los colores salen de CSS (.logo-bubble, .logo-l) para respetar el modo claro y oscuro.
 */
/** Bandera de Polonia (blanco arriba, rojo abajo) en SVG propio: los emojis de bandera no se ven en todos los sistemas. */
export function flagPL(width = 26) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 10');
  svg.setAttribute('width', width);
  svg.setAttribute('height', width * 0.625);
  svg.setAttribute('class', 'flag');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Bandera de Polonia');
  const rect = (y, fill) => {
    const r = document.createElementNS(SVG_NS, 'rect');
    r.setAttribute('width', 16); r.setAttribute('height', 5); r.setAttribute('y', y); r.setAttribute('fill', fill);
    return r;
  };
  svg.append(rect(0, '#ffffff'), rect(5, '#dc143c'));
  return svg;
}

export function logoMark(size = 32) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'logo-mark');
  const bubble = document.createElementNS(SVG_NS, 'path');
  bubble.setAttribute('class', 'logo-bubble');
  bubble.setAttribute('d', LOGO_BUBBLE);
  const l = document.createElementNS(SVG_NS, 'path');
  l.setAttribute('class', 'logo-l');
  l.setAttribute('d', LOGO_L);
  svg.append(bubble, l);
  return svg;
}
export const LOGO_BUBBLE = 'M16 8h32a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10H30L17 59V48h-1A10 10 0 0 1 6 38V18A10 10 0 0 1 16 8z';
export const LOGO_L = 'M33 16.5v25.5M27 36l12-7';

/** Anillo de progreso (SVG): `value` de `total`. El arco usa --primary sobre un fondo suave. */
export function progressRing(value, total, { size = 104, stroke = 10 } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', 'ring');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${value} de ${total}`);
  const mk = (cls, dash) => {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', size / 2); circle.setAttribute('cy', size / 2); circle.setAttribute('r', r);
    circle.setAttribute('fill', 'none'); circle.setAttribute('stroke-width', stroke); circle.setAttribute('class', cls);
    if (dash !== undefined) {
      circle.setAttribute('stroke-dasharray', `${dash} ${c}`);
      circle.setAttribute('stroke-linecap', 'round');
      circle.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
    }
    return circle;
  };
  svg.append(mk('ring-track'));
  if (total > 0 && value > 0) svg.append(mk('ring-arc', Math.min(1, value / total) * c));
  return svg;
}

/** Cuenta de 0 al valor final en el elemento (≈600 ms). Con «reducir movimiento» muestra el valor directamente. */
export function countUp(el, to, ms = 600) {
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (reduce || !to || typeof requestAnimationFrame !== 'function') { el.textContent = String(to); return; }
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    el.textContent = String(Math.round(to * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
