// Objetivos semanales flexibles. Funciones puras (los objetivos viven en los ajustes).
// Sin castigos: no hay rachas obligatorias ni deudas; cada semana (de lunes a domingo) empieza de cero
// y dejar de practicar unos días no quita nada de lo ya aprendido. Solo se muestra lo hecho esta semana.
import { MAP_CATEGORIES, MIN_ANSWERS, answerEvents } from './knowledge.js';

const DAY = 24 * 60 * 60 * 1000;
export const MAX_TOPICS = 3;
// Tiempo activo estimado: se suman los intervalos entre respuestas (máx. 2 min cada uno) y 30 s por la primera.
export const GAP_CAP_MS = 2 * 60 * 1000;
export const FIRST_ANSWER_MS = 30 * 1000;

/**
 * Objetivos válidos; todo es opcional. { sessionsPerWeek 1-14, minutesPerSession 5-60,
 * reinforceTopics [clave del mapa, máx. 3], writingEntries 1-14 }. Lo no válido se descarta.
 */
export function normalizeGoals(g = {}) {
  const out = {};
  const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined);
  const s = int(g.sessionsPerWeek, 1, 14); if (s) out.sessionsPerWeek = s;
  const m = int(g.minutesPerSession, 5, 60); if (m) out.minutesPerSession = m;
  const w = int(g.writingEntries, 1, 14); if (w) out.writingEntries = w;
  if (Array.isArray(g.reinforceTopics)) {
    const keys = [...new Set(g.reinforceTopics)].filter((k) => MAP_CATEGORIES.some((c) => c.key === k)).slice(0, MAX_TOPICS);
    if (keys.length) out.reinforceTopics = keys;
  }
  return out;
}

export const hasGoals = (g) => Object.keys(normalizeGoals(g)).length > 0;

/** Lunes 00:00 (hora local) de la semana de `date`. */
export function weekStart(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Minutos activos estimados de una sesión dentro del intervalo [from, to). */
export function estimateMinutes(session, from, to) {
  const times = (session.results ?? []).map((r) => new Date(r.at).getTime()).filter((t) => t >= from && t < to).sort((a, b) => a - b);
  if (!times.length) return 0;
  let ms = FIRST_ANSWER_MS;
  for (let i = 1; i < times.length; i++) ms += Math.min(times[i] - times[i - 1], GAP_CAP_MS);
  return ms / 60000;
}

/**
 * Lo hecho esta semana frente a los objetivos. Una sesión cuenta si tiene al menos una respuesta esta
 * semana (aunque se haya interrumpido). Los minutos se suman entre sesiones y se comparan con
 * sesiones × minutos por sesión, así que una sesión corta no «falla»: suma.
 */
export function weekProgress({ sessions = [], journal = [], items = [] }, goalsInput, now = new Date()) {
  const goals = normalizeGoals(goalsInput);
  const from = weekStart(now).getTime();
  const to = from + 7 * DAY;
  const inWeek = sessions.filter((s) => (s.results ?? []).some((r) => { const t = new Date(r.at).getTime(); return t >= from && t < to; }));
  const minutes = inWeek.reduce((n, s) => n + estimateMinutes(s, from, to), 0);
  const events = answerEvents(inWeek, new Map(items.map((i) => [i.id, i]))).filter((e) => e.at >= from && e.at < to);
  const topics = (goals.reinforceTopics ?? []).map((key) => ({
    key, label: MAP_CATEGORIES.find((c) => c.key === key).label,
    done: events.filter((e) => e.area === key).length, target: MIN_ANSWERS,
  }));
  const dayKeys = (d) => new Date(d).getTime();
  return {
    weekStart: new Date(from), weekEnd: new Date(to - 1), goals, anySet: Object.keys(goals).length > 0,
    sessions: { done: inWeek.length, target: goals.sessionsPerWeek ?? null },
    minutes: { done: Math.round(minutes), target: goals.sessionsPerWeek && goals.minutesPerSession ? goals.sessionsPerWeek * goals.minutesPerSession : null },
    minutesPerSession: goals.minutesPerSession ?? null,
    topics,
    writing: { done: journal.filter((e) => { const t = dayKeys(`${e.date}T12:00:00`); return t >= from && t < to; }).length, target: goals.writingEntries ?? null },
  };
}
