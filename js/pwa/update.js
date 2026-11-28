// Registro del Service Worker y aviso de nueva versión. Actualizar la app no toca IndexedDB.
export function registerServiceWorker({ onUpdate }) {
  if (!('serviceWorker' in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register('sw.js').then((reg) => {
    const announce = (worker) => onUpdate(() => worker.postMessage({ type: 'SKIP_WAITING' }));
    if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) announce(worker);
      });
    });
  }).catch((err) => console.warn('No se pudo registrar el Service Worker:', err));
}

const defaultSw = () => globalThis.navigator?.serviceWorker ?? null;

/** Versión de la caché que está sirviendo la app (la pregunta al Service Worker activo). null si no hay. */
export function getSwVersion(sw = defaultSw(), timeoutMs = 1500) {
  const controller = sw?.controller;
  if (!controller) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    channel.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data?.version ?? null); };
    controller.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}

/**
 * Busca una versión nueva ahora mismo.
 * Devuelve { status }: 'unsupported' | 'offline' | 'latest' | 'pending' | 'available' (con activate()).
 */
export async function checkForUpdate(sw = defaultSw(), timeoutMs = 20000) {
  if (!sw) return { status: 'unsupported' };
  const reg = await sw.getRegistration();
  if (!reg) return { status: 'unsupported' };
  try {
    await reg.update();
  } catch {
    return { status: 'offline' };
  }
  const available = (worker) => ({ status: 'available', activate: () => worker.postMessage({ type: 'SKIP_WAITING' }) });
  if (reg.waiting && sw.controller) return available(reg.waiting);

  const installing = reg.installing;
  if (!installing) return { status: 'latest' };
  if (installing.state === 'installed') return sw.controller ? available(reg.waiting ?? installing) : { status: 'latest' };

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ status: 'pending' }), timeoutMs);
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') {
        clearTimeout(timer);
        resolve(sw.controller ? available(reg.waiting ?? installing) : { status: 'latest' });
      } else if (installing.state === 'redundant') {
        clearTimeout(timer);
        resolve({ status: 'latest' });
      }
    });
  });
}
