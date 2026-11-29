// "Importar aprendizaje": archivo o texto → validar → vista previa → confirmar → informe.
import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { pageHead, TYPE_LABELS } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/dialog.js';
import { saveFile, copyText } from '../ui/download.js';
import { LIMITS } from '../data/schema.js';
import * as imp from '../services/importer.js';
import * as exp from '../services/exporter.js';
import * as inbox from '../services/inbox.js';
import { recordBackup } from '../services/backups.js';
import { applyImportedSettings, exportableSettings } from '../services/settings.js';
import { applyTheme } from '../ui/theme.js';

const ACTION_LABELS = {
  add: 'Añadir', skip: 'Omitir', keep: 'Conservar el mío', replace: 'Reemplazar por el importado', both: 'Conservar ambos',
};
const STATUS_TEXT = {
  new: 'Nuevos', same: 'Sin cambios (ya los tienes)', conflict: 'Conflictos (mismo id, distinto contenido)',
  'possible-duplicate': 'Posibles duplicados', 'duplicate-in-file': 'Repetidos dentro del archivo', invalid: 'No válidos',
};

export default async function importar(root) {
  const { db } = ctx;
  let source = { text: '', filename: '' };
  let plan = null;
  let mode = 'merge';
  let allowBadChecksum = false;

  const textarea = h('textarea', {
    placeholder: 'Pega aquí el JSON de ChatGPT, o líneas como: kot = gato', 'aria-label': 'JSON a importar', spellcheck: false,
    oninput: () => { source = { text: textarea.value, filename: '' }; fileLabel.textContent = ''; },
  });
  const fileLabel = h('p', { class: 'muted small' });
  const fileInput = h('input', {
    type: 'file', accept: '.json,.csv,application/json,text/csv', 'aria-label': 'Seleccionar archivo',
    onchange: async () => {
      const file = fileInput.files[0];
      if (!file) return;
      if (file.size > LIMITS.maxFileBytes) return showError(`El archivo supera el límite de ${LIMITS.maxFileBytes / 1024 / 1024} MB.`);
      source = { text: await file.text(), filename: file.name };
      textarea.value = '';
      fileLabel.textContent = `Archivo cargado: ${file.name}`;
      analyze();
    },
  });
  const out = h('div');
  const showError = (msg) => clear(out).append(h('div', { class: 'card bad', role: 'alert' }, msg));

  async function analyze() {
    plan = null;
    mode = 'merge';
    allowBadChecksum = false;
    try {
      plan = await imp.analyzeImport(db, source.text, { filename: source.filename });
    } catch (err) {
      return showError(err.message);
    }
    renderPlan();
  }

  function pending() {
    const todo = { add: 0, replace: 0, both: 0 };
    for (const e of plan.entries) {
      if (!e.selected) continue;
      if (e.action in todo && imp.allowedActions(e.status).includes(e.action)) todo[e.action] += 1;
    }
    return todo;
  }

  function renderPlan() {
    clear(out);
    if (plan.blocked) {
      return out.append(h('div', { class: 'card bad' }, h('h2', {}, 'No se puede importar'),
        h('ul', { class: 'err-list' }, plan.fatalErrors.slice(0, 10).map((e) => h('li', {}, `${e.path}: ${e.message}`)))));
    }
    const c = plan.counts;
    out.append(h('div', { class: 'card' },
      h('h2', {}, 'Vista previa'),
      h('p', { class: 'muted small' }, `Archivo con ${plan.entries.length} elementos`
        + (plan.extras.reviews.length || plan.extras.mistakes.length || plan.extras.sessions.length || plan.extras.journal.length
          ? ` · ${plan.extras.reviews.length} repasos · ${plan.extras.mistakes.length} errores · ${plan.extras.sessions.length} sesiones · ${plan.extras.journal.length} entradas de diario` : '') + '.'),
      plan.migration.applied.length ? h('p', { class: 'small' }, `Formato antiguo migrado automáticamente (${plan.migration.applied.join(', ')}).`) : null,
      h('ul', { class: 'list' }, Object.entries(STATUS_TEXT).filter(([k]) => c[k]).map(([k, label]) =>
        h('li', { class: 'row', style: 'min-height:44px' }, h('span', { class: 'grow' }, label), h('span', { class: 'badge' }, String(c[k])))))));

    if (plan.checksum.present && plan.checksum.valid === false) {
      out.append(h('div', { class: 'card bad' }, h('strong', {}, 'La huella de integridad no coincide. '),
        'El archivo pudo dañarse o modificarse después de exportarlo.',
        h('label', { class: 'field' }, h('input', { type: 'checkbox', onchange: (e) => { allowBadChecksum = e.target.checked; } }), ' Entiendo el riesgo y quiero importarlo igualmente')));
    }
    const problems = [...plan.validation.errors, ...plan.csvWarnings.map((w) => ({ path: `fila ${w.row}`, message: w.message }))];
    if (problems.length || plan.validation.warnings.length) {
      out.append(h('details', { class: 'card' }, h('summary', {}, `${problems.length} problemas · ${plan.validation.warnings.length} advertencias`),
        h('ul', { class: 'err-list' }, [...problems.slice(0, 15), ...plan.validation.warnings.slice(0, 10)].map((e) => h('li', {}, `${e.path}: ${e.message}`)))));
    }

    // Modo
    out.append(h('div', { class: 'card' }, h('h3', {}, '¿Cómo importar?'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Modo de importación' },
        [['merge', 'Añadir a mi biblioteca'], ['replace', 'Restaurar (reemplazar todo)']].map(([v, l]) =>
          h('button', { type: 'button', 'aria-pressed': String(mode === v), onclick: () => { mode = v; renderPlan(); } }, l))),
      mode === 'replace' ? h('p', { class: 'small', style: 'color:var(--bad)' }, 'Se borrará todo lo que tienes ahora y se sustituirá por el contenido del archivo. Antes se descargará un backup de tu estado actual.')
        : h('p', { class: 'small muted' }, 'No se borra ni se sobrescribe nada sin que tú lo elijas.')));

    if (mode === 'merge') renderMerge();

    add(out, h('div', { class: 'btn-row' },
      mode === 'merge' ? h('button', { class: 'btn btn-big btn-primary', onclick: sendToInbox }, 'Enviar a la bandeja') : null,
      h('button', { class: `btn btn-big ${mode === 'replace' ? 'btn-danger' : ''}`, onclick: confirmAndApply },
        mode === 'replace' ? 'Restaurar todo…' : 'Importar directamente…')),
    mode === 'merge' ? h('p', { class: 'small muted' }, 'La bandeja guarda el material para revisarlo y clasificarlo con calma; no cambia tu biblioteca hasta que apruebes cada elemento.') : null);
  }

  function renderMerge() {
    const cats = imp.previewCategories(plan);
    if (cats.length > 1 || (cats.length === 1)) {
      out.append(h('div', { class: 'card' }, h('h3', {}, 'Categorías a importar'),
        cats.map((cat) => h('label', { class: 'row', style: 'min-height:48px' },
          h('input', { type: 'checkbox', checked: plan.entries.filter((e) => e.category === cat.name).some((e) => e.selected), onchange: (e) => { imp.setCategorySelected(plan, cat.name, e.target.checked); } }),
          h('span', { class: 'grow' }, cat.name), h('span', { class: 'badge' }, String(cat.count))))));
    }
    for (const [status, title] of [['conflict', 'Conflictos'], ['possible-duplicate', 'Posibles duplicados']]) {
      const entries = plan.entries.filter((e) => e.status === status);
      if (!entries.length) continue;
      out.append(h('div', { class: 'card' }, h('h3', {}, title),
        h('p', { class: 'small muted' }, status === 'conflict' ? 'Ya tienes un elemento con el mismo id pero distinto contenido. Elige qué hacer en cada caso.' : 'Parecen el mismo contenido que algo que ya tienes, con otro id.'),
        entries.slice(0, 40).map((e) => h('div', { class: 'row', style: 'flex-wrap:wrap' },
          h('div', { class: 'grow' },
            h('div', { class: 'title' }, `${e.item.pl}${e.item.es ? ` — ${e.item.es}` : ''}`),
            h('div', { class: 'muted small' }, `Tuyo: ${e.existing.pl}${e.existing.es ? ` — ${e.existing.es}` : ''} (${TYPE_LABELS[e.existing.type]})`)),
          h('select', { 'aria-label': `Acción para ${e.item.pl}`, onchange: (ev) => imp.setAction(e, ev.target.value) },
            imp.allowedActions(status).map((a) => h('option', { value: a, selected: e.action === a }, ACTION_LABELS[a]))))),
        entries.length > 40 ? h('p', { class: 'small muted' }, `Y ${entries.length - 40} más con la acción por defecto.`) : null));
    }
  }

  async function sendToInbox() {
    try {
      const r = await inbox.addToInbox(db, plan);
      plan = null;
      textarea.value = '';
      clear(out).append(h('div', { class: 'card ok' }, h('h2', {}, 'Enviado a la bandeja'),
        h('p', {}, `${r.added} elementos por revisar` + (r.alreadyInInbox ? ` · ${r.alreadyInInbox} ya estaban en la bandeja` : '')
          + (r.skipped ? ` · ${r.skipped} omitidos (no válidos, ya los tienes o repetidos)` : '') + '.'),
        h('div', { class: 'btn-row' }, h('a', { class: 'btn btn-primary', href: '#/bandeja' }, 'Revisar bandeja'))));
    } catch (err) {
      showError(err.message);
    }
  }

  async function confirmAndApply() {
    try {
      if (mode === 'replace') {
        const ok = await confirmDialog({
          title: '¿Reemplazar TODO tu contenido?',
          message: `Se sustituirá tu biblioteca, repasos, errores y sesiones por el contenido del archivo (${plan.entries.length - plan.counts.invalid} elementos). Primero se descargará un backup de tu estado actual.`,
          confirmText: 'Sí, restaurar', danger: true,
        });
        if (!ok) return;
        const current = await exp.exportBackup(db, { settings: exportableSettings() });
        const filename = exp.exportFilename('backup-previo', 'json');
        const content = exp.serialize(current);
        const result = await saveFile(filename, content);
        if (result === 'cancelled') return toast('Restauración cancelada: guarda el backup previo para continuar.', { ms: 6000 });
        await recordBackup(db, { kind: 'previo', filename, size: content.length, counts: { items: current.items.length }, checksum: current.checksum ?? null });
        const report = await imp.restoreReplace(db, plan, { allowBadChecksum, applySettings: (s) => { applyImportedSettings(s); applyTheme(); } });
        return showReport(report, true);
      }
      const todo = pending();
      const total = todo.add + todo.replace + todo.both;
      if (!total) return toast('No hay nada nuevo que importar con la selección actual.', { ms: 5000 });
      const ok = await confirmDialog({
        title: '¿Importar?',
        message: `Se añadirán ${todo.add}, se reemplazarán ${todo.replace} y se guardarán como copia ${todo.both}. Lo demás se omite. Tus datos existentes no cambian salvo los reemplazos que elegiste.`,
        confirmText: 'Importar', danger: todo.replace > 0,
      });
      if (!ok) return;
      showReport(await imp.applyImport(db, plan, { allowBadChecksum }), false);
    } catch (err) {
      showError(err.message);
    }
  }

  function showReport(r, restored) {
    plan = null;
    textarea.value = '';
    clear(out).append(h('div', { class: 'card ok' },
      h('h2', {}, restored ? 'Restauración completada' : 'Importación completada'),
      h('ul', { class: 'list' }, [
        ['Añadidos', r.added], ['Reemplazados', r.replaced], ['Guardados como copia', r.keptBoth], ['Omitidos', r.skipped],
        ['No válidos', r.invalid], ['Repasos importados', r.reviewsAdded], ['Errores importados', r.mistakesAdded], ['Sesiones importadas', r.sessionsAdded],
        ['Entradas de diario', r.journalAdded], ['Versiones anteriores', r.changesAdded],
      ].filter(([, n]) => n).map(([l, n]) => h('li', { class: 'row', style: 'min-height:44px' }, h('span', { class: 'grow' }, l), h('span', { class: 'badge' }, String(n))))),
      h('div', { class: 'btn-row' }, h('a', { class: 'btn btn-primary', href: '#/biblioteca' }, 'Ver biblioteca'))));
  }

  async function copyPrompt() {
    try {
      const res = await fetch('docs/prompt-chatgpt.md');
      if (!res.ok) throw new Error('no disponible');
      const md = await res.text();
      const prompt = md.split('<!-- PROMPT -->')[1]?.split('<!-- /PROMPT -->')[0]?.trim() ?? md;
      toast(await copyText(prompt) ? 'Prompt copiado. Pégalo en ChatGPT.' : 'No se pudo copiar automáticamente.', { ms: 5000 });
    } catch {
      toast('No se pudo cargar el prompt. Está en docs/prompt-chatgpt.md.', { ms: 6000 });
    }
  }

  root.append(
    pageHead('Importar aprendizaje', { back: '#/ajustes' }),
    h('p', { class: 'muted' }, 'Importa JSON (formato Polski Lab), CSV o líneas «polaco = español». Antes de guardar nada verás una vista previa.'),
    h('a', { class: 'btn', href: '#/bandeja' }, 'Ir a la bandeja'),
    h('div', { class: 'card' },
      h('h3', {}, 'Desde un archivo'), fileInput, fileLabel,
      h('h3', {}, 'O pega el JSON'), textarea,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', onclick: () => {
          if (!source.text.trim() && textarea.value.trim()) source = { text: textarea.value, filename: '' };
          analyze();
        } }, 'Validar y ver vista previa'),
        h('button', { class: 'btn', onclick: copyPrompt }, 'Copiar prompt para ChatGPT'))),
    out);
}
