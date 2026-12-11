// Corrector de una entrada guardada. Muestra sugerencias (reglas locales o respuesta pegada de ChatGPT)
// para aceptar o rechazar una a una; el original no se modifica nunca y el texto corregido es aparte.
import { h, add, clear } from '../ui/dom.js';
import { toast } from '../ui/dialog.js';
import { MISTAKE_LABELS, diffView } from '../ui/components.js';
import * as journal from '../services/journal.js';
import { saveToVocabulary } from '../services/journal-dictionary.js';
import { buildKnowledge, checkText, applyAccepted, buildPrompt, parseReply, newWordItem, KIND_LABELS } from '../services/journal-checker.js';

const describe = (s, to) => {
  if (s.from.trim() && to) return [h('span', { class: 'pl sug-from', lang: 'pl' }, s.from.trim()), ' → ', h('span', { class: 'pl sug-to', lang: 'pl' }, to.trim() || to)];
  if (!to) return ['Quitar ', h('span', { class: 'pl sug-from', lang: 'pl' }, `«${s.from.trim()}»`)];
  return ['Añadir ', h('span', { class: 'pl sug-to', lang: 'pl' }, `«${to}»`)];
};

/** `onSaved()` se llama tras guardar para que la pantalla recargue la entrada. */
export function createCorrector({ entry, db, onSaved }) {
  const el = h('section', { class: 'corrector', 'aria-label': 'Corregir mi texto' });
  const original = entry.original;
  const sources = {
    local: { suggestions: [], accepted: new Map(), override: null },
    chatgpt: null, // se rellena al leer una respuesta
  };
  let source = 'local';
  let includeMistakes = false;
  let ready = false;
  const savedWords = new Map(); // pl → id de la biblioteca
  let promptShown = null;

  const cur = () => sources[source];
  const resultText = () => cur().override ?? applyAccepted(original, cur().suggestions, cur().accepted);

  function setAccepted(s, text) {
    const c = cur();
    c.override = null;
    if (text === null || c.accepted.get(s.id) === text) c.accepted.delete(s.id); else c.accepted.set(s.id, text);
    paint();
  }

  function suggestionCard(s) {
    const c = cur();
    const chosen = c.accepted.get(s.id);
    const state = chosen !== undefined ? 'on' : '';
    const head = h('div', { class: 'sug-head' },
      h('span', { class: `badge ${s.kind === 'estilo' || s.kind === 'aviso' ? 'badge-soft' : ''}` }, KIND_LABELS[s.kind]),
      s.info ? h('span', { class: 'badge badge-soft' }, 'No es un error') : null,
      s.mistake?.category ? h('span', { class: 'muted small' }, MISTAKE_LABELS[s.mistake.category] ?? '') : null);
    const actions = s.options
      ? h('div', { class: 'chips sug-options', role: 'group', 'aria-label': `Elegir la forma de «${s.from}»` }, s.options.map((o) => h('button', {
        class: 'chip', type: 'button', 'aria-pressed': String(chosen === o.text), onclick: () => setAccepted(s, o.text),
      }, o.label)))
      : h('div', { class: 'btn-row tight' },
        h('button', { class: 'btn btn-primary', type: 'button', 'aria-pressed': String(chosen !== undefined), disabled: Boolean(s.manual), onclick: () => setAccepted(s, s.to) }, chosen !== undefined ? 'Aceptada ✓' : 'Aceptar'),
        h('button', { class: 'btn', type: 'button', 'aria-pressed': String(chosen === undefined), onclick: () => setAccepted(s, null) }, 'Rechazar'));
    return h('div', { class: `card sug ${state}` }, head,
      h('p', { class: 'sug-change' }, s.options ? ['«', h('span', { class: 'pl sug-from', lang: 'pl' }, s.from), '» está en infinitivo'] : describe(s, s.to)),
      h('p', { class: 'muted small' }, s.explanation),
      s.manual ? h('p', { class: 'small' }, 'No se puede aplicar sola: ese fragmento no aparece exactamente una vez en tu texto. Cámbialo tú si estás de acuerdo.') : null,
      actions);
  }

  function suggestionList() {
    const list = cur().suggestions;
    if (!list.length) {
      return h('p', { class: 'muted' }, source === 'local'
        ? 'Con las reglas de la app no encontré nada que corregir. Ojo: no revisan casos, género ni orden de palabras; para eso puedes pedir una corrección a ChatGPT (abajo).'
        : 'ChatGPT no propuso cambios concretos.');
    }
    const main = list.filter((s) => s.kind === 'gramatica' || s.kind === 'ortografia');
    const minor = list.filter((s) => s.kind === 'estilo' || s.kind === 'aviso');
    return h('div', {},
      main.length ? h('h3', {}, 'Errores y ortografía') : null,
      main.length ? h('div', { class: 'btn-row tight' }, h('button', { class: 'btn', type: 'button', onclick: () => {
        const c = cur(); c.override = null;
        main.filter((s) => !s.manual).forEach((s) => c.accepted.set(s.id, s.to));
        paint();
      } }, 'Aceptar todas estas')) : null,
      main.map(suggestionCard),
      minor.length ? h('h3', {}, 'Para revisar y estilo') : null,
      minor.length ? h('p', { class: 'muted small' }, 'Son alternativas o avisos, no errores seguros: decides tú.') : null,
      minor.map(suggestionCard));
  }

  const acceptedList = () => cur().suggestions.filter((s) => cur().accepted.has(s.id)).map((s) => {
    const to = cur().accepted.get(s.id);
    const opt = s.options?.find((o) => o.text === to);
    return { s, to, mistake: opt?.mistake ?? s.mistake };
  });

  async function save() {
    try {
      const acc = acceptedList();
      const bridge = source === 'chatgpt' ? sources.chatgpt : null;
      const mistakes = includeMistakes ? acc.filter((a) => a.mistake?.category && !a.s.info).map((a) => ({
        category: a.mistake.category, fragment: a.s.from.trim(), expected: a.to.trim() || a.s.from.trim(), explanation: a.s.explanation,
        detection: source === 'local' ? 'rule' : 'external', itemId: a.mistake.itemId, tense: a.mistake.tense, person: a.mistake.person,
      })) : [];
      const r = await journal.saveCorrection(db, entry.id, {
        corrected: resultText(), explanations: acc.map((a) => a.s.explanation), improved: bridge?.improved, translation: bridge?.translation,
        newWords: [...savedWords.keys()], newWordIds: [...savedWords.values()], mistakes,
      });
      toast(`Corrección guardada${r.mistakes.length ? ` y ${r.mistakes.length} ${r.mistakes.length === 1 ? 'error añadido' : 'errores añadidos'} a Errores` : ''}. Tu texto original sigue intacto.`, { ms: 6000 });
      onSaved();
    } catch (err) { toast(err.message, { ms: 7000 }); }
  }

  function bridgeExtras() {
    const b = sources.chatgpt;
    if (!b || source !== 'chatgpt') return null;
    return h('div', {},
      b.notes.map((n) => h('p', { class: 'muted small' }, n)),
      b.corrected ? h('div', { class: 'btn-row tight' }, h('button', { class: 'btn', type: 'button', onclick: () => { b.override = b.corrected; paint(); } }, 'Usar el texto corregido completo de ChatGPT')) : null,
      b.improved ? h('div', { class: 'card' }, h('h3', {}, 'Versión mejorada'), h('p', { class: 'pl pre', lang: 'pl' }, b.improved), b.translation ? h('p', { class: 'muted' }, b.translation) : null,
        h('p', { class: 'muted small' }, 'Es una alternativa: se guarda en el historial de correcciones, pero no reemplaza tu texto.'),
        h('div', { class: 'btn-row tight' }, h('button', { class: 'btn', type: 'button', onclick: () => { b.override = b.improved; paint(); } }, 'Usarla como texto corregido'))) : null,
      b.newWords.length ? h('div', { class: 'card' }, h('h3', {}, 'Vocabulario nuevo'), b.newWords.map((w) => h('div', { class: 'example' },
        h('div', { class: 'grow' }, h('span', { class: 'pl', lang: 'pl' }, w.pl), h('span', { class: 'muted' }, ` — ${w.es}`)),
        savedWords.has(w.pl) ? h('span', { class: 'badge' }, 'Guardada') : h('button', { class: 'btn', type: 'button', onclick: async () => {
          try { const { item } = await saveToVocabulary(db, newWordItem(w), { source: 'chatgpt' }); savedWords.set(w.pl, item.id); toast('Guardada en tu vocabulario (borrador sin revisar).'); paint(); } catch (err) { toast(err.message, { ms: 7000 }); }
        } }, 'Guardar'))),
      h('p', { class: 'muted small' }, 'Revisa estas palabras antes de fiarte: vienen de una respuesta externa.')) : null);
  }

  function bridgePanel() {
    const reply = h('textarea', { 'aria-label': 'Respuesta de ChatGPT', rows: 5, placeholder: 'Pega aquí la respuesta (JSON) de ChatGPT…', spellcheck: false });
    const promptBox = h('textarea', { 'aria-label': 'Prompt para ChatGPT', rows: 5, readonly: true, hidden: promptShown === null }, promptShown ?? '');
    return h('details', { class: 'card', open: sources.chatgpt !== null }, h('summary', {}, 'Corregir con ChatGPT (opcional)'),
      h('p', { class: 'muted small' }, 'Revisa más que las reglas de la app (casos, género, orden, versión mejorada y traducción). El botón copia tu texto al portapapeles para que lo pegues en ChatGPT u otro asistente: la app no envía nada por sí sola.'),
      h('div', { class: 'btn-row tight' }, h('button', { class: 'btn', type: 'button', onclick: async () => {
        const p = buildPrompt({ text: original, level: entry.level ?? 1 });
        try { await navigator.clipboard.writeText(p); toast('Prompt copiado. Pégalo en ChatGPT y vuelve con su respuesta.', { ms: 6000 }); } catch {
          promptShown = p; paint(); toast('No pude copiarlo solo: selecciona y copia el texto que aparece.', { ms: 6000 });
        }
      } }, 'Copiar el prompt')), promptBox,
      reply,
      h('div', { class: 'btn-row tight' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
        const r = parseReply(reply.value, original);
        if (!r.ok) return toast(r.error, { ms: 7000 });
        sources.chatgpt = { ...r, accepted: new Map(), override: null };
        source = 'chatgpt';
        toast('Respuesta leída. Revisa las sugerencias una a una.');
        paint();
      } }, 'Leer la respuesta')));
  }

  function paint() {
    clear(el);
    if (!ready) return add(el, h('p', { class: 'muted small' }, 'Revisando tu texto…'));
    const text = resultText();
    const changed = text.trim() !== original.trim();
    add(el,
      h('p', { class: 'muted small' }, 'Estas sugerencias no cambian tu texto original: eliges cuáles aceptar y se guarda una versión corregida aparte.'),
      sources.chatgpt ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Origen de las sugerencias' },
        ['local', 'chatgpt'].map((k) => h('button', { type: 'button', 'aria-pressed': String(source === k), onclick: () => { source = k; paint(); } }, k === 'local' ? 'Reglas de la app' : 'ChatGPT'))) : null,
      bridgeExtras(),
      suggestionList(),
      h('h3', {}, 'Resultado'),
      changed ? h('div', { class: 'card' }, h('h3', {}, 'Cambios'), diffView(original, text),
        h('p', { class: 'muted small' }, 'Tachado en rojo: lo que estaba mal. Subrayado en verde: lo correcto.')) : null,
      h('div', { class: 'compare' },
        h('div', { class: 'card' }, h('h3', {}, 'Original'), h('p', { class: 'pl pre', lang: 'pl' }, original)),
        h('div', { class: `card ${changed ? 'ok' : ''}` }, h('h3', {}, 'Texto corregido'), h('p', { class: 'pl pre', lang: 'pl' }, text))),
      acceptedList().some((a) => a.mistake?.category && !a.s.info)
        ? h('label', { class: 'check-row' }, h('input', { type: 'checkbox', checked: includeMistakes, onchange: (e) => { includeMistakes = e.target.checked; } }),
          ' Añadir los errores aceptados a Errores (para practicarlos)') : null,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', type: 'button', disabled: !changed && !(source === 'chatgpt' && sources.chatgpt?.improved), onclick: save }, 'Guardar corrección')),
      bridgePanel());
  }

  paint();
  db.getAll('items').then((items) => {
    sources.local.suggestions = checkText(original, buildKnowledge(items));
    ready = true; paint();
  }).catch((err) => { clear(el); add(el, h('p', { class: 'muted' }, `No se pudo preparar el corrector: ${err.message}`)); });

  return { el };
}
