// Bandeja de entrada: revisar, clasificar y aprobar o descartar lo importado, elemento por elemento.
import { ctx } from '../app.js';
import { h, clear } from '../ui/dom.js';
import { pageHead, TYPE_LABELS, SOURCE_LABELS, emptyState } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { allowedActions } from '../services/importer.js';
import * as inbox from '../services/inbox.js';
import { ITEM_TYPES, LEVELS } from '../data/schema.js';

const STATE_LABELS = { new: 'Nuevo', same: 'Ya lo tienes', conflict: 'Conflicto', 'possible-duplicate': 'Posible duplicado' };
const ACTION_LABELS = {
  add: 'Añadir', skip: 'Omitir', keep: 'Conservar el mío', replace: 'Reemplazar por este', both: 'Conservar ambos',
};

export default async function bandeja(root) {
  const { db } = ctx;
  const selected = new Set();
  const choices = {};
  const body = h('div');

  async function paint() {
    clear(body);
    const pending = await inbox.listInbox(db);
    const classified = await inbox.classifyInbox(db, pending);
    const discarded = await inbox.listInbox(db, 'discarded');
    const decided = discarded.length + (await inbox.listInbox(db, 'approved')).length;
    for (const id of [...selected]) if (!pending.some((e) => e.id === id)) selected.delete(id);

    if (!pending.length) {
      body.append(emptyState('La bandeja está vacía. Importa material y envíalo aquí para revisarlo con calma.',
        h('a', { class: 'btn btn-primary', href: '#/importar' }, 'Importar aprendizaje')));
    } else {
      body.append(
        h('p', { class: 'muted small' }, `${pending.length} por revisar. Nada entra en tu biblioteca hasta que lo apruebes.`),
        h('label', { class: 'row', style: 'min-height:44px' },
          h('input', { type: 'checkbox', 'aria-label': 'Seleccionar todo', checked: selected.size === pending.length,
            onchange: (e) => { if (e.target.checked) pending.forEach((p) => selected.add(p.id)); else selected.clear(); paint(); } }),
          h('span', { class: 'grow' }, 'Seleccionar todo'), h('span', { class: 'badge' }, `${selected.size} seleccionados`)),
        h('ul', { class: 'list' }, classified.map(({ entry, status, existing }) => row(entry, status, existing))),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-primary', disabled: !selected.size, onclick: approve }, 'Aprobar seleccionados'),
          h('button', { class: 'btn', disabled: !selected.size, onclick: discard }, 'Descartar seleccionados')));
    }

    if (discarded.length) {
      body.append(h('details', { class: 'card' }, h('summary', {}, `Descartados (${discarded.length})`),
        h('ul', { class: 'list' }, discarded.map((e) => h('li', { class: 'row' },
          h('span', { class: 'grow' }, `${e.item.pl}${e.item.es ? ` — ${e.item.es}` : ''}`),
          h('button', { class: 'btn', onclick: async () => { await inbox.restoreEntries(db, [e.id]); paint(); } }, 'Recuperar')))),
        ));
    }
    if (decided) {
      body.append(h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: async () => {
        if (!await confirmDialog({ title: '¿Limpiar el registro de la bandeja?', message: `Se quitan ${decided} entradas ya decididas (aprobadas o descartadas). Tu biblioteca no se toca.`, confirmText: 'Limpiar' })) return;
        await inbox.clearDecided(db); paint();
      } }, 'Limpiar registro de decididos')));
    }
  }

  function row(entry, status, existing) {
    const it = entry.item;
    const needsChoice = status === 'conflict' || status === 'possible-duplicate';
    const actions = allowedActions(status);
    const typeSel = h('select', { 'aria-label': 'Tipo' }, ITEM_TYPES.map((t) => h('option', { value: t, selected: it.type === t }, TYPE_LABELS[t])));
    const catIn = h('input', { type: 'text', value: it.category ?? '', placeholder: 'Categoría', 'aria-label': 'Categoría', autocomplete: 'off' });
    const levelSel = h('select', { 'aria-label': 'Nivel' }, h('option', { value: '' }, 'Sin nivel'),
      LEVELS.map((l) => h('option', { value: l, selected: it.level === l }, l)));
    return h('li', { class: 'card flat' },
      h('label', { class: 'row', style: 'min-height:48px' },
        h('input', { type: 'checkbox', 'aria-label': `Seleccionar ${it.pl}`, checked: selected.has(entry.id),
          onchange: (e) => { if (e.target.checked) selected.add(entry.id); else selected.delete(entry.id); paint(); } }),
        h('div', { class: 'grow' }, h('div', { class: 'title' }, it.pl), h('div', { class: 'muted small' }, it.es || TYPE_LABELS[it.type])),
        h('span', { class: 'badge' }, STATE_LABELS[status]),
        h('span', { class: 'badge' }, SOURCE_LABELS[entry.origin] ?? '')),
      needsChoice ? h('div', { class: 'small' },
        h('div', { class: 'muted' }, `Tuyo: ${existing.pl}${existing.es ? ` — ${existing.es}` : ''} (${TYPE_LABELS[existing.type]})`),
        h('select', { 'aria-label': `Qué hacer con ${it.pl}`, onchange: (e) => { if (e.target.value) choices[entry.id] = e.target.value; else delete choices[entry.id]; } },
          h('option', { value: '' }, 'Elige qué hacer…'),
          actions.map((a) => h('option', { value: a, selected: choices[entry.id] === a }, ACTION_LABELS[a])))) : null,
      h('details', {}, h('summary', { class: 'small muted' }, 'Clasificar'),
        h('div', { class: 'btn-row' }, typeSel, levelSel, catIn,
          h('button', { class: 'btn', onclick: async () => {
            try {
              await inbox.updateInboxItem(db, entry.id, { type: typeSel.value, level: levelSel.value, category: catIn.value.trim() });
              toast('Clasificación guardada.'); paint();
            } catch (err) { toast(err.message, { ms: 6000 }); }
          } }, 'Guardar'))));
  }

  async function approve() {
    const ids = [...selected];
    try {
      const r = await inbox.approveEntries(db, ids, choices);
      ids.forEach((id) => { selected.delete(id); delete choices[id]; });
      const parts = [`${r.approved} añadidos`, r.discarded ? `${r.discarded} omitidos` : null,
        r.undecided ? `${r.undecided} sin decidir (elige qué hacer en los conflictos)` : null].filter(Boolean);
      toast(parts.join(' · '), { ms: 6000 });
    } catch (err) {
      toast(err.message, { ms: 7000 });
    }
    paint();
  }

  async function discard() {
    const n = await inbox.discardEntries(db, [...selected]);
    selected.clear();
    toast(`${n} descartados. Puedes recuperarlos más abajo.`);
    paint();
  }

  root.append(pageHead('Bandeja', { back: '#/biblioteca', right: h('a', { class: 'btn', href: '#/importar' }, 'Importar') }), body);
  await paint();
}
