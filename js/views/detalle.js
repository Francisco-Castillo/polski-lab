import { ctx } from '../app.js';
import { h, add } from '../ui/dom.js';
import { pageHead, TYPE_LABELS, STATUS_LABELS, SOURCE_LABELS, speakButton, pronunciationCard, vocabCard, fmtDate } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { go } from '../router.js';
import { updateItem, setStatus, deleteItem } from '../services/items.js';
import { listChanges, restoreChange } from '../services/changes.js';
import { VERB_PERSONS } from '../data/schema.js';
import { formRows, FORM_KEY_LABELS } from '../services/verbs.js';
import { hasPronunciationData } from '../services/pronunciation.js';
import { masteryOf, MASTERY_RULES, MASTERY_LABELS } from '../services/mastery.js';
import { RECALL_TYPES } from '../services/srs.js';

const PERSON_LABELS = { ja: 'ja', ty: 'ty', on_ona_ono: 'on/ona/ono', my: 'my', wy: 'wy', oni_one: 'oni/one' };
const TENSE_LABELS = { present: 'Presente', past: 'Pasado', future: 'Futuro' };

export default async function detalle(root, { params: [id] }) {
  const { db } = ctx;
  let item = await db.get('items', id);
  if (!item) {
    root.append(pageHead('No encontrado', { back: '#/biblioteca' }), h('p', {}, 'Este elemento ya no existe.'));
    return;
  }
  const review = await db.get('reviews', id);
  const mistakes = (await db.getAllByIndex('mistakes', 'itemId', id)).sort((a, b) => b.at.localeCompare(a.at));

  const versions = await listChanges(db, { itemId: id, limit: 10 });
  const favBtn = h('button', { class: 'btn btn-icon', type: 'button', onclick: async () => {
    try { item = await updateItem(db, id, { favorite: !item.favorite }); paintFav(); } catch (err) { toast(err.message); }
  } });
  const paintFav = () => {
    favBtn.textContent = item.favorite ? '★' : '☆';
    favBtn.setAttribute('aria-label', item.favorite ? 'Quitar de favoritos' : 'Marcar como favorito');
    favBtn.setAttribute('aria-pressed', String(Boolean(item.favorite)));
  };
  paintFav();

  const statusSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado de aprendizaje' });
  const paintStatus = () => statusSeg.replaceChildren(...Object.entries(STATUS_LABELS).map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(item.status === v), onclick: async () => {
      try { item = await setStatus(db, id, v); paintStatus(); } catch (err) { toast(err.message); }
    } }, l)));
  paintStatus();

  const notes = h('textarea', { 'aria-label': 'Notas personales', placeholder: 'Escribe tus notas…' }, item.notes ?? '');
  const tagInput = h('input', { type: 'text', placeholder: 'Nueva etiqueta', 'aria-label': 'Nueva etiqueta', autocapitalize: 'off' });
  const tagBox = h('div', { class: 'chips wrap' });
  const paintTags = () => tagBox.replaceChildren(...(item.tags ?? []).map((t) => h('button', {
    class: 'chip on', type: 'button', title: 'Quitar etiqueta', onclick: async () => {
      item = await updateItem(db, id, { tags: item.tags.filter((x) => x !== t) }); paintTags();
    },
  }, `${t} ✕`)));
  paintTags();

  const mastery = RECALL_TYPES.includes(item.type) ? masteryOf(review) : null;
  const conj = item.data?.conjugation;
  const legacyPron = item.data?.pronunciation;
  const hasPron = hasPronunciationData(item);

  // El campo antiguo `data.pronunciation` es texto libre: solo se mueve si la persona lo pide.
  async function moveLegacyPronunciation() {
    const ok = await confirmDialog({
      title: '¿Mover a pronunciación aproximada?',
      message: `«${legacyPron}» pasará al campo «pronunciación aproximada» y se quitará del campo antiguo. La versión anterior queda en el historial.`,
      confirmText: 'Mover',
    });
    if (!ok) return;
    const { pronunciation, ...data } = item.data;
    try {
      await updateItem(db, id, {
        data: Object.keys(data).length ? data : undefined, pronunciation_available: true,
        pronunciation_language: 'es', pronunciation_approx_es: legacyPron,
      });
      location.reload();
    } catch (err) { toast(err.message, { ms: 6000 }); }
  }
  add(root,
    pageHead(TYPE_LABELS[item.type] ?? 'Elemento', { back: '#/biblioteca', right: favBtn }),
    vocabCard(item, { mastery, player: ['word', 'phrase', 'verb', 'situation', 'note'].includes(item.type) }),
    pronunciationCard(item, { legacy: legacyPron }),
    legacyPron && !hasPron ? h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: moveLegacyPronunciation }, 'Mover a «pronunciación aproximada»')) : null,
    h('h3', {}, 'Estado'), statusSeg);

  if (item.explanation) root.append(h('h3', {}, 'Explicación'), h('div', { class: 'card' }, item.explanation));
  if (item.type === 'exercise' && item.data) {
    root.append(h('h3', {}, 'Ejercicio'), h('div', { class: 'card' },
      h('p', {}, item.data.prompt), h('p', { class: 'muted small' }, `Respuestas válidas: ${item.data.answers.join(' · ')}`)));
  }
  if (item.type === 'word' && item.data) {
    const rows = [['Clase', item.data.partOfSpeech], ['Género', item.data.gender], ['Plural', item.data.plural]].filter(([, v]) => v);
    if (rows.length) root.append(h('dl', { class: 'card kv' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
  }
  if (conj) {
    for (const [tense, forms] of Object.entries(conj)) {
      const note = item.data.tenseNotes?.[tense];
      root.append(h('h3', {}, TENSE_LABELS[tense] ?? tense), h('div', { class: 'card' }, h('table', { class: 'conj' },
        formRows(forms, VERB_PERSONS).map(({ person, key, text }) =>
          h('tr', {}, h('td', { class: 'muted' }, PERSON_LABELS[person] ?? person, key ? ` (${FORM_KEY_LABELS[key] ?? key})` : ''),
            h('td', { class: 'pl' }, text), h('td', {}, speakButton(text))))),
        note ? h('p', { class: 'small muted' }, note) : null));
    }
  }
  if (item.examples?.length) {
    root.append(h('h3', {}, 'Ejemplos'), h('div', { class: 'card' }, item.examples.map((x) => h('div', { class: 'example' },
      h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null,
        x.pronunciation_approx_es ? h('div', { class: 'small' }, `≈ ${x.pronunciation_approx_es}`) : null), speakButton(x.pl)))));
  }

  add(root,
    h('h3', {}, 'Notas personales'), notes,
    h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: async () => {
      try { item = await updateItem(db, id, { notes: notes.value }); toast('Notas guardadas.'); } catch (err) { toast(err.message); }
    } }, 'Guardar notas')),
    h('h3', {}, 'Etiquetas'), tagBox,
    h('div', { class: 'btn-row' }, tagInput, h('button', { class: 'btn', onclick: async () => {
      const t = tagInput.value.trim();
      if (!t) return;
      if ((item.tags ?? []).includes(t)) return toast('Esa etiqueta ya existe.');
      try { item = await updateItem(db, id, { tags: [...(item.tags ?? []), t] }); tagInput.value = ''; paintTags(); } catch (err) { toast(err.message); }
    } }, 'Añadir etiqueta')),
    mastery ? masteryCard(mastery, review) : null,
    versions.length ? h('details', { class: 'card' }, h('summary', {}, `Versiones anteriores (${versions.length})`),
      h('ul', { class: 'list' }, versions.map((c) => h('li', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'title' }, `${c.previous.pl}${c.previous.es ? ` — ${c.previous.es}` : ''}`),
          h('div', { class: 'muted small' }, fmtDate(c.at))),
        h('button', { class: 'btn', onclick: async () => {
          const ok = await confirmDialog({ title: '¿Restaurar esta versión?', message: 'Tu versión actual queda guardada en el historial.', confirmText: 'Restaurar' });
          if (!ok) return;
          try { await restoreChange(db, c.id); toast('Versión restaurada.'); location.reload(); } catch (err) { toast(err.message, { ms: 6000 }); }
        } }, 'Restaurar'))))) : null,
    h('h3', {}, 'Datos'),
    h('dl', { class: 'card kv' },
      [['Categoría', item.category], ['Nivel', item.level], ['Origen', SOURCE_LABELS[item.source]],
        ['Creado', fmtDate(item.createdAt)], ['Modificado', fmtDate(item.updatedAt)],
        ['Próximo repaso', review ? fmtDate(review.dueAt) : ''],
        ['Repasos', review ? `${review.repetitions} seguidos · ${review.lapses} fallos` : ''],
        ['Errores', mistakes.length ? `${mistakes.length} (${mistakes.filter((m) => !m.resolved).length} sin resolver)` : '']]
        .filter(([, v]) => v).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('div', { class: 'btn-row' },
      h('a', { class: 'btn', href: `#/biblioteca/editar/${encodeURIComponent(id)}` }, 'Editar'),
      h('button', { class: 'btn btn-danger', onclick: async () => {
        const ok = await confirmDialog({
          title: '¿Eliminar este elemento?',
          message: 'Se quitará de tu biblioteca junto con su estado de repaso. Los errores registrados se conservan y el elemento queda en el Historial de cambios, desde donde puedes recuperarlo.',
          confirmText: 'Eliminar', danger: true,
        });
        if (!ok) return;
        await deleteItem(db, id);
        toast('Elemento eliminado.');
        go('/biblioteca');
      } }, 'Eliminar')));
}

const RESULT_LABELS = { again: 'Fallo', hard: 'Difícil', good: 'Bien', easy: 'Fácil' };

/** Dominio del elemento: nivel, motivo, conteos reales, reglas e historial reciente. */
function masteryCard(m, review) {
  const rows = [
    ['Aciertos', m.correct], ['Fallos', m.incorrect], ['Aciertos seguidos', m.streak],
    ['Último repaso', fmtDate(m.lastAt)], ['Próximo repaso', m.level === 'new' ? '' : fmtDate(m.dueAt)],
    ['Intervalo actual', m.level === 'new' ? '' : `${m.intervalDays} días`],
  ].filter(([, v]) => v !== '' && v != null);
  const history = (review?.history ?? []).slice(-10).reverse();
  return h('div', { class: 'card' },
    h('h2', {}, 'Dominio'),
    h('p', {}, h('strong', {}, m.label), ` — ${m.reason}`),
    m.level === 'new' ? null : h('dl', { class: 'kv' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])),
    h('details', {}, h('summary', { class: 'small muted' }, 'Cómo se calcula'),
      h('ul', { class: 'small' }, MASTERY_RULES.map(([k, t]) => h('li', {}, h('strong', {}, `${MASTERY_LABELS[k]}: `), t))),
      h('p', { class: 'muted small' }, 'Se basa solo en tus repasos reales. No mide cuánto sabes del idioma, solo cómo vas con este elemento.')),
    history.length ? h('details', {}, h('summary', { class: 'small muted' }, `Últimos repasos (${history.length})`),
      h('ul', { class: 'small' }, history.map((x) => h('li', {}, `${fmtDate(x.at)} · ${RESULT_LABELS[x.result] ?? x.result}`)))) : null);
}
