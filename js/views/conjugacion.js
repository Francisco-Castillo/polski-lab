// Conjugación de verbos: lista de verbos de la biblioteca y ficha con tabla de presente, pasado y
// comparación. Solo muestra los datos de la biblioteca (type "verb"); no inventa formas.
import { ctx } from '../app.js';
import { h, add, icon } from '../ui/dom.js';
import { toast } from '../ui/dialog.js';
import { go } from '../router.js';
import { startSession } from '../services/session.js';
import { pageHead, vocabCard, pronunciationCard, speakButton, emptyState, masteryDots } from '../ui/components.js';
import { masteryOf } from '../services/mastery.js';
import { normalizeLoose } from '../services/text.js';
import { VERB_PERSONS } from '../data/schema.js';
import { FORM_KEY_LABELS, tensesOf, conjugationTable, mergedColumns, findAspectPair, groupVerbs } from '../services/verbs.js';
import { conjugationEvents, conjugationStats, weakTargets } from '../services/conjugation.js';

const TENSE_LABELS = { present: 'Presente', past: 'Pasado', future: 'Futuro', imperative: 'Imperativo' };
const ASPECT_LABELS = { imperfective: 'Imperfectivo', perfective: 'Perfectivo' };
const ASPECT_CLASS = { imperfective: 'asp-imp', perfective: 'asp-per' };
const PERSON_LABELS = {
  ja: 'ja (yo)', ty: 'ty (tú)', on_ona_ono: 'on/ona/ono (él/ella)', my: 'my (nosotros)', wy: 'wy (vosotros)', oni_one: 'oni/one (ellos/ellas)',
};

export default async function conjugacion(root, { params }) {
  if (params[0]) return ficha(root, params[0]);
  return lista(root);
}

async function lista(root) {
  const { db } = ctx;
  const [items, reviews, sessions, mistakes] = await Promise.all(['items', 'reviews', 'sessions', 'mistakes'].map((st) => db.getAll(st)));
  const reviewOf = new Map(reviews.map((r) => [r.itemId, r]));
  const verbs = items.filter((i) => i.type === 'verb');
  // Un par imperfectivo/perfectivo es una sola entrada: al abrirla se ven los dos y se practican juntos.
  const groups = groupVerbs(verbs);
  const byPl = (a, b) => a.primary.pl.localeCompare(b.primary.pl, 'pl');
  const ORDERS = { az: ['A → Z', byPl], za: ['Z → A', (a, b) => byPl(b, a)] };
  const order = h('select', { 'aria-label': 'Ordenar verbos', onchange: () => paint() },
    Object.entries(ORDERS).map(([k, [label]]) => h('option', { value: k }, label)));
  const list = h('ul', { class: 'list' });
  const count = h('p', { class: 'muted small' });
  const search = h('input', {
    type: 'search', placeholder: 'Buscar verbo', 'aria-label': 'Buscar verbo', autocapitalize: 'off',
    oninput: () => paint(),
  });
  const aspectBadge = (v) => (ASPECT_LABELS[v.data?.aspect] ? h('span', { class: `badge ${ASPECT_CLASS[v.data.aspect]}` }, ASPECT_LABELS[v.data.aspect]) : null);

  function paint() {
    const q = normalizeLoose(search.value);
    const shown = groups.filter((g) => !q || g.members.some((v) => [v.pl, v.es].some((t) => t && normalizeLoose(t).includes(q)))).sort(ORDERS[order.value][1]);
    count.textContent = `${shown.reduce((n, g) => n + g.members.length, 0)} de ${verbs.length} verbos`;
    list.replaceChildren(...shown.map((g) => h('li', {}, h('a', { class: 'row', href: `#/conjugacion/${encodeURIComponent(g.primary.id)}` },
      h('div', { class: 'grow' },
        h('div', { class: 'title pl', lang: 'pl' }, g.members.map((v, n) => [n ? h('span', { class: 'muted' }, ' · ') : null, v.pl])),
        h('div', { class: 'muted small' }, g.members.map((v) => v.es).filter(Boolean).join(' · '))),
      h('div', { class: 'badges' }, g.members.map(aspectBadge)),
      g.members.every((v) => !tensesOf(v.data?.conjugation).length) ? h('span', { class: 'badge' }, 'Sin tabla') : null,
      masteryDots(masteryOf(reviewOf.get(g.primary.id)).level)))));
  }

  add(root, pageHead('Conjugación de verbos', { back: '#/practicar' }));
  if (!verbs.length) {
    return root.append(emptyState('Aún no tienes verbos. Importa un catálogo de verbos (JSON) para ver sus conjugaciones.',
      h('a', { class: 'btn btn-cta', href: '#/importar' }, 'Importar')));
  }
  const rapida = async () => {
    try {
      const session = await startSession(ctx.db, 'conjugation', { quick: true });
      if (session) return go(`/sesion/${encodeURIComponent(session.id)}`);
      toast('Ningún verbo tiene tabla de conjugación para practicar.', { ms: 5000 });
    } catch (err) { toast(err.message, { ms: 6000 }); }
  };
  add(root, h('p', { class: 'muted' }, 'Presente, pasado y variantes de género de los verbos de tu biblioteca.'),
    h('button', { class: 'btn btn-block', type: 'button', onclick: rapida }, icon('bolt', 20), ' Ronda rápida de 5'),
    puntosDebiles(conjugationStats(conjugationEvents(sessions)), weakTargets(mistakes, new Map(items.map((i) => [i.id, i])))),
    h('div', { class: 'conj-tools' }, search, order), count, list);
  paint();
}

/** Aciertos por persona y por tiempo, y errores pendientes con su tiempo y persona. Solo datos reales. */
function puntosDebiles(stats, targets) {
  if (!stats.total && !targets.length) return null;
  const rows = (title, { rows, weakest }, labelOf) => (rows.length ? [h('h3', {}, title),
    h('dl', { class: 'card kv' }, rows.map((r) => [
      h('dt', {}, labelOf(r.key)),
      h('dd', {}, `${r.right} de ${r.total} correctas `,
        r.key === weakest ? h('span', { class: 'badge' }, 'Para reforzar') : null,
        r.rated ? null : h('span', { class: 'muted small' }, '(poca práctica: aún sin valorar)'))]))] : null);
  const practicar = async () => {
    try {
      const session = await startSession(ctx.db, 'conjugation', { weak: true });
      if (session) return go(`/sesion/${encodeURIComponent(session.id)}`);
      toast('No hay errores de conjugación con tiempo y persona por repasar.', { ms: 5000 });
    } catch (err) { toast(err.message, { ms: 6000 }); }
  };
  return h('section', {}, h('h2', {}, 'Tus puntos débiles'),
    rows('Por persona', stats.persons, (k) => PERSON_LABELS[k] ?? k),
    rows('Por tiempo', stats.tenses, (k) => TENSE_LABELS[k] ?? k),
    targets.length ? [h('h3', {}, 'Errores por repasar'),
      h('ul', { class: 'list' }, targets.slice(0, 5).map((t) => h('li', {}, h('a', { class: 'row', href: `#/conjugacion/${encodeURIComponent(t.item.id)}` },
        h('div', { class: 'grow' }, h('span', { class: 'pl', lang: 'pl' }, t.item.pl), ` · ${PERSON_LABELS[t.person] ?? t.person}, ${(TENSE_LABELS[t.tense] ?? t.tense).toLowerCase()}`),
        t.count > 1 ? h('span', { class: 'badge' }, `${t.count} veces`) : null)))),
      h('button', { class: 'btn btn-cta btn-block', onclick: practicar }, 'Practicar mis errores de conjugación')] : null);
}

/** Texto de una celda: una línea por forma, con la etiqueta de género cuando hay variantes. */
function cell(forms, { speak, tint = '' }) {
  return h('td', { class: `pl ${tint}`.trim(), lang: 'pl' }, forms.map(({ key, text }) => h('div', { class: 'form-line' },
    h('span', { class: 'form-text' }, key ? h('span', { class: 'muted small' }, `${FORM_KEY_LABELS[key] ?? key}: `) : null, text),
    speak ? speakButton(text) : null)));
}

function tabla(conjugation, tenses, { speak, labels = TENSE_LABELS, aspects = {} }) {
  const tint = (t) => ASPECT_CLASS[aspects[t]] ?? '';
  const { rows } = conjugationTable(conjugation, VERB_PERSONS, tenses);
  return h('div', { class: 'card conj-wrap' }, h('table', { class: 'conj' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Persona'), tenses.map((t) => h('th', { scope: 'col', class: tint(t) }, labels[t] ?? t)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row', class: 'muted' }, PERSON_LABELS[r.person] ?? r.person),
      tenses.map((t) => (r.cells[t] ? cell(r.cells[t], { speak, tint: tint(t) }) : h('td', { class: `muted ${tint(t)}` }, '—'))))))));
}

const ASPECT_ADJ = { imperfective: 'imperfectivo', perfective: 'perfectivo' };

async function ficha(root, id) {
  const { db } = ctx;
  const item = await db.get('items', id);
  add(root, pageHead('Conjugación', { back: '#/conjugacion' }));
  if (!item || item.type !== 'verb') return root.append(emptyState('Ese verbo no existe en tu biblioteca.'));

  const d = item.data ?? {};
  const review = await db.get('reviews', id);
  const pair = d.aspectPair;
  // El par se busca en los dos sentidos: la ficha es la misma partiendo del imperfectivo o del perfectivo.
  const verbs = (await db.getAll('items')).filter((i) => i.type === 'verb');
  const pairItem = findAspectPair(item, verbs);
  // Enlace del «Par aspectual»: el par fundido o, si es del mismo aspecto (jeździć → jechać), el que declara el verbo.
  const declared = pair ?? pairItem?.data?.aspectPair;
  const linked = pairItem ?? verbs.find((i) => i.id === pair?.itemId);
  const { conjugation, tenses, labels, notes, aspects, hasPair } = mergedColumns(item, pairItem, TENSE_LABELS, ASPECT_ADJ);

  add(root, vocabCard(item, { mastery: masteryOf(review) }),
    d.aspect ? h('p', {}, h('strong', {}, ASPECT_LABELS[d.aspect] ?? d.aspect),
      declared ? [' · Par aspectual: ', linked ? h('a', { href: `#/conjugacion/${encodeURIComponent(linked.id)}`, class: 'pl', lang: 'pl' }, linked.pl) : h('span', { class: 'pl', lang: 'pl' }, declared.pl),
        declared.note ? ` (${declared.note})` : ''] : ' · Sin par aspectual registrado') : null,
    item.explanation ? h('div', { class: 'card' }, item.explanation) : null,
    pronunciationCard(item));

  if (!tenses.length) {
    add(root, emptyState('Este verbo aún no tiene tabla de conjugación.', h('a', { class: 'btn', href: `#/biblioteca/editar/${encodeURIComponent(id)}` }, 'Editar')));
  } else {
    const views = [...(tenses.length > 1 ? [['compare', 'Comparar']] : []), ...tenses.map((t) => [t, labels[t] ?? t])];
    let current = views[0][0];
    const body = h('div');
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tiempo verbal' });
    const paint = () => {
      seg.replaceChildren(...views.map(([key, label]) => h('button', { type: 'button', 'aria-pressed': String(key === current), onclick: () => { current = key; paint(); } }, label)));
      const shown = current === 'compare' ? tenses : [current];
      body.replaceChildren(tabla(conjugation, shown, { speak: current !== 'compare', labels, aspects }),
        ...shown.filter((t) => notes[t]).map((t) => h('p', { class: 'small muted' }, `${labels[t] ?? t}: ${notes[t]}`)));
    };
    paint();
    // Con un solo tiempo no hay nada que elegir: se muestra la tabla sin selector.
    add(root, h('h3', {}, 'Tabla'),
      hasPair ? h('p', { class: 'aspect-legend' }, [item, pairItem].sort((a) => (a.data?.aspect === 'imperfective' ? -1 : 1)).map((v) => h('span', { class: `badge ${ASPECT_CLASS[v.data?.aspect] ?? ''}` }, `${ASPECT_LABELS[v.data?.aspect] ?? 'Verbo'}: `, h('span', { class: 'pl', lang: 'pl' }, v.pl)))) : null,
      views.length > 1 ? seg : null, body);
  }

  if (tenses.length) {
    const personSel = h('select', { 'aria-label': 'Persona a practicar' },
      h('option', { value: '' }, 'Todas las personas'), VERB_PERSONS.map((p) => h('option', { value: p }, PERSON_LABELS[p])));
    // Los tiempos del verbo y, si hay par en la biblioteca, también los del par (un perfectivo no tiene presente).
    const tenseSel = h('select', { 'aria-label': 'Tiempo a practicar' },
      h('option', { value: '' }, 'Todos los tiempos'), tenses.map((t) => h('option', { value: t }, labels[t] ?? t)));
    const practicar = (withPair) => async () => {
      try {
        // «futuro:par» practica el verbo del par; con «ambos aspectos» basta el tiempo, sea de quien sea.
        const [tense, ofPair] = tenseSel.value.split(':');
        const target = ofPair && !withPair ? pairItem.id : id;
        const session = await startSession(db, 'conjugation', { itemId: target, person: personSel.value || undefined, tense: tense || undefined, withPair });
        if (session) return go(`/sesion/${encodeURIComponent(session.id)}`);
        toast('No hay formas para practicar con esa persona y ese tiempo.', { ms: 5000 });
      } catch (err) { toast(err.message, { ms: 6000 }); }
    };
    // «Ambos aspectos» solo si el par está en la biblioteca y tiene formas conjugadas.
    const canPair = Boolean(pairItem && tensesOf(pairItem.data?.conjugation).length);
    add(root, h('h3', {}, 'Practicar'), h('div', { class: 'card' },
      h('label', {}, 'Persona', personSel),
      h('label', {}, 'Tiempo', tenseSel),
      h('button', { class: 'btn btn-cta btn-block', onclick: practicar(false) }, 'Practicar'),
      canPair ? h('button', { class: 'btn btn-block', onclick: practicar(true) }, `Practicar con su par (${pairItem.pl})`) : null));
  }

  if (item.examples?.length) {
    add(root, h('h3', {}, 'Ejemplos'), h('div', { class: 'card' }, item.examples.map((x) => h('div', { class: 'example' },
      h('div', { class: 'grow' }, h('div', { class: 'pl', lang: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null,
        x.pronunciation_approx_es ? h('div', { class: 'small' }, `≈ ${x.pronunciation_approx_es}`) : null), speakButton(x.pl)))));
  }
  add(root, h('div', { class: 'btn-row' }, h('a', { class: 'btn', href: `#/biblioteca/item/${encodeURIComponent(id)}` }, 'Abrir en la biblioteca')));
}
