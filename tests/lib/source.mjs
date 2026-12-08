// Разбор исходников для тестов локализации: список файлов js/, код без комментариев, строковые литералы.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Все .js-файлы под dir (пути от корня репозитория), кроме папок и файлов из skip. */
export function jsFiles(dir = 'js', skip = []) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(join(ROOT, d)).sort()) {
      const p = `${d}/${name}`;
      if (skip.includes(p)) continue;
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (name.endsWith('.js')) out.push(p);
    }
  };
  walk(dir);
  return out;
}

export const read = (path) => readFileSync(join(ROOT, path), 'utf8');

// После этих слов «/» начинает регулярное выражение, а не деление
const BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/**
 * Лексический разбор JS ровно настолько, чтобы отличить комментарии от строк, шаблонов и регулярных выражений.
 * Возвращает { code, strings }: code — исходник, где комментарии заменены пробелами (переводы строк на месте),
 * strings — строковые литералы ('…', "…", шаблоны без подстановок) в исходном написании, с номером строки.
 */
export function scan(src) {
  let code = '';
  const strings = [];
  let i = 0;
  let line = 1;
  let prev = ''; // последний значимый токен
  const braces = []; // 'tpl' — подстановка ${…} внутри шаблона, '{' — обычная скобка
  const take = (n) => {
    const s = src.slice(i, i + n);
    for (const c of s) if (c === '\n') line++;
    i += n;
    return s;
  };
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  const regexAllowed = () => !prev || /^[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || BEFORE_REGEX.has(prev);

  function quoted(q) {
    const at = line;
    let val = '';
    take(1);
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') val += take(2);
      else {
        const c = take(1);
        if (c === '\n') throw new Error(`Незакрытая строка в строке ${at}`);
        val += c;
      }
    }
    take(1);
    return { val, at, raw: q + val + q };
  }

  // Часть шаблона до конца (`) или до подстановки (${)
  function templatePart() {
    const at = line;
    let val = '';
    while (i < src.length) {
      if (src[i] === '\\') val += take(2);
      else if (src[i] === '`') {
        take(1);
        return { val, at, end: true, raw: val + '`' };
      } else if (src[i] === '$' && src[i + 1] === '{') {
        take(2);
        return { val, at, end: false, raw: val + '${' };
      } else val += take(1);
    }
    throw new Error(`Незакрытый шаблон в строке ${at}`);
  }

  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      let j = src.indexOf('\n', i);
      if (j < 0) j = src.length;
      code += blank(take(j - i));
    } else if (c === '/' && n === '*') {
      const j = src.indexOf('*/', i + 2);
      code += blank(take((j < 0 ? src.length : j + 2) - i));
    } else if (c === '"' || c === "'") {
      const r = quoted(c);
      strings.push({ value: r.val, line: r.at });
      code += r.raw;
      prev = 'str';
    } else if (c === '`' || (c === '}' && braces[braces.length - 1] === 'tpl')) {
      const first = c === '`';
      if (!first) braces.pop();
      code += take(1);
      const r = templatePart();
      code += r.raw;
      if (r.end && first) strings.push({ value: r.val, line: r.at, template: true });
      if (!r.end) braces.push('tpl');
      prev = r.end ? 'str' : '{';
    } else if (c === '/' && regexAllowed()) {
      // Регулярное выражение: до «/» вне класса […]
      let s = take(1);
      let inClass = false;
      while (i < src.length) {
        const d = src[i];
        if (d === '\\') {
          s += take(2);
          continue;
        }
        if (d === '\n') throw new Error(`Незакрытое регулярное выражение в строке ${line}`);
        s += take(1);
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
      }
      while (/[a-z]/i.test(src[i] || '')) s += take(1);
      code += s;
      prev = 're';
    } else if (/\s/.test(c)) {
      code += take(1);
    } else if (/[\w$]/.test(c)) {
      let s = '';
      while (i < src.length && /[\w$]/.test(src[i])) s += take(1);
      code += s;
      prev = s;
    } else {
      if (c === '{') braces.push('{');
      else if (c === '}') braces.pop();
      code += take(1);
      prev = c;
    }
  }
  return { code, strings };
}
