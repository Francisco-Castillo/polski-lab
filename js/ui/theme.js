import { getSettings } from '../services/settings.js';

/** Aplica el tema: "light", "dark" o "auto" (sigue al sistema). */
export function applyTheme(theme = getSettings().theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
}
