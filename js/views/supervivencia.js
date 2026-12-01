// Modo supervivencia: situaciones cotidianas en Polonia (categorías → situaciones → detalle y práctica).
// El contenido llega en paquetes importables (por la bandeja); aquí no hay textos polacos escritos en el código.
import { ctx } from '../app.js';
import { h, add, icon } from '../ui/dom.js';
import { pageHead, speakButton, emptyState } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { go } from '../router.js';
import { updateItem } from '../services/items.js';
import { analyzeImport } from '../services/importer.js';
import { addToInbox } from '../services/inbox.js';
import { startSituationSession, startDialogueSession } from '../services/session.js';
import { groupSituations, resolveSituation, situationSteps, dialogueSpeakers, isDraft, titleEs, DRAFT_TAG } from '../services/survival.js';

const PACK_URL = 'docs/packs/supervivencia-a1.json';

export default async function supervivencia(root, { params, path }) {
  if (path.startsWith('/supervivencia/c/')) return categoria(root, params[0]);
  if (path.startsWith('/supervivencia/s/')) return situacion(root, params[0]);
  return inicio(root);
}

const levelBadge = (s) => (s.level ? h('span', { class: 'badge' }, s.level) : null);
const draftBadge = (s) => (isDraft(s) ? h('span', { class: 'badge' }, 'Borrador') : null);

async function inicio(root) {
  const { db } = ctx;
  const groups = groupSituations(await db.getAll('items'));
  const total = groups.reduce((n, g) => n + g.situations.length, 0);
  add(root, pageHead('Supervivencia en Polonia', { back: '#/practicar' }),
    h('p', { class: 'muted' }, 'Frases y diálogos para el día a día: compras, transporte, restaurante, farmacia, vivienda y más.'),
    h('ul', { class: 'list' }, groups.map((g) => h('li', {}, h('a', { class: 'row', href: `#/supervivencia/c/${encodeURIComponent(g.category)}` },
      h('div', { class: 'grow' }, h('div', { class: 'title' }, g.category)),
      h('span', { class: 'badge' }, `${g.situations.length} ${g.situations.length === 1 ? 'situación' : 'situaciones'}`))))),
    h('div', { class: 'card' }, h('h2', {}, total ? 'Más situaciones' : 'Aún no tienes situaciones'),
      h('p', { class: 'muted small' }, 'Incluimos un paquete de ejemplo de nivel A1. Es un borrador redactado sin revisión por una fuente fiable: contrástalo antes de fiarte (por ejemplo con tu profesor o con PolyChat). Va a la bandeja para que apruebes lo que quieras.'),
      h('button', { class: 'btn btn-cta', onclick: cargarPaquete }, 'Enviar el paquete de ejemplo a la bandeja'),
      h('p', { class: 'muted small' }, 'También puedes importar tus propios paquetes: situaciones con categoría igual a una de la lista (ver DATA_FORMAT.md).')));

  async function cargarPaquete() {
    try {
      const res = await fetch(PACK_URL);
      if (!res.ok) throw new Error('El paquete no está disponible (¿sin conexión por primera vez?).');
      const plan = await analyzeImport(db, await res.text(), { filename: 'supervivencia-a1.json' });
      const r = await addToInbox(db, plan);
      toast(r.added ? `${r.added} elementos enviados a la bandeja.` : 'No hay nada nuevo: ya lo tienes o ya está en la bandeja.', { ms: 6000 });
      if (r.added) go('/bandeja');
    } catch (err) { toast(err.message, { ms: 7000 }); }
  }
}

async function categoria(root, name) {
  const group = groupSituations(await ctx.db.getAll('items')).find((g) => g.category === name);
  add(root, pageHead(name, { back: '#/supervivencia' }));
  if (!group?.situations.length) return add(root, emptyState('Todavía no hay situaciones en esta categoría.', h('a', { class: 'btn', href: '#/supervivencia' }, 'Volver')));
  add(root, h('ul', { class: 'list' }, group.situations.map((s) => h('li', {}, h('a', { class: 'row', href: `#/supervivencia/s/${encodeURIComponent(s.id)}` },
    h('div', { class: 'grow' }, h('div', { class: 'title' }, s.pl), h('div', { class: 'muted small' }, titleEs(s))), levelBadge(s), draftBadge(s))))));
}

async function situacion(root, id) {
  const { db } = ctx;
  const items = await db.getAll('items');
  const s = items.find((i) => i.id === id && i.type === 'situation');
  if (!s) return add(root, pageHead('No encontrada', { back: '#/supervivencia' }), h('p', {}, 'Esta situación ya no existe.'));
  const d = s.data ?? {};
  const res = resolveSituation(s, items);
  const steps = situationSteps(s, items).length;

  add(root, pageHead(s.pl, { back: `#/supervivencia/c/${encodeURIComponent(s.category ?? '')}` }),
    titleEs(s) ? h('div', { class: 'sub' }, titleEs(s)) : null,
    h('div', { class: 'chips' }, levelBadge(s)),
    isDraft(s) ? h('div', { class: 'banner' }, h('strong', {}, 'Borrador sin revisar. '),
      'Este contenido se redactó sin verificación por una fuente fiable y puede tener errores. Contrástalo antes de estudiarlo.',
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: marcarRevisado }, 'Ya lo revisé'))) : null,
    h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-cta btn-big', disabled: !steps, onclick: practicar }, steps ? `Practicar (${steps} pasos)` : 'Sin ejercicios aún')),
    d.context ? h('div', { class: 'card' }, h('h3', {}, 'Contexto'), d.context) : null,
    d.phrases?.length ? h('h3', {}, 'Expresiones frecuentes') : null,
    d.phrases?.length ? h('div', { class: 'card' }, d.phrases.map((p) => h('div', { class: 'example' },
      h('div', { class: 'grow' }, h('div', { class: 'pl' }, p.pl), p.es ? h('div', { class: 'muted small' }, p.es) : null,
        p.pronunciation_approx_es ? h('div', { class: 'small' }, `≈ ${p.pronunciation_approx_es}`) : null), speakButton(p.pl)))) : null,
    res.related.length ? h('h3', {}, 'Vocabulario relacionado') : null,
    res.related.length ? h('ul', { class: 'list' }, res.related.map((w) => h('li', { class: 'row' },
      h('a', { class: 'grow', href: `#/biblioteca/item/${encodeURIComponent(w.id)}` }, h('div', { class: 'title' }, w.pl), h('div', { class: 'muted small' }, w.es ?? '')),
      speakButton(w.pl)))) : null,
    res.relatedMissing.length || res.exercisesMissing.length ? h('p', { class: 'muted small' },
      `Faltan en tu biblioteca ${res.relatedMissing.length + res.exercisesMissing.length} elementos de esta situación (probablemente no aprobaste todo el paquete en la bandeja).`) : null,
    s.examples?.length ? h('h3', {}, 'Ejemplos') : null,
    s.examples?.length ? h('div', { class: 'card' }, s.examples.map((x) => h('div', { class: 'example' },
      h('div', { class: 'grow' }, h('div', { class: 'pl' }, x.pl), x.es ? h('div', { class: 'muted small' }, x.es) : null), speakButton(x.pl)))) : null,
    ...(d.dialogues ?? []).flatMap((dl, di) => [
      h('h3', {}, dl.title ? `Diálogo: ${dl.title}` : 'Diálogo'),
      dialogueSpeakers(dl).length >= 2 ? h('div', { class: 'btn-row' }, dialogueSpeakers(dl).map((who) =>
        h('button', { class: 'btn', type: 'button', onclick: () => practicarDialogo(di, who) }, icon('forward', 18), ` Practicar como ${who}`))) : null,
      h('div', { class: 'card' }, dl.lines.map((ln) => h('div', { class: 'dialogue-line' },
        h('span', { class: 'speaker' }, ln.speaker ?? ''),
        h('div', { class: 'grow' }, h('div', { class: 'pl' }, ln.pl), ln.es ? h('div', { class: 'muted small' }, ln.es) : null), speakButton(ln.pl)))),
    ]));

  async function practicar() {
    const session = await startSituationSession(db, id);
    if (session) go(`/sesion/${encodeURIComponent(session.id)}`);
    else toast('No hay nada para practicar en esta situación.');
  }

  async function practicarDialogo(index, role) {
    try {
      const session = await startDialogueSession(db, id, index, { role });
      if (session) go(`/sesion/${encodeURIComponent(session.id)}`);
      else toast('Este diálogo no tiene turnos para practicar.');
    } catch (err) { toast(err.message, { ms: 6000 }); }
  }

  async function marcarRevisado() {
    const ok = await confirmDialog({
      title: '¿Ya revisaste este contenido?',
      message: 'Se quitará la marca de borrador de esta situación. Hazlo solo si lo contrastaste con una fuente fiable. Sus palabras y ejercicios conservan su propia marca (puedes quitarla desde cada elemento).',
      confirmText: 'Sí, ya lo revisé',
    });
    if (!ok) return;
    try { await updateItem(db, id, { tags: (s.tags ?? []).filter((t) => t !== DRAFT_TAG) }); location.reload(); } catch (err) { toast(err.message, { ms: 6000 }); }
  }
}
