// Diccionario contextual dentro del editor del diario. Se consulta solo cuando la persona escribe una
// palabra o expresión (o usa su selección); insertar y guardar son acciones voluntarias.
import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { toast } from '../ui/dialog.js';
import { speakButton } from '../ui/components.js';
import { dictionaryEntries, searchDictionary, saveToVocabulary, DICT_PACK_URL } from '../services/journal-dictionary.js';
import { insertAtCursor } from './diario-guia.js';

/** `onSaved(item)` avisa de una palabra guardada en el vocabulario; `onInsert()` de un texto insertado. */
export function createDictionary({ area, onInsert, onSaved }) {
  const el = h('details', { class: 'card dict' }, h('summary', {}, 'Diccionario'));
  const body = h('div');
  add(el, body);
  let library = [];
  let bank = [];
  let entries = [];
  let query = '';
  let fromSelection = null; // { start, end, text } si la consulta vino de la selección del editor
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    try { library = await ctx.db.getAll('items'); } catch { library = []; }
    try {
      const res = await fetch(DICT_PACK_URL);
      if (res.ok) bank = (await res.json()).items ?? [];
    } catch { bank = []; } // sin conexión la primera vez: se consulta solo la biblioteca
    entries = dictionaryEntries(library, bank);
    paintResults();
  }

  function insert(text) {
    const sel = fromSelection && area.value.slice(fromSelection.start, fromSelection.end) === fromSelection.text ? fromSelection : null;
    // Sin una selección propia de esta consulta se inserta en el cursor, sin pisar una selección antigua.
    const at = area.selectionEnd ?? area.value.length;
    insertAtCursor(area, text, sel ? { start: sel.start, end: sel.end } : { start: at, end: at });
    fromSelection = null;
    onInsert();
  }

  async function save(entry) {
    try {
      const { item, created } = await saveToVocabulary(ctx.db, entry.item);
      library = await ctx.db.getAll('items');
      entries = dictionaryEntries(library, bank);
      onSaved(item);
      toast(created ? 'Guardado en tu vocabulario (borrador sin revisar).' : 'Ya lo tenías en tu vocabulario.', { ms: 5000 });
      paintResults();
    } catch (err) { toast(err.message, { ms: 7000 }); }
  }

  const results = h('div', { class: 'dict-results', 'aria-live': 'polite' });

  function card(entry) {
    const { item } = entry;
    const ex = item.examples?.[0];
    const inLibrary = entry.origin === 'library';
    return h('div', { class: 'dict-card' },
      h('div', { class: 'verb-title' }, h('span', { class: 'pl verb-pl', lang: 'pl' }, item.pl), speakButton(item.pl),
        h('span', { class: 'badge badge-soft' }, inLibrary ? 'En tu biblioteca' : 'Banco básico · borrador')),
      h('div', { class: 'muted' }, item.es),
      ex ? h('div', { class: 'example' }, h('div', { class: 'grow' }, h('div', { class: 'pl', lang: 'pl' }, ex.pl), ex.es ? h('div', { class: 'muted small' }, ex.es) : null)) : null,
      item.explanation ? h('p', { class: 'muted small' }, item.explanation) : null,
      h('div', { class: 'btn-row tight' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => insert(item.pl) }, 'Insertar en el texto'),
        inLibrary ? null : h('button', { class: 'btn', type: 'button', onclick: () => save(entry) }, 'Guardar en mi vocabulario')));
  }

  function paintResults() {
    clear(results);
    if (!query.trim()) return add(results, h('p', { class: 'muted small' }, 'Escribe una palabra o expresión en español (por ejemplo «mucho calor») para ver cómo se dice en polaco.'));
    const found = searchDictionary(entries, query);
    if (!found.length) {
      return add(results, h('p', { class: 'muted small' }, `No encontré «${query.trim()}» en tu biblioteca ni en el banco básico. Prueba con otra palabra o con una parte de la expresión.`));
    }
    add(results, found.map(card));
  }

  const input = h('input', {
    type: 'search', 'aria-label': 'Palabra o expresión a consultar', placeholder: '¿Cómo se dice…? (en español)', autocomplete: 'off', autocapitalize: 'off',
    oninput: () => { query = input.value; fromSelection = null; paintResults(); },
  });
  const useSel = h('button', {
    class: 'btn btn-link', type: 'button',
    onclick: () => {
      const start = area.selectionStart; const end = area.selectionEnd;
      const text = area.value.slice(start, end).trim();
      if (!text) return toast('Selecciona primero una palabra o expresión en tu texto.');
      fromSelection = { start, end, text: area.value.slice(start, end) };
      query = text; input.value = text; paintResults();
    },
  }, 'Consultar lo que tengo seleccionado');

  add(body, h('p', { class: 'muted small' }, 'Consulta solo lo que tú pidas: tu texto no se traduce ni se cambia hasta que insertes algo.'), input, useSel, results);
  paintResults();
  el.addEventListener('toggle', () => { if (el.open) load(); });

  return { el };
}
