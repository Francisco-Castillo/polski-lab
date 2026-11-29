import { ctx } from '../app.js';
import { h, add } from '../ui/dom.js';
import { pageHead, MISTAKE_LABELS, hbars, emptyState, fmtDate } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import {
  countByCategory, frequentItems, listMistakes, setResolved, weakTopics, evolution, isOvercome, RECOMMENDATIONS, OVERCOME_STREAK,
} from '../services/mistakes.js';
import { startSession } from '../services/session.js';
import { go } from '../router.js';

const DETECTION_LABELS = {
  expected: 'No coincide con la respuesta esperada',
  rule: 'Regla simple (diacrítico, errata u orden)',
  user: 'Clasificado por ti',
  external: 'Corrección externa',
};
const TREND = { up: '↑ más que antes', down: '↓ menos que antes', flat: '= igual que antes' };
const STATES = [['active', 'Activos'], ['resolved', 'Resueltos'], ['overcome', 'Superados'], ['all', 'Todos']];
const stateOf = (m) => (isOvercome(m) ? 'overcome' : m.resolved ? 'resolved' : 'active');

export default async function errores(root) {
  const { db } = ctx;
  const [all, items] = await Promise.all([listMistakes(db), db.getAll('items')]);
  const byId = new Map(items.map((i) => [i.id, i]));
  root.append(pageHead('Errores'));

  if (!all.length) {
    root.append(emptyState('Todavía no has registrado errores. Aparecerán aquí cuando falles un ejercicio.'));
    return;
  }

  const launch = async (mode) => {
    const s = await startSession(db, mode);
    if (s) go(`/sesion/${encodeURIComponent(s.id)}`);
    else toast('No hay ejercicios disponibles para esto con tu biblioteca actual.', { ms: 5000 });
  };

  const pending = all.filter((m) => !m.resolved);
  root.append(h('p', { class: 'muted small' }, 'La app compara tus respuestas con las esperadas y con reglas simples. No verifica gramática compleja: por eso tú confirmas el tipo de error.'));
  root.append(h('div', { class: 'card' },
    h('h2', {}, 'Por categoría'),
    hbars(Object.entries(countByCategory(all, { onlyUnresolved: true })).map(([c, n]) => ({ label: MISTAKE_LABELS[c], value: n }))),
    h('button', { class: 'btn btn-primary btn-block', disabled: !pending.length, onclick: () => launch('errors') },
      pending.length ? `Practicar mis errores (${pending.length})` : 'Sin errores pendientes')));

  const weak = weakTopics(all);
  if (weak.length) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Temas débiles'),
      h('p', { class: 'muted small' }, 'Categorías con errores sin resolver. La tendencia compara los últimos 14 días con los 14 anteriores.'),
      h('ul', { class: 'list' }, weak.slice(0, 4).map((w) => {
        const rec = RECOMMENDATIONS[w.category];
        return h('li', { class: 'row', style: 'flex-wrap:wrap' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, MISTAKE_LABELS[w.category]),
            h('div', { class: 'muted small' }, `${w.active} sin resolver · ${TREND[w.trend]}`)),
          rec ? (rec.route ? h('a', { class: 'btn', href: `#${rec.route}` }, rec.label) : h('button', { class: 'btn', onclick: () => launch(rec.mode) }, rec.label)) : null);
      }))));
  }

  const evo = evolution(all);
  if (evo.some((w) => w.recorded || w.overcome)) {
    root.append(h('div', { class: 'card' }, h('h2', {}, 'Evolución'),
      h('p', { class: 'muted small' }, `Errores registrados y superados (${OVERCOME_STREAK} aciertos seguidos) por semana.`),
      h('ul', { class: 'list' }, evo.map((w) => h('li', { class: 'row small' },
        h('span', { class: 'grow' }, `Semana del ${fmtDate(w.week)}`), h('span', {}, `${w.recorded} registrados · ${w.overcome} superados`))))));
  }

  const frequent = frequentItems(all, 8);
  if (frequent.length) {
    root.append(h('h2', {}, 'Más frecuentes'), h('ul', { class: 'list' }, frequent.map((f) => {
      const item = byId.get(f.itemId);
      const top = Object.entries(f.categories).sort((a, b) => b[1] - a[1])[0][0];
      return h('li', {}, h('a', { class: 'row', href: item ? `#/biblioteca/item/${encodeURIComponent(item.id)}` : '#/errores' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, item?.pl ?? f.lastMistake.expected), h('div', { class: 'muted small' }, MISTAKE_LABELS[top])),
        h('span', { class: 'badge' }, `${f.count}×`)));
    })));
  }

  let category = '';
  let state = 'active';
  const history = h('ul', { class: 'list' });
  const stateSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado' });
  const chips = h('div', { class: 'chips' });

  const row = (m) => {
    const item = byId.get(m.itemId);
    const explanation = h('textarea', { 'aria-label': 'Explicación', placeholder: 'Por qué fue un error y cómo se corrige…' }, m.explanation ?? '');
    return h('li', { class: 'card flat' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' },
          h('div', { class: 'title' }, m.expected),
          h('div', { class: 'muted small' }, `Tu respuesta: ${m.userAnswer}${item ? ` · ${item.pl}` : ''}`),
          m.journalId ? h('div', { class: 'small' }, h('a', { href: `#/diario/${encodeURIComponent(m.journalId)}` }, 'Del diario')) : null,
          h('div', { class: 'muted small' }, `${MISTAKE_LABELS[m.category]} · ${fmtDate(m.at)}${isOvercome(m) ? ` · superado ${fmtDate(m.overcomeAt)}` : ''}`)),
        h('button', { class: 'chip', 'aria-pressed': String(Boolean(m.resolved)), disabled: isOvercome(m), onclick: async () => {
          await setResolved(db, m.id, !m.resolved);
          m.resolved = !m.resolved;
          paint();
        } }, isOvercome(m) ? 'Superado' : m.resolved ? 'Resuelto' : 'Pendiente')),
      h('details', {}, h('summary', { class: 'small muted' }, m.explanation ? 'Explicación y detalles' : 'Añadir explicación'),
        m.detection ? h('p', { class: 'small muted' }, `Detectado: ${DETECTION_LABELS[m.detection]}.`) : null,
        explanation,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: async () => {
          const text = explanation.value.trim();
          await db.put('mistakes', { ...m, explanation: text || undefined });
          m.explanation = text || undefined;
          toast('Explicación guardada.');
        } }, 'Guardar explicación'))));
  };

  const paint = () => {
    stateSeg.replaceChildren(...STATES.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(state === v), onclick: () => { state = v; paint(); } }, l)));
    chips.replaceChildren(...[['', 'Todos'], ...Object.entries(MISTAKE_LABELS)].map(([v, l]) =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(category === v), onclick: () => { category = v; paint(); } }, l)));
    const shown = all.filter((m) => (!category || m.category === category) && (state === 'all' || stateOf(m) === state));
    history.replaceChildren();
    add(history, shown.length ? shown.slice(0, 100).map(row)
      : h('li', { class: 'muted small' }, state === 'overcome' ? `Aún ningún error superado (hacen falta ${OVERCOME_STREAK} aciertos seguidos del mismo elemento).` : 'No hay errores con este filtro.'));
  };
  root.append(h('h2', {}, 'Historial'), stateSeg, chips, history);
  paint();
}
