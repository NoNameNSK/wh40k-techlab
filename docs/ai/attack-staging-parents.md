# Проспективные партии для сравнения разных конечных позиций движения

Это новый тренировочный источник, не независимый допуск. Сравнение
reform против request уже показало, что действующая эвристика выбирает
выгодное движение; оно не выявляет, какая конечная позиция одного
отряда лучше другой. Поэтому в этой серии будущая альтернатива —
**другое законное reform того же отряда**, а не pass/request.

## Заранее закреплённый набор

`scripts/practice/attack-staging-parents.ts` (SHA
`bf830f873826512d1090628f453bbd72626f885e6d3d4641298eb6568683e5d0`)
использует только четыре ранее проверенных открытых тренировочных
комбинации: Tyr/Necron Starshatter p21, EC/SM Ironstorm p12,
Tyr/Necron Destroyers p13, EC/SM Armour p22. Точные roster/mission/layout
keys проверены против актуального списка только непрозрачных
зарезервированных ключей:
`.practice-artifacts/reserved-scenario-keys-only-v3.json`, SHA
`763321aceba6fa7884c802af43236380f9f0d0aeb72be9211f57306b7cd0d5f1`.
Все четыре совпали с ранее проверенными тренировочными ключами и
не пересеклись с независимыми. Результаты независимых игр не читались.

План зафиксирован на 7f99096 (исправленный gameplay 6edd769):
`.practice-artifacts/attack-staging-parents-v1/plan.json`, canonical SHA
`462fb1679020a7e527ccc0f0238e0ea6ab0806f1e2ae9c3d8e62475ec0296843`.
Split SHA `01b9d05f7d2d85399303a1cdcbd8e4fc90c98078567aafe0524851abc406502a`.
16 уникальных родителей, по 8 train/validation; на каждый matchup
по две партии в каждом split, зеркальные стороны, соответствующие
стили и assessed actor. В каждом split заранее 4 attack-staging и
4 mission-staging. Отличающиеся fixed seeds, никакой замены по
результатам. Оба игрока используют действующий legacy heuristic.
600 мс на решение, 700 команд, 180 секунд на партию.

## Фактический результат

До партий: точный импорт ростеров/вооружения, candidateCoverage,
выбор миссии/раскладки, rolloff, законная первая постановка в
обеих ориентациях каждого сценария; 8/8 setup replay,
112/112 команд.

Все 16 исходных партий терминальные, без незавершённых, незаконных
действий, fallback или расхождения выбранной policy. 4912/4912
точных replay-команд. Семена и фактические команды:

| Parent | Split | Family | Seed | Commands |
|---|---|---|---:|---:|
| 0 | train | attack | 1820013 | 292 |
| 1 | train | mission | 1820037 | 259 |
| 2 | train | mission | 1820071 | 309 |
| 3 | train | attack | 1820093 | 316 |
| 4 | train | attack | 1820119 | 316 |
| 5 | train | mission | 1820147 | 312 |
| 6 | train | mission | 1820171 | 299 |
| 7 | train | attack | 1820199 | 345 |
| 8 | validation | attack | 1820223 | 251 |
| 9 | validation | mission | 1820249 | 258 |
| 10 | validation | mission | 1820271 | 304 |
| 11 | validation | attack | 1820297 | 341 |
| 12 | validation | attack | 1820319 | 352 |
| 13 | validation | mission | 1820343 | 348 |
| 14 | validation | mission | 1820371 | 298 |
| 15 | validation | attack | 1820393 | 312 |

Файл summary SHA
`13b71eef0d8f4e5cb573d4fa5aec572f9f74dc2f78e874eb344b7e148bb68f01`.
Все родительские полные ленты, исходные назначения и setup tapes
сохранены в `.practice-artifacts/attack-staging-parents-v1/`.
Это только исходные данные, не фактические метки сравнения разных
позиций и не результат обученного бота.

## Последующая стадия — не запускалась

Максимум один слот на заранее заданного родителя/acting seat/family,
первые 12 действительных окон нормального reform; исходный reform
и отдельный законный reform того же отряда, конечные точки ≥1″
друг от друга. Attack family: фактическая видимая вражеская цель и
допустимая target-specific staging позиция. Mission family: не
домашняя назначенная цель и допустимая позиция для её контроля.
Ни request/pass, ни подстановка другой family, ни отбор по outcome.
При отсутствии подходящей альтернативы родитель исключается,
исходный split сохраняется. До выбора закрепить target-specific
prototype, ranking и tie-break, не использовать будущие исходы.

Два общих свежих continuation seeds 1824003/1824033; максимум
64 ветви; два завершённых scoring/turn-end окна соперника после
исходного действия либо настоящий terminal. Все четыре ветви
должны закончиться одним типом endpoint и точным replay, иначе
целиком исключить сравнение. Отдельно фиксировать реальные атаки
выбранного отряда по конкретной цели, присутствие/вклад в OC/
контроль, VP и terminal. Геометрия — предвыбор, не метка успеха.
Selector и ветви пока не запускались: нужны зафиксированный
prototype и разрешение на отдельный тяжёлый запуск.

## Фактический target-aware selector

После фиксации opt-in engine candidate generation
`combatGeneration: 'target-aware-v1'` на 53455c6 (legacy default
не менялся) выполнен только выбор, не продолжения. Все 16 исходных
лент вновь полностью точны, 4912/4912 команд.

Детерминированный offline selector использует существующий
`buildSoftCombatIntents` лениво после первой ordinary rotation,
`expanded:false`, 64 кандидата /192 engine probes, фиксированный
planner seed, без wall-time обрезки. Только actual normal reform
и отдельный same-unit experimental target-aware reform ≥1″ друг
от друга, обе команды проверены независимым авторитетным preview.
Для каждой альтернативы записаны конкретные видимые source/target
model и target unit, индекс и печатный профиль weapon, исходная
feasibility, наблюдаемая текущая lane/charge lower bound либо
условная следующая возможность, actual/alternate preview,
различие target-specific gap/feasibility. Mission family также
требует не-домашнюю назначенную цель и измеримое различие
goal arrival/progress. Геометрическая feasibility — не
реальная метка атаки. Из первых 12 окон берётся самое раннее
допустимое; альтернативы ранжированы неизменённой legacy
эвристикой, затем SHA. Никаких результатов продолжений не было.

13 выбранных независимых родителей:
train attack4/mission3, validation attack3/mission3.
Parent1/9 не имели target-aware same-unit предложения в
рассмотренных окнах; parent8 имел предложение без подходящего
различия требуемой feasibility. Все три отсутствующих родителя
остались в исходных split, не заменены. Запланировано 52
реальные ветви, пока не запускались.

План canonical SHA
`7ad1adbdca4e001a0d8db3b490c8ea74b1fa76d06d4f4cbee2045adec9908087`,
selections file SHA
`20b66664326a19f1cb38aa76d357a92985920a9d7eaa0193d4f7b779ffdded4f`,
путь `.practice-artifacts/attack-staging-opportunities-v1/`;
точный исходник `scripts/practice/attack-staging-opportunities.ts`
SHA `16cd869ed24ea01382147f690f766423f008539b97c8dbaeaf72ed03c1b57944`.

Отдельная read-only deployment-cap проверка для всех 13 фиксированных
слотов на том же target-aware generator и seed, maxCandidates24 /
230 probes, без wall deadline (явный offline режим): исходное и
альтернативное действие присутствуют 13/13. Это не доказательство
доступности при строгом live deadline 3 секунды и не оценка силы.
Выбранные ID не менялись. Диагностика
`deployment-cap-diagnostic.json` file SHA
`3a74506bacaf8d44acf9ec4e9ef03c494180ad64d1aec9573d9c75b91d5be442`;
исполнитель `scripts/practice/attack-staging-live-cap.ts` SHA
`b873645244a130965007909658a133d3d5baf7bfe4c13ef062fc807ebce05926`.
Никаких continuation labels, обучения или независимых результатов
на этой стадии не использовано.

## Фактические сравнения разных reform endpoints

Все 52 запланированные ветви выполнены на 53455c6 с теми же
legacy styles обеих сторон после принудительного первого reform
(без opt-in генерации в дальнейших ходах). 600 мс/256 simulations,
420 команд /180 секунд на ветвь. 13/13 решений, 52/52 exact replay,
6543 фактические команды. Все сравнения дошли до второго
действительного окна завершения хода соперника, без незавершённых
ветвей, повторного выбора/перезапуска. 26 групп/24 информативные.
13 информативных независимых родителей; по family/split:

| Split | Family | Parents | Informative seed groups |
|---|---|---:|---:|
| train | attack | 4 | 7/8 |
| train | mission | 3 | 6/6 |
| validation | attack | 3 | 6/6 |
| validation | mission | 3 | 5/6 |

Исходные 16 назначений (включая три отсутствующих выбора) сохранены.
Набор `.practice-artifacts/attack-staging-branches-v1/comparisons.json`
SHA `e3c82e9808f248f61a5803cb0c4d751f158c71ece82a718282eb3daec9980805`,
файл summary SHA
`7c727966db59971828e38549c52df9f49e579563201c9d8b6f1c1b70a232d415`,
execution plan SHA
`af4e975f4c97c19daf22d7a43ea5653181265594c06050e713dc3751069a8f08`,
исполнитель `scripts/practice/attack-staging-branches.ts` SHA
`9a8feb1381fad92ca8aee2387e32890f1737a45e6c65851181e898822c645e77`.

Реальная альтернативная target-aware позиция против исходной
incumbent позиции по VP (общие seeds): лучше15/хуже9/равно2;
train 8/5/1, validation 7/4/1; attack 7/6/1, mission 8/3/1.
Это не независимая оценка силы, не proof преимущества новой
policy; один и тот же последующий legacy игрок в двух arms.
В отличие от прежнего reform-vs-request это сравнение разных
законных позиций одного отряда.

Отдельные реальные аудиты:
- принято/разрешено 20 целевых атак после альтернативы против
  14 после incumbent, все 34 разрешённых dice pools с точной
  attribution source/target IDs. Hits 43 против 42, wounds 32
  против 25, target damage lost 36 против 18.
- assigned objective на endpoint: 1 против 2; хотя бы в одном
  actual scoring window: 4 против 7. Зафиксированы конкретные
  contributor IDs, holder/successor, CP и фактические потери.
- Успешное перемещение в чардже отмечается движком в reform,
  а `finishCharge` обозначает завершение без перемещения. Поэтому
  отдельный read-only точный replay по 37 ветвям с командами чарджа
  выбранного отряда подтвердил 37/37 и зафиксировал 7 реальных
  успешных matched charge transitions: 4 после альтернативы /
  3 после incumbent; failed 10/5. По остальным 15 ветвям явно
  отсутствовали такие команды. Реальные перемещения 3.30–10.21″
  записаны по моделям. Это исправление только вспомогательной
  метрики charge, исходные primary labels **не изменены**.
  `charge-displacement-audit.json` SHA
  `c71118c91f30c68ce0ad8ff75d08478e51ecc0bc6db1c27aa2af6b23bc3463fc`;
  скрипт SHA `53b615f583291171da92c002120cce0a338f27e28128a60425788f6710cc9109`.
- `metric-summary.json` SHA
  `bace1e006ad8dffcdf07b69847ba77601dcb1e1780aa3025f393f3c9952a6fa4`.

Ни атакующие окна, ни геометрические move/charge lower bounds не
подменяют VP/terminal labels. Набор передан отдельному заранее
спланированному offline ranker, но этот этап не обучал и не
продвигал модель, не использовал закрытые данные.
