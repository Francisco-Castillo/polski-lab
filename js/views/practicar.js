import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead, emptyState } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { getSettings } from '../services/settings.js';
import { startSession, getUnfinishedSession, buildQueue, MODES } from '../services/session.js';

const DESCRIPTIONS = {
  study: 'Repaso, recuperación, errores y frases. Unos 10–15 minutos.',
  review: 'Solo lo que toca repasar hoy, sin ver la traducción.',
  errors: 'Ejercicios generados a partir de tus errores sin resolver.',
  sentences: 'Ordena palabras y construye frases en polaco.',
};

export default async function practicar(root) {
  const { db } = ctx;
  root.append(pageHead('Practicar'));
  const unfinished = await getUnfinishedSession(db);
  if (unfinished) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Tienes una sesión a medias'),
      h('p', { class: 'muted' }, `${MODES[unfinished.mode]}: ${unfinished.index} de ${unfinished.queue.length}.`),
      h('a', { class: 'btn btn-primary btn-block', href: `#/sesion/${encodeURIComponent(unfinished.id)}` }, 'Continuar')));
  }

  async function launch(mode, newCount = 0) {
    const session = await startSession(db, mode, { newCount });
    if (session) return go(`/sesion/${encodeURIComponent(session.id)}`);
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
    const count = (await buildQueue(db, mode)).length;
    root.append(h('div', { class: 'card' },
      h('h2', {}, MODES[mode]), h('p', { class: 'muted' }, DESCRIPTIONS[mode]),
      h('button', { class: `btn btn-block ${mode === 'study' ? 'btn-primary' : ''}`, onclick: () => launch(mode) },
        count ? `Empezar (${count} ejercicios)` : 'Empezar')));
  }
  root.append(offer);
}
