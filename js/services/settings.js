// Preferencias simples en LocalStorage. Tolera que LocalStorage no esté disponible.
const KEY = 'polski-lab:settings';

export const DEFAULTS = {
  theme: 'auto', // auto | light | dark
  newItemsPerSession: 3,
  voiceURI: null,
  lastBackupAt: null,
};

// Solo estas preferencias viajan en los backups ("configuración necesaria para restaurar").
export const EXPORTABLE_KEYS = ['theme', 'newItemsPerSession'];

function defaultStore() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function getSettings(store = defaultStore()) {
  try {
    const raw = store?.getItem(KEY);
    return { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch, store = defaultStore()) {
  const next = { ...getSettings(store), ...patch };
  try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento: se usa en memoria */ }
  return next;
}

export function exportableSettings(store) {
  const s = getSettings(store);
  return Object.fromEntries(EXPORTABLE_KEYS.map((k) => [k, s[k]]));
}

/** Aplica ajustes importados validando tipos y valores; ignora lo desconocido. */
export function applyImportedSettings(obj, store) {
  const patch = {};
  if (['auto', 'light', 'dark'].includes(obj?.theme)) patch.theme = obj.theme;
  if (Number.isInteger(obj?.newItemsPerSession) && obj.newItemsPerSession >= 0 && obj.newItemsPerSession <= 10) {
    patch.newItemsPerSession = obj.newItemsPerSession;
  }
  return saveSettings(patch, store);
}
