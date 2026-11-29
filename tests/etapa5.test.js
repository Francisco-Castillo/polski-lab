// Etapa 5: mapa de conocimientos, objetivos semanales e informe de aprendizaje.
import { test, assert, assertEqual } from './runner.js';
import { freshDb } from './helpers.js';
import { getSettings, saveSettings, exportableSettings, applyImportedSettings } from '../js/services/settings.js';
import * as G from '../js/services/goals.js';
import * as K from '../js/services/knowledge.js';
import * as R from '../js/services/report.js';
import { saveListenSession, getUnfinishedSession } from '../js/services/session.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const iso = (s) => new Date(s).toISOString();
const NOW = new Date('2026-12-02T12:00:00'); // miércoles; la semana empezó el lunes 30-nov

const exercise = (kind, extra = {}) => ({ kind, prompt: 'p', answers: ['a'], ...extra });
const session = (id, startedAt, steps, results = steps.map((_, i) => 'good'), extra = {}) => ({
  id, mode: 'study', startedAt, updatedAt: startedAt, index: steps.length,
  queue: steps.map((e) => ({ step: 'review', exercise: e })),
  results: results.map((result, i) => ({ index: i, result, itemId: steps[i].itemId ?? null, at: iso(new Date(new Date(startedAt).getTime() + i * 30000)) })), ...extra,
});

// --- Ajustes ---
test('ajustes: el nivel declarado y los objetivos viajan en el backup y se validan al importar', () => {
  const st = mem();
  assertEqual(getSettings(st).declaredLevel, 'A1');
  saveSettings({ declaredLevel: 'A2', goals: { sessionsPerWeek: 3 } }, st);
  assertEqual(exportableSettings(st).declaredLevel, 'A2');
  assertEqual(exportableSettings(st).goals, { sessionsPerWeek: 3 });
  applyImportedSettings({ declaredLevel: 'Z9', goals: { sessionsPerWeek: 99, minutesPerSession: 10, reinforceTopics: ['verbos', 'inventado'] } }, st);
  assertEqual(getSettings(st).declaredLevel, 'A2', 'nivel inválido ignorado:');
  assertEqual(getSettings(st).goals, { minutesPerSession: 10, reinforceTopics: ['verbos'] });
  applyImportedSettings({ goals: [1, 2] }, st);
  assertEqual(getSettings(st).goals.minutesPerSession, 10, 'goals que no es objeto se ignora:');
});

// --- Objetivos ---
test('objetivos: se normalizan (todo opcional; lo no válido se descarta; máximo 3 temas)', () => {
  assertEqual(G.normalizeGoals(), {});
  assertEqual(G.normalizeGoals({ sessionsPerWeek: 3, minutesPerSession: 10, writingEntries: 1, reinforceTopics: ['verbos', 'verbos', 'genero'] }),
    { sessionsPerWeek: 3, minutesPerSession: 10, writingEntries: 1, reinforceTopics: ['verbos', 'genero'] });
  assertEqual(G.normalizeGoals({ sessionsPerWeek: 0, minutesPerSession: 61, writingEntries: 1.5, reinforceTopics: ['a', 'b'] }), {});
  assertEqual(G.normalizeGoals({ reinforceTopics: ['vocabulario', 'verbos', 'genero', 'casos'] }).reinforceTopics.length, 3);
  assertEqual([G.hasGoals({}), G.hasGoals({ sessionsPerWeek: 2 })], [false, true]);
});

test('objetivos: la semana empieza el lunes a las 00:00 (hora local)', () => {
  const w = G.weekStart(new Date('2026-12-02T15:00:00'));
  assertEqual([w.getDay(), w.getHours(), w.getDate()], [1, 0, 30]);
  assertEqual(G.weekStart(new Date('2026-12-06T23:59:00')).getDate(), 30, 'el domingo aún es de la misma semana:');
  assertEqual(G.weekStart(new Date('2026-12-07T00:00:00')).getDate(), 7);
});

test('objetivos: minutos activos estimados (primera respuesta 30 s; pausas largas se recortan a 2 min)', () => {
  const t0 = new Date('2026-12-01T10:00:00').getTime();
  const s = { results: [0, 60, 600, 630].map((sec) => ({ at: new Date(t0 + sec * 1000).toISOString() })) };
  // 30 s + 60 s + 120 s (recortado) + 30 s = 240 s
  assertEqual(G.estimateMinutes(s, t0 - 1000, t0 + 3600000), 4);
  assertEqual(G.estimateMinutes({ results: [] }, 0, Infinity), 0);
  assertEqual(G.estimateMinutes(s, t0 + 1000000, t0 + 2000000), 0, 'fuera del intervalo:');
});

test('objetivos: el progreso cuenta lo de esta semana (aunque la sesión esté a medias) y no arrastra nada', () => {
  const steps = [exercise('translate'), exercise('translate'), exercise('translate')];
  const sessions = [
    session('s1', '2026-12-01T10:00:00', steps),                                  // lunes: cuenta
    session('s2', '2026-12-02T09:00:00', steps.slice(0, 1), ['good'], { finishedAt: undefined }), // a medias: cuenta
    session('s3', '2026-11-25T10:00:00', steps),                                  // semana anterior: no
    { id: 's4', mode: 'study', startedAt: '2026-12-02T10:00:00', queue: steps, results: [], index: 0 }, // sin respuestas: no
  ];
  const journal = [{ id: 'd1', date: '2026-12-01', original: 'x' }, { id: 'd0', date: '2026-11-29', original: 'x' }];
  const p = G.weekProgress({ sessions, journal, items: [] }, { sessionsPerWeek: 3, minutesPerSession: 10, writingEntries: 2 }, NOW);
  assertEqual([p.sessions.done, p.sessions.target, p.writing.done, p.writing.target, p.anySet], [2, 3, 1, 2, true]);
  assertEqual(p.minutes.target, 30);
  assert(p.minutes.done >= 1 && p.minutes.done <= 3, `minutos ${p.minutes.done}`);
  const next = G.weekProgress({ sessions, journal, items: [] }, { sessionsPerWeek: 3 }, new Date('2026-12-09T12:00:00'));
  assertEqual([next.sessions.done, next.writing.done], [0, 0], 'la semana siguiente empieza de cero (sin deudas):');
  const none = G.weekProgress({ sessions, journal, items: [] }, {}, NOW);
  assertEqual([none.anySet, none.sessions.target, none.minutes.target], [false, null, null]);
});

test('objetivos: «reforzar un tema» = 5 o más respuestas esta semana en ese tema', () => {
  const conj = { ...exercise('fill', { transform: 'pronoun', defaultCategory: 'conjugacion' }) };
  const sessions = [session('s1', '2026-12-01T10:00:00', [conj, conj, conj, conj, conj, exercise('order')], ['good', 'good', 'again', 'good', 'good', 'good'])];
  const p = G.weekProgress({ sessions, journal: [], items: [] }, { reinforceTopics: ['conjugaciones', 'construccion'] }, NOW);
  assertEqual(p.topics.map((t) => [t.key, t.done, t.target]), [['conjugaciones', 5, 5], ['construccion', 1, 5]]);
  assertEqual(p.topics[0].label, 'Conjugaciones');
});

// --- Mapa de conocimientos ---
const word = (id, extra = {}) => ({ id, type: 'word', pl: id, es: `es-${id}`, status: 'learning', ...extra });
const verb = { id: 'verb-miec', type: 'verb', pl: 'mieć', es: 'tener', status: 'learning' };
const pron = word('ja', { data: { partOfSpeech: 'pronombre' } });

test('mapa: cada respuesta de una sesión se asigna a su categoría; las tarjetas nuevas no cuentan', () => {
  const items = new Map([verb, pron, word('kot'), { id: 'phrase-x', type: 'phrase', pl: 'x', es: 'y' }].map((i) => [i.id, i]));
  const steps = [
    exercise('learn', { itemId: 'word-kot' }),
    exercise('listen'),
    exercise('fill', { transform: 'pronoun', itemId: 'verb-miec' }),
    exercise('fill', { transform: 'tense', itemId: 'verb-miec' }),
    exercise('fill', { defaultCategory: 'conjugacion' }),
    exercise('fill', { transform: 'number', itemId: 'kot' }),
    exercise('order'), exercise('build'),
    exercise('translate', { itemId: 'verb-miec' }), exercise('translate', { itemId: 'ja' }), exercise('translate', { itemId: 'kot' }), exercise('translate', { itemId: 'phrase-x' }),
    exercise('translate'), exercise('translate', { defaultCategory: 'vocabulario' }),
  ];
  const ev = K.answerEvents([session('s', '2026-12-01T10:00:00', steps, steps.map((_, i) => (i === 1 ? 'again' : 'good')))], items);
  assertEqual(ev.map((e) => e.area), ['comprension', 'conjugaciones', 'conjugaciones', 'conjugaciones', 'vocabulario', 'construccion', 'construccion', 'verbos', 'pronombres', 'vocabulario', 'construccion', 'vocabulario']);
  assertEqual(ev[0].ok, false);
  assertEqual(ev[1].ok, true);
});

test('mapa: errores por categoría (los de ortografía y número dependen del elemento)', () => {
  const items = new Map([verb, pron, word('kot')].map((i) => [i.id, i]));
  const area = (category, itemId) => K.mistakeArea({ category, itemId }, items);
  assertEqual([area('conjugacion'), area('genero'), area('casos'), area('orden'), area('comprension')], ['conjugaciones', 'genero', 'casos', 'construccion', 'comprension']);
  assertEqual([area('ortografia', 'verb-miec'), area('numero', 'ja'), area('ortografia', 'kot'), area('vocabulario'), area('ortografia')], ['verbos', 'pronombres', 'vocabulario', 'vocabulario', null]);
  assertEqual([K.isPronoun(pron), K.isPronoun(word('x', { category: 'Pronombres' })), K.isPronoun(word('y', { tags: ['pronombres'] })), K.isPronoun(word('z'))], [true, true, true, false]);
  assertEqual([K.itemArea(verb), K.itemArea(word('a')), K.itemArea({ type: 'grammar' }), K.itemArea({ type: 'situation', pl: 'x', es: 'y' })], ['verbos', 'vocabulario', null, null]);
});

function sampleData() {
  const items = [word('word-kot'), word('word-pies'), word('word-woda', { status: 'pending' }), verb, pron, { id: 'phrase-x', type: 'phrase', pl: 'Mam kota', es: 'Tengo un gato', status: 'learning' }];
  const hist = (...r) => r.map((result, i) => ({ at: iso(`2026-11-${10 + i}T10:00:00`), result }));
  const reviews = [
    { itemId: 'word-kot', intervalDays: 30, history: hist('good', 'good', 'good', 'good') },
    { itemId: 'word-pies', intervalDays: 1, history: hist('again') },
  ];
  const mistakes = [
    { id: 'm1', itemId: 'word-pies', category: 'vocabulario', userAnswer: 'x', expected: 'pies', at: iso('2026-11-11T10:00:00') },
    { id: 'm2', itemId: 'word-pies', category: 'ortografia', userAnswer: 'y', expected: 'pies', at: iso('2026-11-12T10:00:00') },
    { id: 'm3', category: 'genero', userAnswer: 'ta kot', expected: 'ten kot', at: iso('2026-11-13T10:00:00') },
    { id: 'm4', itemId: 'word-kot', category: 'vocabulario', userAnswer: 'q', expected: 'kot', at: iso('2026-11-14T10:00:00'), resolved: true, overcomeAt: iso('2026-11-20T10:00:00') },
  ];
  const vocabSteps = Array.from({ length: 6 }, () => exercise('translate', { itemId: 'word-kot' }));
  const sessions = [session('s1', '2026-11-30T10:00:00', vocabSteps, ['good', 'good', 'good', 'again', 'good', 'good'])];
  return { items, reviews, mistakes, sessions };
}

test('mapa: indicadores con su base; con menos de 5 respuestas, «sin datos suficientes»', () => {
  const k = K.buildKnowledge(sampleData(), NOW);
  const by = Object.fromEntries(k.categories.map((c) => [c.key, c]));
  assertEqual(k.categories.map((c) => c.label), ['Vocabulario', 'Pronombres', 'Verbos', 'Conjugaciones', 'Género', 'Casos gramaticales', 'Construcción de frases', 'Comprensión']);
  assertEqual([by.vocabulario.answers.total, by.vocabulario.answers.correct, by.vocabulario.enough], [6, 5, true]);
  assertEqual(K.summaryLine(by.vocabulario), '1 de 3 dominados');
  assertEqual(by.vocabulario.items.byLevel, { new: 1, forgotten: 1, learning: 0, consolidating: 0, mastered: 1 });
  assertEqual(by.vocabulario.items.mastered.map((i) => i.id), ['word-kot']);
  assertEqual(by.vocabulario.items.pending.map((p) => [p.item.id, p.level]).sort(), [['word-pies', 'forgotten'], ['word-woda', 'new']]);
  assertEqual(by.vocabulario.items.reviewed, 2);
  assertEqual([by.conjugaciones.enough, K.summaryLine(by.conjugaciones)], [false, 'Sin datos suficientes']);
  assertEqual([by.genero.enough, K.summaryLine(by.genero), by.genero.items], [false, 'Sin datos suficientes', null]);
  assertEqual(K.summaryLine(by.pronombres), '0 de 1 dominados');
  assertEqual(K.summaryLine({ items: { total: 0 }, enough: false, answers: {} }), 'Sin elementos todavía');
  assertEqual(K.summaryLine({ items: null, enough: true, answers: { correct: 7, total: 9 } }), '7 de 9 respuestas correctas');
  assertEqual(K.MIN_ANSWERS, 5);
});

test('mapa: errores (activos, superados, frecuentes), evolución semanal y próximos ejercicios', () => {
  const k = K.buildKnowledge(sampleData(), NOW);
  const by = Object.fromEntries(k.categories.map((c) => [c.key, c]));
  assertEqual([by.vocabulario.mistakes.active, by.vocabulario.mistakes.overcome], [2, 1]);
  assertEqual(by.vocabulario.mistakes.frequent.map((f) => [f.itemId, f.count]), [['word-pies', 2]]);
  assertEqual([by.genero.mistakes.active, by.genero.mistakes.frequent], [1, []], 'sin elemento no hay «frecuentes»:');
  assertEqual(by.vocabulario.weeks.length, 6);
  assertEqual(by.vocabulario.weeks[5], { week: '2026-11-30', total: 6, correct: 5 });
  assertEqual(by.vocabulario.weeks[4].total, 0);
  assertEqual(by.comprension.next, [{ route: '/sonidos/escuchar', label: 'Escuchar y elegir' }]);
  for (const c of k.categories) assert(c.next.length, c.key);
  assertEqual(k.totalAnswers, 6);
  assertEqual(by.vocabulario.answers.recentTotal, 6);
});

test('mapa: sin datos no falla y no inventa nada', () => {
  const k = K.buildKnowledge({ items: [], reviews: [], mistakes: [], sessions: [] }, NOW);
  assertEqual(k.totalAnswers, 0);
  assert(k.categories.every((c) => !c.enough && c.answers.total === 0 && c.mistakes.active === 0));
  assertEqual(K.summaryLine(k.categories[0]), 'Sin elementos todavía');
});

test('«Escuchar y elegir» se registra como sesión terminada y alimenta la comprensión (sin tocar repasos)', async () => {
  const db = await freshDb();
  const q = { itemId: 'word-laska', audio: 'łaska', answer: 'łaska' };
  const answers = [{ question: q, chosen: 'łaska', at: iso('2026-12-01T10:00:00') }, { question: q, chosen: 'laska', at: iso('2026-12-01T10:00:20') }];
  const s = await saveListenSession(db, 'ses-listen-1', answers, { startedAt: iso('2026-12-01T09:59:50') });
  assertEqual([s.mode, s.index, s.results.map((r) => r.result)], ['listen', 2, ['good', 'again']]);
  assert(s.finishedAt);
  assertEqual(await getUnfinishedSession(db), null, 'no aparece como sesión a medias:');
  assertEqual(await db.count('reviews'), 0);
  await saveListenSession(db, 'ses-listen-1', answers.slice(0, 1), { startedAt: s.startedAt });
  assertEqual(await db.count('sessions'), 1, 'cada respuesta actualiza la misma ronda:');
  const ev = K.answerEvents(await db.getAll('sessions'));
  assertEqual(ev.map((e) => [e.area, e.ok]), [['comprension', true]]);
  db.close();
});

// --- Informe ---
function reportData(over = {}) {
  const d = sampleData();
  return { ...d, journal: [{ id: 'd1', date: '2026-11-30', original: 'TEXTO SECRETO DEL DIARIO' }], settings: { declaredLevel: 'A1' }, ...over };
}

test('informe: nivel declarado, sin estimar niveles; el diario solo aporta su recuento', () => {
  const r = R.buildReport(reportData(), NOW);
  assertEqual([r.format, r.reportVersion, r.student.declaredLevel, r.student.nativeLanguage], ['polski-lab-report', 1, 'A1', 'español']);
  assert(r.student.levelNote.includes('no estima'));
  assertEqual(r.diary, { entries: 1, lastEntry: '2026-11-30', note: 'El texto del diario no se incluye en el informe.' });
  for (const text of [R.reportToJson(r), R.reportToMarkdown(r), R.reportToContext(r)]) assert(!text.includes('TEXTO SECRETO'), 'el diario no se filtra');
  assertEqual(R.buildReport(reportData({ settings: {} }), NOW).student.declaredLevel, null);
});

test('informe: contenido estudiado, vocabulario por dominio y errores frecuentes reales', () => {
  const r = R.buildReport(reportData(), NOW);
  assertEqual(r.library.totalItems, 6);
  assertEqual(r.library.byType, { word: 4, verb: 1, phrase: 1 });
  assertEqual(r.library.byStatus, { pending: 1, learning: 5, learned: 0 });
  assertEqual(r.vocabulary.mastered.shown, ['word-kot (es-word-kot)']);
  assertEqual(r.vocabulary.learning.shown, ['word-pies (es-word-pies)']);
  assertEqual(r.mistakes.active, 3);
  assertEqual(r.mistakes.frequent[0], { pl: 'word-pies', es: 'es-word-pies', category: 'ortografia', count: 2, yourAnswer: 'y', expected: 'pies' });
  assertEqual(r.mistakes.byCategory, { vocabulario: 1, ortografia: 1, genero: 1 });
  assertEqual(r.recentSessions, [{ date: '2026-11-30', mode: 'Sesión de estudio', answered: 6, correct: 5 }]);
  assertEqual(r.practice.comparison, null, 'con una sola categoría medida no se compara:');
});

test('informe: las listas largas se limitan indicando cuántas faltan', () => {
  const items = Array.from({ length: 55 }, (_, i) => word(`w${i}`));
  const reviews = items.map((i) => ({ itemId: i.id, intervalDays: 40, history: [{ at: '2026-11-01T10:00:00.000Z', result: 'good' }, { at: '2026-11-05T10:00:00.000Z', result: 'good' }, { at: '2026-11-20T10:00:00.000Z', result: 'good' }] }));
  const r = R.buildReport({ items, reviews, mistakes: [], sessions: [], journal: [], settings: {} }, NOW);
  assertEqual([r.vocabulary.mastered.total, r.vocabulary.mastered.shown.length, r.vocabulary.mastered.more], [55, 40, 15]);
  assert(R.reportToContext(r).includes('(y 15 más)'));
});

test('informe: las recomendaciones salen de reglas sobre datos reales', () => {
  const none = R.buildReport({ items: [], reviews: [], mistakes: [], sessions: [], journal: [], settings: {} }, NOW);
  assert(none.recommendations.some((x) => x.includes('Aún no hay datos suficientes')) && none.recommendations.some((x) => x.includes('diario')));
  assert(none.recommendations.every((x) => !x.includes('Hace')), 'sin sesiones no se dice «hace N días»:');
  const d = reportData();
  const r = R.buildReport(d, NOW);
  assert(r.recommendations.some((x) => x.includes('olvidados')), 'hay un elemento olvidado');
  assert(!r.recommendations.some((x) => x.includes('diario')), 'ya escribió hace menos de 14 días');
  // dos categorías con datos → compara y recomienda reforzar la más floja
  const steps = [...Array.from({ length: 5 }, () => exercise('order')), ...Array.from({ length: 5 }, () => exercise('translate', { itemId: 'word-kot' }))];
  const more = R.buildReport({ ...d, sessions: [session('s2', '2026-11-20T10:00:00', steps, ['again', 'again', 'good', 'good', 'good', 'good', 'good', 'good', 'good', 'good'])] }, NOW);
  assertEqual([more.practice.comparison.best.label, more.practice.comparison.weakest.label], ['Vocabulario', 'Construcción de frases']);
  assert(more.recommendations.some((x) => x.includes('Reforzar «Construcción de frases»') && x.includes('3 de 5')));
  assert(more.recommendations.some((x) => x.includes('Hace 12 días')));
});

test('informe: Markdown y resumen para ChatGPT son legibles, completos y sin textos «null»', () => {
  const r = R.buildReport(reportData(), NOW);
  const md = R.reportToMarkdown(r);
  for (const s of ['# Informe de aprendizaje de polaco', '## Estudiante', '## Contenido estudiado', '## Vocabulario', '## Resultados por tema', '## Errores frecuentes', '## Últimas sesiones', '## Recomendaciones de estudio', 'Nivel declarado: A1']) assert(md.includes(s), s);
  const ctx = R.reportToContext(r);
  assert(ctx.startsWith('Contexto de mis clases de polaco') && ctx.includes('Nivel declarado: A1 (lo declaro yo; no está verificado)'));
  assert(ctx.includes('Vocabulario que domino (1)') && ctx.includes('Errores frecuentes') && ctx.includes('Continúa mis clases desde aquí'));
  assert(ctx.includes('pregúntamelo en lugar de suponerlo'));
  for (const t of [md, ctx, R.reportToJson(r)]) assert(!/null|undefined|\[object/.test(t.replace(/"[a-zA-Z]+": null/g, '')), 'sin textos basura');
  assert(ctx.length < 4000, `resumen corto (${ctx.length})`);
  assertEqual(JSON.parse(R.reportToJson(r)).generatedAt, r.generatedAt);
});

test('informe: sin datos no falla', () => {
  const r = R.buildReport({ items: [], reviews: [], mistakes: [], sessions: [], journal: [], settings: {} }, NOW);
  assertEqual([r.library.totalItems, r.mistakes.active, r.recentSessions, r.diary.lastEntry], [0, 0, [], null]);
  assert(R.reportToMarkdown(r).includes('Ninguno.') && R.reportToContext(r).includes('0 elementos'));
});
