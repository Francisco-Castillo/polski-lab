// Entrenamiento de sonidos polacos: lista, detalle de cada sonido y discriminación auditiva.
// El contenido (explicaciones, ejemplos, aproximaciones) lo aporta la persona o un paquete importado;
// la app no lo inventa. Un sonido sin contenido lo dice.
import { ctx } from '../app.js';
import { h, add, clear, icon } from '../ui/dom.js';
import { pageHead, audioPlayer, pronunciationCard, speakButton, emptyState, feedbackHead } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { soundEntries, buildDiscrimination, SOUNDS } from '../services/pronunciation.js';
import { recordMistake } from '../services/mistakes.js';
import { saveListenSession } from '../services/session.js';
import { normalizeStrict } from '../services/text.js';
import { clipsFor, playClip } from '../services/sound-clips.js';

export default async function sonidos(root, { params, path }) {
  if (path === '/sonidos/escuchar') return listen(root);
  if (params[0]) return detail(root, params[0]);
  return list(root);
}

async function list(root) {
  const items = await ctx.db.getAll('items');
  const entries = soundEntries(items);
  const pairs = buildDiscrimination(items, { count: Infinity }).length;
  const hasContent = (e) => e.item || clipsFor(e.sound).length;
  const withContent = entries.filter(hasContent).length;
  add(root,
    pageHead('Sonidos polacos', { back: '#/practicar' }),
    h('p', { class: 'muted' }, 'Los sonidos que más cuestan a un hispanohablante. Escucha, compara y practica.'),
    h('div', { class: 'cat-grid' }, entries.map((e) => h('a', {
      class: `btn btn-big sound-tile${hasContent(e) ? '' : ' empty'}`, href: `#/sonidos/${encodeURIComponent(e.sound)}`,
      'aria-label': `Sonido ${e.sound}${hasContent(e) ? '' : ' (sin contenido)'}`,
    }, e.sound))),
    withContent < SOUNDS.length ? h('p', { class: 'muted small' }, `${withContent} de ${SOUNDS.length} sonidos tienen contenido. Los demás aparecen atenuados.`) : null,
    h('div', { class: 'card' }, h('h2', {}, 'Escuchar y elegir'),
      h('p', { class: 'muted' }, pairs
        ? `Oyes una palabra y eliges cuál es entre dos que se confunden (${pairs} pares disponibles).`
        : 'Necesita palabras con pares que se confunden (campo «minimalPairs» en vocabulario). Aún no tienes ninguno.'),
      pairs ? h('a', { class: 'btn btn-cta btn-block', href: '#/sonidos/escuchar' }, 'Empezar') : null));
}

async function detail(root, sound) {
  const items = await ctx.db.getAll('items');
  const entry = soundEntries(items).find((e) => e.sound === sound);
  root.append(pageHead(`Sonido «${sound}»`, { back: '#/sonidos' }));
  if (!entry) return root.append(emptyState('Ese sonido no está en la lista.'));
  const it = entry.item;
  const clips = clipsFor(sound);
  if (it) {
    add(root,
      it.es ? h('div', { class: 'sub' }, it.es) : null,
      it.explanation ? h('div', { class: 'card' }, it.explanation) : null,
      pronunciationCard(it),
      it.examples?.length ? h('h3', {}, 'Ejemplos') : null,
      (it.examples ?? []).map((x) => h('div', { class: 'card flat' },
        h('div', { class: 'example' }, h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null)),
        audioPlayer(x.pl, { parts: false }), pronunciationCard(x))),
      it.notes ? h('div', { class: 'card flat' }, it.notes) : null);
  } else if (!clips.length) {
    root.append(emptyState(`Aún no hay contenido para «${sound}». Importa un paquete de sonidos: un apunte con categoría «sonidos» y título «${sound}».`,
      h('a', { class: 'btn', href: '#/importar' }, 'Importar')));
  }
  if (clips.length) {
    root.append(h('h3', {}, 'Grabaciones'),
      h('p', { class: 'muted small' }, 'Palabras con este sonido, dichas por una hablante nativa (tres veces cada una).'),
      h('ul', { class: 'list' }, clips.map((c) => h('li', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'title pl', lang: 'pl' }, c.pl), h('div', { class: 'muted small' }, c.es)),
        h('button', {
          class: 'btn btn-icon', type: 'button', 'aria-label': `Escuchar la grabación de ${c.pl}`,
          onclick: () => playClip(c.url).catch((err) => toast(err.message, { ms: 6000 })),
        }, icon('sound'))))));
  }
  const own = items.filter((i) => i.type === 'word' && normalizeStrict(i.pl).includes(sound)).slice(0, 8);
  if (own.length) {
    root.append(h('h3', {}, `Palabras de tu biblioteca que contienen «${sound}»`),
      h('ul', { class: 'list' }, own.map((w) => h('li', { class: 'row' },
        h('a', { class: 'grow', href: `#/biblioteca/item/${encodeURIComponent(w.id)}` }, h('div', { class: 'title' }, w.pl), h('div', { class: 'muted small' }, w.es ?? '')),
        speakButton(w.pl)))));
  }
}

async function listen(root) {
  const { db } = ctx;
  const questions = buildDiscrimination(await db.getAll('items'), { count: 10 });
  root.append(pageHead('Escuchar y elegir', { back: '#/sonidos' }));
  if (!questions.length) return root.append(emptyState('No hay palabras con pares que se confunden («minimalPairs»).'));
  const body = h('div');
  root.append(body);
  let index = 0;
  let right = 0;
  const runId = `ses-listen-${Date.now().toString(36)}`;
  const startedAt = new Date().toISOString();
  const answers = [];

  function show() {
    clear(body);
    if (index >= questions.length) {
      return body.append(h('div', { class: 'card' }, h('h2', {}, 'Terminado'),
        h('p', {}, `${right} de ${questions.length} correctas.`),
        h('p', { class: 'muted small' }, 'Los fallos quedaron registrados en Errores (comprensión). Esta práctica cuenta en el mapa de conocimientos, pero no cambia tu calendario de repaso.'),
        h('div', { class: 'btn-row' }, h('a', { class: 'btn btn-cta', href: '#/sonidos' }, 'Volver'))));
    }
    const q = questions[index];
    const feedback = h('div');
    const buttons = q.options.map((opt) => h('button', { class: 'btn btn-big', type: 'button', lang: 'pl', onclick: () => choose(opt) }, opt));
    body.append(h('div', { class: 'muted small' }, `${index + 1} / ${questions.length}`),
      h('p', {}, 'Escucha y elige la palabra:'), audioPlayer(q.audio, { parts: false }),
      h('div', { class: 'listen-options' }, buttons), feedback);

    async function choose(opt) {
      buttons.forEach((b) => b.setAttribute('disabled', ''));
      answers.push({ question: q, chosen: opt, at: new Date().toISOString() });
      try { await saveListenSession(db, runId, answers, { startedAt }); } catch { /* el registro de la ronda no debe impedir seguir */ }
      buttons.forEach((b) => { if (b.textContent === q.answer) b.classList.add('right'); else if (b.textContent === opt) b.classList.add('wrong'); });
      if (opt === q.answer) {
        right += 1;
        feedback.append(h('div', { class: 'card ok' }, feedbackHead('ok', '¡Correcto!')));
      } else {
        feedback.append(h('div', { class: 'card bad' }, feedbackHead('bad', `Era «${q.answer}».`)));
        try {
          await recordMistake(db, { itemId: q.itemId, category: 'comprension', userAnswer: opt, expected: q.answer });
        } catch (err) { toast(`No se pudo registrar el error: ${err.message}`, { ms: 6000 }); }
      }
      feedback.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-cta', onclick: () => { index += 1; show(); } }, 'Siguiente')));
    }
  }
  show();
}
