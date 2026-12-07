// Исходники иконок и заставки для @capacitor/assets (native/assets/) из иконок PWA (icons/):
//   icon-only.png        — иконка iOS и старых Android: icons/icon-maskable-512.png (квадрат без прозрачности), 1024×1024
//   icon-foreground.png  — передний план адаптивной иконки Android: тот же рисунок (в нём уже есть безопасные поля)
//   icon-background.png  — фон адаптивной иконки: цвет бренда
//   splash.png / splash-dark.png — заставка 2732×2732: icons/icon-512.png по центру на фоне светлой / тёмной темы
// Запуск: npm run assets (в native/) — исходники, затем иконки и заставки iOS и Android.
// Новая иконка: замените icons/icon-512.png и icons/icon-maskable-512.png (или сами файлы в native/assets/) и запустите снова.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NATIVE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(NATIVE, '..', 'icons');
const OUT = join(NATIVE, 'assets');
const BRAND = '#E4572E';
const BG = { light: '#FAF7F2', dark: '#16171B' };
mkdirSync(OUT, { recursive: true });

const icon = sharp(join(ICONS, 'icon-maskable-512.png')).resize(1024, 1024, { kernel: 'lanczos3' }).flatten({ background: BRAND });
await icon.clone().png().toFile(join(OUT, 'icon-only.png'));
await icon.clone().png().toFile(join(OUT, 'icon-foreground.png'));
await sharp({ create: { width: 1024, height: 1024, channels: 3, background: BRAND } }).png().toFile(join(OUT, 'icon-background.png'));

const logo = await sharp(join(ICONS, 'icon-512.png')).resize(640, 640, { kernel: 'lanczos3' }).png().toBuffer();
for (const [name, bg] of [['splash.png', BG.light], ['splash-dark.png', BG.dark]]) {
  await sharp({ create: { width: 2732, height: 2732, channels: 3, background: bg } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(OUT, name));
}
console.log('native/assets: icon-only, icon-foreground, icon-background, splash, splash-dark');
