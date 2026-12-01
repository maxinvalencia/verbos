// Простой hash-роутер.
const routes = [];
let current = null;
let onLeave = null;

export function route(pattern, render, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ re, keys, render, ...opts });
}

export function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

export function render() {
  const path = (location.hash || '#/').slice(1) || '/';
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    if (onLeave) {
      const f = onLeave;
      onLeave = null;
      f();
    }
    current = r;
    const view = document.getElementById('view');
    view.replaceChildren();
    const leave = r.render(view, params);
    if (typeof leave === 'function') onLeave = leave;
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === r.tab));
    if (!r.keepScroll) window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/';
}

export const currentRoute = () => current;
export function startRouter() {
  addEventListener('hashchange', render);
  render();
}
