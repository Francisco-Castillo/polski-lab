// Inicio: un dashboard que invita a empezar. Una tarjeta principal con la práctica recomendada y UN botón
// coral; debajo, lo que importa (objetivo semanal, repasos, errores, progreso) y accesos rápidos.
import { ctx } from '../app.js';
import { h, icon, progressRing, flagPL } from '../ui/dom.js';
import { MISTAKE_LABELS, weekCard, brand, weekStrip } from '../ui/components.js';
import { weekActivity, activitySummary } from '../services/activity.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { go } from '../router.js';
import { weekProgress } from '../services/goals.js';
import { computeStats } from '../services/stats.js';
import { getSettings } from '../services/settings.js';
import { getUnfinishedSession, abandonSession, startSession, modeLabel } from '../services/session.js';
import { dailyStatus, DAILY_SIZE } from '../services/daily.js';
import { backupReminder } from '../services/backups.js';
import { inboxCount } from '../services/inbox.js';
import { greeting, masterySummary, recommendNext, topMistakeCategories } from '../services/dashboard.js';

const QUICK = [
  { label: 'Diario', icon: 'book', href: '#/diario' },
  { label: 'Sonidos', icon: 'sound', href: '#/sonidos' },
  { label: 'Supervivencia', icon: 'compass', href: '#/supervivencia' },
  { label: 'Mapa', icon: 'map', href: '#/mapa' },
  { label: 'Objetivos', icon: 'target', href: '#/objetivos' },
  { label: 'Importar', icon: 'inbox', href: '#/importar' },
];

export default async function inicio(root) {
  const { db } = ctx;
  const settings = getSettings();
  const [items, reviews, mistakes, unfinished, pendingInbox, sessions, journal, reminder] = await Promise.all([
    db.getAll('items'), db.getAll('reviews'), db.getAll('mistakes'), getUnfinishedSession(db), inboxCount(db), db.getAll('sessions'), db.getAll('journal'),
    backupReminder(db, { reminderDays: settings.backupReminderDays, legacyLast: settings.lastBackupAt }),
  ]);
  const stats = computeStats({ items, reviews, mistakes, lastBackupAt: settings.lastBackupAt });

  root.append(h('div', { class: 'page-head home' }, h('h1', {}, brand(), flagPL()),
    h('a', { class: 'btn btn-icon', href: '#/buscar', 'aria-label': 'Buscar' }, icon('search')),
    h('a', { class: 'btn btn-icon', href: '#/ajustes', 'aria-label': 'Ajustes' }, icon('settings'))));

  const inboxCard = () => h('div', { class: 'card' }, h('strong', {}, `Tienes ${pendingInbox} ${pendingInbox === 1 ? 'elemento' : 'elementos'} por revisar. `),
    h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/bandeja' }, 'Abrir bandeja')));

  // Primer uso: la biblioteca está vacía
  if (!items.length) {
    root.append(
      h('div', { class: 'greet' }, h('div', { class: 'greet-title' }, greeting(new Date(), settings.name))),
      h('section', { class: 'hero' },
        h('div', { class: 'eyebrow' }, 'Bienvenido'),
        h('h2', {}, 'Empieza tu biblioteca'),
        h('p', {}, 'Aún no tienes contenido. Importa lo que aprendiste con ChatGPT o PolyChat, o añade tus primeras palabras a mano.'),
        h('div', { class: 'hero-actions' },
          h('a', { class: 'btn btn-cta btn-big', href: '#/importar' }, 'Importar aprendizaje'),
          h('a', { class: 'btn btn-ghost-light', href: '#/biblioteca/nuevo' }, 'Añadir manualmente'))));
    if (pendingInbox) root.append(inboxCard());
    return;
  }

  // Saludo, nivel declarado y constancia (informativa, sin presión)
  root.append(h('div', { class: 'greet' },
    h('div', { class: 'greet-title' }, greeting(new Date(), settings.name)),
    h('div', { class: 'greet-meta' },
      h('span', { class: 'badge' }, `Nivel ${settings.declaredLevel ?? 'A1'}`),
      h('span', { class: 'muted small' }, stats.streak > 0
        ? `${stats.streak} ${stats.streak === 1 ? 'día' : 'días'} seguidos`
        : 'Hoy es un buen día para repasar un poco'))));

  // Tarjeta principal: la práctica recomendada y el botón coral
  const rec = recommendNext({ unfinished, stats, items, settings });
  const launch = async (mode, newCount = 0) => {
    const s = await startSession(db, mode, { newCount });
    if (s) go(`/sesion/${encodeURIComponent(s.id)}`);
    else { toast('No hay nada para practicar en este modo por ahora.', { ms: 5000 }); go('/practicar'); }
  };
  const hero = h('section', { class: 'hero' });
  if (rec.kind === 'resume') {
    hero.append(
      h('div', { class: 'eyebrow' }, rec.title),
      h('h2', {}, `Retomar: ${modeLabel(unfinished.mode)}`),
      h('p', {}, `${rec.detail} Te quedan ${unfinished.queue.length - unfinished.index}.`),
      h('div', { class: 'hero-actions' },
        h('a', { class: 'btn btn-cta btn-big', href: `#/sesion/${encodeURIComponent(unfinished.id)}` }, 'Continuar'),
        h('button', { class: 'btn btn-ghost-light', onclick: async () => {
          if (await confirmDialog({ title: '¿Descartar la sesión?', message: 'Las respuestas que ya diste quedan guardadas.', confirmText: 'Descartar' })) {
            await abandonSession(db, unfinished);
            location.reload();
          }
        } }, 'Descartar')));
  } else if (rec.kind === 'empty') {
    hero.append(h('div', { class: 'eyebrow' }, 'Hoy'), h('h2', {}, rec.title), h('p', {}, rec.detail),
      h('div', { class: 'hero-actions' }, h('a', { class: 'btn btn-cta btn-big', href: '#/importar' }, 'Importar aprendizaje')));
  } else {
    hero.append(h('div', { class: 'eyebrow' }, 'Hoy toca'), h('h2', {}, rec.title), h('p', {}, rec.detail),
      h('div', { class: 'hero-actions' },
        h('button', { class: 'btn btn-cta btn-big', onclick: () => launch(rec.mode, rec.newCount) }, '▶ Empezar sesión'),
        h('a', { class: 'btn btn-ghost-light', href: '#/practicar' }, 'Elegir otra práctica')));
  }
  root.append(hero);

  const grid = h('div', { class: 'dash-grid' });
  // Hoy: el reto del día (sin racha ni presión) y una sesión breve.
  const daily = dailyStatus(sessions);
  const dailyLabel = { todo: `${DAILY_SIZE} preguntas nuevas hoy`, doing: 'Lo dejaste a medias', done: 'Completado hoy ✓' }[daily.state];
  grid.append(h('div', { class: 'card wide today' }, h('h2', {}, 'Hoy'),
    h('div', { class: 'today-row' },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, icon('star', 20)),
      h('div', { class: 'grow' }, h('strong', {}, 'Reto del día'), h('div', { class: 'muted small' }, dailyLabel)),
      daily.state === 'done' ? null : h('button', { class: 'btn', onclick: () => launch('daily') }, daily.state === 'doing' ? 'Continuar' : 'Empezar')),
    h('div', { class: 'today-row' },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, icon('timer', 20)),
      h('div', { class: 'grow' }, h('strong', {}, 'Sesión de 5 minutos'), h('div', { class: 'muted small' }, 'Unas 8 preguntas mezcladas')),
      h('button', { class: 'btn', onclick: () => launch('quick') }, 'Empezar'))));
  // Tu semana: actividad real (de las sesiones), sin metas ni presión.
  const wk = weekActivity(sessions);
  const act = activitySummary(wk);
  grid.append(h('div', { class: 'card wide' }, h('h2', {}, 'Tu semana'), weekStrip(wk),
    h('p', { class: 'muted small' }, act.weekDays
      ? `Hoy: ${act.todayAnswers} ${act.todayAnswers === 1 ? 'respuesta' : 'respuestas'}${act.todayMinutes ? ` · unos ${act.todayMinutes} min` : ''}. Esta semana: ${act.weekAnswers} en ${act.weekDays} ${act.weekDays === 1 ? 'día' : 'días'}.`
      : 'Todavía no hay actividad esta semana. Cualquier práctica, aunque sea breve, cuenta.'),
    h('a', { href: '#/progreso' }, 'Ver actividad y progreso')));
  const week = weekCard(weekProgress({ sessions, journal, items }, settings.goals));
  if (week) grid.append(Object.assign(week, { className: `${week.className} wide` }));

  // Repasos y errores
  const topCats = topMistakeCategories(stats.mistakesByCategory).map((c) => MISTAKE_LABELS[c]).join(' · ');
  const dueTile = stats.dueNow > 0
    ? h('button', { class: 'stat', type: 'button', onclick: () => launch('review') },
      icon('history', 22), h('span', { class: 'stat-num' }, String(stats.dueNow)), h('span', { class: 'stat-label' }, stats.dueNow === 1 ? 'elemento para repasar' : 'elementos para repasar'))
    : h('a', { class: 'stat', href: '#/practicar' },
      icon('history', 22), h('span', { class: 'stat-num' }, '0'), h('span', { class: 'stat-label' }, 'Nada vencido: practica o suma contenido'));
  const errTile = h('a', { class: 'stat', href: '#/errores' },
    icon('errors', 22), h('span', { class: 'stat-num' }, String(stats.unresolvedMistakes)),
    h('span', { class: 'stat-label' }, stats.unresolvedMistakes ? `${stats.unresolvedMistakes === 1 ? 'error' : 'errores'} sin resolver${topCats ? ` · ${topCats}` : ''}` : 'Sin errores pendientes'));
  grid.append(h('div', { class: 'stat-pair wide' }, dueTile, errTile));

  // Progreso general: elementos dominados de los que estudias (conteos, no porcentajes)
  const mastery = masterySummary(items, reviews);
  if (mastery.total) {
    grid.append(h('div', { class: 'card progress-card' },
      h('div', { class: 'ring-wrap' }, progressRing(mastery.mastered, mastery.total),
        h('div', { class: 'ring-center' }, h('div', { class: 'ring-num' }, String(mastery.mastered)), h('div', { class: 'ring-of' }, `de ${mastery.total}`))),
      h('div', { class: 'grow' }, h('h2', {}, 'Tu progreso'),
        h('p', {}, `${mastery.mastered} ${mastery.mastered === 1 ? 'elemento dominado' : 'elementos dominados'}`),
        h('p', { class: 'muted small' }, `${mastery.inProgress} en aprendizaje · ${mastery.notStarted} sin empezar`),
        h('a', { href: '#/mapa' }, 'Ver mapa de conocimientos'))));
  }

  // Accesos rápidos
  grid.append(h('div', { class: 'quick-grid wide' }, QUICK.map((q) =>
    h('a', { class: 'quick', href: q.href }, icon(q.icon, 24), h('span', {}, q.label)))));

  if (pendingInbox) grid.append(Object.assign(inboxCard(), { className: 'card wide' }));
  if (reminder.due) {
    grid.append(h('div', { class: 'card warn wide' }, h('strong', {}, 'Haz una copia de seguridad. '),
      reminder.days === null ? 'Aún no has exportado un backup.' : `Hace ${reminder.days} días que no exportas un backup`,
      reminder.days === null ? '' : ` y hay ${reminder.unsaved} cambios sin respaldar.`,
      h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/exportar' }, 'Exportar ahora'))));
  }
  root.append(grid);
}
