// Diario personal: escribir, consultar y comparar entradas. El original no se modifica nunca.
import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { pageHead, diffView, MISTAKE_LABELS, fmtDate, emptyState } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { go } from '../router.js';
import * as journal from '../services/journal.js';
import { topicTitle, levelInfo } from '../services/journal-topics.js';
import { createGuide, createLevelPanel } from './diario-guia.js';
import { createVerbBank } from './diario-verbos.js';
import { createDictionary } from './diario-diccionario.js';
import { createCorrector } from './diario-corrector.js';
import { progressCard, comparePanel } from './diario-progreso.js';
import { buildKnowledge } from '../services/journal-checker.js';
import { MISTAKE_CATEGORIES } from '../data/schema.js';

const DRAFT_KEY = 'polski-lab:diario-borrador';
const readDraft = () => { try { return localStorage.getItem(DRAFT_KEY) ?? ''; } catch { return ''; } };
const saveDraft = (t) => { try { if (t) localStorage.setItem(DRAFT_KEY, t); else localStorage.removeItem(DRAFT_KEY); } catch { /* sin almacenamiento */ } };

export default async function diario(root, { params, path }) {
  if (path === '/diario/nuevo') return nuevo(root);
  if (params[0]) return entrada(root, params[0]);
  return lista(root);
}

async function lista(root) {
  const { db } = ctx;
  const entries = await journal.listEntries(db);
  const mistakes = await db.getAll('mistakes');
  add(root, pageHead('Diario', { back: '#/practicar', right: h('a', { class: 'btn btn-cta', href: '#/diario/nuevo' }, 'Escribir') }),
    h('p', { class: 'muted small' }, 'Escribe unas frases en polaco cada día. Tu texto original se guarda tal cual: nunca se corrige ni se reemplaza.'));
  if (!entries.length) return add(root, emptyState('Aún no has escrito nada. Empieza con 3 a 5 frases sobre tu día.', h('a', { class: 'btn', href: '#/diario/nuevo' }, 'Escribir la primera entrada')));

  const stats = new Map(entries.map((e) => [e.id, journal.entryStats(e, mistakes)]));
  const knowledge = buildKnowledge(await db.getAll('items'));
  add(root, progressCard({ entries, knowledge }));
  // Resumen plegado y con altura máxima: con muchas entradas no empuja la lista hacia abajo.
  if (entries.length >= 2) {
    const chrono = [...entries].reverse();
    add(root, h('details', { class: 'card prod' }, h('summary', {}, 'Tu producción en el tiempo'),
      h('p', { class: 'muted small' }, 'Cifras reales de cada entrada (las últimas 12, de la más antigua a la más reciente). Sirven para ver cuánto escribes y cuántos errores marcas, no para puntuarte.'),
      h('div', { class: 'prod-scroll' }, h('table', { class: 'conj' },
        h('thead', {}, h('tr', {}, ['Fecha', 'Frases', 'Palabras', 'Distintas', 'Errores'].map((t) => h('th', { scope: 'col', class: 'muted small' }, t)))),
        h('tbody', {}, chrono.slice(-12).map((e) => { const s = stats.get(e.id); return h('tr', {}, [e.date, s.sentences, s.words, s.distinctWords, s.markedErrors].map((v) => h('td', {}, String(v)))); }))))));
  }
  if (entries.length >= 2) add(root, comparePanel({ entries, knowledge, mistakes }));
  add(root, h('ul', { class: 'list' }, entries.map((e) => {
    const s = stats.get(e.id);
    return h('li', {}, h('a', { class: 'row', href: `#/diario/${encodeURIComponent(e.id)}` },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, e.original.split('\n')[0].slice(0, 80)),
        h('div', { class: 'muted small' }, `${fmtDate(e.date)} · ${s.sentences} ${s.sentences === 1 ? 'frase' : 'frases'}`)),
      s.corrected ? h('span', { class: 'badge' }, 'Corregida') : null,
      s.markedErrors ? h('span', { class: 'badge' }, `${s.markedErrors} ${s.markedErrors === 1 ? 'error' : 'errores'}`) : null));
  })));
}

function nuevo(root) {
  const { db } = ctx;
  const area = h('textarea', {
    'aria-label': 'Tu entrada del diario', lang: 'pl', rows: 7, spellcheck: false, autocapitalize: 'sentences',
    placeholder: 'Dzisiaj…', value: readDraft(),
  });
  const hint = h('p', { class: 'muted small', role: 'status' });
  const levels = createLevelPanel({ area, onInsert: () => changed() });
  const paint = () => { hint.textContent = journal.sentenceHint(journal.countSentences(area.value)); levels.refresh(); };
  const changed = () => { saveDraft(area.value); paint(); };
  const guide = createGuide({ area, onTextChange: changed });
  const verbBank = createVerbBank({ area, onInsert: () => changed() });
  const newWords = new Set(); // vocabulario guardado desde el diccionario mientras se escribe
  const dictionary = createDictionary({ area, onInsert: () => changed(), onSaved: (item) => newWords.add(item.id) });
  area.addEventListener('input', changed);
  paint();
  add(root, pageHead('Nueva entrada', { back: '#/diario' }),
    h('p', { class: 'muted small' }, 'Escribe en polaco, sin traductor. Se guarda exactamente lo que escribas; podrás añadir una versión corregida después.'),
    guide.el, area, hint, verbBank.el, dictionary.el, levels.el,
    h('div', { class: 'btn-row' },
      h('a', { class: 'btn', href: '#/diario' }, 'Cancelar'),
      h('button', { class: 'btn btn-cta', onclick: async () => {
        try {
          const topic = guide.getTopic();
          const entry = await journal.createEntry(db, { original: area.value, topic: topic?.id, level: levels.getLevel(), answers: guide.getAnswers(), newWords: [...newWords] });
          saveDraft('');
          toast('Entrada guardada.');
          go(`/diario/${encodeURIComponent(entry.id)}`);
        } catch (err) { toast(err.message, { ms: 6000 }); }
      } }, 'Guardar')));
}

async function entrada(root, id) {
  const { db } = ctx;
  let entry = await db.get('journal', id);
  if (!entry) return add(root, pageHead('No encontrada', { back: '#/diario' }), h('p', {}, 'Esta entrada ya no existe.'));
  const body = h('div');

  async function paint() {
    const marked = await journal.mistakesOf(db, id);
    clear(body);
    const corrected = h('textarea', { 'aria-label': 'Versión corregida', lang: 'pl', rows: 6, placeholder: 'Escribe o pega aquí la versión corregida…' }, entry.corrected ?? '');
    const s = journal.entryStats(entry, marked);
    const correctorBox = h('div');
    const newWordItems = (await Promise.all((entry.newWords ?? []).map((wid) => db.get('items', wid)))).filter(Boolean);

    add(body,
      h('p', { class: 'muted small' }, `${s.sentences} ${s.sentences === 1 ? 'frase' : 'frases'} · ${s.words} palabras`),
      entry.topic || entry.level ? h('div', { class: 'btn-row tight' }, entry.topic ? h('span', { class: 'badge' }, topicTitle(entry.topic)) : null, entry.level ? h('span', { class: 'badge badge-soft' }, `Nivel ${entry.level} · ${levelInfo(entry.level).label}`) : null) : null,
      newWordItems.length ? h('p', {}, h('span', { class: 'muted small' }, 'Palabras nuevas: '), newWordItems.map((w) => h('a', { class: 'badge', href: `#/biblioteca/item/${encodeURIComponent(w.id)}` }, w.pl))) : null,
      entry.answers?.length ? h('details', { class: 'card' }, h('summary', {}, `Respuestas guiadas (${entry.answers.length})`),
        h('ul', { class: 'list' }, entry.answers.map((x) => h('li', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'muted small' }, `${x.q}${x.qEs ? ` — ${x.qEs}` : ''}`), h('div', { class: 'pl' }, x.a)))))) : null,
      entry.corrected && entry.corrected.trim() !== entry.original.trim()
        ? h('div', { class: 'card' }, h('h3', {}, 'Cambios'), diffView(entry.original, entry.corrected),
          h('p', { class: 'muted small' }, 'Tachado en rojo: lo que estaba mal. Subrayado en verde: lo correcto.')) : null,
      entry.corrected
        ? h('div', { class: 'compare' },
          h('div', { class: 'card' }, h('h3', {}, 'Original'), h('p', { class: 'pl pre' }, entry.original)),
          h('div', { class: 'card' }, h('h3', {}, 'Corregida'), h('p', { class: 'pl pre' }, entry.corrected)))
        : h('div', { class: 'card' }, h('h3', {}, 'Original'), h('p', { class: 'pl pre' }, entry.original)),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'button', 'aria-expanded': 'false', onclick: (e) => {
        if (!correctorBox.firstChild) { add(correctorBox, createCorrector({ entry, db, onSaved: async () => { entry = await db.get('journal', id); paint(); } }).el); e.currentTarget.setAttribute('aria-expanded', 'true'); } else { clear(correctorBox); e.currentTarget.setAttribute('aria-expanded', 'false'); }
      } }, 'Corregir mi texto')),
      correctorBox,
      entry.corrections?.length ? h('details', { class: 'card' }, h('summary', {}, `Historial de correcciones (${entry.corrections.length})`),
        [...entry.corrections].reverse().map((c) => h('div', { class: 'dict-card' },
          h('div', { class: 'muted small' }, fmtDate(c.at.slice(0, 10))),
          h('p', { class: 'pl pre', lang: 'pl' }, c.text),
          c.explanations?.length ? h('ul', {}, c.explanations.map((x) => h('li', { class: 'small' }, x))) : null,
          c.improved ? h('p', {}, h('span', { class: 'muted small' }, 'Versión mejorada: '), h('span', { class: 'pl', lang: 'pl' }, c.improved), c.translation ? h('span', { class: 'muted' }, ` — ${c.translation}`) : null) : null))) : null,
      h('h3', {}, entry.corrected ? 'Editar versión corregida' : 'Añadir versión corregida'),
      h('p', { class: 'muted small' }, 'Puede venir de un profesor, de ChatGPT, del corrector de arriba o de ti. La app nunca cambia tu texto sin que lo aceptes.'),
      corrected,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: async () => {
        try { entry = await journal.updateEntry(db, id, { corrected: corrected.value }); toast('Versión corregida guardada.'); paint(); } catch (err) { toast(err.message, { ms: 6000 }); }
      } }, 'Guardar versión corregida')),
      entry.explanations?.length ? h('h3', {}, 'Explicaciones') : null,
      entry.explanations?.length ? h('ul', { class: 'list' }, entry.explanations.map((x) => h('li', { class: 'row' }, h('div', { class: 'grow' }, x.text)))) : null,
      h('h3', {}, `Errores marcados (${marked.length})`),
      marked.length ? h('ul', { class: 'list' }, marked.map((m) => h('li', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, `${m.userAnswer} → ${m.expected}`), h('div', { class: 'muted small' }, MISTAKE_LABELS[m.category]))))) : h('p', { class: 'muted small' }, 'Aún no has marcado ninguno.'),
      markForm());

    add(body, h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-danger', onclick: async () => {
      const ok = await confirmDialog({
        title: '¿Eliminar esta entrada?',
        message: 'Se borrará tu texto original y su versión corregida. Los errores que marcaste se conservan en Errores. Si no tienes un backup reciente, expórtalo antes.',
        confirmText: 'Eliminar', danger: true,
      });
      if (!ok) return;
      await journal.deleteEntry(db, id);
      toast('Entrada eliminada.');
      go('/diario');
    } }, 'Eliminar entrada')));
  }

  function markForm() {
    let category = 'ortografia';
    const fragment = h('input', { type: 'text', 'aria-label': 'Lo que escribiste', lang: 'pl', placeholder: 'Lo que escribí (fragmento)', autocomplete: 'off' });
    const expected = h('input', { type: 'text', 'aria-label': 'Cómo debería ser', lang: 'pl', placeholder: 'Cómo debería ser', autocomplete: 'off' });
    const why = h('textarea', { 'aria-label': 'Explicación', rows: 2, placeholder: 'Explicación (opcional)' });
    const cats = h('div', { class: 'cat-grid', role: 'radiogroup', 'aria-label': 'Tipo de error' });
    const paintCats = () => cats.replaceChildren(...MISTAKE_CATEGORIES.map((c) => h('button', {
      class: 'chip', type: 'button', role: 'radio', 'aria-checked': String(c === category), 'aria-pressed': String(c === category),
      onclick: () => { category = c; paintCats(); },
    }, MISTAKE_LABELS[c])));
    paintCats();
    return h('details', { class: 'card' }, h('summary', {}, 'Marcar un error'),
      h('p', { class: 'muted small' }, 'Cuenta en Errores y en tu práctica. Tú decides qué es un error y de qué tipo.'),
      fragment, expected, cats, why,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', onclick: async () => {
        try {
          const r = await journal.addJournalMistake(db, id, { fragment: fragment.value, expected: expected.value, category, explanation: why.value });
          entry = r.entry;
          toast('Error marcado.');
          paint();
        } catch (err) { toast(err.message, { ms: 6000 }); }
      } }, 'Añadir error')));
  }

  add(root, pageHead(fmtDate(entry.date), { back: '#/diario' }), body);
  await paint();
}
