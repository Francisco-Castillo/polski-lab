// Banco de verbos dentro del editor del diario: se consulta sin salir de la escritura y una forma
// conjugada se inserta en el texto solo cuando la persona la toca. Los datos son los de la biblioteca.
import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { toast } from '../ui/dialog.js';
import { speakButton } from '../ui/components.js';
import { analyzeImport } from '../services/importer.js';
import { addToInbox } from '../services/inbox.js';
import { bankVerbs, searchVerbs, verbTypeLabel, VERB_PACK_URL, VERB_PACK_FILE } from '../services/journal-verbs.js';
import { insertAtCursor } from './diario-guia.js';

const MAX_SHOWN = 24;

export function createVerbBank({ area, onInsert }) {
  const el = h('details', { class: 'card verb-bank' }, h('summary', {}, 'Banco de verbos'));
  const body = h('div', {}, h('p', { class: 'muted small' }, 'Cargando verbos…'));
  add(el, body);
  let verbs = [];
  let selected = null;
  let query = '';

  async function sendPack() {
    try {
      const res = await fetch(VERB_PACK_URL);
      if (!res.ok) throw new Error('El paquete no está disponible (¿sin conexión por primera vez?).');
      const plan = await analyzeImport(ctx.db, await res.text(), { filename: VERB_PACK_FILE });
      const r = await addToInbox(ctx.db, plan);
      toast(r.added
        ? `${r.added} verbos enviados a la bandeja. Apruébalos en Bandeja y aparecerán aquí.`
        : 'No hay nada nuevo: ya tienes esos verbos o ya están en la bandeja.', { ms: 7000 });
    } catch (err) { toast(err.message, { ms: 7000 }); }
  }

  function detail(v) {
    const { item } = v;
    return h('div', { class: 'verb-detail' },
      h('div', { class: 'verb-title' }, h('span', { class: 'pl verb-pl', lang: 'pl' }, item.pl), speakButton(item.pl), h('span', { class: 'muted' }, ` ${item.es ?? ''}`)),
      verbTypeLabel(item) ? h('p', { class: 'muted small' }, `Tipo: ${verbTypeLabel(item)}`) : null,
      h('p', { class: 'muted small' }, 'Presente. Toca una forma para insertarla en tu texto.'),
      h('div', { class: 'verb-forms' }, v.rows.map((r) => h('button', {
        class: 'verb-form', type: 'button', title: `Insertar «${r.text}»`,
        'aria-label': `${r.label}: ${r.text}. Insertar en el texto`,
        onclick: () => { insertAtCursor(area, r.text); onInsert(); },
      }, h('span', { class: 'muted small' }, r.label), h('span', { class: 'pl', lang: 'pl' }, r.text)))),
      item.examples?.length ? h('div', {}, item.examples.map((x) => h('div', { class: 'example' },
        h('div', { class: 'grow' }, h('div', { class: 'pl', lang: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null)))) : null,
      item.explanation ? h('p', { class: 'muted small' }, item.explanation) : null);
  }

  function paint() {
    clear(body);
    if (!verbs.length) {
      return add(body, h('p', { class: 'muted small' }, 'Aún no tienes verbos con conjugación en tu biblioteca. Puedes enviar 15 verbos básicos a la bandeja (borrador sin revisar) y aprobar los que quieras.'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: sendPack }, 'Enviar 15 verbos a la bandeja'));
    }
    const input = h('input', {
      type: 'search', 'aria-label': 'Buscar verbo', placeholder: 'Buscar verbo (polaco o español)', autocomplete: 'off', autocapitalize: 'off', value: query,
      oninput: () => { query = input.value; paintList(); },
    });
    const list = h('div', { class: 'chips verb-chips', role: 'group', 'aria-label': 'Verbos' });
    const info = h('p', { class: 'muted small', role: 'status' });
    const slot = h('div');
    function paintList() {
      const shown = searchVerbs(verbs, query);
      clear(list);
      add(list, shown.slice(0, MAX_SHOWN).map((v) => h('button', {
        class: 'chip', type: 'button', 'aria-pressed': String(selected?.item.id === v.item.id),
        onclick: () => { selected = selected?.item.id === v.item.id ? null : v; paintList(); },
      }, v.item.pl)));
      info.textContent = shown.length > MAX_SHOWN ? `Mostrando ${MAX_SHOWN} de ${shown.length}: escribe para acotar.` : (shown.length ? '' : 'Ningún verbo coincide.');
      clear(slot);
      if (selected && shown.some((v) => v.item.id === selected.item.id)) add(slot, detail(selected));
    }
    add(body, input, list, info, slot,
      h('button', { class: 'btn btn-link', type: 'button', onclick: sendPack }, 'Enviar los verbos básicos del diario a la bandeja'));
    paintList();
  }

  ctx.db.getAll('items').then((items) => { verbs = bankVerbs(items); paint(); }).catch((err) => {
    clear(body); add(body, h('p', { class: 'muted small' }, `No se pudieron cargar los verbos: ${err.message}`));
  });

  return { el };
}
