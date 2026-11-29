// Informe de aprendizaje portable: resumen para ChatGPT, Markdown y JSON. Nada sale del dispositivo
// salvo que la persona lo copie o lo comparta.
import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { saveFile, copyText } from '../ui/download.js';
import { getSettings } from '../services/settings.js';
import { exportFilename } from '../services/exporter.js';
import { buildReport, reportToContext, reportToMarkdown, reportToJson } from '../services/report.js';

export default async function informe(root) {
  const { db } = ctx;
  const [items, reviews, mistakes, sessions, journal] = await Promise.all(['items', 'reviews', 'mistakes', 'sessions', 'journal'].map((s) => db.getAll(s)));
  const report = buildReport({ items, reviews, mistakes, sessions, journal, settings: getSettings() });
  const context = reportToContext(report);
  const save = async (label, content, ext, mime) => {
    const name = exportFilename(label, ext);
    const r = await saveFile(name, content, mime);
    if (r !== 'cancelled') toast(r === 'shared' ? 'Archivo compartido.' : `Descargado: ${name}`, { ms: 5000 });
  };

  root.append(pageHead('Informe de aprendizaje', { back: '#/progreso' }),
    h('p', { class: 'muted' }, 'Un resumen de tu estudio para continuar las clases con ChatGPT (o con un profesor). Solo incluye datos reales de la app; el nivel es el que tú declaras en Ajustes y el texto del diario no se incluye.'),
    h('div', { class: 'card' }, h('h2', {}, 'Resumen para ChatGPT'),
      h('p', { class: 'muted small' }, 'Cópialo y pégalo al empezar una conversación nueva. Al pegarlo, esa información sale de tu dispositivo por decisión tuya: revísalo antes.'),
      h('textarea', { readOnly: true, rows: 14, 'aria-label': 'Resumen para ChatGPT' }, context),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', onclick: async () => toast(await copyText(context) ? 'Resumen copiado.' : 'No se pudo copiar automáticamente: selecciona el texto.', { ms: 5000 }) }, 'Copiar resumen'))),
    h('div', { class: 'card' }, h('h2', {}, 'Informe completo'),
      h('p', { class: 'muted small' }, 'Markdown para leer o compartir; JSON estructurado (formato «polski-lab-report», solo lectura: no se importa en la app).'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => save('informe', reportToMarkdown(report), 'md', 'text/markdown') }, 'Descargar Markdown'),
        h('button', { class: 'btn', onclick: () => save('informe', reportToJson(report), 'json', 'application/json') }, 'Descargar JSON'))),
    h('p', { class: 'muted small' }, `Nivel declarado: ${report.student.declaredLevel ?? 'no indicado'}. Puedes cambiarlo en Ajustes.`));
}
