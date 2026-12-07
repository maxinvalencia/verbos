# Verbos для iOS и Android (Capacitor)

Те же файлы, что у PWA, в оболочке Capacitor 9. Сборщика нет: `tools/build-native.mjs` копирует в `native/www`
index.html, manifest, css, js, icons (без sw.js, data-src, tests, tools) и меняет точку входа на `js/native/boot.js`.
Нативные модули страница берёт из `window.Capacitor.Plugins` (`js/platform.js`); в браузере их нет, и всё работает как раньше.

## Что нужно

- Node 22+, Xcode 26+ и CocoaPods (iOS), Android Studio / Android SDK 36+ и **JDK 21** (Android).
- Один раз: `cd native && npm install`.

## Сборка и запуск

```bash
cd native
npm run sync        # www + идентификатор/версия в проекты + cap sync (после любой правки веб-файлов)
npm run ios         # то же для iOS и открыть Xcode → Run
npm run android     # то же для Android и открыть Android Studio → Run
```

Из командной строки:

```bash
# iOS-симулятор
cd native/ios/App && xcodebuild -workspace App.xcworkspace -scheme App -destination 'platform=iOS Simulator,name=iPhone 17' build
# Android (эмулятор или телефон по USB)
cd native/android && JAVA_HOME=<JDK 21> ./gradlew installDebug
```

Иконки и заставки: `npm run assets`. Источник — векторные мастера в `icons/src/` (иконка F2, разбор вариантов —
`docs/design/icons-v2` в основной копии): из них собираются иконки PWA (`icons/*.png`), исходники `native/assets/`,
иконки и заставки iOS и Android (`@capacitor/assets`), монохромный слой Android 13+ и тёмная и тонированная иконка
iOS 18+ (`scripts/icon-extras.mjs`). Новая иконка: замените файлы в `icons/src/` и запустите снова.

## Одно место для настроек

- **Идентификатор приложения** — `appId` в `native/capacitor.config.json`: `studio.relaxgames.verbos` (тот же Bundle ID
  в App Store Connect и имя пакета в Google Play — менять нельзя).
  Android читает его сам (`android/app/build.gradle`), в Xcode-проект его переносит `npm run sync`
  (`scripts/apply-config.mjs`; тест `tests/native.test.mjs` следит, чтобы не разошлось).
- **Версия** — `APP_VERSION` в `js/version.js`: 1.13.0 → версия 1.13.0, номер сборки 11300.
- Не меняйте `server.hostname` / `iosScheme` / `androidScheme`: от них зависит, где WebView хранит прогресс.

## Что как работает

| | iOS | Android |
|---|---|---|
| Озвучка | `@capacitor-community/text-to-speech` (AVSpeechSynthesizer), голос es-ES | тот же модуль (движок синтеза Google): в WebView `speechSynthesis` нет |
| Распознавание | `@capacitor-community/speech-recognition` (SFSpeechRecognizer), стоп после паузы | тот же модуль (SpeechRecognizer): SpeechRecognition в WebView не работает |
| Запись своего голоса | MediaRecorder в WKWebView | MediaRecorder в WebView; разрешение на микрофон — нативным запросом до getUserMedia |
| Покупка | `@capgo/native-purchases`: StoreKit 2 | `@capgo/native-purchases`: Google Play Billing |
| Копия прогресса | файл в `Library/verbos/` | файл в `files/verbos/` |
| Экспорт | файл + меню «Поделиться» (`@capacitor/share`) | то же |
| Импорт | прежнее поле выбора файла | прежнее поле выбора файла (системный выбор документа) |

Тексты разрешений (микрофон, распознавание речи) — `ios/App/App/<язык>.lproj/InfoPlist.strings` на 8 языках;
на Android разрешение RECORD_AUDIO спрашивается при первом нажатии на микрофон.

**Копия прогресса.** iOS может очистить хранилище WebView. После каждого сохранения прогресс (`verbos.v1`, как есть)
и статус Pro пишутся в файл приложения (два файла по очереди: оборванная запись не портит копию). При запуске,
если в localStorage прогресса нет, а копия есть, он возвращается до старта приложения и показывается
«Прогресс восстановлен». Журнал ответов (IndexedDB) в копию не входит.

**Pro.** В магазинной сборке Pro по умолчанию выключен. При запуске и возвращении в приложение статус берётся
у магазина (`Transaction.currentEntitlements` / `queryPurchases`); без сети остаётся сохранённый.
Товар — `PRODUCT_ID` из `js/pro.js` (`verbos.pro.forever`), разовая покупка.

## Покупка без App Store Connect (iOS-симулятор)

В схеме App (`App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`) подключён `ios/App/Verbos.storekit` с товаром
`verbos.pro.forever` (4,99). Запустите из Xcode (Run, ⌘R): лист покупки покажет цену, «Купить» откроет
системное окно StoreKit. Восстановление: Xcode → Debug → StoreKit → Manage Transactions → удалить покупку,
перезапустить, нажать «Восстановить» (или купить снова). Запуск не из Xcode (`simctl launch`) файл StoreKit
не подключает — тогда товара нет и цена не показывается.

## Что сделать владельцу

1. **Идентификатор**: `studio.relaxgames.verbos` (сделано).
2. **Подпись iOS**: Xcode → App → Signing & Capabilities → Team; добавить capability *In-App Purchase*.
3. **App Store Connect**: приложение с этим Bundle ID; In-App Purchase типа *Non-Consumable* с Product ID
   `verbos.pro.forever`, цена, описание, скриншот для проверки; соглашение *Paid Apps*.
4. **Android**: release-сборка подписывается ключом загрузки (upload key) для Play App Signing. Ключ и пароли
   лежат вне репозитория: `~/secure/verbos-upload.jks` и `~/secure/verbos-upload.properties` (`storeFile`,
   `storePassword`, `keyAlias`, `keyPassword`; другой путь — переменная `VERBOS_UPLOAD_PROPERTIES`). Сборка:
   `cd native/android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ./gradlew bundleRelease`
   → `app/build/outputs/bundle/release/app-release.aab`. Ключ потерять нельзя: сохраните копию в надёжном месте.
5. **Play Console**: приложение с этим `applicationId`, загрузить AAB во внутреннее тестирование (без загруженной
   сборки Billing не отдаёт товары); разовый товар (*In-app product*) `verbos.pro.forever`, активировать;
   тестировщики в *License testing* — тогда покупка проверяется без оплаты.
6. Политика конфиденциальности (микрофон, распознавание речи — Apple отправляет речь на свои серверы).
