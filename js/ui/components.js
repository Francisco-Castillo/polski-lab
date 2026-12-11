// Componentes y etiquetas compartidas por las vistas.
import { h, add, icon, logoMark } from './dom.js';
import { toast } from './dialog.js';
import { speak, stopSpeaking, speechStatus, RATES, normalizeRate } from '../services/speech.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { pronunciationLines, hasPronunciationData, splitIntoParts, APPROX_DISCLAIMER } from '../services/pronunciation.js';
import { diffText } from '../services/text-diff.js';
import { MASTERY_LABELS, MASTERY_DOTS, masteryFill } from '../services/mastery.js';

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

export const playOptions = () => ({ preferredURI: getSettings().voiceURI, rate: normalizeRate(getSettings().speechRate) });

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
  let token = 0;
  const setPlaying = (on) => box.classList.toggle('playing', on);
  // Indicador de reproducción: se enciende con el evento «start» del sintetizador y se apaga al terminar
  // (solo si sigue siendo la misma reproducción: una nueva cancela la anterior y su «end» llega tarde).
  const say = (t) => {
    const mine = ++token;
    return speak(t, {
      ...playOptions(), rate,
      onStart: () => { if (mine === token) setPlaying(true); },
      onEnd: () => { if (mine === token) setPlaying(false); },
    }).catch((err) => { setPlaying(false); toast(err.message, { ms: 7000 }); });
  };

  const speedSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Velocidad' });
  const paintSpeed = () => speedSeg.replaceChildren(...RATES.map((r) => h('button', {
    type: 'button', 'aria-pressed': String(rate === r),
    onclick: () => { rate = r; saveSettings({ speechRate: r }); paintSpeed(); },
  }, RATE_LABELS[r])));
  paintSpeed();

  const pieces = parts ? splitIntoParts(text) : [];
  add(box,
    h('button', { class: 'btn', type: 'button', 'aria-label': `Escuchar: ${text}`, onclick: () => say(text) },
      icon('sound'), ' Escuchar', h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))),
    h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Detener', onclick: () => { token += 1; setPlaying(false); stopSpeaking(); } }, '■'),
    speedSeg,
    pieces.length ? h('details', { class: 'parts' }, h('summary', { class: 'small muted' }, 'Repetir por partes'),
      h('div', { class: 'chips wrap' }, pieces.map((p) => h('button', { class: 'chip', type: 'button', onclick: () => say(p) }, `▶ ${p}`)))) : null);

  if (!voiceChecked) {
    speechStatus({ preferredURI: getSettings().voiceURI }).then((st) => {
      if (st.available) { voiceChecked = true; return; }
      box.replaceChildren(h('p', { class: 'muted small' }, `Sin audio en este dispositivo. ${st.message}`));
    });
  }
  return box;
}

/**
 * Datos de pronunciación (elemento o ejemplo): la aproximación para hispanohablantes destacada, el resto
 * (sílabas, tónica, IPA, notas) en una cuadrícula y la advertencia de que es una ayuda. null si no hay nada.
 */
export function pronunciationCard(obj, { legacy } = {}) {
  if (!hasPronunciationData(obj)) return legacy ? h('div', { class: 'sub small' }, `Pronunciación: ${legacy}`) : null;
  const lines = pronunciationLines(obj);
  const approx = lines.find((l) => l.label === 'Se pronuncia (aprox.)');
  const rest = lines.filter((l) => l !== approx);
  return h('section', { class: 'card pron' },
    approx ? h('div', {}, h('div', { class: 'eyebrow' }, approx.label), h('div', { class: 'pron-approx' }, approx.value)) : null,
    rest.length ? h('dl', { class: 'kv' }, rest.map((l) => [h('dt', {}, l.label),
      h('dd', {}, l.syllables
        ? l.syllables.map((x, i) => [i ? ' · ' : '', x.stressed ? h('strong', { class: 'stress' }, x.text) : x.text])
        : l.value)])) : null,
    approx ? h('p', { class: 'small pron-note' }, APPROX_DISCLAIMER) : null);
}

/** Indicador de dominio: 4 puntos según el nivel calculado (con su nombre como texto accesible). */
export function masteryDots(level, { text = false } = {}) {
  const fill = masteryFill(level);
  return h('span', { class: 'mastery', dataset: { level }, role: 'img', 'aria-label': `Dominio: ${MASTERY_LABELS[level]}`, title: `Dominio: ${MASTERY_LABELS[level]}` },
    Array.from({ length: MASTERY_DOTS }, (_, i) => h('i', { class: i < fill ? 'on' : '' })),
    text ? h('span', { class: 'mastery-text' }, MASTERY_LABELS[level]) : null);
}

/** Cabecera de un resultado: icono + texto (el color nunca es el único aviso). kind: 'ok' | 'bad'. */
export function feedbackHead(kind, text) {
  return h('div', { class: 'fb-head' }, icon(kind === 'ok' ? 'check' : 'close', 22), h('strong', {}, text));
}

/** Tarjeta de vocabulario: palabra destacada, traducción diferenciada, etiquetas, dominio y audio. */
export function vocabCard(item, { mastery = null, player = true } = {}) {
  return h('section', { class: 'vocab-card' },
    h('div', { class: 'vocab-tags' },
      item.level ? h('span', { class: 'badge' }, item.level) : null,
      item.category ? h('span', { class: 'badge badge-soft' }, item.category) : null,
      mastery ? masteryDots(mastery.level, { text: true }) : null),
    h('div', { class: 'vocab-pl', lang: 'pl' }, item.pl),
    item.es ? h('div', { class: 'vocab-es', lang: 'es' }, item.es) : null,
    player ? audioPlayer(item.pl) : null);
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

const WEEKDAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dayLabel = (d) => `${d.date}: ${d.total ? `${plural(d.answers, 'respuesta', 'respuestas')}${d.minutes ? `, unos ${d.minutes} min` : ''}` : 'sin actividad'}`;

/** Franja de la semana: una burbuja por día (lunes a domingo); hoy con anillo y los días con actividad rellenos. */
export function weekStrip(week) {
  return h('div', { class: 'week-strip', role: 'list', 'aria-label': 'Actividad de esta semana' }, week.map((d, i) => h('div', {
    class: `wk-day${d.total ? ' on' : ''}${d.isToday ? ' today' : ''}${d.future ? ' future' : ''}`, role: 'listitem', 'aria-label': dayLabel(d), title: dayLabel(d),
  }, h('span', { class: 'wk-dot', 'aria-hidden': 'true' }, d.total ? icon('check', 16) : null), h('span', { class: 'wk-lbl', 'aria-hidden': 'true' }, WEEKDAY_LETTERS[i]))));
}

/** Mapa de actividad (semanas en columnas, lunes arriba) con leyenda; cada celda lleva su texto accesible. */
export function heatmapGrid(weeks) {
  return h('div', {},
    h('div', { class: 'heatmap', role: 'list', 'aria-label': 'Actividad de las últimas semanas' }, weeks.map((col) =>
      h('div', { class: 'hm-col' }, col.map((d) => h('div', {
        class: `hm-cell lvl${d.level}${d.future ? ' future' : ''}${d.isToday ? ' today' : ''}`, role: 'listitem', 'aria-label': dayLabel(d), title: dayLabel(d),
      }))))),
    h('div', { class: 'hm-legend muted small', 'aria-hidden': 'true' }, 'Menos ', [0, 1, 2, 3, 4].map((l) => h('span', { class: `hm-cell lvl${l}` })), ' Más'));
}

/** Marca: isotipo + «Polski Lab» (el nombre siempre con presencia). */
export function brand({ size = 34 } = {}) {
  return h('span', { class: 'brand' }, logoMark(size), h('span', { class: 'wordmark' }, h('span', { class: 'w1' }, 'Polski'), ' ', h('span', { class: 'w2' }, 'Lab')));
}

/** Texto con los cambios marcados: lo incorrecto tachado en rojo y lo correcto subrayado en verde. */
export function diffView(before, after) {
  const parts = diffText(before, after);
  return h('p', { class: 'pl pre diff', lang: 'pl' }, parts.map((p) => {
    if (p.type === 'del') return h('del', { class: 'diff-del' }, p.text);
    if (p.type === 'add') return h('ins', { class: 'diff-add' }, p.text);
    return p.text;
  }));
}
