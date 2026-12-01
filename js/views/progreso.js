import { ctx } from '../app.js';
import { h, add } from '../ui/dom.js';
import { pageHead, STATUS_LABELS, MISTAKE_LABELS, hbars, heatmapGrid } from '../ui/components.js';
import { heatmap, weekActivity, activitySummary } from '../services/activity.js';
import { progressRing } from '../ui/dom.js';
import { masterySummary } from '../services/dashboard.js';
import { computeStats } from '../services/stats.js';
import { getSettings } from '../services/settings.js';

const WEEKDAYS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export default async function progreso(root) {
  const { db } = ctx;
  const [items, reviews, mistakes, sessions] = await Promise.all(['items', 'reviews', 'mistakes', 'sessions'].map((s) => db.getAll(s)));
  const s = computeStats({ items, reviews, mistakes, lastBackupAt: getSettings().lastBackupAt });
  const maxDay = Math.max(1, ...s.last7.map((d) => d.count));
  const tile = (num, label) => h('div', { class: 'tile' }, h('div', { class: 'num' }, String(num)), h('div', { class: 'muted small' }, label));

  const mastery = masterySummary(items, reviews);
  add(root,
    pageHead('Progreso'),
    mastery.total ? h('div', { class: 'card progress-card' },
      h('div', { class: 'ring-wrap' }, progressRing(mastery.mastered, mastery.total),
        h('div', { class: 'ring-center' }, h('div', { class: 'ring-num' }, String(mastery.mastered)), h('div', { class: 'ring-of' }, `de ${mastery.total}`))),
      h('div', { class: 'grow' }, h('h2', {}, 'Elementos dominados'),
        h('p', { class: 'muted small' }, `${mastery.inProgress} en aprendizaje · ${mastery.notStarted} sin empezar. «Dominado» se calcula con tus repasos reales.`))) : null,
    h('div', { class: 'tiles' },
      tile(s.byStatus.learned, STATUS_LABELS.learned), tile(s.byStatus.learning, STATUS_LABELS.learning),
      tile(s.byStatus.pending, STATUS_LABELS.pending), tile(s.streak, s.streak === 1 ? 'día de racha' : 'días de racha')),
    h('div', { class: 'card' }, h('h2', {}, 'Fortalezas y debilidades'),
      h('p', { class: 'muted small' }, 'Qué vas dominando y qué refuerzo necesitas, con datos reales de tu práctica.'),
      h('div', { class: 'btn-row' },
        h('a', { class: 'btn btn-cta', href: '#/mapa' }, 'Mapa de conocimientos'),
        h('a', { class: 'btn', href: '#/objetivos' }, 'Objetivos semanales'),
        h('a', { class: 'btn', href: '#/informe' }, 'Informe para ChatGPT'))),
    h('div', { class: 'card' }, h('h2', {}, 'Tu actividad'),
      h('p', { class: 'muted small' }, 'Cada cuadro es un día (columnas = semanas, lunes arriba). Se calcula con las respuestas de tus sesiones; cuanto más oscuro, más respuestas.'),
      heatmapGrid(heatmap(sessions)),
      h('p', { class: 'muted small' }, (() => { const a = activitySummary(weekActivity(sessions)); return `Esta semana: ${a.weekAnswers} respuestas en ${a.weekDays} ${a.weekDays === 1 ? 'día' : 'días'}${a.weekMinutes ? ` · unos ${a.weekMinutes} min activos` : ''}.`; })())),
    h('div', { class: 'card' },
      h('h2', {}, 'Repasos de los últimos 7 días'),
      h('div', { class: 'bars', role: 'img', 'aria-label': `Repasos por día: ${s.last7.map((d) => d.count).join(', ')}` },
        s.last7.map((d) => h('div', { class: `bar ${d.count ? '' : 'zero'}`, style: `height:${(d.count / maxDay) * 100}%`, title: `${d.date}: ${d.count}` }))),
      h('div', { class: 'bar-labels' }, s.last7.map((d) => h('span', {}, WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]))),
      h('p', { class: 'muted small' }, `${s.reviewsThisWeek} repasos esta semana`
        + (s.accuracyWeek !== null ? ` · ${s.accuracyWeek}% sin fallar` : '') + ` · ${s.totalReviews} en total`),
      h('p', { class: 'muted small' }, s.dueNow ? `${s.dueNow} elementos vencidos para repasar.` : 'No tienes repasos vencidos.')),
    h('div', { class: 'card' }, h('h2', {}, 'Errores sin resolver'),
      s.unresolvedMistakes ? hbars(Object.entries(s.mistakesByCategory).map(([c, n]) => ({ label: MISTAKE_LABELS[c], value: n }))) : h('p', { class: 'muted' }, 'Ninguno por ahora.')),
    h('div', { class: `card ${s.daysSinceBackup === null || s.daysSinceBackup >= 14 ? 'warn' : ''}` },
      h('h2', {}, 'Copia de seguridad'),
      h('p', {}, s.daysSinceBackup === null ? 'Aún no has exportado un backup.' : `Último backup: hace ${s.daysSinceBackup} ${s.daysSinceBackup === 1 ? 'día' : 'días'}.`),
      h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/exportar' }, 'Exportar'), h('a', { class: 'btn', href: '#/importar' }, 'Importar / restaurar'))));
}
