// Экспорт в магазинной сборке: файл пишется во временную папку приложения (Capacitor Filesystem, Cache)
// и открывается системное меню «Поделиться» (@capacitor/share): «Сохранить в Файлы», почта, мессенджеры, Диск.
// В WebView ни скачивание по ссылке, ни navigator.share с файлом не работают.
import { plugin } from '../platform.js';

/** true — файл отправлен или сохранён; false — меню закрыли. Ошибка — исключение. */
export async function shareFile(name, text, title) {
  const fs = plugin('Filesystem');
  const share = plugin('Share');
  if (!fs || !share) throw new Error('Share unavailable');
  const { uri } = await fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
  try {
    await share.share({ title, files: [uri], dialogTitle: title });
    return true;
  } catch (e) {
    if (/cancel/i.test(String(e?.message ?? e))) return false;
    throw e;
  }
}
