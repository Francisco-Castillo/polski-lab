// Estadísticas de aprendizaje. Funciones puras sobre los datos ya cargados.
import { STATUSES } from '../data/schema.js';
import { buildDueQueue } from './srs.js';
import { countByCategory } from './mistakes.js';

const DAY = 24 * 60 * 60 * 1000;

/** Clave de día en hora local: "2026-11-28". */
export function dayKey(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function computeStats({ items, reviews, mistakes, now = new Date(), lastBackupAt = null }) {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const i of items) if (i.status in byStatus) byStatus[i.status] += 1;

  const perDay = new Map();
  let totalReviews = 0;
  let week = { total: 0, correct: 0 };
  const weekStart = new Date(now).getTime() - 6 * DAY;
  for (const r of reviews) {
    for (const h of r.history ?? []) {
      totalReviews += 1;
      const k = dayKey(h.at);
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
      if (new Date(h.at).getTime() >= weekStart - DAY) {
        week.total += 1;
        if (h.result !== 'again') week.correct += 1;
      }
    }
  }

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const k = dayKey(new Date(now).getTime() - i * DAY);
    last7.push({ date: k, count: perDay.get(k) ?? 0 });
  }

  // Racha: días consecutivos con repasos; si hoy aún no hay, cuenta desde ayer.
  let streak = 0;
  let cursor = new Date(now).getTime();
  if (!perDay.has(dayKey(cursor))) cursor -= DAY;
  while (perDay.has(dayKey(cursor))) { streak += 1; cursor -= DAY; }

  const daysSinceBackup = lastBackupAt
    ? Math.floor((new Date(now).getTime() - new Date(lastBackupAt).getTime()) / DAY)
    : null;

  return {
    totalItems: items.length,
    byStatus,
    totalReviews,
    last7,
    reviewsThisWeek: last7.reduce((n, d) => n + d.count, 0),
    accuracyWeek: week.total ? Math.round((week.correct / week.total) * 100) : null,
    streak,
    dueNow: buildDueQueue({ items, reviews, now, limit: Infinity }).length,
    mistakesByCategory: countByCategory(mistakes, { onlyUnresolved: true }),
    unresolvedMistakes: mistakes.filter((m) => !m.resolved).length,
    daysSinceBackup,
  };
}
