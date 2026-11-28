// Componentes y etiquetas compartidas por las vistas.
import { h, icon } from './dom.js';
import { toast } from './dialog.js';
import { speak } from '../services/speech.js';
import { getSettings } from '../services/settings.js';

export const TYPE_LABELS = {
  word: 'Palabra', phrase: 'Frase', verb: 'Verbo', grammar: 'Gramática',
  exercise: 'Ejercicio', note: 'Apunte', situation: 'Situación',
};
export const TYPE_FILTERS = [
  ['', 'Todo'], ['word', 'Vocabulario'], ['phrase', 'Frases'], ['verb', 'Verbos'], ['grammar', 'Gramática'],
  ['situation', 'Situaciones'], ['exercise', 'Ejercicios'], ['note', 'Apuntes'],
];
export const STATUS_LABELS = { pending: 'Pendiente', learning: 'En aprendizaje', learned: 'Aprendido' };
export const SOURCE_LABELS = { chatgpt: 'ChatGPT', polychat: 'PolyChat', manual: 'Manual', polskilab: 'Polski Lab', imported: 'Importado' };
export const MISTAKE_LABELS = {
  vocabulario: 'Vocabulario', conjugacion: 'Conjugación', genero: 'Género', numero: 'Número',
  casos: 'Casos gramaticales', orden: 'Orden de palabras', ortografia: 'Ortografía', comprension: 'Comprensión',
};

export function pageHead(title, { back, right } = {}) {
  return h('div', { class: 'page-head' },
    back ? h('a', { class: 'btn btn-icon', href: back, 'aria-label': 'Volver' }, icon('back')) : null,
    h('h1', {}, title), right ?? null);
}

export function speakButton(text) {
  return h('button', {
    class: 'btn btn-icon', type: 'button', 'aria-label': `Escuchar: ${text}`,
    onclick: () => speak(text, { preferredURI: getSettings().voiceURI }).catch((err) => toast(err.message, { ms: 7000 })),
  }, icon('sound'));
}

export const statusDot = (status) => h('span', { class: `dot ${status ?? 'pending'}`, title: STATUS_LABELS[status] ?? '' });

export function emptyState(message, ...actions) {
  return h('div', { class: 'card flat' }, h('p', {}, message), actions.length ? h('div', { class: 'btn-row' }, actions) : null);
}

/** Barras horizontales simples: [{ label, value }]. */
export function hbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => h('div', { class: 'hbar' },
    h('span', { class: 'label' }, r.label),
    h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(r.value / max) * 100}%` })),
    h('span', { class: 'n' }, String(r.value))));
}

export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
}
