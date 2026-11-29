// Ejecución de una sesión de práctica (cualquier modo). El avance se guarda en cada respuesta.
import { ctx } from '../app.js';
import { h, add, clear, icon } from '../ui/dom.js';
import { MISTAKE_LABELS, STATUS_LABELS, speakButton, audioPlayer, pronunciationCard } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { checkAnswer, suggestMistakeCategory, detectionOf } from '../services/answers.js';
import { getSettings } from '../services/settings.js';
import { normalizeStrict } from '../services/text.js';
import { submitAnswer, finishSession, addNewToSession, sessionSummary, STEP_LABELS } from '../services/session.js';
import { MISTAKE_CATEGORIES } from '../data/schema.js';

export default async function sesion(root, { params: [id] }) {
  const { db } = ctx;
  let session = await db.get('sessions', id);
  if (!session?.queue) {
    root.append(h('div', { class: 'card bad' }, h('p', {}, 'No se encontró la sesión.'), h('a', { class: 'btn', href: '#/practicar' }, 'Volver')));
    return;
  }
  let busy = false;

  async function save(fn) {
    if (busy) return;
    busy = true;
    try {
      session = await fn();
    } catch (err) {
      toast(`No se pudo guardar: ${err.message}`, { ms: 6000 });
    } finally {
      busy = false;
    }
    render();
  }

  function header() {
    const pct = session.queue.length ? (session.index / session.queue.length) * 100 : 100;
    return h('div', { class: 'session-head' },
      h('a', { class: 'btn btn-icon', href: '#/inicio', 'aria-label': 'Salir (tu avance queda guardado)' }, icon('close')),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h('div', { style: `width:${pct}%` })),
      h('span', { class: 'muted small' }, `${Math.min(session.index + 1, session.queue.length)} / ${session.queue.length}`));
  }

  async function render() {
    clear(root);
    if (session.index >= session.queue.length) return renderSummary();
    root.append(header());
    const step = session.queue[session.index];
    root.append(h('div', { class: 'step-label' }, STEP_LABELS[step.step] ?? ''));
    if (step.exercise.kind === 'learn') await renderLearn(step.exercise);
    else renderQuestion(step, step.exercise.itemId ? await db.get('items', step.exercise.itemId) : null);
  }

  async function renderLearn(e) {
    const item = await db.get('items', e.itemId);
    if (!item) return save(() => submitAnswer(db, session, { result: 'good' }));
    add(root,
      h('div', { class: 'prompt' }, item.pl),
      h('div', { class: 'sub' }, item.es ?? ''),
      audioPlayer(item.pl),
      pronunciationCard(item),
      item.explanation ? h('div', { class: 'card flat' }, item.explanation) : null,
      (item.examples ?? []).slice(0, 3).map((x) => h('div', { class: 'example' },
        h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), h('div', { class: 'muted small' }, x.es ?? '')), speakButton(x.pl))),
      h('p', { class: 'muted small' }, `Al continuar pasará a «${STATUS_LABELS.learning}» y se repasará mañana.`),
      h('button', { class: 'btn btn-primary btn-block btn-big', onclick: () => save(() => submitAnswer(db, session, { result: 'good' })) }, 'Entendido'));
  }

  function renderQuestion(step, item) {
    const e = step.exercise;
    // Después de responder: escuchar la forma correcta (también lenta o por partes) y compararla con
    // la aproximación escrita, si el elemento la tiene y la respuesta es precisamente ese elemento.
    const afterAudio = (matched) => {
      if (e.lang === 'pl') {
        const same = item && normalizeStrict(item.pl) === normalizeStrict(matched);
        return [audioPlayer(matched), same ? pronunciationCard(item) : null];
      }
      return e.speak ? [audioPlayer(e.speak)] : [];
    };
    const usesTokens = Array.isArray(e.words) && e.words.length > 0;
    const answerArea = h('div');
    const feedback = h('div');
    let getAnswer;
    let input = null;

    add(root,
      h('div', { class: 'prompt' }, e.prompt, e.speak ? speakButton(e.speak) : null),
      e.hint ? h('div', { class: 'sub' }, e.hint) : null,
      e.direction === 'pl-es' ? h('div', { class: 'sub' }, 'Escribe la traducción al español') : null,
      e.direction === 'es-pl' ? h('div', { class: 'sub' }, 'Escríbelo en polaco') : null,
      answerArea, feedback);

    if (usesTokens) {
      const chosen = [];
      const built = h('div', { class: 'built', 'aria-label': 'Tu frase' });
      const pool = h('div', { class: 'tokens' });
      const paint = () => {
        built.replaceChildren(...chosen.map((idx, pos) => h('button', {
          class: 'token', type: 'button', onclick: () => { chosen.splice(pos, 1); paint(); },
        }, e.words[idx])));
        pool.replaceChildren(...e.words.map((w, idx) => h('button', {
          class: `token ${chosen.includes(idx) ? 'used' : ''}`, type: 'button', disabled: chosen.includes(idx),
          onclick: () => { chosen.push(idx); paint(); },
        }, w)));
      };
      paint();
      getAnswer = () => chosen.map((i) => e.words[i]).join(' ');
      answerArea.append(built, pool);
    } else {
      input = h('input', {
        type: 'text', class: 'answer-input', lang: e.lang, autocomplete: 'off', autocapitalize: 'off',
        autocorrect: 'off', spellcheck: false, enterKeyHint: 'done', 'aria-label': 'Tu respuesta',
        placeholder: e.lang === 'pl' ? 'odpowiedź…' : 'respuesta…',
        onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); check(); } },
      });
      getAnswer = () => input.value;
      answerArea.append(input);
    }

    const actions = h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary btn-big', onclick: () => check() }, 'Comprobar'),
      h('button', { class: 'btn btn-big', onclick: () => reveal() }, 'No lo sé'));
    answerArea.append(actions);
    input?.focus();

    function lock() {
      actions.remove();
      input?.setAttribute('readonly', '');
      answerArea.querySelectorAll('.token').forEach((t) => t.setAttribute('disabled', ''));
    }

    function check() {
      const given = getAnswer();
      if (!given.trim()) return toast('Escribe tu respuesta o toca «No lo sé».');
      const result = checkAnswer(given, e.answers, { lang: e.lang, confusables: e.confusables });
      lock();
      result.correct ? showCorrect(result, given) : showWrong(result, given);
    }

    function reveal() {
      lock();
      showWrong({ correct: false, skipped: true, matched: e.answers[0] }, '');
    }

    function showCorrect(result, given) {
      const others = e.answers.filter((a) => a !== result.matched);
      feedback.append(h('div', { class: 'card ok' },
        h('strong', {}, '¡Correcto!'),
        result.diacriticsMissing ? h('div', { class: 'answer-line' }, `Se escribe: ${result.matched}`) : null,
        others.length ? h('div', { class: 'small' }, `También válido: ${others.join(' · ')}`) : null,
        afterAudio(result.matched)),
      h('p', { class: 'muted small', style: 'text-align:center' }, '¿Qué tan fácil fue?'),
      h('div', { class: 'grade-row' }, [['hard', 'Difícil'], ['good', 'Bien'], ['easy', 'Fácil']].map(([r, label]) =>
        h('button', { class: `btn btn-big ${r === 'good' ? 'btn-primary' : ''}`, onclick: () => save(() => submitAnswer(db, session, { result: r, userAnswer: given })) }, label))));
    }

    function showWrong(result, given) {
      const suggested = suggestMistakeCategory(result, e);
      let category = suggested;
      const catBox = h('div', { class: 'cat-grid', role: 'radiogroup', 'aria-label': 'Tipo de error' });
      const paintCats = () => catBox.replaceChildren(...MISTAKE_CATEGORIES.map((c) => h('button', {
        class: 'chip', type: 'button', role: 'radio', 'aria-pressed': String(c === category), 'aria-checked': String(c === category),
        onclick: () => { category = c; paintCats(); },
      }, MISTAKE_LABELS[c])));
      paintCats();
      const others = e.answers.filter((a) => a !== result.matched);
      feedback.append(h('div', { class: 'card bad' },
        result.skipped ? h('strong', {}, 'Respuesta:') : h('strong', {}, result.ambiguous
          ? 'Sin diacríticos podría ser otra palabra. Escríbela con sus diacríticos:'
          : result.confusable ? 'Esa es otra palabra (se parece, pero no es la pedida):' : 'No es correcto. Respuesta:'),
        h('div', { class: 'answer-line' }, result.matched),
        given ? h('div', { class: 'small' }, `Tu respuesta: ${given}`) : null,
        others.length ? h('div', { class: 'small' }, `También válido: ${others.join(' · ')}`) : null,
        afterAudio(result.matched)),
      h('p', { class: 'muted small' }, '¿Qué tipo de error fue? (toca para cambiarlo)'),
      catBox,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary btn-big', onclick: () => save(() => submitAnswer(db, session, { result: 'again', userAnswer: given, category, detection: detectionOf(result, { suggested, chosen: category }) })) }, 'Continuar'),
        !result.skipped ? h('button', { class: 'btn', onclick: () => save(() => submitAnswer(db, session, { result: 'good', userAnswer: given })) }, 'Mi respuesta también era válida') : null));
    }
  }

  async function renderSummary() {
    if (!session.finishedAt) session = await finishSession(db, session);
    const s = sessionSummary(session);
    const n = getSettings().newItemsPerSession;
    root.append(
      h('div', { class: 'page-head' }, h('h1', {}, '¡Sesión terminada!')),
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' }, h('div', { class: 'num' }, String(s.right)), 'bien'),
        h('div', { class: 'tile' }, h('div', { class: 'num' }, String(s.wrong)), 'para reforzar')),
      s.wrong ? h('p', { class: 'muted' }, 'Tus errores quedaron registrados y volverán a aparecer en tus prácticas.') : h('p', { class: 'muted' }, 'Muy bien. La constancia importa más que la cantidad.'),
      h('div', { class: 'btn-row' },
        session.mode === 'study' && n > 0 && !session.queue.some((q) => q.step === 'new')
          ? h('button', { class: 'btn', onclick: async () => {
            const next = await addNewToSession(db, session, n);
            if (!next) return toast('No hay contenido nuevo pendiente en tu biblioteca.');
            session = next; render();
          } }, `Añadir ${n} elementos nuevos`) : null,
        h('button', { class: 'btn btn-primary', onclick: () => go('/inicio') }, 'Terminar')));
  }

  await render();
}
