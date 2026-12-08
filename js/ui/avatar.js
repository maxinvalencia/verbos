// Профиль: аватар и имя.
// Аватары — анимированные эмодзи Noto Emoji Animation (Google, лицензия CC BY 4.0).
// Картинки грузятся с fonts.gstatic.com и кэшируются service worker'ом; без сети — обычный эмодзи.
import { h, icon, dialog } from './dom.js';
import { t } from '../i18n.js';

const CDN = 'https://fonts.gstatic.com/s/e/notoemoji/latest/';

export const AVATARS = [
  ['avatar.faces', '1f60e 1f913 1f929 1f973 1f60a 1f607 1f970 1f917 1f914 1f60f 1f920 1f978 1f92f 1f608 1f61c 1fae1'],
  ['avatar.characters', '1f47b 1f47d 1f916 1f4a9 1f921 1f480 1f63a 1f648'],
  ['avatar.animals', '1f981 1f98a 1f43c 1f438 1f984 1f415 1f431 1f427 1f989 1f42c 1f988 1f422 1f996 1f409 1f402 1f98b 1f994 1f43b 1f425 1f41d'],
  ['avatar.misc', '1f525 2728 1f31f 1f308 1f680 1f389 1f3c6 1f48e 1f4af 1f483 1f3b8 1f34a 1f951 1f32e 2615 1f9e0 1f44b 1f918'],
].map(([title, codes]) => [title, codes.split(' ')]); // title — ключ словаря

export const emojiChar = (code) => String.fromCodePoint(...code.split('_').map((x) => parseInt(x, 16)));
const stillUrl = (code) => `${CDN}${code}/emoji.svg`;
const animUrl = (code) => `${CDN}${code}/512.webp`;

// Аватар-кружок. animate — показать анимацию (сначала статичная картинка, анимация — когда загрузится);
// stopAfter — через сколько мс остановить анимацию (экономия батареи); box.play() — запустить снова.
export function avatarImg(code, size = 48, { animate = false, stopAfter = 0 } = {}) {
  const box = h('span.avatar', { style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.72) + 'px' } });
  if (!code) {
    box.classList.add('empty');
    box.append(icon('user', Math.round(size * 0.5)));
    box.play = () => {};
    return box;
  }
  const img = h('img', { alt: emojiChar(code), crossorigin: 'anonymous', referrerpolicy: 'no-referrer', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(h('span.avatar-char', emojiChar(code))), { once: true });
  img.src = stillUrl(code);
  box.append(img);
  let timer = null;
  box.play = () => {
    const pre = new Image();
    pre.crossOrigin = 'anonymous';
    pre.onload = () => {
      if (!img.isConnected && !box.isConnected) return;
      img.src = animUrl(code);
      clearTimeout(timer);
      if (stopAfter) timer = setTimeout(() => { img.src = stillUrl(code); }, stopAfter);
    };
    pre.src = animUrl(code);
  };
  if (animate) box.play();
  return box;
}

// Выбор аватара. Возвращает код, '' (без аватара) или null (отмена).
export async function pickAvatar(current = '') {
  let sel = current;
  const preview = h('div.av-preview');
  const drawPreview = () => preview.replaceChildren(sel ? avatarImg(sel, 88, { animate: true }) : avatarImg('', 88));
  const opt = (code) => h('button.av-opt' + (code === sel ? '.on' : ''), {
    type: 'button',
    'aria-label': emojiChar(code),
    onclick: (e) => {
      sel = code;
      grid.querySelectorAll('.av-opt.on').forEach((b) => b.classList.remove('on'));
      e.currentTarget.classList.add('on');
      drawPreview();
    },
  }, avatarImg(code, 40));
  const grid = h('div.av-grid', AVATARS.map(([title, codes]) => [h('div.av-cat', t(title)), h('div.av-row', codes.map(opt))]));
  drawPreview();
  const buttons = [{ label: t('common.cancel'), value: null }];
  if (current) buttons.push({ label: t('avatar.remove'), value: 'none' });
  buttons.push({ label: t('avatar.pick'), value: 'ok', primary: true });
  const v = await dialog({
    title: t('avatar.title'),
    content: h('div.av-picker', preview, grid, h('p.small.muted', t('avatar.credit'))),
    buttons,
  });
  if (v === 'none') return '';
  return v === 'ok' ? sel : null;
}
