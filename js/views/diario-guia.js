// Ayudas de escritura del diario: guía por preguntas y nivel de escritura. Solo interfaz; la lógica
// está en services/journal-topics.js. Nada se escribe en el texto sin que la persona lo pida.
import { h, add, clear } from '../ui/dom.js';
import { toast } from '../ui/dialog.js';
import { TOPICS, WRITING_LEVELS, levelInfo, levelNudge, insertAt, appendAnswer, cleanAnswers } from '../services/journal-topics.js';

const LEVEL_KEY = 'polski-lab:diario-nivel';
export const readLevel = () => { try { const n = Number(localStorage.getItem(LEVEL_KEY)); return [1, 2, 3].includes(n) ? n : 1; } catch { return 1; } };
const saveLevel = (n) => { try { localStorage.setItem(LEVEL_KEY, String(n)); } catch { /* sin almacenamiento */ } };

/** Inserta texto en el cursor (o reemplaza la selección, o `range` {start,end}) y deja el cursor tras lo insertado. */
export function insertAtCursor(area, text, range = null) {
  const s = range?.start ?? area.selectionStart ?? area.value.length;
  const r = insertAt(area.value, s, range?.end ?? area.selectionEnd ?? s, text);
  area.value = r.value;
  area.focus();
  area.setSelectionRange(r.cursor, r.cursor);
}

/**
 * Elegir tema y responder preguntas una por una. `area` es el editor principal; «Añadir al texto»
 * agrega la respuesta al final. Devuelve { el, getTopic(), getAnswers() }.
 */
export function createGuide({ area, onTextChange }) {
  let topic = null;
  let index = 0;
  let answers = [];
  const el = h('section', { 'aria-label': 'Escritura guiada' });
  const card = h('div');

  function addToText(text) {
    if (!String(text ?? '').trim()) return false;
    area.value = appendAnswer(area.value, text);
    onTextChange();
    return true;
  }

  function pick(t) {
    topic = topic?.id === t.id ? null : t;
    index = 0;
    answers = [];
    paint();
  }

  function paintCard() {
    clear(card);
    if (!topic) return;
    const n = topic.questions.length;
    const question = topic.questions[index];
    const input = h('textarea', {
      'aria-label': 'Tu respuesta', lang: 'pl', rows: 2, spellcheck: false, autocapitalize: 'sentences',
      placeholder: 'Tu respuesta en polaco…', value: answers[index] ?? '',
      oninput: () => { answers[index] = input.value; },
    });
    const go = (d) => { index = Math.max(0, Math.min(n - 1, index + d)); paintCard(); };
    add(card, h('div', { class: 'card guide-card' },
      h('div', { class: 'guide-head' },
        h('span', { class: 'badge' }, topic.pl),
        h('span', { class: 'muted small', role: 'status' }, `Pregunta ${index + 1} de ${n}`),
        h('span', { class: 'guide-dots', 'aria-hidden': 'true' }, topic.questions.map((_, i) => h('i', { class: i === index ? 'on' : (answers[i]?.trim() ? 'done' : '') })))),
      h('p', { class: 'pl guide-q' }, question.pl),
      h('p', { class: 'muted small' }, question.es),
      input,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', disabled: index === 0, onclick: () => go(-1) }, 'Anterior'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { if (addToText(input.value)) toast('Añadido al texto.'); else toast('Escribe tu respuesta primero.'); } }, 'Añadir al texto'),
        h('button', { class: 'btn', type: 'button', disabled: index === n - 1, onclick: () => go(1) }, 'Siguiente')),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-link', type: 'button', onclick: () => {
          const filled = cleanAnswers(topic, answers);
          if (!filled.length) return toast('Aún no has respondido ninguna pregunta.');
          filled.forEach((x) => addToText(x.a));
          toast(`${filled.length} ${filled.length === 1 ? 'respuesta añadida' : 'respuestas añadidas'} al texto.`);
        } }, 'Añadir todas mis respuestas'),
        h('button', { class: 'btn btn-link', type: 'button', onclick: () => pick(topic) }, 'Escribir libremente')),
      h('p', { class: 'muted small' }, 'Puedes saltarte preguntas y escribir sin guía cuando quieras.')));
  }

  function paint() {
    clear(el);
    add(el,
      h('p', { class: 'muted small' }, '¿Sobre qué quieres escribir? Es opcional: también puedes escribir libremente.'),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Temas' }, TOPICS.map((t) => h('button', {
        class: 'chip', type: 'button', 'aria-pressed': String(topic?.id === t.id), title: t.es, onclick: () => pick(t),
      }, t.pl))),
      topic ? h('p', { class: 'muted small' }, `${topic.pl} — ${topic.es}`) : null,
      card);
    paintCard();
  }
  paint();

  return { el, getTopic: () => topic, getAnswers: () => cleanAnswers(topic, answers) };
}

/** Nivel de escritura: orienta con un objetivo, fragmentos para insertar y un empujón. No bloquea. */
export function createLevelPanel({ area, onInsert }) {
  let level = readLevel();
  const el = h('section', { 'aria-label': 'Nivel de escritura', class: 'level-panel' });
  const nudge = h('p', { class: 'small level-nudge', role: 'status' });
  const example = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const body = h('div');

  const refresh = () => { nudge.textContent = levelNudge(level, area.value); };

  function paintBody() {
    clear(body);
    const info = levelInfo(level);
    add(body, h('p', { class: 'muted small' }, info.goal));
    if (info.helpers.length) {
      add(body, h('div', { class: 'chips', role: 'group', 'aria-label': 'Palabras y fórmulas para insertar' }, info.helpers.map((x) => h('button', {
        class: 'chip chip-help', type: 'button', title: `${x.pl} = ${x.es}`,
        onclick: () => {
          insertAtCursor(area, x.pl);
          example.textContent = `${x.pl} = ${x.es}. Ejemplo: ${x.example} — ${x.exampleEs}`;
          onInsert();
        },
      }, h('span', { class: 'pl' }, x.pl), h('span', { class: 'muted small' }, ` · ${x.es}`)))), example);
    }
    example.textContent = '';
  }

  function paint() {
    clear(el);
    add(el, h('div', { class: 'seg', role: 'group', 'aria-label': 'Nivel de escritura' }, WRITING_LEVELS.map((l) => h('button', {
      type: 'button', 'aria-pressed': String(l.level === level),
      onclick: () => { level = l.level; saveLevel(level); paint(); },
    }, `${l.level} · ${l.label}`))), body, nudge);
    paintBody();
    refresh();
  }
  paint();

  return { el, refresh, getLevel: () => level };
}
