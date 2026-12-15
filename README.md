# NadvalCyberFly

Сетевой помощник для двух игроков. В комнате доступны ростеры, плоское поле, ролл-оффы, раны, броски, совместное подтверждение фаз и VP, журнал, откат и повтор.

Для импорта введите код YellowScribe и заполните недостающие поля в предпросмотре. Если у вас сохранён JSON ростера в формате YellowScribe, его можно открыть в той же форме и подтвердить без действующего кода. Также можно ввести отряды и модели вручную. Поле показывает подставки и условные контуры корпусов.

NadvalCyberFly сверяет даташиты с локальным каталогом Game Datacards 11-й редакции в `data/gdc-11th`. При подтверждении формирований сервер дополняет профили транспортеров и фракционные ключевые слова даже в уже сохранённых ростерах. Команда `npm run sync:gdc` скачивает новую версию и записывает коммит источника в манифест.

`npm run check:hulls` проверяет справочник размеров и выводит в JSON покрытие инвентаря, список профилей без замера и разделы каталога, где они встречаются.

## Раскладки и миссии

- `TECHLAB_LAYOUTS_FILE` указывает на JSON-массив раскладок. Поля `id`, `name`, `terrain`, `objectives` и `zones` описаны в [схеме поля](packages/protocol/geometry.ts). Координаты и высоты в дюймах. Твёрдые стены описываются многоугольниками `solids` с нижней и верхней границей. У каждой площадки свой контур и высота поверхности.
- `TECHLAB_MISSIONS_FILE` указывает на JSON с названиями, матрицей Force Disposition и вторичными миссиями. Идентификаторы карт уникальны. Можно указать ссылки на описание. Параметр `stagedSelection: true` включает раздельное скрытое подтверждение Force Disposition и вторичных миссий. [Схема миссий](packages/protocol/missions.ts).

Команда `npm run check:config -- layouts.json missions.json` проверяет оба файла без запуска PostgreSQL. Она выводит ошибки контуров и привязок, отсутствующие варианты A/B/C, варианты без зон, целей или террейна и число площадок с приблизительной высотой. Сервер использует тот же валидатор. Флаг `--require-complete` завершает проверку с кодом 1 при отсутствии вариантов, геометрии или подтверждённых высот. Поле `complete` описывает полноту данных по схеме. Происхождение замеров сверяется отдельно.

Для проверки комплекта Battlefields: Armageddon используйте `npm run check:config -- layouts.json missions.json --require-armageddon`. Команда требует 45 вариантов, полную геометрию и ссылки на Event Companion v1.3 или v1.4. Поле `armageddon.candidate` показывает готовность к сверке с источником.

Локальный запуск использует [комплект v1.4](data/armageddon-layout-v1.4.json). Координаты 26 обновлённых раскладок взяты из публичного [Battlemaster Data API](https://api.battlemaster.online/docs) (автор раскладок superwutz), центры целей сняты со схем PDF. Для физических стен и площадок используются приблизительные высоты. Остальные 19 раскладок используют прежнюю геометрию.

Заполненность официальных данных и оставшиеся проверки отслеживаются в [enable-roster-play](openspec/changes/enable-roster-play/tasks.md).

Локальный JSON пака в формате IRONBUILT можно преобразовать командой `node scripts/import-mission-pack.ts input.json SOURCE_URL missions.json`. Укажите ссылку на версию входного файла. Скрипт переносит названия, матрицу и признак Fixed, а также задаёт лимиты пака 2026–27. Условия начисления игроки сверяют с источником.

Команда `node scripts/import-resolved-terrain.ts resolved.json board.json layouts.json` преобразует пользовательский вывод 40kdc terrain resolver. Файл `board.json` содержит поля раскладки без `terrain` и необязательный объект `measurements` с категориями, замерами, секциями и площадками по идентификаторам деталей. Координаты указываются в дюймах в системе поля 60 × 44. Для верхней детали укажите `measurements[идентификатор].height` и при необходимости `estimatedHeight: true`. Зоны, цели и пары миссий задаются в метаданных. Результат можно передать в `check:config` вместе с паком миссий.

## Локальный запуск

Для передачи проекта и запуска без отдельной установки Node.js и PostgreSQL используйте [инструкцию к переносимому архиву](PORTABLE.md).

Понадобятся Node.js 22.18+ и PostgreSQL. С Docker Compose из корня проекта:

```sh
npm ci
docker compose up -d
npm run build
npm run dev
```

Откройте http://127.0.0.1:4233 в двух отдельных профилях браузера. Команда `npm run dev` загружает раскладки Armageddon и пак миссий 2026–27 из репозитория. При использовании существующей PostgreSQL задайте `DATABASE_URL` для отдельной базы проекта. Сервер создаёт таблицы при запуске. Для внешнего доступа используйте HTTPS и `SECURE_COOKIE=1`.

## Поведение стандартного бота

По умолчанию бот ищет безопасную передовую позицию, ведёт бой ради выгодного размена или VP, оценивает ответ противника и отдельно выполняет задачи матчевого плана. Состав штатного профиля и откат: [единый профиль](data/AI_EXPERIMENTS.md). Описание, тестовый режим и диагностические переключатели: [профиль безопасного натиска](playtest/aggressive-policy.md).

## OpenClaw

Локальный OpenClaw использует корень репозитория как рабочую папку и берёт ключ OpenRouter из переменной `OPENROUTER_API_KEY`. Настройки и сеансы находятся в `.openclaw-local/`. При запуске шлюз слушает только `127.0.0.1:18849`. На Windows для служебных блокировок OpenClaw требуется доступ на запись в `%LOCALAPPDATA%\OpenClaw\locks`.

На этой машине установка уже есть внутри репозитория. Проверить её можно командой `./scripts/openclaw.ps1 --version`.

Для установки на новой машине откройте PowerShell в корне репозитория. Временно добавьте локальный Node в начало `PATH`, чтобы его использовали и npm, и скрипты установки пакетов.

```powershell
$env:npm_config_cache = Join-Path $env:TEMP 'wh40k-openclaw-npm'
npm.cmd install --prefix .openclaw-local/runtime --no-audit --no-fund node@24.22.1
$npmDirectory = Split-Path -Parent (Get-Command npm.cmd).Source
$runtimeDirectory = (Resolve-Path .openclaw-local/runtime/node_modules/node/bin).Path
$previousPath = $env:Path
try {
    $env:Path = "$runtimeDirectory;$previousPath"
    node --version
    node (Join-Path $npmDirectory 'node_modules/npm/bin/npm-cli.js') install --prefix .openclaw-local/cli --no-audit --no-fund openclaw@2026.12.1
} finally {
    $env:Path = $previousPath
}
```

Запуск шлюза и открытие панели из отдельного терминала:

```powershell
./scripts/openclaw.ps1 gateway run
# Во втором терминале
./scripts/openclaw.ps1 dashboard
```

## Проверка

На работающей PostgreSQL и при остановленном приложении:

```sh
npx playwright install chromium
npm run build
npm test
```

Для установленного Microsoft Edge задайте `PLAYWRIGHT_CHANNEL=msedge`. Требования к полной версии находятся в [SPEC.md](SPEC.md).

Расширенный сетевой тест `tests/saved-armies.spec.ts` использует два сохранённых нормализованных ростера. Передайте путь к JSON-массиву из двух ростеров в `TECHLAB_SAVED_ARMIES` и запустите сервер с тестовыми файлами `tests/fixtures/layouts.json` и `tests/fixtures/missions.json`. Этот сценарий рассчитан на приёмочную пару из 31 отряда и 103 моделей. Без этого файла тест пропускается.

### Игра против локального Codex

[Настройка и скиллы для партии с локальным Codex](docs/local-codex-game.md): случайный ростер Listhammer или выбранный ростер, игрок в браузере и одна сессия Codex на все пять раундов.
