import { ctx } from '../app.js';
import { h } from '../ui/dom.js';
import { pageHead } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { getSettings, saveSettings } from '../services/settings.js';
import { speechStatus, loadVoices, speak } from '../services/speech.js';
import { applyTheme } from '../ui/theme.js';
import { STORE_NAMES } from '../data/db.js';
import { getSwVersion, checkForUpdate } from '../pwa/update.js';

export default async function ajustes(root) {
  const { db } = ctx;
  const settings = getSettings();
  const counts = Object.fromEntries(await Promise.all(STORE_NAMES.filter((s) => s !== 'meta').map(async (s) => [s, await db.count(s)])));

  const themeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tema' });
  const paintTheme = () => themeSeg.replaceChildren(...[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(getSettings().theme === v), onclick: () => { saveSettings({ theme: v }); applyTheme(v); paintTheme(); } }, l)));
  paintTheme();

  const voiceBox = h('div', { class: 'card' }, h('h2', {}, 'Pronunciación'), h('p', { class: 'muted' }, 'Comprobando voces…'));
  speechStatus({ preferredURI: settings.voiceURI }).then(async (st) => {
    const polish = (await loadVoices()).filter((v) => /^pl/i.test(v.lang));
    voiceBox.replaceChildren(h('h2', {}, 'Pronunciación'),
      st.available ? h('p', {}, `Voz polaca disponible: ${st.voice.name}.`) : h('div', { class: 'card warn' }, st.message),
      polish.length > 1 ? h('label', { class: 'field' }, h('span', {}, 'Voz preferida'), h('select', {
        onchange: (e) => saveSettings({ voiceURI: e.target.value || null }),
      }, h('option', { value: '' }, 'Automática'), polish.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === settings.voiceURI }, v.name)))) : null,
      st.available ? h('button', { class: 'btn', onclick: () => speak('Cześć! Jak się masz?', { preferredURI: getSettings().voiceURI }).catch((e) => toast(e.message)) }, 'Probar voz') : null);
  });

  const storageBox = h('p', { class: 'muted small' }, '');
  navigator.storage?.persisted?.().then((p) => {
    storageBox.textContent = p ? 'Almacenamiento protegido: el navegador no borrará tus datos automáticamente.'
      : 'El navegador podría borrar los datos si no usas la app durante un tiempo. Instálala en la pantalla de inicio y haz backups.';
  });

  const versionLine = h('p', {}, 'Comprobando versión…');
  const updateStatus = h('p', { class: 'muted small', role: 'status' });
  const updateBtn = h('button', { class: 'btn btn-block', onclick: async () => {
    updateBtn.disabled = true;
    updateStatus.textContent = 'Buscando actualización…';
    try {
      const result = await checkForUpdate();
      const messages = {
        unsupported: 'Este navegador no admite actualizaciones automáticas.',
        offline: 'Sin conexión: no se pudo buscar. Inténtalo con Internet.',
        latest: 'Ya tienes la última versión.',
        pending: 'La descarga sigue en curso. Vuelve a intentarlo en unos segundos.',
      };
      if (result.status === 'available') {
        updateStatus.textContent = 'Hay una versión nueva. Al actualizar, la app se reiniciará (tus datos no se tocan).';
        updateBtn.textContent = 'Actualizar ahora';
        updateBtn.classList.add('btn-primary');
        updateBtn.onclick = () => { updateStatus.textContent = 'Actualizando…'; result.activate(); };
      } else {
        updateStatus.textContent = messages[result.status];
      }
    } catch (err) {
      updateStatus.textContent = `No se pudo buscar: ${err.message}`;
    } finally {
      updateBtn.disabled = false;
    }
  } }, 'Buscar actualización');
  getSwVersion().then((v) => {
    versionLine.textContent = v ? `Versión de la app: ${v}`
      : 'Versión: sin Service Worker activo (todavía no funciona sin conexión; recarga la app con Internet).';
  });

  root.append(
    pageHead('Ajustes', { back: '#/inicio' }),
    h('div', { class: 'card' }, h('h2', {}, 'Tus datos'),
      h('div', { class: 'btn-row' },
        h('a', { class: 'btn', href: '#/importar' }, 'Importar aprendizaje'),
        h('a', { class: 'btn', href: '#/exportar' }, 'Exportar / backup')),
      h('p', { class: 'muted small' }, `${counts.items} elementos · ${counts.reviews} repasos · ${counts.mistakes} errores · ${counts.sessions} sesiones`),
      storageBox),
    h('div', { class: 'card' }, h('h2', {}, 'Apariencia'), themeSeg),
    h('div', { class: 'card' }, h('h2', {}, 'Sesión de estudio'),
      h('label', { class: 'field' }, h('span', {}, 'Elementos nuevos opcionales por sesión'),
        h('select', { onchange: (e) => saveSettings({ newItemsPerSession: Number(e.target.value) }) },
          [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === settings.newItemsPerSession }, String(n)))))),
    voiceBox,
    h('div', { class: 'card' }, h('h2', {}, 'Aplicación'), versionLine, updateBtn, updateStatus));
}
