import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { saveFile } from '../ui/download.js';
import * as exp from '../services/exporter.js';
import { exportableSettings, saveSettings } from '../services/settings.js';
import { listCategories } from '../services/items.js';
import { recordBackup } from '../services/backups.js';
import { inboxCount } from '../services/inbox.js';

export default async function exportar(root) {
  const { db } = ctx;
  const [categories, pendingInbox] = await Promise.all([listCategories(db), inboxCount(db)]);

  async function run(label, build, { ext = 'json', mime = 'application/json', backup = false } = {}) {
    try {
      const data = await build();
      const content = typeof data === 'string' ? data : exp.serialize(data);
      const filename = exp.exportFilename(label, ext);
      const outcome = await saveFile(filename, content, mime);
      if (outcome === 'cancelled') return;
      if (backup) {
        saveSettings({ lastBackupAt: new Date().toISOString() });
        await recordBackup(db, { kind: 'completo', filename, size: content.length, counts: {
          items: data.items.length, reviews: data.reviews.length, mistakes: data.mistakes.length, sessions: data.sessions.length,
          journal: data.journal.length, changes: data.changes.length }, checksum: data.checksum ?? null });
      }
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
      h('p', { class: 'small muted' }, 'Biblioteca, repasos, errores, sesiones, diario, versiones anteriores y ajustes. Sirve para restaurar tu aprendizaje en otro dispositivo.'),
      pendingInbox ? h('p', { class: 'small', style: 'color:var(--warn, inherit)' }, `Ojo: la bandeja tiene ${pendingInbox} elementos sin revisar que NO se incluyen en el backup. Apruébalos en la bandeja si quieres que queden respaldados.`) : null,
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
      h('h2', {}, 'Informe de aprendizaje'),
      h('p', { class: 'small muted' }, 'Resumen de tu estudio (Markdown, JSON y texto para ChatGPT). No es un backup y no se puede restaurar.'),
      h('a', { class: 'btn', href: '#/informe' }, 'Abrir informe')),
    h('div', { class: 'card' },
      h('h2', {}, 'Diario personal'),
      h('p', { class: 'small muted' }, 'Tus entradas con su versión corregida y explicaciones. JSON para importar en otra biblioteca; Markdown para leer o compartir (los datos personales salen del dispositivo solo si tú los compartes).'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => run('diario', () => exp.exportJournal(db)) }, 'Diario (JSON)'),
        h('button', { class: 'btn', onclick: () => run('diario', () => exp.exportJournalMarkdown(db), { ext: 'md', mime: 'text/markdown' }) }, 'Diario (Markdown)'))),
    h('div', { class: 'card' },
      h('h2', {}, 'Otros formatos'),
      h('p', { class: 'small muted' }, 'CSV: vocabulario y frases, sin conjugaciones ni historial. Markdown: apuntes y gramática, solo lectura.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => run('vocabulario-frases', () => exp.exportCsv(db), { ext: 'csv', mime: 'text/csv' }) }, 'CSV (vocabulario y frases)'),
        h('button', { class: 'btn', onclick: () => run('apuntes', () => exp.exportMarkdown(db), { ext: 'md', mime: 'text/markdown' }) }, 'Markdown (apuntes)'))));
}
