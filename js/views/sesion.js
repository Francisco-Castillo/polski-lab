// Ejecución de una sesión de práctica (cualquier modo). El avance se guarda en cada respuesta.
import { ctx } from '../app.js';
import { h, add, clear, icon, progressRing, countUp } from '../ui/dom.js';
import { MISTAKE_LABELS, STATUS_LABELS, playOptions, speakButton, audioPlayer, pronunciationCard, feedbackHead, vocabCard } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { checkAnswer, suggestMistakeCategory, detectionOf } from '../services/answers.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { speak } from '../services/speech.js';
import { normalizeStrict } from '../services/text.js';
import { shuffle } from '../services/exercises.js';
import { submitAnswer, finishSession, addNewToSession, sessionSummary, startSession, STEP_LABELS } from '../services/session.js';
import { MISTAKE_CATEGORIES } from '../data/schema.js';

/** Lo dicho antes en el diálogo (hasta 3 líneas), como burbujas; cada una se puede escuchar. */
function chat(dialogue) {
  if (!dialogue.context.length) return h('div', { class: 'chat muted small' }, `Empiezas tú${dialogue.title ? ` — ${dialogue.title}` : ''}.`);
  return h('div', { class: 'chat', 'aria-label': 'Conversación hasta ahora' }, dialogue.context.map((l) => h('div', { class: `bubble${l.speaker === dialogue.role ? ' mine' : ''}` },
    h('div', { class: 'speaker' }, l.speaker),
    h('div', { class: 'bubble-row' }, h('div', { class: 'grow' }, h('div', { class: 'pl', lang: 'pl' }, l.pl), l.es ? h('div', { class: 'muted small' }, l.es) : null), speakButton(l.pl)))));
}

/** Anima `el` desde la posición `from` (un DOMRect) hasta donde está ahora. Sin Web Animations o con movimiento reducido, no hace nada. */
function flyFrom(el, from) {
  if (!el?.animate || !from || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const to = el.getBoundingClientRect();
  const dx = from.left - to.left; const dy = from.top - to.top;
  if (!dx && !dy) return;
  el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
}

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
    // Reinicia la animación de entrada del paso (solo CSS; con «reducir movimiento» queda sin efecto).
    root.classList.remove('step-in'); void root.offsetWidth; root.classList.add('step-in');
    if (session.index >= session.queue.length) return renderSummary();
    root.append(header());
    const step = session.queue[session.index];
    root.append(h('div', { class: 'step-label' }, step.retry ? 'Otra vez: ahora con calma' : (STEP_LABELS[step.step] ?? '')));
    if (step.exercise.kind === 'learn') await renderLearn(step.exercise);
    else renderQuestion(step, step.exercise.itemId ? await db.get('items', step.exercise.itemId) : null);
  }

  async function renderLearn(e) {
    const item = await db.get('items', e.itemId);
    if (!item) return save(() => submitAnswer(db, session, { result: 'good' }));
    add(root,
      vocabCard(item),
      pronunciationCard(item),
      item.explanation ? h('div', { class: 'card flat' }, item.explanation) : null,
      (item.examples ?? []).slice(0, 3).map((x) => h('div', { class: 'example' },
        h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), h('div', { class: 'muted small' }, x.es ?? '')), speakButton(x.pl))),
      h('p', { class: 'muted small' }, `Al continuar pasará a «${STATUS_LABELS.learning}» y se repasará mañana.`),
      h('button', { class: 'btn btn-cta btn-block btn-big', onclick: () => save(() => submitAnswer(db, session, { result: 'good' })) }, 'Entendido'));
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
    const usesOptions = e.kind === 'choice' && Array.isArray(e.options);
    const answerArea = h('div');
    const feedback = h('div');
    let getAnswer;
    let input = null;
    let markTokens = null;

    add(root,
      e.dialogue ? chat(e.dialogue) : null,
      h('section', { class: 'q-card' },
        e.direction === 'pl-es' ? h('div', { class: 'eyebrow' }, e.kind === 'choice' ? 'Elige la traducción al español' : 'Escribe la traducción al español') : null,
        e.direction === 'es-pl' ? h('div', { class: 'eyebrow' }, e.kind === 'choice' ? 'Elige la traducción en polaco' : 'Escríbelo en polaco') : null,
        e.kind === 'cloze' ? h('div', { class: 'eyebrow' }, 'Completa la palabra que falta') : null,
        e.dialogue ? h('div', { class: 'eyebrow' }, `Tu turno${e.dialogue.role ? ` (${e.dialogue.role})` : ''}: ¿cómo lo dirías en polaco?`) : null,
        h('div', { class: 'prompt' }, e.prompt, e.speak ? speakButton(e.speak) : null),
        e.hint ? h('div', { class: 'sub' }, e.hint) : null),
      answerArea, feedback);

    if (e.kind === 'match') return renderMatch(e, answerArea, feedback);

    if (usesOptions) {
      const box = h('div', { class: 'options', role: 'group', 'aria-label': 'Opciones' });
      const buttons = e.options.map((opt) => h('button', {
        class: 'btn btn-big option', type: 'button', lang: e.lang,
        onclick: () => {
          const correct = e.answers.includes(opt);
          lock();
          buttons.forEach((b, i) => {
            b.disabled = true;
            if (e.answers.includes(e.options[i])) b.classList.add('ok');
            else if (e.options[i] === opt) b.classList.add('bad');
          });
          const result = { correct, matched: e.answers[0] };
          correct ? showCorrect(result, opt) : showWrong(result, opt);
        },
      }, opt));
      box.append(...buttons);
      answerArea.append(box);
      getAnswer = () => '';
    } else if (usesTokens) {
      const chosen = [];
      let fly = null; // { key, rect }: de dónde sale la ficha que se acaba de mover (para animarla)
      let soundOn = getSettings().tokenAudio === true;
      const built = h('div', { class: 'built', 'aria-label': 'Tu frase' });
      const pool = h('div', { class: 'tokens' });
      const say = (w) => { if (soundOn) speak(w.replace(/[.,!?;:¿¡]/g, ''), playOptions()).catch(() => {}); };
      const paint = () => {
        built.replaceChildren(...chosen.map((idx, pos) => h('button', {
          class: 'token', type: 'button', dataset: { idx },
          onclick: (ev) => { fly = { key: `p${idx}`, rect: ev.currentTarget.getBoundingClientRect() }; chosen.splice(pos, 1); paint(); },
        }, e.words[idx])));
        pool.replaceChildren(...e.words.map((w, idx) => h('button', {
          class: `token ${chosen.includes(idx) ? 'used' : ''}`, type: 'button', disabled: chosen.includes(idx), dataset: { idx },
          onclick: (ev) => { fly = { key: `b${idx}`, rect: ev.currentTarget.getBoundingClientRect() }; say(w); chosen.push(idx); paint(); },
        }, w)));
        if (fly) {
          // La ficha viaja desde donde estaba hasta su nuevo sitio (solo transform; sin movimiento reducido no hace nada).
          const dest = fly.key[0] === 'b' ? built.querySelector(`[data-idx="${fly.key.slice(1)}"]`) : pool.querySelector(`[data-idx="${fly.key.slice(1)}"]`);
          flyFrom(dest, fly.rect);
          fly = null;
        }
      };
      paint();
      getAnswer = () => chosen.map((i) => e.words[i]).join(' ');
      // Tras fallar, cada ficha colocada se marca como bien o mal colocada respecto a la respuesta más parecida.
      markTokens = () => {
        const best = e.answers.map((a) => a.split(' ')).sort((a, b) => hits(b) - hits(a))[0] ?? [];
        function hits(words) { return chosen.filter((idx, pos) => normalizeStrict(e.words[idx]) === normalizeStrict(words[pos] ?? '')).length; }
        [...built.children].forEach((b, pos) => b.classList.add(normalizeStrict(e.words[chosen[pos]]) === normalizeStrict(best[pos] ?? '') ? 'right' : 'wrong'));
      };
      const soundBtn = h('button', {
        class: 'btn btn-sm', type: 'button', 'aria-pressed': String(soundOn),
        onclick: () => { soundOn = !soundOn; saveSettings({ tokenAudio: soundOn }); soundBtn.setAttribute('aria-pressed', String(soundOn)); },
      }, icon('sound', 18), ' Oír cada palabra');
      answerArea.append(built, pool, h('div', { class: 'token-tools' }, soundBtn,
        e.distractors?.length ? h('span', { class: 'muted small' }, `Sobra${e.distractors.length > 1 ? 'n' : ''} ${e.distractors.length} ${e.distractors.length > 1 ? 'palabras' : 'palabra'}.`) : null));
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
      usesOptions ? null : h('button', { class: 'btn btn-cta btn-big', onclick: () => check() }, 'Comprobar'),
      h('button', { class: 'btn btn-big', onclick: () => reveal() }, 'No lo sé'));
    answerArea.append(actions);
    input?.focus();

    function lock() {
      actions.remove();
      input?.setAttribute('readonly', '');
      answerArea.querySelectorAll('.token, .option').forEach((t) => t.setAttribute('disabled', ''));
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
      answerArea.querySelectorAll('.option').forEach((b) => { if (e.answers.includes(b.textContent)) b.classList.add('ok'); });
      showWrong({ correct: false, skipped: true, matched: e.answers[0] }, '');
    }

    function showCorrect(result, given) {
      const others = e.answers.filter((a) => a !== result.matched);
      feedback.append(h('div', { class: 'card ok' },
        feedbackHead('ok', '¡Correcto!'),
        result.diacriticsMissing ? h('div', { class: 'answer-line' }, `Se escribe: ${result.matched}`) : null,
        others.length ? h('div', { class: 'small' }, `También válido: ${others.join(' · ')}`) : null,
        afterAudio(result.matched)),
      h('button', { class: 'btn btn-cta btn-block btn-big', onclick: () => save(() => submitAnswer(db, session, { result: 'good', userAnswer: given })) }, 'Bien'),
      h('p', { class: 'muted small center' }, 'Si quieres, cuéntame cómo te fue:'),
      h('div', { class: 'btn-row center' }, [['hard', 'Me costó'], ['easy', 'Fácil']].map(([r, label]) =>
        h('button', { class: 'btn', onclick: () => save(() => submitAnswer(db, session, { result: r, userAnswer: given })) }, label))));
    }

    function showWrong(result, given) {
      if (!result.skipped) markTokens?.();
      const suggested = suggestMistakeCategory(result, e);
      let category = suggested;
      const catBox = h('div', { class: 'cat-grid', role: 'radiogroup', 'aria-label': 'Tipo de error' });
      const catName = h('strong', {}, MISTAKE_LABELS[category]);
      const paintCats = () => { catName.textContent = MISTAKE_LABELS[category]; catBox.replaceChildren(...MISTAKE_CATEGORIES.map((c) => h('button', {
        class: 'chip', type: 'button', role: 'radio', 'aria-pressed': String(c === category), 'aria-checked': String(c === category),
        onclick: () => { category = c; paintCats(); },
      }, MISTAKE_LABELS[c]))); };
      paintCats();
      const others = e.answers.filter((a) => a !== result.matched);
      feedback.append(h('div', { class: 'card bad' },
        feedbackHead('bad', result.skipped ? 'Respuesta:' : result.ambiguous
          ? 'Sin diacríticos podría ser otra palabra. Escríbela con sus diacríticos:'
          : result.confusable ? 'Esa es otra palabra (se parece, pero no es la pedida):' : 'No es correcto. Respuesta:'),
        h('div', { class: 'answer-line' }, result.matched),
        given ? h('div', { class: 'small' }, `Tu respuesta: ${given}`) : null,
        others.length ? h('div', { class: 'small' }, `También válido: ${others.join(' · ')}`) : null,
        markTokens && !result.skipped ? h('div', { class: 'small muted' }, 'Las fichas en rojo no están en su sitio.') : null,
        afterAudio(result.matched)),
      step.retry ? null : h('details', { class: 'err-type' }, h('summary', { class: 'small muted' }, 'Tipo de error: ', catName, ' (cambiar)'), catBox),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-cta btn-big', onclick: () => save(() => submitAnswer(db, session, { result: 'again', userAnswer: given, category, detection: detectionOf(result, { suggested, chosen: category }) })) }, 'Continuar'),
        !result.skipped ? h('button', { class: 'btn', onclick: () => save(() => submitAnswer(db, session, { result: 'good', userAnswer: given })) }, 'Mi respuesta también era válida') : null));
    }
  }

  /** Emparejar: toca una palabra y su traducción. Sin errores marcados: solo refuerza (nunca crea un error). */
  function renderMatch(e, answerArea, feedback) {
    const left = e.pairs.map((p) => ({ id: p.id, text: p.pl }));
    const right = shuffle(e.pairs.map((p) => ({ id: p.id, text: p.es })));
    let selected = null;
    let mistakes = 0;
    let done = 0;
    const btns = new Map();
    const make = (side, item) => {
      const b = h('button', { class: 'btn btn-big match-btn', type: 'button', lang: side === 'l' ? 'pl' : 'es', onclick: () => pick(side, item, b) }, item.text);
      btns.set(`${side}${item.id}`, b);
      return b;
    };
    function pick(side, item, b) {
      if (b.disabled) return;
      if (side === 'l') {
        selected?.b.classList.remove('sel');
        selected = { item, b };
        b.classList.add('sel');
        return;
      }
      if (!selected) return toast('Primero toca una palabra en polaco.', { ms: 2500 });
      if (selected.item.id === item.id) {
        for (const x of [selected.b, b]) { x.classList.remove('sel'); x.classList.add('matched'); x.disabled = true; }
        selected = null;
        done += 1;
        if (done === e.pairs.length) finish();
      } else {
        mistakes += 1;
        for (const x of [selected.b, b]) { x.classList.add('miss'); setTimeout(() => x.classList.remove('miss'), 400); }
        selected.b.classList.remove('sel');
        selected = null;
      }
    }
    answerArea.append(h('div', { class: 'match-grid' },
      h('div', { class: 'match-col' }, left.map((i) => make('l', i))),
      h('div', { class: 'match-col' }, right.map((i) => make('r', i)))));
    function finish() {
      const result = mistakes <= 1 ? 'good' : 'hard';
      feedback.append(h('div', { class: 'card ok' }, feedbackHead('ok', mistakes ? `¡Listo! (${mistakes} ${mistakes === 1 ? 'intento fallido' : 'intentos fallidos'})` : '¡Todo emparejado!')),
        h('button', { class: 'btn btn-cta btn-block btn-big', onclick: () => save(() => submitAnswer(db, session, { result })) }, 'Continuar'));
    }
  }

  async function renderSummary() {
    if (!session.finishedAt) session = await finishSession(db, session);
    const s = sessionSummary(session);
    const n = getSettings().newItemsPerSession;
    const missedIds = [...new Set(session.results.filter((r) => r.result === 'again' && r.itemId && !r.retry).map((r) => r.itemId))].slice(0, 5);
    const missed = (await Promise.all(missedIds.map((id) => db.get('items', id)))).filter(Boolean);
    // En un diálogo no hay elementos de la biblioteca: se muestran las respuestas que fallaste.
    const missedLines = session.mode === 'dialogue'
      ? session.results.filter((r) => r.result === 'again' && !r.retry).map((r) => session.queue[r.index]?.exercise?.answers?.[0]).filter(Boolean).slice(0, 5) : [];
    const rightNum = h('div', { class: 'num' }, '0');
    const wrongNum = h('div', { class: 'num' }, '0');
    root.append(
      h('div', { class: 'page-head' }, h('h1', {}, session.mode === 'daily' ? '¡Reto del día completado!' : session.mode === 'dialogue' ? '¡Diálogo terminado!' : '¡Sesión terminada!')),
      h('div', { class: 'summary-ring' }, progressRing(s.right, s.total || 1, { size: 132, stroke: 12 }),
        h('div', { class: 'ring-center' }, h('div', { class: 'ring-num' }, String(s.right)), h('div', { class: 'ring-of' }, `de ${s.total}`))),
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' }, rightNum, 'bien'),
        h('div', { class: 'tile' }, wrongNum, 'para reforzar')),
      missedLines.length ? h('div', { class: 'card flat' }, h('strong', {}, 'Para reforzar'),
        h('ul', { class: 'err-list' }, missedLines.map((t) => h('li', {}, h('span', { class: 'pl', lang: 'pl' }, t))))) : null,
      missed.length ? h('div', { class: 'card flat' }, h('strong', {}, 'Para reforzar'),
        h('ul', { class: 'err-list' }, missed.map((i) => h('li', {}, h('span', { class: 'pl', lang: 'pl' }, i.pl), i.es ? ` · ${i.es}` : '')))) : null,
      s.wrong ? h('p', { class: 'muted' }, 'Tus errores quedaron registrados y volverán a aparecer en tus prácticas.') : h('p', { class: 'muted' }, 'Muy bien. La constancia importa más que la cantidad.'),
      h('div', { class: 'btn-row' },
        session.mode === 'study' && n > 0 && !session.queue.some((q) => q.step === 'new')
          ? h('button', { class: 'btn', onclick: async () => {
            const next = await addNewToSession(db, session, n);
            if (!next) return toast('No hay contenido nuevo pendiente en tu biblioteca.');
            session = next; render();
          } }, `Añadir ${n} elementos nuevos`) : null,
        ['quick', 'daily'].includes(session.mode)
          ? h('button', { class: 'btn', onclick: async () => {
            const next = await startSession(db, 'quick');
            if (next) go(`/sesion/${encodeURIComponent(next.id)}`); else toast('No hay nada más para practicar ahora.');
          } }, 'Una más (5 min)') : null,
        h('button', { class: 'btn btn-cta', onclick: () => go('/inicio') }, 'Terminar')));
    countUp(rightNum, s.right);
    countUp(wrongNum, s.wrong);
  }

  await render();
}
