import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead, MISTAKE_LABELS, hbars, emptyState, fmtDate } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { countByCategory, frequentItems, listMistakes, setResolved } from '../services/mistakes.js';
import { startSession } from '../services/session.js';
import { go } from '../router.js';

export default async function errores(root) {
  const { db } = ctx;
  const [all, items] = await Promise.all([listMistakes(db), db.getAll('items')]);
  const byId = new Map(items.map((i) => [i.id, i]));
  root.append(pageHead('Errores'));

  if (!all.length) {
    root.append(emptyState('Todavía no has registrado errores. Aparecerán aquí cuando falles un ejercicio.'));
    return;
  }

  const pending = all.filter((m) => !m.resolved);
  root.append(h('div', { class: 'card' },
    h('h2', {}, 'Por categoría'),
    hbars(Object.entries(countByCategory(all, { onlyUnresolved: true })).map(([c, n]) => ({ label: MISTAKE_LABELS[c], value: n }))),
    h('button', { class: 'btn btn-primary btn-block', disabled: !pending.length, onclick: async () => {
      const s = await startSession(db, 'errors');
      if (s) go(`/sesion/${encodeURIComponent(s.id)}`);
      else toast('No se pudieron generar ejercicios con tus errores pendientes.');
    } }, pending.length ? `Practicar mis errores (${pending.length})` : 'Sin errores pendientes')));

  const frequent = frequentItems(all, 8);
  if (frequent.length) {
    root.append(h('h2', {}, 'Más frecuentes'), h('ul', { class: 'list' }, frequent.map((f) => {
      const item = byId.get(f.itemId);
      const top = Object.entries(f.categories).sort((a, b) => b[1] - a[1])[0][0];
      return h('li', {}, h('a', { class: 'row', href: item ? `#/biblioteca/item/${encodeURIComponent(item.id)}` : '#/errores' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, item?.pl ?? f.lastMistake.expected), h('div', { class: 'muted small' }, MISTAKE_LABELS[top])),
        h('span', { class: 'badge' }, `${f.count}×`)));
    })));
  }

  let filter = '';
  const history = h('ul', { class: 'list' });
  const chips = h('div', { class: 'chips' });
  const paint = () => {
    chips.replaceChildren(...[['', 'Todos'], ...Object.entries(MISTAKE_LABELS)].map(([v, l]) =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(filter === v), onclick: () => { filter = v; paint(); } }, l)));
    history.replaceChildren(...all.filter((m) => !filter || m.category === filter).slice(0, 100).map((m) => {
      const item = byId.get(m.itemId);
      return h('li', { class: 'row' },
        h('div', { class: 'grow' },
          h('div', { class: 'title' }, m.expected),
          h('div', { class: 'muted small' }, `Tu respuesta: ${m.userAnswer}${item ? ` · ${item.pl}` : ''}`),
          h('div', { class: 'muted small' }, `${MISTAKE_LABELS[m.category]} · ${fmtDate(m.at)}`)),
        h('button', { class: 'chip', 'aria-pressed': String(Boolean(m.resolved)), onclick: async () => {
          await setResolved(db, m.id, !m.resolved);
          m.resolved = !m.resolved;
          paint();
        } }, m.resolved ? 'Resuelto' : 'Pendiente'));
    }));
  };
  root.append(h('h2', {}, 'Historial'), chips, history);
  paint();
}
