// Тема оформления: auto / light / dark
import { state } from './store.js';
import { plugin } from './platform.js';

export function applyTheme() {
  const t = state.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#16171B' : '#FAF7F2';
  // Магазинная сборка: значки строки состояния и панели жестов — светлые на тёмной теме, тёмные на светлой
  plugin('SystemBars')?.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
