// Мини-помощники для DOM.

export function h(tag, attrs, ...children) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Русское склонение: plural(5, 'глагол', 'глагола', 'глаголов')
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
export const pl = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

let toastTimer;
export function toast(msg, { action, onAction, ms = 3500 } = {}) {
  const t = $('#toast');
  t.replaceChildren(h('span', msg));
  if (action) {
    t.append(h('button.toast-btn', { onclick: () => { t.classList.remove('show'); onAction(); } }, action));
  }
  t.classList.add('show');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// Модальное окно-подтверждение. Возвращает Promise<value | null>
export function dialog({ title, text, buttons = [{ label: 'OK', value: true, primary: true }], content }) {
  return new Promise((resolve) => {
    const close = (v) => {
      back.classList.remove('show');
      setTimeout(() => back.remove(), 200);
      resolve(v);
    };
    const back = h('div.modal-back', { onclick: (e) => { if (e.target === back) close(null); } },
      h('div.modal', { role: 'dialog', 'aria-modal': 'true' },
        title && h('h3', title),
        text && h('p.muted', text),
        content,
        h('div.modal-btns', buttons.map((b) => h('button.btn' + (b.primary ? '.primary' : '') + (b.danger ? '.danger' : ''), { onclick: () => close(b.value) }, b.label))),
      ));
    document.body.append(back);
    requestAnimationFrame(() => back.classList.add('show'));
  });
}

export const confirmDialog = (title, text, ok = 'Да', danger = false) =>
  dialog({ title, text, buttons: [{ label: 'Отмена', value: false }, { label: ok, value: true, primary: !danger, danger }] });

// Иконки (inline SVG, stroke = currentColor)
const P = {
  play: '<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  rec: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.8" fill="currentColor"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  dumbbell: '<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  flame: '<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 2.5-1-3 0-6 1-8z"/>',
  check: '<path d="M5 12.5 10 17 19 7"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  turtle: '<path d="M4 15c0-4 3-7 7-7s7 3 7 7H4z"/><path d="M18 13h2a2 2 0 0 0 0-4M6 15l-1 3M16 15l1 3"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  star: '<path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5L12 16.6 7 19.2l1-5.5-4-3.9 5.6-.8z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
};
export function icon(name, size = 22) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = P[name] || '';
  return s;
}

// Клавиши для испанских букв: вставка в позицию курсора без потери фокуса
export function accentBar(input, extra = []) {
  const keys = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', ...extra];
  return h('div.accent-bar', keys.map((k) => h('button.key', {
    type: 'button',
    tabindex: '-1',
    onpointerdown: (e) => {
      e.preventDefault();
      const s = input.selectionStart ?? input.value.length;
      const en = input.selectionEnd ?? s;
      // Если предыдущая буква — та же без ударения, заменяем её (a → á)
      const prev = input.value[s - 1];
      const base = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ñ: 'n', ü: 'u' }[k];
      if (s === en && prev && prev.toLowerCase() === base) {
        input.setRangeText(k, s - 1, s, 'end');
      } else {
        input.setRangeText(k, s, en, 'end');
      }
      input.dispatchEvent(new Event('input'));
      input.focus();
    },
  }, k)));
}

export function textInput(attrs = {}) {
  return h('input.answer', {
    type: 'text',
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    lang: 'es',
    enterkeyhint: 'done',
    ...attrs,
  });
}

// Отображение сегментов подсветки [[текст, класс]]
export function segs(list) {
  return h('span.form', list.map(([t, c]) => (c ? h('span.' + c, t) : t)));
}

// Посимвольное сравнение: что в ответе пользователя лишнее (LCS)
export function diffInput(input, expected) {
  const a = [...input];
  const b = [...expected];
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < m) {
    if (j < n && a[i] === b[j]) { out.push([a[i], null]); i++; j++; } else if (j < n && dp[i + 1][j] < dp[i][j + 1]) j++; else { out.push([a[i], 'bad']); i++; }
  }
  return h('span.form', out.map(([t, c]) => (c ? h('span.' + c, t) : t)));
}

export function fmtDays(d) {
  if (d < 1) {
    const m = Math.round(d * 1440);
    return m < 60 ? `${m} мин` : `${Math.round(m / 60)} ч`;
  }
  if (d < 31) return pl(Math.round(d), 'день', 'дня', 'дней');
  if (d < 365) return pl(Math.round(d / 30), 'месяц', 'месяца', 'месяцев');
  return pl(Math.round(d / 365), 'год', 'года', 'лет');
}
