import { normalizeGoals } from './goals.js';
// Preferencias simples en LocalStorage. Tolera que LocalStorage no esté disponible.
const KEY = 'polski-lab:settings';

export const DEFAULTS = {
  theme: 'auto', // auto | light | dark
  newItemsPerSession: 3,
  voiceURI: null,
  speechRate: 1, // 0.5 | 0.75 | 1
  lastBackupAt: null,
  backupReminderDays: 7, // 0 = sin recordatorio
  name: '', // nombre para el saludo (opcional); solo vive en este dispositivo y NO viaja en los backups
  declaredLevel: 'A1', // nivel que declara la persona; la app nunca lo estima
  goals: {}, // objetivos semanales (ver services/goals.js)
  tokenAudio: false, // oír cada ficha al tocarla en el constructor de frases (solo este dispositivo)
};

// Solo estas preferencias viajan en los backups ("configuración necesaria para restaurar").
export const EXPORTABLE_KEYS = ['theme', 'newItemsPerSession', 'speechRate', 'declaredLevel', 'goals'];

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

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Nombre para el saludo: sin espacios de más ni caracteres de control, máximo 40 caracteres. */
export function cleanName(input) {
  return String(input ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}

/** Aplica ajustes importados validando tipos y valores; ignora lo desconocido. */
export function applyImportedSettings(obj, store) {
  const patch = {};
  if (['auto', 'light', 'dark'].includes(obj?.theme)) patch.theme = obj.theme;
  if (Number.isInteger(obj?.newItemsPerSession) && obj.newItemsPerSession >= 0 && obj.newItemsPerSession <= 10) {
    patch.newItemsPerSession = obj.newItemsPerSession;
  }
  if ([0.5, 0.75, 1].includes(obj?.speechRate)) patch.speechRate = obj.speechRate;
  if (LEVELS.includes(obj?.declaredLevel)) patch.declaredLevel = obj.declaredLevel;
  if (obj?.goals && typeof obj.goals === 'object' && !Array.isArray(obj.goals)) patch.goals = normalizeGoals(obj.goals);
  return saveSettings(patch, store);
}
