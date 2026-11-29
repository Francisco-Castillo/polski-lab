// Alta y edición de elementos. Conserva los campos que el formulario no muestra.
import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead, TYPE_LABELS } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { createItem, updateItem, listCategories, ValidationError } from '../services/items.js';
import { hasPronunciationData } from '../services/pronunciation.js';
import { ITEM_TYPES, LEVELS, EXERCISE_KINDS, VERB_PERSONS } from '../data/schema.js';

const EXAMPLE_SEP = '|';
const examplesToText = (ex = []) => ex.map((x) => `${x.pl}${x.es ? ` ${EXAMPLE_SEP} ${x.es}` : ''}`).join('\n');
const textToExamples = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [pl, ...rest] = l.split(EXAMPLE_SEP);
  const es = rest.join(EXAMPLE_SEP).trim();
  return { pl: pl.trim(), ...(es ? { es } : {}) };
});
const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
const PRON_TYPES = ['word', 'phrase', 'verb'];
const EXERCISE_KIND_LABELS = { translate: 'Traducir', build: 'Construir frase', order: 'Ordenar palabras', fill: 'Completar' };

export default async function formulario(root, { params: [id] }) {
  const { db } = ctx;
  const editing = Boolean(id);
  const item = editing ? await db.get('items', id) : null;
  if (editing && !item) { root.append(pageHead('No encontrado', { back: '#/biblioteca' })); return; }

  const categories = await listCategories(db);
  const input = (name, label, value = '', attrs = {}) => h('label', { class: 'field' }, h('span', {}, label),
    h('input', { type: 'text', name, value, autocapitalize: 'off', autocomplete: 'off', ...attrs }));
  const area = (name, label, value = '', hint = '') => h('label', { class: 'field' }, h('span', {}, label), hint ? h('small', { class: 'muted' }, hint) : null,
    h('textarea', { name, value }));

  const typeSel = h('select', { name: 'type', disabled: editing, 'aria-label': 'Tipo' },
    ITEM_TYPES.map((t) => h('option', { value: t, selected: (item?.type ?? 'word') === t }, TYPE_LABELS[t])));
  const typeFields = h('div');
  const form = h('form', { novalidate: true });
  const d = item?.data ?? {};
  const conjNow = d.conjugation?.present ?? {};

  function paintTypeFields() {
    const t = typeSel.value;
    typeFields.replaceChildren(...[
      t === 'word' ? [input('gender', 'Género (masculino, femenino, neutro)', d.gender), input('plural', 'Plural', d.plural),
        input('partOfSpeech', 'Clase de palabra', d.partOfSpeech), input('pronunciation', 'Pronunciación', d.pronunciation),
        input('minimalPairs', 'Palabras que se confunden (separadas por coma)', (d.minimalPairs ?? []).join(', '))] : [],
      t === 'verb' ? [input('infinitive', 'Infinitivo', d.infinitive),
        h('h3', {}, 'Presente'), VERB_PERSONS.map((p) => input(`conj_${p}`, p.replace(/_/g, '/'), conjNow[p]))] : [],
      PRON_TYPES.includes(t) ? h('details', { open: hasPronunciationData(item ?? {}) },
        h('summary', {}, 'Pronunciación (opcional)'),
        h('p', { class: 'muted small' }, 'Escribe solo lo que sepas con seguridad; lo que dejes vacío no se muestra ni se inventa.'),
        input('pron_approx', 'Pronunciación aproximada (para hispanohablantes)', item?.pronunciation_approx_es),
        input('pron_syl', 'Sílabas (separadas por guion: dzię-ku-ję)', (item?.syllable_breakdown ?? []).join('-')),
        input('pron_stress', 'Número de la sílaba tónica (1, 2, 3…)', item?.stressed_syllable ?? '', { inputmode: 'numeric' }),
        input('pron_ipa', 'IPA (opcional)', item?.pronunciation_ipa),
        area('pron_notes', 'Sonidos difíciles', item?.pronunciation_notes)) : [],
      t === 'exercise' ? [
        h('label', { class: 'field' }, h('span', {}, 'Tipo de ejercicio'), h('select', { name: 'kind' },
          EXERCISE_KINDS.map((k) => h('option', { value: k, selected: d.kind === k }, EXERCISE_KIND_LABELS[k])))),
        input('prompt', 'Enunciado', d.prompt),
        area('answers', 'Respuestas válidas', (d.answers ?? []).join('\n'), 'Una por línea.'),
        input('words', 'Palabras desordenadas (separadas por espacio)', (d.words ?? []).join(' '))] : [],
    ].flat());
  }
  typeSel.addEventListener('change', paintTypeFields);
  paintTypeFields();

  const err = h('div', { role: 'alert' });
  form.append(
    h('label', { class: 'field' }, h('span', {}, 'Tipo'), typeSel),
    input('pl', 'Polaco (en gramática y apuntes: título)', item?.pl, { required: true, lang: 'pl' }),
    input('es', 'Español', item?.es, { lang: 'es' }),
    area('explanation', 'Explicación', item?.explanation),
    area('examples', 'Ejemplos', examplesToText(item?.examples), 'Uno por línea: polaco | español'),
    h('label', { class: 'field' }, h('span', {}, 'Categoría'), h('input', { type: 'text', name: 'category', value: item?.category ?? '', list: 'cats', autocomplete: 'off' }),
      h('datalist', { id: 'cats' }, categories.map((c) => h('option', { value: c })))),
    h('label', { class: 'field' }, h('span', {}, 'Nivel'), h('select', { name: 'level' }, h('option', { value: '' }, '—'),
      LEVELS.map((l) => h('option', { value: l, selected: (item?.level ?? (editing ? '' : 'A1')) === l }, l)))),
    input('tags', 'Etiquetas (separadas por coma)', (item?.tags ?? []).join(', ')),
    typeFields,
    area('notes', 'Notas personales', item?.notes),
    err,
    h('div', { class: 'btn-row' },
      h('a', { class: 'btn', href: editing ? `#/biblioteca/item/${encodeURIComponent(id)}` : '#/biblioteca' }, 'Cancelar'),
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Guardar')));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    const type = item?.type ?? typeSel.value;
    const fields = {
      type, pl: v.pl.trim(),
      es: v.es.trim() || undefined, explanation: v.explanation.trim() || undefined,
      category: v.category.trim() || undefined, level: v.level || undefined,
      tags: v.tags.split(',').map((t) => t.trim()).filter(Boolean), notes: v.notes.trim() || undefined,
    };
    // Los ejemplos solo se reescriben si el usuario los cambió (así se conservan campos que el formulario no muestra).
    fields.examples = v.examples.trim() === examplesToText(item?.examples).trim() && item ? item.examples : textToExamples(v.examples);
    if (!fields.examples?.length) fields.examples = undefined;

    const data = { ...d };
    if (type === 'word') {
      for (const k of ['gender', 'plural', 'partOfSpeech', 'pronunciation']) { if (v[k]?.trim()) data[k] = v[k].trim(); else delete data[k]; }
      const pairs = v.minimalPairs.split(',').map((t) => t.trim()).filter(Boolean);
      if (pairs.length) data.minimalPairs = pairs; else delete data.minimalPairs;
    } else if (type === 'verb') {
      if (v.infinitive.trim()) data.infinitive = v.infinitive.trim(); else delete data.infinitive;
      const present = { ...(d.conjugation?.present ?? {}) };
      for (const p of VERB_PERSONS) { if (v[`conj_${p}`].trim()) present[p] = v[`conj_${p}`].trim(); else delete present[p]; }
      const conjugation = { ...(d.conjugation ?? {}), present };
      if (!Object.keys(present).length) delete conjugation.present;
      if (Object.keys(conjugation).length) data.conjugation = conjugation; else delete data.conjugation;
    } else if (type === 'exercise') {
      Object.assign(data, { kind: v.kind, prompt: v.prompt.trim(), answers: lines(v.answers) });
      const words = v.words.trim().split(/\s+/).filter(Boolean);
      if (words.length) data.words = words; else delete data.words;
    }
    fields.data = Object.keys(data).length ? data : undefined;

    if (PRON_TYPES.includes(type)) {
      const approx = v.pron_approx.trim();
      const ipa = v.pron_ipa.trim();
      const notes = v.pron_notes.trim();
      const syllables = v.pron_syl.split('-').map((x) => x.trim()).filter(Boolean);
      const stress = Number.parseInt(v.pron_stress, 10);
      Object.assign(fields, {
        pronunciation_approx_es: approx || undefined, pronunciation_ipa: ipa || undefined, pronunciation_notes: notes || undefined,
        syllable_breakdown: syllables.length ? syllables : undefined,
        stressed_syllable: syllables.length && Number.isInteger(stress) ? stress : undefined,
        pronunciation_language: approx ? 'es' : undefined,
        pronunciation_available: approx || ipa || notes || syllables.length ? true : undefined,
      });
    }

    try {
      const saved = editing
        ? await updateItem(db, id, fields)
        : await createItem(db, fields);
      toast(editing ? 'Cambios guardados.' : 'Elemento añadido.');
      go(`/biblioteca/item/${encodeURIComponent(saved.id)}`);
    } catch (e) {
      err.replaceChildren(h('div', { class: 'card bad' }, e instanceof ValidationError
        ? e.errors.map((x) => h('div', {}, `${x.path.replace(/^item\.?/, '') || 'campo'}: ${x.message}`)) : e.message));
    }
  });

  root.append(pageHead(editing ? 'Editar' : 'Nuevo elemento', { back: editing ? `#/biblioteca/item/${encodeURIComponent(id)}` : '#/biblioteca' }), form);
}
