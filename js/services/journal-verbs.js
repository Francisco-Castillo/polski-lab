// Banco de verbos del diario: qué verbos de la biblioteca se pueden consultar al escribir y cómo se
// describen. Sin DOM. No genera formas: solo muestra las que están en los datos del verbo.
import { VERB_PERSONS } from '../data/schema.js';
import { formRows } from './verbs.js';
import { normalizeLoose } from './text.js';

export const VERB_PACK_URL = 'docs/packs/verbos-diario-a1.json';
export const VERB_PACK_FILE = 'verbos-diario-a1.json';

export const PERSON_LABELS = {
  ja: 'Ja', ty: 'Ty', on_ona_ono: 'On/Ona/Ono', my: 'My', wy: 'Wy', oni_one: 'Oni/One',
};
const ASPECT_LABELS = { imperfective: 'imperfectivo', perfective: 'perfectivo' };

/**
 * Verbos de la biblioteca con presente: [{ item, rows: [{ person, label, text }] }], por orden alfabético
 * polaco. Un verbo sin formas de presente (p. ej. uno solo perfectivo) no entra en el banco.
 */
export function bankVerbs(items) {
  return items
    .filter((i) => i.type === 'verb' && i.data?.conjugation?.present)
    .map((item) => ({
      item,
      rows: formRows(item.data.conjugation.present, VERB_PERSONS)
        .filter((r) => r.key === null)
        .map((r) => ({ person: r.person, label: PERSON_LABELS[r.person] ?? r.person, text: r.text })),
    }))
    .filter((v) => v.rows.length)
    .sort((a, b) => a.item.pl.localeCompare(b.item.pl, 'pl'));
}

/** Filtra por polaco o español, sin diferenciar mayúsculas ni diacríticos. */
export function searchVerbs(verbs, query) {
  const q = normalizeLoose(query ?? '');
  if (!q) return verbs;
  return verbs.filter((v) => [v.item.pl, v.item.es].some((t) => t && normalizeLoose(t).includes(q)));
}

/** «imperfectivo · irregular · grupo -ować», solo con lo que el verbo declara (aspecto y etiquetas). */
export function verbTypeLabel(item) {
  const tags = item.tags ?? [];
  return [
    ASPECT_LABELS[item.data?.aspect],
    tags.includes('irregular') ? 'irregular' : null,
    ...tags.filter((t) => /^-\S+$/.test(t)).map((t) => `grupo ${t}`),
  ].filter(Boolean).join(' · ');
}
