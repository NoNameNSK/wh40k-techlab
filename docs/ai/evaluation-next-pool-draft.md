# Черновик нового независимого пула после раскрытия V6 и V3

Статус: **план и реальная регистрация 8/8, не закрытая серия**.
Ни одного хода, матча, выбора по исходу или чтения старых game results
при формировании этого пула не выполнялось. Источник — исходные
GDC-ростеры, официальные страницы Armageddon, ранее определённые
описания армий, и только два старых манифеста (для исключения ключей).

Предыдущие закрытые серии:

* V6 `closed-v1/manifest.json`, SHA256 `830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999`
* V3 `closed-v3/manifest.json`, SHA256 `87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850`

Все восемь их scenario keys раскрыты, включая незавершённые назначения.
Они никогда не используются снова как независимые закрытые сценарии.
Проверка предыдущих манифестов — SHA точных байтов, схема и canonical
fingerprint. Не используются их оценки или счёт. Новый пул образуется
из других пар фракций, Tyranids/Adeptus Astartes и Emperor’s
Children/Necrons; также не пересекается по парам с расширенным
обучающим набором Tyranids/Necrons и Emperor’s Children/Adeptus Astartes.

## Фиксированный порядок

| ID | Армия 1 (detachment, disposition) | Армия 2 (detachment, disposition) | Страница | Первичные |
|---|---|---|---:|---|
| fresh-tyr-sm-a | Tyranids, Crusher Stampede, Purge the Foe | Adeptus Astartes, Ironstorm Spearhead, Purge the Foe | 25 | Meatgrinder / Meatgrinder |
| fresh-ec-nec-a | Emperor’s Children, Elegant Brutes, Take and Hold | Necrons, Awakened Dynasty, Take and Hold | 9 | Battlefield Dominance / Battlefield Dominance |
| fresh-tyr-sm-b | Tyranids, Talons of the Norn Queen, Take and Hold | Adeptus Astartes, Gladius Task Force, Take and Hold | 11 | Battlefield Dominance / Battlefield Dominance |
| fresh-ec-nec-b | Emperor’s Children, Frenzied Host, Reconnaissance | Necrons, Starshatter Arsenal, Priority Assets | 48 | Search and Scour / Vanguard Operation |
| fresh-tyr-sm-c | Tyranids, Crusher Stampede, Purge the Foe | Adeptus Astartes, Stormlance Task Force, Reconnaissance | 30 | Consecrate / Triangulation |
| fresh-ec-nec-c | Emperor’s Children, Court of the Phoenician, Purge the Foe | Necrons, Awakened Dynasty, Take and Hold | 13 | Immovable Object / Unstoppable Force |
| fresh-tyr-sm-d | Tyranids, Talons of the Norn Queen, Take and Hold | Adeptus Astartes, Ironstorm Spearhead, Purge the Foe | 14 | Immovable Object / Unstoppable Force |
| fresh-ec-nec-d | Emperor’s Children, Spectacle of Slaughter, Disruption | Necrons, Starshatter Arsenal, Priority Assets | 42 | Extract Relic / Locate and Deny |

Реальная проверка `candidateCoverage`, `describeEvaluationScenario`,
`bootstrapPractice` только для двух команд регистрации ростеров в
каждой перестановке мест выполнена для всех 8/8; отклонений 0, 16
успешных процедур регистрации (32 команды). Восемь уникальных
scenario keys, отсутствие пересечения с union восьми раскрытых
ключей. Не проверялось фактическое завершение партии и тактическое
качество. Армии взяты из GDC ba562bb8 с проверенными реальными
профилями, оружием/численностью/footprint и detachments, а не
сгенерированы на основе исходов. Предопределённый opening seed
SHA-prefix `techlab-fresh-pool-v1:opening-only:<id>` используется
только для выбора первого места по двум roll-off.

Детальные артефакты: `.practice-artifacts/fresh-eval-pool-draft-v1.json`
(draft fingerprint `b6e770a925b0d43504a76eaa88214bdfcf2321a51236f6b776cd430ea7cf972d`).
Это бумажный план, который нужно зафиксировать в исходниках и
перепроверить на окончательной версии после исправлений обязательных
окон. Он не является доказательством силы бота.

## Реализация после разрешения root

1. Явный, версионированный выбор пула (например `--pool fresh-v1`),
   одинаковый при pilot/closed/recheck. В исходниках — неизменяемый
   список восьми вышеописанных случаев; существующие pilot-case
   определения оставить отдельно. Не выбирать случайно новый случай
   и не исключать его по результату. При registration failure до
   seal сохранять причину, затем выбирать только по фиксированному
   порядку оставшихся; если меньше требуемого размера — блокировать.
2. Обобщить исключение старых манифестов до списка проверяемых пар
   path/SHA (например повторяемые `--exclude-closed-manifest P --exclude-closed-sha256 H`,
   число путей/хешей строго одинаковое). Для нового пула обязательна
   передача **обоих** предыдущих hash; при любом отсутствии блокировать,
   при несовпадении schema/hash/fingerprint — блокировать. Союз всех
   scenario keys исключается до выбора первых N. Запрет повторных
   путей/хешей и проверка перекрытия между sealed groups.
3. До первого назначения хранить точные байты обоих старых файлов в
   каталоге `prior-closed-manifests/<sha>.json` и immutable scope
   v2: версию нового пула, его ordered full keys и digest, old list
   SHA/fingerprint, union excluded keys, ordered eligible keys,
   selected keys, fingerprint нового манифеста. Execution envelope
   должен ссылаться на scope hash. При независимой проверке заново
   верифицировать каждую копию, union и первоначальный порядок;
   отсутствующий, незапечатанный или изменённый scope — ошибка.
4. Для кандидатной модели удостовериться, что исходный dataset split
   совпадает с model.splitManifestSha256. Если дальнейшее обучение
   использует новые cross-pairs, расширить lineage reader для точных
   source-provenance records каждого тренировочного/валидационного
   сценария; никогда не вычислять lineage из таймингов/очков/меток.
   Текущий reader корректно принимает только исходную фиксированную
   сценарную идентичность. Не ослаблять этот fail-closed контракт
   при неизвестном тренировочном scenario ID.
5. Повторить calibration восьми игр на окончательном frozen runtime
   после исправления compulsory windows. Те же равные бюджеты
   3000ms, 256 simulations, 600 decisions, 180s/game, target effect
   .30, min4 и grouped sizing; если выборка требует >8 независимых
   сценариев, отчёт blocked, не изменять порог и не уменьшать размер.
   Затем seal первые N новых групп (4 назначения на группу) после
   независимого выбора модели только по обучающим/валидационным
   данным. Не проверять закрытые игры заранее.
6. Независимый второй проход exact engine replay и отчёт. Любое
   прерывание/illegal/invalid завершается сохранённым отказом, а не
   выборочным переигрыванием. Даже если серия неполна/невалидна, все
   её предзаданные scenario keys считаются раскрытыми и выводятся из
   будущего holdout. Не tuning по closed. Не активировать кандидата
   без strict gate, независимо от сырых побед.

До разрешения root никаких новых исходников evaluator, матчей или
моделей не запускать; план существует отдельно от текущего runtime.

### Fresh-v5 source-only reservation and prospective sample size

Fifteen of 30 source candidates from three separately predeclared
source-only batches are eligible; all eligible cases retained in fixed
source order, no within-batch substitution. Six factions, nine mission
pairs, catalogue-composed 390–440 point lists (not competitive human
or Listhammer lists). Both roster swaps and both actual first-player
rolloff outcomes were verified: 60/60 exact setup replays, 1504 accepted
commands, stopped before gameplay. All 15 keys are disjoint from the
33 prior closed/pilot/disclosed-design keys and eight prospective new
curriculum keys. Fifteen source exclusions remain in the evidence
(inexact mandatory kit or missing measured hull/FRAME, no invented data).
Raw combined source pool SHA256
`fb3ff404ded086e3b6fbe510886b061282ea573fd9d97ae74b6f9cc0f2ddbad7`,
key reservation `db66b0d8e91c1d550f4fcf6d86952a2c36bfe522aec3028e4eac1a0a7c6ac85c`.
The source draft is not yet an executable closed evaluator pool.

Prospective hypothetical 4/6/8 group sensitivity (2000 simulations per
combination, fixed seed27012027; exact grouped bootstrap 10000 seed72431,
no historical closed outcomes) demonstrates low sensitivity for modest
advantages; increased independent groups help but do not guarantee power.
To avoid selecting a favorable subset, **fix all 15 new groups, 60 mirrored
games**, minimum15, same target0.30, strict grouped CI lower bound >0,
all existing integrity/budget criteria. If the prospective sizing gate
requires more groups, block or expand source-only BEFORE opening the
closed seal; no reductions, retries, or early stops after outcomes.
This is a source reservation, not current candidate admission or a claim
of measured strength. The separate draft evaluator must bind exact setup
proofs and six prior manifests before any actual run. Disclosed curriculum
uses separate reserved eight keys; no leakage from the source pool.
