import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead, TYPE_LABELS, STATUS_LABELS, SOURCE_LABELS, speakButton, fmtDate } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { go } from '../router.js';
import { updateItem, setStatus, deleteItem } from '../services/items.js';
import { VERB_PERSONS } from '../data/schema.js';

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

  const statusSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Estado de aprendizaje' });
  const paintStatus = () => statusSeg.replaceChildren(...Object.entries(STATUS_LABELS).map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(item.status === v), onclick: async () => {
      try { item = await setStatus(db, id, v); paintStatus(); } catch (err) { toast(err.message); }
    } }, l)));
  paintStatus();

  const notes = h('textarea', { 'aria-label': 'Notas personales', placeholder: 'Escribe tus notas…' }, item.notes ?? '');
  const tagInput = h('input', { type: 'text', placeholder: 'Nueva etiqueta', 'aria-label': 'Nueva etiqueta', autocapitalize: 'off' });
  const tagBox = h('div', { class: 'chips', style: 'flex-wrap:wrap' });
  const paintTags = () => tagBox.replaceChildren(...(item.tags ?? []).map((t) => h('button', {
    class: 'chip on', type: 'button', title: 'Quitar etiqueta', onclick: async () => {
      item = await updateItem(db, id, { tags: item.tags.filter((x) => x !== t) }); paintTags();
    },
  }, `${t} ✕`)));
  paintTags();

  const conj = item.data?.conjugation;
  root.append(
    pageHead(TYPE_LABELS[item.type] ?? 'Elemento', { back: '#/biblioteca' }),
    h('div', { class: 'card' },
      h('div', { class: 'prompt', style: 'margin:8px 0' }, item.pl, speakButton(item.pl)),
      item.es ? h('div', { class: 'sub' }, item.es) : null,
      item.data?.pronunciation ? h('div', { class: 'sub small' }, `Pronunciación: ${item.data.pronunciation}`) : null),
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
      root.append(h('h3', {}, TENSE_LABELS[tense] ?? tense), h('div', { class: 'card' }, h('table', { class: 'conj' },
        [...VERB_PERSONS, ...Object.keys(forms).filter((p) => !VERB_PERSONS.includes(p))].filter((p) => forms[p]).map((p) =>
          h('tr', {}, h('td', { class: 'muted' }, PERSON_LABELS[p] ?? p), h('td', { class: 'pl' }, forms[p]), h('td', {}, speakButton(forms[p])))))));
    }
  }
  if (item.examples?.length) {
    root.append(h('h3', {}, 'Ejemplos'), h('div', { class: 'card' }, item.examples.map((x) => h('div', { class: 'example' },
      h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null), speakButton(x.pl)))));
  }

  root.append(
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
          message: 'Se borrará de tu biblioteca junto con su estado de repaso. Los errores registrados se conservan. Si no tienes un backup reciente, expórtalo antes.',
          confirmText: 'Eliminar', danger: true,
        });
        if (!ok) return;
        await deleteItem(db, id);
        toast('Elemento eliminado.');
        go('/biblioteca');
      } }, 'Eliminar')));
}
