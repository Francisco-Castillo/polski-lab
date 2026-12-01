// Mapa de conocimientos: fortalezas y debilidades por categoría a partir de resultados REALES
// (respuestas de las sesiones, repasos y errores). Funciones puras.
// Reglas que conviene recordar:
//  - Es progreso dentro de Polski Lab, no el nivel real de polaco: estudiar muchos elementos no es dominar el idioma.
//  - Toda cifra se muestra con su base (p. ej. «12 de 40»). Con menos de MIN_ANSWERS respuestas, «sin datos suficientes».
//  - Las categorías que ningún ejercicio mide directamente (género, casos) solo cuentan los errores que marca la persona.
import { masteryOf, MASTERY_LEVELS } from './mastery.js';
import { normalizeLoose } from './text.js';
import { RECALL_TYPES } from './srs.js';

export const MAP_CATEGORIES = [
  { key: 'vocabulario', label: 'Vocabulario' },
  { key: 'pronombres', label: 'Pronombres' },
  { key: 'verbos', label: 'Verbos' },
  { key: 'conjugaciones', label: 'Conjugaciones' },
  { key: 'genero', label: 'Género' },
  { key: 'casos', label: 'Casos gramaticales' },
  { key: 'construccion', label: 'Construcción de frases' },
  { key: 'comprension', label: 'Comprensión' },
];
export const MIN_ANSWERS = 5;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Siguiente práctica recomendada por categoría (correspondencia fija, no un diagnóstico). */
export const NEXT_PRACTICE = {
  vocabulario: [{ mode: 'review', label: 'Repaso' }],
  pronombres: [{ mode: 'review', label: 'Repaso' }, { mode: 'transform', label: 'Transformar frases' }],
  verbos: [{ mode: 'study', label: 'Sesión de estudio' }],
  conjugaciones: [{ mode: 'transform', label: 'Transformar frases' }],
  genero: [{ mode: 'errors', label: 'Practicar mis errores' }],
  casos: [{ mode: 'errors', label: 'Practicar mis errores' }],
  construccion: [{ mode: 'sentences', label: 'Constructor de frases' }, { route: '/diario', label: 'Escribir en el diario' }],
  comprension: [{ route: '/sonidos/escuchar', label: 'Escuchar y elegir' }],
};

/** ¿Es un pronombre? Palabras con clase «pronombre» o con categoría/etiqueta «pronombres». */
export function isPronoun(item) {
  return item.type === 'word' && (normalizeLoose(item.data?.partOfSpeech ?? '').startsWith('pronombre')
    || normalizeLoose(item.category ?? '') === 'pronombres' || (item.tags ?? []).some((t) => normalizeLoose(t) === 'pronombres'));
}

/** Categoría del mapa a la que pertenece un elemento repasable (o null). */
export function itemArea(item) {
  if (!RECALL_TYPES.includes(item.type) || item.type === 'situation') return null;
  if (item.type === 'verb') return 'verbos';
  if (item.type === 'phrase') return 'construccion';
  return isPronoun(item) ? 'pronombres' : 'vocabulario';
}

function eventArea(ex, item) {
  if (ex.dialogue) return 'construccion';
  if (ex.kind === 'listen' || ex.kind === 'dictation') return 'comprension';
  if (ex.transform === 'pronoun' || ex.transform === 'tense') return 'conjugaciones';
  if (ex.conjugation || (ex.kind === 'fill' && ex.defaultCategory === 'conjugacion')) return 'conjugaciones';
  if (ex.transform === 'number') return 'vocabulario';
  if (ex.kind === 'order' || ex.kind === 'build') return 'construccion';
  if (item) return itemArea(item);
  return ex.defaultCategory === 'vocabulario' ? 'vocabulario' : null;
}

/** Respuestas reales de las sesiones: [{ at (ms), ok, itemId, area }]. Las tarjetas «nuevo» no cuentan. */
export function answerEvents(sessions, itemsById = new Map()) {
  const out = [];
  for (const s of sessions) {
    for (const r of s.results ?? []) {
      const ex = s.queue?.[r.index]?.exercise;
      if (!ex || ex.kind === 'learn' || r.retry) continue;
      out.push({ at: new Date(r.at).getTime(), ok: r.result !== 'again', itemId: r.itemId ?? null, area: eventArea(ex, itemsById.get(r.itemId ?? ex.itemId)) });
    }
  }
  return out.filter((e) => e.area);
}

/** Categoría del mapa de un error (o null si no se puede decir). */
export function mistakeArea(m, itemsById) {
  switch (m.category) {
    case 'conjugacion': return 'conjugaciones';
    case 'genero': return 'genero';
    case 'casos': return 'casos';
    case 'orden': return 'construccion';
    case 'comprension': return 'comprension';
    default: { // vocabulario, numero, ortografia: según el elemento
      const item = itemsById.get(m.itemId);
      if (item) return itemArea(item);
      return m.category === 'vocabulario' ? 'vocabulario' : null;
    }
  }
}

const monday = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };

/**
 * Construye el mapa. Devuelve { categories: [...], totalAnswers, now }. Cada categoría:
 * { key, label, answers: { total, correct, recentTotal, recentCorrect }, enough, items | null,
 *   mistakes: { active, overcome, frequent }, weeks: [{ week, total, correct }], next }.
 */
export function buildKnowledge({ items, reviews, mistakes, sessions }, now = new Date()) {
  const t = new Date(now).getTime();
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const events = answerEvents(sessions, itemsById);
  const startWeek = monday(t) - 5 * WEEK;

  const categories = MAP_CATEGORIES.map(({ key, label }) => {
    const mine = events.filter((e) => e.area === key);
    const recent = mine.filter((e) => t - e.at <= 30 * 24 * 60 * 60 * 1000);
    const weeks = Array.from({ length: 6 }, (_, i) => ({ start: startWeek + i * WEEK, total: 0, correct: 0 }));
    for (const e of mine) { const w = weeks.find((x) => monday(e.at) === x.start); if (w) { w.total += 1; if (e.ok) w.correct += 1; } }

    const own = items.filter((i) => itemArea(i) === key);
    const itemInfo = ['vocabulario', 'pronombres', 'verbos', 'construccion'].includes(key) ? (() => {
      const byLevel = Object.fromEntries(MASTERY_LEVELS.map((l) => [l, 0]));
      const rows = own.map((item) => ({ item, mastery: masteryOf(reviewOf.get(item.id)) }));
      for (const r of rows) byLevel[r.mastery.level] += 1;
      return {
        total: rows.length, byLevel, reviewed: rows.filter((r) => r.mastery.level !== 'new').length,
        mastered: rows.filter((r) => r.mastery.level === 'mastered').map((r) => r.item),
        pending: rows.filter((r) => r.mastery.level !== 'mastered').map((r) => ({ item: r.item, level: r.mastery.level })),
      };
    })() : null;

    const mm = mistakes.filter((m) => mistakeArea(m, itemsById) === key);
    const counts = new Map();
    for (const m of mm) if (!m.resolved && m.itemId) counts.set(m.itemId, (counts.get(m.itemId) ?? 0) + 1);

    return {
      key, label,
      answers: { total: mine.length, correct: mine.filter((e) => e.ok).length, recentTotal: recent.length, recentCorrect: recent.filter((e) => e.ok).length },
      enough: mine.length >= MIN_ANSWERS,
      items: itemInfo,
      mistakes: {
        active: mm.filter((m) => !m.resolved).length, overcome: mm.filter((m) => m.overcomeAt).length,
        frequent: [...counts].map(([itemId, count]) => ({ item: itemsById.get(itemId) ?? null, itemId, count })).sort((a, b) => b.count - a.count).slice(0, 5),
      },
      weeks: weeks.map((w) => ({ week: new Date(w.start).toISOString().slice(0, 10), total: w.total, correct: w.correct })),
      next: NEXT_PRACTICE[key],
    };
  });
  return { categories, totalAnswers: events.length, now: new Date(t) };
}

/** Texto corto del indicador de una categoría, siempre con su base. */
export function summaryLine(cat) {
  if (cat.items) {
    if (!cat.items.total) return cat.enough ? `${cat.answers.correct} de ${cat.answers.total} respuestas correctas` : 'Sin elementos todavía';
    return `${cat.items.byLevel.mastered} de ${cat.items.total} dominados`;
  }
  return cat.enough ? `${cat.answers.correct} de ${cat.answers.total} respuestas correctas` : 'Sin datos suficientes';
}
