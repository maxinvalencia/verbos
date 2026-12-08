#!/usr/bin/env node
// Проверка текстов Google Play: node native/store/listing/check.mjs
// Длины считаются в символах (кодовых точках), как в Play Console. Код выхода 1 — есть нарушения.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const LOCALES = ['en-US', 'ru', 'uk', 'de-DE', 'fr-FR', 'pt-BR', 'it', 'pl'];
const LIMITS = { title: 30, shortDescription: 80, fullDescription: 4000 };
// В названии и кратком описании Play запрещает слова о цене и рекламные обещания
const PROMO = /\b(free|best|top|sale|#1)\b|бесплатн|безкоштовн|kostenlos|gratuit|gr[aá]tis|darmo|bezpłat|№\s?1|#1/i;
const EMOJI = /\p{Extended_Pictographic}/gu;

const len = (s) => [...s].length;
const errors = [];
const rows = [];

const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
for (const f of files) if (!LOCALES.includes(f)) errors.push(`${f}.json: лишний файл (ожидаются ${LOCALES.join(', ')})`);

for (const loc of LOCALES) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(DIR, `${loc}.json`), 'utf8'));
  } catch (e) {
    errors.push(`${loc}: не читается (${e.message})`);
    continue;
  }
  const keys = Object.keys(data);
  if (keys.length !== 1 || keys[0] !== 'googlePlay') errors.push(`${loc}: на верхнем уровне должен быть только "googlePlay" (есть: ${keys.join(', ')})`);
  const gp = data.googlePlay || {};
  for (const k of Object.keys(gp)) if (!(k in LIMITS)) errors.push(`${loc}: лишнее поле googlePlay.${k}`);
  const row = [loc];
  for (const [k, max] of Object.entries(LIMITS)) {
    const v = gp[k];
    if (typeof v !== 'string' || !v.trim()) { errors.push(`${loc}: нет googlePlay.${k}`); row.push('—'); continue; }
    const n = len(v);
    row.push(`${n}/${max}`);
    if (n > max) errors.push(`${loc}: googlePlay.${k} — ${n} символов, лимит ${max}`);
    if (v !== v.trim()) errors.push(`${loc}: googlePlay.${k} — пробелы по краям`);
    if (/ {2,}/.test(v)) errors.push(`${loc}: googlePlay.${k} — двойной пробел`);
    if ((v.match(EMOJI) || []).length > 3) errors.push(`${loc}: googlePlay.${k} — больше трёх эмодзи`);
  }
  for (const k of ['title', 'shortDescription']) {
    const m = typeof gp[k] === 'string' && gp[k].match(PROMO);
    if (m) errors.push(`${loc}: googlePlay.${k} — «${m[0]}» (цена и рекламные слова в названии и кратком описании запрещены)`);
  }
  const full = gp.fullDescription || '';
  // Строки целиком заглавными (заголовки КАПСОМ) — Play не любит
  for (const line of full.split('\n')) {
    const letters = line.replace(/[^\p{L}]/gu, '');
    if (letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase() && !/^(FSRS|PRO)$/i.test(letters)) {
      errors.push(`${loc}: строка заглавными буквами: «${line}»`);
    }
  }
  if (/#1\b|№\s?1/.test(full)) errors.push(`${loc}: fullDescription — «#1»`);
  if (/\bAnki\b/.test(full)) errors.push(`${loc}: fullDescription — название другого приложения (Anki)`);
  if (/\b(iOS|iPhone|iPad|App Store)\b/.test(full)) errors.push(`${loc}: fullDescription — упоминание другой платформы`);
  if (!/Pro/.test(full)) errors.push(`${loc}: fullDescription — не сказано про Verbos Pro`);
  rows.push(row);
}

console.log('locale  title  short   full');
for (const r of rows) console.log(r[0].padEnd(7), r[1].padEnd(6), r[2].padEnd(7), r[3]);
if (errors.length) {
  console.error(`\nОшибок: ${errors.length}`);
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}
console.log('\nOK: все тексты в пределах лимитов.');
