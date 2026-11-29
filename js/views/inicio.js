import { ctx } from '../app.js';
import { h, icon } from '../ui/dom.js';
import { MISTAKE_LABELS, emptyState, weekCard } from '../ui/components.js';
import { weekProgress } from '../services/goals.js';
import { computeStats } from '../services/stats.js';
import { getSettings } from '../services/settings.js';
import { getUnfinishedSession, abandonSession, modeLabel } from '../services/session.js';
import { confirmDialog } from '../ui/dialog.js';
import { backupReminder } from '../services/backups.js';
import { inboxCount } from '../services/inbox.js';

export default async function inicio(root) {
  const { db } = ctx;
  const settings = getSettings();
  const [items, reviews, mistakes, unfinished, pendingInbox, sessions, journal, reminder] = await Promise.all([
    db.getAll('items'), db.getAll('reviews'), db.getAll('mistakes'), getUnfinishedSession(db), inboxCount(db), db.getAll('sessions'), db.getAll('journal'),
    backupReminder(db, { reminderDays: settings.backupReminderDays, legacyLast: settings.lastBackupAt }),
  ]);
  const stats = computeStats({ items, reviews, mistakes, lastBackupAt: settings.lastBackupAt });

  root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Polski Lab'),
    h('a', { class: 'btn btn-icon', href: '#/buscar', 'aria-label': 'Buscar' }, icon('search')),
    h('a', { class: 'btn btn-icon', href: '#/ajustes', 'aria-label': 'Ajustes' }, icon('settings'))));

  const inboxCard = () => h('div', { class: 'card' }, h('strong', {}, `Tienes ${pendingInbox} ${pendingInbox === 1 ? 'elemento' : 'elementos'} por revisar. `),
    h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/bandeja' }, 'Abrir bandeja')));

  if (!items.length) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Empieza tu biblioteca'),
      h('p', {}, 'Aún no tienes contenido. Importa lo que aprendiste con ChatGPT o PolyChat, o añade tus primeras palabras a mano.'),
      h('div', { class: 'btn-row' },
        h('a', { class: 'btn btn-primary', href: '#/importar' }, 'Importar aprendizaje'),
        h('a', { class: 'btn', href: '#/biblioteca/nuevo' }, 'Añadir manualmente'))));
    if (pendingInbox) root.append(inboxCard());
    return;
  }

  root.append(h('p', { class: 'muted' }, stats.streak > 0
    ? `Racha: ${stats.streak} ${stats.streak === 1 ? 'día' : 'días'} seguidos.`
    : 'Hoy es un buen día para repasar un poco.'));

  if (unfinished) {
    const left = unfinished.queue.length - unfinished.index;
    root.append(h('div', { class: 'card' },
      h('h2', {}, `Retomar: ${modeLabel(unfinished.mode)}`),
      h('p', { class: 'muted' }, `Vas por ${unfinished.index} de ${unfinished.queue.length}. Te quedan ${left}.`),
      h('div', { class: 'btn-row' },
        h('a', { class: 'btn btn-primary btn-big', href: `#/sesion/${encodeURIComponent(unfinished.id)}` }, 'Continuar'),
        h('button', { class: 'btn', onclick: async () => {
          if (await confirmDialog({ title: '¿Descartar la sesión?', message: 'Las respuestas que ya diste quedan guardadas.', confirmText: 'Descartar' })) {
            await abandonSession(db, unfinished);
            location.reload();
          }
        } }, 'Descartar'))));
  } else {
    root.append(h('div', { class: 'card' },
      h('a', { class: 'btn btn-primary btn-big btn-block', href: '#/practicar' }, '▶ Empezar sesión'),
      h('p', { class: 'muted small' }, stats.dueNow ? `${stats.dueNow} para repasar hoy · 10–15 minutos` : 'Nada vencido: puedes practicar o sumar contenido nuevo.')));
  }

  const week = weekCard(weekProgress({ sessions, journal, items }, settings.goals));
  if (week) root.append(week);

  const weak = Object.entries(stats.mistakesByCategory).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (weak.length) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Para reforzar'),
      h('ul', { class: 'list' }, weak.map(([cat, n]) => h('li', { class: 'row' }, h('span', { class: 'grow' }, MISTAKE_LABELS[cat]), h('span', { class: 'badge' }, `${n} ${n === 1 ? 'error' : 'errores'}`)))),
      h('a', { class: 'btn btn-block', href: '#/errores' }, 'Ver errores')));
  }

  if (pendingInbox) root.append(inboxCard());
  if (reminder.due) {
    root.append(h('div', { class: 'card warn' }, h('strong', {}, 'Haz una copia de seguridad. '),
      reminder.days === null ? 'Aún no has exportado un backup.' : `Hace ${reminder.days} días que no exportas un backup`,
      reminder.days === null ? '' : ` y hay ${reminder.unsaved} cambios sin respaldar.`,
      h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/exportar' }, 'Exportar ahora'))));
  }
  root.append(emptyState('¿Tienes material nuevo de una clase?', h('a', { class: 'btn', href: '#/importar' }, 'Importar aprendizaje')));
}
