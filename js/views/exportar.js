import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { saveFile } from '../ui/download.js';
import * as exp from '../services/exporter.js';
import { exportableSettings, saveSettings } from '../services/settings.js';
import { listCategories } from '../services/items.js';

export default async function exportar(root) {
  const { db } = ctx;
  const categories = await listCategories(db);

  async function run(label, build, { ext = 'json', mime = 'application/json', backup = false } = {}) {
    try {
      const data = await build();
      const content = typeof data === 'string' ? data : exp.serialize(data);
      const filename = exp.exportFilename(label, ext);
      const outcome = await saveFile(filename, content, mime);
      if (outcome === 'cancelled') return;
      if (backup) saveSettings({ lastBackupAt: new Date().toISOString() });
      toast(outcome === 'shared' ? 'Archivo compartido.' : `Descargado: ${filename}`, { ms: 5000 });
    } catch (err) {
      toast(`No se pudo exportar: ${err.message}`, { ms: 7000 });
    }
  }
  const catSelect = h('select', { 'aria-label': 'Categoría a exportar' }, categories.map((c) => h('option', { value: c }, c)));

  root.append(
    pageHead('Exportar', { back: '#/ajustes' }),
    h('p', { class: 'muted' }, 'Tus datos te pertenecen. Estos archivos JSON se pueden volver a importar en Polski Lab o usarse en otras herramientas.'),
    h('div', { class: 'card' },
      h('h2', {}, 'Backup completo'),
      h('p', { class: 'small muted' }, 'Biblioteca, repasos, errores, sesiones y ajustes. Sirve para restaurar tu aprendizaje en otro dispositivo.'),
      h('button', { class: 'btn btn-primary btn-block btn-big', onclick: () => run('backup', () => exp.exportBackup(db, { settings: exportableSettings() }), { backup: true }) }, 'Generar backup completo')),
    h('div', { class: 'card' },
      h('h2', {}, 'Biblioteca'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => run('biblioteca', () => exp.exportLibrary(db)) }, 'Toda la biblioteca'),
        h('button', { class: 'btn', onclick: () => run('vocabulario', () => exp.exportItems(db, { types: ['word'] })) }, 'Vocabulario'),
        h('button', { class: 'btn', onclick: () => run('frases', () => exp.exportItems(db, { types: ['phrase'] })) }, 'Frases'),
        h('button', { class: 'btn', onclick: () => run('gramatica', () => exp.exportItems(db, { types: ['grammar'] })) }, 'Gramática'),
        h('button', { class: 'btn', onclick: () => run('verbos', () => exp.exportItems(db, { types: ['verb'] })) }, 'Verbos'),
        h('button', { class: 'btn', onclick: () => run('ejercicios', () => exp.exportItems(db, { types: ['exercise'] })) }, 'Ejercicios')),
      categories.length ? h('div', { class: 'btn-row' }, catSelect,
        h('button', { class: 'btn', onclick: () => run(`categoria-${catSelect.value}`.replace(/[^\w-]+/g, '_'), () => exp.exportItems(db, { category: catSelect.value })) }, 'Exportar categoría')) : null),
    h('div', { class: 'card' },
      h('h2', {}, 'Aprendizaje'),
      h('p', { class: 'small muted' }, 'Complementos de una biblioteca con los mismos elementos. Para respaldar todo junto usa el backup completo.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => run('errores', () => exp.exportMistakes(db)) }, 'Errores'),
        h('button', { class: 'btn', onclick: () => run('progreso', () => exp.exportProgress(db)) }, 'Progreso e historial'))),
    h('div', { class: 'card' },
      h('h2', {}, 'Otros formatos'),
      h('p', { class: 'small muted' }, 'CSV: vocabulario y frases, sin conjugaciones ni historial. Markdown: apuntes y gramática, solo lectura.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => run('vocabulario-frases', () => exp.exportCsv(db), { ext: 'csv', mime: 'text/csv' }) }, 'CSV (vocabulario y frases)'),
        h('button', { class: 'btn', onclick: () => run('apuntes', () => exp.exportMarkdown(db), { ext: 'md', mime: 'text/markdown' }) }, 'Markdown (apuntes)'))));
}
