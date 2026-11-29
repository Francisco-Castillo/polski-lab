// Búsqueda global: elementos de la biblioteca y errores, con filtros.
import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { pageHead, TYPE_FILTERS, TYPE_LABELS, SOURCE_LABELS, MISTAKE_LABELS, emptyState } from '../ui/components.js';
import { searchAll } from '../services/search.js';
import { listTags } from '../services/items.js';
import { LEVELS, SOURCES } from '../data/schema.js';

const SINCE = [['', 'Cualquier fecha'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días']];
const sinceIso = (days) => (days ? new Date(Date.now() - Number(days) * 86400000).toISOString() : undefined);

export default async function buscar(root) {
  const { db } = ctx;
  const tags = await listTags(db);
  const f = { q: '', type: '', level: '', source: '', tag: '', since: '', favorite: false };
  const out = h('div');
  let seq = 0;

  async function run() {
    const mine = ++seq;
    if (!f.q.trim()) return out.replaceChildren(h('p', { class: 'muted small' }, 'Escribe una palabra, frase, explicación o error.'));
    const res = await searchAll(db, f.q, {
      type: f.type || undefined, level: f.level || undefined, source: f.source || undefined,
      tag: f.tag || undefined, since: sinceIso(f.since), favorite: f.favorite,
      // Errores y diario no tienen tipo/nivel/origen/etiqueta: con esos filtros activos solo se buscan elementos.
      kinds: f.type || f.level || f.source || f.tag || f.favorite ? ['items'] : ['items', 'mistakes', 'journal'],
    });
    if (mine !== seq) return;
    if (!res.items.length && !res.mistakes.length && !res.journal.length) return out.replaceChildren(emptyState('Sin resultados.'));
    add(clear(out),
      res.items.length ? h('h3', {}, `Biblioteca (${res.items.length})`) : null,
      res.items.length ? h('ul', { class: 'list' }, res.items.map(({ item: i }) => h('li', {},
        h('a', { class: 'row', href: `#/biblioteca/item/${encodeURIComponent(i.id)}` },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, `${i.favorite ? '★ ' : ''}${i.pl}`), h('div', { class: 'muted small' }, i.es || TYPE_LABELS[i.type])),
          h('span', { class: 'badge' }, TYPE_LABELS[i.type]))))) : null,
      res.mistakes.length ? h('h3', {}, `Errores (${res.mistakes.length})`) : null,
      res.mistakes.length ? h('ul', { class: 'list' }, res.mistakes.map(({ mistake: m, item }) => h('li', {},
        h('a', { class: 'row', href: item ? `#/biblioteca/item/${encodeURIComponent(item.id)}` : '#/errores' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, `${m.userAnswer} → ${m.expected}`), h('div', { class: 'muted small' }, MISTAKE_LABELS[m.category])),
          h('span', { class: 'badge' }, m.resolved ? 'Resuelto' : 'Activo'))))) : null,
      res.journal.length ? h('h3', {}, `Diario (${res.journal.length})`) : null,
      res.journal.length ? h('ul', { class: 'list' }, res.journal.map(({ entry: e }) => h('li', {},
        h('a', { class: 'row', href: `#/diario/${encodeURIComponent(e.id)}` },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, e.original.split('\n')[0].slice(0, 80)), h('div', { class: 'muted small' }, e.date)),
          h('span', { class: 'badge' }, 'Diario'))))) : null);
  }

  const sel = (key, label, options) => h('select', { 'aria-label': label, onchange: (e) => { f[key] = e.target.value; run(); } },
    options.map(([v, l]) => h('option', { value: v }, l)));

  root.append(
    pageHead('Buscar', { back: '#/inicio' }),
    h('input', { type: 'search', placeholder: 'Palabra, frase, explicación o error…', 'aria-label': 'Buscar', autofocus: true, oninput: (e) => { f.q = e.target.value; run(); } }),
    h('details', {}, h('summary', { class: 'small muted' }, 'Filtros'),
      h('div', { class: 'btn-row' },
        sel('type', 'Tipo', TYPE_FILTERS.map(([v, l]) => [v, v ? l : 'Todos los tipos'])),
        sel('level', 'Nivel', [['', 'Todos los niveles'], ...LEVELS.map((l) => [l, l])]),
        sel('source', 'Origen', [['', 'Todos los orígenes'], ...SOURCES.map((s) => [s, SOURCE_LABELS[s]])]),
        tags.length ? sel('tag', 'Etiqueta', [['', 'Todas las etiquetas'], ...tags.map((t) => [t, t])]) : null,
        sel('since', 'Fecha', SINCE),
        h('label', { class: 'chip' }, h('input', { type: 'checkbox', onchange: (e) => { f.favorite = e.target.checked; run(); } }), ' ★ Solo favoritos'))),
    out);
  run();
}
