import { ctx } from '../app.js';
import { h, add, clear } from '../ui/dom.js';
import { pageHead, fmtDate } from '../ui/components.js';
import { toast } from '../ui/dialog.js';
import { getSettings, saveSettings, cleanName } from '../services/settings.js';
import { speechStatus, loadVoices, speak } from '../services/speech.js';
import { applyTheme } from '../ui/theme.js';
import { STORE_NAMES } from '../data/db.js';
import { listBackups, verifyBackupText } from '../services/backups.js';
import { inboxCount } from '../services/inbox.js';
import { getSwVersion, checkForUpdate } from '../pwa/update.js';

export default async function ajustes(root) {
  const { db } = ctx;
  const settings = getSettings();
  const pendingInbox = await inboxCount(db);
  const counts = Object.fromEntries(await Promise.all(STORE_NAMES.filter((s) => !['meta', 'inbox', 'journal', 'changes'].includes(s)).map(async (s) => [s, await db.count(s)])));

  const themeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tema' });
  const paintTheme = () => themeSeg.replaceChildren(...[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(getSettings().theme === v), onclick: () => { saveSettings({ theme: v }); applyTheme(v); paintTheme(); } }, l)));
  paintTheme();

  const voiceBox = h('div', { class: 'card' }, h('h2', {}, 'Pronunciación'), h('p', { class: 'muted' }, 'Comprobando voces…'));
  speechStatus({ preferredURI: settings.voiceURI }).then(async (st) => {
    const polish = (await loadVoices()).filter((v) => /^pl/i.test(v.lang));
    add(clear(voiceBox), h('h2', {}, 'Pronunciación'),
      st.available ? h('p', {}, `Voz polaca disponible: ${st.voice.name}.`) : h('div', { class: 'card warn' }, st.message),
      polish.length > 1 ? h('label', { class: 'field' }, h('span', {}, 'Voz preferida'), h('select', {
        onchange: (e) => saveSettings({ voiceURI: e.target.value || null }),
      }, h('option', { value: '' }, 'Automática'), polish.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === settings.voiceURI }, v.name)))) : null,
      st.available ? h('button', { class: 'btn', onclick: () => speak('Cześć! Jak się masz?', { preferredURI: getSettings().voiceURI }).catch((e) => toast(e.message)) }, 'Probar voz') : null);
  });

  const storageBox = h('p', { class: 'muted small' }, '');
  const persistBtn = h('button', { class: 'btn', hidden: true, onclick: async () => {
    const granted = await navigator.storage.persist().catch(() => false);
    toast(granted ? 'Almacenamiento protegido.' : 'El navegador no lo concedió. Instala la app en la pantalla de inicio y haz backups.', { ms: 6000 });
    paintStorage();
  } }, 'Proteger almacenamiento');
  function paintStorage() {
    navigator.storage?.persisted?.().then((p) => {
      storageBox.textContent = p ? 'Almacenamiento protegido: el navegador no borrará tus datos automáticamente.'
        : 'El navegador podría borrar los datos si no usas la app durante un tiempo. Un backup en archivo es la única copia fiable.';
      persistBtn.hidden = Boolean(p) || !navigator.storage?.persist;
    });
  }
  paintStorage();

  // Copias de seguridad: historial (solo metadatos), recordatorio y verificación sin restaurar.
  const backupList = h('div');
  listBackups(db).then((list) => {
    const last = list[0]?.at ?? settings.lastBackupAt;
    add(clear(backupList),
      h('p', {}, last ? `Último backup: ${fmtDate(last)}.` : 'Aún no has generado ningún backup.'),
      list.length ? h('details', {}, h('summary', { class: 'small muted' }, `Historial (${list.length})`),
        h('ul', { class: 'list' }, list.map((b) => h('li', { class: 'row' },
          h('div', { class: 'grow' }, h('div', { class: 'title' }, `${fmtDate(b.at)} · ${b.kind === 'previo' ? 'previo a restaurar' : 'completo'}`),
            h('div', { class: 'muted small' }, `${b.filename ?? ''} · ${b.counts?.items ?? 0} elementos · ${Math.max(1, Math.round((b.size ?? 0) / 1024))} KB`)))))) : null,
      h('p', { class: 'muted small' }, 'Los archivos están donde los guardaste (Archivos, iCloud Drive…). Polski Lab no tiene copia automática en la nube.'));
  });
  const verifyOut = h('div', { role: 'status' });
  const verifyInput = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Verificar un backup', onchange: async () => {
    const file = verifyInput.files[0];
    if (!file) return;
    clear(verifyOut);
    try {
      const r = await verifyBackupText(await file.text(), file.name);
      const c = r.counts;
      verifyOut.append(h('div', { class: `card ${r.ok ? 'ok' : 'bad'}` },
        h('strong', {}, r.ok ? 'El backup es válido. ' : 'El backup tiene problemas. '),
        `Versión ${r.version}${r.migrated ? ' (se migraría al restaurar)' : ''} · ${c.items} elementos · ${c.reviews} repasos · ${c.mistakes} errores · ${c.sessions} sesiones.`,
        r.checksum.present ? (r.checksum.valid === false ? ' La huella de integridad NO coincide.' : r.checksum.valid ? ' Huella de integridad correcta.' : ' No se pudo comprobar la huella en este navegador.') : ' No trae huella de integridad.',
        r.errors.length ? h('ul', { class: 'err-list' }, r.errors.slice(0, 8).map((e) => h('li', {}, `${e.path}: ${e.message}`))) : null,
        h('p', { class: 'small muted' }, 'Solo se ha comprobado el archivo; no se ha cambiado nada en tu biblioteca.')));
    } catch (err) {
      verifyOut.append(h('div', { class: 'card bad' }, err.message));
    }
    verifyInput.value = '';
  } });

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
        updateBtn.classList.add('btn-cta');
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
      h('a', { class: 'btn', href: '#/bandeja' }, `Bandeja${pendingInbox ? ` (${pendingInbox})` : ''}`),
      storageBox, persistBtn),
    h('div', { class: 'card' }, h('h2', {}, 'Copias de seguridad'), backupList,
      h('label', { class: 'field' }, h('span', {}, 'Recordarme hacer backup'),
        h('select', { onchange: (e) => saveSettings({ backupReminderDays: Number(e.target.value) }) },
          [[3, 'Cada 3 días'], [7, 'Cada 7 días'], [14, 'Cada 14 días'], [30, 'Cada 30 días'], [0, 'No recordar']].map(([v, l]) =>
            h('option', { value: v, selected: v === settings.backupReminderDays }, l)))),
      h('p', { class: 'muted small' }, 'El aviso aparece en Inicio al abrir la app, solo si hay cambios sin respaldar.'),
      h('h3', {}, 'Verificar un backup'), h('p', { class: 'muted small' }, 'Comprueba un archivo sin restaurarlo.'), verifyInput, verifyOut),
    h('div', { class: 'card' }, h('h2', {}, 'Tu perfil'),
      h('label', { class: 'field' }, h('span', {}, 'Tu nombre (opcional)'),
        h('input', {
          type: 'text', name: 'name', value: settings.name ?? '', maxlength: 40, autocomplete: 'given-name', autocapitalize: 'words', placeholder: 'Para saludarte en Inicio',
          oninput: (e) => saveSettings({ name: cleanName(e.target.value) }),
        })),
      h('p', { class: 'muted small' }, 'Solo se usa para el saludo y se queda en este dispositivo: no se incluye en los backups ni en el informe.'),
      h('label', { class: 'field' }, h('span', {}, 'Nivel de polaco que declaro'),
        h('select', { onchange: (e) => saveSettings({ declaredLevel: e.target.value }) },
          ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => h('option', { value: l, selected: l === settings.declaredLevel }, l)))),
      h('p', { class: 'muted small' }, 'Lo eliges tú. Polski Lab no estima ni verifica niveles; se muestra en Inicio y en el informe de aprendizaje.')),
    h('div', { class: 'card' }, h('h2', {}, 'Apariencia'), themeSeg),
    h('div', { class: 'card' }, h('h2', {}, 'Sesión de estudio'),
      h('label', { class: 'field' }, h('span', {}, 'Elementos nuevos opcionales por sesión'),
        h('select', { onchange: (e) => saveSettings({ newItemsPerSession: Number(e.target.value) }) },
          [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === settings.newItemsPerSession }, String(n)))))),
    voiceBox,
    h('div', { class: 'card' }, h('h2', {}, 'Aplicación'), versionLine, updateBtn, updateStatus));
}
