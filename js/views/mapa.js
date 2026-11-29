// Mapa de conocimientos: fortalezas y debilidades por categoría, con la base de cada cifra.
import { ctx } from '../app.js';
import { h, add, icon } from '../ui/dom.js';
import { pageHead, fmtDate, emptyState } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { buildKnowledge, summaryLine, MIN_ANSWERS } from '../services/knowledge.js';
import { MASTERY_LABELS, MASTERY_LEVELS } from '../services/mastery.js';
import { startSession } from '../services/session.js';

const CAT_ICON = { vocabulario: 'library', pronombres: 'target', verbos: 'practice', conjugaciones: 'history', genero: 'check', casos: 'compass', construccion: 'book', comprension: 'sound' };
const NOTE = 'Esto mide tu práctica en Polski Lab, no tu nivel real de polaco. Haber estudiado muchos elementos no es dominar el idioma.';

async function load() {
  const [items, reviews, mistakes, sessions] = await Promise.all(['items', 'reviews', 'mistakes', 'sessions'].map((s) => ctx.db.getAll(s)));
  return buildKnowledge({ items, reviews, mistakes, sessions });
}

export default async function mapa(root, { params: [key] }) {
  const k = await load();
  return key ? detalle(root, k, key) : resumen(root, k);
}

function resumen(root, k) {
  add(root, pageHead('Mapa de conocimientos', { back: '#/progreso' }), h('p', { class: 'muted small' }, NOTE));
  if (!k.totalAnswers && !k.categories.some((c) => c.items?.total)) {
    return add(root, emptyState('Aún no hay datos. Practica unas sesiones y aquí verás tus fortalezas y debilidades.', h('a', { class: 'btn btn-cta', href: '#/practicar' }, 'Practicar')));
  }
  add(root, h('ul', { class: 'list' }, k.categories.map((c) => {
    const bar = c.items?.total ? (c.items.byLevel.mastered / c.items.total) * 100 : c.enough ? (c.answers.correct / c.answers.total) * 100 : 0;
    return h('li', {}, h('a', { class: 'row', href: `#/mapa/${c.key}` },
      h('span', { class: 'cat-icon' }, icon(CAT_ICON[c.key], 22)),
      h('div', { class: 'grow' }, h('div', { class: 'title' }, c.label), h('div', { class: 'muted small' }, summaryLine(c)),
        h('div', { class: 'progress', 'aria-hidden': 'true' }, h('div', { style: `width:${bar}%` }))),
      c.mistakes.active ? h('span', { class: 'badge' }, `${c.mistakes.active} ${c.mistakes.active === 1 ? 'error' : 'errores'}`) : null));
  })), h('p', { class: 'muted small' }, `Con menos de ${MIN_ANSWERS} respuestas en un tema se indica «sin datos suficientes». Entra en cada categoría para ver el detalle.`),
  h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: '#/informe' }, 'Informe para ChatGPT')));
}

function detalle(root, k, key) {
  const c = k.categories.find((x) => x.key === key);
  if (!c) return add(root, pageHead('Mapa', { back: '#/mapa' }), h('p', {}, 'Esa categoría no existe.'));
  const launch = async (mode) => {
    const s = await startSession(ctx.db, mode);
    if (s) go(`/sesion/${encodeURIComponent(s.id)}`); else toast('No hay ejercicios disponibles para esto con tu biblioteca actual.', { ms: 5000 });
  };
  add(root, pageHead(c.label, { back: '#/mapa' }),
    h('div', { class: 'card' }, h('h2', {}, 'Resultados'),
      h('p', {}, c.enough ? `${c.answers.correct} de ${c.answers.total} respuestas correctas (en total).` : `Sin datos suficientes (${c.answers.total} de ${MIN_ANSWERS} respuestas necesarias).`),
      c.answers.recentTotal ? h('p', { class: 'muted small' }, `Últimos 30 días: ${c.answers.recentCorrect} de ${c.answers.recentTotal}.`) : null,
      !c.items && ['genero', 'casos'].includes(c.key) ? h('p', { class: 'muted small' }, 'Ningún ejercicio mide esto directamente todavía: solo cuentan los errores que tú marcas con esta categoría.') : null),
    c.items ? h('div', { class: 'card' }, h('h2', {}, 'Conocimientos'),
      h('p', {}, `${c.items.byLevel.mastered} de ${c.items.total} dominados · ${c.items.reviewed} repasados al menos una vez.`),
      h('ul', { class: 'small' }, MASTERY_LEVELS.map((l) => h('li', {}, `${MASTERY_LABELS[l]}: ${c.items.byLevel[l]}`)))) : null,
    c.items?.mastered.length ? h('details', { class: 'card' }, h('summary', {}, `Dominados (${c.items.mastered.length})`),
      h('ul', { class: 'list' }, c.items.mastered.slice(0, 50).map((i) => itemRow(i)))) : null,
    c.items?.pending.length ? h('details', { class: 'card', open: !c.items.mastered.length }, h('summary', {}, `Pendientes (${c.items.pending.length})`),
      h('ul', { class: 'list' }, c.items.pending.slice(0, 50).map((p) => itemRow(p.item, MASTERY_LABELS[p.level])))) : null,
    h('div', { class: 'card' }, h('h2', {}, 'Errores'),
      h('p', {}, `${c.mistakes.active} sin resolver · ${c.mistakes.overcome} superados.`),
      c.mistakes.frequent.length ? h('ul', { class: 'list' }, c.mistakes.frequent.map((f) => h('li', {}, h('a', { class: 'row', href: f.item ? `#/biblioteca/item/${encodeURIComponent(f.item.id)}` : '#/errores' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, f.item?.pl ?? '(sin elemento)')), h('span', { class: 'badge' }, `${f.count}×`))))) : h('p', { class: 'muted small' }, 'Ninguno frecuente.')),
    h('div', { class: 'card' }, h('h2', {}, 'Evolución (6 semanas)'),
      h('ul', { class: 'list' }, c.weeks.map((w) => h('li', { class: 'row small' }, h('span', { class: 'grow' }, `Semana del ${fmtDate(w.week)}`),
        h('span', {}, w.total ? `${w.correct} de ${w.total} correctas` : 'sin práctica'))))),
    h('div', { class: 'card' }, h('h2', {}, 'Próximos ejercicios'),
      h('div', { class: 'btn-row' }, c.next.map((n) => (n.route ? h('a', { class: 'btn', href: `#${n.route}` }, n.label) : h('button', { class: 'btn', onclick: () => launch(n.mode) }, n.label))))));
}

const itemRow = (i, badge) => h('li', {}, h('a', { class: 'row', href: `#/biblioteca/item/${encodeURIComponent(i.id)}` },
  h('div', { class: 'grow' }, h('div', { class: 'title' }, i.pl), h('div', { class: 'muted small' }, i.es ?? '')), badge ? h('span', { class: 'badge' }, badge) : null));
