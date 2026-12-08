// Дополняет то, что делает @capacitor/assets (запускается после него из npm run assets):
//   Android 13+: монохромный слой тематической иконки — mipmap-*/ic_launcher_monochrome.png и <monochrome>
//     в mipmap-anydpi-v26/ic_launcher*.xml (размеры и inset — как у переднего плана);
//   iOS 18+: тёмная и тонированная иконка в AppIcon.appiconset (icons/src/ios-dark-1024.png, ios-tinted-1024.png);
//   Android: значок уведомлений (напоминания) drawable-*/ic_stat_verbos.png — белый силуэт из adaptive-monochrome.svg
//     на прозрачном, 24 dp, рисунок в 20 dp (имя — smallIcon в capacitor.config.json).
import sharp from 'sharp';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NATIVE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(NATIVE, '..', 'icons', 'src');
const RES = join(NATIVE, 'android/app/src/main/res');
const APPICON = join(NATIVE, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');
const ADAPTIVE_SCALE = 0.7161218866087072; // см. asset-sources.mjs: слой увеличивается до безопасной зоны

async function layer(name, size) {
  const big = Math.round(size / ADAPTIVE_SCALE);
  const off = Math.round((big - size) / 2);
  const png = await sharp(readFileSync(join(SRC, name)), { density: Math.ceil((72 * big) / 1024) }).resize(big, big).png().toBuffer();
  return sharp(png).extract({ left: off, top: off, width: size, height: size }).png().toBuffer();
}

// Android: монохромный слой
for (const dir of readdirSync(RES).filter((d) => d.startsWith('mipmap-') && !d.includes('anydpi'))) {
  const fg = join(RES, dir, 'ic_launcher_foreground.png');
  if (!existsSync(fg)) continue;
  const { width } = await sharp(fg).metadata();
  await sharp(await layer('adaptive-monochrome.svg', width)).toFile(join(RES, dir, 'ic_launcher_monochrome.png'));
}
for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const p = join(RES, 'mipmap-anydpi-v26', f);
  let xml = readFileSync(p, 'utf8');
  if (!xml.includes('<monochrome>')) {
    xml = xml.replace('</adaptive-icon>', '    <monochrome>\n        <inset android:drawable="@mipmap/ic_launcher_monochrome" android:inset="16.7%" />\n    </monochrome>\n</adaptive-icon>');
    writeFileSync(p, xml);
  }
}

// Android: значок уведомлений. Силуэт обрезается по рисунку и вписывается в 20 dp из 24 dp
const NOTIFY_ICON = 'ic_stat_verbos';
const glyph = await sharp(readFileSync(join(SRC, 'adaptive-monochrome.svg')), { density: 144 }).png().trim().toBuffer();
for (const [dpi, size] of Object.entries({ mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 })) {
  const inner = Math.round((size * 20) / 24);
  const pad = Math.floor((size - inner) / 2);
  const icon = await sharp(glyph).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  mkdirSync(join(RES, `drawable-${dpi}`), { recursive: true });
  await sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: icon, left: pad, top: pad }])
    .png()
    .toFile(join(RES, `drawable-${dpi}`, `${NOTIFY_ICON}.png`));
}

// iOS: тёмная и тонированная иконка
copyFileSync(join(SRC, 'ios-dark-1024.png'), join(APPICON, 'AppIcon-dark-1024.png'));
copyFileSync(join(SRC, 'ios-tinted-1024.png'), join(APPICON, 'AppIcon-tinted-1024.png'));
const contents = JSON.parse(readFileSync(join(APPICON, 'Contents.json'), 'utf8'));
const base = contents.images.find((i) => !i.appearances);
contents.images = [
  base,
  { ...base, filename: 'AppIcon-dark-1024.png', appearances: [{ appearance: 'luminosity', value: 'dark' }] },
  { ...base, filename: 'AppIcon-tinted-1024.png', appearances: [{ appearance: 'luminosity', value: 'tinted' }] },
];
writeFileSync(join(APPICON, 'Contents.json'), JSON.stringify(contents, null, 2) + '\n');
console.log('icon extras: Android monochrome + notification icon, iOS dark + tinted');
