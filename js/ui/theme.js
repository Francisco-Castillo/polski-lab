import { getSettings } from '../services/settings.js';

const COLORS = { light: '#faf6ee', dark: '#0f1b1e' }; // = --bg de tokens.css en cada tema

/** Aplica el tema: "light", "dark" o "auto" (sigue al sistema), y alinea el color de la barra del navegador. */
export function applyTheme(theme = getSettings().theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  // Con el tema forzado, la barra del navegador usa ese color en lugar de seguir al sistema.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = /dark/.test(meta.getAttribute('media') ?? '') ? 'dark' : 'light';
    meta.setAttribute('content', COLORS[theme === 'light' || theme === 'dark' ? theme : own]);
  }
}
