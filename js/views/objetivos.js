// Objetivos semanales flexibles: todos opcionales, sin castigos.
import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead, weekCard } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { normalizeGoals, weekProgress, MAX_TOPICS } from '../services/goals.js';
import { MAP_CATEGORIES } from '../services/knowledge.js';

export default async function objetivos(root) {
  const { db } = ctx;
  const goals = normalizeGoals(getSettings().goals);
  const [sessions, journal, items] = await Promise.all(['sessions', 'journal', 'items'].map((s) => db.getAll(s)));
  const topics = new Set(goals.reinforceTopics ?? []);

  const num = (name, label, values, current, suffix = '') => h('label', { class: 'field' }, h('span', {}, label),
    h('select', { name }, h('option', { value: '' }, 'Sin objetivo'),
      values.map((v) => h('option', { value: v, selected: v === current }, `${v}${suffix}`))));
  const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

  const form = h('form', { novalidate: true });
  const chips = h('div', { class: 'chips', style: 'flex-wrap:wrap', role: 'group', 'aria-label': 'Temas para reforzar' });
  const paintChips = () => chips.replaceChildren(...MAP_CATEGORIES.map((c) => h('button', {
    class: 'chip', type: 'button', 'aria-pressed': String(topics.has(c.key)),
    onclick: () => {
      if (topics.has(c.key)) topics.delete(c.key);
      else if (topics.size >= MAX_TOPICS) return toast(`Máximo ${MAX_TOPICS} temas a la vez.`);
      else topics.add(c.key);
      paintChips();
    },
  }, c.label)));
  paintChips();

  form.append(
    num('sessionsPerWeek', 'Sesiones por semana', range(1, 7), goals.sessionsPerWeek),
    num('minutesPerSession', 'Minutos por sesión', range(5, 30, 5), goals.minutesPerSession, ' min'),
    h('div', { class: 'field' }, h('span', {}, `Temas para reforzar (hasta ${MAX_TOPICS})`), chips),
    num('writingEntries', 'Entradas de diario por semana', range(1, 7), goals.writingEntries),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar objetivos'),
      h('button', { class: 'btn', type: 'button', onclick: () => { saveSettings({ goals: {} }); toast('Objetivos quitados.'); location.reload(); } }, 'Quitar todos')));

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    const next = normalizeGoals({
      sessionsPerWeek: Number(v.sessionsPerWeek) || undefined, minutesPerSession: Number(v.minutesPerSession) || undefined,
      writingEntries: Number(v.writingEntries) || undefined, reinforceTopics: [...topics],
    });
    saveSettings({ goals: next });
    toast('Objetivos guardados.');
    location.reload();
  });

  const progress = weekProgress({ sessions, journal, items }, goals);
  root.append(pageHead('Objetivos semanales', { back: '#/progreso' }),
    h('p', { class: 'muted' }, 'Metas suaves para tu constancia. No hay castigos: si dejas de practicar unos días, la semana siguiente empieza de cero y no pierdes nada de lo aprendido.'));
  const card = weekCard(progress);
  if (card) root.append(card);
  root.append(h('div', { class: 'card' }, h('h2', {}, 'Mis objetivos'),
    h('p', { class: 'muted small' }, 'Cuenta una sesión con al menos una respuesta, aunque la dejes a medias. Los minutos son una estimación del tiempo activo (se descartan las pausas largas). Reforzar un tema es contestar al menos 5 ejercicios de él esa semana.'),
    form));
}
