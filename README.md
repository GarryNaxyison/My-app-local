# Telegram AI English Coach

В разработке для Android — сохранение фраз из диалогов и итогов урока. Нажмите «Сохранить в заметки» и выберите фразу. Повторное добавление сохраняет прежнюю пометку и перевод. Если в заметках уже 80 фраз, освободите место для новой. Фразы с переводом можно выбрать для офлайн-повторения.

В «Практике» на Android под ответом собеседника можно выбрать «Повторить образец» или «Повторить вопрос». Кнопки появляются, когда сервер прислал соответствующие фразы. Тренажёр использует общую голосовую квоту Premium. После упражнения нажмите «Вернуться к диалогу».

В диалоге «Практика» и инструменте «Голос в текст» на Android сначала остановите запись. Её можно прослушать, заменить или удалить. Нажмите «Отправить запись», чтобы получить ответ. При сбое повторите отправку на том же экране. В диалоге набранный текст остаётся отдельным черновиком.

На Android в тренажёрах произношения и аудирования, а также при повторе исправленной фразы остановка записи не отправляет звук. Прослушайте свою запись, при необходимости замените её, затем нажмите «Отправить запись на проверку». Если проверка недоступна, повторите отправку до выхода с экрана. Чтобы перейти к другой фразе без проверки, удалите запись.

В итогах обычного урока Android нажмите «Произнести исправленную фразу», если проверка содержит исправление. В тренажёре можно прослушать образец и проверить произношение по условиям Premium. Прослушивание серверного образца расходует голосовую попытку. Кнопка «Вернуться к разбору урока» открывает прежний результат.

В разработке для Android — [голосовой ответ в обычном уроке](docs/specs/learning-workspace/spec.md). Нажмите «Ответить голосом», запишите реплику и остановите запись. Появятся длительность и кнопка «Прослушать запись». Прослушивание работает локально и не расходует голосовую попытку. Для отправки нужна отдельная кнопка «Отправить запись на проверку». Голос доступен с Premium в пределах дневного лимита. Можно удалить запись и вернуться к текстовому черновику.

В панели владельца в разделе «Учебные маршруты» можно сравнить долю завершивших «Поездку» с долей получивших проверку обычного урока на Android. Для обычного урока учитываются ученики, получившие задание, а затем проверку текстового или голосового ответа за выбранный период. Веб учитывается отдельно.

В панели владельца раздел «Учебные маршруты» показывает спрос на темы отдельно для веба и Android. Темы отсортированы по числу учеников, выбравших сцену в каталоге за период. Переходы из «Поездки» исключены.

В панели владельца откройте «Учебные маршруты» → «Поездка» на Android. За выбранный период видны доля завершивших маршрут среди начавших, открытие ответа и переход в диалог среди завершивших. Веб учитывается отдельно. Офлайн-действия попадают в период получения сервером.

В разработке для Android — [«Поездка»](docs/specs/travel-route/spec.md) и [офлайн-повторение](docs/specs/offline-review/spec.md). Для английского с русским интерфейсом откройте маршрут на главной. В разделе «Офлайн» выберите фразы и слова, сохраните их до отключения интернета. При запуске без сети на экране входа станет доступна сохранённая колода последнего активного профиля. После выхода из аккаунта для доступа потребуется снова войти.

В разработке — [практика из своего текста на Android](docs/specs/text-practice/spec.md). В разделе «Практика» откройте упражнение, вставьте текст, выберите задание и отправьте ответ. Отредактированные слова можно сохранить в PDF для печати.

В разработке — [маршрут «Поездка»](docs/specs/travel-route/spec.md) на экране «Сегодня». В вебе ученик видит цель и подсказку на каждом этапе. В панели владельца можно сравнить завершения маршрута и обычного урока, а также посмотреть, какие сцены чаще выбирают в каталоге.

В разработке — [упражнения по своему тексту](docs/specs/text-practice/spec.md). В веб-разделе «Практика» вставьте текст до 1200 символов, подготовьте вопросы и выберите задание. Слова и переводы можно исправить, сохранить в браузере и распечатать на листе A4.

В разработке — [выбор карточек для повтора без сети](docs/specs/offline-review/spec.md). Откройте колоду, нажмите «Выбрать карточки», отметьте нужные слова, фразы или ошибки на всех страницах и нажмите «Сохранить». Экспорт TXT и JSON включает весь список.

В разработке — [офлайн-повторение в вебе](docs/specs/offline-review/spec.md). Обе оценки карточки сохраняются на устройстве до подтверждения сервера. Для проверки без сети нужна заранее загруженная оболочка и обновлённая колода текущего профиля.

В панели владельца для [эксперимента Premium](docs/specs/premium-transfer-experiment/spec.md) отдельно показаны охват кнопки в веб-приложении, нажатия и подтверждённые покупки после нажатия. Для оценки эффекта сравнивайте общую долю покупателей в обеих группах.

В разработке — [сравнение групп Premium](docs/specs/premium-transfer-experiment/spec.md) в панели владельца. Отдельно показаны покупки, завершение бесплатных уроков, возвраты на седьмой день и расходы на голосовые запросы с известной ценой. Для консольного отчёта храните рядом файлы `tools/premium-transfer-report.py` и `tools/premium-transfer.sql`.

В разработке — [тарифы и дневные лимиты](docs/specs/plan-comparison/spec.md) на Android и в вебе. Если AI-репетитор не смог оценить ответ, ученик может повторить отправку без потери текста.

В разработке — [разбор произношения Android](docs/specs/pronunciation-retry/spec.md). Ученик может прослушать образец, сравнить две попытки на одной фразе и отдельно отработать трудное слово.

В разработке — [ролевые диалоги Android и веба](docs/specs/roleplay-guidance/spec.md). В десяти сценах заданы роли и цели, для английского добавлены первые реплики персонажей. В «Ресторане» можно потренировать заказ блюда с двумя подсказками.

В разработке — [общая очередь повторений и закрепление ошибок в Android](docs/specs/learning-review-queue/spec.md). После исправления пяти типов английских ошибок можно применить правило в новой фразе. Недельная сводка показывает дни занятий, число дополнительных упражнений, последний удачный ответ с устройства и ближайшее повторение. До завершения всех стадий выполняем тесты без выпуска промежуточных версий.

На экране «Сегодня» в Android 1.1.0 и веб-приложении доступен маршрут из трёх шагов. Главное действие учитывает незавершённый урок, подписку, сегодняшние занятия и ошибки. [Правила маршрута](docs/specs/learning-workspace/spec.md) и [изменения Android](docs/specs/android-visual-refresh/spec.md).

В панели владельца доступны графики за 7 и 30 дней, возврат к занятиям через 1 и 7 дней, поступления ЮKassa и Telegram Stars, расходы OpenRouter в кредитах и полнота данных о стоимости. [Методика и ограничения](docs/specs/owner-and-access/spec.md).

[Первый вход и панель владельца](docs/specs/owner-and-access/spec.md). Панель доступна в настройках веб-приложения после задания серверной переменной `NERIVA_OWNER_ID` с числовым идентификатором аккаунта. Без неё доступ закрыт.

Надёжность Telegram: успешные ответы API могут содержать объект сообщения или `true`. Для коротких текстовых ответов GPT-6 отключены рассуждения, расходующие общий лимит токенов. Проверки и ограничения выпуска: [спецификация](docs/specs/telegram-response-reliability/spec.md).

Учебные игры: «Контекст» хранит персональное прохождение и общий банк раундов в SQLite. «Следующая игра» использует непройденное задание, затем создаёт новое через OpenRouter. Подробности — [спецификация игр](docs/specs/learning-games/spec.md).

NERIVA — Telegram-бот и web app для изучения языков с AI-уроками, практикой, голосом, фото-переводом, словарем, ошибками, прогрессом и тарифами Free, Premium и Platinum.

## Учебный веб-интерфейс

Фирменные файлы предоставлены владельцем. Их экспорт, обновление витрины и проверки описаны в [спецификации оформления](docs/specs/official-brand/spec.md). Снимки витрины повторно создаются командой `npm --prefix web-react run e2e -- --grep "capture branded product screenshots" --project desktop-chromium` при установленной переменной `NERIVA_CAPTURE=1` после сборки приложения.

React-приложение находится в `web-react`, результат сборки — в `web`. На ПК разделы доступны в боковой навигации; на телефоне — через четыре основных пункта и каталог «Ещё». Материал и ответ располагаются на одной странице. Главная предлагает начать или продолжить занятие; план AI Tutor сворачивается, история завершённых уроков открывается в рабочей области. Существующие иллюстрации, API, пользовательский прогресс и ключи черновиков сохранены.

Спецификация и критерии: [адаптивное учебное пространство](docs/specs/learning-workspace/spec.md). Сборка: `npm --prefix web-react run build`. Браузерные проверки ПК и телефона: `npm --prefix web-react run e2e`.

## Возможности

- `/lesson` - короткое задание по английскому.
- `/practice` - свободная разговорная практика.
- `/progress` - статистика занятий.
- `/limits` - остаток лимитов на сегодня.
- `/premium` - описание тарифов Free, Premium и Platinum.
- `/buy` - покупка Premium или Platinum через Telegram Stars, YooKassa/СБП, TON или USDT.
- `/invite` - персональная ссылка для приглашения друга.
- `/stop` - остановить текущий режим.
- `/resetmode` - выход из текущего режима.
- Основные действия доступны через кнопки Telegram-меню: web app, уроки, практика, Premium/Platinum, лимиты, инструменты и остановка режима.
- В Premium-меню есть inline-кнопки покупки, приглашения друга, лимитов и возврата назад.
- OpenRouter API для выбора модели под бюджет.
- Без внешних Go-зависимостей: только стандартная библиотека.

В режиме `/lesson` бот дает одно короткое задание, проверяет один ответ и автоматически завершает урок. Для длинной беседы используется `/practice`.

## Монетизация

Тарифы подаются как простая лестница ценности: Free показывает пользу бота, Premium закрывает ежедневное обучение, Platinum продает максимальные лимиты для интенсивной подготовки.

| Тариф | Лимиты и доступ | Месяц | Год |
| --- | --- | --- | --- |
| Free | 5 уроков, 15 сообщений практики, без голосовых функций | 0 ₽ | 0 ₽ |
| Premium | 50 уроков, 200 сообщений практики, 20 голосовых до 30 секунд, голос в текст, перевод услышанного, перевод текста с картинки | 300 ₽ / 150 Stars / около 4.15 USDT | 3000 ₽ / 1500 Stars / около 41.50 USDT |
| Platinum | 100 уроков, 500 сообщений практики, 60 голосовых до 30 секунд, максимальный доступ к AI-диалогам, voice/photo-практике и переводчику | 590 ₽ / 300 Stars / около 8.15 USDT | 5900 ₽ / 3000 Stars / около 81.50 USDT |

Месячная цена Premium указана с учетом стартовой скидки 70%. Оплата доступна в рублях через YooKassa/СБП, Telegram Stars, TON и USDT. Годовая оплата включена для Premium и Platinum.

Цена задается в `.env`:

```env
PREMIUM_STARS_PRICE=150
PREMIUM_YEAR_STARS_PRICE=1500
PREMIUM_RUB_PRICE=300
PREMIUM_YEAR_RUB_PRICE=3000
PLATINUM_STARS_PRICE=300
PLATINUM_YEAR_STARS_PRICE=3000
PLATINUM_RUB_PRICE=590
PLATINUM_YEAR_RUB_PRICE=5900
CRYPTO_USDT_MONTH_AMOUNT=
CRYPTO_USDT_YEAR_AMOUNT=
CRYPTO_USDT_PLATINUM_MONTH_AMOUNT=
CRYPTO_USDT_PLATINUM_YEAR_AMOUNT=
CRYPTO_USDT_RUB_RATE=72
STORAGE_DRIVER=sqlite
DATABASE_PATH=english_coach.sqlite
VOCABULARY_DATABASE_PATH=vocabulary.sqlite
ACTIVATION_KEYS_DATABASE_PATH=activation_keys.sqlite
ACTIVATION_KEYS_FILE=activation_keys.txt
MEMORY_LIMIT_MB=512
OPENROUTER_STT_MODEL=openai/gpt-4o-transcribe
OPENROUTER_PRONUNCIATION_MODEL=openai/gpt-6-luna
OPENROUTER_TTS_MODEL=google/gemini-3.1-flash-tts-preview
OPENROUTER_TTS_VOICE=Kore
MAX_VOICE_SECONDS=30
TELEGRAM_OPS_RECIPIENTS=185156683,@your_admin_username
```

If the explicit `CRYPTO_USDT_*_AMOUNT` values are empty, the bot now asks TonAPI `/v2/rates` for the current USDT/RUB rate using `CRYPTO_TONAPI_BASE_URL`, `CRYPTO_TONAPI_KEY`, and `CRYPTO_USDT_TON_JETTON_MASTER`. `CRYPTO_USDT_RUB_RATE` stays as a fallback when TonAPI is unavailable.

`TELEGRAM_OPS_RECIPIENTS` controls extra owner/admin Telegram notifications, including web bug reports and payment alerts. Use a comma-separated list of numeric chat IDs and optional `@username` channel/group targets. The built-in AsaselD chat ID (`185156683`) is always included and duplicated values are ignored.

### Serial Premium Keys

Activation keys are kept in a separate SQLite database, controlled by `ACTIVATION_KEYS_DATABASE_PATH`, so they do not mix with user progress in `DATABASE_PATH`. The app imports available keys from `ACTIVATION_KEYS_FILE` on startup and before redemption. File lines use:

```text
XXXX-XXXX-XXXX-XXXX 30 premium optional-note
XXXX-XXXX-XXXX-XXXX 365 premium optional-note
```

The key alphabet avoids ambiguous characters (`I`, `O`, `0`, `1`). A redeemed key is deleted from the active key table and written to `activation_key_redemptions`, so it cannot be reused even if the same line remains in the import file.

Generate keys locally or on the server:

```bash
node tools/generate_activation_keys.mjs --count 100 --period month --out activation_keys.txt
node tools/generate_activation_keys.mjs --count 25 --period year --out activation_keys.txt
```

On Ubuntu production the helper can be installed as the root-only `poliglot-keys` command:

```bash
poliglot-keys 100 month
poliglot-keys 25 year
```

It writes `XXXX-XXXX-XXXX-XXXX` keys to a timestamped batch file next to the bot and appends them to `/opt/aibot/activation_keys.txt` for import.

### Web Auth Protection

Set Cloudflare Turnstile keys to add a “not a robot” check to web login, registration, and Telegram profile completion:

```env
WEB_TURNSTILE_SITE_KEY=your_site_key
WEB_TURNSTILE_SECRET_KEY=your_secret_key
```

The web API also applies per-IP and per-session request limits, and the browser briefly locks action buttons after a click to reduce accidental double-submits and button spam.

### Low-memory server mode

Vocabulary is stored in the shared SQLite database at `VOCABULARY_DATABASE_PATH`. Retired multilingual JSON dictionaries are not imported, used as runtime fallbacks, or deployed.

Recommended Linux `.env` values:

```env
MEMORY_LIMIT_MB=512
```

Recommended production build:

```bash
go build -ldflags "-s -w" -o aibot .
```

The shared learning dictionary lives in `VOCABULARY_DATABASE_PATH` SQLite. It is built from validated AI-generated cards and shared across users; new cards are generated for the learner's language and CEFR level only when that pool has no unused suitable word. Do not deploy the retired `data/vocabulary/vocabulary_words*.json` seed files.

AI-filled vocabulary is mutable shared runtime data. Keep `VOCABULARY_DATABASE_PATH` (`vocabulary.sqlite` by default) in place during deployments; the deploy process does not create database backups.

По умолчанию данные хранятся в SQLite-файле `english_coach.sqlite`. Если рядом есть старый `english_coach_data.json`, пустая SQLite-база импортирует его при первом запуске.

Для YooKassa лучше указывать страницу возврата:

```env
YOOKASSA_RETURN_URL=https://api.poliglotai.ru/payment/success
WEB_YOOKASSA_SHOP_ID=1359880
WEB_YOOKASSA_SECRET_KEY=site_shop_secret_key
WEB_PAYMENT_RETURN_URL=https://poliglotai.ru/app?payment=success
```

Caddy должен прокидывать `/payment/success`, `/app`, `/api` и webhook на бота. Для отдельного магазина сайта URL уведомлений в YooKassa: `https://api.poliglotai.ru/yookassa/webhook/`.

## Быстрый старт

1. Создайте Telegram-бота через `@BotFather` и получите `TELEGRAM_BOT_TOKEN`.
2. Создайте ключ OpenRouter: https://openrouter.ai/keys
3. Скопируйте `.env.example` в `.env` и заполните значения.
4. Запустите:

```powershell
go run .
```

On Windows, if `go`, `gofmt`, or a real `python.exe` are installed but missing from `PATH`, run:

```powershell
npm run doctor:tools
```

To persist found tool directories in the User PATH:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/enable-dev-toolchain.ps1 -Persist
```

## Выбор модели

Основные текстовые сценарии, перевод, словарь и текстовая обратная связь по произношению используют `openai/gpt-6-luna` через OpenRouter. Модель можно переопределить переменными `OPENROUTER_MODEL`, `OPENROUTER_TRANSLATOR_MODEL`, `OPENROUTER_VOCABULARY_MODEL` и `OPENROUTER_PRONUNCIATION_MODEL`. STT, анализ аудио и TTS остаются на специализированных моделях.

Voice recognition uses `OPENROUTER_STT_MODEL=openai/gpt-4o-transcribe` through OpenRouter. Pronunciation coaching uses `OPENROUTER_PRONUNCIATION_MODEL=openai/gpt-6-luna`: the model receives only transcript/confidence/fluency JSON and returns learner-friendly feedback, not raw audio.
Text-to-speech uses `OPENROUTER_TTS_MODEL=google/gemini-3.1-flash-tts-preview` and `OPENROUTER_TTS_VOICE=Kore`; the backend wraps OpenRouter PCM output into WAV for Telegram and web playback.

## Как можно развивать до подписки

- Бесплатный лимит AI-ответов в день.
- Pro-режим: больше практики, словарь, повторение ошибок, голосовые ответы.
- Telegram Mini App: красивый прогресс, оплата, личный кабинет.
