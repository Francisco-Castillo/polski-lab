// Arranque: abre la base, aplica el tema, registra el Service Worker y arranca la navegación.
import { ctx } from './app.js';
import { createDb } from './data/db.js';
import { applyTheme } from './ui/theme.js';
import { startRouter } from './router.js';
import { registerServiceWorker } from './pwa/update.js';
import { toast } from './ui/dialog.js';
import { h } from './ui/dom.js';

// iOS Safari ignora user-scalable=no: el zoom por pellizco hay que bloquearlo con los eventos de gesto.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());

// Sin gesto de «atrás/adelante» al deslizar desde los bordes (Safari en iPhone): se cancela el toque que empieza
// en una franja estrecha del borde. La navegación de la app es solo con la barra inferior y los botones.
const EDGE_PX = 20;
document.addEventListener('touchstart', (e) => {
  const x = e.touches[0]?.clientX;
  if (x !== undefined && (x < EDGE_PX || x > window.innerWidth - EDGE_PX)) e.preventDefault();
}, { passive: false });

async function boot() {
  const view = document.getElementById('view');
  applyTheme();
  try {
    ctx.db = await createDb();
  } catch (err) {
    view.append(h('div', { class: 'card bad' }, h('h2', {}, 'No se pudo abrir el almacenamiento'),
      h('p', {}, err.message), h('p', { class: 'small' }, 'Si usas navegación privada, prueba en una ventana normal o instala la app en la pantalla de inicio.')));
    return;
  }
  navigator.storage?.persist?.().catch(() => {});
  await startRouter({ view, nav: document.getElementById('nav') });
  registerServiceWorker({
    onUpdate: (activate) => toast('Hay una versión nueva de Polski Lab.', { action: 'Actualizar', onAction: activate }),
  });
}

boot().finally(() => document.getElementById('splash')?.remove());
