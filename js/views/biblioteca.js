import { ctx } from '../app.js';
import { h, icon } from '../ui/dom.js';
import { pageHead, TYPE_FILTERS, TYPE_LABELS, STATUS_LABELS, SOURCE_LABELS, statusDot, emptyState, masteryDots } from '../ui/components.js';
import { masteryOf } from '../services/mastery.js';
import { RECALL_TYPES } from '../services/srs.js';
import { listItems, listCategories, listTags } from '../services/items.js';
import { inboxCount } from '../services/inbox.js';
import { SOURCES, LEVELS } from '../data/schema.js';

export default async function biblioteca(root) {
  const { db } = ctx;
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('polski-lab:filtros')) ?? {}; } catch { return {}; } })();
  const f = {
    type: saved.type ?? '', category: saved.category ?? '', status: saved.status ?? '', search: saved.search ?? '',
    tag: saved.tag ?? '', source: saved.source ?? '', level: saved.level ?? '', since: saved.since ?? '', favorite: Boolean(saved.favorite),
  };
  const persist = () => { try { sessionStorage.setItem('polski-lab:filtros', JSON.stringify(f)); } catch { /* sin almacenamiento */ } };

  const [categories, tags, pendingInbox, reviews] = await Promise.all([listCategories(db), listTags(db), inboxCount(db), db.getAll('reviews')]);
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const list = h('ul', { class: 'list' });
  const count = h('p', { class: 'muted small' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por tipo' });

  const paintChips = () => chips.replaceChildren(...TYPE_FILTERS.map(([value, label]) =>
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.type === value), onclick: () => { f.type = value; persist(); paintChips(); refresh(); } }, label)));

  async function refresh() {
    const since = f.since ? new Date(Date.now() - Number(f.since) * 86400000).toISOString() : undefined;
    const items = await listItems(db, { type: f.type, category: f.category, status: f.status, search: f.search, tag: f.tag, source: f.source, level: f.level, since, favorite: f.favorite });
    count.textContent = `${items.length} ${items.length === 1 ? 'elemento' : 'elementos'}`;
    list.replaceChildren(...items.slice(0, 300).map((i) => h('li', {},
      h('a', { class: 'row', href: `#/biblioteca/item/${encodeURIComponent(i.id)}` },
        statusDot(i.status),
        h('div', { class: 'grow' }, h('div', { class: 'title' }, `${i.favorite ? '★ ' : ''}${i.pl}`), h('div', { class: 'muted small' }, i.es || TYPE_LABELS[i.type])),
        h('span', { class: 'row-meta' },
          i.level ? h('span', { class: 'badge' }, i.level) : null,
          RECALL_TYPES.includes(i.type) ? masteryDots(masteryOf(reviewOf.get(i.id)).level) : null)))));
    if (items.length > 300) list.append(h('li', { class: 'muted small' }, 'Se muestran los primeros 300. Usa la búsqueda o los filtros.'));
  }

  root.append(
    pageHead('Biblioteca', { right: h('a', { class: 'btn btn-icon', href: '#/buscar', 'aria-label': 'Buscar en todo' }, icon('search')) }),
    h('div', { class: 'chips' },
      h('a', { class: 'chip', href: '#/bandeja' }, pendingInbox ? `Bandeja (${pendingInbox})` : 'Bandeja'),
      h('a', { class: 'chip', href: '#/historial' }, 'Historial de cambios')),
    h('input', {
      type: 'search', value: f.search, placeholder: 'Buscar en polaco o español…', 'aria-label': 'Buscar',
      oninput: (e) => { f.search = e.target.value; persist(); refresh(); },
    }),
    chips,
    h('div', { class: 'btn-row' },
      h('select', { 'aria-label': 'Categoría', onchange: (e) => { f.category = e.target.value; persist(); refresh(); } },
        h('option', { value: '' }, 'Todas las categorías'),
        categories.map((c) => h('option', { value: c, selected: c === f.category }, c))),
      h('select', { 'aria-label': 'Estado', onchange: (e) => { f.status = e.target.value; persist(); refresh(); } },
        h('option', { value: '' }, 'Todos los estados'),
        Object.entries(STATUS_LABELS).map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
    h('details', { open: Boolean(f.tag || f.source || f.level || f.since || f.favorite) },
      h('summary', { class: 'small muted' }, 'Más filtros'),
      h('div', { class: 'btn-row' },
        h('select', { 'aria-label': 'Origen', onchange: (e) => { f.source = e.target.value; persist(); refresh(); } },
          h('option', { value: '' }, 'Todos los orígenes'),
          SOURCES.map((v) => h('option', { value: v, selected: v === f.source }, SOURCE_LABELS[v]))),
        h('select', { 'aria-label': 'Nivel', onchange: (e) => { f.level = e.target.value; persist(); refresh(); } },
          h('option', { value: '' }, 'Todos los niveles'),
          LEVELS.map((v) => h('option', { value: v, selected: v === f.level }, v))),
        tags.length ? h('select', { 'aria-label': 'Etiqueta', onchange: (e) => { f.tag = e.target.value; persist(); refresh(); } },
          h('option', { value: '' }, 'Todas las etiquetas'),
          tags.map((t) => h('option', { value: t, selected: t === f.tag }, t))) : null,
        h('select', { 'aria-label': 'Incorporado', onchange: (e) => { f.since = e.target.value; persist(); refresh(); } },
          [['', 'Cualquier fecha'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días']].map(([v, l]) => h('option', { value: v, selected: v === f.since }, l))),
        h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: f.favorite, onchange: (e) => { f.favorite = e.target.checked; persist(); refresh(); } }), ' ★ Solo favoritos'))),
    count, list,
    h('a', { class: 'fab', href: '#/biblioteca/nuevo', 'aria-label': 'Añadir elemento' }, icon('plus', 26)));
  paintChips();
  await refresh();
  if (!(await db.count('items'))) root.append(emptyState('Tu biblioteca está vacía.', h('a', { class: 'btn btn-primary', href: '#/importar' }, 'Importar aprendizaje')));
}
