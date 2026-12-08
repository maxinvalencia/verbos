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
- **Версия** — `APP_VERSION` в `js/version.js`: 1.14.0 → версия 1.14.0, номер сборки 11400.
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
| Вибрация на ответ | `@capacitor/haptics` (UINotificationFeedbackGenerator / UIImpactFeedbackGenerator) | тот же модуль (Vibrator) |
| Напоминания | `@capacitor/local-notifications` (UNUserNotificationCenter) | тот же модуль (AlarmManager, неточные будильники), канал «Напоминания о занятиях» |
| Просьба об оценке | свой модуль `StoreReviewPlugin.swift` (StoreKit, `AppStore.requestReview`) | свой модуль `StoreReviewPlugin.java` (Google Play In-App Review, `com.google.android.play:review`) |

Тексты разрешений (микрофон, распознавание речи) — `ios/App/App/<язык>.lproj/InfoPlist.strings` на 8 языках;
на Android разрешение RECORD_AUDIO спрашивается при первом нажатии на микрофон.

**Копия прогресса.** iOS может очистить хранилище WebView. После каждого сохранения прогресс (`verbos.v1`, как есть)
и статус Pro пишутся в файл приложения (два файла по очереди: оборванная запись не портит копию). При запуске,
если в localStorage прогресса нет, а копия есть, он возвращается до старта приложения и показывается
«Прогресс восстановлен». Журнал ответов (IndexedDB) в копию не входит.

**Pro.** В магазинной сборке Pro по умолчанию выключен. При запуске и возвращении в приложение статус берётся
у магазина (`Transaction.currentEntitlements` / `queryPurchases`); без сети остаётся сохранённый.
Товар — `PRODUCT_ID` из `js/pro.js` (`verbos.pro.forever`), разовая покупка.

**Напоминания.** Локальные уведомления, без сервера и учётной записи. План (`js/native/remind-plan.js`, чистые функции,
тесты `tests/reminders.test.mjs`) строится на сегодня и 7 дней вперёд при запуске, возвращении в приложение, после
занятия и при смене настроек: свои номера (7100–7120) снимаются и ставятся заново. Время — заданное или обычное время
окончания занятий по журналу (медиана, до четверти часа, 08:00–21:30; без истории 19:00); цель на сегодня выполнена —
сегодня не напоминаем; серия от 2 дней и сегодня ещё не занимались — второе напоминание в 21:00 или через 2 часа после
основного (не позже 21:45); 1–3 дня без открытия — каждый день, потом через день, на 7-й — последнее «больше не
напоминаем»; с 22:00 до 08:00 — ничего. Разрешение спрашивается не при первом запуске, а после первого занятия: сначала
свой лист («Напоминать в 19:15?»), системный запрос — только после «Да»; «Не сейчас» — ещё раз при серии от 3 дней,
потом только из настроек. Настройки (`verbos.reminders` в localStorage) свои у устройства: в экспорт, копии и
синхронизацию не попадают. Нажатие на уведомление открывает «Сегодня».
- iOS: пока приложение открыто, уведомление не показывается (`presentationOptions: []` в `capacitor.config.json`) —
  занятие не прерывается. Запланированное хранит система: переживает перезагрузку и обновление. «Открыть настройки» —
  ссылка `app-settings:`.
- Android: значок `drawable-*/ic_stat_verbos.png` (белый силуэт из `icons/src/adaptive-monochrome.svg`, делает
  `scripts/icon-extras.mjs` в `npm run assets`), цвет `#145F4D`, разрешение POST_NOTIFICATIONS (Android 13+).
  Точные будильники не нужны: SCHEDULE_EXACT_ALARM из манифеста плагина убран, уведомление может прийти на несколько
  минут позже. Плагин хранит план в SharedPreferences и после перезагрузки ставит его снова; после обновления
  приложения будильники могут пропасть до следующего запуска. «Открыть настройки» — свой модуль
  `NotificationSettingsPlugin.java` (экран уведомлений приложения).

**Просьба об оценке.** Системное окно магазина, своих экранов и текстов нет. Правила — `js/native/review.js`
(чистые функции, тесты `tests/review.test.mjs`): занятие от 10 ответов с 80 % верных, серия от 3 дней, с прошлой
просьбы прошло 120 дней. Просим не на итогах занятия, а после возврата на «Сегодня» (`js/native/review-app.js`),
и не в тот раз, когда открывается лист «Напоминать?». Счётчик (`verbos.review` в localStorage) свой у устройства.
Показывать ли окно, решает система: iOS — не больше трёх раз за 365 дней и не тем, кто уже оценил эту версию;
Google Play — по своей квоте. Узнать, показано ли окно, нельзя.
- iOS: в сборке из Xcode окно показывается всегда (оценка не отправляется), в TestFlight — никогда.
- Android: работает только в сборке, установленной из Google Play (подходит внутреннее тестирование).

## Синхронизация и резервная копия

В магазинной сборке нет Gist и токенов GitHub (они остаются только в веб-версии).

- **iOS — iCloud.** Модуль `CloudKV` (`ios/App/App/CloudKVPlugin.swift`, регистрируется в `AppViewController.swift`) —
  хранилище «ключ — значение» iCloud (`NSUbiquitousKeyValueStore`, разрешение `com.apple.developer.ubiquity-kvstore-identifier`
  в `App.entitlements`). Включено само, ничего подключать не нужно: данные идут под Apple ID устройства на другие
  iPhone и iPad. `js/native/icloud.js` подставляет его в `js/sync.js` (`setCloudProvider`), правила объединения те же,
  что у Gist (тесты `tests/cloud-sync.test.mjs`). На приложение iCloud даёт 1 МБ: прогресс в облаке сжат (gzip),
  журнал ответов — за последние 6 месяцев. Без входа в iCloud раздел «Ещё» просит войти, прогресс остаётся на устройстве.
  «Удалить всё» заменяет копию в iCloud пустой. Разработчику эти данные недоступны («Data Not Collected»).
- **Android — резервная копия Android.** `android:allowBackup="true"`: система сама сохраняет данные приложения
  (localStorage WebView и нативную копию прогресса) в Google-аккаунт пользователя и возвращает их при установке на
  новый телефон. Живой синхронизации между двумя Android-устройствами нет.

## Альтернативные иконки (A/B-тест в App Store)

В `ios/App/App/Assets.xcassets` кроме `AppIcon` лежат `AppIcon-Terracotta` (персонаж на терракоте) и `AppIcon-Letter`
(буква ñ на зелёном); `ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = YES` кладёт их в сборку. Приложение их не
переключает — они нужны только для Product Page Optimization в App Store Connect. `npm run assets` трогает только
`AppIcon.appiconset`, эти наборы не перезаписываются.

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
