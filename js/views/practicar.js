import { ctx } from '../app.js';
import { h, icon } from '../ui/dom.js';
import { pageHead, emptyState } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { getSettings } from '../services/settings.js';
import { startSession, getUnfinishedSession, buildQueue, MODES, modeLabel } from '../services/session.js';
import { dailyStatus } from '../services/daily.js';

const MODE_ICONS = { daily: 'star', quick: 'timer', study: 'layers', review: 'refresh', errors: 'errors', sentences: 'blocks', transform: 'swap', conjugation: 'bolt' };

const DESCRIPTIONS = {
  daily: '5 preguntas distintas cada día: repaso, error, conjugación, escucha y frase. Sin presión.',
  quick: 'Unas 8 preguntas mezcladas, para cuando tienes pocos minutos.',
  study: 'Repaso, recuperación, errores y frases. Unos 10–15 minutos.',
  review: 'Solo lo que toca repasar hoy, sin ver la traducción.',
  errors: 'Ejercicios generados a partir de tus errores sin resolver.',
  sentences: 'Ordena palabras y construye frases en polaco.',
  transform: 'Cambia pronombre, tiempo o número usando lo que ya conoces.',
  conjugation: 'Completa la forma de cada persona, en presente, pasado y futuro, con tus verbos.',
};

// Lugares que se exploran fuera de las sesiones: icono, título, descripción corta y destino.
const EXPLORE = [
  { icon: 'lifebuoy', title: 'Supervivencia en Polonia', text: 'Supermercado, transporte, restaurante, farmacia…', href: '#/supervivencia' },
  { icon: 'book', title: 'Diario en polaco', text: 'Escribe 3 a 5 frases al día.', href: '#/diario' },
  { icon: 'table', title: 'Conjugación de verbos', text: 'Presente, pasado y futuro; imperfectivo y perfectivo.', href: '#/conjugacion' },
  { icon: 'sound', title: 'Sonidos polacos', text: 'ą, ć, ę, ł, sz, cz, rz… con audio y escucha.', href: '#/sonidos' },
];

const section = (text) => h('h2', { class: 'section-label' }, text);

export default async function practicar(root) {
  const { db } = ctx;
  root.append(pageHead('Practicar'));
  const unfinished = await getUnfinishedSession(db);

  async function launch(mode, newCount = 0) {
    const session = await startSession(db, mode, { newCount });
    if (session) return go(`/sesion/${encodeURIComponent(session.id)}`);
    if (mode === 'daily') return toast('Ya hiciste el reto de hoy. ¡Vuelve mañana!', { ms: 5000 });
    const pending = (await db.getAll('items')).some((i) => i.status === 'pending');
    toast(pending && mode === 'study'
      ? 'No hay nada que repasar todavía. Prueba a incorporar contenido nuevo.'
      : 'No hay nada para practicar en este modo por ahora.', { ms: 5000 });
    if (pending && mode === 'study') showNewOffer();
  }

  const offer = h('div');
  function showNewOffer() {
    const n = getSettings().newItemsPerSession || 3;
    offer.replaceChildren(emptyState(`Puedes empezar con ${n} elementos nuevos de tu biblioteca.`,
      h('button', { class: 'btn btn-primary', onclick: () => launch('study', n) }, `Aprender ${n} nuevos`)));
  }

  // Estado de cada modo (el reto diario no se cuenta como cola: tiene su propio estado).
  const daily = dailyStatus(await db.getAll('sessions'));
  const counts = {};
  for (const mode of Object.keys(MODES)) counts[mode] = mode === 'daily' ? 0 : (await buildQueue(db, mode)).length;

  // Un solo protagonista: la sesión a medias, si no el reto de hoy y, si ya está hecho, la sesión de estudio.
  let heroMode = null;
  if (unfinished) {
    root.append(h('section', { class: 'hero practice-hero', 'aria-label': 'Sesión a medias' },
      h('div', { class: 'eyebrow' }, 'Sesión a medias'), h('h2', {}, modeLabel(unfinished.mode)),
      h('p', {}, `Llevas ${unfinished.index} de ${unfinished.queue.length} preguntas.`),
      h('div', { class: 'hero-actions' }, h('a', { class: 'btn btn-cta', href: `#/sesion/${encodeURIComponent(unfinished.id)}` }, 'Continuar'))));
  } else {
    heroMode = daily.state === 'done' ? 'study' : 'daily';
    const isDaily = heroMode === 'daily';
    const label = isDaily ? (daily.state === 'doing' ? 'Continuar el reto' : 'Empezar el reto')
      : counts.study ? `Empezar (${counts.study} ejercicios)` : 'Empezar';
    root.append(h('section', { class: 'hero practice-hero', 'aria-label': isDaily ? 'Reto de hoy' : 'Sesión recomendada' },
      h('div', { class: 'eyebrow' }, isDaily ? 'Reto de hoy' : 'Reto de hoy hecho ✓ · Te recomendamos'),
      h('h2', {}, MODES[heroMode]), h('p', {}, DESCRIPTIONS[heroMode]),
      h('div', { class: 'hero-actions' }, h('button', { class: 'btn btn-cta', onclick: () => launch(heroMode) }, label))));
  }

  const tile = (mode) => {
    const isDaily = mode === 'daily';
    const status = isDaily
      ? (daily.state === 'done' ? 'Hecho hoy ✓' : daily.state === 'doing' ? 'En curso' : '5 preguntas')
      : counts[mode] ? `${counts[mode]} ejercicios` : 'Nada por ahora';
    const empty = !isDaily && !counts[mode];
    return h('button', { type: 'button', class: `tile ${empty ? 'is-empty' : ''}`, onclick: () => launch(mode), title: DESCRIPTIONS[mode] },
      h('span', { class: 'tile-ico', 'aria-hidden': 'true' }, icon(MODE_ICONS[mode], 24)),
      h('span', { class: 'tile-name' }, MODES[mode]),
      h('span', { class: 'tile-meta' }, status),
      h('span', { class: 'tile-desc' }, DESCRIPTIONS[mode]));
  };
  root.append(section('Sesiones'), h('div', { class: 'tile-grid' },
    Object.keys(MODES).filter((m) => m !== heroMode).map(tile)));

  root.append(section('Explorar'), h('nav', { class: 'link-list', 'aria-label': 'Explorar' },
    EXPLORE.map((x) => h('a', { class: 'row-link', href: x.href },
      h('span', { class: 'tile-ico', 'aria-hidden': 'true' }, icon(x.icon, 22)),
      h('span', { class: 'grow' }, h('span', { class: 'row-link-title' }, x.title), h('span', { class: 'row-link-text' }, x.text)),
      icon('forward', 18)))));
  root.append(offer);
}
