// Componentes y etiquetas compartidas por las vistas.
import { h, add, icon } from './dom.js';
import { toast } from './dialog.js';
import { speak, stopSpeaking, speechStatus, RATES, normalizeRate } from '../services/speech.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { pronunciationLines, hasPronunciationData, splitIntoParts, APPROX_DISCLAIMER } from '../services/pronunciation.js';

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

const playOptions = () => ({ preferredURI: getSettings().voiceURI, rate: normalizeRate(getSettings().speechRate) });

/** Botón compacto para listas: reproduce con la velocidad elegida en el reproductor completo. */
export function speakButton(text) {
  return h('button', {
    class: 'btn btn-icon', type: 'button', 'aria-label': `Escuchar: ${text}`,
    onclick: () => speak(text, playOptions()).catch((err) => toast(err.message, { ms: 7000 })),
  }, icon('sound'));
}

const RATE_LABELS = { 0.5: '0,5×', 0.75: '0,75×', 1: '1×' };
let voiceChecked = false;

/**
 * Reproductor completo: escuchar/repetir, detener, velocidad 0,5× / 0,75× / 1× (se recuerda) y,
 * para frases largas, repetir por partes. Usa la voz polaca del dispositivo; si no hay, lo dice
 * en lugar de mostrar controles que no funcionarían.
 */
export function audioPlayer(text, { parts = true } = {}) {
  const box = h('div', { class: 'player' });
  let rate = normalizeRate(getSettings().speechRate);
  const say = (t) => speak(t, { ...playOptions(), rate }).catch((err) => toast(err.message, { ms: 7000 }));

  const speedSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Velocidad' });
  const paintSpeed = () => speedSeg.replaceChildren(...RATES.map((r) => h('button', {
    type: 'button', 'aria-pressed': String(rate === r),
    onclick: () => { rate = r; saveSettings({ speechRate: r }); paintSpeed(); },
  }, RATE_LABELS[r])));
  paintSpeed();

  const pieces = parts ? splitIntoParts(text) : [];
  add(box,
    h('button', { class: 'btn', type: 'button', 'aria-label': `Escuchar: ${text}`, onclick: () => say(text) }, icon('sound'), ' Escuchar'),
    h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Detener', onclick: () => stopSpeaking() }, '■'),
    speedSeg,
    pieces.length ? h('details', { class: 'parts' }, h('summary', { class: 'small muted' }, 'Repetir por partes'),
      h('div', { class: 'chips', style: 'flex-wrap:wrap' }, pieces.map((p) => h('button', { class: 'chip', type: 'button', onclick: () => say(p) }, `▶ ${p}`)))) : null);

  if (!voiceChecked) {
    speechStatus({ preferredURI: getSettings().voiceURI }).then((st) => {
      if (st.available) { voiceChecked = true; return; }
      box.replaceChildren(h('p', { class: 'muted small' }, `Sin audio en este dispositivo. ${st.message}`));
    });
  }
  return box;
}

/** Tarjeta con los datos de pronunciación (elemento o ejemplo). null si no hay ninguno. */
export function pronunciationCard(obj, { legacy } = {}) {
  if (!hasPronunciationData(obj)) return legacy ? h('div', { class: 'sub small' }, `Pronunciación: ${legacy}`) : null;
  return h('dl', { class: 'card kv pron' },
    pronunciationLines(obj).map((l) => [h('dt', {}, l.label),
      h('dd', {}, l.syllables
        ? l.syllables.map((x, i) => [i ? ' · ' : '', x.stressed ? h('strong', { class: 'stress' }, x.text) : x.text])
        : l.value)]),
    obj.pronunciation_approx_es ? h('p', { class: 'muted small', style: 'grid-column:1/-1' }, APPROX_DISCLAIMER) : null);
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

/** Barra de avance sencilla: { done, target }. Sin colores de alarma: nunca se «falla» una meta. */
export function goalRow(label, done, target, unit = '') {
  const pct = target ? Math.min(100, (done / target) * 100) : 0;
  return h('div', { class: 'goal' },
    h('div', { class: 'row small' }, h('span', { class: 'grow' }, label),
      h('span', {}, done >= target ? `✓ ${done}${unit} de ${target}${unit}` : `${done}${unit} de ${target}${unit}`)),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label },
      h('div', { style: `width:${pct}%` })));
}

/** Tarjeta «Esta semana» con los objetivos que la persona fijó (null si no fijó ninguno). */
export function weekCard(p) {
  if (!p.anySet) return null;
  return h('div', { class: 'card' }, h('h2', {}, 'Esta semana'),
    p.sessions.target ? goalRow('Sesiones', p.sessions.done, p.sessions.target) : null,
    p.minutes.target ? goalRow('Minutos activos (≈)', p.minutes.done, p.minutes.target) : null,
    p.topics.map((t) => goalRow(`Reforzar: ${t.label}`, Math.min(t.done, t.target), t.target, '')),
    p.writing.target ? goalRow('Entradas de diario', p.writing.done, p.writing.target) : null,
    h('p', { class: 'muted small' }, 'Los objetivos son una guía: cada semana empieza de cero y nada se pierde si un día no practicas.'),
    h('a', { class: 'btn', href: '#/objetivos' }, 'Ajustar objetivos'));
}
