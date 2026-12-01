// Actividad real: lo que se hizo cada día, calculado desde las respuestas de las sesiones (`results[].at`).
// No guarda nada. Se cuentan respuestas y tarjetas nuevas; los minutos son una estimación del tiempo activo
// (la misma de los objetivos semanales). No hay puntos, rachas obligatorias ni comparaciones.
import { dayKey } from './stats.js';
import { estimateMinutes, weekStart } from './goals.js';

/** Medianoche local del día de `date`, en ms. */
export const startOfDay = (date) => { const d = new Date(date); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Nivel 0–4 de intensidad según las respuestas del día (para el mapa de actividad). */
export function activityLevel(total) {
  if (total <= 0) return 0;
  if (total < 5) return 1;
  if (total < 10) return 2;
  if (total < 20) return 3;
  return 4;
}

/**
 * Actividad por día en el rango [from, to] (días enteros, hora local): [{ date, total, answers, correct, minutes, sessions }].
 * `total` incluye las tarjetas nuevas; `answers` solo preguntas. Una sesión sin pasos guardados cuenta como pregunta.
 */
export function activityByDay(sessions, from, to) {
  const days = [];
  // Se avanza con setDate (no sumando 24 h) para que los días de cambio de hora no se salten ni se repitan.
  for (const d = new Date(startOfDay(from)); d.getTime() <= startOfDay(to); d.setDate(d.getDate() + 1)) {
    const next = new Date(d); next.setDate(next.getDate() + 1);
    days.push({ t: d.getTime(), end: next.getTime(), date: dayKey(d), total: 0, answers: 0, correct: 0, minutes: 0, sessions: 0 });
  }
  const byKey = new Map(days.map((d) => [d.date, d]));
  for (const s of sessions) {
    const touched = new Set();
    for (const r of s.results ?? []) {
      const day = byKey.get(dayKey(r.at));
      if (!day) continue;
      touched.add(day);
      day.total += 1;
      if (s.queue?.[r.index]?.exercise?.kind !== 'learn') {
        day.answers += 1;
        if (r.result !== 'again') day.correct += 1;
      }
    }
    for (const day of touched) {
      day.sessions += 1;
      day.minutes += estimateMinutes(s, day.t, day.end);
    }
  }
  return days.map(({ t, end, ...rest }) => ({ ...rest, minutes: Math.round(rest.minutes) }));
}

/** Semana actual (lunes a domingo) con el día de hoy y los días futuros marcados. */
export function weekActivity(sessions, now = new Date()) {
  const start = weekStart(now);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const today = dayKey(now);
  return activityByDay(sessions, start, end).map((d) => ({ ...d, isToday: d.date === today, future: d.date > today, level: activityLevel(d.total) }));
}

/** Mapa de actividad: `weeks` columnas (la última es la semana actual), lunes arriba. Cada celda lleva su nivel. */
export function heatmap(sessions, now = new Date(), weeks = 5) {
  const start = weekStart(now);
  start.setDate(start.getDate() - 7 * (weeks - 1));
  const end = new Date(weekStart(now)); end.setDate(end.getDate() + 6);
  const today = dayKey(now);
  const days = activityByDay(sessions, start, end).map((d) => ({ ...d, isToday: d.date === today, future: d.date > today, level: activityLevel(d.total) }));
  return Array.from({ length: weeks }, (_, w) => days.slice(w * 7, w * 7 + 7));
}

/** Cifras de hoy y de la semana a partir de la actividad de la semana. */
export function activitySummary(week) {
  const today = week.find((d) => d.isToday) ?? { answers: 0, minutes: 0, total: 0 };
  return {
    todayAnswers: today.answers, todayTotal: today.total, todayMinutes: today.minutes,
    weekAnswers: week.reduce((n, d) => n + d.answers, 0),
    weekMinutes: week.reduce((n, d) => n + d.minutes, 0),
    weekDays: week.filter((d) => d.total > 0).length,
  };
}
