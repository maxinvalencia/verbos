// Иконка и заставка из одного источника — векторных мастеров в icons/src/ (иконка F2, docs/design/icons-v2):
//   icon.svg                 — полная иконка 1024×1024 без прозрачности (App Store, iOS, PWA);
//   adaptive-foreground.svg  — передний план адаптивной иконки Android (рисунок внутри безопасной зоны 66 %);
//   adaptive-background.svg  — её фон;
//   adaptive-monochrome.svg  — силуэт для тематических иконок Android 13+;
//   ios-dark-1024.png, ios-tinted-1024.png — варианты для тёмной и тонированной иконки iOS 18+.
// Скрипт делает:
//   icons/icon-192.png, icon-512.png (скруглённый квадрат на прозрачном), icon-maskable-512.png, apple-touch-icon.png — PWA;
//   native/assets/icon-only.png, icon-foreground.png, icon-background.png, splash.png, splash-dark.png — для @capacitor/assets.
// Запуск: npm run assets (в native/) — этот скрипт, @capacitor/assets и scripts/icon-extras.mjs
// (монохромный слой Android 13+, тёмная и тонированная иконка iOS).
// Новая иконка: замените файлы в icons/src/ и запустите снова.
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NATIVE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(NATIVE, '..', 'icons');
const SRC = join(ICONS, 'src');
const OUT = join(NATIVE, 'assets');
const BG = { light: '#FAF7F2', dark: '#16171B' };
mkdirSync(OUT, { recursive: true });

const svg = (name, size) => sharp(readFileSync(join(SRC, name)), { density: Math.ceil((72 * size) / 1024) }).resize(size, size);
/** Скруглённый квадрат (как плитка иконки), остальное прозрачно */
async function rounded(size) {
  const r = Math.round(size * 0.225);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`);
  return svg('icon.svg', size).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}
// Слои адаптивной иконки нарисованы на весь слой 108 dp (рисунок уменьшен до ~72 %), а @capacitor/assets
// вписывает передний план в безопасную зону сам (inset 16,7 % в ic_launcher.xml). Поэтому для Android
// рисунок увеличивается обратно: иначе знак уменьшится дважды.
const ADAPTIVE_SCALE = 0.7161218866087072;
async function androidLayer(name, size) {
  const big = Math.round(size / ADAPTIVE_SCALE);
  const off = Math.round((big - size) / 2);
  const png = await svg(name, big).png().toBuffer();
  return sharp(png).extract({ left: off, top: off, width: size, height: size }).png().toBuffer();
}
async function maskable(size) {
  const fg = await svg('adaptive-foreground.svg', size).png().toBuffer();
  return svg('adaptive-background.svg', size).composite([{ input: fg }]).flatten().png().toBuffer();
}

// PWA
await sharp(await rounded(192)).toFile(join(ICONS, 'icon-192.png'));
await sharp(await rounded(512)).toFile(join(ICONS, 'icon-512.png'));
await sharp(await maskable(512)).toFile(join(ICONS, 'icon-maskable-512.png'));
await svg('icon.svg', 180).flatten().png().toFile(join(ICONS, 'apple-touch-icon.png'));

// Исходники для @capacitor/assets
await svg('icon.svg', 1024).flatten().png().toFile(join(OUT, 'icon-only.png'));
await sharp(await androidLayer('adaptive-foreground.svg', 1024)).toFile(join(OUT, 'icon-foreground.png'));
await svg('adaptive-background.svg', 1024).flatten().png().toFile(join(OUT, 'icon-background.png'));

const logo = await rounded(640);
for (const [name, bg] of [['splash.png', BG.light], ['splash-dark.png', BG.dark]]) {
  await sharp({ create: { width: 2732, height: 2732, channels: 3, background: bg } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(OUT, name));
}
console.log('icons/: icon-192, icon-512, icon-maskable-512, apple-touch-icon; native/assets: icon-only, icon-foreground, icon-background, splash, splash-dark');
