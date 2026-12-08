// Pro: лист покупки, блок в «Ещё» и метки закрытого.
import { h, icon, toast } from './dom.js';
import { navigate } from '../router.js';
import {
  isPro, getProvider, purchasePro, restorePro, proInStoreApps, STORE_LINKS,
  PRO_VERB_COUNT, PRO_TENSE_COUNT, FREE_VERB_COUNT, FREE_TENSE_COUNT,
} from '../pro.js';
import { t } from '../i18n.js';

// Веб-версия: вместо покупки — ссылки на приложение; первым — магазин этого устройства
function storeButtons() {
  const ua = navigator.userAgent || '';
  const apple = /iPhone|iPad|iPod|Macintosh/.test(ua) && !/Android/.test(ua);
  const link = (href, label, primary) => h(primary ? 'a.btn.primary' : 'a.btn.ghost', { href, target: '_blank', rel: 'noopener' }, label);
  const as = link(STORE_LINKS.appStore, 'App Store', apple);
  const gp = link(STORE_LINKS.googlePlay, 'Google Play', !apple);
  return h('div.modal-btns', ...(apple ? [gp, as] : [as, gp]));
}

// Метка «Pro» у закрытого глагола, времени, раздела
export const proBadge = () => h('span.pro-badge', { title: t('pro.locked') }, icon('lock', 12), 'Pro');

let sheetOpen = false;

/** Лист покупки. verb — открыт с закрытого глагола: ссылка на его страницу со спряжением. */
export function openPro({ verb = null } = {}) {
  if (sheetOpen) return;
  sheetOpen = true;
  const p = getProvider();
  const web = proInStoreApps();
  const available = !web && p.available();
  const close = () => {
    sheetOpen = false;
    document.removeEventListener('keydown', onKey);
    back.classList.remove('show');
    setTimeout(() => back.remove(), 200);
  };
  const onKey = (e) => { if (e.key === 'Escape' && !busy) close(); };
  let busy = false;
  const run = async (fn, restoring) => {
    if (busy) return;
    busy = true;
    buy.disabled = true;
    restore.disabled = true;
    try {
      if (await fn()) {
        close();
        toast(t('pro.done'));
        return;
      }
      if (restoring) toast(t('pro.restore.none'));
    } catch (e) {
      console.warn('Purchase failed', e);
      toast(t('pro.error'), { ms: 5000 });
    } finally {
      busy = false;
      buy.disabled = !available;
      restore.disabled = !available;
    }
  };
  const buy = h('button.btn.primary', { type: 'button', disabled: !available, onclick: () => run(purchasePro, false) }, t('pro.buy'));
  const restore = h('button.btn.ghost', { type: 'button', disabled: !available, onclick: () => run(restorePro, true) }, t('pro.restore'));
  const price = h('p.pro-price', { hidden: true });
  if (!web) p.product().then((pr) => {
    if (!pr?.price) return;
    price.textContent = t('pro.price', { price: pr.price });
    price.hidden = false;
  }).catch(() => {});
  const feature = (text) => h('li', icon('check', 18), h('span', text));

  const back = h('div.modal-back', { onclick: (e) => { if (e.target === back && !busy) close(); } },
    h('div.modal.pro-sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pro-title' },
      h('div.pro-head',
        h('h3', { id: 'pro-title' }, t('pro.title')),
        h('button.icon-btn', { type: 'button', 'aria-label': t('pro.close'), onclick: () => { if (!busy) close(); } }, icon('close'))),
      h('p.muted', t(web ? 'pro.web.lead' : 'pro.lead')),
      h('ul.pro-list',
        feature(t('pro.feature.verbs', { verbs: t('count.verbs', { n: PRO_VERB_COUNT }) })),
        feature(t('pro.feature.tenses', { tenses: t('count.tenses', { n: PRO_TENSE_COUNT }) })),
        feature(t('pro.feature.stats')),
        feature(t('pro.feature.hard'))),
      ...(web
        ? [storeButtons(), h('p.small.muted', t('pro.web.move'))]
        : [price, available ? null : h('p.small.warn-text', t('pro.unavailable')), h('div.modal-btns', restore, buy)]),
      verb ? h('button.link', { type: 'button', onclick: () => { close(); navigate('#/verb/' + encodeURIComponent(verb)); } }, t('pro.verb', { inf: verb })) : null));
  document.body.append(back);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => back.classList.add('show'));
  (web ? back.querySelector('.modal-btns a.btn.primary') : buy)?.focus();
}

/** Карточка «это в Pro» на месте закрытого: заголовок, пояснение, кнопка листа покупки. */
export function proCard(title, text) {
  return h('section.card.pro-card',
    h('div.card-title', icon('star', 18), ' ' + title, proBadge()),
    text ? h('p.small', text) : null,
    h('button.btn.ghost', { type: 'button', onclick: () => openPro() }, t('pro.more')));
}

/** Блок Pro в «Ещё». */
export function proSection() {
  if (isPro()) {
    return h('section.card.pro-card.on',
      h('div.card-title', icon('star', 18), ' ' + t('pro.title')),
      h('div.sync-state', icon('check', 18), ' ', t('more.pro.active')));
  }
  return proCard(t('pro.title'), t('more.pro.free', {
    verbs: t('count.verbs', { n: FREE_VERB_COUNT }),
    tenses: t('count.tenses', { n: FREE_TENSE_COUNT }),
  }));
}
