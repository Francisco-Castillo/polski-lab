import { ctx } from '../app.js';
import { h, icon } from '../ui/dom.js';
import { pageHead, emptyState } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { getSettings } from '../services/settings.js';
import { startSession, getUnfinishedSession, buildQueue, MODES, modeLabel } from '../services/session.js';
import { dailyStatus } from '../services/daily.js';

const MODE_ICONS = { daily: 'star', quick: 'timer', study: 'layers', review: 'refresh', errors: 'errors', sentences: 'blocks', transform: 'swap', conjugation: 'bolt' };
/** Título de tarjeta con un pequeño icono distintivo (decorativo: el texto ya dice de qué trata). */
const title = (name, text) => h('h2', { class: 'with-icon' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, icon(name, 20)), text);

const DESCRIPTIONS = {
  daily: '5 preguntas distintas cada día: repaso, error, conjugación, escucha y frase. Sin presión.',
  quick: 'Unas 8 preguntas mezcladas, para cuando tienes pocos minutos.',
  study: 'Repaso, recuperación, errores y frases. Unos 10–15 minutos.',
  review: 'Solo lo que toca repasar hoy, sin ver la traducción.',
  errors: 'Ejercicios generados a partir de tus errores sin resolver.',
  sentences: 'Ordena palabras y construye frases en polaco.',
  transform: 'Cambia pronombre, tiempo o número usando lo que ya conoces.',
  conjugation: 'Completa la forma de cada persona, en presente y pasado, con tus verbos.',
};

export default async function practicar(root) {
  const { db } = ctx;
  root.append(pageHead('Practicar'));
  const unfinished = await getUnfinishedSession(db);
  if (unfinished) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Tienes una sesión a medias'),
      h('p', { class: 'muted' }, `${modeLabel(unfinished.mode)}: ${unfinished.index} de ${unfinished.queue.length}.`),
      h('a', { class: 'btn btn-primary btn-block', href: `#/sesion/${encodeURIComponent(unfinished.id)}` }, 'Continuar')));
  }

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

  for (const mode of Object.keys(MODES)) {
    const daily = mode === 'daily' ? dailyStatus(await db.getAll('sessions')) : null;
    const count = daily ? 0 : (await buildQueue(db, mode)).length;
    root.append(h('div', { class: 'card' },
      title(MODE_ICONS[mode], MODES[mode]), h('p', { class: 'muted' }, DESCRIPTIONS[mode]),
      h('button', { class: `btn btn-block ${mode === 'study' ? 'btn-cta' : ''}`, onclick: () => launch(mode) },
        daily?.state === 'done' ? 'Hecho hoy ✓' : daily?.state === 'doing' ? 'Continuar el reto' : count ? `Empezar (${count} ejercicios)` : 'Empezar')));
  }
  root.append(h('div', { class: 'card' }, title('lifebuoy', 'Supervivencia en Polonia'),
    h('p', { class: 'muted' }, 'Supermercado, transporte, restaurante, farmacia… frases y diálogos para el día a día.'),
    h('a', { class: 'btn btn-block', href: '#/supervivencia' }, 'Ver situaciones')));
  root.append(h('div', { class: 'card' }, title('book', 'Diario en polaco'),
    h('p', { class: 'muted' }, 'Escribe 3 a 5 frases al día. Tu texto original se conserva siempre tal cual.'),
    h('a', { class: 'btn btn-block', href: '#/diario' }, 'Abrir diario')));
  root.append(h('div', { class: 'card' }, title('table', 'Conjugación de verbos'),
    h('p', { class: 'muted' }, 'Tabla de presente y pasado de cada verbo, con las variantes de género.'),
    h('a', { class: 'btn btn-block', href: '#/conjugacion' }, 'Ver verbos')));
  root.append(h('div', { class: 'card' }, title('sound', 'Sonidos polacos'),
    h('p', { class: 'muted' }, 'ą, ć, ę, ł, sz, cz, rz… con audio, ejemplos y práctica de escucha.'),
    h('a', { class: 'btn btn-block', href: '#/sonidos' }, 'Entrenar sonidos')));
  root.append(offer);
}
