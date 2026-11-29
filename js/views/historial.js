// Historial de cambios: versiones anteriores de elementos editados, reemplazados o eliminados.
import { ctx } from '../app.js';
import { h, clear } from '../ui/dom.js';
import { pageHead, TYPE_LABELS, fmtDate, emptyState } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { listChanges, restoreChange } from '../services/changes.js';

const REASON = { edit: 'Editado', replace: 'Reemplazado al importar', delete: 'Eliminado', restore: 'Antes de restaurar otra versión' };

export default async function historial(root) {
  const { db } = ctx;
  const list = h('div');

  async function paint() {
    const changes = await listChanges(db, { limit: 100 });
    clear(list);
    if (!changes.length) return list.append(emptyState('Aún no hay versiones anteriores. Aparecen al editar, reemplazar o eliminar elementos.'));
    list.append(h('ul', { class: 'list' }, changes.map((c) => h('li', { class: 'card flat' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, `${c.previous.pl}${c.previous.es ? ` — ${c.previous.es}` : ''}`),
          h('div', { class: 'muted small' }, `${REASON[c.reason]} · ${fmtDate(c.at)} · ${TYPE_LABELS[c.previous.type]}`)),
        h('button', { class: 'btn', onclick: async () => {
          const ok = await confirmDialog({
            title: '¿Restaurar esta versión?',
            message: 'El elemento volverá a su contenido de entonces. Si existe ahora, su versión actual queda guardada en el historial.',
            confirmText: 'Restaurar',
          });
          if (!ok) return;
          try {
            const r = await restoreChange(db, c.id);
            toast(r.recreated ? 'Elemento recuperado.' : 'Versión restaurada.');
            paint();
          } catch (err) { toast(err.message, { ms: 6000 }); }
        } }, 'Restaurar'))))));
  }

  root.append(pageHead('Historial de cambios', { back: '#/biblioteca' }),
    h('p', { class: 'muted small' }, 'Se guardan hasta 20 versiones anteriores por elemento. Aquí también puedes recuperar elementos eliminados.'), list);
  await paint();
}
