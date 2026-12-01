// Informe de aprendizaje portable (JSON estructurado, Markdown y resumen para pegar en ChatGPT).
// Solo contiene datos reales de la app. NO inventa niveles ni conocimientos: el nivel es el que declara
// la persona y los temas se describen con conteos y su base. El texto del diario no se incluye.
import { buildKnowledge, summaryLine, MIN_ANSWERS } from './knowledge.js';
import { masteryOf } from './mastery.js';
import { buildDueQueue } from './srs.js';
import { modeLabel } from './session.js';
import { dayKey } from './stats.js';

export const REPORT_FORMAT = 'polski-lab-report';
export const REPORT_VERSION = 1;
const LIST_LIMIT = 40;
const DAY = 24 * 60 * 60 * 1000;

const TYPE_NAMES = { word: 'palabras', phrase: 'frases', verb: 'verbos', grammar: 'apuntes de gramática', exercise: 'ejercicios', note: 'apuntes', situation: 'situaciones' };
const label = (i) => (i.es ? `${i.pl} (${i.es})` : i.pl);
const limited = (list) => ({ total: list.length, shown: list.slice(0, LIST_LIMIT), more: Math.max(0, list.length - LIST_LIMIT) });

/** Construye el informe. `data`: { items, reviews, mistakes, sessions, journal, settings }. */
export function buildReport({ items, reviews, mistakes, sessions, journal = [], settings = {} }, now = new Date()) {
  const t = new Date(now).getTime();
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const knowledge = buildKnowledge({ items, reviews, mistakes, sessions }, now);

  const byType = {};
  const byLevel = {};
  const byStatus = { pending: 0, learning: 0, learned: 0 };
  for (const i of items) {
    byType[i.type] = (byType[i.type] ?? 0) + 1;
    byLevel[i.level ?? 'sin nivel'] = (byLevel[i.level ?? 'sin nivel'] ?? 0) + 1;
    if (i.status in byStatus) byStatus[i.status] += 1;
  }

  const vocab = items.filter((i) => ['word', 'phrase', 'verb'].includes(i.type));
  const levelOf = (i) => masteryOf(reviewOf.get(i.id)).level;
  const mastered = vocab.filter((i) => levelOf(i) === 'mastered');
  const consolidating = vocab.filter((i) => levelOf(i) === 'consolidating');
  const learning = vocab.filter((i) => ['learning', 'forgotten'].includes(levelOf(i)));
  const forgotten = vocab.filter((i) => levelOf(i) === 'forgotten');

  const cats = knowledge.categories.map((c) => ({
    key: c.key, label: c.label, summary: summaryLine(c), enough: c.enough,
    answers: { total: c.answers.total, correct: c.answers.correct },
    items: c.items ? { total: c.items.total, mastered: c.items.byLevel.mastered, reviewed: c.items.reviewed } : null,
    activeMistakes: c.mistakes.active, overcomeMistakes: c.mistakes.overcome,
  }));
  const measured = knowledge.categories.filter((c) => c.enough)
    .map((c) => ({ c, ratio: c.answers.correct / c.answers.total })).sort((a, b) => b.ratio - a.ratio || b.c.answers.total - a.c.answers.total);
  const comparable = measured.length >= 2;

  const active = mistakes.filter((m) => !m.resolved);
  const byItem = new Map();
  for (const m of active) {
    const key = m.itemId ?? `sin-elemento:${m.expected}`;
    const e = byItem.get(key) ?? { item: items.find((i) => i.id === m.itemId) ?? null, count: 0, last: m };
    e.count += 1;
    if (m.at >= e.last.at) e.last = m;
    byItem.set(key, e);
  }
  const frequentMistakes = [...byItem.values()].sort((a, b) => b.count - a.count || b.last.at.localeCompare(a.last.at)).slice(0, 8)
    .map((e) => ({ pl: e.item?.pl ?? e.last.expected, es: e.item?.es ?? null, category: e.last.category, count: e.count, yourAnswer: e.last.userAnswer, expected: e.last.expected }));
  const mistakeCategories = {};
  for (const m of active) mistakeCategories[m.category] = (mistakeCategories[m.category] ?? 0) + 1;

  const recentSessions = sessions.filter((s) => (s.results ?? []).length).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5)
    .map((s) => ({ date: dayKey(s.startedAt), mode: modeLabel(s.mode), answered: s.results.filter((r) => !r.retry).length, correct: s.results.filter((r) => !r.retry && r.result !== 'again').length }));

  const dueNow = buildDueQueue({ items, reviews, mistakes, now, limit: Infinity }).length;
  const lastSessionAt = sessions.flatMap((s) => (s.results ?? []).map((r) => new Date(r.at).getTime())).sort((a, b) => b - a)[0] ?? null;
  const daysSince = lastSessionAt ? Math.floor((t - lastSessionAt) / DAY) : null;
  const recentDiary = journal.filter((e) => new Date(`${e.date}T12:00:00`).getTime() >= t - 14 * DAY).length;

  const recommendations = [];
  if (dueNow) recommendations.push(`Repasar los ${dueNow} elementos que ya tocan.`);
  if (forgotten.length) recommendations.push(`${forgotten.length} elementos están olvidados (fallo reciente): conviene repasarlos primero.`);
  if (comparable) {
    const weakest = measured[measured.length - 1].c;
    recommendations.push(`Reforzar «${weakest.label}» (${weakest.answers.correct} de ${weakest.answers.total} respuestas correctas): ${weakest.next[0].label}.`);
  }
  const unmeasured = knowledge.categories.filter((c) => !c.enough && !['genero', 'casos'].includes(c.key)).map((c) => c.label);
  if (unmeasured.length) recommendations.push(`Aún no hay datos suficientes (menos de ${MIN_ANSWERS} respuestas) en: ${unmeasured.join(', ')}.`);
  if (daysSince !== null && daysSince >= 4) recommendations.push(`Hace ${daysSince} días que no practicas: una sesión corta basta para retomar.`);
  if (!recentDiary) recommendations.push('Escribir una entrada corta en el diario (3 a 5 frases).');

  return {
    format: REPORT_FORMAT, reportVersion: REPORT_VERSION, generatedAt: new Date(t).toISOString(),
    student: {
      nativeLanguage: 'español', studiedLanguage: 'polaco', declaredLevel: settings.declaredLevel ?? null,
      levelNote: 'Nivel declarado por la persona. Polski Lab no estima niveles ni lo verifica.',
    },
    library: { totalItems: items.length, byType, byLevel, byStatus },
    vocabulary: { mastered: limited(mastered.map(label)), consolidating: limited(consolidating.map(label)), learning: limited(learning.map(label)), pending: vocab.filter((i) => levelOf(i) === 'new').length },
    practice: {
      totalAnswers: knowledge.totalAnswers, minAnswersToMeasure: MIN_ANSWERS, categories: cats,
      comparison: comparable ? {
        best: { label: measured[0].c.label, correct: measured[0].c.answers.correct, total: measured[0].c.answers.total },
        weakest: { label: measured[measured.length - 1].c.label, correct: measured[measured.length - 1].c.answers.correct, total: measured[measured.length - 1].c.answers.total },
      } : null,
    },
    mistakes: { active: active.length, byCategory: mistakeCategories, frequent: frequentMistakes },
    recentSessions, dueNow,
    diary: { entries: journal.length, lastEntry: journal.map((e) => e.date).sort().pop() ?? null, note: 'El texto del diario no se incluye en el informe.' },
    recommendations,
  };
}

export const reportToJson = (report) => JSON.stringify(report, null, 2);

const listLine = (l) => `${l.shown.join(', ')}${l.more ? ` (y ${l.more} más)` : ''}`;
const fmtLevels = (byLevel) => Object.entries(byLevel).map(([k, n]) => `${k}: ${n}`).join(', ');
const catLine = (c) => `${c.label}: ${c.summary}${c.activeMistakes ? ` · ${c.activeMistakes} errores sin resolver` : ''}`;

/** Informe legible en Markdown. */
export function reportToMarkdown(r) {
  const L = [`# Informe de aprendizaje de polaco`, '', `Generado por Polski Lab el ${r.generatedAt.slice(0, 10)}. Datos reales de la app; no se ha inventado ningún nivel.`, ''];
  L.push('## Estudiante', `- Lengua materna: ${r.student.nativeLanguage}.`, `- Nivel declarado: ${r.student.declaredLevel ?? 'no indicado'} (${r.student.levelNote})`, '');
  L.push('## Contenido estudiado',
    `- ${r.library.totalItems} elementos: ${Object.entries(r.library.byType).map(([k, n]) => `${n} ${TYPE_NAMES[k] ?? k}`).join(', ') || 'ninguno'}.`,
    `- Por nivel: ${fmtLevels(r.library.byLevel) || '—'}.`,
    `- Estado: ${r.library.byStatus.learned} aprendidos, ${r.library.byStatus.learning} en aprendizaje, ${r.library.byStatus.pending} pendientes.`, '');
  const v = r.vocabulary;
  L.push('## Vocabulario',
    `- Dominado (${v.mastered.total}): ${v.mastered.total ? listLine(v.mastered) : '—'}`,
    `- Consolidando (${v.consolidating.total}): ${v.consolidating.total ? listLine(v.consolidating) : '—'}`,
    `- En aprendizaje u olvidado (${v.learning.total}): ${v.learning.total ? listLine(v.learning) : '—'}`,
    `- Sin repasar todavía: ${v.pending}.`, '');
  L.push('## Resultados por tema', `Solo hay valoración con ${r.practice.minAnswersToMeasure} o más respuestas; los números son de la práctica en Polski Lab, no del nivel real.`, '', ...r.practice.categories.map((c) => `- ${catLine(c)}`));
  if (r.practice.comparison) L.push('', `Mejor resultado: ${r.practice.comparison.best.label} (${r.practice.comparison.best.correct} de ${r.practice.comparison.best.total}). Más por reforzar: ${r.practice.comparison.weakest.label} (${r.practice.comparison.weakest.correct} de ${r.practice.comparison.weakest.total}).`);
  L.push('', '## Errores frecuentes (sin resolver)');
  L.push(...(r.mistakes.frequent.length ? r.mistakes.frequent.map((m) => `- ${m.pl}${m.es ? ` (${m.es})` : ''} — ${m.count}×, categoría ${m.category}; escribí «${m.yourAnswer}», correcto «${m.expected}»`) : ['- Ninguno.']), '');
  L.push('## Últimas sesiones', ...(r.recentSessions.length ? r.recentSessions.map((s) => `- ${s.date}: ${s.mode}, ${s.correct} de ${s.answered} bien`) : ['- Sin sesiones.']), '');
  L.push('## Recomendaciones de estudio', ...(r.recommendations.length ? r.recommendations.map((x) => `- ${x}`) : ['- Sin recomendaciones: sigue con tu rutina.']), '');
  L.push(`Diario: ${r.diary.entries} entradas${r.diary.lastEntry ? ` (última ${r.diary.lastEntry})` : ''}. ${r.diary.note}`, '');
  return L.join('\n');
}

/** Resumen corto para pegar al empezar una conversación nueva con ChatGPT. */
export function reportToContext(r) {
  const v = r.vocabulary;
  const L = [`Contexto de mis clases de polaco (generado por Polski Lab el ${r.generatedAt.slice(0, 10)}):`,
    `- Soy hispanohablante. Nivel declarado: ${r.student.declaredLevel ?? 'no indicado'} (lo declaro yo; no está verificado).`,
    `- Mi biblioteca tiene ${r.library.totalItems} elementos (${Object.entries(r.library.byType).map(([k, n]) => `${n} ${TYPE_NAMES[k] ?? k}`).join(', ') || 'ninguno'}).`];
  if (v.mastered.total) L.push(`- Vocabulario que domino (${v.mastered.total}): ${listLine(v.mastered)}.`);
  if (v.consolidating.total) L.push(`- Lo estoy consolidando (${v.consolidating.total}): ${listLine(v.consolidating)}.`);
  if (v.learning.total) L.push(`- En aprendizaje u olvidado (${v.learning.total}): ${listLine(v.learning)}.`);
  const measured = r.practice.categories.filter((c) => c.enough || c.items?.total);
  if (measured.length) L.push(`- Mis resultados por tema (práctica en la app): ${measured.map(catLine).join('; ')}.`);
  if (r.mistakes.frequent.length) L.push(`- Errores frecuentes: ${r.mistakes.frequent.slice(0, 5).map((m) => `${m.pl} (${m.category}, ${m.count}×; escribí «${m.yourAnswer}», correcto «${m.expected}»)`).join('; ')}.`);
  if (r.recentSessions.length) L.push(`- Últimas sesiones: ${r.recentSessions.map((s) => `${s.date} ${s.mode} ${s.correct}/${s.answered}`).join('; ')}.`);
  if (r.recommendations.length) L.push(`- Sugerencias de estudio de la app: ${r.recommendations.join(' ')}`);
  L.push('', 'Continúa mis clases desde aquí: usa sobre todo el vocabulario que ya conozco, introduce pocas palabras nuevas, refuerza mis errores frecuentes y propón ejercicios de producción (que yo construya frases). Si necesitas saber algo que no está aquí, pregúntamelo en lugar de suponerlo.');
  return L.join('\n');
}
