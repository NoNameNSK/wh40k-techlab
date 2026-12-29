# Исполнение плана ростера: открытые матчи Intent V3

**Завершён описательный анализ шести матчей.** Источники — ровно шесть уже завершённых открытых матчей `.practice-artifacts/policy-comparison-intent-v3/`, summary SHA256 `9c404593d23e4bbccbdb368758789b7d19e06899707a28b70e94473c836d6817`. Модель и решение селектора уже зафиксированы; результаты данного ретроспективного разбора не используются для переподбора. Независимые/закрытые игры не читаются.

Скрипт `scripts/practice/analyze-plan-execution.ts` до вычисления метрик записал неизменяемый план с исходными SHA, определениями метрик и runtime hash. Все игровые состояния восстанавливаются точно из фактических команд/бросков, сверяются snapshot digest, источник VP и финальный digest. Никаких альтернативных боевых команд или нового обучения.

## Что именно измеряется

- **План:** на первом достоверно наблюдаемом начале каждой собственной command phase, когда pre-battle закончен, строится тот же детерминированный `buildTurnPlan` из маскированного состояния игрока. Это ретроспективный план текущей стратегии, а не доказательство, что обученная поправка «думала» именно так.
- **Исполнение цели:** у назначенного живого отряда на поле с конкретным objective сравниваются начало и последний собственный phase4 snapshot перед переходом к следующему ходу или завершению боя. Используются точная геометрия базы в objective range и эффективный OC движка. Для hold/capture/mission proxy выполнен, если назначенный отряд присутствует и цель контролируется своей стороной; для deny — присутствует и враг не контролирует. По задачам и окнам (turn-end/next-command/battle-end) отдельные знаменатели. Proxy не равен начисленным VP и не означает, что поздний deadline нарушен на этом ходу.
- **Новые держатели:** среди назначенных на objective отрядов первоначально вне зоны — сколько реально дошло и сколько одновременно удерживало контроль. Среди назначенных hold, первоначально на своём маркере — сколько сохранили позицию и свой контроль, отдельно контроль всей стороны. Смена держателя считается только при наблюдаемом исчезновении предыдущего назначенного держателя между собственными ходами и новой задаче на тот же objective; не выводим намерение из случайного нахождения отряда на маркере.
- **Движение:** фактические принятые команды со сменой координат живых моделей, отдельно movement phase, charge phase и остальные/реактивные движения. Уникальные отряды на собственный ход. Не измеряем «идеальный маршрут» или безопасность, не выдаём промежуточный draft за гарантированную эффективность.
- **Атака:** фактические декларации shooting, melee (учитывая `proposeShot.mode=melee`) и charge; не количество попаданий. Соответствие назначенной цели и первой focus target в стартовом плане только в тех собственных ходах, где цель ещё жива и на поле в момент декларации. Два разных дружественных источника деклараций по одной цели за ход — прокси концентрации, не доказательство синергии или причинной выгоды. Отдельно учтём реальные изменения ран, уничтожения/возвращения отрядов и стоимостное приближение по доле их оставшихся ран. Эти изменения относятся к пострадавшей стороне, не приписываются игроку, подавшему approve, поскольку это может быть чужая атака, самоповреждение или эффект правил.
- **Миссии и CP:** фактические команды начала миссионного действия, назначения/охраны, явные стратагемы/перебросы; фактически наблюдаемые суммарные уменьшения и увеличения CP (одновременные траты и возвраты могут взаимокомпенсироваться). Фактические primary/secondary VP из событий с указанием стороны и источника, независимо от того, чей approve вызвал начисление. Контроль отрядом на маркере — дополнительный критерий, не замена фактическим VP.
- **Расстановка:** первый общий снимок боя после pre-battle, включая возможные Scouts/redeploy. Для каждого живого отряда на поле — минимальный зазор от базы до зоны ближайшей нейтральной/forward цели и минимальный зазор до видимых баз противника. Не считаем резервные/погибшие отряды и не выдаём прямую геометрическую дистанцию за законный маршрут или безопасность. Знаменатель живых отрядов явный.

Всего ожидается 6 матчей, 12 участий, 60 собственных ходов. В агрегате каждый режим участвует в четырёх партиях (20 собственных ходов); отдельно будут даны результаты по местам/ростерам, чтобы не спутать различия сторон с алгоритмом. Это описательная выборка из двух раскрытых seed и одной пары ростеров, не статистическая причинная оценка силы. Нулевой знаменатель означает, что для данной механики подходящей ситуации не было, а не нулевое качество.

## Фактические результаты

Все 6 матчей, 1660/1660 команд и финальные digest совпали при точном replay. Зафиксированы все 60 собственных ходов (по 10 на матч), 0 случаев изменения геометрии/ран/OC непосредственно при переходе от последнего собственного snapshot к следующему ходу. Следовательно, определённый выше конечный proxy не искажается переходом. Неизменяемый план анализа SHA256 `ea51cbf2ed3586de97736fbef236aefdacb24df9ae44406fb22a85449822fad5`; итог `.practice-artifacts/intent-v3-plan-execution-v1/summary.json` SHA256 `20e4aa5d9f63a1c2cf25e10c94d3c2573a211163f4a3687222ac72d668fcb823`.

| Метрика (4 участия, 20 ходов на режим) | baseline | Intent V3 без поиска | Intent V3 + search |
|---|---:|---:|---:|
| Отрядо-ходы с движением в своей movement phase | 60 | 35 | 50 |
| Отрядо-ходы с движением в своей charge phase | 5 | 0 | 1 |
| Декларации shooting / melee / charge (все) | 15 / 7 / 11 | 15 / 6 / 5 | 9 / 5 / 9 |
| Декларации атаки в свой ход | 31 | 23 | 20 |
| Назначенная цель атаки соблюдена / ещё доступна | 1/12 | 6/13 | 5/16 |
| Первая focus target соблюдена / ещё доступна | 3/31 | 8/23 | 3/20 |
| Цели противника с ≥2 дружественными источниками деклараций в ход | 7 | 5 | 0 |
| Действия начала/назначения миссий | 10 | 8 | 3 |
| Наблюдаемые уменьшения CP / увеличения | 7 / 52 | 7 / 50 | 1 / 52 |
| Gross потерянные раны | 29 | 43 | 28 |
| Gross потерянный материал (приблизительные points) | 587,0 | 659,9 | 423,9 |
| Пересечения полного уничтожения отряда | 4 | 4 | 4 |
| Средний оставшийся материал на участие, points | 300,75 | 282,52 | 341,52 |
| Фактические primary / secondary VP | 97 / 54 | 112 / 62 | 112 / 34 |
| Целевой proxy назначенного отряда | 12/67 | 13/66 | 12/62 |
| Новый приход в зону цели / назначен из-за пределов | 3/58 | 3/55 | 8/58 |
| Hold retention / стартовал на своей контролируемой цели | 5/5 | 8/8 | 1/1 |
| Наблюдаемая замена исчезнувшего держателя, восстановившая контроль | 0/0 | 0/0 | 0/2 |
| Среднее сокращение зазора назначенного отряда до цели (измерено) | 1,90″ (65) | 1,52″ (66) | 1,85″ (61) |
| Средний зазор расстановки до forward scoring range (14 отрядов каждый) | 8,52″ | 8,52″ | 10,11″ |
| Средний зазор расстановки до видимой вражеской базы (14 отрядов каждый) | 28,22″ | 28,22″ | 29,67″ |

Дополнительно: явные команды переброса 4/6/1; явные команды стратагемы по указанному критерию отсутствуют, что **не исключает** оплаты встроенных эффектов/реакций, поскольку CP менялись. Нулевая доля замены в первых двух столбцах — отсутствие подходящей наблюдаемой возможности по строгому определению, не подтверждение навыка. Поиск дважды назначил нового держателя после исчезновения старого, но новый назначенный отряд не дошёл к концу соответствующего хода.

### Исполнение назначений с учётом их типа и срока

| Proxy достигнут / назначений | baseline | Intent V3 без поиска | Intent V3 + search |
|---|---:|---:|---:|
| Capture | 2/29 | 2/28 | 5/32 |
| Deny | 1/26 | 2/23 | 2/23 |
| Hold | 5/8 | 8/9 | 3/5 |
| Mission | 4/4 | 1/6 | 2/2 |
| Deadline turn-end | 7/33 | 2/26 | 0/14 |
| Deadline next-command (ранний progress proxy) | 4/22 | 8/28 | 10/38 |
| Deadline battle-end (ранний progress proxy) | 1/12 | 3/12 | 2/10 |

Важно: mission proxy означает присутствие/контроль, а не успешное выполнение тематического действия; это отдельно видно по начисленным VP. Окно battle-end у игрока, ходящего первым в 5-м раунде, оценивается ещё до ответного хода. Все назначения с более поздним deadline оцениваются как промежуточный progress, а не нарушение условия. Для полного сравнения составов и мест в артефакте `summary.json` присутствует `byModeSeat`: например, сокращение числа движущихся отрядов у V3 наблюдается на обоих ростерах (16 против 25 на seat1, 19 против 35 на seat2), а не только в одной случайной расстановке.

### Критический вывод и дальнейшая гипотеза

V3 без поиска здесь набрал больше реальных VP и чаще бил по цели из стартового плана, но манёвр не стал доказанно агрессивнее: 35 против 60 отрядо-ходов движения, пять charge declarations без единого зафиксированного перемещения в charge phase, новый приход на цель 3/55. Взятие назначенных целей осталось слабым, особенно на ближайшем turn-end deadline. При этом сохранение уже удерживаемых целей и приоритет цели атаки выглядят лучше. Материала V3 потерял больше, а не меньше; это не доказывает, что каждый такой размен был выгодным, хотя итоговый VP в этой серии вырос. Расстановка V3 и baseline в данной паре игр по выбранным прокси одинакова.

Особенно показателен состав ретроспективных стартовых назначений: plain V3 — 66 задач (28 capture, 23 deny, 9 hold, 6 mission), **все 56 назначений отрядов ролей assault/fire-support получают задачу на objective**, ни одного отдельного engage/fire-support assignment. Baseline — 57 из 58 аналогичных боевых назначений на objective, одно screen; search — 53/53 на objective. Эти цифры непосредственно получены из `participants[*].turns[*].startPlan.assignments` игровых файлов, выборка только раскрытая. Предположение для следующего учебного цикла: текущий greedy-порядок fill objectives слишком часто поглощает весь боевой ресурс. Нужно сначала сохранить осмысленный боевой план (ударные/огневая поддержка, сближение и линии атаки), выделить дешёвого держателя/сменщика и отдавать удалённую точку отдельной задаче только если это достижимо и необходимо по миссии; отдельно разобраться с фактическими charge windows и причинами отсутствия выполнения. Это **не внеплановое изменение** уже выбранного V3, а гипотеза для будущих тренировочных фикстур.

Все перечисленные результаты описательные: шесть раскрытых игр, два seed, один комплект ростеров и одна primary миссия. Не делаем утверждение о причинном эффекте V3 по этим наблюдениям; не используем их для смены выбранной конфигурации перед независимой проверкой.

## Disclosed full-size A: objective handoff at actual scoring, not just departure

Frozen corrected 6c82663 public source A exact original-seed462 replay.
Predeclared 12 actual differently-assigned current-marker contributor
movements that removed that unit's contribution (not inherently lost
control). Audited first own turn-end settlement and next regular control
primary settlement: all24 effective-control boundary checks agreed.
All12 retained actual own control via at least one already-present other
contributor at both triggers; arrivals also cover 5/12 first and4/12
regular, no mover returned. Ten were oversupplied own home (margin10–53),
not positive regular control VP for either actual Determined Acquisition
or Death Trap. Two non-home concrete examples:
- v54 Neurolictor leaves marker2: own OC2→1, Raveners arrive before R1
  settlement v75 OC6, R2 Command v133 OC5, actual DA+12. Retention
  would have sacrificed possible new task without demonstrated benefit.
- v137 Raveners leaves marker2: OC5→1, Neurolictor retains R2 end v158
  and R3 Command v232, DA+6 actual; assigned capture5 remains 0.301″
  short/uncontrolled. No old-marker credit lost.
Of five new objective assignments, one met at following own turn end
(v430 Ruinator holds objective5; Desecrator retained home OC10, R5 Death
Trap+9 actual, not attributable to this movement). Of nine assigned
opponent targets, no matched declarations in the following own turn;
only5/12 movers made any attack/charge declaration. This is stronger
motivation to investigate reachability/task assignment and actual legal
attack alternatives, not to force static retention or assume impossible
attacks are errors. No counterfactual VP or strength conclusion.
Exact source proof `.practice-artifacts/fullsize-objective-handoff-v1/`,
report SHA256 `7116ee23f581e4cb1e95311c740f2e7645d6279fc34d9b32acda43551b56a3f6`,
audit SHA256 `879bb2f1bacc31876167289075e0ccd7e8fb941119a2d9f636e999023154e4c0`.
No new game, no fit or policy change.

Follow-up predeclared first3 distinct own-turn mismatches (4 mover cases)
from exact disclosed A source, replay prefix224 exact. Three Tyr assigned
targets genuinely unavailable at actual post-move attack windows:
Maleceptor gap36.13→28.14″, Neurotyrant34.62→32.05″ and both range18/LOS
blocked; Neurolictor gap21.56→16.79″ has no ranged weapon and target charge
illegal, actual alternate legal charge. No compared movement endpoint met
predeclared target-access/no-loss criteria. Treat focus as longer-range
staging, not automatic failure. Fourth: actual CK War Dog Brigand2-4 v196
assigned Hormagaunts1-2; direct guns Hidden-denied, but Havoc multi-launcher
Indirect authority legal (24.929″). Production shortlist nearest5 excludes
assigned enemy at rank7, although legal assigned shot score1.348148 exceeds
actual legal Genestealers shot score1.088889. Complete fixed baseline42
probes,8 legal alternatives, within 24/230 cap; actual baseline1605ms.
This motivates bounded **opt-in** assigned legal attack alternative outside
shortlist appended after old choices, no forced target or score change.
No actual changed policy or strength established; candidate prototype pending.
Source proof `.practice-artifacts/fullsize-target-feasibility-v1/`, diagnosis
SHA256 `a9cf2c56018979c3fed715a42ff0c66d4b0ced085c9e3d9af108e4ea6da117f6`,
v196 shortlist `b2bd51acb6c491d12f8a4019f56be545383e2b38b66c3befd216a207e7ac0dda`.

Opt-in proposal mode `assignedShootingProposal:'assigned-target-v1'`
merged source-only as `21a0b13`. Explicit unmodified legacy only; rejects
model/search/expanded/caller plan/other experimental ranker/Hyper/role/audit
conflicts, no default activation. Active ordinary Shooting after mandatory
windows and all original direct/indirect/mission/fallback generation,
append at most one actual public living assigned enemy legal shot outside
closest5; same weapon/LOS/Indirect/authority/budget, unchanged ranker.
Actual v196 independent: byte-exact default 8 legal /42 probes, ordinary
options/order/scores/successors identical, opt-in9 legal /45 probes only one
new legal assigned indirect option, selected score1.348148 vs prior1.088889;
actual independent two normal wall1078/998ms same choice. Ten default fixed
cases byte-identical, mirrors and missing/dead/out-of-range/duplicate/budget
negative controls. Independent native7/7. No actual game, strength or
default admission. Patch SHA256
`55175bead993fc6208c51a466bc27e13f1db98ad00f9536a079b1e0dbad497fd`;
proof `.practice-artifacts/assigned-target-augmentation-v1/` and
`.practice-artifacts/fullsize-plan-execution-corrected-v1/assigned-independent/`.

### Assigned target proposal disclosed four-game result

Two fixed actual source matchup families, two mirrored policy-seat
assignments each, same exact actual setup tape within pair; source-only
preselection, no prior gameplay outcomes read to choose. All4 terminal
and exact original-seed replay, 2097 accepted=152 setup+1945 gameplay.
No illegal/fallback/probe overruns, 92 actual >3s (candidate56/958,
control36/987). Candidate margins −13,+1 / −47,−21, aggregate−80,
1W3L descriptive. Crucially only2 actual new assigned-target options
selected in167 candidate own ordinary Shooting decisions, both in first
case, both legal and exact resolved with0 hits/0 wounds/0 losses. No new
assigned option selected on either second case side. Actual assigned
objective proxy19/120 candidate vs22/120 control, target declarations
23/119 vs19/110, ordinary ranged81 vs93. Mechanism demonstrated but no
realized improvement; timing/decision-path confounds, particularly case2
without any selected new action, so do not attribute score deficit to
feature. **Do not nominate or promote**. Keep explicit opt-in only and
prior ordinary behavior unchanged. Independent original-seed replay and
post-reconnect read-only artifact/accepted event checks matched all4 files
and frozen starts; no rerun after environment reconnect. Summary raw
`b139a78f0875394631918448b44bb7f2a723037150482442bf9a7e0eff3956c1`,
execution raw `735cfd55365ab57e7f91a3c73d16d3ff14b6da7863e37dac8b6da2495ac9eadf`.
Evidence `.practice-artifacts/assigned-target-fullsize-screen-21a0b13/`.

### Two genuine Daemon mission-specific planning smoke checks

Single source-declared disposition makes strict same-roster/layout
primary-only contrast illegal. Two lawful different opponents/layouts and
first-player contexts are confounded; no causal primary inference. Fixed
source-only bounded forks (no full game), independently exact total98
commands (A42, B56). A Determined Acquisition initial plan four captures,
one deny, each R1 deadline; no actual Daemon movement witness because
opposing Command mandatory Shadow Form required (same disclosed stop as
actual A, not extra defect). B Purge and Secure actual Kairos assigned
`deny` obj2,target2-0, not the actual eligible objective-associated target
2-12; explicit objective-kill alignment not established. Public actual
Kairos indirect attack on Von Ryan's Leapers2-12 was legitimate objective
target at own turn-start; ordinary and expanded exactly request plus2
legal shots at2-12, normal chose exact independent witness934ms,
authority accepted exact result. Separate actual forward tasks Great
Unclean One hold4 and Rotigus capture3, own R1 finish deadlines. These
are accepted declaration and role evidence, not actual destruction or VP
or proof prime mission alone changes plan. Evidence
`.practice-artifacts/daemon-mission-sensitivity-v1/`.

### HyperAdaptation two genuine-family, eight-arm disclosed audit

Fixed presealed source four start contexts, control/candidate per exact
same original source setup, only Tyr explicit matchup mode changes. All8
terminal; independent full seeded 3545/3545 commands, 3241/3241 actual
masked decisions/journal/RNG/VP, 4/4 common opening masks, zero illegal/
fallback/probe overrun. Sixth terminal recording interrupted by cloud
reconnect; recovery only actual322 stored decisions+36 setup, original
append journal/terminal progress preserved, independent exact all records,
no replay of policy or reroll and only unstarted last two launched.
Control Swarming all4, candidate Hyper-aggression pairs0,1 / Hive Predators
pairs2,3; actual legal/scored29.7–77ms. Engine applied Lethal0→12 declared
model/unit pairs (11 approval-clear), Precision0→6 (3 approval-clear),
Sustained34→0. Declared model/unit attack pairs54→51; same round/phase/
source-unit/target-unit matches19 only, not same later game state or dice,
no causal damage attribution. Actual holder-task attainment30/112→26/111,
mission actions14→20, Tyr primary113→98, secondary71→65, both CP spent0.
Tyr margins control→candidate48→28,36→40,−50→−53,−24→−45;
mean Δ−10.5, only1/4 improved, wins2/4 both. Actual wall/decision >3s
44→53,97 total, max5.193s; not independent hard budget admission, timing
and post-opening divergent trajectories confounded. Demonstrated actual
rule applicability, **no evidence for promotion, retain opt-in only**.
Eight-arm actual aggregate SHA
`abb3d6b93638a266710c4e5a93159aa2235268514bac7d3f93e9a81db46f8392`;
authorized independent audit-only report SHA
`1b8d285f093bb22b0b163b0fb27a39cc51a2ad74122eb0590fa3da8d790be7b1`,
log `dca985ee9f6f37d252c58b2908eedd52ce053fdd7a97b7c754d7d455906c015a`.
Audit operational reseal only output path, original proof and duplicate
EEXIST preserved, first detail byte-exact, no gameplay or selection rerun.
Evidence `.practice-artifacts/listhammer-live-source/hyper-adaptation-reservoir-v1/independent-audit-v1-r2/`.

### Prospective execution-intent diagnostic, no ranker yet

Disclosed A handoffs and v53/54/139/168, Daemon mission smoke B v56:
separate immutable long-range assigned enemy/role from current actual
executable task and deadline. Maleceptor and Neurotyrant stage toward
unreachable target; neither legal actual source attack/charge at assigned
target, preserving actual holder when possible. Neurolictor valid other
charge declaration does not establish original support success. Brigand
actual feasible assigned indirect shot should remain targetable. Kairos
Purge and Secure v56 actual primary-eligible same-turn enemy objective
unit2-12, assigned denial2-0 out of range (all22 engine probes rejected,
6 legal direct/indirect variants at2-12; baseline already chose exact
legal weapon0 declaration). No actual changed-choice improvement from
adding plan interpretation alone, no default score or fit. Tag immediate
executable / deliberate stage / risk-unknown / unavailable using actual
legal witness, turn-start mission eligibility, and controller/exposure
preservation, not hypothetical attack success. Future prospective parent
selection: four independent existing Daemon continuation slots merely
diagnostic, insufficient ≥3 independently different train and ≥3 held
parents across at least2 families each. Fixed separate new source plan
SHA `81bb4008fb7936188088faa8eb961fb086a8b6544a771fb2c593e0bdd81b2bed`
uses4 source families/12 distinct seeds,6 train/6 validation, no roster
UID/fingerprint overlap between split, excludes prior/reserved exact keys,
no source outcome labels read to predeclare. Current source-only setups
under immutable1228dbd, no branch/game label authorized. This is prospective
development split, NOT closed strength admission. If insufficient informative
changed parent choices no fit/nomination, no synthetic substitute.

### Prospective parent source correctness: mandatory Hypnotic Gaze

Fixed parent family0-parent2, seed2261035, prospective default source
runtime1228dbd; independently exact nonterminal493 accepted (40 setup+
453 gameplay), public masks/plans/actions all453, R5 Fight v494 active1.
Actual inactive2 attached Broodlord2-0-1-0 living1W, public mandatory
Hypnotic Gaze exact one engaged opponent Sanguinary Guard1-3. All59
ordinary pass/reform probes rejected by required mark; targetless/no
owner/wrong visibility denied. `2f2179f` routes only actual rule owner
and exact engaged target, prior lawful optional and other rules preserved,
automatic boundary four exact keys no assertion/override/external, engine
validates. Actual normal choice194ms/1 probe, outgoingHit stored phase5:1:4,
wrong owner/duplicate denied, active1 restored and legal pileIn pass
accepted. Original source493 plus2 diagnostic corrective commands exact
495/495, no source game continuation, no changed learning outcome/label;
original nonterminal parent remains excluded. Native isolated56/56,
independent56/56. Patch SHA
`4525d51163fbca3c0c9897ba87fdb6388103282318a8dcc8c56e2bfe65995713`,
primary actual proof `450bb0f39adcccad4f53b5667b078de12ff1d367bc4de834a558d1958e786f7b`.
Source diagnostic evidence `.practice-artifacts/daemon-mission-sensitivity-v1/`.
Fixed twelve prospective parents continue on original immutable runtime;
never relabel stopped parents or tune against their future outcome.

Independent mandatory Hypnotic Gaze exact correction final proof
`f38fa0de13e06c1153fbd3db755cfd3bb748466fb23fd2dda6f00d874061bcb0`,
original493 unchanged and actual corrective pair full495 exact canonical
tape equal primary, normal299ms/1 probe, actual outgoingHit, legal
active pileIn pass; no terminal learning continuation. Latest whole native
runtime2f2179f:2450 total/2443 passed/7 skipped/0 failed, includes
conservative paired Overrun regression and exact singleton prefilter,
no hidden assertion or new default learning change. Ongoing development
parent runs remain frozen1228dbd and separate.

### Frozen twelve-parent source cohort: insufficient informative coverage

All twelve predeclared source setup/default-game parents independently
exact (8 terminal,4 exact nonterminal stops),5192 accepted =456 setup +4736
gameplay, all4736 actual public own masks/plans/actions exact, no illegal/
fallback/probe overrun,47 measured wall overruns. Aggregate raw
`a5dfdbf088e5448eb5dc81dc3e2212d05ec8eb45bef51be0b5aadf60a52b0e34`.
Immutable1228dbd, fixed original actual first seats train5/1 and held3/3
(no forced/reassigned seed). Four nonterminal stops preserved/excluded
(f0p2 and f2p1/f2p2 mandatory Hypnotic Gaze; f1p2 same already corrected
residual round commander-before-Beacon); never replay or replace in
this frozen cohort. Source selector sealed before projection, exact
aggregate and plan/script, raw execution
`38d8aa48427ce008f37bd5b147b885bad38ac92d2b4e5856aeef90326a669faf`.
No future VP/terminal scores or outcome labels inspected, only actual
before-state/task/mission eligibility and exact candidate preview; fresh
hypothetical RNG unknown, not a proof of damage. 170 fixed source slots
across8 terminal parents,157 inspected (13 later skipped after first
legal changed parent). Per family declared/terminal/stop/changed distinct:
train f0 3/2/1/0, f1 3/2/1/0; validation f2 3/1/2/1, f3 3/3/0/0.
Train0 informative changed parents and0 families, validation1/1; required
minimum3 independent changed parents across≥2 families per split fails.
Reasons:49 deliberate-stage/unrelated movement,35 no distinct current
primary shot task,30 incumbent already mission-eligible,28 no distinct
legal role/mission alternate,6 no current distinct primary eligibility,
4 alternate fails control/exposure/exact guard,4 incumbent already
achieves objective,1 changed legal. This is **insufficient informative
coverage, not evidence that the tactic itself failed**. No branches,
fit, model, nomination or default change. Source selection summary raw
`ee66a96db2c880b44125515928668b1feb5636fddf8495c62e2827f35b4a2cc5`,
selected immutable `e020cbcd670ae9e4a41357cf38dc734dcf5c7d3ad7d96a33395f4bc782dfc3b8`.
Held-only diagnostic witness f2p0 v69 (not training/tuning): assigned
Sensor Sweep obj1 deadline R1, baseline actual combined weapon0+3 shot,
alternate engine-accepted beginObjectiveMissionAction unit1-1 objective1,
both current own controller and OC10:0 kept, no fresh RNG. Exact candidate
legal, NOT achieved Sensor Sweep or VP proof. Preserve witness but no
branch due gate failure. Evidence `.practice-artifacts/daemon-execution-intent-prereg-v1/`.

### Detachment CP timing: seven disclosed source windows, no new ranker

Fixed earlier A v80 Flush, v87 Smokescreen, v173 Merciless, v371
Counteroffensive; B v81 Flush/v96 Merciless; Daemons B v41 actual paid
Corrupt Realspace. Presealed source-only rule SHA
`c2a8c342b4bd1020356e836202554e035f6d2a07b190c060d93aef50b3da06fb`.
Original exact replay A382/B131/Daemon47 commands to needed masks,
current role-plan hashes match original; one-step actual authority
choice previews, no game branches, no prospective/held/closed labels.
Flush A12/B9 legal paid, score−0.7 vs decline−0.2; exact1CP gain of
terrain traversal for1–3 War Dogs, 6/12 and9/9 combos actual moving
recipient, but all historical routes already legal without buff, no proved
better route. Merciless A22/B22 paid legal, score−0.7 vs decline−0.2;
actual Sustained Hits1 with named target/beneficiaries and restriction,
all A22/B15 legal combos include some later same-target shooter but zero
recipient both strategic target and actual declaration match; A20/B21
would restrict another recorded same-phase declaration. CP penalty alone
misses conditional future effects, but no prima facie useful expenditure.
Do not select using future declaration/outcomes. Save-CP controls:
A Counteroffensive costs2CP for same eligible next actual activation
without timing gain; Smokescreen costs1CP, actual two incoming weapons
Ignore Cover, existing terrain cover true and not last holder; exact
source redundancy, no useful alternate spend proved. Positive Daemon
Corrupt Realspace actual legal paid Kairos or Rotigus1CP, exact objective
secured/corrupted, CP2→1 reserve, score+1.6485 vs decline−0.2; actually
chose Kairos. Current sampled eight own Shadow states unchanged; later
Kairos left, Rotigus still physical OC5, sticky insurance, no attributed
VP or necessity. Ranker can already reward realized objective effect;
no blanket CP refusal fix. **No paid-stratagem ranker nominated** from
these sources; exact target+beneficiary+current planned legal action
alignment must be tested in fresh disclosed cases before any effect
bonus. Audit raw `37932cca3976edd1b728b841b5f64f65436f79b2381c352e56edf47f60cf9e73`,
supplement `83925189c9eec5a9de6bb4c01544e992bcd848a960f0f7b1f9154d11dcbc9eff`,
`.practice-artifacts/cp-stratagem-timing-prereg-v1/`.

### Joint Merciless Fusillade timing diagnostic (no policy change)

Predeclared two public A v173/B v96 masks only, no following-declaration
or outcome fields in input, pick at most two public exact paid options
before probing by explicit role target match for named beneficiaries,
reserve CP, neutral payer only if existing physical hold with no conflicting
assigned attack, deterministic lexical ties, no substitution. A had no
aligned opportunity; B one exact legal paid option payer2-0 hold obj1
OC16:0 with no conflicting role target, beneficiary2-5 hold/fire-support
obj3 OC10:1 assigned target1-10. Cost1CP from3→2 ≥reserve1; paid and
decline preserve positions/all current controller/contributors. Both
ordinary generators return identical three legal actual same-target
weapon declarations. Both actual engine forks exact paid/decline then
same lexical target shot accepted to pending declaration, no RNG/damage/
approval/VP. Paid named exact Sustained Hits1 effect vs none, no manual
assertion. Prereg raw c4fceff84f9ebc09746cda23b42c6b816c58df0be1be84e23330901286bc2ff1,
public-only input00be57069e2b3384858a1cd80d2e9194bdd3faf77c44a9004543090cb030eeef,
selection087fc546688019df9affc4adc105224bde7189c687639a607d0bbf3587147f50,
proof d4b3a3e057da7d420310a29342ffa3fbe32157a8bdb14704e8d2c9d6c4d8c332.
Subsequent exact pre-roll three identical sealed choices (not a new target):
Leapers3×3W T5 Sv4+/Inv6+, Stealth hit4+, native reroll ones both, gap7.888″.
Conditional ideal no extra reaction and beneficial native reroll ones:
stubber 6 shots S5 AP0 D1 incremental capped expected wounds0.292;
autocannon2×4 S9 AP−1 D3 increment1.065; combined14 increment1.028
(cap9, fixed auto-first allocation). Exact actual pools feature delta
Sustained1, critical6 constant. But opponent actually has legal
Rapid Regeneration1CP on target pending in all6 masks, no initial FNP,
so conditional materiality/cost not proven, no causal damage/VP or
promotion. Raw pre-roll analytic
`fd020368e2266786fbc95071bea15762098852408677044d0b9719a962085fa4`,
pools f35b366129ee9fa83ba40cbc5c9ccf87e2421daf200fb76d2d5b20796e36b7af,
reactions78c53b4139ee12f47f5aa64c0c0e1cc6c3afc22eb6ed8bc40e61ab86c58a7438.
A conditional constructive two-step option, **no automatic CP spend or
ranker**, needs actual fresh role-aligned powerful shot plus defender
response and reserve/mission confirmation. All exact source-only under
`.practice-artifacts/cp-stratagem-timing-prereg-v1/joint/`.

## Next fresh source eligibility for targeted joint CP timing

Verified sole earlier public CK source4e4a4d57b5c9547309 is Helhunt Lance
+Hunting Warpack, not Houndpack Lance; Merciless Fusillade belongs the
former, Hungry for Combat the latter. Existing certified fresh opponent
families all prior-used or validation-reserved, so no cross-family
Merciless learning screen could be authorized without contamination.
Separate finite source-only public audit v5 predeclared fixed T'au,
Death Guard, Orks, Necrons page0 each (declaration raw
`0df94a6df519e10fcc881d6af5d95fb1013071bcc152639b6f1a992e5fc38164`),
100 returned rows,46 historical-disjoint selected interleaved by fixed
row index,54 historical/same batch duplicate skips, no refill/retry.
Exact current registry2f2179f audit:4 actual initial registrations,
1 strict source accepted Death Guard bde08768a2cda960bc 2000 points,
24 models/12 units. Others rejected DP/disposition, incomplete Heavy
reaper autocannon profiles, source/reg Deathshroud model/kit drift, or
actual import rejection; no silent re-legalization. Historical offline
adapter only exact Void Dragon physical stock mode expansion updated,
uses actual current prepareRoster/engine registered source fallback for
strict comparison, prior proofs untouched. Source row selection raw
`cacc3b6037df6cdb0731918f5e16ef9618aeb782a1c3d17c5e19e1d4294ff33e`,
strict raw `c1db2247aa6e89232c863e6073b31db48f3b1d45bfba7709507880662d88d5a8`.
Genuine new Death Guard matched exact prior CK anchor formation p28
Delaying Action/Punishment, actual11 commands, both original registry /
merged source identities true, points2000/1995 and models24/30, verified
explicit2000, exact and original seeded replay, no deployment/gameplay.
Formation summary SHA
`4a27409a6f84205e8f73902a9aa0a9af3343cb52c4cb6458ad5584f146fa5d23`.
Only one new broad opponent family, insufficient multi-family strength
admission; possible source-only finite joint-CP diagnostic within that
family if exact source assignment predeclared and no reserved conflict.
Evidence `.practice-artifacts/listhammer-reservoir-v5/`, no game run or
new model/score change.

Single new CK Helhunt / Death Guard source-only diagnostic plan original
`b8c07f71f7d9372029b7370f91146fea4bc1b27afa832e193bb90e2dc9ad436e`,
refined BEFORE any actual setup or outcome, superseding raw
`e316702daf200b2bd167cec406151e26d6657aab8c4d0129795f43d6254ec758`.
Same four assignments (two original fixed seeds2271101/2271201, both
mirrors), source roster/layout/dispositions verified. New qualifier avoids
requiring incumbent actual spend: at first actual public opening before
decision, exact legal paid+same-target role-aligned shot clone through
pending declaration, fresh RNG-free; if incumbent decline classify
potential informative omission, if already pays aligned no changed
evidence; keep budget-censored separate, stop at first qualify or own R2/
cap. No force-spend/approval/damage/VP. One correlated matchup family,
not independent admission. Initial setup harness r1 miscompared entire
mission-pack hash against selected description mission.fingerprint, all
4 preflight attempts exited BEFORE any source command (logs preserved).
Correct validation using exact case key+mission fingerprint then actual
r2 fixed four setups independently exact156 commands (39 each), real
first2/2/1/1, source mirrored points1995/2000 and models30/24, active
normal explicit2000 no metadata rewrite, zero illegal/fallback/probe/time
overrun. No gameplay. Aggregate raw
`5cc7daa867d666b28be1c67b591baf5a6daecc951bee237bd6c7dbf5291eb75a`,
execution raw `ac7fc3dd49e47f95b1cfdfdfe9ab972c0a3e05bcaf6accc5a8ca1ed674bec342`,
immutable2f2179f, preserved evidence `.practice-artifacts/helhunt-deathguard-joint-cp-source-v2/`.
Bounded partial actual parents require separate authorization, no strength
or automatic expenditure claim.

Fixed R3 diagnostic: all four source parents ran once on frozen
`2f2179f15a06ba3fae43fc672d21851f95e31ceb` with unchanged exact setup;
separate exact and original-seed public journal verification passed
399/399 (156 setup and 243 gameplay commands). R3 runner
`f46f950636862ee62e3dc7c01393b2938e64f56887f51c7a17b8cee8dcc5c483`,
execution
`0753806dfc2dacd354e8058d06876804a02a07f4bea68f31423dc351d695fd71`;
aggregate
`764398881e5a2097a8c73d4d4f2c2844d5a0934fb53d6dbd5b020044ae67c208`.
One qualified but timing-censored (incumbent 3042.91 ms) at seed1/swap0
v122; three stopped at R1 Death Guard Shooting start with no legal
baseline decision (seed1/swap1 v108, seed2/swap0 v108, seed2/swap1 v65).
Ten incumbent wall-time overruns, zero opening/probe overruns or
fallback. All original stopped artifacts retained; no retries and no
complete games. Three stops share the compulsory Lord of Virulence
Blight Bombardment choice: the exact visibility differs between the
sources and a narrow automatic decision fix is under verification.
Do not count these as three different defects or successful training.

The only saved CP witness (coverage
`d409dca78a835ca3d4074e7334613e6ff8d51417503db66edf1abc7ac26637a2`)
names Knight Ruinator 1-1 (TITANIC, home objective 2, OC 36:0),
War Dog Brigand 1-2 (objective 5, OC 6:2, assigned Chaos Spawn 2-5),
and War Dog Stalker 1-9 (objective 4, OC 32:0). Only the Brigand has
a proved distinct role-aligned hypothetical shot at common target 2-5:
Havoc multi-launcher D6 indirect/Blast, gap 6.30 inches, no LOS,
Sustained 1 from the checked paid effect; CP 3 to 2, reserve 1.
The others have no demonstrated role-aligned shot on that target.
Actual preceding movement at v56/v109/v117/v118 is observed; no
pre-move offer proves that movement created eligibility. Parent stopped
before incumbent decline; no actual payment, declaration, resolution,
damage, approval or VP. This proves only a single legal isolated
opportunity, not a coordinated-group tactic, omission, CP benefit,
later score or improved strength. No fitting or promotion.

Core correction (local `c9fd5041c54a42b668d80fe5aef5430f4a82c5b7`):
the three actual compulsory Blight Bombardment stops share one defect.
Original certified masks remain immutable. Both bundled Death Guard
GDC snapshots (December 10 `ba562bb8` and October 16 `2ab4e821`) specify
the same compulsory own Shooting-start visible 30-inch enemy mark,
with hit-one rerolls for Death Guard ranged attacks against that unit
and full hit rerolls for Blast; no effect semantics were changed.
Enemy range offers 9/3/8;
authoritative shared public sight shows one actual visible enemy
(War Dog Executioner 2-7 in seed1/swap1) and no visible eligible unit in
the two other cases. New bot command carries no manual visibility
assertion; the reducer checks exact target geometry. Automatic
targetless is allowed only after the simulator checks no visible
eligible target, while ordinary manual adjudication and historic
replay remain unchanged. In candidate and independently checked
single-command isolated proof, all three choices legally completed,
one probe each, no random draws or changes in CP/HP/positions/VP,
duplicate/wrong-seat/invisible responses denied. The next ordinary
decision set was restored, not dispatched. Local authenticated human
no-assertion target command also accepted and persisted.
Independent native 63/63; proof SHA
`74d007b198d7001f237fdefc92511622c9c956e91e2287109048c0442c8698ac`,
primary SHA
`7bb34f6e911d1d259ca98ce1921a310671e764769afa26fded29647d3f41860b`.
Original four stops are still excluded; no parent resumed and no
new strength or learning labels. Evidence
`.practice-artifacts/helhunt-deathguard-joint-cp-source-v2/blight-bombardment-core/`.

Local human interface follow-up (`f047108e8ad30ec53d1588545a5aa9bfd8e9eb16`):
the generic timed-mark radial menu formerly sent a human
`visible:true` assertion that the local practice API correctly rejects.
The local-only prompt and radial menu now use the same exact public
visibility condition, preserve protocol eligibility, send no assertion,
and offer targetless only when no eligible visible enemy exists.
Ordinary network human LoS/targetless adjudication and other abilities
remain unchanged. Native helper tests both seats and mixed-membership
range/sight, actual authenticated local websocket tests and isolated
11/11 integration passed. Root full combined native 2461 total,
2454 passed, seven skipped, zero failures; log SHA
`be46064e2270d0d98cce03b7e3d83d3edb59eb868cbc706717be9dd3b247b435`.
Vite built successfully (11.31s), log
`27b2812451ad860cf91abbf739d944ac5eb1bff3d046e733e194268b681fc7d0`.
Browser launch failed because the installed Chromium wrapper has no
browser executable; isolated loopback cloud browser also cannot reach
the fixture server. Four-case opt-in browser spec retained but not
executed; do not claim visual/browser or ordinary live database
verification for this change. Evidence
`.practice-artifacts/blight-bombardment-practice-ui/`.

### Rapid Regeneration coverage correction before actual materiality test
Both exact B v96 paid and declined combined-declaration snapshots had
legal 1CP Rapid Regeneration for defender seat 1, target 1-10; independent
zero-entropy authority accepted it, with no damage or VP. Original
incumbent candidate generator offered only approval, so the legal
defence was absent, not merely scored below saving CP. December 10
`ba562bb8` and October 16 `2ab4e821` Tyranids source snapshots agree:
Invasion Fleet, opposing Shooting or Fight after enemy selects target,
FNP6+ or FNP5+ in Synapse. No effects or costs changed.

Root `cbb4210873ea2a38c9d25395f5577e72b90834ad` adds the exact legal
optional defender candidate from protocol target/payment only, after
the incumbent's ordinary free approval (preserves one-probe fallback)
and after any attacker-owned compulsory selection window. No forced
CP spend, new score bonus, general defence rule, or manual calculation.
Both seats, Shooting and Fight, no CP, wrong target/faction, already
used and attacker priority verified; 124/124 primary and 8/8 independent
native. Exact original paid/declined B opening/pending mask pins
unchanged; new defender candidates both include approve and Rapid
Regeneration, independent paid clone CP3→2, no entropy, HP, control
or VP, repeat/wrong-owner/target denied, after use only approve.
No original approval/damage or game continuation. Evidence
`.practice-artifacts/rapid-regeneration-candidates-v1/`, independent
preroll old omission log
`8f620f3abc26eb697d7925517ee47ae640e9d11502da6f20d527b8e3cef6d06a`,
new exact proof
`6ebb121a13643dc2505574aea1b9e47af395b12aa7710f4a452e2dbbe6b93009`.

Old disclosed-position materiality design on cf6110d and hardened R2
both remain zero-run, superseded before outcome because the defender
omitted a legal option. Refresh only against the independently
corrected policy, keeping fixed source, eight seed pairs, order,
same combined declaration, endpoint, whole-pair censorship and no
promotion claims. A legal candidate alone does not prove use is optimal.

Root combined post-Rapid native: 2469 total, 2462 passed, 7 skipped,
zero failures, log
`bb2b8f4c639e00b439743e852afef46d66e532183507e13242650f38bc117797`.
Current fixed-runtime disclosed-materiality R3 preflight
`52fa1f269eb670439ae10113f89f73c470f7e83794a69a2ab65e1f9489fe76eb`,
execution `0ff7b37dff6769d8ab6be73479b535533cb18a79647efa1be26a6efebaa6a97d`
on `cbb4210` with unchanged original eight seed pairs and same
interventions/combined declaration. Independent preflight and approval
confirmed actual same paid/declined pending masks and new optional
defender candidate; no attack resolution before authorization.

### Type-contract correction (no executable behavior change)
Full post-Blight `tsc --noEmit` finished with exit 2, 381 diagnostics,
771 lines (log SHA
`ba3b036477aa4a421981e71b19ac6adc7cfa7607ebf2e81f9120a83414980793`).
The shared timed-mark option `flatMap` inferred an incorrect first
branch type and returned unknown at callers. Explicit truthful
`TimedEnemyMarkOption` union preserves full existing readonly rule data
and exact result fields; no casts, ignores, or rule logic changes.
First actual isolated strict check 381→192 diagnostics, 189 removed,
no new normalized diagnostics; final erased test-literal annotation
also addresses two local Blight test errors (second strict check still
pending). Independent transpilation including comments gave identical
JS before and after for protocol and test (respectively
`1e39e78edb43a8d912e2d2e90fe5e4b5dd5ebd81a40e2744984ef8933add8cc6`,
`e1b83df9ffd60723d0372a38d2e235165d7806f063e9c721d192c472b8353770`);
18/18 native focused passed. Locally merged `6ba1c7c`. This is not
a clean global typecheck: unrelated diagnostics remain. Evidence
`.practice-artifacts/timed-mark-type-contract-v1/`.

Final second isolated strict check of the two-file type patch completed
exit 2: 381→190 diagnostics (191 removed, zero new normalized, including
both final Blight test literal diagnostics). No Blight-specific or
timedEnemyMarkOptions diagnostics remain on that frozen comparison;
190 unrelated existing errors remain, so the complete project is not
type-clean. Raw final log
`b0f87de894b3c1b71847049f6a3a11bdde30ed00ab8b878e4546a700e2423d26`.
Root combined focused post-merge 25/25, log
`0c2a74a0013009ca2cdff39beed427f9a7cc47e96a6764cb2fa4c468c2b9fd5c`.
Final strict root check including separate Rapid fix started; do not
equate isolated diagnostic count with that independent combined run.

R3 fixed actual materiality diagnostic complete (source B v96, not
independent strength): all16 arms once, separate exact+seeded replay
PASS 63/63 accepted commands/public masks, 298 recorded attack draws.
11 arms reached endpoint, five censored before approval at first
incumbent decision 3.066–3.264s: pairs0/1 both, pair2 paid (its
completed decline excluded). Five complete pairs3–7 only, target
wounds paid-minus-decline [0,-1,+1,+2,+1], mean +0.6; prereg minimum
six complete pairs and mean ≥0.75 BOTH unmet. Model loss delta
[0,0,0,+1,+1]. Actual payer/beneficiary positions/role/control proxies
safe in complete comparisons, own CP2 paid vs3 declined, defender CP3
both; legal Rapid Regeneration offered, none selected/accepted, no
actual FNP. Thus conditional on incumbent saving CP, not evidence of
optimal defence or robust CP benefit. No scoring continuation/training/
promotion. Max arm15.445s, no external watchdog/verification failure,
preserve all censored arms and original zero-run plans. Aggregate raw
`c8daa45181548609bb071ad4024ced2f52bb3e37d14de9eaa6694ced9b8f9ec0`;
driver report raw
`dd4036042abfda0634e53e149c960aea84c754f09b09b841b65155a5b39ea8b3`.

Final integrated root strict check (with Rapid candidate and type
contract) also completed exit2, exactly 190 diagnostics/567 lines,
normalized diagnostic multiset identical to the isolated final check
(0 new/0 removed). Raw log
`1daa2223a56a166d07c8d662e54467a1cb0e6a7c9bc5865c6038d545a5574c11`.
Remaining unrelated errors still explicitly unresolved; do not claim
clean TypeScript or a full browser pass.

### Defense ranking horizon discrepancy (design-only)
Independent public-source preview on both exact B pending masks shows
the legacy immediate free approve score 1.752152 (position delta
−1.247848 with passive approval priority +3, target 9→0 HP in private
preview) vs Rapid −0.700000 (CP3→2, target retains 9 HP while shot
still pending and FNP6+ recorded). These are unequal horizons and
neither is an unbiased comparison of actual mitigation. The target's
assigned holder role makes correct mitigation material; no benefit
estimate is inferred from this direct preview. Design and control
pins `.practice-artifacts/rapid-equal-horizon-v1/` README
`b51891324e063ad61130892ba496fde735d3efaba0bed21ff4c0de1644a0bd9a`,
proof `fdf1378fb709fc766bc4bce1edb01a1ee4a0df5bf5b83fb514ba4933291e10df`.

Independent review found full executeCommandStep uses manual-casualty
context for both players, while direct applyAction policy preview omits
it. A direct preview clearing pending does not establish actual attack
settlement; do not skip AttackRollWindow, casualty decisions, or any
other reaction. Potential future opt-in equal-horizon scoring would
require the full authoritative path, an identical real settled endpoint
in all fixed samples, strict complete-sample dominance and reserve/
role checks, unchanged model feature semantics, global probe and time
budget, otherwise abstain to original incumbent. No runtime candidate
approved. Separate fresh defensive-value diagnostic predeclared (not
the earlier attacker payment comparison), exact two B pre-roll masks,
new eight fixed pairs, authority-only actual continuation, no fitting
or strength; awaiting independent pre-launch review.

Browser recovery for the new Blight UI: installed locked Playwright CLI
attempted matching Chromium headless shell in disposable cache, failed
HTTP403/exit1. Existing wrapper absent and cloud loopback refused;
browser spec remains unverified. Vite final after merged type-only
correction still passes. No network workaround or deployment.

### Modest exact defender analysis optimization
Historical first-decision >3s censor did not reproduce consistently
in isolated current profiling. On exact paid/declined B public
pending masks and two preselected earlier real pending masks, direct
private preview/authority dominates CPU, offer query small. Safe
optimization only shares the freshly computed internal plan's
army/objective analysis with position features when posture matches;
no persistent or mutable alias, external plan/role-aware/fitted model
(including descriptor normalization) always uses original independent
feature computation. No legal candidate, engine probe, score, entropy,
approval order or time budget changed. Independent source B before/
after fixed outputs exact SHA
`351419df125c364b3c2530349660404a68ede59563acf4e1abe39209214a4a97`,
and primary four-mask repeated complete policy and component parity.
Interleaved identical plan/features direct CPU medians 86→42,
97→43, 81→34, 72→42ms; modest 30–54ms removal of duplicate work,
not a guarantee of 3-second real-time response or a fix of preserved
censored arms. Final legacy-only gate patch
`cd59b61b0b0b391ed14c50f7a4ed8369b1f7d96f53005f76076a7fcfff4f8184`
(root `5143878`), native primary14/14 after guard, independent9/9
previous default, root focused61/61 including fitted/role-aware bypass
and deadline regressions, log
`8c6c95aae805a2955836784a4a19e573d7d6cd4dc68c5f49b92e0ed5e6211891`.
Evidence `.practice-artifacts/cp-defender-approval-profile/`.

Separate defensive CP v1 fixed diagnostic: design
`050f242838a698ac7fb41227faa6aaa6ca6ce3f1a80fa2328c67e0ecf7f2763a`,
preflight `7ecf63f9ada3a2dbc283723c543ff8ec26174d26385996924f008a3d12555fe6`,
execution `8ec0e49fa6351799a05d9fc3d5dcb9c5b92cc8075459b14fd0d0dc4ef5c4d6b8`.
On exact6ba1c7c, all16 fixed new arms once and independently exact+
seeded 86/86 accepted actual commands/public masks, 498 actual draws,
32 fixed source setup/declarations, 16 scheduled approve, 30 actual
attack roll choices, eight actual defender Rapid payments. Max 20.925s,
no time/probe or external watchdog censor. All16 published the original
shot seq2. However conservative predeclared fully-settled guard admits
only one paid-attacker Rapid arm (2W lost, all three survive, three FNP
dice/one save, actual CP2 and holder proxy safe). Other15 censored:
7 manualStratagemCasualties recent history alone, 7 that plus genuine
shooting-completion option, 1 shooting-completion option alone.
The next normal candidate in each censored arm was unrelated
proposeShot, never dispatched. Thus zero completed pairs in both
strata, no comparative utility/CP conclusion. All eight actual
Rapid payments CP3→2, 53 FNP dice/6 successful across raw resolved
shots vs zero FNP in free arms; these are mechanics observations,
NOT a paired effect. No post-hoc relabel/retry or next scoring.
Aggregate `7ba95a4a3f35e5919d2eb130cfa253305b5f842f1d98215b74375d8c0c176740`,
driver `8634782bb2a07966692b7cfa96e50905e3e179ffff7784cf6d49f4af37e512d6`.
Future methodology must independently distinguish passive casualty
ledger from genuinely outstanding legal immediate reactions; keep
this fixed result unchanged. Evidence `.practice-artifacts/cp-stratagem-timing-prereg-v1/joint/defensive-cp-v1/`.

Type-only roster follow-up `f691e7e`: five existing matching validated
weapon profile `find` callbacks accurately narrow raw non-null object
after the outer z.object safeParse and matching name, no cast, schema
or rule change. Isolated strict190→185 exactly five removed zero new;
Azrael optional return predicate excluded rather than falsify it.
Native12/12. Raw emitted source differs only five redundant arrow
parameter parentheses, independently normalized byte/semantic AST
equal (SHA cac1d5d8f5e69b089d8197a319df4754e0b1d8791a425fadf7f9a8fb219e3bc2,
AST 68f6dfcb736e0f350b5425995dca3e9c258b6385cf032b7fccdb2bfb9a79412e).
No clean global typecheck claim; final combined verification pending.

Independent defensive v1 post-run report
`53fdd8feca0bbb36fc27386827751ea7e33b1a7ad1d6dab50531906455b8c9c5`
recomputed all16 fixed assignments, exact public journals/tapes and
0 eligible pairs, no reclassification; actual 53 FNP dice/6 saves and
8 payment CP1 records verified, no comparative inference. Future
settlement design `.practice-artifacts/shot-settlement-design-v2/`
README SHA
`2643bd6faaa9acd5ccfa87817bab05b5e068428ad1da6d0a22a25b1d9c199094`:
recent manual casualty ledger is history but actual eligible
on-destruction/reactive cards may deliberately use it. Do not erase
or universally ignore it. Eight pure mirrored zero-entropy controls
pass, including ledger with no legal offer vs live mandatory/optional
offers and exact stale/current shooting completion marker; general
core/mission/datasheet offer coverage not certified, so no relabel of
existing fixed results or new automatic settled predicate approved.

### Fixed TRAIN-only early plan-following audit
Four certified complete development parents only f0p0/p1 and f1p0/p1,
all held/stopped excluded, R1/R2 fixed first slots and first R3
boundary coordinates only, no future final score/VP/win or outcome
label selection. Original audit raw
`3d3181cfcb7cf42bdc66f252c9763c3fbc412e4089ff23471ae917bf53dd0539`,
independent output
`c29df9a8e64f5d1409490c656e558d1952e137b0fbe9fe99bda19f83639959f6`
identical all substantive fields. 854 exact early public plan/mask/
action records, 16 turn-start plans, 16 objective/16 target stage
categorical first slots (31 unique phase1 reformUnit actions), exact
endpoint coordinates. Objective centre gap improved14/16,
contribution increased3/16; target base gaps improved16/16, only
one observed direct printed lane after stage; first-shot frozen
known target1/15, 14 different, one unknown (not an alternative
legality or general policy accuracy metric). No data about route merit,
counterfactual damage, or causal mission scoring inferred.

Two correlated F1 Lion1-3 samples assigned global target2-4 while
explanation supports Outrider holder1-0 with capture target2-6;
actual accepted shooting, charge and melee all target2-6. Independent
review confirms wording doesn't promise same target; deliberate
diversion could also be support. Further source-only pre-move check:
both targets lacked current LOS/charge filter; Rotigus gap28.28 and
18-inch weapons, normal+12 insufficient; Nurgling gap12.42 only
conditionally reachable after movement, no actual pre-move route
proven. After source move, global gap20.3 still unavailable, anchor
target gap4.4 actual visible range and charge target filter. Lion and
anchor had contributed to home objective3 OC21:0 before move; afterward
other actual contributors kept OC18:0. Not a new mandatory target
or validated movement preference. Proposed opt-in metadata separates
strategic focus from current tactical support intent only with exact
same-mask legal option evidence and mission/holder/replacement/
diversion guards; requires at least two independent matchup families
with distinct actual options before nomination. No plan/rank/default/
model change, no branch or training label. Evidence
`.practice-artifacts/daemon-execution-intent-prereg-v1/train-plan-audit-v1/`.

Final combined native after guarded performance and roster type:
2471 total, 2464 passed, 7 skipped, zero failures, log
`410831e2de83293e964517873083f2c14bdb9c716aecfba5f24337036d334751`.
Full strict root exit2, 185 diagnostics; normalized multiset exactly
matches isolated final roster185 (zero new), log
`d998e30ab6fb84809335c771cef22969796419bd35ffad0b00006b0090f2d566`.

### Confirmed after-shooting optional mission synergy coverage
Both December10 and October16 GDC Chaos Knights cards agree: Hunting
Warpack Leash of the Masters 1CP immediately after War Dog shoots,
prior attacks no longer prevent starting an action. Predeclared first
attacker-decline seed0 free defender v101 and same-seed Rapid v102
fixed public stop masks had exact live sole offer, but old generator
43 probes/40 legal choices omitted both pay and explicit decline,
then considered unrelated shots. New narrow candidate handler after
earlier required/reaction/pending windows offers free decline first
(one-probe fallback) and exact eligible target/payment; root adds
all-offers-Leash guard because generic decline clears whole window.
No effect/scoring change or force; other completion cards not unlocked.
Primary61/61, independent5/5; four actual isolated single commands
exact and zero entropy, CP3→2 paid,3 free, wrong owner/repeat denied;
paid retained passive marker but actual offer consumed, free clears
marker. Paid exact afterShooting permission opens legal completed
Booby Trap action area11, prior/decline unavailable. Role fire-support,
not assigned mission, so no role-aligned or VP/CP efficacy claim.
Root `692915654985e5c43b42357950303b8a8fd443d1`; primary proof
`6a67c379184b66340827841e5523dee4439022c1106c7786b67122d7744f42f5`,
independent `633e537e04dfbd89821ae55b5caa2229ea570218845de1d6b48eb69c2482afa6`.
No original parent continuation or training label. Evidence
`.practice-artifacts/leash-completion-v1/`.

Root exact Leash post-guard focused66/66, raw
`191fb9ce40428986a191d333c5f97522c96218ff128f45d5594cc316dcb832a3`.

### Direct completed terrain Booby Trap score correction
On both actual B after-Leash source clones, exact legal beginDeathTrap
area11 appends the terrain ledger (owner2, unit2-5, area11, turn4)
and locks unit action, immediately completes terrain task without
awarding VP. Existing position feature vector remains identical;
old direct baseline heuristic exactly0 (terrain ledger absent, legacy
mission action name omitted), whereas standalone Death Trap already
has completed objective action/token credit. Unit is fire-support,
ranged4.0444/melee.4741, already fired; CP paid3→2 reserve1, action
also locks subsequent charging/shooting. Do not infer profitable Leash
payment or score VP before scoring window.

Root `d0c2642a8ca41fd1ffb8bdabb41be3287d0854d7` narrowly grants the
existing mission action utility minus existing opportunity discount
only when exact authoritative terrain action appended one matching
new owner/unit/area/turn record, preserved prior records, actual
eligible area, same own phase/turn, newly locked action. Original
options gate excludes model descriptors (before normalization),
role-aware/other experiments/search/expanded/supplied plan; calibrated
heuristic and feature vector remain exact previous, direct scoreCandidate
without opt-in unchanged. No generic mission feature, VP manipulation,
Leash CP bonus or forced action. Actual paired source direct heuristic
0→1.41259259259 with identical trap successors and zero entropy.
Standalone score+.83 unchanged; normal Cleanse+1.9788 unchanged.
Primary94 passed/1 expected skip/0 fail, independent10/10 both seats
and negative exact-ledger tests, independent source proof byte-equal
`24c681e0b6a5d59216d959bd78761690309bb5553b5a506f61b76b7d5d10ec42`.
Patch `b135cb582116d37a37c7ee34b91896715b7a149dafb4664277b1850dccde445d`.
Evidence `.practice-artifacts/deathtrap-scoring-audit-v1/`. No claim
that the joint optional CP payment is optimal; any future gate must
account for independent attack/charge opportunities and source role.

Root full post-Leash/terrain-Trap standard runtime native: 2486
tests, 2479 passed, seven skipped, zero failures, raw log
`367fbf74be11a7a9b8b6c57e92850e773f53295ccd0080a7b796d14b03fff3d3`.
Final integrated strict check already running; earlier clean-delta
185 unrelated diagnostics remains the previous measured result.

Final integrated post-Leash/Trap strict typecheck completed exit2,
exactly185 existing diagnostics; raw log byte-identical to previous
combined `d998e30ab6fb84809335c771cef22969796419bd35ffad0b00006b0090f2d566`,
zero new diagnostics. Project still not globally type-clean.

Active Movement/Charge expanded analysis reuse was tested as a separate
non-promoted prototype. Seven certified public masks (including a
separately predeclared structural late movement supplement) across
multiple families, 18/18 full fixed candidate/preview/decision
comparisons exact, 42/42 style plan/feature checks and native7/7.
Direct CPU saves 1–42ms, but normal 3s actual policy cold/warm
14 comparisons all same selected action/heuristic; wall summed
18,519→19,286ms, median915→942ms, faster only3/14. Whole-decision
benefit not reliable, so **not merged**. Existing narrower exact
defender optimization retained. Evidence
`.practice-artifacts/active-move-charge-feature-reuse/summary-not-recommended.json`.

Future source-specific defensive endpoint B v2 design
`0046180e8a63d54b33d8288dacde45c76207f6021bc8737ca8fe69702edb4dad`
(only pure preshot masks/cards/geometry; no prior outcome reads)
retains exact combined sequence/target/declaration. Initial Executioner
origin suspicion corrected by source: ordinary allocation records damage
chronologically then killedInPool reverses, so first entry is the
actual last casualty as rule requires; no bug established. Full wipe
would require exact chronological last target position and all new
nearby morale evidence, mixed/unknown damage or active immediate
reaction censors. Do not reinterpret v1. Actual Leash legal incumbent
pay/decline only, no unrelated next shot/action. Await independent
source-specific review before any new diagnostic. Separate deterministic
Leash+trap joint research still design only; no CP recommendation.

### Defensive CP V2 R3 — complete single-position paired diagnostic
New independently predeclared runtime d0c2642, execution
`c44281b7ff230e99df100bb677c17239ea6697f4679b9a2bc86e7591f84ef0aa`,
source-specific endpoint proof before current Leash, actual pre-resolution
marker vector, ordinary canonical declaration/casualty/morale identity,
actual owner and budget independently rechecked. All16 actual arms and
8/8 matched pairs complete, exact+seeded 95/95 commands/public masks,
507 actual recorded draws, 39 incumbent decisions, zero fallback or
budget censor, max wall604.476ms/2 probes and arm5.052s. Actual
free-minus-Rapid prevented target wounds for existing Merciless-paid
attacker stratum [2,0,4,0], mean1.5; retained models [1,0,2,0], mean.75.
Attacker-free stratum prevented [1,0,0,2], mean.75; retained models
[1,0,0,0], mean.25. Defender cost1CP in every paid arm, 4 positive/4 ties
in this tiny disclosed position, no loss; CP3→2, safe actual role/control
proxies. Actual FNP53 dice/6 saves, not numerically identical to
between-seed damage difference (common seed streams can diverge).
All four full wipes final chronological victim2 beyond3 inches,
no morale required or recorded; positive nearby Executioner branch
unexercised. All8 live Leash offers actual free decline, no CP/VP/RNG,
7 exact passive ledger cleanups after verified negative preproof,
no unrelated action or later scoring. Prior V1/R1/R2 and old attack
R3 remain immutable; no general CP optimum, strength, fit, nomination
or default rank change. Aggregate
`379b0c04ba60fe9bba03c99219cd66e29444f43dc20bc036e89095195841e275`,
driver `f89be80762c5403191442e406c571020aa4e61f4052bb170a2bc77f832178989`,
independent audit `8d9e36ce6cd4279919ebc26bb7c4f9b127bdfbbbf026a64fd54f49cbbf54d87d`.
Evidence `.practice-artifacts/cp-stratagem-timing-prereg-v1/joint/defensive-cp-v2-r3/`.

### Genuine Death Guard source registration correction
Pinned both October and December11e GDC English leader cards give
Plague Marines six explicitly permitted distinct-Leader companions
(Biologus Putrifier, Foul Blightspawn, Icon Bearer, Noxious
Blightbringer, Plague Surgeon, Tallyman); Poxwalkers only Noxious.
Existing generic per-role guard rejected the two valid actual
components Typhus+Noxious+20 Poxwalkers in exact publicly supplied
2000pt roster3d832… and five other Plague Marines distinct cases.
Current narrow authentic DG host/source/pair rule permits at most
two different individually compatible canonical Leaders requiring
one listed exception for that exact host. General target, permanent,
Support count, one enhancement and duplicate/third rules unchanged.
No fake profile/name/foreign or arbitrary generic exception. Source
four actual registrations both seats/order exactly preserve original
2000pts, attached group325pts/22 models/30 wounds/OC22,
explicit both leader source/kit, physical model IDs. Independent actual
own-seat masked observation and analyzeArmy/buildTurnPlan confirms
one grouped unit and predeployment assault/engage assignment (board
false: not live opening/formation proof). Ordered registrar matrix
146 seat cases,116 accepted/30 denied; primary19/19, independent4/4
tests including matrix and exact source. Root `79525c0` runtime,
`83cd853` tests. Pinned patch
`8cf66c94cf785f892a5bbe2aaa849c812c962084c348b4c530ebf8fe02d4baf7`,
independent plan log
`f2c27117d6179b001ba24b04dd76787a4ce7c80a53a7fa4608eb66e021ad0e85`.
No old v5 reclassification, matched formation or gameplay/strength.
Evidence `.practice-artifacts/dg-distinct-leaders-v1/`.

Separately fixed public Tau source adapter audit (4 disclosed cached
rejected IDs, not new independent training): 6/8 Pathfinder source
blocks uniquely explicit model partition, 4/8 artifact adapter
parsed exact points/kit groups,10 negative controls, all four complete
rosters still reject ambiguous Stealth Homing Beacon bearer. Current
prepared Pathfinder exact groups retain unresolved actual
Grav-inhibitor Drone. Shield drone typed adds board wound correctly.
No silent repair, production importer change, source admission,
registration or gameplay from this parser-only diagnostic.

### Genuine 2000+2000 DG/Tyr mirrored opening path
Separate predeclared source-only setup (not old v5 reclassification):
exact newly corrected DG public3d832… 2000/50 models/13 roster entries
and previously disclosed genuine Invasion Fleet Tyr eca96076…
2000/60/15, exact prior source hashes. Strict source kit audit all13
DG (including explicit Rhino/Defiler/allied Knight Despoiler GDC slot
witnesses, no guessed correction); metadata-only check 81 reserved
keys/11 held broad families, no DG|Tyr overlap. Fixed first compatible
official p21, DG Secure Asset / Tyr Inescapable Dominion, same two
mirror source assignments and actual original seeds1981106/1981101,
DG first in each. Both ordinary setup runs complete38+38 commands,
exact and original seeded independently reproduced. Stop after second
legal passPreBattle entering R1 Command; zero gameplay commands.
Both original source totals/model physical identities/attachments and
kit preserved: 100 of110 on field, ten separate DG Poxwalkers
legally embarked in Rhino (not missing). Each merged Typhus/Noxious/
20 Poxwalker unit all22 positioned, own-seat observation one analysis
unit points325 OC22 W30 role assault+support, one forward objective0
Secure Asset mission assignment deadline turn-end, correct actual
detachment arrays. No gameplay/learning/strength claim. Latency gate
explicitly NOT passed: 28/72 AI setup decisions >3s (17/11), max
3341.89/3912.48 ms, no clamping, no fallback/probe/illegal.
Evidence `.practice-artifacts/dg-tyr-opening-proof-v1/`; original
source setup artifacts retained. Later partial game diagnostic requires
separate predeclared design and verification, no full-game admission.

DG/Tyr independent stored opening audit raw
`40e946b4cda6dc1535a315f055e67c8409a22bef07c74531c49021eb331897f6`
recomputed public source/report pins, seed/mission/layout/forbidden
metadata, exact existing setup tapes and own plan/assignment both
seats. No actual new game, exact 76 accepted, actual 100/110 deployed
and ten legally embarked, latency gate fails 28/72. Final integrated
DG registration focused19/19 log
`8a32e8ef3a3dc168c5c06d6147c3093d9b04fe6e3fb7eb39509a8d8c60edf80a`.

Source-only DG/Tyr setup profiling six predeclared real public masks,
50/50 fixed legal probes, zero rejections or preview RNG, exact ordered
masked successor lists. Twelve isolated cold/warm ordinary decisions
329–2914ms, no >3s in this repeat environment; historical measured
28/72 remains valid and no SLA. Dominant updateDataSeveredKeywords
full effective profile recalculation at each nested placement (~1.467s
of1.976s applyAction in representative CPU sample), not invalid
geometry. Raw/faction prefilter unsafe due dynamic effective profiles;
deferring update to outer deployGrid is unsafe because intermediate
placement legality uses updated keywords (elevated geometry e.g.
INFANTRY vs VEHICLE). No proven equivalence, no optimization merged.
Evidence `.practice-artifacts/dg-tyr-setup-speed-profile/`,
summary `b7c51d5882524024be33a58553da7c2ece97dc68d454cb686b2d75b8bfe0ecf5`.

### Exact Pathfinder Grav-inhibitor Drone implementation
Both pinned 11e Tau snapshots specify the Pathfinder leader's
selected specialist drone: subtract2 from the charge roll when the
bearer's unit is selected, not cumulative with any other negative
modifier. Current actual native mirrored fixture previously treated
living equipped bearer (unresolved source gear) as no penalty:
fixed [4,4] from7.7157 inches passed with limit8 on both seats.
Typed shield already correctly gives board wound2 from printed1;
no shield defect.

Root `8915d06d9639a3b079aafa82f4bbcdc069d15d92` adds exact authentic
Pathfinder Shas'ui explicit one permitted specialist drone, raw guard
before lossy parsing (number/count exact numeric1, malformed alias/
fake weapon/conflicting specialist/duplicate/sibling invalid cannot
silently delete kit), shared dash-normalized name, canonical reprepare/
setRoster validation and existing ordinary drones preserved. Separate
charge selection target provenance carries the actual triggered
noncumulative −2 through unchanged declared targets, reroll/pending
reaction/countercharge, reselect newly eligible/removed targets, and
cleans cancelled selection. Central chargeLimit/UI uses max(existing
negative total including separate rune,2), no stack; ignore and
no-drone paths retained. Not an invented weapon profile.
Actual both-seat fixed [4,4] now limit6 fails, plain8 passes; native
multiple targets once, live/offboard/dead, reselect/reroll/countercharge,
paid Photon existing3 remains3, same declaration trigger preserved
after bearer casualty; no old source reclassification.

Final strict registration patch
`9970db6b519428ff6ba34711da4d88105baaa5881e03c449f5356a7c790e2a67`.
Primary final13/13 and related1165/1165; independent17/17 combined,
actual repeated malformed selection cases now explicitly fail rather
than disappearing, valid stock number/count1 retains exact typed
drone and stock kit. Independent no-drone stock/other drones including
Recon/Pulse/Shield/Gun same canonical output; not a global fix for
unrelated old malformed gear. Independent native
`7eaed03459074009a67aca4aa1515144e1b00eb8f80370e2952697664549def4`,
malformed proof
`86ff03b31ceff09e044bb5f7eec87bf2b74b080da8817add365595e8e65353c6`.
Evidence `.practice-artifacts/grav-inhibitor-drone-source-v1/`.
Browser remains blocked; full integrated native/Vite/strict check
running. No ambiguous Stealth source admission, formation, actual
game or strength claim.

Root integrated post-DG/Grav native 2503 total, 2496 passed,
7 skipped, zero failures, raw
`21008dd5c14e5c5fed1f05920128c47f8ccb687772c57746618c718555b0448c`
(refer to exact file SHA recorded in evidence manifest), Vite final
build passed 9.60s, log
`41fce51e417b7bd3f36edb7dbe0ee6600c692862a942ce137f9bced13d5a7b43`.
Strict check still running; browser execution not implied by build.

Final integrated strict check post-DG/Grav completed exit2, 185 old
diagnostics, 546 lines, raw
`80e1771ac317740a476e2ffcac9184e7421690738676f3b6dc168752ca42933e`.
The added model fields change printed diagnostic type shapes; exact
comparison by diff-mapped file/line/column/TS error code finds
185/185 previous locations, zero new or removed. Global typecheck
still not clean. No additional diagnostics from these changes.

DG/Tyr separate first-live-Rapid partial diagnostic is predeclared
on frozen83cd853 original mirrored setup tapes and original RNG
cursors. Final plan5aca08ab… runner80067d55…, independently approved
before execution. First eligible trigger requires actual selected
paid effect legal under full isolated authoritative dispatch exact0
entropy, exact offered debit and active effect/no tax, original live
snapshot/pending/HP/VP/cursor unchanged. Blocked mandatory/tax/no-effect
does not qualify; nomination only independently audited after legal
trigger. Other stops first R2 Command/180 actual commands/300s or
first blocker; no further continuation, no strength. Accepted time
overruns honestly recorded. Await actual two fixed mirror dispositions.

Both DG/Tyr fixed source partial-game parents stopped by their own
300s wall cap (no live Rapid witness or blocked protocol offer).
First v78 R1 Shooting39 accepted/39 attempts, second v77 R1 Movement
38 accepted/39 attempts, final selected reformUnit not dispatched.
Combined153 exact+original-seeded commands including immutable 76
setup+77 gameplay,77 actual public action/plan rows and raw final
masks independently verified; zero illegal and fallback, max34
probes,17/78 elapsed>3s, max3910ms. Separate exact certificates
`fb7485deb49c3b10a503f0729baca4c428c7593ec33c5cad86587a1f910cabf6`,
`3294de63cbd063266d442c1d909cfe580cc211542cbf2e6ebe7e46ac25947e02`.
No retry or relaxed cap. First had one actual declared and resolved
attack, second none. First merged DG1-0 no recorded displacement,
all22 on board; plan changed from forward objective0 mission to
forward objective1 capture, centroid39.01in to assigned point and
no contribution. Second moved all22 once, −0.153in progress toward
at-command assigned target; final current objective0 14.668in, no
merged contributor though own others control it. These are observed
partial-plan execution limitations, not proof no lawful route or
improved alternative. Separate fixed source movement-boundary
legality audit underway; second did not actually leave Movement.

Wall cap includes audit overhead, not just policy thinking: total
measured incumbent elapsed39 attempts only 69.003s/73.454s vs
304.071/303.180s wall. Source-only harness profiling found current
movementProgress recalculates full objectiveControlForState twice
for each of11 assignments plus merged query (23/action,897/874
full computations), not merely history hashing. Future runner-only
prototype computes immutable before/after control arrays once plus
merged query (3/action), preserves deep/canonical row output and
separate independent verifier retains original full recomputation.
Synthetic interleaved exact CPU medians3959→366ms,4282→399ms;
wall8130→740ms/8574→808ms; 8/8 extracted equality,2/2 no-alias
controls, not speed of game bot. Existing source plan and runner
immutable; future independently reviewed design only, no retry.
Evidence `.practice-artifacts/dg-tyr-source-audit-throughput/`,
proposal SHA `1bfbd3e29b7ed18e5dc2f5e5778e8c30c4b2c017e50204175e483670bbd65063`.

Independent future-only throughput review: same immutable before/after
observations, duplicate/secured/empty rows and mutable OC isolation,
2/2 extracted synthetic mirrored parity, raw
`1afea971c2b45f658307aa16cd8834c7b4ce95d8a5ee51a2f0f1393f1ef71e3b`.
No prior runner change, no bot performance claim. New separate
predeclared four source assignments (both mirror and both first-faction,
fresh deterministic actual rolloff seeds) may use optimized writer only,
original independent verifier per-assignment queries retained, with
nonoverlapping wall-span instrumentation; no prior parent retry.

### Fixed merged Poxwalkers movement-boundary audit
Preregistered actual fixed DG/Tyr mirror sources and independently
verified source tape certificates, opening/actual leave-R1-Movement
only. Both actual first own Movement opening v46; swap0 actual
request leaves at v46, swap1 did leave v56 despite later R1 cap.
Both fresh 22-living coherent M6, free normal movement no
engagement/advance/fallBack/stationary/arrival block, assault/support
mission obj0 Secure Asset turn-end, current friendly10:0/no Pox
contributors, goal centre gaps15.768/14.515in. First actual request
elapsed3060.57ms, no group displacement. Ordinary candidate generation
did not reach same-unit action in fixed opening samples; targeted
one reducer-accepted option and rigid one full authoritative private
zero-entropy move witness on each opening, but expensive4–9s and
compulsory second exact validation beyond fixed3s cap. Nine opening
modes all exceed3s, zero **fully certified** alternatives within
the prereg budget; no evidence of stronger alternative/ordering or
no possible move. Observed coverage/latency limitation, not proof
tactical failure. Second actual v50 group move displaced all22,
centroid ~0.25 toward left and goal distance worsened0.153in; no
obj0 contribution, friendly3:0 held by other units and home
contributors3→5. By actual v56 exit normal movement already completed,
coherent, all three audit modes no valid second move within
80–422ms: correct restraint. No actual new game, forced move, VP/
win or held labels. Audit SHA
`8faae439be769d2a23ebdaa03d828b5a15ac7d10883953aad1f44a4e9214a75d`;
evidence `.practice-artifacts/dg-tyr-rapid-window-design-v1/pox-movement-audit-v1/`.

Independent movement audit raw
`9aef0420883fb9e0c94cf09aeba2f71ed8f2d7b123ba217f801da86241e3d5ff`
recomputed all fixed action/plan/geometry/controller/movement guards
against certified public journal/tape, no engine replay. Both DG
Movement phases exited; later swap1 phase1 cap was Tyr's turn, not
unfinished DG Movement. Three single reducer and three single full
authority accepted private witnesses across slot occurrences, no
second certified repeat within budget, no stronger route claim.
Separate independent-seed private source performance diagnostic can
investigate these exact moves, never dispatch into the original parent.

### Exact group movement authority CPU optimization
Private strict empty-entropy authority profiling on predeclared actual
two v46 22-model Poxwalker same-unit witness actions (not original
parent dispatch) reproduced exact valid successors in isolated
1.55–2.125s baseline authority. Dominant exact avoidable repetition
inside recordMoveImpactCrossings: same unchanged member's effective
boardModelProfile queried repeatedly during static crossed-rule check.
Root `5539b67b3d00928159907e882864a2c45cc64937` hoists that pure
query inside a single synchronous member predicate, never across
placements/state changes; no raw/faction shortcut, no change to
DataSevered updates, rule selection, ordering, geometry, legality,
dice or model/score. Both exact source private full results/label/mask/
entropy unchanged, independently verified. Native primary47/47
(16 dynamic/raw/none crossing and candidate exact golden +31 related),
independent16/16; exact same ordered candidate lists, score/plan/
successor/entropy and dynamic grant behavior. Interleaved measured
same source authority mean CPU −23.94%/−24.31% in both mirrors.
Not general 3-second chooser/SLA or proven alternate tactical merit.
Patch `ad807e7cbfa570c6ce0ba6047e9c5ebfb91ea32482f8666ab2a2a719afb7d1c2`,
summary `834010d0af1cdb1b01fa45473301b22de56b277bcccb8af71eb5d858af624485`,
independent actual proof
`583d8b2c0207cac844feebc7c44009d47dff8d8dd5d4fa7703f4ef2cad6d702e`.
Evidence `.practice-artifacts/pox-movement-authority-profile/`.
No historical parent replay/actual moves or source result alteration.
Future four fresh mirror/first-faction source assignments remain
zero-run and may repin this runtime before launch, preserving fixed
seeds/layout/mission/order/caps/metrics and independent review.

Root full post-move-impact optimization regression: 2519 native total,
2512 passed, seven skipped, zero failures, raw
`0c59ce8b993bc43c4215a5149c800ae420f835f908b8bcf8b08d49939e97118e`.
Latest complete strict typecheck remains the previous DG/Grav 185
existing diagnostics; no new full strict claim after this performance
change until the next actual compiler run. Future source runner
prelaunch design prospectively repinned exact5539b67, original four
fixed rolloff seed assignments preserved. No actual source launch
before independent approval.

### Exact Orks Kustom Force Field implementation
Both pinned 11e Orks GDC Big Mek in Mega Armour cards list selected
optional KFF gear (0pts, XOR Tellyport Blasta), granting that unit
4+ InSv against ranged attacks. Existing explicit source gear
unresolved; actual native mirrored selected bearer/attached bodyguard
AP−4 fixed [6,6,4] previously threshold6 and damage rather than
4 save. No-field/dead/unattached-other/melee controls correctly6;
stronger actual defense and armour precedence verified.

Root `ffe5814a8f53db6bd767fee5652cb336c898be8c` adds exact selected
authentic single Big Mek gear typed/strict raw before lossy parsing,
preserves ordinary kit/points, rejects wrong host/faction/duplicate/
fake profile/quantity/conflicting optional Tellyport. No unconditional
datasheet ability grant or generic aura/weapon. Initial ranged defender
group effective invul is min(4, stronger) if live positioned selected
bearer belongs to exact target merged unit; melee and unrelated unit
unchanged. Core19.04 same attacking unit all attacks: actual combined
Precision test kills bearer on first pool, second same incoming unit
retains4 due initial defender pool; next independent unit recomputes6.
No extra persistence cache. Both seats, standalone/attached/sole
surviving/offboard, armour2+ and stronger invul precedence, conditional
UI gear/ranged statistic.

Final patch `4cea07e138a0517fb4f7e5a95debb3bd5812b2c931dc05d075845f1dfe643820`
fixture-only deep-clone correction avoids test AP mutation across
cases, production unchanged from first sealed patch. Final primary
1477/1477 related native, exact regression
`337d92b66d34beee59b0c4f721c0958a671ecb93af3b4e9b64f0eb4c78db3f45`,
independent19/19 KFF+strict Grav native log
`b40f0a97064b7525c514d1c4931945fd8962f9f009d23dd1d05485113dd9e440`.
Old genuine Orks full source still not admitted (missing measured
Mek Gunz/Dakkarig and unlabeled Boy/Nob bases, no guesses), no gameplay
or strength claim. Evidence `.practice-artifacts/kustom-force-field-v1/`.
Full root next regression after separate fixed source timing run,
browser still unavailable.

Root full post-KFF native 2525 total, 2518 passed, seven skipped,
zero failures, log
`ac61ae2bd7dabb5b9b6fef4075230e06c27cf8a83be361c436a2961b839b5d12`;
Vite final built8.61s log
`355e26fb45473e682d7bb2cabef542f7e51e3183c7cb8067d0297ea5f78e950f`.
Final full strict check running; no new browser execution.

Fresh four-source actual writer completed fixed assignments, separate
exact/seeded verification in progress: 152 setup/140 gameplay accepted
raw, 24/144 setup and29 gameplay >3s, three recorded normal fallback,
0 illegal. One new genuine DG|Tyr legal Rapid stop before actual
payment/decision (v85, Myphitic Blight-haulers→Leapers), two reached
R2, one immediate Tyr R1 Command v39 no legal candidate (not timeout).
Independent exact current public mask diagnosis: inactive DG's
Territorial Infection must be paid or declined before first action,
but active Tyr Hyper-adaptation proposed instead, all three rejected.
All four real DG payments and explicit free decline independently
legal zero-entropy clone; after decline all three Hyper choices legal.
Original parent unmodified, narrow owner/choice-order correction
under development. No strength or completed source admission claim.

Final integrated strict check post-KFF completed exit2, exactly185
existing diagnostics. Diff-mapped file/line/column/TS code locations
match every previous diagnostic (185/185, zero new/removed), raw
`d7f35c575709ea238c8732e2ea5dbcd44d03edd6f7b6ad4655ffecfdbb183a8b`.
No clean global typecheck claim.

### Confirmed Territorial Infection / Hyper-adaptation arbitration
New fourth fixed actual DG/Tyr source R1 Command v39 (source stop
SHA `3386353783b5544e0cf46f9ed89528848375ccda48a3ae19067699fa171bea30`,
tape `77e5b00b484fbcce4b3194c34aab601d1367f88b7a79024615f0dc0f19808be9`)
censored before any gameplay, public mask
`e0167dce0141a5b9d23d2a32bd0e7df5c1de0f20d6cb9b97107451c605c57fa0`.
Actual authority rejects all three active Tyr choices while inactive
DG must resolve Territorial Infection. Exact private foe free decline
legal and no CP/VP/phaseOpening change; four legal paid options each
CP2→1 and actual target OC+1, then all three Hyper choices accepted.
Wrong owner/repeat rejected, original parent untouched. Complete
source replay certification still pending at time of this correction.

Root `6e5ed82c89f84a46587fe9b0624d2d45c02f8006` defers only
actual eligible inactive named opening window, emits free explicit
Territorial decline before existing bounded paid variants, preserves
other opening/mandatory/resource priorities and no score/pay force.
Primary6/6 source+mirrors and57 related (55 pass,2 pre-existing
fixture-dependent skip), independent6/6. Actual legal generator
correct owner2, free + existing bounded3 paid, no rejects, valid
one-probe decline; source direct all four paid legal. Patch
`6512b77c0d01b157c9f334aa00a3fd9e68c0edaa0dc6473507684c64bda62564`,
primary proof
`f9a44a6c248b47f7b3b99e7060b26d7aa3652bfaeb3e902af0e8874bb8de2f1b`,
independent actual exact proof
`b516a49c9eb5f828ec3234edfb8d4ece50f5882116e454c175d9453df4f1db97`.
No parent continuation, entropy, VP or strength claim. Evidence
`.practice-artifacts/territorial-hyper-opening-v1/`.

### Fresh four-source improved-harness diagnostic final independent result
Frozen5539b67 final plan
`8f9c3b0801101474d1ba0a51d550b0cba88dcba66a8c6247c53ca92f70a9cc06`,
runner `68ebd3f9993843b260051128ca26927b746d17aae4c234afc961f206211d9c2f`,
four genuine fixed source assignments, prior caps immutable. All four
independent exact+original seeded verifier certificates complete:
292/292 total accepted (152 setup+140 gameplay), 4/4 setup complete,
two partials reached R2 boundary, one first exact live Rapid, one
censored no-legal-candidate immediately R1 Command (Territorial bug,
already separately fixed for future runtime). No actual Rapid paid or
tax resume, no illegal, 3 legal fallbacks, 53 honest >3s across
setup/gameplay, max4418ms: not latency or strength pass.
Independent aggregate
`2a04e83b86c184d10c3bb2040678cffa293e8d8b178e6bf2c9c18b4ac84fa5d2`.
Exact live source v85 swap0 Tyr-first cert
`45eaad304796af491ba73d82e0036215a7824395a599e3d0adf2c73c9da22a89`:
same current pending DG Myphitic1-8-0-0 weapon2 against Tyr
Von Ryan's Leapers2-9; seat2 CP3→2 genuine paid isolated legal
active6+ FNP/no tax/entropy, source unchanged and nomination
free+paid within2 probes. New broad DG|Tyr source distinct from
disclosed CK|Tyr B; stopped before actual parent decision or pay,
no branch or training label. New defensive paired diagnostic separately
predeclared, independent reviewed before any actual arm.

Nonoverlapping actual wall accounting on three reached endpoints:
policy choose91.83/104.30/84.67s, audit geometry50.66/62.16/47.61s,
authority dispatch14.85/21.14/14.30s, observation2.20/2.91/2.04s,
output0.93/1.13/0.93s, residual5.01/5.47/5.30s. Source-old caps
not comparable same-seed strength; better throughput makes actual
51/46/43 gameplay commands available, first R1 complete165.48s.
No generic bot speed guarantee. Evidence
`.practice-artifacts/dg-tyr-throughput-next-design-5539b67-final/`.

Future independent verifier-only reconstruction design also approved:
`2d21c9f040b6e12d2ac47463094dc759fa7c579e7e66bc30621d9598a3553bf5`,
summary
`66f70588f6713da22507e79d05314e66ac7b1748f6e439e5ab0c1ee788526721`.
Every actual row independently reconstructed from authoritative public
masks/actual plan, pure fresh control once per before/after, no
writer cache/alias/sampling, old-query canonical parity incl9 nonempty
actual movement rows, negative/tamper controls, median CPU −90–91%.
Future new manifest pins helper and revised runner, preserve all final
guards/masks/tape/entropy/caps. Old sealed verification retained.

### Selected Death Guard Icon of Despair Leadership aura
Both pinned GDC current/prior cards explicitly optional0:
Deathshroud Champion (one exact bearer, optional additional gauntlet
separate), and Plague Marines one ordinary boltgun bearer (boltgun
not replaced, not Champion). Enemy unit within6in of bearer worsens
its models' Leadership by1. Official Core Advanced Rules p72
[duplicate aura nonstack clarification](https://assets.warhammer-community.com/eng_01-06_warhammer40k_new40k_core_rules-was6fbu1ix-hfewhmxyiy.pdf#page=72)
confirms a repeated identical aura applies only once. The prior
source selected gear unresolved, actual native 56 fixed synthetic
cases 12/56 live selected hostile in-range cases threshold6 instead
of7 and wrong pass on [3,3]; 44 controls expected. No actual full
source admission.

Root `78d49f37ab3319368db349b19e681f4580d02331` exact typed
selected authenticity/host/bearer/boltgun/count, raw strict validation
before lossy schema, canonical idempotence and actual setRoster
checks; no grant from mere catalogue rule text, forged/duplicate/
wrong bearer or foreign gear, existing kit preserved. Shared
unitLeadershipCharacteristic adds one boolean named aura after
existing ignore branch within normal LD clamp and other distinct
modifiers. Actual 3D base distance to any live positioned model of
same hostile merged target (also individual-subset leadership queries),
only live positioned selected bearer; other same-name aura no extra
penalty, distinct source effects stack. Conditional equipment UI.
All56 actual controls now expected (12 fixed/44 unchanged); primary
11/11 and1549/1549 related, independent30/30 including KFF/Grav
regression. Patch
`9a912f975a9aca1c8f3cb97d91edbfd0d7bb0edbaf20844a2098455cb066954d`,
actual corrected proof
`f177bcb94129dc8128e37b40ad660817643368640695c44869e45db999d682b3`,
independent log
`680bc2172a95a9bbe5c51eed19a5db72d2844f3b95dd703d9598aaeb00c4d368`.
No other gameplay, score or source admission. Full isolated typecheck
was interrupted without diagnostics, not clean; root combined pending.
Evidence `.practice-artifacts/icon-of-despair-source-v1/`.

Separately fixed disclosed DG source registrations audit
`5fd44c0de2df98dcfacadb2a1617d701462d8ac1cd8adae75f0a798a75b64333`:
row119500…1995 exact 52 living/9 groups, every15 raw model groups
source kit/card/printed physical stats/points checked, exact both-seat
own observation after registration. Row5c31… remained strict reject
due explicitly unresolved selected Champion Icon in two groups despite
authority roster acceptance; the rule correction above does not
retroactively admit it. New exact source formation design for fixed
1995 DG + disclosed train Blood Angels separately checks held family/
exact keys and current source validity before any actual setup.

Root combined final post-Territorial/Icon native: 2542 total,
2535 passed, 7 skipped, zero failures, raw
`8cd64f1ab0e9dc8edf9d4a8e47d1abba15a9f23dc8bf078119613132bd39ebeb`;
Vite built9.98s log
`d91846817b03cc313608025d5559aea35acd15c98196dab3470d8f4e3ab76699`.
Final strict compilation deferred until measured isolated source run
releases resources; previous185 known. No browser pass.

Current Icon-corrected source5c31… now exact actual native
registrations both seats, 1995pts/114 models/15 entries/11 merged
groups, both explicit Champion Icons preserved,17 raw model groups
verified exact GDC/source kit/stats/points, four leader attachments.
Own-seat observed group325pts22 Pox+leaders plus four further20-model
Pox groups. Current authority effective Shamblerot Poxwalker
BATTLELINE makes 2000-cap valid (raw-card-only verifier discrepancy
not an engine fact). However two Plagueburst Crawler hulls lack
verified actual dimensions; documented 122×152 approximate fallback
is not strict source fidelity. Whole roster remains rejected, no
admission/formation/game/old relabel. Evidence
`.practice-artifacts/dg-icon-source-current-v1/summary.json`
`028ac45a9b281c6c6868e479c77204a0c6b751eaca2b572a67f831cb85748d8d`.

### 05:15 MSK — DG/Tyr defender CP isolated public-position check (R2)
Predeclared eight new paired seeds, 16 serial arms, on frozen 5539b67.
Source is an exact actual DG/Tyr live position, but the simulator starts
from its public mask, not the complete authoritative parent. Source
certificate 45eaad304796af491ba73d82e0036215a7824395a599e3d0adf2c73c9da22a89.
No parent continuation or gameplay strength claim.
Execution-plan SHA de5917d59b36fa40872a4c2ba3c5a0fd68a499342221504070fa6f6a8a9e8da2;
runner SHA 8b3425e026f96255514dda212b742b5d6eeb523051bbc5a050861fffec6eb7a0;
aggregate SHA 90aa2db2b6552382d704b181ce5df91f437d33f70977e1c4fdfd44ec34d8e62b.
All 16 exact and seeded replay certificates passed, 34 accepted
commands and 59 draws; all paid arms spent exactly one CP, no VP
change, zero timing failures. All 16 censored at the same strict
original-shot completion check (shootingCompletionStratagemWindow
still present). Zero of eight admissible pairs, no effect estimate,
no labels/fit/ranking, no retry or endpoint relabel.
Independent audit verified 112 per-arm file/log pins, the frozen
arm order, all commands and draws and the same 0/8 result. This
is not by itself a gameplay defect. Further source inspection may
inform a distinct future endpoint, not alter this result.
Evidence .practice-artifacts/dg-tyr-defensive-cp-r2-frozen/.

Integrated strict TypeScript check on exact runtime78d49f3 completed
exit2: 185 diagnostics, 546 lines, SHA
d975299489f6ab45166aaee3966bb6211faf391b05a2b7f0ed5f72074c543f87.
Against the previous exact ffe5814 compile, diff-mapped
file/line/column/TS-code multiset is unchanged: 185/185, zero new
and zero removed. Global strict typecheck is still not clean.
The independent source-only DG/Blood Angels preflight was approved
on 78d49f3 with original rosters unchanged, before a separate
four-assignment actual setup-only trial. No new game outcome yet.

### 05:29 MSK — exact disclosed DG/Blood Angels setup-only trial
On frozen runtime78d49f3, same original 1995 DG/52 models and 2000
BA/35 models, 2000 matched format; 4 actual mirrored first/seat
assignments, fixed new seeds 1996101,1996106,1996201,1996202.
Both seat registrations preserve source kit/attachment identity;
DG 22-model 325-point unit with Typhus and Noxious, BA all four
original attachments. DG Locate and Deny and BA Extract Relic on
fixed compatible p42. Four accepted sequences 39/40/41/40, 160/160
exact and original-seeded; first R1 Command only, zero gameplay,
illegal commands, fallback or VP. 152 policy decisions; two over
three seconds (3046.003/3037.526ms), max12 probes, no latency pass.
All four actual setups under 45s and 64 accepted commands.
Independent audit b7bba7970326ddca11fd85c18bf2f080d40757c7eb61965181c2be5eacf4b5a5.
Plan 2d263c4797dfd79053213877d648005c2a9b14a247b17381f868eb89a2573092;
aggregate e873728857262baaf4185546e772e4bc796aac85ec98a83f5d9710d5f8e3a294;
runner aeb63eee7dc5867a9e6e3d56d620452e4c6505bbe1d92d7e547f5b850fe74818.
DG group's initial assignment seat1 assault/capture objective1
(23.499 inches from target), seat2 assault/mission objective3
(17.109 inches), actual movement and primary untested. No
admission/training label/candidate strength inference. Evidence
.practice-artifacts/dg-ba-source-setup-78d49f3-final/.

### 05:32 MSK — actual source Virulent Aura and completion metadata
The fixed raw DG119500 source includes an attached Lord of Virulence
and Blightlord Terminators. Both exact bundled GDC cards define
optional ranged full wound rerolls while leading the unit. Two actual
mirrored native controls reproduced a complete omission despite
two failed wound rolls; four dead/unattached source controls showed
the same failure without a grant. Before evidence
d8ad65649e53ce640b877ceeddb77afac1e428e50e1a1512db14480af717be6f.
Narrow correction limits the aura to a live, positioned same-owner
original attached Lord and living original Blightlord/Deathshroud host,
including the leader's ranged attacks, not melee. Preserve existing
full-reroll precedence, one-reroll guard, Twin-linked and Command
Re-roll, and manual optional selectable wound indices/keep for the
attacking human. No broad automatic player interaction.
Corrected actual proof 2231c20e16c03fb4c3394ee9d743b6e659245acac482f401ea1f5ede1c26c2df:
both attached runs now reroll [1,1] to [4,4], two accepted wounds;
all four dead/unattached controls byte identical. Primary 8/8 focused,
1570/1570 related native; independent 8/8 and six-row compare.
Patch d25e3d8ea069d980d55320ac3d530fa3cae12a7d53c183a7613fc14d493ed6eb,
corrected summary e04afa6e959446dbdf86cc0ec8cb496d2700727bd8ae5911440b774f047f4fa7,
independent log 1c1a44ae07e2dbc8cb44c7083f698e35ec9cc7234a71140a7cbcb9bc948dbb31;
root merged 5ee4c18. No new setup/game/strength.
Evidence .practice-artifacts/dg-ba-selected-source-audit-v1/.

Separate read-only investigation of all16 frozen DG/Tyr R2 stops
proved the shooting-completion marker was passive: zero legal
options, payments or decline for either actor, unchanged owner
when removed from a pure clone. Source proof
7e06d0039afb6e2e9425d2f66a96db4c7e968bd80852f4b415f10650aa9ee839.
Registry capability falsely selected base completion cards despite
nonmatching detachment. Narrow matching-card gate only, no global
base helper change or CP/target filter. Genuine registered-family
marker creation and actual options/hit/miss/owner/CP preserved:
17/17 primary and 13/13 separate native review. Patch
2fcad28fa95c394d7db76075e4bbec68909a65f8098e01a7de24354caf4ca39d;
independent log dab1f05df94caa5d8cb827a0f9427ff643023e3c9145a5e2360050bf3415fa81;
root06e7684. Metadata correctness only, no demonstrated game-action
impact, no change to previously censored R2 or effect estimate.
Evidence .practice-artifacts/dg-tyr-completion-marker-source-proof-v1/.
Combined full root regression pending.

Bounded Pox local-neighbor repair on earlier exact public v46:
one preregistered source diagnostic, corrected prelaunch separate
blocker-query budget, immutable original home index3 control1
OC21:0. 109/256 geometry checks,16/24 leader endpoints,3/3 valid
leader branches, zero DFS or complete formation (each had an empty
neighbor domain). 452.845ms geometry. No authority action or successor
and zero accepted entropy; original goal/home source unchanged only.
One ordinary generator comparison 42/230 probes,10 unrelated legal
actions, zero reform,3023.729ms over cap, not exhaustive.
Summary 8e280d071806b8d80bd16cb7ab7909ca4216f6bb1fce93252f62c5b7e1ed7669;
independent postaudit 1d6f4e05e941b43e644fec653dca4bc7d3272399ccc2aa00ae71ed01fd5e5033.
Status UNKNOWN for broader search; no movement improvement, game
defect, fit, rank change, source retry or forced movement.
Evidence .practice-artifacts/pox-local-neighbor-repair-design-v1/.

Final combined root native after 5ee4c18 + metadata correction:
2558 total, 2551 passed, 7 skipped, zero failures; exact log
62f3d454618167d6de0a05a24c995d7cda9dc1429618a3bea85b56b43bedd78d.
Vite built 7.17s, SHA
26d2735fa0636bde7f8240ed44051ee3f8aeae23c0c5ae1ac0ec78313a54d47a.
Integrated strict check now in progress; no browser execution.
Combined strict on exact runtime5ee4c18: exit2,185 diagnostics,
546 lines, SHA483ff62e4944e3643955eba80ad685b2f838f3460afb953d1d85916fa48ddf84.
Diff-mapped location/TS code multiset against 78d49f3 unchanged:
185/185, zero new and zero removed. Global strict remains not clean.

### 05:54 MSK — DG/Tyr PUBLIC-position defense R3
Separate prospective eight pairs/16 serial arms on corrected runtime
5ee4c18 and same certified public origin, not full parent. New fixed
seeds, exact original strict endpoint6345a1bd06e83607845190fb8102109d97d76822b4bbd0c8bba3ac27f7d82bed
byte-identical to R2, naturally no false completion marker, no
exception, cleanup or earlier result relabel. Final execution
33df25417e21a784024d5d0ab2e1be72c3f791b974824a0fadea1ea8ea613ff3;
aggregate 144dfce0a5d35aed251de648e0d0d3ec6879f1e5ea1c4f84ab7815ed039fa627;
independent post-audit 4fc01616837a490c8626e250ea43082aa5cfe406ffeab72762b60ed1518b4080.
16/16 strict settlements, 8/8 admitted pairs, 26/26 exact and seeded
accepted commands,27 actual draws, all8 paid legally one CP.
Seven no-damage ties. One pair free loses2W/0 models; paid3W/1
despite five FNP6 draws/two saves. Same initial approve [6,4,3], but
different post-approval seed cursors and actual damage2 vs5;
common initial seed does not ensure matched semantic damage draws.
Descriptive −.125W and −.125 model delta is NOT an efficacy
estimate; no promotion, CP or policy adjustment, VP or strength.
No objectives changed, assigned group had no actual contributions.
All 128 arm file/log pins independently verified, no illegal command
or timing failure, two incumbent decisions up to577.117ms.
Old R2 0/8 immutable. Evidence
.practice-artifacts/dg-tyr-defensive-cp-r3-frozen/.

### 05:56 MSK — certified sparse ordinary movement witness
Separate hypothesis on same exact disclosed Pox22 v46 public source:
keep original blocked model positions, do not force full translation.
Exact runtime5ee4c18, final execution bd133242eaf49664dad03c28051ead771872635615d7c48185bff4264955fa6b,
runner627df27e807383d376ed21c9bf11cfc056bb93c1fb47437654c26c77f7299174.
First fixed 2-inch direct projection,93 geometry calls (22 model,
18 pairs,52 closure,1 whole),478.811ms. Exactly10 move about2
inches;12 omitted full canonical model states unchanged. One actual
private zero-entropy sparse reformUnit in968.025ms, committed Normal
Move 1:1:1, lastMovement serial1 same unit, coherent and zero invalid
movement positions, phase/active unchanged, no pending/draft.
Goal centroid gap15.76810679085 to14.85905788435 (0.909049 inches);
same home3 controller1, OC21:0, exact five contributors and all
six controls unchanged, no VP/CP/wounds/other model changes.
Ordinary generator comparator one3026.266ms (over cap),43/230 probes,
11 unrelated legal commands, no same-group witness, zero draws;
not proof of exhaustive coverage gap or improved policy.
Summary 69a17e719f61709f463287fd46d2e5682d48d1a90e2840dea8545119d61e28f9;
raw successor1255049ced577b584479fb31703db534e468c9ae73e5813b0f131931137e3e85.
Independent post-audit verified all nine raw integrity pins and 88
runtime pins, full canonical 12 omitted models, 10 exact spend and
all six controls, prior three UNKNOWN results unchanged.
Evidence .practice-artifacts/pox-partial-stay-design-v1/.
No production integration, source continuation, ranking or strength.
Potential bounded experimental generator integration to be reviewed.

Read-only R3 common seed divergence root cause: match-random
nested replay of stored trace value invokes sample?.() without
recording a new fresh command draw. The free interchangeable casualty
preview replays three earlier values; paid FNP skips that provisional
preview. Exact LCG cursor differences confirmed from frozen tapes.
This is seeded experimental RNG-isolation weakness, not proven live
tabletop/crypto gameplay bug or expenditure entropy. Existing old
runtime exact/seeded evidence remains valid on that runtime, never
relabel or replay as a new result. Source analysis
b4f20a36c6aabec4747820b68071d777802e36ac2394d3c571adcbf8a05a02bd
in .practice-artifacts/dg-tyr-defensive-cp-r3-frozen/.
A narrow mode-specific proposal and new fixture controls are being
reviewed separately; no current runtime change.

### 06:17 MSK — actual first-round role execution, DG/Blood Angels
Frozen5ee4c18, four new mirrored fixed seed assignments, original
1995 DG and 2000 BA kits/attachments, p42 Locate and Deny/Extract Relic,
first R2 Command boundary only (not complete games).
160 setup +405 actual gameplay accepted =565 exact and original-seeded,
48/48 recorded milestone rows, zero illegal or fallback, 61 decisions
over3s (4 setup/57 gameplay, max4682.883ms); all setup≤50.208s,
game≤208.378s under separate 180/300s walls. Predeclared plan
b71ee03064b91d1557ed9d22bae30d3c1fa394ce047cfa0ae390ca1ba0318f7d,
independent aggregate
f99e41acedcd2a9b0e97761cea1bb9bf68cbaa526bbec05c7db5ec9ea5b35867,
separate postaudit
b3dcc71ac5e54cc43b05d683140a09be3cc7a71048762d4e6fa3a7d257ae4d1f.
First source two actual completed Sensor Sweeps: DG1-1 at central3
removed owner1 area0 and BA2-4 at central1 removed owner1 area1.
Three other sources no accepted start/completion. Repeated protocol
offers are not independently proven eligible actions unless actually
accepted (no stored candidate list, no new branch). Initial five
shared-owner markers in all four, final3/5/5/5; source rule permits
at most one sweep per actor turn, exactly one removal per complete.
Exactly-one-marker relic condition necessarily unreachable in R1,
not a failure of plan or metric relabel. No extrapolation beyond R1.
DG merged 22 living every source; home retained by DG, no merged
actual contributor at fixed destination; fixed M1→M2 goal centroid
progress +.02519,+.19893,0,+1.83215 inches. Reassignment separate.
Predeclared strict Normal Move measure 8/56 (0/4 merged): confirmed
48 raw new same-phase normalMoveCompleted tags/same-unit lastMovement
and other coherence/invalid/draft guards, but consecutive ordinary
actions reset record serial1. Actual raw merged completion 3/4, not
invalid or unfinished moves solely for identical serial. Do not alter
sealed count. Source-only separate Tripwires/Surveil consumer causal
hypothesis under pre-fix native reproduction, not yet proven.
No independent strength, fit or default policy change; evidence
.practice-artifacts/dg-ba-role-source-final-v1/.
Additional stored-trace audit 9eadec892eca895475b2c7ccc12de82446f05b1882b5be0442f2fb3b11b2ba12:
actual 22-model group reformUnit v54/v116/v100, max model spend
0.2504/0.2504/2.013 inches, exact own normal tags; third no own move.
External max4682.971ms,61/557 actual policy decisions over3s;
game wall731.057s (choose568.687s, dispatch73.910s, geometry58.361s,
projection12.819s, write3.408s, residual13.872s), setup185.853s.
No new branch or metric reclassification.

### 06:22 MSK — seeded experimental random-cursor correction
Runtime correction removes only advancement of seeded sampler on a
stored nested trace value; true fresh draws, strict command tape and
normal live crypto path unchanged. Baseline source identity now
includes match-random. No old sealed executable rebind.
Exact patch7533ad0a716a33dfd0b5c9ecb0fb35f87405b3edff10df83d49482488b9ffdf2,
root771a7a9. Fresh public v85 fixture seed777777 (neither prior series)
now same free/paid approve[4,4,1], same cursor and pre-FNP damage1,
only paid consumes its additional FNP draw. One fresh rejected seed
draw rolls back; wrong-owner/stale/under-draw/rollback/fork, nested
replay/exception/exact strict and old executable+baseline gates
verified. New native4/4, existing24/26 with2 existing database skips,
0 failures, independent proof review. Logs
7469c48e3699bb20f8e7d185b3de2f5144b998231af3f02af899f432f23adce8 and
ccdd4f3165e55e361f9c836118757cfff2d62a4c0e6ece34dcb9d8134d9b5a4d.
Isolated baseline322f5892aa72dc02d9b563885f6f600c8e01ba82f3aa3805d76307a92377ee37,
execution6adac203ca30262c26dbc7f7eddf39cd462ef1ec2a3bdb1bbe84fc844515d564.
Old R2/R3 provenance and results remain on their original runtime.
No efficacy estimate, no promotion, no claim arbitrary raw model
descriptors intrinsically check seed contract. Full root regression
pending other movement correction. Evidence
.practice-artifacts/seeded-rng-isolation-v1/.

### 06:23 MSK — bounded sparse generator experiment, failed acceptance
Optional isolated flag on frozen5ee4-based V3 stage, not root runtime.
Prereg4c8f4b91c88d243a831263b2dcc7fb583ed77a3d8b578c97a71a428e5614605c,
seal cfddb28ba63106dcf3beecd2ba064c2d2f70ddfc4eee8d8f5be2214396e14fba,
patch47cff2b3c1ba04a0024dd26f4a7c50765c5075a28f13b9c841d112ca48bb8f2b.
Native75/75 (11 new). 18/18 unique ordered A/B attempts and results
once only, 123 common legal preview successor/tape exact parity plus
common score/order and same incumbent selected at all9 pairs.
Five newly nominated sparse actions independently exact legal
zero-entropy, but intended Pox1-0 not nominated within real v46
budget (A/B walls3254/3221 and3097/2940ms, no sparse B); fixed
other DG1-5, Tyr1-1, CK2-10, late real2-10. Several ordinary moves
displaced (2/3/8), late B new >3s; six prereg acceptance failures,
FALSE, no default promotion or root source integration. Aggregate
77562e7acb4db149347465bc9fb49a79e2ee0afa0a1978b06f68f719da9fce28,
integrity1333ccf0cc2348cb93a37a2d2c4a4f437d3528e98fe93f7bd51122bafe5cb407,
independent post-audit
eabb802344279a0690dc3547b74b9aff4a4250c81f9fc15fd20ab9b5751cfaf8.
No rerun, threshold change, transfer execution or strength claim.
Evidence .practice-artifacts/sparse-normal-staging-generator-design-v1/.

### 06:24 MSK — shared movement identity caused two actual rule failures
DG/BA raw trace same serial1 motivated separate source checks, not
reclassification. Four actual pre-fix mirrored legal distinct moves
confirmed two real rule failures: second Tripwires omitted D6/stun
after first[5], and second Surveil enemy-token removal omitted
after first correctly removed token; friendly token preserved.
Before logs87e7bbcd11aab100e063955d63f7976030001b9b1776c64a896b44e970d4b13b
and27454f27386261fe2069c3aa8ca9be68ea9b193d749303124449de59689dd129.
Ordinary action clears immediate lastMovement; independent optional
monotonic safe movementCompletionSerial preserves identity across
that clear. Legacy valid serial max migration at cloned boundary,
invalid null/negative/noninteger/unsafe and overflow rejected,
increment only after valid completed movement, no draft increment,
same recency/phase and rule conditions unchanged, rollback original
state intact. Neither old sealed movement metric nor old replay altered.
Actual post-fix both mirrored Tripwires tape[5],[5] and both stunned,
Surveil two enemy tokens removed, friendly retained; serial1→2.
Legacy17→18, incomplete route/checkUnit commit, actual phase change
without stale reaction, overflow no RNG; focused8/8 primary and
8/8 independent, related433/434 with1 pre-existing DB skip,0 fail.
Final patch5c184fb104e5ee157b4dc5aef518d55c0a3c0d63cdc5edb1c40ba99eb97db065,
summary6a1bd0ba4429d4690d04d2151fa7995a9b547a6e549f6cab499dc24d7e0a4eac,
primary focused11ba5c6a9320d28a009601a825c7afcc199aa284a610654810f15cd1a185f0c3,
related13fa3e91cd3392757b9f4b2b8975791fbad02b3fabdd23a4642b5811535d3e4d,
independent f2ee1df9ef131d7ff47236ac5c268f6dce005c2fe75cd487793f84b640ce3d85.
Root merged b39ac34, full combined native+Vite pending. Old sparse
flag was never adopted and would need new-runtime serial validation
on a fresh prospective experiment. Evidence
.practice-artifacts/movement-completion-serial-v1/.

First combined root regression on b39ac34 returned 2542/2570
passed,7 existing skipped,21 failed, Vite success. Preserve raw
first log .practice-artifacts/combined-live-correctness-seeded-movement-v1/native.log
and failure exit; do not report as clean. Sixteen historical
movement-profile golden digests compare full pre-counter snapshots;
new additive counter requires test-only explicit legacy projection
after asserting correct fresh identity, preserving original hashes,
all other state, action/order/score/entropy/plan controls. Five
previous seeded-reset rule tests rely on old nested sampler advancement,
including Protection of the Dark Prince; evaluate each separately
and use explicit strict semantic fresh dice only if the old reset
dependence is verified, not weakened mechanical assertions. Test-only
migrations in isolated review, no production rollback or old series
relabel. Re-run combined suite after review.

Both test-only migrations independently reviewed, actual previously
failed cases now pass in isolation. Movement historical projection
patch217a1cb3ddd35798331d81144281389b06943e95d42f9a2a50dc778d7b590430
(root f48c9d3), 16/16 old full digests/action/score/order/entropy
controls match their byte-identical frozenPristine SHA
237a7b0f3cf5f05485bf46650d141237a77fdfbdf6b60621b638fcfa9390414e.
Assert actual fresh movement counter/serial1, phase/same unit/tag
and coherent group, absent counter for noncompletion; omit only
new counter in historical digest projection, never actual state.
Related130/131, existing DB skip1,0 fail; evidence
.practice-artifacts/movement-serial-historical-projection-v1/.

Five old reset-seed tests now explicitly use strict fresh dice
partitioned from the original intended old LCG sequence, no
seed substitution or weakening assertions. Protection of the Dark
Prince, Warpfire Infusion, Emperor's Chosen, Haloscreed, Arisen
Tyrant 5/5; new full/partial/decline and no repeat/range/owner
controls. Patch1f73d0cbb29c4d7650900a5ced8cce053867778b3dbb997801fc38532c83de3f
root55a104d; targeted log
177d23ade8dcd9d4ce482255ec9ce0721c5bd643a582c7bfde5483564bb020b8.
No production or frozen golden/source changes. Evidence
.practice-artifacts/seeded-rng-isolation-v1/test-migration/.
Combined full rerun started in separate v2 artifact directory;
first failed full log retained, no global pass until actual result.

Final combined rerun after reviewed test-only migrations: native
2570 total,2563 pass,7 existing skip, zero failures (exit0).
SHA e63026d3405cde900765d81cc3a7dd4dc186150c0ef33353c1e19d36f51b4e12.
Vite exit0 built7.94s SHA
187f22e14a7491c4b87ebeb98445255d62e482d2355b8fd7322c142845b79983.
Separate v2 evidence retained, original failed full native untouched.
Current full strict started, not asserted clean; no browser pass.

Strict v2 first check: 186 diagnostics, 185 mapped old plus one
new test fixture TS2739 (computed numeric keys not explicit both
seats). Raw bfe7aab37921726d1421abf28650579b11b3ed0cc7ae17fd12bf84747bd6d578.
Test-only equivalent explicit seat1/2 mission primary values
(ebed578) leaves runtime and fixture behavior unchanged; targeted8/8.
Final strict v3 exit2,185 known diagnostics/546 lines
SHA25e55fad83dbcefb137a4e53c90fcc2bc2a5933c0893137e695f232e97be7bab
diff-mapped previous5ee4 185/185 locations/column/TS code unchanged,
zero new/removed, global strict still not clean. Full combined
native prior2563/2570 and equivalence-targeted8/8, Vite7.94s.

### 06:58 MSK — baseline ordinary movement permission profiling
Instrumentation-only isolated stage on b39ac34, no cache or policy
change. Four fixed mask invocations exactly once, logical clock0
and cap96 (not real-time SLA), all legal/ranked24, probes56/30/24/24,
zero fallback. Exact accepted/rejected single probes, fresh tapes,
source, ordered candidate and preview/score evidence retained.
Seal98801384aac5c286ec521cd94ae19d8f37d0da7bb91a88cb8ec20a4c10445cb4;
aggregate43046d7274660b2853c518d6dbef08cde6aedc517c728ed63d3a99c968204dd8;
independent audit
e0ebea541ee4d5726128479c445637c7676713e443d5c7138ddad280dcdd3bf9.
Both v46 mirrors repeat permission CPU 494.806ms/13315.396ms
(3.716%) and425.995ms/12390.316ms (3.438%); first calculations
177.956/185.793ms excluded. Early40.308ms/.785%, late165.681ms/4.644%.
Absolute150ms threshold passes both Pox mirrors, but even
optimistic removal of all measured repeat cost alone is under4%,
not required10% whole chooser fixed CPU gain; instrumentation
overhead caveat. No optimization implemented, no retry, A/B,
transfer, adoption or strength claim. Evidence
.practice-artifacts/ordinary-movement-context-reuse-design-v1/.

### 07:01 MSK — source-specific immediate goal feasibility
Read-only exact reconstruction of first fixed DG/BA R1 own M1 before
movement, old5ee4c18 seed2007101, v46 after45 stored prefix commands,
same old exact/seeded certificate and own public mask canonical
c5adba78d1b15caaf4fa7c4e42490463753d95f2a3ff418c47181b940d1901c3.
No new command, entropy, source/metric mutation or game. One-time
plan af6cd31cac3674c9ae8dd1994e6376720a22400e21e8c349088dad5af058e5f3,
proof17628e255deebb2e9356b6111da61596ac152d2f56b55947ce077f6b54296195.
Group1-2 exact22 models mission/assault Sensor Sweep central3,
R1 phase4 own turn-end deadline, not explicitly staging.
Current effective OC1 each, no shock, all round models, printed
M5 and effective6 via live attached Noxious Blightbringer, spent0.
Actual objective3 has21-vertex terrain area, not 3-inch display
marker. Independent recomputed optimistic horizontal center-to-area
minus exact physical radius for each living positive-OC base:
nearest model1-2-0-1 gap9.20056596in, actual sampled gap9.20068856in,
minimum shortfall3.20056596in, farthest18.1933in. 0/22 can contact
area under current Normal Move even ignoring walls, engagement,
coherency, height and rotation. Effective per-model OC transform
parity with original shared objective control, linked-area known
control passed. Untouched old source exact reconstructed first,
pure diagnostic protocol copy solely appended export, no actual
source edit. Neither future Advance/charge/reaction/other actions
nor eventual mission impossibility proven. Immediate ordinary
movement reachability limitation suggests inspect assignment
deadline/assignee as well as routing. No sealed strict metric
relabel, no strength or default change.
Evidence .practice-artifacts/dg-ba-role-m1-reachability-audit-v1/.

Separate source-only plan interpretation: Sensor Sweep start
own Shooting; unit needs positive current OC, actual ordinary
action/shot/Advance/Fall Back/engagement/shock restrictions unless
an established permission, any living member may contact region.
Own effective control plus same unit contribution/settlement
is a separate end-turn condition; no-control start is not in
itself impossible. Current fixed mask permission after Advance
false and ordinary current contact excluded, Nox +1 already
applied; no current reserve/transport alternative established.
Current planner canStartAction returns true outside own Shooting;
soft objectiveSuitability subtracts 2.5 even for true area
and projected control can label a mission before contact verified.
Source-only design ecb04ba5ac59b0dac00567b13ac2554de6f210761d02a6eaab9bae3264d823dd.
Initial next step explicit diagnostic annotation only: no assignment,
role, priority, score, feature or default change. Distinguish
current_normal_excluded/unknown/start/settle windows, all living
placed bases as conservative superset (OC0 model can contact if
unit otherwise positive), special/Advance possibility unknown.
Actual behavior/replacement would be a separate prospective test.
No new execution or strength claim.

### 07:09 MSK — two-source conditional defense, inadequate information
One fixed prospective serial32-arm diagnostic on corrected b39ac34,
DG public v85 single Krak and CK public B v96 exact attacker
decline original combined declaration, no actual full parent fork.
Root execution32880aec…; final joint semantic hardened
0b78d856598e5ae702d9e8c55c2b32990cf75d0cc4e5910694bad70315123cf3,
original joint/subplans/preflights/strict endpoints immutable.
All32 strict settle and exact+seeded independent,128 accepted,
505 fresh draws,16 paid legal1CP zero-entropy, CK all16 fixed
Merciless decline and combined declaration zero-entropy, no VP delta.
Semantic comparisons fail closed missing/type-invalid mandatory pools
or actual actor/action/CP/VP mismatch; earlier FNP semantic allocation
not necessarily actual RNG chronology. DG 8/8 semantic matched but
all first attack dice2 (fixed stride30 seed correlation), zero positive
damage opportunities. CK strict8/8, semantic1/8 (one incoming9 damage,
9 actual FNP, zero raw W/model difference), six allocation identity
differences after actual FNP and one later hit mismatch, seven censored.
No averaging unmatched, no pooling or causal/optimal CP inference,
both predeclared information gates fail, treatment-dependent exclusion
would preclude unbiased effect even if admitted. No seed rescue,
retry or prior result reclassification. Aggregate
19be98d7dd6f8456325a7b2f82636daa05c4705231c171bfa68a344053ac86dd,
independent report
763928f61f949ea51c247518fbcdef160a165249a8dbc15a365462bb2ceff664.
All288 raw file/log pins independently verified;48 incumbent decisions
max383.284ms. Corrected RNG consistency still does not guarantee
semantic alignment of later outcomes after FNP. No strength,
fit, default policy or VP recommendation. Evidence
.practice-artifacts/conditional-defense-two-source-r2/.

Fixed DG stride30 first LCG cursor increases49,935,750 per pair;
all eight fall in D6=2 interval, exactly verified frozen outcomes.
Future prospective domain-separated SHA256 experiment/source/pair
seed derivation and metadata-only collision guard, no sampling or
first-roll preview, not a mathematical independence guarantee.
CK later fresh dice and allocation legitimately depend on earlier
actual FNP, so exact controlled semantic stimulus would be mechanics
only and not normal-seeded strength or unbiased CP utility. No new
seeds, repeat or rescue. Source-only analysis
c0935306145f71c3a5225a3da9297a9b9ccd4ef71f9fbbb4d55e1e750aca730a.

### 07:10 MSK — disembark reject cost baseline
Separate four fixed masks instrumentation only, new seed, no cache
or prefilter; all24 legal and ranked, actual probes56/30/24/24,
no fallback. Actual stationary own carrier and exact passenger scope,
default/tactical only, literal distance rejection and empty tape.
Primary swap0 32 distance rejection CPU243.704ms /13698.177ms
=1.779%, mirror6/69.910ms /12954.212ms=.540%, controls0.
Primary gate10% false: repeated rejected probes cost little
despite count. Accepted reform authority CPU5641.593ms (41.18%)
and rank.afterFeatures5196.691ms (37.94%), mirror4872.471ms
(37.61%) and5539.146ms (42.76%), dominant measured regions.
Fixed clock0 envelope not SLA; inclusive subregions not summed.
Aggregate d8ef705c00cce84b51bf30f7acd6291978df8f2f5a077deaa49512ff5ed14b11,
integrity afdd02c6aa4be8c665197a2623bdc6216a54478942727fae546bd6864f75b6f9.
No prefilter implementation or A/B, no default/strength.
Next deeper feature-subregion profile proposal, not extra replay
or arbitrary shortcut. Evidence
.practice-artifacts/disembark-reject-profile-design-v1/.

### 07:24 MSK — deep afterFeatures profiling
Four fixed one-shot logical-clock masks on b39ac34 isolated
instrumentation, each24 actual afterFeatures and legal/ranked,
probes56/30/24/24, all96 accepted successor/tape/feature identities
verified; exact original snapshot AND model-object references,
one actual feature invocation, no extra calls/cache.
Primary 2400 repeat direct profile calls139.825/12976.208ms
=1.077549%, mirror2400/123.404ms=.968832%, early3.123%,late1.837%;
10% gate false. Actual effective OC per-model adjustment loop
4315.665/5004.190ms =33.258/39.287% whole v46; early10.436%,
late13.227%. Raw objective geometry250/241ms ~1.9%.
Region timers nested/nonadditive, no speed estimate or cache.
Aggregate d2bd64cff52bf67004ef36b9b8de81b795e106c79910af5bb147ba888c485092,
integrity d2faaacf3bbde7cf6f46f35e658486c25a290a008d3c4da112d2b9325e7c2277,
independent report5101e7b79c0a03d08222ba6a0e6339f4dfc9fc8dba4aeda49d67b16c8ca9f7f3.
No source/default change, no retry/transfer/strength; evidence
.practice-artifacts/post-preview-feature-profile-design-v1/.
Subsequent source-only high-leverage investigation of accepted
movement completion's all-army endpoint validation vs unused
unrelated units (existing affected filter retains all comparison
models), and per-model effective OC loop.

### 07:26 MSK — accepted reform endpoint-validation scope profile
Distinct virtual-loader instrumentation on same b39ac34 and exact
deep baseline logical clock0/seed3629145079, disk production unchanged.
Four once-only actual choosers match full ordered probe/action/reject/
tape/candidate successor/rank/score/decision evidence exactly.
23 accepted ordinary committed reform scopes each, exact unit/phase/
fresh identity/normal tag; global/reject/special scopes kept separate,
no extra validation/apply. Primary822/920 unrelated endpoint evaluations,
outside timer floor0.0004469ms/call, corrected67.8936482/12206.185ms
=0.556223%; mirror.424706%, early2.033354%, late1.391716%.
All below10% gate despite large count, existing affected-ID filter
not adopted, no cache, no speed/default/strength. Comparison
4ca396ca20c025d829a83d4de9070aabe22155921fc1b065cdc9a60e5d455ece,
independent bb983c9dd4f23927830cc5f1fbcf7c7d473cbcd1621fc47f4ea43887dfb473cc.
Evidence .practice-artifacts/affected-endpoint-profile-design-v1/.

### 07:32 MSK — actual effective OC/Scabrous Soulrot helper hotspot
Four once-only isolated baseline profiles; no skipped or reused call.
Original local adjusted OC (not raw OC) and exact state/model identity,
partition A !(oc>1), B first eligible living/placed same owner/unit,
C later actual eligible group equality, D individual fallback.
Primary A1104 actual calls1006.623ms (5.55%), C960 actual calls
3751.160ms, combined4757.783/18135.513ms=26.2346% whole CPU;
mirror A894.475ms (6.56%), C3289.612ms, combined30.6997%.
Controls.2969/.1438%. B336 each, D0 on v46, all3504 C actual
Boolean matches across4 but ALL FALSE; not adequate positive proof.
A-only threshold10% false, A+C threshold true for considering
narrow isolated implementation, not predicted or actual savings.
All24 legal/ranked per source, probes56/30/24/24,96 exact actual
afterFeatures/successors/tapes, zero wrong/duplicate/invalid refs.
Aggregate39c28558dd3b12748b4833526637337c934af0475b1df65227fb262a38c2ff80,
integritybc0aee09b1f5b98034fdcca93c6bee5927e4466a9b14532cec6a2deac45a7f85,
independent report3c00829a31e88853c2f3eaed609aeb38d1ce4fd4b508073f39e995dcce404b6c.
Independent source GO narrow pure short circuit and only per one
objectiveControlModels invocation Boolean memo for original living
placed consistent owner/unit references, individual fallback otherwise;
positive and dynamic native rules plus separately predeclared exact
whole chooser A/B before adoption. No implementation merged or
default/strength claim. Evidence
.practice-artifacts/effective-oc-helper-profile-design-v1/.

### 07:34 MSK — prospective mission planning and seed provenance
Standalone explicit diagnostic Sensor Sweep sidecar V2 isolated
patch faffaa97d4631ad125c0b9de987220ef4e45dc0e6b80d008416b4ec44f077a65,
9/9 native, independently reviewed, no runtime import/default.
Raw geometry control and actual Sensor predicate control (secured
bonus, not override) separate, actual start/settlement predicate
and current unselected marker option separate, stale primary,
same original public mask, actual unit range and positive OC.
Prospective opt-in dedicated behavior descriptor/overlay candidate
patch3d47dab21d985ec43248b07545a10499e2573bbc749515e089641db2a7e794b9,
15/15 focused, independent reviewed: bounded spare alternate
potential performer, preserves original role/goal priority/home
and all current action/other task commitments, no hard route
prune, fixed legacy default/explicit legal order/preview score
parity controls. Separate readiness only, no generic loader,
actual game, admission, root/default activation or strength.
New screen prep: one fixed disclosed synthetic new compatible
DG/Tyr p42 mission pairing beside DG/BA, original genuine source
kits unchanged, no historical human match claim, separate
metadata-only receipt and predeclared eight mirrored candidate
slots ×two fresh actual arms, no seeds or setup yet; actual
settled Sensor Sweep and motion/home/combat measures rather than
VP proxy, final source/runner/seed lineage review needed.
Optional pure seed receipt helper patch922a5d4fd968012b0fd9e43f10e31a1667cac700b0b0ca3e1948b22ce6e65a4b
3/3 synthetic tests, independently reviewed, domain-separated
canonical SHA256 first uint32 and explicit paired group, prior
metadata disjoint fail closed, no actual series seed or old
loader/default/manifest change; metadata completeness caller
responsibility, not formal independence guarantee. All optional
patches and targeted logs retained as isolated evidence, root
runtime unchanged while performance experiment freezes.

### 07:45 MSK — exact plague query optimization V1, gate FAILED
Isolated patch bd649ec76d28807809eeb5f71e50c22966d280a93788618e184a953bc0980677.
Both original and candidate native12/12; exact projection comparison
52 cases/376 selections, all raw/effective models/control/features
equal1937387efb3ccf6f83a95e0b84d77099eda4e4d6bfcec5af0cd35cef7fea1cc1.
Four historical RNG test failures reproduced on unchanged A and
candidate B archived old test-only fixtures; current migrated4/4 B.
Separate predeclared whole chooser A/B seal
e5a89afa7abcdd0a4ccdaf97c3b9cdf079125a31ee19400f514b0832ef770a8c,
32/32 invocations unique once. All four fixed full ordered legal/
probe/preview/tape/rank/score/decision parity. Both DG mirror fixed
CPU15194.936→11281.672ms (25.75%) and13910.319→8674.072ms (37.64%),
real median wall3142.7→2920.4ms,3369.2→2871.2ms, +3 median ranked
each, all old candidates preserved, higher selected heuristic
(not actual role outcome or strength). But unaffected early real
lost1 ranked/new overrun and then1 ranked; late fixed3218.439→3731.772ms
(+15.95% regression), late real one lost legal/ranked.
Six predeclared failures; no common preview/tape/score mismatch,
no new fallback, still overall FALSE and no root/default merge.
Aggregate035338e758b9b11a258664d4acda2f8dd400fecfc46a7262733cb18542536b76,
integrity889e6d5b2c73fbf91903dc00d442ea1129138243089e6f90a945d539ddf62b32,
independent report d008dcc4d958ec44593f462d8f51101e358ba6680c8c69aae1e0cdbddcaffa23.
No selective rerun/threshold change/strength. Evidence
.practice-artifacts/oc-soulrot-reuse-design-v1/.

Separate prospective V2 design: entire new validation/memo/reorder
path only when actual explicitly opposing DG recipient eligible;
otherwise original expression/order without maps/closure. Even in
DG battle non-recipient and malformed/retained row preserve old
order, inspect all rows sharing eligible prefix for mixed-owner.
Fresh source, independent reviewed design, no prior result relabel.
Separate identical-original A/A timing calibration proposed before
any V2 B outcome; if strict baseline repeatability fails, stop
before B, not relax V1/V2 retrospectively. Source scope plausibly
removes unrelated overhead but its measured causality not established.

### 07:57 MSK — identical-original real-time repeatability calibration
Separate prereg baseline-only A0/A1 exact original b39ac34,
same import/source fingerprints, four masks ×fixed+three real
pairs, fresh calibration seeds,32/32 unique exclusive one-shot.
Seal737611b9bfc042bcdbbc5a2ae6d67189e97b577d023b7e1ce6a5303082648cb6.
All four fixed full actions/probes/decision/preview/score/tape exact.
Real directional envelope loss3/12 pairs, reverse6/12; three new
external overruns, A0 5/12 vs A1 8/12 over3s, fixed early identical
CPU +8.279% meaningfully fails. All common real preview/tape/rank
exact, selected heuristic differs in primary due finite clock.
Six real pairs and11 total strict criteria failures. Aggregate
94040439c997494faa7b5e732e38e0da4deff6f97490704082f871aabaada3c7,
integrity412c867315b9492a0cefe565ddefecb7fa55ff45001eb0640df764ffa17f1ed6,
independent report c8c48ccd013a49c499f5d89ea25ce1ccd0044137201373bc8ce94ece0fe8bf63.
Strict real-time per-pair repeatability itself fails on identical
source. Per prereg STOP before any narrowed V2 B implementation/
outcomes, V1 remains rejected, no threshold/relabel/retry. New
statistical noninferiority design only prospectively based on
baseline noise before new candidate outcomes, sample adequacy
and separate source review required. Exact fixed semantic parity
strong, not proof identical bounded real-time search enumeration.
Evidence .practice-artifacts/oc-soulrot-explicit-dg-design-v2/.

### 08:16 MSK — current-source behavior screen registration preflight
Independent isolated stage on verified b39ac34 root with explicit
experimental Sensor Sweep policy and audit/verifier, no root/default.
Initial new stage strict had9 true new type diagnostics; only truthful
type/narrowing/explicit mirrored keys corrected. Final strict185/185
existing normalized known old absolute worktree path prefixes, no
new/removed, exit2 not clean. Raw54529fb87066c0b8f70d51c8db9ed6a5c1add8aba179ece5cd07325aad5fe1f3,
corrected affected controls11/11.
Corrected exact stage dc6e296c3683a0ca2fd7755220d5acf6c8d8e3aba3740b816230a289e4e22d10,
approved exclusive registration-only preflight
030554fba988215dd4f8f01d862f259d2a1953cfd422b017fc7ce3c92f86ffe3.
8/8 actual disposable registrations zero entropy both disclosed
families/mirrors/seats, exact entire cached source orders/kits/points/
attachments and all non-disposition fields. DG/BA1995/52/9 merged
vs2000/35/12, DG/Tyr2000/50/11 vs2000/60/11; both DG Pox22/325
Typhus/Noxious exact, both candidateCoverage supported. DG/BA source
unchanged, DG/Tyr new controlled legal Disruption/Priority Assets
dispositions only, current official p42 Locate and Deny/Extract Relic,
not a claimed historical human matchup. Raw proof
f0e0250064f78b31a9e7c5e8b565d684b602b6b31ac53197a6bc1b26e6755ee7,
canonical ff0174d384fb171e37f728a33921f70639a6b3f089ac6d81e20ed05e5ca5150c,
completion ddbe888bc74f512f6f73dbf2f02615cf26c4ba832ba1ee6417abaa1cc960bc3b.
Independent audit of all102 source,40 metadata,9 cached source pins
and actual registration/mirrors, zero real setup/game/roll/seeds.
Seed-free D declaration and separate balanced opening receipt still
require independent approval before any actual arm.
Evidence .practice-artifacts/sensor-sweep-screen-registration-v1/.

Corrected stage type-only patch278ece404c93684d54af3a00c62895c8d530f74c87cb79b634b8caee6c28091d;
source/strict/preflight and final seed-free declaration proof copied
as immutable evidence (not running output) to
.practice-artifacts/sensor-sweep-screen-seal-v2/.
Initial seed-free a278… zero-run was superseded because inventory
omitted seed-bearing metadata filename variants. Corrected D
f95ac792e955643cda378fce7942e7f8f9b72b9ae041664269019a8b3113429a:
15574 metadata paths,385 content hashes,424 reserved seed values,
prior408 plus16 and all10 known missing recovered, explicit
no result/tape inputs, independent complete census. Pure bounded
opening-only selection (no actual setup or outcome) once S
73e8bb96eaed7667f95421e1b59166bf349a312b61143e641607880e48c4092f,
8 distinct new seeds,14 recorded pure opening previews;6 first
seat mismatch only, no prior collision, no actual live entropy.
Final manifest0c9e1207b212965d5b839397e70977c942e5888b2a44a198952838356339e698
independently approved fixed16 actual arms (control/candidate serial)
on exact dc6e296c stage and unchanged lineage. Writer begun once;
no new source/seed/default or actual result interpretation
until full exclusive independent verification later.

### 08:43 MSK — future functional comparison design only
Existing actual independent setups can diverge despite same
initial seed/first seat, and identical-runtime real clock search
envelope is not strictly repeatable. Current 16-arm screen remains
immutable as preregistered. Separate future design
71329eb76a6718229e7bc817deaa9e2876932537b6196bc7dfc93bc64d3c998c
uses one fresh actual authority setup per prospectively fixed
disclosed slot (not prior tape rebind), independent original-seeded
and exact setup verification, no-argument PracticeSimulator.fork()
from the verified live/current seeded cursor, not exact-only cursor
or public reconstructed state; two independent branches same
full origin/history/version/state/both mask/seed and unchanged
parent/config/traits. Sealed deterministic logical clock tick
count and candidate/probe limits per chooser, A/A exact entire
action/plan/preview/tape/score/role parity BEFORE A/B, no filtering
or retry if fails; actual external wall and hard overall caps
separate, logical budget not equal hardware costs or 3s SLA.
Actual settled mission/actions/home/combat and unknown denominators,
whole pair censor; same start cursor not matched semantic future
dice after divergent policies. Independent full original-seeded
and exact branch replay. No new seeds/setup/game, no implementation
or promotion, separate future real-time held strength required.
Evidence .practice-artifacts/functional-shared-opening-design-v1/.

### 09:55 MSK — confirmed Command routing blocker from the disclosed screen
Two identical actual setup stops at v41: active Blood Angels seat1
auto-drawn Beacon, inactive Death Guard seat2 has an actual optional
Territorial Infection opening before active non-opening action.
Unchanged candidate routing checked active Beacon before inactive
Territorial; authority correctly rejected every offered Beacon
choice. Exact public source ae1f414639f5607adc00bb4ecd1be71600e430e1d93a8d57f81e4f5b84beeb90,
actual pre-fix native proof
25503f2dbd2b019e5b2a3dc447f3d9f35700f8f5d763ed8b9784d466f4876e8c:
12 rejected Beacon choices, zero generated, actual native five paid
Territorial targets and free decline all legal with zero entropy;
after any closure active Beacon works. Mirrored active1 reproduced,
active2 old ordering valid. No old screen rerun or metric change.
Narrow isolated patch only shared readyBeaconDesignation defers
active seat if exact inactive Territorial Infection opening offer,
preserves Dread/roundCommander and all other guards, free decline
first and payable legal variants not forced. Post-fix actual source
ownerDG2, free+3 eligible generated accepted, all five native paid
and free still same authority outcomes, all12 Beacon valid afterward,
both mirrors, no RNG or mutation. Focused3/3 log
7ad049b468b20e161d8dbb04bbc652bfdc1444c73673279d002621db5e6804d2,
targeted18/18 incl wrong actor/absent CP, roundCommander/Territorial/
Hyper existing regressions
461afe080ae110a6ca12adeb217b06531a48cb4e3bed05a4e6a5c9c4817e1143.
Final patch cfa7430d387466c5d6134d3bb153b6ae318df268803ba68e5b74583037c94ea8
isolated, no production integration while frozen screen verifier active.
Evidence .practice-artifacts/beacon-territorial-opening-v1/.

### 10:36 MSK — full independent role screen verifier complete
All fixed16 actual arms retained;14 first R2 Command endpoints,2
identical BA active Beacon/Territorial no-candidate censored.
636 setup+1258 gameplay=1894 accepted,201 >3s,0 illegal/fallback.
Writer summary460b1b1db292f20a8923a0200c37aa0cc4fe9363e90b498a610925262ec7786f,
progressdb48d384763d89760cd765d04b33a44d74437bd0dae4ab57dd1ecb1f580c6a71.
Full independent verifier exit0,16 certificates,1894 exact and1894
original seeded,6353 independent candidate preview/score checks,
0 added arm actions,0 strict admissions. Certificate index
be57487a34adb055a793a596b2eca305540d02e0b93d6c95b748c48c1391bab8.
Final independent post-audit and separate pure gate pending.
Descriptive DG mission completed2 baseline/1 candidate, candidate
9 staging decisions in first mismatched pair, zero alternate, zero
common first qualifying trigger, 5/8 setup tapes equal; home held
at all14 completed endpoints. No causal or strength claim.
Stored first three setup divergences with initially equal masks:
DG/BA swap0 DG-first v31 actor2 chooses different deploy position
because better control ranked option absent shorter candidate list;
DG/Tyr two first-opponent v26 deployments differ, one better
candidate option absent in control, one present but deadline
unranked. Same shared scores for common options. Overlay inactive
during setup; finite measured search envelope differs, no inference
about CPU cause or actual improvement. No extra probe or rebind.
Evidence .practice-artifacts/sensor-sweep-screen-final-v2/.

Independent final post-audit all16 cert and105 source pins, all
writer raw/canonical hashes, actors/version/masks/plan/order,
1862 chooser proof rows,6353 independent previews:
a14d2d20c5c829b38c97c5f8d183aa7be5afb956844eabb523442e73b1bc10f0.
Separate pure gate once exit0 raw
13ae07433aab6a54a9d55b424e0c961b2a7d6539cb0a4182b22871ba786f3093.
passed/modelNominated/independentStrengthProven all false.
No admitted arms, zero shared qualifying triggers, no improvement,
no-slot/family/home/combat safety cannot establish gate; descriptive
DG/BA marker delta−1, resolved combat+1, charge displacement−2,
DG/Tyr all0, confounded by timing/setup and inactive overlay.
No replay rerun/reclassification or default behavior change.

After verifier+gate release, exact independently reviewed
Beacon/Territorial patch cfa7430… merged root9bbcb80.
Full root native/Vite/strict pending; prior source artifacts fixed.

Stored first actual staging trace v46 DG seat1 (exact public
mask95dfea9f…, journal66874c5f…) confirms why no alternate in
this case without new replay: Pox1-2 original mission/assault
central3; only holder1-5 already capture1 (target2-4), assault
1-1/1-3/1-4 engage but wrong role and distinct target2-0,
assault1-0 capture5, fire support1-7 capture2,1-8 deny4/target2-0,
1-6 hold home0. Every potential original-role alternate fails
explicit spare nonobjective runner/holder engage structural gate
BEFORE geography/rank; no claim whether other committed units
can reach. Separate fixed first-event per-unit reachability/
commitment audit proposed after current root guard; broader joint
reassignment would need opportunity costs of another objective,
preserve home/critical support/started action and role, not merely
relabel original staging or steal committed unit. No new actual,
screen metrics unchanged.

Root combined native after Beacon/Territorial merge9bbcb80:
2574 total,2567 pass,7 existing skips,0 failures, exit0,
SHA0bc3afafcfd0708176590979812918c69354706c4fcd1b93546391bde8d58c24.
Vite exit0 SHA2c1c1d708658eb5296c7fd36d716cd25bb7abec61fb89cba5e24f1efc86b0a44.
Strict current pending, no browser or strength claim.
Strict v1 one new test TS2739 (computed seat keys), raw
7a98b7ad58b498551074686191d688be9da2525f4cb5496a5188aa27ab7c9843.
Test-only equivalent explicit seat1/2 mirrored values commit6d1c2d2,
targeted4/4. Final strict v2 exit2,185 historical diagnostics
same diff-mapped locations/no new/no removed,546 lines,
raw25e55fad83dbcefb137a4e53c90fcc2bc2a5933c0893137e695f232e97be7bab
identical old baseline; global strict not clean.

### 11:02 MSK — actual first staging trigger, alternate commitments
Read-only exact old verified candidate-stage dc6e296c prefix 45
recorded accepted commands, first actual staging v46 only,
public canonical95dfea9f…, proof
ad05b1c62c3a7a3d2d559123dc926efa715f53c22994fdaefc980b4f695356a7.
Independent all13 source pins, actual first trace/plan and all9
own assignment/model rows, both masks/history/VP, no new action
or entropy. Original Pox1-2 22, optimistic 9.20in>M6. Actual
1-5 (10 Pox) is ALREADY sole central3 contributor, one current
base OC1:0, raw/Sensor/effective own, no action/engagement/Advance,
all10 potential contact. Its current assignment capture neutral
central1 same priority9.275 and R1 deadline, associated target2-4:
deferral has actual opportunity cost, not free. 1-7 Blight-hauler
capture expansion2 gap3.90<M10 rank−11.20 below old margin;
1-1 Deathshroud engage 4.25<M5 rank−14.38 and distinct target;
1-4 winged Prince engage11.03<M12 rank−18.14 distinct target;
other five ordinary excluded. Home0 contributors1-0/1-6 OC8:0.
This supports distinct potential incumbent-on-target retention
hypothesis if other goal deferral can be justified, not spare
unassigned alternate or guaranteed legal Sensor/settlement.
No source/metrics/default/strength change. Further pure geometry
to deferred goal and explicit opportunity cost gate proposed.
Evidence .practice-artifacts/sensor-sweep-first-trigger-all-units-v1/.

Separate read-only deferred-goal all9 audit on same certified
stored mask (no replay, new actions, entropy or chooser):
proof c3b46f3017083523d1498aa97e98797876361447416856348126cbbda8f8830e.
Current central3 sole contributor Pox1-5 can optimistically
contact its assigned neutral central1 with5/10 members, minimum
gap2.8437<M5, existing enemy target2-4 static gap8.2009.
No other current central1 contributor or assigned performer;
original22-member Pox1-2 also ordinary-contact-excluded there
6.2078>M6. Only committed Prince1-4 and Hauler1-7 have optimistic
contact potential, no proven no-cost replacement or actual route/
combat conclusion. Thus predecl conservative no-cost retention
gate FALSE on this witness, no threshold change or automatic
reassignment. Equal priority/deadline tradeoff is real. User
values actual strategic trade-offs: a future *separate* supervised
plan-alternative comparison may assess retention versus capture
using common opening and actual deferred-task, mission, home/
combat outcomes, not assert either better beforehand.
Evidence .practice-artifacts/sensor-sweep-retention-design-v1/.

### 11:26 MSK — supervised explicit plan alternative, not default
The conservative no-cost retention condition failed. Distinct
disclosed development hypothesis explicitly compares *costly*
retention vs reachable neutral capture from same known source,
user values real strategic tradeoffs. Fixed original1-2 stages
central3, current sole contributor1-5 maintains mission3 with
explicit deferred central1 prior priority/deadline/target2-4 cost;
no claim legal start/settlement or safe combat trade. Strict
explicit source-specific descriptor only; no generic loader,
hard prune or default. Protected actions/home/roles/other goals,
actual source guards; fixed identity no reselection, future
driver irreversible latch after invalidation/accepted mission/
turn boundary. Isolated final patch
4ad533fdc639c06cbf00dc5f65021016ed4a75b20c753e595ec533315354cf8a,
native3/3 and old/new default ordered fixed-clock decision exact
canonical7597a1be…, 7/7 actual hypothetical previews and all
scores/reasons/features/selected equal. Independent source review
GO isolated diagnostic driver integration only. Actual same exact
seeded v46 prefix and no-arg forks, A/A full logical parity before
B, fixed supervised alternative separate from old known outcome,
development diagnostic only; no fresh independent strength claim,
no root integration or actual game. Evidence
.practice-artifacts/supervised-retention-v1/.
