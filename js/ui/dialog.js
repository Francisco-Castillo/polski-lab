// Avisos breves y confirmaciones modales.
import { h } from './dom.js';

export function toast(message, { action, onAction, ms = 3500 } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = h('div', { class: 'toast', role: 'status' }, message,
    action ? h('button', { class: 'toast-action', onclick: () => { onAction?.(); el.remove(); } }, action) : null);
  host.append(el);
  if (!action) setTimeout(() => el.remove(), ms);
}

/** Devuelve Promise<boolean>. */
export function confirmDialog({ title, message, confirmText = 'Aceptar', cancelText = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const close = (v) => { overlay.remove(); resolve(v); };
    const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal' },
        h('h2', {}, title),
        typeof message === 'string' ? h('p', {}, message) : message,
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => close(false) }, cancelText),
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => close(true) }, confirmText))));
    document.body.append(overlay);
    overlay.querySelector('.btn-primary, .btn-danger')?.focus();
  });
}
