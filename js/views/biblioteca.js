import { ctx } from '../app.js';
import { h, icon } from '../ui/dom.js';
import { pageHead, TYPE_FILTERS, TYPE_LABELS, STATUS_LABELS, SOURCE_LABELS, statusDot, emptyState } from '../ui/components.js';
import { listItems, listCategories } from '../services/items.js';

export default async function biblioteca(root) {
  const { db } = ctx;
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('polski-lab:filtros')) ?? {}; } catch { return {}; } })();
  const f = { type: saved.type ?? '', category: saved.category ?? '', status: saved.status ?? '', search: saved.search ?? '' };
  const persist = () => { try { sessionStorage.setItem('polski-lab:filtros', JSON.stringify(f)); } catch { /* sin almacenamiento */ } };

  const categories = await listCategories(db);
  const list = h('ul', { class: 'list' });
  const count = h('p', { class: 'muted small' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por tipo' });

  const paintChips = () => chips.replaceChildren(...TYPE_FILTERS.map(([value, label]) =>
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.type === value), onclick: () => { f.type = value; persist(); paintChips(); refresh(); } }, label)));

  async function refresh() {
    const items = await listItems(db, { type: f.type, category: f.category, status: f.status, search: f.search });
    count.textContent = `${items.length} ${items.length === 1 ? 'elemento' : 'elementos'}`;
    list.replaceChildren(...items.slice(0, 300).map((i) => h('li', {},
      h('a', { class: 'row', href: `#/biblioteca/item/${encodeURIComponent(i.id)}` },
        statusDot(i.status),
        h('div', { class: 'grow' }, h('div', { class: 'title' }, i.pl), h('div', { class: 'muted small' }, i.es || TYPE_LABELS[i.type])),
        h('span', { class: 'badge' }, SOURCE_LABELS[i.source] ?? '')))));
    if (items.length > 300) list.append(h('li', { class: 'muted small' }, 'Se muestran los primeros 300. Usa la búsqueda o los filtros.'));
  }

  root.append(
    pageHead('Biblioteca'),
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
    count, list,
    h('a', { class: 'fab', href: '#/biblioteca/nuevo', 'aria-label': 'Añadir elemento' }, icon('plus', 26)));
  paintChips();
  await refresh();
  if (!(await db.count('items'))) root.append(emptyState('Tu biblioteca está vacía.', h('a', { class: 'btn btn-primary', href: '#/importar' }, 'Importar aprendizaje')));
}
