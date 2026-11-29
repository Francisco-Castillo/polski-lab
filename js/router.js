// Navegación por hash (#/inicio, #/biblioteca/item/word-kot…). Funciona en GitHub Pages sin configuración.
import { h, clear, icon } from './ui/dom.js';

export const TABS = [
  { tab: 'inicio', label: 'Inicio', icon: 'home', href: '#/inicio' },
  { tab: 'practicar', label: 'Practicar', icon: 'practice', href: '#/practicar' },
  { tab: 'biblioteca', label: 'Biblioteca', icon: 'library', href: '#/biblioteca' },
  { tab: 'errores', label: 'Errores', icon: 'errors', href: '#/errores' },
  { tab: 'progreso', label: 'Progreso', icon: 'progress', href: '#/progreso' },
];

// Cada ruta carga su vista bajo demanda. `fullscreen` oculta la barra inferior.
const ROUTES = [
  { re: /^\/inicio$/, tab: 'inicio', load: () => import('./views/inicio.js') },
  { re: /^\/practicar$/, tab: 'practicar', load: () => import('./views/practicar.js') },
  { re: /^\/sesion\/([^/]+)$/, tab: 'practicar', fullscreen: true, load: () => import('./views/sesion.js') },
  { re: /^\/biblioteca$/, tab: 'biblioteca', load: () => import('./views/biblioteca.js') },
  { re: /^\/biblioteca\/nuevo$/, tab: 'biblioteca', load: () => import('./views/formulario.js') },
  { re: /^\/biblioteca\/editar\/([^/]+)$/, tab: 'biblioteca', load: () => import('./views/formulario.js') },
  { re: /^\/biblioteca\/item\/([^/]+)$/, tab: 'biblioteca', load: () => import('./views/detalle.js') },
  { re: /^\/sonidos$/, tab: 'practicar', load: () => import('./views/sonidos.js') },
  { re: /^\/sonidos\/escuchar$/, tab: 'practicar', load: () => import('./views/sonidos.js') },
  { re: /^\/sonidos\/([^/]+)$/, tab: 'practicar', load: () => import('./views/sonidos.js') },
  { re: /^\/diario$/, tab: 'practicar', load: () => import('./views/diario.js') },
  { re: /^\/diario\/nuevo$/, tab: 'practicar', load: () => import('./views/diario.js') },
  { re: /^\/diario\/([^/]+)$/, tab: 'practicar', load: () => import('./views/diario.js') },
  { re: /^\/supervivencia$/, tab: 'practicar', load: () => import('./views/supervivencia.js') },
  { re: /^\/supervivencia\/c\/([^/]+)$/, tab: 'practicar', load: () => import('./views/supervivencia.js') },
  { re: /^\/supervivencia\/s\/([^/]+)$/, tab: 'practicar', load: () => import('./views/supervivencia.js') },
  { re: /^\/mapa$/, tab: 'progreso', load: () => import('./views/mapa.js') },
  { re: /^\/mapa\/([^/]+)$/, tab: 'progreso', load: () => import('./views/mapa.js') },
  { re: /^\/objetivos$/, tab: 'progreso', load: () => import('./views/objetivos.js') },
  { re: /^\/informe$/, tab: 'progreso', load: () => import('./views/informe.js') },
  { re: /^\/errores$/, tab: 'errores', load: () => import('./views/errores.js') },
  { re: /^\/progreso$/, tab: 'progreso', load: () => import('./views/progreso.js') },
  { re: /^\/ajustes$/, tab: null, load: () => import('./views/ajustes.js') },
  { re: /^\/importar$/, tab: null, load: () => import('./views/importar.js') },
  { re: /^\/bandeja$/, tab: 'biblioteca', load: () => import('./views/bandeja.js') },
  { re: /^\/buscar$/, tab: null, load: () => import('./views/buscar.js') },
  { re: /^\/historial$/, tab: 'biblioteca', load: () => import('./views/historial.js') },
  { re: /^\/exportar$/, tab: null, load: () => import('./views/exportar.js') },
];

export const go = (path) => { location.hash = `#${path}`; };

export function startRouter({ view, nav }) {
  clear(nav).append(h('div', { class: 'nav-inner' }, TABS.map((t) =>
    h('a', { href: t.href, dataset: { tab: t.tab } }, icon(t.icon), h('span', {}, t.label)))));

  let current = 0;
  let cleanup = null;

  async function render() {
    const token = ++current;
    const path = decodeURI(location.hash.replace(/^#/, '')) || '/inicio';
    const match = ROUTES.map((r) => [r, path.match(r.re)]).find(([, m]) => m);
    if (!match) return go('/inicio');
    const [route, m] = match;
    const params = m.slice(1).map((p) => decodeURIComponent(p));

    cleanup?.();
    cleanup = null;
    clear(view);
    view.classList.toggle('fullscreen', Boolean(route.fullscreen));
    nav.hidden = Boolean(route.fullscreen);
    nav.querySelectorAll('a').forEach((a) => (a.dataset.tab === route.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));

    try {
      const mod = await route.load();
      if (token !== current) return;
      const result = await mod.default(view, { params, path });
      if (token === current) cleanup = typeof result === 'function' ? result : null;
      window.scrollTo(0, 0);
    } catch (err) {
      if (token !== current) return;
      console.error(err);
      clear(view).append(h('div', { class: 'card bad' }, h('h2', {}, 'Algo salió mal'), h('p', {}, err.message ?? String(err)),
        h('a', { class: 'btn', href: '#/inicio' }, 'Volver al inicio')));
    }
  }

  addEventListener('hashchange', render);
  return render();
}
