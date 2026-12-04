// Progreso y comparación del diario: cifras reales con indicadores visuales. No puntúa ni juzga.
import { h, add, clear } from '../ui/dom.js';
import { fmtDate } from '../ui/components.js';
import { progressSummary, wordsSeries, compareEntries } from '../services/journal-progress.js';

const tile = (num, label) => h('div', { class: 'tile' }, h('div', { class: 'num' }, String(num)), h('div', { class: 'muted small' }, label));
const dayMonth = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' });

/** Tarjetas con las cifras totales, barras de palabras por entrada y verbos usados. */
export function progressCard({ entries, knowledge }) {
  const sum = progressSummary(entries, knowledge);
  const series = wordsSeries(entries);
  const max = Math.max(1, ...series.map((x) => x.words));
  return h('section', { 'aria-label': 'Tu progreso en el diario' },
    h('div', { class: 'tiles' },
      tile(sum.entries, sum.entries === 1 ? 'Entrada' : 'Entradas'), tile(sum.words, 'Palabras escritas'),
      tile(sum.verbs.length, 'Verbos utilizados'), tile(sum.newWords, 'Palabras nuevas')),
    h('details', { class: 'card' }, h('summary', {}, 'Detalle de tu progreso'),
      h('h3', {}, 'Palabras por entrada'),
      h('p', { class: 'muted small' }, `Las últimas ${series.length}, de la más antigua a la más reciente.`),
      h('div', { class: 'bars', role: 'img', 'aria-label': `Palabras por entrada: ${series.map((x) => `${dayMonth(x.date)}, ${x.words}`).join('; ')}` },
        series.map((x) => h('div', { class: x.words ? 'bar' : 'bar zero', style: `height:${Math.max(4, (x.words / max) * 100)}%`, title: `${dayMonth(x.date)}: ${x.words} palabras` }))),
      h('div', { class: 'bar-labels', 'aria-hidden': 'true' }, series.map((x) => h('span', {}, String(x.words)))),
      h('h3', {}, 'Verbos que has usado'),
      sum.verbs.length
        ? h('div', { class: 'chips verb-chips' }, sum.verbs.slice(0, 30).map((v) => h('span', { class: 'badge' }, `${v.pl} · ${v.entries} ${v.entries === 1 ? 'entrada' : 'entradas'}`)))
        : h('p', { class: 'muted small' }, knowledge.verbs.length
          ? 'Todavía no se reconoce ningún verbo de tu biblioteca en tus textos.'
          : 'Para ver tus verbos necesitas verbos con tabla de presente en tu biblioteca (por ejemplo, el banco de verbos del diario).'),
      h('p', { class: 'muted small' }, `Entradas con versión corregida: ${sum.corrected}. Los verbos se reconocen por su infinitivo o su presente; son cifras para verte avanzar, no una nota.`)));
}

/** Compara dos entradas (por defecto, la más antigua con la más reciente). */
export function comparePanel({ entries, knowledge, mistakes }) {
  const chrono = [...entries].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  const label = (e) => `${fmtDate(e.date)} · ${e.original.split('\n')[0].slice(0, 28)}`;
  const options = () => chrono.map((e) => h('option', { value: e.id }, label(e)));
  const selA = h('select', { 'aria-label': 'Primera entrada a comparar', onchange: () => paint() }, options());
  const selB = h('select', { 'aria-label': 'Segunda entrada a comparar', onchange: () => paint() }, options());
  selA.value = chrono[0].id; selB.value = chrono[chrono.length - 1].id;
  const out = h('div');
  const sign = (n) => (n > 0 ? `+${n}` : String(n));

  function paint() {
    clear(out);
    const a = chrono.find((e) => e.id === selA.value); const b = chrono.find((e) => e.id === selB.value);
    if (!a || !b) return;
    if (a.id === b.id) return add(out, h('p', { class: 'muted small' }, 'Elige dos entradas distintas.'));
    const c = compareEntries(a, b, knowledge, mistakes);
    add(out,
      h('div', { class: 'prod-scroll' }, h('table', { class: 'conj' },
        h('thead', {}, h('tr', {}, ['', fmtDate(c.older.date), fmtDate(c.newer.date), 'Cambio'].map((t) => h('th', { scope: 'col', class: 'muted small' }, t)))),
        h('tbody', {}, c.rows.map((r) => h('tr', {}, h('th', { scope: 'row', class: 'muted small' }, r.label), h('td', {}, String(r.a)), h('td', {}, String(r.b)), h('td', { class: 'delta' }, sign(r.delta))))))),
      h('p', { role: 'status' }, c.note),
      h('div', { class: 'compare' },
        [c.older, c.newer].map((e, i) => h('div', { class: 'card' }, h('h3', {}, i === 0 ? 'Más antigua' : 'Más reciente'),
          h('p', { class: 'pl pre', lang: 'pl' }, e.original), h('a', { class: 'small', href: `#/diario/${encodeURIComponent(e.id)}` }, 'Abrir entrada')))));
  }
  paint();
  return h('details', { class: 'card cmp' }, h('summary', {}, 'Comparar entradas'),
    h('p', { class: 'muted small' }, 'Elige dos entradas para ver cuánto ha cambiado tu escritura. Los textos originales no se modifican.'),
    h('label', {}, 'Entrada A', selA), h('label', {}, 'Entrada B', selB), out);
}
