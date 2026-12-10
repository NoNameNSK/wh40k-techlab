import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterShootingMoves, datasheetFightOnDeathRules, deadlyDemiseExpression, destructionRevivalRules, endFightMoveRules, fightOpeningMoraleRules, huntedUnitRules,
  modelRestorationRules, offboardModelRestorationRules, phaseAreaDamageRules, phaseMoraleRecoveryRules, shootingReactionMoves, timedEnemyMarkRules } from '@techlab/protocol';
import { airRaidRules, chargeImpactRules, closeDeepStrikeRules, datasheetRedeployRules, forcedEscapeRules, groundMineRules, moveImpactRules, postShotImpactRules, proximityMoveRuleKey, proximityMoveRules, repairRuleNames, reserveDenialRules, reserveReturnRules, rileByMovementRules, securedObjectiveRules, shootingPowerRules, stratagemDiscountRules } from '@techlab/protocol';
import { automaticWeaponAbilities, postShotImpactNeedsWeapon, supportsAutomaticMelee, supportsAutomaticShooting, supportsManualPostShotImpact } from '@techlab/protocol';
import { deathwingChainfistName, weaponFromStats } from '../apps/server/roster.ts';

const data = new URL('../data/gdc-11th/', import.meta.url);
const output = new URL('../playtest/ability-coverage/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', data), 'utf8'));
const legends = JSON.parse(readFileSync(new URL('legends-exclusions.json', output), 'utf8'));
if (legends.commit !== manifest.commit) throw new Error('Legends exclusions must be checked against the current GDC commit');
const inventory = readFileSync(new URL('datasheets.tsv', output), 'utf8').trimEnd().split('\n').slice(1);
const inventoryKeys = new Set(inventory.map(row => {
  const [, , id, , file] = row.split('\t');
  return `${file.split('/').at(-1)}#${id}`;
}));
const groupNames = {
  reaction: 'Реакция на перемещение, атаку или развёртывание',
  movement: 'Специальное перемещение или выбор маршрута',
  reserves: 'Резерв, выставление или смена позиции',
  transport: 'Транспорт, высадка и выбор пассажиров',
  models: 'Создание, возвращение, ремонт или замена моделей',
  damage: 'Отдельные раны или выбор получателя урона',
  morale: 'Вынужденная проверка Battle-shock или Leadership',
  objectives: 'Метка, захват цели или сценарное действие',
  enemy: 'Выбор противника для отдельного эффекта',
  friendly: 'Выбор дружественного получателя эффекта',
  mode: 'Выбор режима, способности, оружия или порядка',
  stratagem: 'Выбор стратагемы, CP или реакция на стратагему',
  resource: 'Ресурс с отдельным действием или переносом состояния',
  timed: 'Решение о моменте применения или разовая активация',
  formation: 'Выбор в Declare Battle Formations или при сборе армии',
  restricted: 'Особое разрешение с последствиями для состояния партии',
};
const patterns = {
  reaction: /(?:after|when|just as|each time|once per turn[^.]{0,45}when)[^.!?]{0,145}(?:enemy|opponent|this unit is selected as the target)[^.!?]{0,150}(?:ends? [^.!?]{0,60}\bmove|moves? within|set up|(?:is |are )?selected (?:as the target|to shoot|to fight|to fall back)|declares? a charge|starts? [^.!?]{0,35}\bmove|arrives? (?:on|from))|(?:reaction|surge move|desperate escape tests?)/i,
  movement: /\b(?:make|makes|can make|may make|move up to|move this|move that|move it|reposition|teleport|reface|pivot)\b[^.!?]{0,100}\b(?:normal move|fall[- ]back move|scout move|surge move|ingress move|charge move|pile[- ]in move|consolidation move|move of up to|instead of moving|anywhere on the battlefield)\b|\b(?:move this model|move this unit|move that unit|move that model|move it up to|can make a (?:normal|advance|fall back|charge|scout|consolidation|surge) move|cannot make (?:a )?fall[- ]back)\b/i,
  reserves: /\b(?:place|placed|set up|setting up|returns?|remove|removed|redeploy|reposition)\b[^.!?]{0,110}\b(?:strategic reserves|reserves|on the battlefield|from the battlefield|anywhere on the battlefield|deployment zone)\b|\b(?:deep strike|rapid ingress|redeploy)\b/i,
  transport: /\b(?:embark(?:s|ed|ing)?|disembark(?:s|ed|ing)?|firing deck|transport capacity)\b/i,
  models: /\b(?:return|returns|add|adds|create|creates|replace|replaces|revive|revives|regain|regains|restore|restores|regenerate|heal|heals)\b[^.!?]{0,100}\b(?:model|models|unit|units|lost wounds|wounds|wound|starting strength)\b|\b(?:new unit|destroyed models? (?:is|are) returned|regain(?:s)? up to)\b/i,
  damage: /\b(?:suffers?|inflict(?:s|ed)?|deals?|receives?)\b[^.!?]{0,60}\bmortal wounds?\b|\b(?:destroy|destroyed)\b[^.!?]{0,60}\b(?:one model|that model|each model|selected model)\b|\b(?:allocate|allocated)\b[^.!?]{0,65}\b(?:character|different model|mortal wound)\b/i,
  morale: /\b(?:must|can|may|force[sd]? (?:that|a|the) unit to)\b[^.!?]{0,70}\b(?:take|make|repeat|pass)\b[^.!?]{0,40}\b(?:battle[- ]shock|leadership)\b|\b(?:becomes?|is immediately) battle[- ]shocked\b|\b(?:takes?|makes?) (?:a |an )?(?:battle[- ]shock|leadership) (?:test|roll)\b/i,
  objectives: /\b(?:select|mark|secure|corrupt|infect|claim|capture|sabotage|purge|tag|control remains|remains under|objective remains)\b[^.!?]{0,80}\b(?:objective marker|terrain feature|terrain area|objective|token|marker)\b|\b(?:start|complete|perform|prevent)\b[^.!?]{0,40}\ban action\b|\b(?:place|remove|move)\b[^.!?]{0,30}\b(?:token|marker)\b/i,
  enemy: /\b(?:select|choose|pick|nominate|designate|identify|mark)\b[^.!?]{0,80}\b(?:enemy|opposing|opponent.s)\b/i,
  friendly: /\b(?:select|choose|pick|nominate|designate)\b[^.!?]{0,80}\b(?:friendly|from your army|one of your|from this unit)\b/i,
  mode: /\b(?:select|choose|pick|switch|change|adopt|declare)\b[^.!?]{0,90}\b(?:one of the following|one of these|weapon|ability|abilities|profile|mode|order|stance|doctrine|option|direction|result|rule|aura)\b|\b(?:one of the following|choose between|choose one|do either)\b/i,
  stratagem: /\b(?:target|targets|targeted|use|uses|reduce|reduces|increase|increases|cost|spend)\b[^.!?]{0,90}\b(?:stratagem|[1-9] ?cp|command point)\b|\b(?:gain|gains|regain|receive)\b[^.!?]{0,30}\b(?:[1-9] ?cp|command points?)\b/i,
  resource: /\b(?:spend|expend|gain|remove|generate|discard|exchange|sacrifice|collect)\b[^.!?]{0,75}\b(?:token|tokens|marker|miracle dice|pain token|faith point|resource|counter)\b/i,
  timed: /\b(?:can|may) (?:choose to |elect to )?(?:use|activate|unleash|invoke|trigger|declare)\b|\bonce per (?:battle(?: round)?|turn|phase)\b[^.!?]{0,115}\b(?:you can|you may|can use|instead|activate)\b/i,
  formation: /\b(?:declare battle formations|muster armies|before the battle|before deployment|while mustering|when mustering)\b/i,
  restricted: /\b(?:shoot again|fight again|fight on death|shoot on death|can shoot as if|can fight as if|eligible to (?:shoot|fight|declare a charge)|cannot be selected as (?:a |the )?target|cannot target|can only (?:select|target)|can never be selected)\b/i,
};

const core = [
  [/^Deep Strike$/, 'reserves', 'реализовано', 'Выбор резерва и выставление на поле'],
  [/^Scouts /, 'movement', 'реализовано', 'Предбоевой ход из своей зоны с итоговой дистанцией более 8″ до врага, перенос на Dedicated Transport от подходящих пассажиров и выставление всего отряда из Strategic Reserves целиком в своей зоне. Проверены импорт, ограничения, оба клиента, журнал и откат'],
  [/^Infiltrators$/, 'reserves', 'реализовано', 'Особое размещение до боя в интерфейсе расстановки'],
  [/^Firing Deck /, 'transport', 'реализовано', 'Радиальный выбор до X моделей пассажиров и по одному допустимому дальнобойному оружию. Дальность измеряется от транспорта. One Shot и уже стрелявшие отряды исключаются, после выстрела пассажиры теряют право стрелять до конца хода. Проверены лимит, журнал и откат с заимствованным и собственным оружием'],
  [/^Hover$/, 'movement', 'реализовано', 'Радиальный Take to the Skies не сокращает Normal, Advance, Fall Back или Charge на 2″. Проверены все четыре перемещения и сетевой откат. Manta с AIRCRAFT не выбирает несовместимые перемещения'],
  [/^Super-heavy Walker$/, 'movement', 'реализовано', 'Normal, Advance и Fall Back проходят через допустимые модели и секции до 4″. Перед перемещением владелец может выбрать MOBILE, после завершения один D6 даёт Battle-shock на 1. Проверены ограничения, оба клиента, повтор и откат'],
];
const faction = {
  'Acts of Faith': ['resource', 'Расход и выбор Miracle dice для разрешённого действия'],
  'Martial Ka’tah': ['mode', 'Выбор стойки подготовленного отряда в окне соответствующей Ka’tah'],
  'Doctrina Imperatives': ['mode', 'Выбор доктрины, влияющей на отряды'],
  'Battle Focus': ['movement', 'Выбор манёвра и связанного движения'],
  'Disparate Paths': ['formation', 'Настройка состава и применимости правил армии'],
  'Assigned Agents': ['formation', 'Выбор при составлении армии'],
  'Voice of Command': ['friendly', 'Командир выбирает получателя и приказ'],
  'Combat Doctrines': ['mode', 'Игрок выбирает доктрину и момент активации'],
  'Dark Pacts': ['timed', 'Игрок решает, заключать ли договор, и выбирает эффект после теста и его последствий'],
  'The Shadow of Chaos': ['morale', 'Контекстный тест и последствия на карте или состоянии отряда'],
  'Harbingers of Dread': ['mode', 'Выбор страха и тайминг его применения'],
  'Power from Pain': ['resource', 'Решение о расходе ресурса на отряд и момент'],
  'Thrill Seekers': ['mode', 'Открывает стрельбу и чардж после Advance или Fall Back с отдельной проверкой целей'],
  'Gate of Infinity': ['reserves', 'Выбор отрядов для снятия и повторного выставления'],
  'Cult Ambush': ['reserves', 'Возвращение отряда и размещение маркера'],
  'Code Chivalric': ['mode', 'Выбор клятвы и отслеживание её выполнения'],
  'Reanimation Protocols': ['models', 'Распределение восстановления ран и возвращение моделей'],
  'Waaagh!': ['timed', 'Игрок объявляет момент активации'],
  'Unstable Energies': ['mode', 'При активации психической способности проверить бюджет уровней Psyker за раунд'],
  'Librarius': ['mode', 'Выбор доступных психических способностей в пределах общего лимита отряда за раунд'],
  'For the Greater Good': ['friendly', 'Выбор наблюдателя, назначение цели и стреляющего отряда'],
  'Cabal of Sorcerers': ['mode', 'Выбор ритуала, носителя и цели с учётом общего ресурса'],
  'Shadow in the Warp': ['morale', 'Решение об активации один раз за бой'],
  'Blessings of Khorne': ['mode', 'Выбор результата и благословений на раунд'],
};

const weapons = {
  precision: ['damage', 'частично', 'Выбор группы видимой модели CHARACTER после бросков на ранение или заранее при объявлении. Проверены отдельные цели разделённой рукопашной атаки и Precision-оружие в залпе Indirect Shooting. Видимость подтверждают игроки. Профили с неподдерживаемыми сочетаниями свойств разыгрываются вручную'],
  'indirect fire': ['mode', 'реализовано', 'Выбор режима непрямой стрельбы и наблюдателя'],
  assault: ['mode', 'частично', 'После Advance нативный залп выбирает только оружие Assault или явно разрешённые профилем исключения. Сервер блокирует начало действия после Advance или завершённой стрельбы. Комбинации с неподдерживаемыми метками разыгрываются вручную'],
  pistol: ['mode', 'частично', 'Нативный выбор Close-quarters или другого оружия модели, допустимые цели и сетевой откат. Комбинации с неподдерживаемыми метками остаются в ручном розыгрыше'],
  'close-quarters': ['mode', 'частично', 'Стрельба из Engagement Range, ограничение цели, штраф Monster/Vehicle и сетевой откат. Комбинации с неподдерживаемыми метками остаются в ручном розыгрыше'],
  'one shot': ['resource', 'реализовано', 'Выбор израсходовать ограниченный выстрел и обновление состояния'],
  hazardous: ['damage', 'частично', 'После атаки риск для каждого применённого оружия, опциональный Command Re-roll со скидкой или надбавкой и обычное распределение смертельных ран 11e. За провал отряд целиком из Monster/Vehicle получает три раны. Профили с неподдерживаемыми сочетаниями свойств разыгрываются вручную'],
  'extra attacks': ['mode', 'частично', 'Все доступные дополнительные виды оружия включаются в ту же атаку. Appendix 24.11.01 разрешает применять их без основного профиля. Профили с неподдерживаемыми комбинациями свойств требуют ручного боя'],
  'linked fire': ['mode', 'реализовано', 'Focused lances можно измерять от другого живого Fire Prism с одной атакой. Два клиента проверили импорт, выбор, дальность, запись и откат. Взаимную видимость подтверждают игроки'],
  'plasma warhead': ['damage', 'реализовано', 'Неподвижный Deathstrike стреляет ракетой один раз за битву по области 6″ вокруг маркера с прошлого хода. Проверены отдельные броски по союзным и вражеским отрядам, совместный залп и погашение маркера'],
  'reverberating summons': ['models', 'реализовано', 'Doomsday bell даёт один выбор за каждую уничтоженную модель. В дружественном отряде Plaguebearers в 12″ возвращается одна уничтоженная модель по обычным правилам размещения. Проверены два права выбора, дальность и пропуск'],
  harpooned: ['enemy', 'реализовано', 'Toxinjector Harpoon запоминает попадания по Monster и Vehicle текущего хода. При объявлении Charge можно выбрать одну отмеченную цель и получить +2, если она остаётся целью чарджа'],
  overcharge: ['mode', 'реализовано', 'При выборе профиля Transmatter inverter Overcharge каждый Hazardous бросок получает −2. Модификатор не распространяется на остальные профили'],
};

const verified = new Map([
  ['vox-relay beacon', ['реализовано', 'Экипированный Cadian Recon Squad выставляет жетон вне зоны противника. Приказы достигают дружественных REGIMENT в 6″ от жетона. Проверены дальность, снятие жетона при враге в 1″, два клиента, журнал и откат']],
  ['thunderhawk insertion', ['реализовано', 'В закрытых формированиях Calgar выбирает дружественный Gravis, Phobos или Tacticus для Deep Strike. Проверены раскрытие, недопустимая цель и фактическое прибытие выбранного отряда']],
  ['rites of teleportation', ['реализовано', 'Модели Inquisitor получают Deep Strike при присоединении к Grey Knights Terminator Squad. Проверены совокупная возможность выхода отряда и отказ для отдельного Inquisitor']],
  ['lord of the eightbound', ['реализовано', 'При присоединении к World Eaters Possessed Slaughterbound получает Deep Strike и Scouts 6″. Проверена область эффекта только для его модели']],
  ['grav-chutes', ['реализовано', 'В закрытых формированиях Deep Strike доступен Reiver Squad с экипированным Grav-chutes. Проверен отказ без снаряжения']],
  ['teleport crest', ['реализовано', 'Экипированный Teleport Crest открывает Deep Strike для Hearthguard или отряда, который ведёт Champion либо Kâhl. Проверены три карточки, выбор в формированиях и отсутствие эффекта у одиночных лидеров']],
  [proximityMoveRuleKey('Nazdreg’s Know‑wotz'), ['реализовано', 'Отряд Nazdreg получает Deep Strike и Ignores Cover в дальних атаках. Проверены встроенная стрельба присоединённого отряда, потеря бонуса при гибели Nazdreg и подсказка для внешних кубов на обоих клиентах']],
  ['aetherstride', ['частично', 'Вариант Deep Strike разрешает высадку дальше 6″, даёт Dark Blessing один D3 дополнительных попаданий за крит и запрещает чардж. Проверены сроки']],
  ['bestial raiders', ['реализовано', 'В Strategic Reserves Fellgor Beastmen используют параметры следующего раунда. Проверены Ingress первого раунда, запрет в зоне врага в первом раунде и разрешение во втором']],
  ['quantum invader', ['реализовано', 'Night Scythe выходит из стартового резерва в свою Movement с первого по третий раунд. Проверены обычные границы Ingress и закрытие стартового резерва в конце третьего, включая пассажиров, а также выход, повтор и откат в двух клиентах']],
  ['aerial assault', ['реализовано', 'После Normal move Thunderhawk высаживает отряд с Deep Strike с правом на Charge. Обычный Thunderhawk предлагает Assault, а Grey Knights Thunderhawk сохраняет Rapid. Два клиента проверяют названия режимов, выставление, журнал и откат. Сервер проверяет отказ после Advance']],
  ['aerial seeding', ['реализовано', 'Tyrannocyte начинает в резерве, может выйти в первом раунде и должен сразу высадить пассажиров дальше 8″ после своего Ingress или Rapid Ingress в чужой ход. Проверены вместимость, обязательная высадка AI и запрет повторной посадки. В применяемых правилах резерв ограничен очками, отдельного лимита на количество отрядов нет']],
  ['miraculous saviour', ['реализовано', 'В конце чужой Charge со второго раунда The Sanguinor выходит в Engagement Range выбранного отряда, завершившего чардж. Проверены ограничения, сохранение права движения, сетевые выбор, пропуск, журнал и откат']],
  [proximityMoveRuleKey('Archeotech Teleport‑shunter'), ['реализовано', 'До движения отряд уходит в Strategic Reserves один раз за бой. Сервер требует Ingress в той же Movement. Два клиента проверяют первый раунд, журнал и откат']],
  ['high king of fenris', ['реализовано', 'Выбранный отряд Space Wolves в Strategic Reserves при Ingress использует правила следующего раунда. Два клиента проверяют первый раунд, журнал и откат. Сервер проверяет отказ другим целям']],
  ['eternity gate', ['реализовано', 'Начиная со второго раунда Monolith переносит выбранную Necrons Infantry с поля или из резерва, включая Deep Strike. Вход полностью в 6″ возможен в зоне высадки противника, запрещены Engagement Range и Charge. Проверено в двух клиентах с повтором и откатом']],
  ...['drop pod assault', 'termite assault'].map(name => [name, ['реализовано', 'Транспорт начинает в Strategic Reserves и может выйти в первом раунде. После своего Ingress или Rapid Ingress в ход соперника сразу высаживает пассажиров дальше 8″, в том числе под управлением AI. Проверены оба транспорта и двухклиентская высадка Drop Pod с повтором и откатом']]),
  ['deployment complete', ['реализовано', 'После выхода всех пассажиров сервер исключает Drop Pod из доступных транспортов для новой посадки. Радиальное меню использует тот же список. Проверено на импортированной карточке в следующем раунде']],
  ['jungle fighters', ['реализовано', 'Даёт +1 к Wound в melee после чарджа отряда или чарджа против него в текущем ходу. Встроенные атаки и подсказка для внешних кубов используют общую проверку. Два клиента проверяют журнал и откат']],
  ['mandiblasters', ['реализовано', 'После завершённого чарджа самой модели нескорректированное 5+ даёт Critical Hit в melee до конца хода. Встроенные атаки и внешние кубы используют общую проверку. Два клиента проверяют журнал и откат']],
  ...['cutting down the foe', 'devastating assault', 'impetuous glory', 'leading the charge', 'rapid assault', 'attuned onslaught', 'bloodlust']
    .map(name => [name, ['реализовано', 'Обычный или реактивный чардж учитывается в текущем ходу. Общие условия и профиль melee применяются во встроенных атаках и отображаются при внешних бросках. Два клиента проверяют уведомление, запись состояния атаки и откат']]),
  ['hammerhand', ['реализовано', 'Lethal Hits в melee действует после завершённого чарджа Grey Knights Terminator Squad или пока Brother-Captain возглавляет отряд. Оба варианта отображаются при внешних бросках. Два клиента проверяют запись состояния атаки и откат']],
  ['full throttle', ['реализовано', 'В свой Command Wazdakka выбирает один из трёх режимов до следующего Command. Сервер проверяет эксклюзивность. Два клиента проверяют выбор и действия каждого режима с откатом. ИИ выбирает Turbo Engine']],
  ['pulse jet', ['реализовано', 'Выбранный режим даёт ход 18″+D6 без вертикальных затрат и с прохождением через модели и террейн. Сервер проверяет позицию, запреты и истечение защиты. Два клиента проверяют выбор режима, движение через противника, журнал и повтор после отката']],
  ['turbo engine', ['реализовано', 'В этом режиме Wazdakka может объявить чардж после Advance или Fall Back. Два клиента проверяют чардж после Advance и повтор после отката. Серверный тест проверяет Fall Back']],
  ['shokk attack engine', ['реализовано', 'В Command свободный от боя Wazdakka может уйти в Strategic Reserves при выбранном режиме. Два клиента проверяют уход, журнал и повтор после отката']],
  ['choreographer of war', ['частично', 'Pile-in и Consolidation до 6″ сохраняются после гибели Bodyguard. Проверены обычное приближение, выход к ближайшему отряду и обход преграды с промежуточной точкой. Карта показывает условие исключения, журнал помечает его применение. Поиск дискретный: многоступенчатые обходы и альтернативные построения отряда проверяют игроки']],
  ['onslaught', ['реализовано', 'Drazhar увеличивает Pile-in и Consolidation первоначально возглавленного отряда до 6″, пока жив сам Drazhar. Обычные условия приближения сохраняются. Оба перемещения после гибели Bodyguard проверены в двух клиентах с повтором и откатом']],
  ['on the hunt', ['реализовано', 'Dragon Knights могут стрелять и объявлять чардж после Fall Back. Два клиента проверяют стрельбу, чардж, журнал и повтор после отката']],
  ['one scalpel short of a medpack', ['реализовано', 'Отряд Mad Dok Grotsnik может объявлять чардж после Fall Back. Два клиента проверяют отсутствие стрельбы, чардж, журнал и откат']],
  ['strategic knowledge', ['реализовано', 'Отряд Watch Master получает Assault и может стрелять и объявлять чардж после Advance и Fall Back. Два клиента проверяют оба варианта, журнал и откат']],
  ['flexible asset', ['реализовано', 'Scout Squad может начать Cleanse и обычное действие после Advance или Fall Back. Два клиента проверяют начало действия в обоих случаях, журнал и повтор после отката. Сервер проверяет, что чардж остаётся недоступен']],
  ['battlesuit support system', ['реализовано', 'После Fall Back стреляет носитель Battlesuit Support System. Проверены четыре профиля, ограничение моделей одного отряда, штатное снаряжение Riptide и потеря SMOKE у Ghostkeel']],
  ['overkill', ['реализовано', 'Перед Normal Move Eversor получает +6″, после движения +3 атаки оружия ближнего боя до конца хода. Проверены радиальное окно, нативная атака, подсказка для внешних кубов, журнал и повтор после отката']],
  ['extreme mobility', ['реализовано', 'Маршрут Shining Spears и лидера в Movement и Charge не расходует дистанцию на вертикаль. Сервер проверяет снятие эффекта без живых Shining Spears. Два клиента проверяют подъём лидера, позицию в повторе и откат']],
  ['cult infiltration', ['реализовано', 'Nexos в начале Command любого игрока перемещает свой маркер на 6″. Проверены лимит по маркеру, два клиента, повтор, откат и пропуск. AI уводит маркер от угрозы снятия или приближает его к цели при безопасном маршруте']],
  ['spirit mark', ['реализовано', 'Spiritseer выбирает Wraith Construct в 6″ и подтверждённую видимую цель. Проверены обе границы движения, нативный Sustained Hits 1 по выбранной цели, срок, сетевой журнал и откат']],
  ['psychic familiar', ['реализовано', 'Один раз за бой добавляет 6″ к дальности Mind Control или Cosmic Horror. Два клиента проверили маркер рядом с моделью, его снятие после применения, журнал, откат и повтор']],
  ['masterful tactician', ['реализовано', 'В Movement Azrael заменяет Doctrine у видимого дружественного Adeptus Astartes в 9″. Проверены срок, радиальный выбор, журнал и повтор после отката']],
  ['master of shadows', ['реализовано', 'В Command выбирается дружественный Adeptus Astartes Infantry для переброса Charge до следующей Command. Сетевой выбор с карты и из резерва проверен с журналом и откатом']],
  ['cerebrex logic engine', ['реализовано', 'Адресный выбор Adeptus Astartes Infantry для Scouts 6″ в формированиях. Проверены дальность, скрытие выбора до подтверждения обоих игроков, журнал и повтор раскрытия после отката']],
  ['blinding spray', ['реализовано', 'В Fight выбирается одна модель армии для Fights First своего отряда. Проверены очередь, лимит модели, сетевой выбор, журнал и откат']],
  [proximityMoveRuleKey('Tome‐skull'), ['реализовано', 'В начале фазы расходуется один экипированный Tome-skull на снятие Battle-shock у союзника AGENTS OF THE IMPERIUM либо тест противника в 6″. Проверены обе ветки, лимит зарядов, два клиента, журнал и откат']],
  ...phaseMoraleRecoveryRules.map(rule => [proximityMoveRuleKey(rule.name), ['реализовано',
    'При открытии фазы сервер проверяет дальность, ключевые слова, лимит использования и обязательную жертву. Два клиента проверяют применение в чужой Shooting, журнал, восстановление состояния после отката и пропуск']]),
  ['spiritual leader (once per battle round, per unit)', ['реализовано', 'Chaplain снимает Battle-shock у дружественного Adeptus Astartes в 6″ один раз за раунд. Два клиента проверяют выбор в чужой Shooting, журнал, откат и пропуск']],
  ['bloody fury', ['реализовано', 'При объявлении чарджа можно выбрать бесплатный переброс с обязательным контактом ближайшей цели. Дальнобойные атаки перебрасывают Hit против ближайшей допустимой цели. Проверены встроенные и внешние кубы, подтверждение видимости, журнал и откат']],
  ['surrogate hosts', ['реализовано', 'В начале Command Trazyn заменяет выбранного персонажа и при необходимости наследует его отряд. Проверены здоровье, расход оружия, условия уничтожения, сеть, журнал и откат']],
  ['backroom deals', ['реализовано', 'В закрытых формированиях выбирается один отряд, который ведёт Rogue Trader. Infiltrators применяются только к нему. На двух клиентах проверены скрытие выбора, раскрытие, журнал, откат и повтор']],
  ['let loose the wolves', ['реализовано', 'В формированиях Hunting Wolves выделяются в отдельный отряд. Лидер, Headtakers и экипировка остаются вместе. Два клиента проверили раскрытие после второго подтверждения, журнал и откат']],
  ['old greymanes', ['реализовано', 'В формированиях игрок выбирает модели для двух почти равных отрядов. Проверены состав, снаряжение, запрет повторного деления, одновременное скрытое формирование, раскрытие и откат']],
  ...datasheetFightOnDeathRules.map(rule => [proximityMoveRuleKey(rule.name), ['реализовано',
    'В Fight нативная атака и согласованный результат внешних кубов сохраняют погибшую модель после броска по карточке. Проверены обычная активация отряда, ответная атака и удаление после неё']]),
  ['cyberstimms', ['реализовано', 'После нативной атаки или согласованного результата внешних кубов в Fight ответный бой требует 4+. Действует +1 при Fortify Takeover даже после изменения Yield Points']],
  ['hysterical frenzy', ['реализовано', 'Модель сохраняется без броска. В Fight она может атаковать с отрядом, после Shooting открывается окно ответной атаки. При гибели без атакующего вне Fight модель остаётся до конца фазы и не получает ответную атаку. Проверены встроенный бой, внешние кубы, сеть, повтор и откат']],
  ['death blow', ['реализовано', 'Карточка разрешает D6 4+ после гибели невоевавшей модели от рукопашной атаки. Core 05.04.05 сохраняет модель до активации отряда или конца фазы. Проверены встроенная атака, внешние кубы, исключение уже воевавшего Prime, журнал, откат и повтор в двух клиентах']],
  ...modelRestorationRules.map(rule => [proximityMoveRuleKey(rule), offboardModelRestorationRules.has(rule)
    ? ['реализовано', 'В Command собственная способность возвращает погибшие модели с полными ранами на карте, в резерве или на борту при наличии места. Проверены подходящие потери, число моделей и сохранение расхода One Shot']
    : ['частично', 'В Command радиальное меню возвращает уничтоженные модели с полными ранами, соблюдая экипировку, цели и число из карточки. Проверено сохранение расхода One Shot']]),
  ['medi-pack', ['реализовано', 'В начале Command живой носитель даёт вернуть до D3 подходящих погибших моделей с полными ранами. Проверены выбор модели, размещение, расход и откат на двух клиентах для Cadian, Catachan и Militarum Tempestus Command Squads']],
  ...['Salvationist Medikit', 'Spawn Termagants', 'Canoptek Swarm'].map(rule => [proximityMoveRuleKey(rule), ['реализовано',
    'В Command радиальное меню возвращает подходящие погибшие модели с полными ранами по условиям карточки. Проверены выбор цели и размещение, исключение CHARACTER, сохранение расхода One Shot и повтор после отката на двух клиентах']]),
  ...endFightMoveRules.map(rule => [proximityMoveRuleKey(rule.name), ['реализовано',
    'В конце Fight проверяются допуск к Fight, состояние боя, вид перемещения, напечатанная дистанция и маршрут. Retro-thrusters проверены на двух клиентах с откатом']]),
  ['acrobatic escape', ['реализовано', 'В конце Fight Callidus может сделать Fall Back на D6. В конце чужого хода доступен уход в Strategic Reserves дальше 3″. Проверен обязательный Ingress в следующую Movement, включая первый раунд']],
  ['relentless carnage', ['реализовано', 'В конце Fight Skarbrand может выбрать врага в своей Engagement Range. Бросок 8D6 наносит по смертельной ране за 4+. Проверены выбор, журнал и откат на двух клиентах']],
  ['elemental ensnarement', ['реализовано', 'В конце своего Fight выбирается видимая не-TITANIC цель MONSTER или VEHICLE в 18″. Сервер проверяет Battle-shock источника на 1, −2″ к Move и защиту от pinned для обычных даташитов, включая Tectonic Reverberations и Monofilament Web. Проверены оба клиента, журнал и повтор после отката']],
  ['soul eater', ['реализовано', 'Уничтожение вражеского отряда конкретным Venomcrawler в ближнем бою даёт постоянный +1 к Attacks в конце Fight. Во внешней атаке указан автор финальной потери. Проверены журнал и откат']],
  ['warp strike', ['реализовано', 'В конце Fight после уничтожения отряда Warp Talons вне Engagement Range возвращаются в Strategic Reserves. Проверены нативные и внешние атаки, радиальный возврат и повтор после отката']],
  ['gate of infinity', ['реализовано', 'В конце чужого Fight можно вывести до 2/3/4 отрядов для Incursion/Strike Force/Onslaught. Tome of Forbidden Ways увеличивает лимит на один, пока живой носитель на поле или в Strategic Reserves. Проверены состав, Ingress первого раунда, оба клиента, журнал и откат']],
  ["kunnin' infiltrator", ['реализовано', 'В конце чужого Fight Snikrot выводит отряд в Strategic Reserves, если каждая модель Hidden и вне Engagement Range. Сервер проверяет Terrain Area с Light/Dense и отсутствие дальних атак в текущем и прошлом ходу. Проверены карта, журнал, два клиента и откат']],
  ['planted explosives', ['реализовано', 'Реакция на завершение Normal, Advance или Fall Back врага в 8″, включая движение во время подтверждения перехода. Проверены лимиты модели и армии, жетон, уведомление, повтор и откат в двух клиентах']],
  ["hamadrya's knowledge", ['реализовано', 'Незанятый отряд Huron может сделать Normal до D3+3 после Normal, Advance или Fall Back врага в 8″, один раз за боевой раунд. Проверены обычное и реактивное движение, пропуск, маршрут на двух клиентах, повтор после отката и новый раунд']],
  ['meet any challenge', ['реализовано', 'Chaos Rhino в чужую Movement реагирует на движение, прибытие из резерва и высадку. Проверены Tactical с последующим Normal или Advance, Rapid после Normal самого носителя, Combat с бросками опасности, несколько пассажиров, журнал и сетевой откат. Владелец подтверждает невозможность Tactical перед Combat']],
  ['grasping tendrils', ['реализовано', 'Toxicrene реагирует на объявление Fall Back в Movement и на специальное отступление в конце Fight. На 3+ враг остаётся неподвижным. Проверены исключение TITANIC, пропуск, продолжение, повтор и откат в обоих окнах на двух клиентах']],
  ['harpoon barbs', ['реализовано', 'При объявлении Fall Back в Movement или в конце Fight Norn Assimilator наносит D6 смертельных ран на 2+ один раз за ход. После распределения ран уцелевший отряд продолжает допустимое отступление. Проверены повтор и откат в двух клиентах']],
  ['guardians of the machine', ['реализовано', 'После завершения чарджа в машину Grey Knights Techmarine в 6″ получает отдельный Heroic Intervention со скидкой 1 CP. Проверены независимость от предыдущего Heroic Intervention, радиальное объявление в двух клиентах, повтор и откат']],
  ['runes of fortune', ['реализовано', 'Вся дистанция чарджа уменьшается на 2 при выборе одного или нескольких Warlock. Проверены объявление, выбор после броска, отсутствие суммирования, повтор и откат в двух клиентах']],
  ['mischief makers', ['реализовано', 'При выборе связанного с Nurglings отряда для рукопашной атаки сохраняется −1 Hit до конца Fight. Действует в нативной атаке и показан перед объявленными внешними бросками. Проверены удар по другой цели и исключение TITANIC']],
  [proximityMoveRuleKey('Found ’Em!'), ['реализовано', 'В Movement выбирается враг в 12″. До конца хода его detection range увеличен на 3″. Проверены сетевой жетон Kommando Grot, дальность, срок, журнал и повтор после отката']],
  ['taktikal know-wotz', ['реализовано', 'Kommandos делятся в формированиях на 5 + 5 с выбором владельца Bomb Squig и Found ’Em!. Проверены состав, независимость эффектов, раскрытие по подтверждению обоих игроков, журнал и откат']],
  ['priority target identified', ['реализовано', 'В Command выбирается элемент местности с подтверждением видимости. Проверены +3″ к обнаружению врага в нём, подсветка обоих клиентов, истечение, журнал и откат']],
  ['ds8 support turret', ['реализовано', 'Штатное оружие Shas’ui доступно после Remain Stationary до начала своего следующего хода. Два клиента проверяют жетон на карте, оружие в панели стрельбы, журнал и откат для Breacher Team и Strike Team']],
  ['never too busy to fight', ['реализовано', 'Boyz могут начать действие в бою. Разрешение действует для встроенных миссий и общей команды Экшен. Проверено, что на Battle-shock исключение не распространяется']],
  ['tactical mainstay', ['реализовано', 'Intercessors могут начать действие в бою или под Battle-shock и стрелять после начала действия. Новый Battle-shock не прерывает действие. Проверены радиальное меню, журнал, повтор и откат']],
  ['network override', ['реализовано', 'Пока жив Tech-Priest, отряд может начать действие после Advance и затем стрелять по правилам своего оружия. Проверены серверный Cleanse, стрельба из Assault и запрет начала действия без Tech-Priest']],
  ...['Sentinel Protocols (Once per phase, per unit)', 'Defensive Array (Once per phase, per unit)',
    'Sentry Programming (Once per phase, per unit)', 'Hive Defences'].map(name => [proximityMoveRuleKey(name), ['реализовано',
      'В конце Movement противника доступны радиальный вариант и нативная атака. Проверены расход CP, порог попадания и ограничение на отряд, в том числе после применения другим отрядом. Hive Defences и Sentinel Protocols проверены на двух клиентах с откатом']]),
  ['predictive guidance', ['реализовано', 'Выбор уменьшает стоимость Fire Overwatch или Heroic Intervention для своего отряда на 1 CP. Проверены общий расход один раз за раунд и исключение других стратагем, выбор в панели атаки, журнал и откат']],
  ['brutal example', ['реализовано', 'В конце Movement противника выбирается Bodyguard для жертвы и применяется Fire Overwatch за 0 CP. Проверены живой лидер, исключение Ogryn из жертв, нативная стрельба оставшимися моделями и восстановление жертвы при откате на двух клиентах']],
  ['aerial deployment', ['реализовано', 'Обычный вход из резерва на карте доступен Transvector в первую собственную Movement. Проверены фаза, сторона, край и журнал']],
  ['aggressive advance', ['реализовано', 'Прикреплённый Lord on Juggernaut даёт Move 10″ и горизонтальный проход через террейн при Normal, Advance, Fall Back и Charge. Проверены все виды движения, сохраняющийся эффект после гибели Bodyguard, его потеря после гибели лидера и запрет прохода при Surge']],
  ['blitz', ['реализовано', 'Один раз за бой перед Normal move бросаются 2D6″ для Move. До конца хода Solitaire weapons получают +3 атаки. Два клиента подтвердили радиальное меню, журнал и повтор после отката. AI предлагает Blitz перед движением, которое приближает Solitaire к доступному для боя врагу']],
  ['black rage', ['реализовано', 'Для пяти профилей Fall Back и OC требуют Blood Angels Character в 6″ и Chaplain в 12″. Два клиента подтвердили запрет в меню, восстановление OC при подходе союзника, появление Ordered Retreat и откат. Нативные melee атаки перебрасывают единицы']],
  ['rod of the war forge', ['реализовано', 'В Command радиальное меню выбирает один режим и отряд SKITARII или THULIA GHULD в 6″. Проверены разрешения стрельбы и чарджа после Advance или Fall Back, оба Doctrina Imperatives, срок до начала следующей Command, а также журнал и повтор выбора в двух клиентах после отката']],
  ['fanatical devotion', ['реализовано', 'Выбранный Skitarii или Thulia стреляет и объявляет чардж после Advance. Проверены серверные условия, радиальный выбор, журнал и откат']],
  ['adaptive tactics', ['реализовано', 'Выбранный Skitarii или Thulia стреляет и объявляет чардж после Fall Back. Проверены серверные условия, радиальный выбор, журнал и откат']],
  ['the fires of mars', ['реализовано', 'Выбранный отряд получает оба Doctrina Imperatives одновременно до начала следующей Command. Проверены серверные условия, радиальный выбор, журнал и откат']],
  ['flickerjump', ['реализовано', 'Радиальный выбор перед Normal move устанавливает Move 24″. Проверены запреты Advance и Charge. Два клиента проверяют ход, бросок риска в конце фазы, журнал и повтор после отката']],
  ['empyric ambush', ['реализовано', 'Живая прикреплённая Lhykhis разрешает чардж после Flickerjump. Сервер проверяет оба варианта состава. Общий сценарий Flickerjump проверен на двух клиентах с откатом']],
  ['repulsor grid', ['реализовано', 'После дальнобойной атаки атакующий получает смертельные раны за немодифицированные шестёрки спасбросков. Для внешних кубов оба игрока подтверждают количество. Проверены гибель цели, согласование, журнал и повтор после отката']],
  ['formless horror', ['реализовано', 'Выбор The Changeling приостанавливает нативную атаку или объявление перед внешними кубами для Battle-shock. Владелец атакующего может подставить Miracle Die. Успех продолжает сохранённое объявление, провал закрывает цель до конца фазы. Проверены повтор и откат в двух клиентах']],
  ...['agent of discord', 'malign presence', 'mind like a steel trap', 'one head looks back', 'reign of confusion'].map(name =>
    [name, ['реализовано', 'Для реализованных стратагем окно владельца предлагает живые источники в 12″. Несколько источников могут последовательно повышать стоимость, пока итог после скидок не достигнет исходной стоимости +1 CP. При нехватке CP стратагема расходует применение за фазу без оплаты и эффекта. Проверены пять даташитов, сеть, повтор и откат']]),
  ['burning lance', ['реализовано', 'Прикреплённый Fuegan даёт +6″ дальности Melta для нативных и внешних атак. Оба клиента видят итоговую дальность на карте. Проверены обычное оружие, сохранение бонуса после гибели Bodyguard и его потеря после гибели лидера']],
  ['exemplar of the einhyr', ['реализовано', 'Сервер добавляет +1 к Advance и Charge от прикреплённого Einhyr Champion. Проверено сохранение после гибели Bodyguard и снятие после гибели лидера']],
  ['the bloody-handed', ['реализовано', 'Сервер добавляет +1 к Advance и Charge дружественным AELDARI в 6″ от живого Avatar of Khaine. Проверено прекращение за пределами 6″']],
  ['shadow of khorne', ['реализовано', 'Область в 6″ от Skull Altar учитывается для Shadow of Chaos. KHORNE LEGIONES DAEMONICA в 6″ получает выбор переброса Battle-shock в Command и в общем окне принудительной проверки. Два клиента проверили исходные кубы, журнал и повтор после отката']],
  ['battlefield butchery', ['реализовано', 'Hellions тратят Pain token при выборе Fight и получают +1 A и S для оружия ближнего боя. Проверен нативный расчёт']],
  ['master of blades', ['реализовано', 'Отряд Drazhar тратит Pain token при выборе Fight и получает +1 к Wound в ближнем бою. Проверен нативный расчёт']],
  ['splinter racks', ['реализовано', 'Raider тратит Pain token при выборе Shoot и перебрасывает Hit для Anti, пока есть живые пассажиры. Проверены отряд на борту и высадка']],
  ['legendary freeblade', ['реализовано', 'Universal Rules Updates UR.01 и UR.02 дают Canis Rex скидку 1 CP раз за ход. Сохраняется обычный лимит стратагемы в фазе. Проверены Heroic Intervention, Full Tilt за 2 CP, недоступность скидки другому отряду и восстановление лимита в следующий ход']],
  ['sentinel protocols (once per phase, per unit)', ['реализовано', 'Firestrike Servo-turrets используют отдельную Fire Overwatch за 1 CP с попаданиями на 4+. Tarantula Sentry Battery попадает на 4+ только в обычном применении. Проверены оба варианта']],
  ['defensive array (once per phase, per unit)', ['реализовано', 'Hammerfall Bunker использует Fire Overwatch за 0 CP после обычной стратагемы. Проверены стоимость и лимит отряда']],
  ['sentry programming (once per phase, per unit)', ['реализовано', 'Tarantula Air Defence Battery использует отдельную Fire Overwatch за 0 CP и сохраняет обычную стратагему. Проверены стоимость и лимит отряда']],
  ...['line-breaker', 'siege shield'].map(name => [name, ['частично', 'Выбор для каждого профиля при Close-quarters отключает Blast и/или снимает модификаторы BS и Hit по цели в Engagement Range. Сервер проверяет бой цели с другим дружественным отрядом. Проверены два даташита и два клиента. Выбор отдельных модификаторов и оружие Firing Deck не подключены']]),
  ['workshop', ['частично', 'В конце Movement обоих игроков лечит на D3 дружественный отряд Orks Vehicle в 6″ один раз при перекрытии нескольких мастерских. Проверены оба хода и вражеский отряд. Расстановка деталей и воскрешение отсутствуют']],
  ['kill team', ['реализовано', 'Aquila Kill Team использует Toughness большинства живых моделей, при равенстве берёт наибольшее значение. Gravis Veteran занимает два места и может садиться в транспорт отряда. Проверены атаки и вместимость']],
  ['transport bay', ['частично', 'Штатный Transport Bay даёт Tiger Shark TRANSPORT и 12 мест только для Tactical Drones. Движок проверил посадку с тестовым профилем, отказ модели без нужного ключевого слова и отказ после замены отсека на Skyspear. В обычном каталоге отсутствует карточка Tactical Drones для сквозной партии']],
  ['shock charge', ['реализовано', 'После успешного движения Charge Cerastus Knight Lancer может применить Crushing Impact (Tank Shock) за 0 CP независимо от обычного использования в фазе. Проверены обе фракции']],
  ['brutalis charge (once per phase, per unit)', ['реализовано', 'Brutalis Dreadnought после Charge предлагает отдельное применение Crushing Impact за 0 CP без расхода обычного лимита. Проверены два клиента, журнал, откат и повторное применение']],
  ['veiling smoke (once per phase, per unit)', ['реализовано', 'Rhino применяет Smokescreen за 0 CP отдельно от обычного лимита в начале чужой Shooting. Benefit of Cover применяется к самому Rhino и к прикрытой цели после подтверждения стрелком. Проверены встроенные и внешние кубы, оба клиента, журнал и откат']],
  ['flare launcher', ['реализовано', 'Только оснащённый Achilles Ridgerunner даёт SMOKE и бесплатную Smokescreen в начале вражеской Shooting. Нативная стрельба применяет Benefit of Cover к дымовому отряду и к подтверждённым игроками целям за ним. Проверены сеть, журнал и откат']],
  ['destroyer of futures (once per phase, per unit)', ['реализовано', 'Defiler Thousand Sons применяет Counteroffensive за 1 CP после атаки врага и становится следующим отрядом Fight. Проверены отдельный лимит, принудительная очередь и пропуск']],
  ['loyal protector', ['реализовано', 'Nork Deddog становится постоянной частью одного Command Squad, при отсутствии допустимого отряда считается уничтоженным. Проверены лимит, выбор, отказ Warlord и три места в транспорте']],
  ['support artillery', ['реализовано', 'Одна из трёх платформ может войти в Guardian Defenders постоянной моделью, и весь отряд теряет посадку в транспорт. Проверены конкретные платформы, совместимость и лимит']],
  ['captain of the honour guard', ['реализовано', 'При наличии Marneus Calgar Cato Sicarius меняет Leader на Support, сохраняя совместимость только с Victrix Honour Guard. Сервер проверяет совместимость и свободный слот Support. Проверены редактор, оба состояния роли, повтор и откат']],
  ['denuncia oratory', ['реализовано', 'После уничтожения quarry живой носитель выбирает замену или пропускает. Проверены экипировка, перенос эффектов Virtue of Intolerance на новый отряд и отсутствие выбора после потери носителя']],
  ['incensor cherub', ['реализовано', 'Бесплатный Command Re-roll доступен один раз за бой независимо от обычного лимита в фазе. Проверены Advance, Charge, Hazard, Hit, Wound, Save, Damage и число атак. Встроенный бой и объявленные внешние кубы используют общий расход, журнал и откат на двух клиентах']],
  ['computational mastermind', ['реализовано', 'Memnyr Strategist меняет запас на +1, −1 или 0 YP по каждому контролируемому маркеру в пределах досягаемости. Начисление за Command предшествует выбору, а проверка порога 7 YP идёт после него']],
  ['ancestral fortune', ['реализовано', 'Ûthar заменяет свой Hit, Wound или Save на 6 за 1 YP раз за ход. Проверены бросок Hit, стоимость, пропуск и ограничение']],
  ['resource transmutation', ['реализовано', 'Один Arkanyst Evaluator за ход тратит 1 YP при выборе оружия в Shooting. Sustained Hits 1 распространяется на его оружие, а уничтоженная им цель открывает выбор от 0 до 2 YP']],
  ['seized opportunity', ['реализовано', 'После уничтожения отряда встроенной или согласованной внешней атакой либо Explosives своего отряда живой Kâhl предлагает +1 YP или пропуск раз за фазу на армию. Проверены оба клиента, повтор, откат и привязка отложенных смертельных ран к отряду-источнику']],
  ['using sir hekhtur', ['реализовано', 'После уничтожения Canis Rex Sir Hekhtur остаётся в том же отряде и выполняет аварийную высадку перед Deadly Demise. Проверены собственный профиль, предел 6″ и запрет стратагем детачмента']],
  ['watcher in the dark (once per battle, per unit)', ['реализовано', 'Azrael может раз за бой дать своему отряду Feel No Pain 4+ против смертельных ран до конца фазы. Проверены Devastating Wounds, пакеты смертельных ран, Emergency и Combat Disembark, объявление защищающегося при внешних кубах, оба клиента, журнал и откат']],
  ['curse of the walking pox', ['реализовано', 'После атак Poxwalkers и Eater Plague ведущего Typhus возвращает по Poxwalker за погибшую модель, кроме Monster и Vehicle. Во внешней атаке смешанного отряда учитывается автор потери. Проверены распределение ран, журнал и откат']],
  ...['crude surgery', 'healing balms'].map(rule => [rule, ['реализовано',
    'В своей Command лечение сначала восстанавливает раненых, затем позволяет вернуть обычные модели. Поддержаны поле, резерв и свободные места транспорта. При попытке завершить Command обязательное лечение запускается автоматически']]),
  ['grotesque regeneration', ['реализовано', 'На закрытии фазы любого игрока живые Beasts восстанавливаются до полных ран на поле и вне поля. Погибшие модели остаются уничтоженными']],
  ['dark ritual', ['реализовано', 'Живой Cult Demagogue применяет правило в свою Command один раз за бой на поле или вне поля. Проверены +1 к Hit и Wound, Charge после Advance, сохранение до конца хода после гибели источника и Ingress. Сеть, журнал и откат проверены в резерве']],
  ...['divine deliverance', 'euphoric strikes', 'malefic destruction'].map(rule => [rule, ['реализовано',
    'Действие в начале Fight изменяет профиль атак модели до конца фазы. Проверены обычный бой и распределение увеличенного числа атак между целями. В двух клиентах проверено распределение атак Divine Deliverance и повтор после отката. Для внешних бросков отображается применённый эффект']]),
  ...['vengeful exhortation', 'redeemer of the lost', 'strikes of retribution', 'intractable will', 'one last kill',
    'honour of ultramar', 'anvil of endurance', 'murder-maker', 'heroic last stand'].map(rule => [rule, ['реализовано',
    'Погибшая модель остаётся на поле при успешном броске и атакует в очереди своего отряда. Убирается после боя отряда или в конце Fight. Проверены видимость, ауры, цель стратагемы, Toughness сохранившегося Bodyguard и продолжение способности после гибели её носителя. Два клиента подтвердили атаку, журнал, повтор и откат']]),
  ['death befitting an officer', ['реализовано', 'При гибели от нативного или согласованного внешнего залпа в чужой Shooting на D6 2+ командир может ответить только по стрелявшему отряду. После ответного выстрела или при закрытии фазы открывается Deadly Demise. Проверены цель, пропуск и порядок']],
  ['inevitable death', ['реализовано', 'После гибели последней модели дружественного Aeldari отряда в чужой ход Yncarne может переместиться вне Engagement Range один раз за ход. Проверены ближайшая геометрически допустимая точка на вогнутой платформе, отклонение более далёкой позиции, оба клиента, пропуск, повтор и откат. Для сложных постановок точность ограничена геометрией карты']],
  ['ethereal form', ['реализовано', 'Yncarne восстанавливает D3 ран после каждого отряда, уничтоженного её собственной атакой. Проверены встроенная атака и подтверждённый внешний результат, журнал, откат ран и повтор в двух клиентах']],
  ['battle protocols', ['реализовано', 'Kastelan Robots начинают бой с Aegis. В свою Command Datasmith выбирает режим на карте или в резерве. Проверены модификаторы нативного боя, подсказки для внешних кубов, журнал и повтор после отката']],
  ['data-severed', ['реализовано', 'После гибели последнего Kastelan Robot оставшийся Datasmith получает Infantry и теряет Vehicle. Проверены сохранение Vehicle до гибели последнего робота, оба клиента, повтор и откат']],
  ['frenzied metabolism', ['реализовано', 'При объявлении встроенной или внешней стрельбы Harridan выбирает +1 к Wound. После атаки, даже при промахах, проверяются D6 и D3 смертельных ран на самом Harridan. Проверены оба клиента, журнал и повтор после отката']],
  ['finest hour (once per battle, per unit)', ['реализовано', 'При выборе Fight Captain может один раз за бой усилить собственное оружие: +3 A и Devastating Wounds. Расход при подтверждении, эффект действует только на Captain']],
  ['zealot', ['реализовано', 'Один раз за бой Ministorum Priest может включить +3 A и S своему оружию до конца Fight через радиальное меню или окно своей атаки']],
  ['plasmacyte', ['реализовано', 'Количество Plasmacyte импортируется из экипировки или задаётся до фиксации состава. При выборе Fight расход одного применения даёт Devastating Wounds всему отряду на фазу']],
  ['servo-sentry', ['реализовано', 'После Deep Strike, включая Rapid Ingress в чужой ход, радиальное меню Tempestor Aquilon открывает один выстрел оружием турели либо пропуск. Дистанцию проверяет сервер, видимость подтверждают игроки. Проверены два клиента, возврат к окну Rapid Ingress, журнал и повтор после отката']],
  ['daemonic allegiance', ['реализовано', 'В панели армии выбирается один бог для каждого Daemon Prince до фиксации состава. Добавляется только выбранный ключ и соответствующий бонус оружия, стойкости или движения']],
  ["powers of the c'tan", ['реализовано', 'Перед собственным выстрелом Tesseract Vault из радиального меню выбирает до двух профилей, при 1–8 ранах до одного. Остальные силы недоступны, Tesla spheres сохраняются, повреждение уменьшает OC на 4. Профили сверены по карточке Wahapedia 11e']],
  ['disintegration beams (once per battle, per unit)', ['реализовано', 'Sagittarum один раз за бой включает Devastating Wounds для дальнобойного оружия отряда до конца своей Shooting через радиальное меню или окно атаки']],
  ['twisted sorceries', ['реализовано', 'Sorcerer один раз за бой включает +3 A и S своего Psychic оружия до конца своей Shooting или любой Fight через радиальное меню или окно атаки']],
  ['pious fervour', ['реализовано', 'Marshal выбирает +1 A за каждый отдельный вражеский отряд в 6″, максимум +3. При Pile In выбор и дистанция фиксируются до перемещения, без него выбор доступен при объявлении боя. Проверены встроенные и внешние броски, оба клиента, журнал и откат']],
  ['rokkit charge', ['реализовано', 'Stormboyz после завершённого Charge move могут выбрать +1 A и S к ближнему оружию и Hazardous. Броски и распределение смертельных ран идут через штатный разыгрыш атаки']],
  ['rampart (once per battle, per army)', ['реализовано', 'В начале любой фазы Lysander может один раз за армию включить личный 2+ InSv до конца фазы или пропустить окно. Соперник видит решение, сервер применяет порог в сохранениях']],
  ['psionic shield', ['реализовано', 'В начале любой фазы Benefictus может один раз за бой включить личный 4+ InSv до конца фазы или пропустить окно. Соперник видит решение, сервер применяет порог в сохранениях']],
  ['vehement aggression', ['реализовано', 'При объявлении Fight Castellan может разыграть Leadership 2D6. Отряд перебрасывает единицы попадания, при успехе также единицы ранения. Результат теста остаётся в журнале']],
  ['shokk-boosta', ['реализовано', 'Big Mek открывает режим Advance в радиальном меню. Исходный D6 заменяется на 6, отряд проходит через модели. После завершения движения бросок риска за каждую модель, смертельные раны распределяются по обычным правилам']],
  ['transdimensional displacement', ['реализовано', 'Transcendent C’tan выбирает Advance без ограничения дистанции. Сервер и предпросмотр проверяют границы, занятую позицию и окончание дальше 8″ по горизонтали от врага']],
  ['storm of vengeance (once per turn, per unit)', ['реализовано', 'После уничтожения Dark Angels в 6″ Land Speeder Vengeance получает радиальную ответную стрельбу или пропуск. Один раз за ход, цель только атаковавший отряд. Проверены встроенная стрельба и запись внешних кубов для обеих сторон. Видимость подтверждают игроки']],
  ...['heavy walker', 'stalking forward', 'titanic advance'].map(name => [name, ['реализовано',
    'В Normal, Advance и Fall Back маршрут игнорирует секции до 4″. Более высокие секции, TITANIC и конечное пересечение остаются в проверках. Ограничения показаны в предпросмотре движения']]),
  ['outflank', ['реализовано', 'Scout Bike Squad при Ingress из Strategic Reserves может занять зону противника уже во втором раунде. Правила расстояния до края и врага проверяются как обычно']],
  ['fated hero', ['реализовано', 'В начале боя Wraithlord выбирает INFANTRY, MONSTER, MOUNTED или VEHICLE. До конца боя его атаки перебрасывают единицы попадания и ранения по цели с выбранным ключом']],
  ['nova charge', ['реализовано', 'При объявлении стрельбы Riptide выбирает одно заявленное дальнобойное оружие. Devastating Wounds применяются только к этому оружию. Отмена заявки сохраняет применение']],
  ['holy mission', ['реализовано', 'При присоединении Priest в составе армии получает Scouts 6″ от Dominion либо Infiltrators от Novitiate. Проверены общий Scout move и законная расстановка всего отряда']],
  ['defend the divine work', ['реализовано', 'При открытии любой фазы Manipulus может дать отряду 4+ InSv до конца фазы один раз за бой. Проверены бойцы его отряда и отсутствие эффекта у соседей']],
  ['warp rift firepower', ['реализовано', 'Obliterators один раз за бой из радиального меню включают Indirect Fire на дальнобойное оружие отряда до конца Shooting']],
  ['extremis trigger word', ['реализовано', 'При объявлении Fight arco-flails получают 6 атак и Hazardous до конца фазы. Сервер делает риск и распределяет смертельные раны']],
  ['hand of asuryan', ['реализовано', 'Один раз за бой при объявлении стрельбы Bloody Twins получают фиксированный Damage 3, Anti-Infantry 5+ и Devastating Wounds до конца фазы']],
  ['geomantic hunters', ['реализовано', 'Earthshakers до двух раз за бой включают перебросы ранения только для breacher ordnance при объявлении стрельбы. Расход фиксируется при подтверждении']],
  ["raider's due", ['реализовано', 'Перед броском Charge можно выбрать бесплатный переброс, если хотя бы одна выбранная цель находится в зоне маркера. При повторном выборе целей одна такая цель обязательна']],
  ['crush all who stand before us', ['реализовано', 'В окне Fight позволяет бойцу атаковать с расстояния до 3″, если его отряд уже связан именно с выбранным противником. Проверено через сервер и предпросмотр целей']],
  ['librarius', ['реализовано', 'Общий лимит уровней психических способностей отряда действует между фазами и ходами одного раунда. Проверены уровни Librarian и Tigurius и расход Force Dome, Prescience и Telepathic Assault']],
  ['fiery vengeance', ['реализовано', 'После уничтожения ASTRA MILITARUM в 6″ вражеским отрядом с FLY один Avenger за ход может ответить по этому отряду. Проверены встроенная и внешняя стрельба как триггер, выбор Avenger, пропуск и общий лимит. Видимость подтверждают игроки']],
  ["boss' ammo runt (once per battle, per unit)", ['реализовано', 'В форме стрельбы ведущий Warboss выбирает разовый +1 к попаданию для своих атак. Проверены сопровождение и отмена без расхода']],
  ['frenzy', ['реализовано', 'В Fight выживший Helbrute World Eaters после направленной в него вражеской атаки может стать следующим отрядом в бою, даже если уже сражался. Проверены встроенные и внешние кубы, лимит за ход, выбор или пропуск на двух клиентах, журнал и откат']],
  ['malevolent arcing', ['реализовано', 'При стрельбе Twin tesla destructor проверяются цель и вражеские отряды в 3″. На 5+ применяется D3 смертельных ран после стрельбы. Проверены дальность и сторонность']],
  ['concussive wave', ['реализовано', 'При стрельбе Stormsword siege cannon проверяются цель и любые отряды в 3″. На 5+ применяется D3 смертельных ран после стрельбы. Проверены союзные и вражеские отряды']],
  ['thundershock', ['реализовано', 'При стрельбе Thundercoil harpoon проверяются цель и вражеские отряды в 6″. На 4+ применяется D3 смертельных ран после стрельбы. Проверены дальность и сторонность']],
  ['harvester of souls', ['реализовано', 'Когда ведомый Maugan Ra отряд направляет все выстрелы в одну цель, проверяются цель и враги в 3″. На 5+ применяется D3 смертельных ран после стрельбы. Проверено отсутствие эффекта при разделении выстрелов']],
  ['lethal ichor', ['реализовано', 'После ближнего боя на каждую распределённую по Chaos Spawn атаку бросается D6, до шести на атакующий отряд. На 4+ атакующий получает смертельную рану. Проверены критические ранения и лимит']],
  ['lord of the storm', ['реализовано', 'В конце своей Command Imotekh может один раз за битву применить эффект ко всем врагам в 12″. Проверены пропуск, D3 и D3+3, распределение по моделям, журнал и повтор после отката']],
  ['horrible fascination', ['реализовано', 'В начале чужой Shooting один Contorted Epitome из армии выбирает видимого врага в 12″ либо пропускает. Проверены собственные смертельные раны на 1, −1 к Hit на 2–5 и запрет стрельбы на 6. Выбор, журнал и откат проверены на двух клиентах']],
  ['priority target identified (once per battle, per unit)', ['реализовано', 'В своей Command Lieutenant раз за бой отмечает выбранный элемент местности с подтверждением видимости. Проверены +3″ к обнаружению врагов в нём, подсветка обоих клиентов, истечение, журнал и откат']],
  ['brides of death', ['реализовано', 'При выборе атак ближнего боя владелец тратит один Pain token для +1 к Strength и AP отряда Lelith. Проверены атаки Lelith и сопровождающих моделей с жетоном и без него']],
  ['daemonic ordnance', ['реализовано', 'В форме атаки Forgefiend может дать своему стрелковому оружию Devastating Wounds и Hazardous. Проверены обычный и усиленный залпы, критические ранения и бросок Hazardous']],
  ['chance for glory', ['реализовано', 'В начале Fight Chaos Lord один раз за битву улучшает A, S, AP и D своего оружия ближнего боя до конца фазы. Проверены каждое улучшение, окно и отсутствие эффекта у сопровождающих моделей']],
  ['fear incarnate', ['реализовано', 'Действует −1 к Leadership врагов в 6″. Повреждённый отряд в начале своей Command получает обязательную проверку Battle-shock в радиальном меню. Проверены дальность, Leadership и одно прохождение']],
  ['herald of the apocalypse', ['реализовано', 'Повреждённые враги в 6″ проходят одну обязательную проверку Battle-shock в своей Command. Проверены дальность, исключение целого отряда и отсутствие дубля']],
  ['nightmare shroud', ['реализовано', 'В своей Command повреждённые враги в 6″ проходят обязательную проверку Battle-shock с −1 к результату. Проверены диапазон, штраф и переход после броска']],
  ['tocsin of misery', ['реализовано', 'В своей Command повреждённые враги в 9″ проходят обязательную проверку Battle-shock, с −1 к результату для PSYKER. Проверены дальность, штраф и переход после броска']],
  ['soulless horror', ['реализовано', 'В начале любой Command Culexus может раз за битву потребовать Battle-shock всех врагов в 9″, с −1 или −2 для PSYKER. Проверены пропуск без расхода и разные штрафы в одном применении']],
  ['executioner', ['реализовано', 'War Dog Executioner получает +1 к Hit по цели ниже половины состава. После уничтожения отряда проверяет Battle-shock других врагов в 3″ от последней потерянной модели. Проверены оба эффекта']],
  ['grisly spectacle', ['реализовано', 'После уничтожения отряда атаками Haruspex в ближнем бою каждый выживший враг в 6″ от Haruspex проходит Battle-shock. Проверены дальность и причинность']],
  ['plough through the enemy', ['реализовано', 'После уничтожения отряда атаками Lord of Skulls в ближнем бою каждый выживший враг в 6″ от него проходит Battle-shock. Проверены дальность и причинность']],
  ['unrestrained terror', ['реализовано', 'В начале Fight враги, связанные боем с War Dog в 6″ от Chaos Acheron, проходят Battle-shock. Dominion расширяет ауру до 9″. Проверены повторные источники и враг рядом только с Acheron']],
  ['tremor quake', ['реализовано', 'До атаки Tremor cannon сервер проводит Battle-shock выбранной цели и вражеской пехоты в 3″. При внешних кубах цель орудия указывают при объявлении атаки. Два клиента проверили Miracle Die, возврат в атаку, журнал и повтор после отката. При внешнем промахе тесты не повторяются']],
  ['death hex', ['частично', 'В начале своей Shooting один Sorcerer выбирает врага в 12″. Проверены D3 смертельных ран своему отряду на 1, +1 AP по отмеченной цели на 2+ и срок до следующей Movement. Видимость подтверждают игроки']],
  ['psychic veil', ['реализовано', 'Draxus в свою Command бросает D6. На 1 распределяются D3 смертельных ран своему отряду, на 2+ по нему можно стрелять только в 18″ до его следующей Command. Проверены оба исхода и срок']],
  ['the stars are right', ['реализовано', 'В начале Fight Orikan раз за битву утраивает A и S Staff of Tomorrow и превращает успешные броски ранений в критические до конца фазы. Проверены число атак, порог ранения и Devastating Wounds']],
  ["the emperor's grace", ['реализовано', 'В начале любой фазы Canoness раз за битву может получить 2+ Invulnerable Save до конца фазы. Проверены чужая фаза, личный эффект, срок и ограничение']],
  ['martial honour (once per battle, per unit)', ['реализовано', 'После уничтожения врага ближним боем своего отряда Crusade Ancient через радиальное меню получает +5 OC до конца битвы. Проверены убийство сопровождающей моделью, вклад в контроль и сохранение в новом раунде']],
  ['kroot packmates', ['реализовано', 'При выборе целью пехоты Kroot в 6″ владелец выбирает один Krootox Riders или пропускает. Два клиента подтвердили уведомление, выбор, ответ после встроенной или внешней атаки, журнал и откат. Ответный огонь доступен только по нападающему. Видимость подтверждают игроки']],
  ['thrilling spectacle', ['реализовано', 'В начале Fight Lelith раз за битву получает 3+ Invulnerable Save и 12 атак оружием ближнего боя до конца фазы. Проверены обе части только у Lelith']],
  ['ratling battlemutt', ['реализовано', 'Импорт и редактор состава поддерживают Battlemutt только для 10 Ratlings. Одно применение в форме стрельбы даёт Lethal Hits всему отряду. Проверены ограничение состава, эффект и расход']],
  ['unholy vigour', ['реализовано', 'В начале любой фазы Daemon Prince of Chaos может раз за битву получить личный 3+ Invulnerable Save до конца фазы. Проверены чужая фаза, срок и расход']],
  ['decapitating strikes', ['реализовано', 'Расход Pain token в форме боя даёт Incubi Devastating Wounds против INFANTRY. Проверены эффект, расход и отсутствие эффекта против VEHICLE']],
  ['sadistic raiders', ['реализовано', 'Расход Pain token при атаке Kabalite Warriors даёт переброс единиц ранений либо всех неудачных ранений против цели у маркера. Проверены обе дистанции до маркера']],
  ['winged strike', ['реализовано', 'Расход Pain token при стрельбе Scourges with Heavy Weapons позволяет перебросить неудачные попадания. Проверены эффект и расход']],
  ['lord of the death guard', ['реализовано', 'Diseased Influence, Boon of Death и Inflamed Reprisal используют единый лимит Mortarion за ход. После движения обе последующие реакции недоступны до нового хода. Проверены три окна, встроенный и внешний бой, оба клиента, журнал и откат. Видимость ответной стрельбы подтверждает игрок']],
  ['might of titan', ['реализовано', 'Grand Master в начале Fight раз за битву даёт своему оружию +3 A и +3 S. Проверены оба улучшения, окно активации и персональный эффект']],
  ['possessed lord', ['реализовано', 'Slaughterbound в начале Fight раз за битву даёт личному оружию +3 A и Devastating Wounds. Проверены дополнительные атаки, критические ранения и срок']],
  ['shieldbreaker', ['реализовано', 'Vindicare при выборе Exitus rifle раз за битву получает +1 к Wound и делает успешные ранения критическими. Проверены запрет для пистолета и расход']],
  ['gut hatch', ['реализовано', 'Gorkanaut и Morkanaut после завершения Normal move открывают Assault Disembark. Проверены оба транспорта, запрет преждевременной высадки и разрешённый чардж']],
  ['rapid disembarkation', ['реализовано', 'Обе версии Impulsor после завершения Advance открывают Shock Disembark. Проверены окно, выставление пассажиров и запрет чарджа']],
  ['blistering advance', ['реализовано', 'Sagitaur открывает высадку после завершённого Advance. Пассажиры больше не перемещаются, чардж запрещён. Проверены ранний отказ, выставление и журнал']],
  ['assault dropship', ['реализовано', 'Пассажиры Custodes могут объявить чардж после Tactical Disembark из Orion и Advance в тот же ход. Проверены движение и срок разрешения']],
  ['holy vanguard', ['реализовано', 'Лидер Dominion получает Scouts 6″ при начале битвы на борту. Проверены доступный Scout Move транспорта и отсутствие бонуса при начале пешком']],
  ['rapid strike vehicle', ['реализовано', 'Centaur RSV получает +1 OC за каждые три живые модели на борту без Battle-shock. Проверены вклад в контроль и снятие бонуса при высадке']],
  ['raucous occupants', ['реализовано', 'Bossbunka добавляет OC пассажиров на домашней цели. Проверены вклад семи пассажиров и снятие бонуса при высадке']],
  ['fully loaded butchery', ['реализовано', 'Butcha Boyz Hunta Rig получают +2 A за каждого живого пассажира, максимум +22. Проверено нативное число атак с пассажирами и без них']],
  ['downtrodden', ['реализовано', 'Каждые два Gretchin занимают одно место с округлением вверх, у Runtherd обычная стоимость. Проверены нечётное число моделей и различие профилей']],
  ['embarking', ['реализовано', 'Cadian и Catachan Heavy Weapons Squads, а также Krieg Heavy Weapons Gunners занимают по два места и тратят по два места Firing Deck. Проверены три варианта и обычная стоимость Watchmaster']],
  ['mobile command vehicle', ['реализовано', 'Через радиальное меню Chimera можно выбрать одного живого офицера на борту. В своей Command дальность приказов измеряется от Chimera. Проверены дальность и лимит одного офицера']],
  ['faithful cenobytes', ['реализовано', 'Cenobyte Servitors не занимают мест и уничтожаются при гибели Grimaldus. Проверены Precision, ручная фиксация потери и сохранение сопровождающего отряда']],
  ['seed mucolids', ['реализовано', 'Sporocyst в свою Shooting один раз за ход выставляет одну Mucolid Spore целиком в 18″ и дальше 8″ от врагов вместо стрельбы. Проверены геометрия, размер базы, профиль и расход']],
  ['seeker of the unfound', ['реализовано', 'При первом выставлении Vulkan выбирает маркер в радиальном меню. В зоне цели Vulkan имеет OC 10, Leadership 5+ и Feel No Pain 4+. Проверены выбор, повторный отказ и срок по расстоянию']],
  ['summon the cult', ['реализовано', 'При угрозе маркеру Cult Ambush владелец может раз за битву перенести один маркер через меню Acolyte Iconward. Проверены 12″ от источника, 8″ до врага, пропуск и расход только при переносе']],
  ['outrider gangs', ['реализовано', 'При выставлении Atalan Jackals из Cult Ambush весь отряд должен находиться целиком в 9″ от края. Основное правило сохраняет обязательный контакт хотя бы одной модели с маркером. Проверены допустимая и недопустимая позиции']],
  ['homing beacon', ['реализовано', 'Экипированный Homing Beacon раз за битву даёт владельцу Rapid Ingress за 0 CP. Проверены выбор источника, выставление у него вместо края и расход']],
  ['pheromone trail', ['реализовано', 'Lictor может выйти на поле через Rapid Ingress за 0 CP раз за раунд. Применение расходует общее окно стратагемы. Проверены диапазон раундов и CP']],
  ['swift ruin (once per phase, per army)', ['реализовано', 'Venatari с Verutum Lances выходят за 0 CP раз за фазу на армию. Проверено применение до и после обычной Rapid Ingress']],
  ['hypersensory array', ['реализовано', 'Hyperadapted Raveners раз за раунд могут применить Rapid Ingress или Heroic Intervention со скидкой 1 CP независимо от общего окна. Проверены оба действия и общий расход']],
  ['deathstrike missile', ['реализовано', 'Радиальный Designate Target или Adjust Target выставляет или перемещает отдельный маркер Deathstrike в Shooting. Можно выбрать точку после обычного залпа либо посвятить ей активацию']],
  ["ancient's banner", ['реализовано', 'Экипированное знамя даёт +1 OC моделям своего отряда, пока носитель жив. Проверены импорт и смена контроля цели после потери носителя']],
  ['carrier wave', ['реализовано', 'Проверяемая на карте аура даёт +1 OC дружественному NECRONS в 6″. Дистанция измеряется до отряда, одинаковые ауры не складываются']],
  ['lord of badab', ['реализовано', 'Аура добавляет +1 OC дружественному HERETIC ASTARTES INFANTRY в 6″. Проверены перенос носителя и исключение DAMNED']],
  ...['unclean icon', 'meet your quota!', 'seekers of divine arcana', 'unflinching determination'].map(rule => [rule, ['реализовано',
    'Пока живой присоединённый носитель возглавляет отряд, карта и сценарий миссии учитывают +1 OC каждой модели. Проверена потеря ведущего отряда']]),
  ['trophy takers', ['реализовано', 'Первая подтверждённая гибель вражеского отряда от атак Raiders даёт всему отряду +1 OC до конца битвы, пока он не Battle-shocked']],
  ['extraction of fresh disease', ['реализовано', 'Первая подтверждённая гибель вражеского отряда от ближней атаки отряда носителя даёт Biologus Putrifier +6 OC до конца битвы']],
  ['champion slayer', ['реализовано', 'Переброс Wound ближних атак против Character или Monster. После уничтожения такого отряда носитель восстанавливает до D6 потерянных ран']],
  ['hunter of souls', ['реализовано', 'Перебросы против Character и полный переброс против Psyker Character. После уничтожения цели восстанавливаются D3 ран или 3 против Psyker']],
  ['swallow whole', ['реализовано', 'Успешный Wound Gaping maw критический против Infantry, Mounted и Beasts. За уничтоженную подходящую модель носитель возвращает D3+2 ран']],
  ['spirit leech', ['реализовано', 'После проваленного серверного Battle-shock враг в 6″ от Zoanthropes с живым Neurothrope получает D3 смертельных ран. Владелец получает выбор раненой модели при нескольких кандидатах']],
  ['ram jets', ['реализовано', 'D3″ к Move Knight Destrier на текущую Movement. Бросок до обычного движения из радиального меню или автоматически при Advance']],
  ['daemonkin', ['реализовано', 'Присоединённый Master of Possession даёт ведомому отряду +1 к броскам Advance и Charge']],
  ['jolly gutpipes', ['реализовано', 'Присоединённый Sloppity Bilepiper даёт +1″ к Move и открывает однократный переброс Advance']],
  ['sickening vitality', ['реализовано', 'Присоединённый Noxious Blightbringer даёт +1″ к Move и открывает перебросы Advance и Charge']],
  ['optimised gait', ['реализовано', 'Sicarian Ruststalkers получают +1 к Advance и Charge, либо +2 при наличии дружественного Adeptus Mechanicus Battleline в 6″']],
  ['pulse accelerator drone', ['реализовано', 'Экипированный дрон Pathfinder Shas’ui увеличивает дальность Pulse carbine на 6″ для живых моделей его отряда. Проверены импорт, прибавка и потеря носителя']],
  ['relentless march (aura)', ['реализовано', 'Выбранная способность Triarch увеличивает Move дружественных Necrons в 6″ от Szarekh на 2″. Monster не получает бонус']],
  ['the fiery heart (aura)', ['реализовано', 'Выбранная реликвия Triumph даёт дружественным Adepta Sororitas в 6″ +2″ к Move и +1 к броскам Advance и Charge']],
  ['catch dat red bit (once per battle, per unit)', ['реализовано', 'При Crude Surgery радиальное действие расходует Grot Orderly и добавляет D3 к лечению. Два клиента проверили жетон, журнал и откат']],
  ['fix dat armour up (once per battle, per unit)', ['реализовано', 'В Command Big Mek in Mega Armour расходует Grot Oiler и лечит 3 раны на поле или вне поля, включая возврат обычной модели с учётом вместимости. Проверены срок и однократный расход']],
  ['split', ['реализовано', 'В конце нативной атаки Pink и Blue Horrors бросают D6 за подходящие потери, если отряд выжил. На 4+ владелец добавляет Blue или Brimstone в строй. Исходная численность для Battle-shock сохранена']],
  ['sacrificial dagger', ['реализовано', 'Перед атакой выбирается допустимый получатель смертельной раны. Psychic атаки носителя получают +1 к Hit и Wound, оружие погибшей модели исключается из залпа. Проверены встроенная и внешняя атаки, оба клиента, журнал и откат']],
  ['sacrificial blessing', ['реализовано', 'При выборе отряда Shaman уничтожает одного Bodyguard перед атаками и получает D3 к Attacks и Strength своего Psychic оружия. Проверены активация без атаки Shaman, исключение погибшего из залпа, внешний выбор, оба клиента, журнал и откат']],
  ['shadow assignment', ['реализовано', 'Скрытая замена ассасина проверяет стоимость по GDC с учётом детачмента и запрет дубликатов. Два клиента проверили скрытие, раскрытие, импорт нового профиля, журнал и откат']],
  ...['beast handler', 'blackwing mantle (once per phase, per army)', 'mysterious saviours', 'pouncing leap', 'protection protocols', 'relentless avalanche'].map(rule => [rule, ['реализовано',
    'Радиальное окно Heroic Intervention принимает скидку −1 CP независимо от обычного применения. Проверены расход, лимиты источника и сохранение общего окна']]),
  ['snarling protector', ['реализовано', 'Независимая Heroic Intervention со скидкой. Выбор Psyker в 12″ открывает переброс, если чардж сохраняет цель, связанную боем с Psyker. Проверены движение, сеть, журнал и откат']],
  ['rites of battle', ['реализовано', 'Радиальный выбор источника уменьшает стоимость поддерживаемой стратагемы на 1 CP. Лимит один раз в раунд на армию']],
  ["archon's retinue", ['реализовано', 'Лидер, прикреплённый к Hand of the Archon, получает Scouts 7″. Проверено движение всего присоединённого отряда']],
  ['atttached unit', ['реализовано', 'Редактор и сервер разрешают присоединить Ministorum Priest, Inquisitor и Inquisitor Greyfax к Sanctifiers. Присоединённая модель получает Scouts 6″. Проверены варианты GDC, передача ростера, журнал и откат']],
  ['lord of the host', ['реализовано', 'Lord Exultant, присоединённый к Emperor’s Children Battleline, получает Infiltrators и Scouts 6″. Проверены импорт и профиль']],
  ['vanguard protocols', ['реализовано', 'Geomancer, прикреплённый к Canoptek Macrocytes, получает Scouts 8″. Проверена дистанция всего присоединённого отряда']],
  ['cruel amusement', ['реализовано', 'При объявлении собственной стрельбы Death Jester выбирает Ignores Cover, Precision или Sustained Hits 3 только для Shrieker cannon']],
  ['embodied prophecy', ['реализовано', 'При выборе Zephyrim для Fight выбирается Sustained Hits 1 или Lethal Hits для ближнего оружия отряда. После состоявшегося Charge действуют оба эффекта']],
  ['harbinger of death', ['реализовано', 'Daemon Prince перед Fight выбирает Lethal Hits, Precision либо Sustained Hits 1 для hellforged weapons. Проверено отдельное распределение Precision']],
  ['master of magicks', ['реализовано', 'Lord of Change в своей Shooting выбирает Ignores Cover, Lethal Hits или Sustained Hits D3 для Bolt of Change']],
  ['altered reality', ['реализовано', 'Результат Hit, Wound или Save можно заменить на 6 до продолжения атаки. Ограничение один раз за раунд']],
  ['glimpse of eternity', ['реализовано', 'Владелец может сохранить конкретный Hit, Wound или Save либо заменить на 6 раз за ход. Продолжение использует уже сделанные броски']],
  ["hero of lion's gate (once per battle, per unit)", ['реализовано', 'Один Hit, Wound или Save Valerian можно заменить на 6 раз за битву. Save предложение следует за распределением на носителя']],
  ['branching fates', ['реализовано', 'Присоединённый Farseer раз за фазу меняет один Hit, Wound или весь результат Damage на 6. Проверены D3, 2D6+2, сохранение при гибели Bodyguard, ограничение SUPPORT WEAPON только для пешего Farseer, внешние кубы, оба клиента, повтор и откат']],
  ...['aspect shrine token', 'incubi shrine token'].map(rule => [rule, ['реализовано',
    'Число жетонов задаётся ростером или импортом. После подходящего Hit или Wound владелец может потратить жетон на замену на 6. Лидеры исключены']]),
  ['chaos familiar', ['реализовано', 'После распределения атаки носитель может изменить Damage до 0 раз за битву. Решение запрашивается перед отображением Save']],
  ['resilient organism', ['реализовано', 'После распределения атаки Tyrannofex может изменить Damage до 0 раз за битву. Проверены сохранение результата Save и расход']],
  ['surgeon acolyte', ['реализовано', 'При наличии живого Fabius Bile после распределения атаки владелец может изменить Damage до 0 раз за ход']],
  ['daemon primarch of slaanesh', ['реализовано', 'Режимы Fulgrim, уведомление в начале чужого Command и сетевой откат выбора проверены']],
  ['archeotech teleport-shunter (once per battle, per unit)', ['реализовано', 'До движения отряд уходит в Strategic Reserves один раз за бой. Сервер требует Ingress в той же Movement. Два клиента проверяют первый раунд, журнал и откат']],
  ['high king of fenris (once per battle round, per unit)', ['реализовано', 'Выбранный отряд Space Wolves в Strategic Reserves при Ingress использует правила следующего раунда. Два клиента проверяют первый раунд, журнал и откат. Сервер проверяет отказ другим целям']],
  ['sweeping advance (once per battle, per unit)', ['реализовано', 'В конце Fight подходящий отряд один раз за бой делает Normal Move или Fall Back в зависимости от Engagement Range. Два клиента проверяют оба переезда, журнал и отдельный откат перемещения и расхода']],
  ['relics of the matriarchs', ['реализовано', 'В начале раунда владелец выбирает до двух аур Triumph, при 1–6 ранах до одной, либо пропускает. Действуют эффекты движения, стрельбы, боя, Feel No Pain и двух Acts of Faith. Censer предлагает переброс штатного и принудительного Battle-shock, включая внешние кубы. При перебросе доступна подстановка Miracle Die']],
  ['censer of the sacred rose (aura)', ['реализовано', 'Выбираемая аура Triumph даёт союзному отряду в 6″ переброс штатной или принудительной проверки Battle-shock. Выбор владельца применяется и при внешних кубах']],
  ...['purity of execution', 'omni-scramblers'].map(rule => [rule, ['реализовано',
    'Выбор видимого врага в 18″ добавляет +3″ к обнаружению до конца Shooting по Appendix 01.02.02. Видимость подтверждает игрок. Проверены оба клиента, истечение, журнал и повтор после отката']]),
  ...['clever know-wotz', 'master of the forge', 'blessings of the omnissiah', 'gift of the iron wolf'].map(rule => [rule, ['реализовано',
    'Ремонт Vehicle выбирается в начале или конце движения носителя. Проверены дальность, лечение, лимит повторного выбора Gift of the Iron Wolf, совместное действие бонусов, два клиента, подсказки для внешних бросков и откат']]),
  ...['thunderous head-butt', 'hammer aflame'].map(rule => [rule, ['реализовано',
    'Радиальный выбор цели в Engagement Range при выборе отряда для Fight. Проверены таблицы смертельных ран, сохранение текущей активации, журнал и повтор после отката на двух клиентах']]),
  ['rapturous blows', ['реализовано', 'При выборе отряда для Fight можно сбросить отдельный Miracle Die. До конца фазы только ранящие атаки Palatine добавляют смертельные раны после обычного урона. Проверены встроенные и внешние кубы, согласование, журнал и повтор после отката']],
  ...['adaptive instincts (once per turn, per unit)', 'bladeguard (once per turn, per unit)'].map(rule => [rule, ['реализовано',
    'Режим доступен при выборе отряда для Fight или после объявления его целью вражеской атаки. Проверены встроенные кубы, защита до внешних бросков, уведомление, пропуск, оба клиента, журнал и откат']]),
  ['cold and calculating', ['реализовано', 'В объявлении атаки выбирается Lethal Hits для MONSTER или VEHICLE либо Sustained Hits 1 для прочих целей. Tactical Doctrine разрешает оба эффекта. Проверены встроенные кубы и подсказки с разделением целей при внешних кубах на двух клиентах']],
  ['moment shackle (once per battle, per army)', ['реализовано', 'Один раз за бой в начале фазы Trajann выбирает +3 атаки Watcher’s Axe или InSv 3+ до конца фазы. Оба режима проверены во встроенном расчёте и на двух клиентах при объявлении внешней атаки']],
  ['righteous fury (once per battle, per army)', ['реализовано', 'Один раз за бой Titus даёт отряду +1 Strength в ближнем бою и восстанавливает D3 или 2D3 при собственном убийстве. Проверены нативные и внешние атаки, выбор, журнал и откат']],
  ...['prescience (psychic level 2)', ...['force dome', 'might of heroes', 'thunderous force', 'engulfing fear', 'whispers of the shadow forest', 'shrouding',
    'storm caller', 'soul sight', 'murderous hurricane', "tempest's wrath"].map(rule => rule + ' (psychic level 1)')].map(rule => [rule, ['частично',
    'Психический бросок применяется один раз за фазу. На 1 отряд псайкера получает Battle-shock, эффект сохраняется. Проверены нативные бой, дальность, выбор цели или реакция на объявленную атаку']]),
  ...['whispers of the shadow forest', 'shrouding', 'storm caller'].map(rule => [rule + ' (psychic level 1)', ['реализовано',
    'Выбор после объявления отряда целью, до бросков. Психический бросок на 1 даёт своему отряду Battle-shock и сохраняет защиту до конца фазы. Проверены встроенные и внешние броски, пропуск, уведомление двух клиентов, журнал и откат']]),
  ['prescience (psychic level 2)', ['реализовано', 'В своей Movement отряд Tigurius может улучшить Save на 1 до начала своего следующего хода. Проверены Psychic Level 2, Battle-shock на 1, встроенный расчёт и подсказка на двух клиентах']],
  ['force dome (psychic level 1)', ['реализовано', 'В своей Movement отряд Librarian может получить InSv 4+ до начала своего следующего хода. Проверены Psychic Level, Battle-shock на 1, встроенный расчёт и подсказка на двух клиентах']],
  ['might of heroes (psychic level 1)', ['реализовано', 'В Fight психический бросок даёт +2 Strength атакам ближнего боя отряда. Проверены Battle-shock на 1, встроенный расчёт и подсказка на двух клиентах']],
  ['thunderous force (psychic level 1)', ['реализовано', 'В своей Shooting психический бросок увеличивает дальность оружия отряда на 6″. Проверены Battle-shock на 1, встроенная проверка дальности и подсказка на двух клиентах']],
  ['engulfing fear (psychic level 1)', ['реализовано', 'В своей Shooting Ezekiel выбирает врага в 12″ для Battle-shock с −1. Эффект сохраняется при Battle-shock самого Ezekiel на 1. Проверены радиальное меню, два клиента, журнал и повтор после отката']],
  ['murderous hurricane (psychic level 1)', ['реализовано', 'В своей Movement выбирает видимого врага в 12″, который теряет доступ к Snap shooting. Видимость подтверждает игрок. Проверены серверная блокировка и выбор на двух клиентах с повтором после отката']],
  ['soul sight (psychic level 1)', ['реализовано', 'В своей Shooting можно выбрать видимого врага. Дальнобойные атаки по нему получают Ignores Cover до конца фазы. Проверены дальность выбора по карточке, встроенный расчёт и подсказка на двух клиентах. Видимость подтверждает игрок']],
  ["tempest's wrath (psychic level 1)", ['реализовано', 'В своей Shooting выбирается видимый враг в 18″ от отряда Njal. Suppressed даёт −1 к Hit до начала следующего своего хода. Проверены область, срок, встроенный расчёт и подсказка на двух клиентах. Видимость подтверждает игрок']],
  ['grand master of the ravenwing', ['реализовано', 'Sammael выбирает локальную Doctrine для своего отряда в Command на поле и вне поля. Проверены замена армейской Doctrine, Mobile до гибели Sammael, журнал и откат']],
  ['lithe embarkation', ['реализовано', 'Пустой Ynnari Venom в конце Fight принимает до шести разрешённых моделей YNNARI INFANTRY целиком в 6″ и вне боя, включая высадку из этого Venom в том же ходу. Проверены сеть, журнал и откат']],
  ['mad dok', ['частично', 'В Command Grotsnik выбирает дружественный ORKS INFANTRY в 6″, лечит 3 раны или возвращает Character, когда у всех живых моделей полные раны']],
  ['push dat bit back in (once per battle, per unit)', ['реализовано', 'В Command Painboss расходует жетон Grot Orderly, чтобы вылечить 3 раны дружественному Beast Snagga в 6″. Проверены цель, лечение, снятие жетона, журнал и откат на двух клиентах']],
  ['aerialists', ['реализовано', 'Пустой Drukhari Venom в конце Fight принимает до шести моделей DRUKHARI INFANTRY без FLY целиком в 6″ и вне боя, включая отряды, высадившиеся из другого транспорта в том же ходу. Проверены сеть, журнал и откат']],
  ['singular purpose', ['реализовано', 'В начале первого раунда Norn Emissary и Norn Assimilator выбирают отдельные цели. Проверены импорт обеих карточек, перебросы Hit и Wound против выбранного отряда, OC 15 и Feel No Pain 5+ возле выбранной цели, включая выбор отряда в резерве, журнал и откат на двух клиентах']],
  ['miraculous saviour (once per battle, per army)', ['реализовано', 'В конце чужой Charge со второго раунда The Sanguinor выходит в Engagement Range выбранного отряда, завершившего чардж. Проверены ограничения, сохранение права движения, сетевые выбор, пропуск, журнал и откат']],
  ['master strategist', ['реализовано', 'Lion выбирает дополнительную локальную Doctrine в Command на поле и вне поля. Проверены одновременная армейская Doctrine, истечение в следующую Command, журнал и откат']],
  ['parasitic infection', ['реализовано', 'За каждую INFANTRY модель, уничтоженную Barbed ovipositor, появляется отдельный выбор D3 Ripper Swarms. Для внешнего боя игроки подтверждают оружие финальной атаки. Проверены расстановка AI, связность, исключение для Engagement Range отряда жертвы, оба клиента, журнал и повтор после отката']],
  ['warrior elite', ['реализовано', 'Kasrkin выбирает отдельный приказ для своего отряда в начале любой фазы один раз за раунд. Проверены совмещение с приказом офицера, истечение в свой Command, маркер для обоих игроков и откат в чужую фазу']],
  ['hammer blow', ['частично', 'После нативного Fight можно выбрать одного задетого Monster или Vehicle. Проверено состояние Suppressed до начала следующего хода владельца']],
  ['heroic fusillade', ['реализовано', 'После встроенной или внешней стрельбы Kelermorph выбирает задетый Infantry для Battle-shock. Проверены общий лимит для армии, пропуск без расхода, журнал и повтор выбора в двух клиентах']],
  ['unstable energies', ['реализовано', 'Общий бюджет Psychic Level за раунд для Kill Rig и Weirdboy. Нативно проверены расход Da Jump, общий лимит Beastscent и Warpath и восстановление бюджета в следующем раунде']],
  ['warpath (psychic level 1)', ['реализовано', 'При выборе в Fight Kill Rig получает Lethal Hits, Weirdboy даёт отряду переброс Wound 1. Оба варианта добавляют Psychic и сохраняют эффект при Battle-shock на 1. Проверены окно активации и общий лимит Unstable Energies']],
  ['veil of time (psychic level 1)', ['реализовано', 'При выборе Advance можно заменить выпавшее значение на 6. Исходный кубик и психический бросок видны в журнале, Battle-shock на 1 сохраняет эффект. Два клиента проверили повтор и повторное применение после отката']],
  ['da jump (psychic level 1, once per army, per battle round)', ['реализовано', 'Weirdboy уводит отряд в Strategic Reserves и даёт Deep Strike. Проверены лимит армии, общий бюджет, Battle-shock на 1, срок выставления, два клиента и повтор после отката']],
  ['beastscent (psychic level 1)', ['реализовано', 'При высадке из Kill Rig можно дать пассажирам +1 Wound против Monster или Vehicle до конца хода. Проверены выбор пассажиров, общий бюджет, Battle-shock носителя на 1 и истечение эффекта']],
  ['psychic barrier', ['реализовано', 'В начале чужой Shooting владелец решает, бросать ли D6. На 2+ его отряд получает InSv 4+ до конца фазы, на 1 получает D3 смертельных ран. Проверены оба клиента, внешняя подсказка, журнал и откат']],
  ['covert stealth team', ['реализовано', 'Несвязанные Gaunt’s Ghosts могут уйти в резерв после всех эффектов Fight, в конце чужого хода. Проверены обязательный Ingress следующей Movement, временный Deep Strike в первом раунде, два клиента, журнал и откат']],
  ['tunnelling horrors', ['реализовано', 'Несвязанные Ophydian Destroyers могут уйти в резерв после всех эффектов Fight, в конце чужого хода. Проверены обязательный Ingress следующей Movement со штатным Deep Strike, два клиента, журнал и откат']],
  ['airborne insertion', ['реализовано', 'При завершении чужой Movement радиальное меню Valkyrie открывает высадку нескольких пассажиров. Для стоящего транспорта доступны Tactical и Combat, после движения транспорта применяется Rapid. Проверены два клиента, движение после Tactical, Combat Hazard, журнал, откат и завершение фазы после пропуска']],
  ['deff from the shadows (first battle round onwards)', ['реализовано', 'В конце чужой Movement Snikrot может выйти из Strategic Reserves или пропустить. Проверены первый раунд, граница поля, зона противника, отсутствие платы CP, допустимый ход AI, два клиента, журнал и откат']],
  ['quickening (psychic level 1)', ['реализовано', 'В своей Command радиальный бросок добавляет Assault Doctrine к действующим доктринам. Проверены Battle-shock на 1, окончание в следующей Command, журнал и повтор после отката на двух клиентах']],
  ['transfixing gaze (psychic level 2)', ['реализовано', 'В начале чужой Movement уведомление предлагает радиальный выбор или пропуск. Проверены Battle-shock источника на 1, обязательный Leadership для Fall Back противника из 6″, журнал и пропуск после отката на двух клиентах']],
  ['daemonic patrons', ['реализовано', 'Flawless Blades выбирают способность в радиальном меню или при объявлении атаки с любым способом расчёта. Выбор даёт Critical Wound 3+ до конца Fight. Если атаки отряда никого не уничтожили, в конце Fight открывается выбор потери. Проверены перенос выбора с карты в расчёт и оценка риска потери AI']],
  ['exploding horrors', ['реализовано', 'Выбор в Fight фиксирует текущую активацию и предлагает врага в Engagement Range и живых Brimstone Horrors. За каждую выбранную модель на 4+ применяются гибель и одна смертельная рана. Проверены два клиента, журнал и повтор с другой моделью после отката']],
  ['ammo runts (once per battle, per unit)', ['реализовано', 'Boyz и Nobz выбирают +1 к Hit при нативной стрельбе или объявлении внешней атаки. Жетон снимается при расходе. Проверены сеть, журнал и повтор после отката']],
  ['biological warfare', ['реализовано', 'В Fight один раз за бой применяется +3 Attacks и Damage к Injector goad Biophagus. Проверены встроенное применение и совместное объявление с Alchemicus Familiar до внешних бросков, журнал, откат и повтор на двух клиентах']],
  ['alchemicus familiar', ['реализовано', 'Экипированный носитель даёт отряду +1 к Wound против INFANTRY один раз за бой. Проверены экипировка, встроенная атака, предварительный расход перед внешними бросками и совместимость с Biological Warfare. Два клиента подтвердили журнал, откат и повтор']],
  ['banner of macragge', ['реализовано', 'Chapter Ancient закрепляет контролируемую цель в конце Movement. При выборе Fight доступно +1 A и S один раз за армию. Проверены встроенные атаки, подтверждение внешних бросков на двух клиентах, журнал и повтор после отката']],
  ['fiery conviction', ['реализовано', 'В начале Command Junith меняет Miracle Die или успешный Leadership на 1 CP. Проверены обе ветки, лимит CP и закрытие окна после провала. Два клиента подтвердили выбор куба, журнал и восстановление CP и куба после отката']],
  ['litany of deeds', ['реализовано', 'Miracle Die за гибель в 12″ от живой Imagifier ждёт решения вне пула. Проверены дальность, выбор владельца в чужой ход, переброс, сохранение исходного кубика после отката и журнал на двух клиентах']],
  ['recount the deeds of the saints', ['реализовано', 'Возглавляемый отряд с живой Dolan получает Miracle Die за уничтоженного врага. При гибели Dolan добавляются D3 Miracle Dice. Проверены убийства при встроенных и внешних кубах и отсутствие награды после потери Dolan']],
  ['righteous repugnance', ['реализовано', 'При выборе Morvenn для атаки можно потратить Miracle Die и дать +3 A Fidelis или Lance of Illumination. Её собственное уничтожение отряда даёт новый Miracle Die. Проверены встроенные броски, Overwatch и внешний расход до бросков с журналом и откатом на двух клиентах']],
  ['unleash wrath', ['реализовано', 'В конце чужой Movement Defiler выбирает отряд, выставленный в этой фазе в пределах 12″ в момент выставления, и стреляет либо объявляет чардж без Charge bonus. Проверены предложение обоим игрокам, единственная цель, журнал, откат и действия AI. Старые снимки используют доступную в них позицию']],
  ['primarch of the first legion', ['реализовано', 'В начале Command можно выбрать до двух разных способностей. Проверены область и срок обеих аур, их подсказки на двух клиентах при внешних бросках, уход Lion в Strategic Reserves и первый Ingress с журналом и откатом']],
  ['mist-wreathed shadow realms', ['реализовано', 'Если Lion вне боя, после выбора режима он уходит в Strategic Reserves в свою Command и возвращается в ближайшую свою Movement, включая первый раунд. Два клиента проверяют выбор, уход, Ingress, журнал и откат']],
  ['martial exemplar', ['реализовано', 'Дружественные отряды Dark Angels в 6″ перебрасывают единицы Hit и Wound в нативном melee. Проверены ключевое слово составного отряда, срок и подсказка на двух клиентах для внешних бросков']],
  ['no hiding from the watchers', ['реализовано', 'Дружественные отряды Dark Angels в 6″ получают Feel No Pain 5+ от Psychic и смертельных ран. Проверены область, вид урона и срок, оба клиента видят эффект при объявлении атаки']],
  ['titanic strides', ['реализовано', 'Normal, Advance и Fall Back проходят через террейн и не-TITANIC модели. При пересечении секции выше 4″ сервер один раз бросает D6, на 1 устанавливает Battle-shocked. Два клиента подтвердили бросок, журнал и повтор после отката']],
  ['super-heavy war engine', ['реализовано', 'Normal, Advance и Fall Back проходят через террейн и не-TITANIC модели. При пересечении секции выше 4″ сервер один раз бросает D6, на 1 устанавливает Battle-shocked. Два клиента подтвердили бросок, журнал и повтор после отката']],
  ['titanic agility', ['реализовано', 'Normal, Advance и Fall Back проходят через террейн и модели, включая TITANIC, с проверкой конечной позиции. Проход через высокий террейн не требует броска. Модель синхронизируется в двух клиентах после хода, отката и повторного хода']],
  ['fire riders', ['реализовано', 'Прикреплённый Invocatus даёт Deep Strike и проход через модели и террейн в Normal, Advance, Fall Back и Charge. При Fall Back автоматически проходит Desperate Escape. Проверены движения, запрет окончания Fall Back в бою, гибель Bodyguard и снятие эффекта при гибели лидера']],
  ...fightOpeningMoraleRules.filter(rule => !['Terrifying Assault', 'Unrestrained Terror'].includes(rule.name)).map(rule => [proximityMoveRuleKey(rule.name), ['частично',
    'При открытии Fight радиальное меню учитывает сторону, область, выбор цели или группу и проверку Leadership с поправкой из карточки. Порядок одновременных правил выбирают игроки']]),
  ...['Bloodied Terror', 'Cosmic Horror', 'Disease of Mirth', 'Horrifying Beauty', 'Righteous Denunciation', 'Terrifying Monstrosity', 'Voices in the Code', 'It Itches!']
    .map(name => [proximityMoveRuleKey(name), ['реализовано',
      'В начале Fight сервер проверяет дальность, выбранную цель или всю группу, исключения и поправку по карточке. Два клиента проверяют внешний бросок владельца цели, журнал, откат и повтор']]),
  ['tormentors', ['реализовано', 'В начале Fight один Battle-shock на врага в общей зоне Engagement Range. У Drukhari провал приносит Pain token и открывает +1 к Hit в melee, у Ynnari только проверка. Два клиента проверяют встроенные кубы, Miracle Die, переброс и очередь из двух внешних тестов с откатом']],
  ...phaseAreaDamageRules.filter(rule => rule.name !== 'Host of Plagues').map(rule => [proximityMoveRuleKey(rule.name), ['реализовано',
    'Сервер проверяет область, бросок, распределение урона и Battle-shock по карточке. Активный игрок задаёт порядок одновременно срабатывающих эффектов этой группы в подтверждении конца фазы. Два клиента проверяют расчёт, журнал и откат']]),
  ['gravitic pulse', ['реализовано', 'Obelisk выбирает видимую цель в 18″ в начале чужого Movement. Move и броски Advance/Charge сокращаются. Для FLY проверяется завершение движения, включая Ingress. Два клиента проверяют выбор, бросок, журнал и откат. Видимость подтверждает игрок']],
  ['boon of death', ['реализовано', 'При объявлении рукопашной атаки Mortarion выбирает затронутый отряд Death Guard в 6″ или пропускает эффект. Сервер проверяет общий расход Lord of the Death Guard и сохранение модели до активации отряда на 2+ при встроенном и внешнем расчёте атаки']],
  ['inflamed reprisal', ['реализовано', 'При объявлении вражеской стрельбы Mortarion выбирает защитника Death Guard в 6″. После атаки выжившие могут стрелять только в первоначального стрелка с ухудшением BS. Для встроенного и внешнего расчёта проверены два клиента, журнал, откат и повторный выбор']],
  ...timedEnemyMarkRules.filter(rule => rule.rule !== 'Horrible Fascination' && !['gravitic', 'weaponSkill', 'highMarshal', 'sacrifice', 'detonation', 'attackPenalty',
    'relentlessCarnage', 'ensnared', 'detection'].includes(rule.effect))
    .map(rule => [rule.rule.toLowerCase().replace(/[’‘]/g, "'"), ['Guide', 'Doom', 'Misfortune', 'Judged for Execution',
      'Nurgle’s Rot', 'Hypnotic Gaze', 'Glovodan Psyber-eagle'].includes(rule.rule) ? ['реализовано',
      'Проверены выбор цели на двух клиентах, условия и срок в нативном бою, журнал и откат. Видимость подтверждает игрок, когда требуется по карточке'] : ['частично',
      'Выбор в радиальном меню, условия и сроки на сервере. Эффект подключён к нативной атаке. Для правил с видимостью её подтверждает игрок']]),
  ['inflamed infections', ['реализовано', 'В начале Fight Plague Surgeon отмечает врага в своей зоне Engagement Range. Его атаки по этой цели критически попадают на 5+, или на 4+ ниже половины численности цели. Проверены порог во встроенном бою, подсказка на двух клиентах, журнал и откат']],
  ['signum array', ['реализовано', 'Выбор видимого врага в 18″ лишает его Benefit of Cover до конца Shooting по Appendix 01.02.02. Проверены подтверждение видимости, встроенные атаки, внешняя подсказка, журнал и повтор после отката']],
  ['daring recon', ['реализовано', 'В начале Shooting Scout Sentinels выбирает видимого врага в 18″. ASTRA MILITARUM перебрасывают Hit 1 по цели до конца фазы. Проверены внешняя подсказка на двух клиентах, журнал и откат']],
  ['spirit thief', ['реализовано', 'В начале Shooting Lord Discordant выбирает видимый вражеский VEHICLE. HERETIC ASTARTES перебрасывают Wound 1 по цели до конца фазы. Проверены внешняя подсказка на двух клиентах, журнал и откат']],
  ['marked by fate', ['реализовано', 'В начале Shooting Sorcerer выбирает видимого врага. Его отряд получает +1 к Hit по цели до конца фазы. Проверены внешняя подсказка на двух клиентах, журнал и откат']],
  ['blight bombardment', ['реализовано', 'В начале Shooting Lord of Virulence выбирает видимого врага в 30″. Стрельба DEATH GUARD перебрасывает Hit 1, а Blast получает полный переброс Hit. Проверены цель, подсказка обоим клиентам, журнал и откат']],
  ['forgefather', ['реализовано', 'В Shooting Vulkan выбирает видимую цель в 24″. Melta и Torrent ADEPTUS ASTARTES получают +2 Strength по ней до конца фазы. Проверены выбор, подсказка обоим клиентам, журнал и откат']],
  ['overlapping destruction', ['реализовано', 'В Shooting Eradicators выбирают цель своих Heavy Bolter. Эти атаки получают Blast 1 по выбранной цели. Проверены выбор, подсказка обоим клиентам, журнал и откат']],
  ['divinator-class auspexes (once per phase, per unit)', ['реализовано', 'После объявления дружественного ADEPTUS ASTARTES для стрельбы Incursors выбирают видимого врага в 18″. По нему можно перебросить Hit 1 при стрельбе до конца фазы. Проверены другой выбранный стрелок, окно до выбора целей, внешний бой, два клиента, журнал и откат']],
  ['catechism of fire', ['реализовано', 'При выборе отряда Chaplain on Bike для стрельбы можно подтвердить видимого врага. Дальнобойные атаки этого отряда по выбранной цели получают Devastating Wounds. Проверены окно до выбора целей, внешний бой, два клиента, журнал и откат']],
  ['special-issue optics and ammunition', ['реализовано', 'При выборе Eliminators для стрельбы доступны Ignores Cover или +6″ к обнаружению выбранного противника в 24″ до завершения стрельбы. Проверены взаимоисключающие режимы, встроенная и внешняя атака, два клиента, журнал и откат']],
  ['pulsa rokkit (once per battle, per unit)', ['реализовано', 'При выборе оснащённых Tankbustas для стрельбы можно выбрать MONSTER или VEHICLE в 24″. Атаки по цели получают +1 AP и Lethal Hits. Проверены лимит за бой, встроенная и внешняя атака, два клиента, журнал и откат']],
  ['tectonic reverberations', ['реализовано', 'В Movement выбирается видимый враг в 18″. Pinned даёт −2″ Move и −2 к Charge до следующей Movement владельца. Pinned не складывается и отключается под Elemental Ensnarement. Проверены оба клиента, срок, журнал и откат']],
  ['symphony of pain', ['реализовано', 'В конце Movement выбирается Battle-shocked враг в 12″. SLAANESH LEGIONES DAEMONICA перебрасывают Hit и Wound по нему до конца хода. Проверены срок и принадлежность, сетевой выбор, журнал и откат']],
  ['blood throne', ['реализовано', 'В начале Fight выбирается видимый враг в 18″. Атаки KHORNE LEGIONES DAEMONICA получают +1 к Strength и Damage и улучшенный AP до конца фазы. Проверены внешняя подсказка, оба клиента, журнал и повтор после отката']],
  ['virulent blessing', ['реализовано', 'В начале Fight можно выбрать видимого врага в 24″. Атаки NURGLE LEGIONES DAEMONICA получают +1 к Damage по цели до конца фазы. Проверены оба клиента, подсказка, журнал и повтор после отката']],
  ['herald of ynnead', ['реализовано', 'В начале Fight выбирается враг в Engagement Range Yvraine. AELDARI перебрасывают Wound 1 по цели до конца фазы. Проверены область эффекта, оба клиента, подсказка, журнал и повтор после отката']],
  ['the eternal dance', ['реализовано', 'В начале Fight выбирается враг в 6″. SLAANESH LEGIONES DAEMONICA получают +1 к Wound в melee по цели, а цель получает −1 к Wound своих атак melee. Проверены обе стороны эффекта, оба клиента и откат']],
  ['mischief and confusion', ['реализовано', 'В начале чужой Shooting выбирается видимая цель в 12″. На D6 2–5 она получает −1 к Hit, на 6 её встроенная и внешняя стрельба запрещены. Проверены оба клиента, журнал и повтор после отката']],
  ['enrage machine spirits', ['реализовано', 'В конце своей Movement Warpsmith выбирает врага VEHICLE в 12″ для обязательного Battle-shock. Проверены ограничения цели, внешние кубы владельца цели, журнал и откат на двух клиентах']],
  ['paroxysm', ['реализовано', 'В начале Fight игрок выбирает видимую цель в 12″. Проверены D3 смертельных ран источнику на 1, уменьшение числа атак цели на 2+, срок до конца фазы, журнал и откат на двух клиентах']],
  ['self-destruction', ['реализовано', 'В начале Fight игрок выбирает жертвуемого Scarab и врага в зоне боя именно этой модели. Действуют +1 против VEHICLE и таблица смертельных ран. Проверены два клиента, журнал и откат жертвы']],
  ['high marshal', ['реализовано', 'В начале Fight Helbrecht может выбрать одного врага, связанного с его отрядом. Проверены таблица смертельных ран, выбор на двух клиентах, журнал и откат']],
  ['dataspike', ['реализовано', 'В начале Fight выбирается связанный с отрядом VEHICLE. На 4+ применяются D6 смертельных ран и штраф к WS до конца фазы. Проверены нативная атака, выбор на двух клиентах, журнал и откат']],
  ['malign sacrifice', ['реализовано', 'В начале Fight Dark Apostle выбирает Dark Disciple и связанного с отрядом врага. Проверены таблица смертельных ран, гибель Disciple, журнал и откат на двух клиентах']],
  ['accelerator mandible', ['реализовано', 'Оснащённая модель выбирает CANOPTEK в 3″ от своего отряда. Проверены импорт снаряжения, улучшение WS, подсказка для внешних кубов, журнал и откат']],
  ['dance of death', ['реализовано', 'В начале Fight выбирается один из трёх режимов. Проверены обязательный выбор, срок, подсказки для внешних кубов, журнал и откат']],
  ...huntedUnitRules.map(rule => [proximityMoveRuleKey(rule.rule), ['реализовано',
    rule.effect === 'ignoreHitModifiers' ? 'В начале первого раунда выбирается вражеский CHARACTER, MONSTER или VEHICLE либо пропуск. Против цели встроенные атаки сохраняют положительные и игнорируют штрафы BS, WS и Hit. Проверены внешняя подсказка, два клиента, журнал и откат' :
      'Выбор в начале боя работает для моделей и целей в резерве. Проверены область эффекта, варианты переназначения после уничтожения, выбор в двух клиентах, журнал и откат Sword of the Throne']]),
  ...shootingReactionMoves.map(move => [move.name.normalize('NFKC').replace(/[‐‑–—]/g, '-').toLowerCase(), ['реализовано',
    'После нативной стрельбы или согласованной записи внешних кубов проверяются триггер карточки, D6 с поправкой, ближайшая цель и маршрут Surge. Все варианты проверены сервером, Blistering Assault также в двух клиентах с откатом']]),
  ...afterShootingMoves.map(move => [move.name.toLowerCase(), ['реализовано',
    'После своей нативной стрельбы или согласованной записи внешних кубов доступно радиальное перемещение с проверкой дистанции, режима и ограничения на чардж из карточки. Все варианты проверены сервером, Ride the Thermals и внешние кубы также в двух клиентах с откатом']]),
  ['forwards, for blood!', ['реализовано', 'При живом прикреплённом лидере доступны опциональные перебросы Advance и D6 для Blood Surge. Проверены обе команды, запрет повторного переброса и возможность повторить Blood Surge в двух клиентах после внешнего результата, записи в журнал и отката']],
  ['diseased influence', ['реализовано', 'Свободный от боя отряд Death Guard в 6″ от Mortarion может сделать Normal до 5″ после Normal, Advance или Fall Back врага в 8″. Проверены реактивный Normal в Shooting, выбор отряда, маршрут на двух клиентах, повтор после отката и общий лимит Lord of the Death Guard']],
  ['exploit their cowardice', ['реализовано', 'После Fall Back ранее связанного противника в его Movement, даже если он ушёл дальше 8″, свободный от боя отряд может сделать Normal до 6″. Проверены сетевое уведомление, меню, движение, журнал, откат и пропуск']],
  ['unstable payload', ['реализовано', 'Cyclops взрывается на 4+ при обычном Deadly Demise. Проверены дальность, бросок и порог в журнале и откат на двух клиентах']],
  ['armour obliteration', ['реализовано', 'Уничтожение модели Quake cannon меняет порог её Deadly Demise на 3+. Проверены встроенная атака, выбор оружия при внешнем результате, цепной взрыв, оба клиента и откат']],
  ['devastating refrain', ['реализовано', 'Попадания Exorcist оружием Indirect Fire вызывают Battle-shock у выжившего отряда. Уничтоженные этим оружием модели разыгрывают Deadly Demise на 5+. Проверены встроенная и внешняя запись, журнал, оба клиента и откат']],
  ['demolition charges', ['реализовано', 'При движении Cyclops или врага выбирается одна цель в 3″. Источник уничтожается, обычный Deadly Demise заменяется D6 с D3 или D6 смертельных ран. Два клиента проверили выбор, журнал, откат и повтор']],
  ['waaagh!', ['реализовано', 'War Cry один раз за бой в начале Command любого игрока даёт riled up до конца следующего хода. Waaagh! разрешает переброс Advance даже без riled up. Riled up даёт Assault, 5+ InSv и чардж после начатого в этом состоянии Advance. Проверены уведомление, повтор и откат']],
  ['blessings of khorne', ['реализовано', 'Army Faction WORLD EATERS выбирает пары или тройки и до двух благословений на раунд. Сервер применяет Charge, Pile-in, Consolidation, попадания и Total Carnage по Core 05.04.05. Внешний бой показывает бонусы против подходящих целей. Два клиента проверяют выбор, удержание погибшей модели, удаление, журнал и откат']],
  ['reborn in blood', ['реализовано', 'Вместо Blessings владелец тратит три шестёрки и возвращает Angron в резерв с 8 ранами. Deep Strike обязателен в следующей своей Movement. Проверены обе стороны, журнал и откат с восстановлением кубов на двух клиентах']],
  ['idol of blessed blood', ['реализовано', 'Живой Khorne Lord of Skulls на поле даёт дополнительный D6 в начале раунда. Серверная проверка']],
  ['icon of khorne', ['реализовано', 'При выбранном снаряжении встроенная атака или утверждённый внешний результат приносит Bloodshed после удаления последней модели врага. Следующий бросок Blessings тратит накопленные очки на дополнительные D6. Два клиента проверяют ожидание удержанной модели, журнал и откат']],
  ['dark pacts', ['реализовано', 'Перед нативными и внешними атаками в Shooting, Fight, Fire Overwatch и реактивной стрельбе игрок проходит Leadership и распределяет смертельные раны до выбора эффекта. Отдельная активация разрешает новый пакт, сохраняя предыдущие эффекты. Проверены ограничения фракции, Guns Blazing, Fight on Death, Chaos Icon, повтор и откат']],
  ['guns blazing', ['реализовано', 'После стрельбы врага по HERETIC ASTARTES в 3″ Cypher выбирает ответную стрельбу только по атакующему. Сеть проверяет Dark Pacts, повтор и откат. Сервер проверяет реакцию на промах и лимит на ход']],
  ['one-man army', ['реализовано', 'После стрельбы врага по REGIMENT в 3″ Sly Marbo выбирает ответную стрельбу только по атакующему. Сервер проверяет цель, применение и лимит на ход']],
  ['multi-threat eliminator', ['реализовано', 'После стрельбы врага по NECRONS в 3″ можно выбрать одного подходящего Hexmark Destroyer для стрельбы по атакующему. Сервер проверяет общий лимит один Hexmark на ход']],
  ['final duty', ['реализовано', 'Если Fire Coordinator ещё на поле при гибели Gunner, на D6 3+ Gunner стреляет до удаления. Сервер учитывает порядок потерь и гибель вне атаки. Два клиента проверяют стрельбу в Fight, возобновление приостановленного перехода фазы и откат']],
  ['chaos icon', ['реализовано', 'Живой носитель позволяет принять или перебросить весь тест Leadership для Dark Pacts. Проверены импорт всех пяти карточек, штатный Iconarch без отдельной строки экипировки, гибель носителя и решение в двух клиентах на встроенных и внешних кубах с откатом']],
  ['dark ascension', ['реализовано', 'Helbrute в 6″ даёт оба режима Dark Pacts. Проверены встроенная атака, подсказки обеим сторонам при внешних кубах, журнал и повтор после отката']],
  ['dark destiny', ['реализовано', 'Dark Pacts добавляет CP Abaddon после успешного результата 7+ с обычным лимитом. Серверная проверка']],
  ['doctrina imperatives', ['реализовано', 'Выбор Protector или Conqueror в начале раунда заканчивается с раундом. Нативная атака применяет Heavy, Assault, BS, WS, улучшение AP и защиту от удара при поддержке Battleline. Проверены стрельба, ближний бой, оба клиента, повтор и откат']],
  ['combat doctrines', ['реализовано', 'В начале своего Command игрок выбирает доктрину один раз за бой, до начала следующего своего Command. Проверены Assault для чарджа после Advance, Devastator для стрельбы после Advance и Tactical для стрельбы и чарджа после Fall Back. Проверены переключение локальной доктрины, сеть, повтор и откат']],
  ['strategic acumen', ['реализовано', 'Радиальный выбор локальной Doctrine в Command замещает армейскую до следующего Command. Проверены передача Lieutenant, варианты Watch Master в Imperial Agents и Deathwatch, загрузка старой партии, журнал и откат']],
  ['demi-company commander (once per turn, per unit)', ['реализовано', 'Только Strategic Acumen от дружественного CAPTAIN открывает копирование доктрины один раз за ход. Проверены лейтенанты на карте и в резерве, уведомление обоим игрокам, пропуск, журнал и повтор после отката']],
  ['master tactician', ['реализовано', 'Calgar заменяет Doctrine у видимого союзного отряда в 9″. Проверены радиальный выбор, дальность, журнал и повтор после отката']],
  ['author of the codex', ['реализовано', 'Guilliman добавляет Doctrine видимому союзному отряду в 12″. Проверены накопление режимов, радиальный выбор, журнал и повтор после отката']],
  ['battle focus', ['реализовано', 'Пул по размеру боя обновляется на раунд. Шесть Agile Manoeuvres проверяют условия, лимиты, стоимость и длительность. Flitting Shadows защищает цель, включая выставление через Rapid Ingress. Проверены сеть, повтор и откат Fade Back']],
  ['fleet of foot', ['реализовано', 'Guardian Defenders могут выбрать Fade Back бесплатно даже без пула Battle Focus и независимо от армейского лимита. Проверены доступность и расход у Guardian Defenders и Dire Avengers']],
  ['superlative strategist', ['реализовано', 'Ведущий Autarch может перебросить Advance и бросок дистанции Agile Manoeuvre. Сервер проверяет, что Autarch ведёт отряд. Два клиента проверили Fade Back в чужой ход, журнал, откат и повтор']],
  ['indomitable strength of will', ['реализовано', 'Ведущий Wayleaper возвращает потраченный на Agile Manoeuvre жетон по D6 на 3+. Проверены условия лидера, автоматический бросок при Fade Back в чужой ход, оба клиента, повтор и откат']],
  ['cabal of sorcerers', ['реализовано', 'Четыре ритуала и усиленные результаты, 2D6, Channel the Warp и риск смертельных ран. Проверены ограничение Lone Operative для Doombolt, выбор видимой цели, два клиента, журнал и откат. Видимость подтверждает игрок']],
  ['harbingers of dread', ['реализовано', 'Army Faction CHAOS KNIGHTS выбирает Dread в раундах 1, 3 и 5 либо бросает 2D6. Проверены Leadership, обязательные тесты, Delirium и радиусы Dominion. Doom, Darkness и ауры War Dog учитываются в бою и отображаются при внешних бросках. Два клиента проверяют выбор, последствия и откат']],
  ['close-range killers', ['реализовано', 'Аура Knight Ruinator улучшает AP оружия War Dog против ближайшей допустимой цели в бою. Dominion расширяет ауру до 12″. Для более далёкой цели прямой стрельбы видимость ближних кандидатов подтверждают игроки. Проверены встроенный расчёт, внешнее объявление, журнал и откат']],
  ['dread dominion', ['реализовано', 'War Dog получает +1 к OC и улучшение Leadership в ауре 9″ или 12″ при Dominion. Проверены контроль цели и значение Leadership для теста Battle-shock внутри ауры и за пределами обычного радиуса']],
  ['the shadow of chaos', ['реализовано', 'Выбор LEGIONES DAEMONICA как Army Faction включает Shadow в смешанном ростере. Контроль маркеров фиксирует области до конца фазы, Greater Daemons расширяют Daemonic Terror в 6″. Проверены Command, принудительная проверка, переброс Skull Altar, исцеление либо возвращение Battleline за исключением Character, журнал и откат']],
  ["martial ka'tah", ['реализовано', 'Шесть радиальных стоек и шесть эффектов Shield Host. Проверены выбор цели и журнал Rendax, Kaptaris, Dacatarai, Conversai, дальность Salvus и маршруты Calistus для Normal, Advance и Fall Back. Выбор Calistus, маршрут и откат проверены на карте']],
  ['thrill seekers', ['реализовано', 'Стрельба и чардж после Advance/Fall Back при Army Faction Emperor’s Children исключают исходных противников и цели других отрядов. Согласованные внешние залпы заполняют ту же историю целей. Проверены обе формы стрельбы в общей партии']],
  ['assault ramp', ['реализовано', 'Вариант 18.06 отдельным режимом после завершения Normal move и вариант Rapid с разрешением чарджа. Проверены ограничения, журнал, повтор и откат']],
  ['assault vehicle', ['реализовано', 'Shock Disembark после завершённого Advance, для Chaos Rhino вариант Rapid. Проверены запрет чарджа, серверное состояние, журнал и откат']],
  ['flip belt', ['реализовано', 'Высота не расходует дистанцию Normal, Advance, Fall Back и Charge носителя, включая реактивные Normal вне Movement. Проверены размещение на площадке и граница дистанции для Normal, Fall Back, Charge и Fade Back']],
  ["master of ka'tahs (once per battle round, per unit)", ['реализовано', 'Радиальное восстановление готовности раз за раунд с сохранением уже действующей стойки. Проверены серверный лимит и сетевой откат']],
  ['helix gauntlet', ['реализовано', 'В Command используется экипировка живого носителя. Раны восстанавливаются перед возвратом моделей. Проверены импорт, два клиента и откат']],
  ['self repair', ['реализовано', 'В начале своего Command повреждённый Rhino автоматически восстанавливает одну рану. Серверная проверка']],
  ['self-repair', ['реализовано', 'Rhino Primaris автоматически восстанавливает одну рану в свой Command, в том числе в резерве. Проверен запрет повторного лечения через меню']],
  ['voice of new truths', ['реализовано', 'В свой Command одна цель в 18″ с общим лимитом на армию. Два клиента проверили выбор, проверку Battle-shock, журнал и откат']],
  ['drone harassment tactics', ['реализовано', 'В конце своего Movement игрок выбирает цель в 12″. Переход закрыт до обязательной проверки Battle-shock. Два клиента проверяют радиальный выбор, ввод кубов владельцем цели, журнал и повтор после отката']],
  ['nuncio-acquila', ['реализовано', 'В начале любого Command носитель выбирает маркер в 6″ и проверяет врагов у него, исключая MONSTER и VEHICLE. Проверены экипировка, одноразовый лимит, запрет повторного выбора маркера в тот же ход, два клиента, журнал и откат']],
  ['canticles of the omnissiah', ['реализовано', 'Выбор режима и цели в начале Command с окончанием в следующей Command. Проверены переброс Hit по выбранной цели, Stealth, OC, Battleline, прибавка к Battle-shock и обычному Leadership, включая Gift of Chaos. Два клиента подтвердили цель, журнал, откат и повтор']],
  ['invocation of machine vengeance (aura)', ['реализовано', 'Выбор отряда противника и переброс Hit у нативных атак Adeptus Mechanicus по этой цели. Два клиента, журнал и откат выбора']],
  ['mantra of discipline', ['реализовано', 'Cawl получает BATTLELINE, союзники ADEPTUS MECHANICUS в 6″ получают +1 OC и +1 к Battle-shock и Leadership. Проверены дальность, контроль цели на двух клиентах, боевой раунд, журнал, откат и влияние на тесты']],
  ['warmaster', ['реализовано', 'В Command выбор режима Абаддона. Paragon и Mark действуют во встроенном бою и видны обоим игрокам при внешней записи. Lord of the Traitor Legions поддерживает Dark Pacts, штатный и принудительный Battle-shock и отдельный Leadership. Два клиента проверили окно Leadership до урона Gift of Chaos и повтор после отката']],
  ['temple relics', ['реализовано', 'Grimaldus выбирает реликвию в начале Command при живом Cenobyte, в том числе в резерве или транспорте. Действуют бонусы к Advance, Charge, Toughness и AP. Проверены срок после выхода на карту, журнал и откат на двух клиентах']],
  ['triarch abilities', ['реализовано', 'Выбор до начала следующего раунда, в том числе в чужую Command. Для NECRONS в 6″ от Szarekh проверены исключение Monster, движение, перебросы атак, сила ближнего боя и бесплатный переброс чарджа. Два клиента подтвердили радиальное меню, журнал и повтор после отката']],
  ['shadow form abilities', ['реализовано', 'В начале раунда выбирается одна из трёх форм. Pall of Despair проверяет Battle-shock и восстановление ран, Shadow Lord даёт переброс Hit 1. Wreathed in Shadows ограничивает выбор цели в 18″ и при встроенной, и при внешней стрельбе. Два клиента подтвердили доступность цели для ближнего стрелка и запрет для дальнего']],
  ['pall of despair (aura, psychic)', ['реализовано', 'Ослабленный враг в 9″ проходит обязательную проверку в своём Command. Провал штатной или принудительной проверки лечит Be’lakor. Проверены внешние кубы, журнал, откат и отсутствие лечения после успешного броска']],
  ['wrathful presence', ['реализовано', 'В начале раунда Angron выбирает один из трёх режимов. Проверены переброс до шести кубов Blessings, Leadership перед Fall Back и переброс Hit 1 и Wound 1 для ближнего боя WORLD EATERS. Подсказка ауры проверена на двух клиентах']],
  ['overwhelmlng wrath (aura)', ['реализовано', 'Fall Back врага в 6″ вызывает Leadership test в Movement и при выборе специальных отступлений, включая конец Fight. Провал закрывает перемещение. Проверены журнал и откат в двух клиентах']],
  ['unearthly power', ['реализовано', 'В начале раунда выбирается один из трёх режимов. Проверены +2″ Move от Time Flux и −1 к Damage не-Psychic атак от Impossible Form. Treason позволяет выбрать цель в начале вражеской Shooting и применяет Hazardous даже при промахе. Оба клиента подтвердили число оружий при внешних кубах, журнал, откат и повтор']],
  ['time flux (aura, psychic)', ['реализовано', 'Magnus выбирает режим в радиальном меню в начале раунда. Через сетевое состояние проверены +2″ к Move для дружественных Thousand Sons в 6″, исключения по дистанции и ключевому слову, истечение в следующем раунде, журнал и повтор после отката']],
  ['treason of tzeentch (psychic)', ['реализовано', 'Выбор цели в 24″ в начале чужой Shooting, Hazardous на её дальнем оружии до конца фазы. Два клиента проверили уведомление, журнал и откат. Сервер проверил Hazardous у Vehicle']],
  ['hero of hades hive', ['реализовано', 'Decisive Command расширяет дальность и распространяет первый приказ. Inspiring Hero даёт переброс штатного и принудительного Battle-shock и отдельного Leadership. Проверены продолжение обычного и реактивного Fall Back после выбора. Counterstrategist открывает три действия в конце чужой Movement']],
  ['decisive command', ['реализовано', 'Первый приказ выбирает цель в 12″ и распространяется на подходящие отряды в 6″ от неё, если в эту Command ещё не отдавались приказы. Проверены сеть, журнал и повтор после отката']],
  ['counterstrategist', ['реализовано', 'В конце чужой Movement выбор врага, видимого Regiment и действия. Движение D6″, огонь по выбранной цели на 6 или чардж без Charge bonus. Два клиента проверили уведомление, радиальное меню, движение и откат, сервер проверил три действия']],
  ['code chivalric', ['реализовано', 'При Army Faction IMPERIAL KNIGHTS сервер проверяет выбор или бросок за Deed и Quality и начисляет CP за Honoured. Valour даёт по одному перебросу Hit и Wound на модель за активацию. Проверены Challenge, Legacy, Tally с вернувшимися отрядами, журнал и откат']],
  ['cult ambush', ['реализовано', 'Resurgence по размеру боя, восстановление новой копии, 32-мм маркер, снятие врагом и высадка. Сервер проверяет полное перекрытие поля по геометрии оснований. Два клиента проверяют свободное поле, узкий просвет с выбором найденной позиции, возврат без маркера, журнал и откат']],
  ...['teleport homer', 'teleport homer (once per battle, per unit)'].map(name => [name, ['реализовано',
    'Предбоевой маркер, снятие при приближении в 1″, бесплатный Rapid Ingress и проверка диапазонов. Два клиента проверили карту, журнал и откат']]),
  ['lord of the planet of the sorcerers', ['реализовано', 'Magnus может попытаться провести два разных ритуала с +2 к Psychic test. Серверная проверка']],
  ['arch-sorcerer of tzeentch', ['реализовано', 'Ahriman получает +1 к Psychic test при попытке проведения ритуала. Проверены сервер и сеть']],
  ['spirit snare', ['реализовано', 'Гибель дружественного THOUSAND SONS PSYKER с Cabal of Sorcerers предлагает выбрать Daemon Prince в 9″. Выбранный Prince получает суммарно до +2 к ритуалам на остаток боя. Оба клиента видят окно, журнал и выбор другого Prince после отката']],
  ['power from pain', ['реализовано', 'Army Faction DRUKHARI получает Pain tokens за Command, гибель врага и провал Battle-shock. В обязательных тестах владелец может выбрать встроенные или внешние кубы. Все карточки с Pain при объявлении атаки поддерживают также внешнюю атаку. Сетевые проверки охватывают расход, награду за провал, журнал и откат']],
  ['matchless swiftness', ['реализовано', 'Радиальный Advance 8″ за Pain token без броска. Проверены сеть, журнал, повтор и откат']],
  ['acrobatic gladiators', ['реализовано', 'Один Pain token в начале Charge позволяет Wyches объявить чардж после Advance или Fall Back. Два клиента проверяют оба варианта и общий расход с Lithe Agility, журнал и откат']],
  ['pain adept', ['реализовано', 'В свой Command при живом Haemonculus на поле один D6, на 4+ добавляется Pain token. Серверная проверка']],
  ['archon of the poisoned tongue', ['реализовано', 'В объявлении Shooting или Fight выбор Lethal Hits либо Sustained Hits 1 за Pain token. Сервер проверяет оба режима. Два клиента проверяют выбор до внешних бросков, журнал и восстановление токена после отката']],
  ['hatred eternal', ['реализовано', 'За Pain token отряд Archon перебрасывает Hit до конца фазы. Проверены встроенная стрельба, объявление до внешних бросков, отображение эффекта и откат']],
  ['pain engine', ['реализовано', 'При Empowering союзника в 9″ один D6 за отряд Cronos, +1 без Spirit Vortex, 5+ возвращает жетон. Серверная проверка']],
  ['rapid deployment', ['реализовано', 'Venom открывает Shock Disembark после завершённого Empowered Advance. Проверены расход жетона из радиального меню, завершение Advance, размещение, запрет Charge, журнал и двухклиентский откат']],
  ['lithe agility', ['реализовано', 'Empowered отряд Succubus перебрасывает Advance или Charge без второго Pain token и без CP. Два клиента проверяют расход, оба переброса, совместное действие с Acrobatic Gladiators, журнал и откат']],
  ['fleshcraft', ['реализовано', 'В своей Command Haemonculus тратит Pain token и возвращает до D3+1 Bodyguard с полными ранами. Поддержаны размещение на поле, резерв и свободные места транспорта. Сетевой тест проверяет расход, журнал, откат и повтор внутри транспорта']],
  ['pain parasite', ['реализовано', 'После уничтожения модели встроенной атакой или согласованным результатом внешних кубов Empowered Cronos восстанавливает до 3 ран. Если выжившие полностью здоровы, возвращает модель с 3 ранами. Проверены оба исхода, право владельца, журнал и откат внешнего лечения']],
  ['torture device', ['реализовано', 'Talos получает дополнительный Pain token за уничтоженный вражеский отряд после встроенной атаки, согласованных внешних кубов или Deadly Demise. Удержанные бойцы откладывают награду до удаления. Проверены сервер, сеть и откат']],
  ["assassins' poisons", ['реализовано', 'Empowered даёт Precision и Lethal Hits кроме blast pistols, blasters и dark lances. Сервер проверяет ограничения оружия. Два клиента проверяют объявление внешней атаки, эффект и откат. Видимость Precision подтверждает игрок']],
  ['experimental enhancements', ['реализовано', 'За Pain token обычные Wracks получают Attacks 3 или Attacks 4 с Hazardous. Во внешнем бою указывается число использованных орудий, сервер проверяет его и бросает Hazardous даже при промахе. CHARACTER не получает эти раны. Проверены оба режима, журнал и откат']],
  ['mindless killing machines', ['реализовано', 'Empower в начале Fight. D6 2+ оставляет погибшую модель для обычной активации её отряда после нативной атаки или согласованного результата внешних кубов. Проверены атака, пропуск, Deadly Demise и Torture Device']],
  ['acts of faith', ['реализовано', 'Army Faction ADEPTA SORORITAS получает Miracle Dice в начале обоих ходов и при потере отряда ADEPTA SORORITAS. Подстановка доступна в Advance, Charge, Heroic Intervention, Battle-shock, нативных атаках и перед объявленными внешними бросками. Учтены лимиты отряда, Army of Faith, Cherub и выбор защищающейся стороны. Проверены журнал и откат в двух клиентах']],
  ['cherub', ['реализовано', 'После подстановки куба отряд получает новый Miracle Die один раз за бой']],
  ['cherubs', ['реализовано', 'После подстановки куба Retributor Squad получает новый Miracle Die дважды за бой. Проверены оба начисления и отсутствие куба при третьем использовании']],
  ['solemn procession', ['реализовано', 'При живом Triumph стартовый куб своего хода получает значение 6. Серверная проверка']],
  ['stirring rhetoric', ['реализовано', 'Act of Faith присоединённого Dialogus меняет значение потраченного Miracle Die на 6. Проверены отдельное выставление, гибель Bodyguard и Dialogus, встроенный Advance, внешняя атака, оба клиента, повтор и откат']],
  ['simulacrum imperialis', ['реализовано', 'В конце Command бросок за каждый контролируемый маркер в радиусе отряда с живым носителем. При 4+ добавляется значение броска. Проверены экипировка и отсутствие повторного броска за один маркер']],
  ['authority of the inquisition', ['реализовано', 'Inquisitor, Coteaz, Draxus и Greyfax используют допуск своего подразделения сопровождения при посадке и предбоевом распределении. Проверены запрет для одиночного лидера, посадка через радиальное меню на двух клиентах, журнал и откат']],
  ['compact', ['реализовано', 'Cyclops считается INFANTRY для допуска в ASTRA MILITARUM TRANSPORT и занимает 7 мест. Проверены импорт правила, совместимость старых ростеров, посадка с семью свободными местами, отказ при шести, журнал и откат на двух клиентах']],
  ['combat embarkation', ['реализовано', 'Пауза при выборе целей чарджа, радиальная посадка в Repulsor и новый выбор противника. Проверены уведомление, журнал и откат обоих игроков']],
  ['rapid embarkation', ['реализовано', 'В конце Fight пустой Starweaver может принять до шести моделей одного отряда HARLEQUINS INFANTRY целиком в 6″ и вне Engagement Range. Проверена повторная посадка после высадки из этого Starweaver в тот же ход, сеть, журнал и откат']],
  ['mount up!', ['реализовано', 'Радиальная посадка в пустой Stormlord в конце чужой фазы движения. Проверены сеть, журнал и откат']],
  ['invasion beams', ['реализовано', 'Радиальная посадка не вступившего в бой отряда NECRONS INFANTRY целиком в 6″ от пустого Night Scythe в конце Fight, в том числе после выхода из резерва в этот ход. Проверены оба клиента, журнал и повтор после отката']],
  ...[...postShotImpactRules.keys()].filter(name => name !== 'Heroic Fusillade' && !postShotImpactRules.get(name)?.applyOnHit).map(name => [proximityMoveRuleKey(name), ['частично', supportsManualPostShotImpact(name)
    ? 'Радиальный выбор из выживших противников, по которым попал нативный или согласованный внешний залп. Действие и срок проверяет сервер, точное покрытие зависит от карточки'
    : postShotImpactNeedsWeapon(name) ? 'Радиальный выбор из целей с попаданиями нужного оружия или носителя. Источник фиксируется при нативной атаке и при согласованной записи внешних кубов. Точное покрытие зависит от карточки'
      : 'Радиальный выбор из противников, по которым попала нативная атака. Действие учитывает настройки оружия, источник и срок. Внешний результат не содержит требуемых данных этой способности']]),
  ['prophet of destruction', ['реализовано', 'После уничтожения отряда самим Nekrosor выбирается другой DESTROYER CULT в 9″. Проверены нативный переброс Wound 1, внешний выбор автора последней потери, подсказка, журнал и откат']],
  ...['Purge and Cleanse', 'Rites of Castigation', 'Harassment Fire', 'Hammer Blow', 'Furious Barrage'].map(name => [proximityMoveRuleKey(name), ['реализовано',
    'После нативной атаки или подтверждённой записи внешних кубов радиальное меню предлагает только подходящие цели с попаданием. Проверены действие, допустимая цель и общее сетевое окно с повтором и откатом']]),
  ['whispering web', ['реализовано', 'Только попадание Lhykhis открывает выбор. AELDARI получают Critical Hit на 5+ по цели до конца хода. Проверены встроенные и внешние атаки, подсказка следующему стрелку, журнал и откат']],
  ['fury of the void', ['реализовано', 'Цель должна быть задета Dread of the Deep Void самого Kharseth. AELDARI получают +1 Strength по цели до конца хода. Проверены внешние кубы, исключение попадания другого бойца, журнал и откат']],
  ['crystalline targeting', ['реализовано', 'После попадания War Walkers выбирают цель с улучшением AP атак AELDARI на 1 до конца фазы. Повторный выбор этой цели запрещён до конца хода. Проверены оба клиента, журнал и откат']],
  ['eldritch flames', ['реализовано', 'Попадание Burning Chariot открывает выбор цели без Benefit of Cover до конца Shooting. Проверены внешние кубы, подсказка следующему стрелку на обоих клиентах, журнал и откат']],
  ['barrage of filth', ['реализовано', 'Попадание Defiler открывает выбор цели без Benefit of Cover до конца Shooting. Проверены внешние кубы, подсказка следующему стрелку на обоих клиентах, журнал и откат']],
  [proximityMoveRuleKey('Death’s Heads'), ['реализовано', 'Попадание Plague Drones открывает выбор цели для переброса Wound дружественными NURGLE LEGIONES DAEMONICA до конца хода. Проверены внешние кубы, подсказка на обоих клиентах, журнал и откат']],
  ['hail of corrosive disease', ['реализовано', 'Попадание Chaos Predator Destructor позволяет улучшить AP дальнобойных атак DEATH GUARD на 1 против цели без MONSTER и VEHICLE до конца Shooting. Закрыт повторный выбор цели в этой фазе. Проверены внешние кубы, два клиента, журнал и откат']],
  ['suppression bombardment', ['реализовано', 'Попадание Wyvern quad stormshard mortar открывает выбор цели без MONSTER и VEHICLE. Она получает −1 к Hit до начала следующей Shooting владельца Wyvern. Проверены внешние кубы с атрибуцией, два клиента, журнал и откат']],
  ...['Suppression Fire', 'Blazing Salvoes', 'Suppression Volley', 'Scanner Uplinks', 'Punishing Suppression'].map(name =>
    [proximityMoveRuleKey(name), ['реализовано', 'После попадания сервер предлагает допустимую цель и накладывает −1 к Hit до начала следующего хода владельца с условиями оружия, источника и типа цели из карточки. Проверены встроенные и внешние кубы, два клиента, журнал и откат']]),
  ...['Driven from Cover', 'Hailstrike'].map(name => [proximityMoveRuleKey(name), ['реализовано',
    'После попадания выбирается цель, против которой дальнобойные атаки ADEPTUS ASTARTES игнорируют Benefit of Cover. Проверены встроенная атака, внешняя подсказка, журнал и откат']]),
  ['shattered defences', ['реализовано', 'После попадания Thunderstrike выбирается MONSTER или VEHICLE, против которого дальнобойные атаки ADEPTUS ASTARTES получают +1 AP. Проверены выбор, внешняя подсказка, два клиента, журнал и откат']],
  ['breaching fire', ['реализовано', 'После попадания Thunderkyn выбирается цель, которая теряет Benefit of Cover до начала следующей Shooting владельца. Проверены внешние броски, два клиента, журнал и откат']],
  [proximityMoveRuleKey('Bust ’Em'), ['реализовано', 'После попадания Wartrakks выбирается цель, против которой SPEED FREEKS получают Lethal Hits до конца хода. Проверены выбор, внешняя подсказка, два клиента, журнал и откат']],
  ['symbiotic targeting', ['реализовано', 'После попадания Exocrine выбирается цель, против которой TYRANIDS перебрасывают Hit 1 до конца фазы. Проверены атрибуция попадания, подсказка обоим клиентам, журнал и откат']],
  ['bio-stimulus', ['реализовано', 'После попадания Psychophage выбирается цель, против которой TYRANIDS в ближнем бою улучшают AP на 1 до конца хода. Повторный выбор той же цели запрещён. Проверены встроенное состояние, внешняя атрибуция, два клиента, журнал и откат']],
  ['terrifying crescendo', ['реализовано', 'Попадание Noise Marines открывает выбор цели с −1 к Battle-shock и Leadership до начала следующей Shooting владельца. Проверены внешние кубы, два клиента, журнал и откат']],
  ...['Target Acquisition', 'Searing Flames'].map(name => [proximityMoveRuleKey(name), ['реализовано',
    'Радиальный выбор после подтверждённого попадания нужного оружия убирает Benefit of Cover до конца фазы. Оба клиента проверяют выбор, подсказку следующему стрелку, журнал и откат']]),
  ['electro-shock', ['реализовано', 'После попадания выбирается выжившая цель без MONSTER и VEHICLE. До конца следующего хода противника действуют −2 к Move, Advance и Charge. Проверены выбор на двух клиентах, журнал и откат']],
  ['sanctified flames', ['реализовано', 'Witchseeker Squad может выбрать цель попадания или пропустить. Battle-shock получает −1 для PSYKER. Проверены нативный тест, внешняя стрельба на двух клиентах, журнал и откат']],
  ['panicked quarry', ['реализовано', 'Leystalker выбирает цель попадания без MONSTER и VEHICLE для Battle-shock с −1. Подтверждены внешний залп, журнал и откат на двух клиентах']],
  ["torturer's craft", ['реализовано', 'Wracks выбирают выжившую цель без VEHICLE после попадания в Shooting или Fight. Два клиента проверяют внешний залп, выбор, внешние кубы защищающегося, Pain token за провал, журнал и откат. Встроенный ближний бой проверен серверным тестом']],
  ['terrifying assault', ['реализовано', 'Helbrute выбирает цель попадания после Shooting или Fight. Вражеская цель в 9″ от THOUSAND SONS PSYKER получает −1 к тесту. Проверены встроенный Fight и внешний Shooting на двух клиентах с журналом и откатом']],
  ...['Storm of Mutating Sorcery', 'Skulls of the Fallen', 'Strafing Run', 'Wrath of the Omnissiah', 'Death Scream', 'Destabilising Quakes']
    .map(name => [proximityMoveRuleKey(name), ['реализовано',
      'После стрельбы выбирается допустимый противник с подтверждённым попаданием. Сервер проверяет требуемое оружие, ограничения цели и штраф по карточке. Два клиента проверяют внешний залп, внешние кубы Battle-shock, журнал и откат']]),
  ...['Agonising Suppression', 'Nowhere to Run', 'Nowhere to Hide'].map(name => [proximityMoveRuleKey(name), ['реализовано',
    'Pain token тратится до стрельбы. После попадания владелец выбирает допустимую цель. Проверены встроенный залп, внешнее объявление и подтверждение, эффект, журнал и откат']]),
  ['murderous crossfire', ['реализовано', 'Выбранная цель попадания получает метку раз за ход. До конца фазы AP улучшен на 1 только у дальнобойных атак Drukhari. Проверены встроенная атака, внешний залп, подсказка следующему стрелку, журнал и откат']],
  ['remorseless barrage', ['реализовано', 'В своей Shooting выжившие цели проходят отдельный Battle-shock после попадания Indirect Fire. Для Infantry, по которой попал multiple rocket launcher, действует −1. Поддержаны нативные и внешние попадания по конкретному оружию']],
  ['survey augur', ['реализовано', 'Экипированный Achilles Ridgerunner выбирает цель, в которую попало его оружие при встроенной или внешней стрельбе. Проверены отдельные цели двух носителей, исключение модели без Augur, журнал и повтор после отката в двух клиентах']],
  ['dread snipers', ['реализовано', 'В своей Shooting Sydonian Skatros выбирает цель, по которой попала его модель, для Battle-shock. Встроенная и внешняя стрельба проверены на сервере и в двух клиентах с повтором после отката']],
  ['death is not enough', ['реализовано', 'Death Jester после собственного попадания выбирает противника без Monster и Vehicle для Battle-shock. Гибель модели от его атак даёт −1. Проверены встроенная и внешняя стрельба, журнал и откат']],
  ['face of death', ['реализовано', 'Maugan Ra выбирает противника, по которому попала его модель, для Battle-shock с −1. Попадание Bodyguard не открывает выбор. Проверены встроенные и внешние атаки, журнал и откат']],
  ['cursed flames', ['реализовано', 'Cultist Firebrand выбирает INFANTRY, по которому сам попал, для Battle-shock. Попадание Bodyguard не открывает выбор. Встроенные и внешние атаки проверены, в двух клиентах подтверждены журнал и откат']],
  [proximityMoveRuleKey('Acheron’s Duty'), ['реализовано', 'В Command рыцарь выбирает свободный Armiger в 12″. До следующего своего Command его противники в Engagement Range в начале Fight проходят Battle-shock с −1. Проверены срок, дистанция и запрет повторного назначения']],
  [proximityMoveRuleKey('Styrix’s Duty'), ['реализовано', 'В Command рыцарь назначает свободный Armiger в 12″. После его атак владелец выбирает одного противника, по которому попала атака, для Battle-shock с −1. Проверены попадание, цель и штраф к тесту']],
  ['flames of change', ['реализовано', 'После попадания самого Exalted Flamer выбирается отряд без MONSTER и VEHICLE. Проверены 4+ на D6, −2 к Move, Advance и Charge до конца чужого хода, оба клиента и повтор после отката']],
  ['pestilent fallout', ['реализовано', 'Попадания обоими профилями Plague Wind дают выбор INFANTRY. Проверен −2 к Move до конца чужого хода, подтверждение оружия, оба клиента и повтор после отката']],
  ['daemonic poisons', ['реализовано', 'Fulgrim метит задетый отряд после Shooting или Fight по встроенным или внешним броскам. В начале обеих Command проверены 4+, D3 смертельных ран, распределение и сохранение метки после гибели Fulgrim. Два клиента подтвердили выбор, журнал и повтор после отката']],
  ['madcap artillery', ['реализовано', 'Выбор цели после попадания доступен при одинаковом оружии всех Mek Gunz. Проверены Wobbled, Zapped, Smashed, Grounded, их истечение и счётчик Grot Crew. Внешнее попадание, выбор цели, повтор и откат проверены на двух клиентах']],
  ['grenade pack flyover', ['реализовано', 'В Movement Swooping Hawks после прибытия или движения выбирают видимую цель в 8″. Проверены бросок за каждую модель, предел урона, запрет Grenade до конца хода, два клиента и повтор после отката. Видимость подтверждает игрок']],
  ['demolition run', ['реализовано', 'После Normal, Advance или Fall Back в Movement один раз за ход выбирается видимая цель в 6″. За каждую модель Atalan Jackals результат 4+ наносит смертельную рану, максимум 6. Проверены два клиента, журнал и откат. Видимость подтверждает игрок']],
  ['titanic fire support', ['реализовано', 'Выбор задетой цели даёт IMPERIUM +1 AP только на Critical Wound до конца фазы. При обоих типах ранений атакующий выбирает, какой пул спасбросков обработать первым. Проверены внешняя подсказка, два клиента, журнал и откат с изменением порядка']],
  ['righteous persecution', ['реализовано', 'Разрешён выбор цели попадания без MONSTER и VEHICLE. −2 к Move и Charge до начала следующего хода, два pinned не складываются. Проверены оба клиента и повтор после отката']],
  ['binding tendrils', ['реализовано', 'Попадание Arcane Fire позволяет выбрать INFANTRY. Проверены −2 к Move и Charge до начала следующего хода, подтверждение оружия, оба клиента и повтор после отката']],
  ['disruption bombardment', ['реализовано', 'Выбирается поражённый INFANTRY. Проверены −2 к Move, Advance и Charge до конца чужого хода, выбор на обоих клиентах и повтор после отката']],
  ['lethal obsession', ['реализовано', 'После встроенной стрельбы или согласованных внешних кубов можно отметить поражённый отряд. Проверены обязательная цель следующего чарджа, бесплатный переброс, сохранение метки при изменении целей, два клиента, журнал и откат']],
  ['fire supprt', ['частично', 'Отметка Relic Razorback даёт переброс Wound только своим Adeptus Astartes, высаженным именно из него в этом ходу']],
  ['monofilament snare', ['реализовано', 'Shadow weaver отмечает подтверждённое попадание до следующей Command. Проверены требование оружия для внешних кубов, D6 за модель после Normal, Advance или Fall Back и отсутствие броска при чардже. Два клиента проверяют уведомление, журнал и откат']],
  ["nurgle's gift (aura)", ['частично', 'Тайный выбор одного из трёх Plagues при формированиях, серверные дистанция и эффекты Afflicted. Два клиента проверили журнал, повтор и откат. Модификаторы атак учитываются при серверном расчёте']],
  ['gift of poxes', ['реализовано', 'Радиус Nurgle’s Gift этого носителя увеличен на 3″ с верхним пределом 12″. Серверный тест границ ауры']],
  ['death approaches', ['реализовано', 'При Deep Strike проверяются границы 6″ от Afflicted и 8″ от остальных. Серверный тест обоих условий']],
  ['infused with the blessings of nurgle', ['реализовано', 'После попадания Plague Marines выбирают цель с Afflicted до начала следующего хода владельца. Встроенная атака учитывает выбранную чуму, внешняя показывает её боевые эффекты. Проверены выбор, повтор и откат на двух клиентах']],
  ...['guidance of the ancients', 'priority target'].map(name => [name, ['реализовано', 'Допустимая цель попадания даёт бонус последующим атакам нужной фракции до конца фазы. Проверены зависимость от оружия, где требуется, встроенный эффект, внешнее попадание, выбор цели, повтор и откат']]),
  ...['suppression protocols', 'squig barrage'].map(name => [name, ['реализовано', 'Выбор цели без Monster и Vehicle после попадания требуемого оружия. Цель получает −1 к Hit до начала следующего хода владельца. Проверены встроенные и внешние атаки, выбор цели, повтор и откат']]),
  ['rokkit barrage', ['реализовано', 'После попадания Tankbustas выбирают цель для Battle-shock с −1. Проверены встроенная и внешняя атаки, внешние кубы защищающегося, оба клиента, повтор и откат']],
  ['spore-laced shock waves', ['реализовано', 'При выборе цели Plagueburst mortar сервер бросает D6 для цели и врагов в 3″. На 6+ с бонусом за Afflicted они получают D3 смертельных ран после атаки. Проверены встроенная и внешняя стрельба, броски на двух клиентах до результата и сохранение бросков при откате результата']],
  ['explosive blight', ['реализовано', 'После уничтожения отряда атаками Foetid Bloat-Drone with Heavy Blight Launcher бросок распространяет Afflicted в 6″ от последней погибшей модели. Проверены +1 за Afflicted, подтверждение авторства на двух клиентах, журнал и повтор после отката']],
  ['host of plagues', ['реализовано', 'При завершении Movement разрешается серия бросков по каждому противнику в 6″. Проверены модификатор Afflicted и последовательное распределение смертельных ран']],
  ...[...airRaidRules.keys()].map(name => [name.toLowerCase(), ['реализовано',
    'В конце чужой Fight игрок выбирает допустимую цель в радиальном меню и подтверждает видимость. Проверены дальность, исключения цели, броски по карточке, сетевое уведомление, журнал и откат' +
      (name === 'Burna Bomb' ? '. На 2+ цель лишается Hidden и получает Ignores Cover для входящих атак до конца следующего хода пилота' :
        name === 'Stasis Bomb' ? '. Проверены бросок при объявлении движения, штраф Move и снятие по окончании фазы' : '')]]),
  ['void mine', ['реализовано', 'В конце чужой Fight Voidraven выбирает модель в 24″ из отряда без Lone Operative. Видимость подтверждает игрок. Проверены случайный радиус D6, броски по отрядам в зоне, очередь ран и сетевой откат']],
  ...groundMineRules.flatMap(rule => [rule.name, rule.name + ' (Once per battle, per unit)'].map(name => [name.toLowerCase(), [
    'реализовано', 'В начале любой фазы владелец выбирает цель в 3″ и расходует мину один раз за бой. На 2+ наносит D3 либо 2D3 по карточке. Если мины доступны обоим, активный игрок выбирает, кто принимает следующее решение. Два клиента проверили уведомление, применение, пропуск, журнал и откат',
  ]])),
  ['remote mine', ['реализовано', 'В начале Shooting проверяет живого носителя снаряжения, цель в 9″ и расход один раз за бой. На 3+ наносит D3 либо 2D3 против VEHICLE или FORTIFICATIONS. Видимость подтверждает игрок. Два клиента проверили откат и повтор']],
  ['haywire mine (once per battle, per unit)', ['реализовано', 'В свою Shooting выбирает врага в 6″ от отряда и расходует мину один раз за бой. На 2+ наносит D3 либо 2D3 против VEHICLE. Для Wolf Scouts проверяет снаряжение. Видимость подтверждает игрок. Оба даташита проверены на двух клиентах']],
  ...shootingPowerRules.map(rule => [rule.name.toLowerCase(), ['частично',
    ('phasewide' in rule ? 'Радиальный выбор цели в своей фазе Shooting, отдельные броски и распределение ран. Сетевой сценарий Living Lightning' :
      'Радиальный выбор цели в начале Shooting. Сервер применяет результат до первой стрельбы. Сетевой сценарий Third Eye') +
      (rule.visible ? '. Видимость подтверждает игрок' : '. Очерёдность одновременных способностей вручную')]]),
  ['hallucinogen grenades', ['реализовано', 'В начале чужой Shooting выбранный видимый Aeldari Infantry в 36″ получает Stealth до конца фазы. Проверены выбор, подсказка для внешних кубов, журнал и откат']],
  ['mind control', ['реализовано', 'В начале чужой Shooting один Magus выбирает врага в 18″, либо в 24″ с Psychic Familiar. Проверены штрафы Hit и Wound и обратный урон только самому Magus на 1. Два клиента проверили выбор вне обычной дальности, расход жетона, журнал и откат']],
  ['secutor of olympus', ['реализовано', 'Радиальный выбор VEHICLE в 12″ в начале Shooting, на 2+ наносит D3+1 смертельных ран. Два клиента проверили применение, журнал и откат']],
  ['corrupt machine spirits', ['реализовано', 'Радиальный выбор видимого VEHICLE в 12″ в начале Shooting. D6 определяет 0, D3, 3 или D3+3 смертельных ран. Игрок подтверждает видимость. Два клиента проверили применение, журнал и откат']],
  ['matter absorption', ['реализовано', 'Радиальный выбор VEHICLE в 12″ в начале Shooting, D3 смертельных ран и восстановление столько же ран источнику. Два клиента проверили применение, журнал и откат']],
  ['death hex', ['реализовано', 'Один PSYKER армии за ход выбирает видимого врага в 12″ в начале Shooting. На 1 источник получает D3 смертельных ран, на 2+ улучшается AP против цели до начала следующей Movement. Игрок подтверждает видимость. Два клиента проверили применение, журнал и откат']],
  ['third eye', ['реализовано', 'В начале Shooting выбирает врага в 12″. Battle-shock с −2 для INFANTRY, при провале 3 смертельные раны. Два клиента проверили Miracle Die, повтор и откат. Видимость подтверждает игрок']],
  ['holy judgement', ['реализовано', 'В начале Shooting выбирает врага в 12″ от Ephrael Stern. Battle-shock с −2 для CHAOS, при провале 3 смертельные раны. Использует общее окно выбора Miracle Die. Видимость подтверждает игрок']],
  ['vortex terrors', ['реализовано', 'В начале Shooting выбирает врага в 24″ и проводит Battle-shock через общее окно выбора Miracle Die. Видимость подтверждает игрок']],
  ['living lightning', ['реализовано', 'В свою Shooting выбирает врага в 18″ и бросает четыре D6. Lone Operative ограничивает цель до 12″ вне Attached unit. Видимость подтверждает игрок. Два клиента проверили повтор и откат']],
  ['telepathic assault (psychic level 1)', ['реализовано', 'В Shooting психический бросок сохраняет последствия провала и последующие броски. Два клиента проверили две отдельные D3, согласованное состояние и повтор после отката']],
  ['eater plague', ['реализовано', 'В свою Shooting выбирает врага в 18″. Lone Operative ограничивает цель до 12″ вне Attached unit. Проверены D3 самому отряду, D6 или D3+3 противнику, повтор и откат. Видимость подтверждает игрок']],
  ...reserveReturnRules.filter(rule => !['Gate of Infinity', 'Acrobatic Escape', 'Covert Stealth Team', 'Tunnelling Horrors', 'Mist-wreathed Shadow Realms', 'Warp Strike'].includes(rule.name))
    .map(rule => [rule.name.toLowerCase(), rule.endTurn ? ['реализовано',
      'Радиальный перевод в Strategic Reserves только после закрытия Fight в конце чужого хода. Сервер проверил условия карточки, сохранение ран и повторное выставление'] :
    ['Take Wing', 'Spectrus Doctrines', 'Aerial Manoover', 'Parabolic Jetleap', 'Echo of the Ravenspire',
      'Fade Away', 'Archeotech Teleport‑shunter (Once per battle, per unit)', 'Shokk Attack Engine'].includes(rule.name)
      ? ['реализовано', 'Радиальный перевод в Strategic Reserves в срок карточки с сохранением ран. Проверены допустимость и повторное выставление. Take Wing и Spectrus Doctrines проверены на двух клиентах с журналом и откатом']
      : ['частично', 'Радиальный перевод в Strategic Reserves с сохранением ран. Проверены ограничения и повторное выставление']]),
  ...closeDeepStrikeRules.map(name => [name.toLowerCase(), name === 'Cloudstrider' ? ['реализовано',
    'Прикреплённый Baharroth открывает радиальный возврат в конце чужого хода и Deep Strike дальше 6″ с запретом чарджа. Проверены сохранение эффекта после гибели Bodyguard, два клиента, журнал и откат']
    : ['реализовано', name === 'Swooping Descent'
      ? 'За один Pain token в свою Movement позволяет Deep Strike дальше 6″. Чардж в этот ход запрещён только при выставлении в пределах 8″. Проверены два клиента, журнал и возврат жетона при откате'
      : 'Режим Deep Strike дальше 6″ в свою Movement с запретом чарджа до конца хода. Проверены доступность и границы выставления' +
        (name === 'Aetherstride' ? ', а также Sustained Hits D3 у Dark Blessing в ход выставления' : '')]]),
  ...reserveDenialRules.map(name => [name.toLowerCase(), ['реализовано',
    'Сервер и карта проверяют 12″ при выставлении из резерва. Для всех восьми карточек проверены край поля, Deep Strike, высота и отсутствие эффекта от модели вне поля. Для Geomancer проверен контроль цели. Сетевой сценарий Gaze into the Empyrean']]),
  ...datasheetRedeployRules.map(rule => [rule.name.toLowerCase(), ['реализовано',
    'После выставления обеих армий поддержаны передислокация на карте и Strategic Reserves. Проверены условия источника, допустимые отряды, лимиты и два обязательных отряда Kroot Ambush. Сетевые сценарии Strategium Command и Kroot Ambush с откатом']]),
  ['terror from the deep', ['реализовано', 'Deep Strike Mawloc бросает за каждый вражеский отряд в 12″. Проверены распределение ран владельцем цели, последующий Battle-shock, штатное выставление на двух клиентах, журнал и откат']],
  ...['voice of command', 'orders', 'master vox', 'vox-net', 'servo-scribes', 'mechanised spearhead', 'lord castellan', 'grim determination'].map(name => [name, ['частично',
    'Выбор одного из шести приказов из радиального меню офицера. Проверены профили, дальность, лимиты, срок действия и встроенные эффекты. Дополнительные триггеры снаряжения учитываются отдельно']]),
  ...['voice of command', 'orders'].map(name => [name, ['реализовано',
    'Радиальный выбор приказа и получателя в Command или в конце фазы выставления офицера. Проверены все 15 профилей офицеров, ограничения по слотам и получателям, шесть эффектов, срок действия, журнал и сетевой откат']]),
  ['master vox', ['реализовано', 'Живой экипированный носитель увеличивает радиус приказов OFFICER в своём отряде до 24″. Проверены все четыре карточки, отсутствие эффекта после гибели носителя, сетевой выбор и откат']],
  ['vox-net', ['реализовано', 'Leman Russ Commander и Rogal Dorn Commander могут отдавать приказы SQUADRON в 12″. Проверены границы дальности обоих профилей, выбор на двух клиентах и откат']],
  ['servo-scribes', ['реализовано', 'После обычного приказа Lord Commissar может один раз за бой отдать дополнительный приказ при живом носителе Servo-scribes. Проверены расход, журнал и сетевой откат']],
  ['mechanised spearhead', ['реализовано', 'После высадки REGIMENT из транспорта в 6″ от Commissar Graves открывается выбор приказа этому отряду или пропуск. Проверены отдельный лимит, журнал и сетевой откат']],
  ['grim determination', ['реализовано', 'Живой OFFICER в отряде сохраняет выданные приказы при Battle-shock и позволяет выбирать отряд целью стратагем. Проверены Fire Overwatch в меню и нативной стрельбе, сохранение Battle-shock, потеря OFFICER и сетевой откат']],
  ['for the greater good', ['реализовано', 'Радиальный выбор Observer в начале Shooting и одна отметка Spotted на допустимого наблюдателя. Нативные атаки только по отмеченной цели получают бонус BS и Ignores Cover от Markerlight. Проверены ограничения, оба клиента, повтор и откат. Видимость подтверждает игрок']],
  ['marker drone', ['реализовано', 'Живой экипированный носитель даёт отряду Markerlight и право отметить цель после Advance. Серверный тест проверяет эффект укрытия, сетевой тест показывает Markerlight и откат']],
  ['target uploaded', ['реализовано', 'Observer сам получает бонус BS и Ignores Cover по своей отмеченной цели. Проверены применение, запись и откат отметки']],
  ['precise targeting', ['реализовано', 'Firesight Team перебрасывает Hit по Spotted. Проверены встроенные атаки, отметка Observer, подсказка обоим клиентам и откат. Видимость подтверждает игрок']],
  ['forward observers', ['реализовано', 'Отметка от Stealth Battlesuits даёт Guided переброс Hit 1 и Wound 1 только по этой цели. Проверены встроенные атаки, отметка, подсказка обоим клиентам и откат. Видимость подтверждает игрок']],
  ['coordinated strike', ['реализовано', 'Guided Ta’unar перебрасывает Hit 1 по Spotted. Проверены встроенные атаки, отметка Observer, подсказка обоим клиентам и откат. Видимость подтверждает игрок']],
  ["drive-by skorchin'", ['реализовано', 'В своей Movement выбирается видимый противник в 6″, кроме Monster/Vehicle, и получает запрет Fire Overwatch до конца хода. Проверены маркер карты, журнал и откат']],
  ['subterranean explosives', ['реализовано', 'Радиальный выбор после попадания Mole grenade launcher исключает MONSTER и VEHICLE. Fire Overwatch цели заблокирован до следующей Shooting владельца. Проверены встроенный и внешний залп, маркер на двух клиентах, журнал и откат']],
  ['flush them out', ['реализовано', 'Hellhound выбирает врага, по которому попала сама модель. Scattered снимает Benefit of Cover до следующей Shooting владельца. Проверены выбор цели, внешняя подсказка на двух клиентах, журнал и откат']],
  ['targeting relay', ['реализовано', 'Triarch Stalker выбирает врага, по которому попала сама модель. Цель лишается Benefit of Cover до конца фазы. Проверены внешняя подсказка на двух клиентах, журнал и откат']],
  ['withering hail', ['реализовано', 'Leman Russ Exterminator выбирает врага, по которому попал Exterminator autocannon. Атаки ASTRA MILITARUM улучшают AP на 1 до конца фазы, один эффект на цель. Проверены оружие, оба клиента, журнал и откат']],
  ['crossfire', ['реализовано', 'Achilles Ridgerunners выбирает врага, по которому попал отряд. Атаки GENESTEALER CULTS улучшают AP на 1 до конца хода, один эффект на цель за ход. Проверены оба клиента, срок, журнал и откат']],
  ['on my signal, fire!', ['реализовано', 'Kroyle может отметить врага после попадания отряда. AGENTS OF THE IMPERIUM и IMPERIUM INFANTRY BATTLELINE получают переброс Hit до конца фазы. Проверены оба клиента, внешняя подсказка, журнал и откат']],
  ['transport support', ['реализовано', 'Taurox Prime выбирает врага после собственного попадания. До конца фазы пассажиры, высаженные из него в этот ход, перебрасывают Hit по цели. Проверены оба клиента, внешняя подсказка, журнал и откат']],
  ['fire focus', ['реализовано', 'Razorback выбирает врага после собственного попадания. До конца хода пассажиры, высаженные из него в этот ход, улучшают AP по цели на 1. Проверены один эффект на цель, оба клиента, журнал и откат']],
  ['sorcerous support', ['реализовано', 'Chaos Rhino выбирает врага после собственного попадания. До конца фазы только Psychic-атаки пассажиров, высаженных из него в этот ход, получают +1 к Hit и Wound по цели. Проверены оба клиента, внешняя подсказка, журнал и откат']],
  ['death visions of sanguinius', ['реализовано', 'Погибший от атаки в Fight Captain может нанести смертельные раны отряду, который его убил. Вовлечение вражеского Warlord даёт +2 к D6. Проверены оба варианта Captain, встроенные и внешние кубы, отмена выбора и подтверждение Warlord']],
  ['doom siren', ['реализовано', 'Lord Kakophonist выбирает INFANTRY, по которому попал его отряд. Каждый 4+ на 3D6 наносит одну смертельную рану. После фактически потерянных ран владелец цели проходит Battle-shock, включая выбор Miracle Die. Проверены встроенные и внешние попадания']],
  ['gift of chaos', ['реализовано', 'Sorcerer выбирает врага, по которому он попал Psychic-атакой. Враг проходит Leadership test и при провале получает D3 смертельных ран. Проверены встроенная атака, подтверждённое оружие внешней атаки и модификаторы Leadership']],
  ['metalophagic infection', ['реализовано', 'Chaos Predator Annihilator выбирает MONSTER или VEHICLE после собственного попадания. D6 с +1 против Afflicted наносит D3 смертельных ран на 5+. Проверены встроенная атака и подтверждённое попадание при внешних кубах']],
  ['gheistskull', ['реализовано', 'Grenade из радиального меню раз за бой выбирает противника в 18″ вне Engagement Range дружественных отрядов. Видимость подтверждает игрок. Проверены дальность, расход, оба клиента, журнал и откат']],
  ['primed and ready', ['реализовано', 'Explosives за 0 CP для Reductus Saboteur. Видимость подтверждает игрок. Проверены сетевой розыгрыш, журнал и повтор после отката']],
  ['grenadiers', ['реализовано', 'Explosives за 0 CP для Krieg Combat Engineers. Видимость подтверждает игрок. Проверены сетевой розыгрыш, журнал и повтор после отката']],
  ['broad spectrum data-tether', ['реализовано', 'Возврат CP на 5+ при выборе носителя целью стратагемы. Проверены шесть профилей, Fire Overwatch и Rapid Ingress из резерва, лимит CP, журнал на обоих клиентах и откат. Onager Dunecrawler теряет SMOKE при наличии этого снаряжения']],
  ['command uplink', ['реализовано', 'Возврат CP на 5+ при выборе Archaeopter целью стратагемы. Проверены три варианта, отсутствие возврата с Chaff Launcher, журнал и откат на двух клиентах']],
  ['enhanced data-tether', ['реализовано', 'Возврат CP на 5+ при выборе отряда с живым носителем. Проверены Rangers, Vanguard и Serberys Raiders, исключения Alpha и Omnispex, журнал и откат на двух клиентах']],
  ['command-link drone (aura)', ['реализовано', 'Возврат CP на 5+ при выборе дружественного T’au целью стратагемы в 6″ от Shadowsun и при её собственном Rapid Ingress. Проверены дальность, лимит CP, журнал и откат']],
  ['will of iron', ['реализовано', 'В конце фазы бросок D6 и возвращение Yarrick с тремя ранами вне Engagement Range. Проверены контуры корпусов, стены, обычные и вогнутые платформы, связность, карта, журнал и откат. Для сложных постановок точность ограничена геометрией карты']],
  ['a worthy skull', ['реализовано', 'Начисляет 1 CP за CHARACTER, уничтоженного отрядом Master of Executions, с лимитом хода. Проверены атаки по внешним кубам, Explosives с распределением ран, журнал и откат']],
  ['bloody spectacle', ['реализовано', 'Succubus перебрасывает Hit и Wound в ближнем бою против отряда CHARACTER. За гибель модели CHARACTER от её отряда начисляется CP с общим лимитом. Внешний бой показывает перебросы и подтверждает награду. Проверены сервер, сеть и откат']],
  ['skulls for khorne', ['реализовано', 'Начисляет 1 CP за CHARACTER-отряд, уничтоженный Skulltaker. Во внешней атаке с несколькими моделями игрок указывает автора последней потери. Проверены обе атаки, различение автора, журнал и откат']],
  ["archon's will", ['реализовано', 'Радиальный выбор цели в начале первого раунда. Динамические OC 3 и InSv 5+ в зоне цели. Проверены сеть и откат']],
  ['reanimation protocols', ['реализовано', 'В конце командной фазы Army Faction Necrons распределяет восстановление ран и возвращение моделей на поле. Проверены карта, сетевое состояние и откат']],
  ['nanoscarab reanimation beam', ['реализовано', 'Одна действующая аура в 3″ добавляет D3 к Reanimation Protocols. Проверен сетевой сценарий']],
  ['nanoscarab projector', ['реализовано', 'Владелец снаряжённого Macrocyte выбирает +1 рану или пропуск раз за раунд. Проверен сетевой сценарий']],
  ['repair barge', ['реализовано', 'После вражеской атаки Ghost Ark может выбрать потерявших раны Necron Warriors в 3″ и запустить Reanimation Protocols. Проверены разовый эффект на цель, встроенные и внешние кубы, уведомление, оба клиента, журнал и откат']],
  ['seed spore mines', ['реализовано', 'Радиальное меню, размещение на карте']],
  ['floating death', ['реализовано', 'Контекст после завершения движения, выбор цели для каждой мины']],
  ['spore mine cysts', ['реализовано', 'В конце вражеской Fight Harpy выбирает видимый отряд без Lone Operative для 6D6 или размещает D3 мин. Проверены обе сетевые ветки, ограничения, журнал и повтор после отката']],
  ['burning spray', ['реализовано', 'Контекст после попадания, выбор отряда для снятия укрытия']],
  ['neural disruption', ['реализовано', 'В своей Command Neurolictor выбирает врага в 12″ до перехода фазы. Проверены Miracle Die владельца цели, ответ AI, журнал и откат. Если у импортированного отряда нет Leadership, результат проверки заносит его владелец']],
  ['neuroloids', ['реализовано', 'Радиальный выбор до двух отрядов в 18″ даёт Synapse до следующей Command владельца. Жетоны видны на обеих картах. Проверены срок, журнал и повтор после отката']],
  ['shadow in the warp', ['реализовано', 'Кнопка в Command, одна активация за бой, последовательная проверка целей с Psychic Terror, Synapse и возможностью потратить Miracle Die. Проверены сервер и сеть']],
  ['fear of the unseen', ['реализовано', 'Враг в 6″ от Deathleaper получает ухудшение характеристики Leadership. В Command врага обязательная проверка срабатывает уже при потерях ниже Starting Strength. Проверены порог, выход из ауры, журнал, два клиента и откат']],
  ['subterranean hunter', ['реализовано', 'Выбор переноса в резерв из окна завершения фазы боя']],
  ['defensive stance', ['реализовано', 'Учитывается в существующем контексте Fire Overwatch']],
  ['hyperspace hunters', ['реализовано', 'После выхода врага из резерва в 18″ Deathmarks могут стрелять только по нему. Проверены лимит за ход, цель, два клиента, повтор и откат. Видимость подтверждают игроки']],
  ['hypersensory abilities', ['реализовано', 'Незанятый Kelermorph стреляет по врагу, завершившему Normal Move, Advance или Fall Back в 8″, и двигается на D6″. Один раз за ход. Проверены два клиента, движение, повтор и откат. Видимость подтверждают игроки']],
  ['devastating charge', ['реализовано', 'Обязательные тесты вовлечённых противников после чарджа. Проверено по сети с откатом']],
  ['terminatus assault', ['реализовано', 'Deathwatch Terminator Squad получает бесплатный переброс чарджа и вызывает обязательные проверки Battle-shock при контакте, с −1 для целей вне Imperium и Chaos. Проверены окно переброса, расход 0 CP, журнал и повтор после отката']],
  ['mobbed', ['реализовано', 'Обязательные тесты вовлечённых Monster/Vehicle с −1 или −2. Обе ветки проверены']],
  ['horrifying visage', ['реализовано', 'Радиальный выбор вовлечённого противника после чарджа модели. Два клиента проверяют встроенный бросок, внешние кубы владельца цели, штраф −1, журнал и откат']],
  ['harbinger of despair', ['реализовано', 'Радиальный выбор цели в 18″ в начале своей фазы. Один тест за ход с возможностью потратить Miracle Die, проверено по сети с откатом']],
  ['neocapacitor shields', ['реализовано', 'Выбор видимого врага в 12″ в начале его Charge, исключая Monster и Vehicle. Сервер проводит Battle-shock и назначает −1 к чарджу до конца хода. Два клиента проверили Miracle Die, повтор и откат. Видимость подтверждает игрок']],
  ['enthralling hypnosis (aura)', ['реализовано', 'Активная форма Fulgrim проверяет Leadership при Fall Back в 6″, включая конец Fight, и при провале запрещает отступление. Выбор формы и откат проверены по сети']],
  ['elevated strider', ['реализовано', 'Стрельба после Advance или Fall Back и выбор кубов Desperate Escape для переброса']],
  ['dynamic efficiency', ['реализовано', 'Сервер проверил разрешение чарджа после Advance или Fall Back на импортированном даташите. Два клиента проверили выбор кубов Desperate Escape, итог броска и откат движения']],
  ['relentless combatants', ['реализовано', 'Triarch Praetorians могут объявить Charge после Fall Back и перебросить Charge без CP. Проверены сетевой переброс, журнал, откат и повтор']],
  ['tears of isha', ['реализовано', 'Радиальный выбор модели Wraith Construct, лечение или возвращение на карту. Проверено по сети с откатом']],
  ['choice samples', ['реализовано', 'Радиальный выбор возвращения модели или получения CP. Обе ветки проверены по сети']],
]);

const reviewed = new Map([
  ['final duty', ['reaction', 'После гибели Gunner с живым Fire Coordinator выбрать цель стрельбы перед снятием модели']],
  ['ecstatic death', ['reaction', 'Ответная атака Daemon Prince после гибели в ближнем бою']],
  ['death blow', ['reaction', 'Ответная атака Winged Tyranid Prime после гибели в ближнем бою']],
  ['guns blazing', ['reaction', 'Выбрать реактивную стрельбу Cypher после атаки по соседнему союзнику']],
  ['one-man army', ['reaction', 'Выбрать реактивную стрельбу Sly Marbo после атаки по соседнему союзнику']],
  ['multi-threat eliminator', ['reaction', 'Выбрать одного Hexmark Destroyer после атаки по соседнему союзнику']],
  ['orders', ['friendly', 'Приказ через Voice of Command. Число приказов с карточки']],
  ['master vox', ['friendly', 'Расширенный радиус выдачи приказа']],
  ['vox-net', ['friendly', 'Расширенный радиус выдачи приказа']],
  ['decisive command', ['friendly', 'Выбор основной цели приказа, проверка дополнительных получателей']],
  ['servo-scribes', ['friendly', 'Дополнительный приказ один раз за бой']],
  ['fleet of foot', ['movement', 'Выбор манёвра Fade Back с особым расходом ресурса']],
  ['quantum invader', ['reserves', 'Специальное окно выхода из резерва']],
  ["powers of the c'tan", ['mode', 'До стрельбы выбрать до двух профилей C’tan Powers']],
  ['pulse jet', ['movement', 'При выборе движения доступен режим Pulse Jet']],
  ['deployment', ['reserves', 'Расстановка составных секций укрепления']],
  ['lord of the planet of the sorcerers', ['mode', 'Доступно дополнительное действие выбора ритуала']],
  ['computational mastermind', ['resource', 'Для каждой подходящей цели выбрать расход или получение YP']],
  ['no escape', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
  ['bane of cowards', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
  ['soporific musk', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
  ['enfeebling miasma', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
  ['grinding line-breaker', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
  ['merciless eradication', ['reaction', 'Показать обязательные тесты Desperate Escape при Fall Back']],
]);

const passive = new Set([
  'attached unit', 'support', 'leader', 'travelling players', 'inquisitorial henchmen', 'navy bodyguard', 'using commissar graves',
  'bodyguard', 'command rod', 'lord castellan', 'vexilla', 'neurostatic interference', 'enginseer', 'fog of dreams',
  'polychromatic camouflage', 'shroud of disease', 'shade weavers', 'haloed in soulfire', 'illusions of tzeentch',
  'simulacrum of the ebon chalice (aura)', 'cruel hunter', 'dark ascension', 'wreathed in shadows (aura, psychic)',
  'a gory path', 'scuttling walker', 'sunderer of fortresses', 'soul trap', 'martial pride', 'get out da way!',
  'grapnel launchers', 'rites of feasting', 'feeder tendrils', 'defensive stance', 'psychic terror',
  'emplacement platform', 'bio-minefield', 'putrefying stink',
  'shield drone', 'instrument of chaos', 'regimental standard',
  'champion of the order of purifiers', 'beacons of rage', 'bloodmaster', 'brutal raider', "cegorach's favour", 'daemon lord of nurgle',
  'dark zealotry', 'diseased malice', 'enhanced warriors', 'feeding frenzy', 'glutton for punishment', 'grim demeanour',
  'macro-extinction protocols', 'merciless judgement', 'ministorum sermon', 'node lash', 'psychic communion', 'psychological saboteur',
  'rage embodied', 'righteous paragons', 'righteous smiting', 'savage exaltation', 'skyhunter', 'stalker', 'storm of retribution',
  'structural analyser', 'tank hunters', 'thundercharge', 'unholy mechanisms', 'visions of suffering', 'volley fire', 'way of the short blade',
  'cry of the wind', 'talonstrike doctrines',
]);

const normalize = value => value.normalize('NFKC').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, '-').replace(/[*_]/g, '');
const lexical = value => normalize(value).toLowerCase().trim();

function classify(item) {
  const { field, name, description } = item;
  const key = lexical(name);
  if (key === 'codex adept') return { groups: ['movement', 'mode'], status: 'реализовано',
    reason: 'Все три доктрины постоянно действуют на собственный отряд носителя и открывают разрешённые сочетания стрельбы, Advance, Fall Back и Charge' };
  if (key === 'overlord' && lexical(item.card) === 'ynnari archon') return { excluded: 'passive_or_dice_only' };
  if (key === 'close-range killers') return { groups: ['damage'], status: 'реализовано', reason: verified.get(key)[1] };
  if (key === 'onslaught' && lexical(item.card) === 'hive tyrant') return {
    groups: ['friendly'], status: 'реализовано', reason: 'Живой Hive Tyrant даёт Assault и Lethal Hits стрелковому оружию всех моделей дружественного отряда Tyranids в 6″. Стрельба после Advance проверена в двух клиентах с подтверждением и откатом',
  };
  const revival = destructionRevivalRules.find(rule => lexical(rule.name) === key);
  if (revival) return { groups: ['models'], status: 'реализовано', reason: verified.get(key)?.[1] ??
    'В конце фазы D6 2+ возвращает модель ' + (revival.wounds === 'full' ? 'с полными ранами' : 'с тремя ранами') +
    ' вне Engagement Range. Проверены вариант карточки, ограничение использования и возвращение. Движок использует контуры баз, корпусов, стен и платформ, учитывает высоту и связность. Карта, журнал, повтор и откат используют общее действие. Для сложных постановок точность ограничена геометрией карты' };
  if (key === 'deployment' && lexical(item.card) === 'aegis defence line') return {
    groups: ['formation'], status: 'реализовано', reason: 'Редактор принимает координаты, размеры, углы и высоту секций. Сервер проверяет число деталей, связность, зазор повреждённых щитов и зону развёртывания. Для расстояний, столкновений и контроля секции образуют одну модель. Видимость учитывает объём каждой секции и разрывы между ними. Проверены оба клиента, повтор и откат. Точный силуэт физической секции подтверждают игроки',
  };
  if (key === 'deployment' && lexical(item.card) === 'convergence of dominion') return {
    groups: ['formation'], status: 'реализовано', reason: 'При выставлении каждая стела должна целиком находиться в 12″ от другой. После подтверждения стелы получают самостоятельные отряды. Проверены дальность, сохранение профилей и суммарных очков',
  };
  if ((key === 'line-breaker' && lexical(item.card) === 'leman russ demolisher') ||
      (key === 'siege shield' && lexical(item.card) === 'chaos vindicator')) return {
    groups: ['mode'], status: 'реализовано', reason: 'Демолишерская пушка сохраняет Blast и стреляет по связанной боем цели, если рядом нет другого дружественного отряда. Игнорируется штраф Hit за нахождение танка в Engagement Range. Проверены варианты Leman Russ и Chaos Vindicator',
  };
  if ((field === 'primarch' || field === 'other') && /\(psyker level \d+\)$/.test(key)) return { excluded: 'passive_or_dice_only' };
  if (key === 'terminatus assault' && item.faction === 'space_marines') return { excluded: 'passive_or_dice_only' };
  if (key === 'death blow' && lexical(item.card) !== 'winged tyranid prime') return { excluded: 'passive_or_dice_only' };
  const restrictedSource = [...postShotImpactRules].find(([name, rule]) => key === lexical(name) && rule.sourceUnit)?.[1].sourceUnit;
  if (key === 'terrifying assault' && lexical(item.card) === 'raptors') return {
    groups: ['morale'], status: 'реализовано', reason: 'В начале Fight радиальный выбор проверяет каждый вражеский отряд в зоне боя одной или нескольких групп Raptors. Внешние кубы владельца цели, результат, журнал и откат проверены на двух клиентах',
  };
  const known = !restrictedSource || lexical(item.card) === lexical(restrictedSource) ? verified.get(key) : undefined;
  if (field === 'other' && (key === 'fire support' && ['Falcon', 'Razorback', 'Chaos Rhino', 'Skorpius Dunerider', 'Goliath Truck'].includes(item.card) ||
      key === 'aggressive deployment' && item.card === 'Manta')) {
    const expires = ['Falcon', 'Razorback'].includes(item.card) ? 'хода' : 'фазы';
    const passengers = item.card === 'Razorback' ? 'отряды Adeptus Astartes' : 'отряды';
    return { groups: ['transport', 'enemy'], status: 'реализовано',
      reason: `После стрельбы выбирает противника, по которому были попадания. До конца ${expires} ${passengers}, высадившиеся из этого транспорта в текущем ходу, перебрасывают Wound по этой цели. Общая проверка действует во встроенном бою и при внешних бросках. Проверены выбор, журнал и откат` };
  }
  if (field === 'weapon') {
    const match = weapons[key];
    if (!match) return { excluded: 'weapon_modifier' };
    const supported = item.weaponSupport;
    const verified = supported?.native && (
      ['precision', 'hazardous'].includes(key) ||
      supported.ranged && ['assault', 'pistol', 'close-quarters'].includes(key) ||
      key === 'extra attacks' && supported.allExtra);
    if (verified) {
      return { groups: [match[0]], status: 'реализовано',
        reason: match[2].replace(/\. (?:Комбинации с|Профили с)[^.]+$/, '') + '. Совместимость профиля проверена загрузчиком и движком атак' };
    }
    return { groups: [match[0]], status: match[1], reason: match[2] };
  }
  if (field === 'invul' || field === 'damaged') return { excluded: 'passive_stat' };
  if (field === 'core' && deadlyDemiseExpression(name)) return { groups: ['damage'], status: 'реализовано',
    reason: 'После уничтожения модели и аварийной высадки владелец бросает пороговый D6. Сервер отдельно разыгрывает формулу для каждого дружественного или вражеского отряда в 6″. Проверены фиксированный урон и все формулы каталога, взрыв после Dataspike, два клиента, повтор и откат' };
  if (field === 'wargear_options') return { excluded: 'roster_equipment' };
  if (passive.has(key)) return { excluded: /^(leader|support|attached unit|bodyguard|travelling players|inquisitorial henchmen|navy bodyguard|using commissar graves)$/.test(key)
    ? 'roster_only' : 'passive_or_dice_only' };
  if (field === 'other' && forcedEscapeRules.has(key) && /desperate escape/i.test(normalize(description))) {
    const forced = forcedEscapeRules.get(key).forcedTest;
    return { groups: ['movement', 'restricted'], status: 'реализовано',
      reason: forced ? 'Обязательный Desperate Escape действует и при реактивном Fall Back. Проверены дистанция, источник, исключения Monster/Vehicle, штраф Battle-shock и бросок после движения. Два клиента проверили обычный и реактивный Fall Back с откатом' :
        'Обязательный Desperate Escape, штраф к Hazard для Battle-shocked и исключения по карточке. Проведены нативные проверки вариантов и двухклиентская проверка общего окна Fall Back с откатом' };
  }
  const override = reviewed.get(key);
  if (override) return { groups: [override[0]], status: known?.[0] ?? 'нет', reason: known?.[1] ?? override[1] };
  if (field === 'weapon_profile_choice') return item.weaponSupport?.nativeAlternatives
    ? { groups: ['mode'], status: 'реализовано',
      reason: 'Профили одного оружия делят число экземпляров каждой модели. Выбранный профиль Extra Attacks разыгрывается вместе с основным оружием. Для Hunter проверяется цель Monster/Vehicle' }
    : { groups: ['mode'], status: 'частично', reason: 'Выбор поддерживаемых профилей при объявлении атаки. Для этой группы остаются неоднозначные или неподдерживаемые свойства' };
  if (field === 'primarch' && !(item.card === 'Raider' && key === 'vanguard of the dark city')) {
    return { groups: ['mode'], status: known?.[0] ?? 'нет', reason: known?.[1] ?? 'Выбор активного варианта способности и сохранение длительности' };
  }
  if (field === 'primarch_option' && /psychic level \d/i.test(name)) return { groups: ['mode'], status: known?.[0] ?? 'нет',
    reason: known?.[1] ?? 'Выбор психического действия в допустимый момент, отдельный бросок с риском Battle-shock' };
  if ((field === 'transport' || field === 'special' && key === 'transport') && [
    'falcon', 'wave serpent', 'ynnari raider', 'inquisitorial chimera', 'tidewall shieldline',
    'orion assault dropship', 'ghost ark', 'night scythe', 'mastodon', 'harridan', 'hierophant', 'stormraven gunship',
  ].includes(lexical(item.card))) return { groups: ['transport'], status: 'реализовано',
    reason: 'Профиль GDC задаёт допустимых пассажиров, вместимость и раздельные квоты. Те же ограничения проверяются при формировании и посадке в игре' };
  if ((field === 'transport' || field === 'special' && key === 'transport') && item.card === 'Manta') {
    return { groups: ['transport'], status: 'реализовано', reason: 'Три отдельные квоты на пехоту, технику и Battlesuit с пределом W9. Devilfish сохраняет пассажиров в Manta, включая формирования и лимит резервов. Проверены Combat Disembark при высадке из только что выставленного Devilfish, потеря вложенного груза при невозможной аварийной высадке и сетевой откат' };
  }
  if ((field === 'transport' || field === 'special' && key === 'transport') && [
    'immolator', 'sisters of battle immolator', 'venom', 'ynnari venom', 'kapricus carrier', 'sagitaur',
  ].includes(lexical(item.card))) return { groups: ['transport', 'formation'], status: 'реализовано',
    reason: 'Выбор конкретного транспорта и двух равных отделений, обязательная посадка одного из них. Leader и Support переносятся целиком со своими очками и улучшениями. Cherub доступен выбранному отделению. Проверены шесть карточек, журнал и откат Immolator' };
  const checkedCargoProfiles = {
    adeptasororitas: 'Sororitas Rhino', adeptuscustodes: 'Anathema Psykana Rhino', adeptusmechanicus: 'Archaeopter Transvector|Skorpius Dunerider',
    aeldari: 'Starweaver', agents: 'Corvus Blackstar|Imperial Rhino',
    astramilitarum: 'Banehammer|Centaur RSV|Chimera|Doomhammer|Stormlord|Taurox|Taurox Prime|Valkyrie',
    chaos_spacemarines: 'Chaos Land Raider|Chaos Rhino', deathguard: 'Chaos Land Raider|Chaos Rhino', deathwatch: 'Corvus Blackstar',
    drukhari: 'Raider', emperors_children: 'Chaos Land Raider|Chaos Rhino',
    greyknights: 'Grey Knights Thunderhawk Gunship|Land Raider|Land Raider Crusader|Land Raider Redeemer|Razorback|Rhino',
    gsc: 'Goliath Rockgrinder|Goliath Truck', orks: 'Gargantuan Squiggoth', space_marines: 'Thunderhawk Gunship',
    tau: 'Devilfish|Tidewall Droneport|Tidewall Gunrig', thousandsons: 'Chaos Land Raider|Chaos Rhino', tyranids: 'Tyrannocyte',
    votann: 'Hekaton Land Fortress', worldeaters: 'Chaos Land Raider|Chaos Rhino',
  };
  if (field === 'transport' && checkedCargoProfiles[item.faction]?.split('|').some(card => lexical(card) === lexical(item.card))) {
    return { groups: ['transport'], status: 'реализовано',
      reason: 'Проверены вместимость, разрешённые пассажиры, исключения и расход мест для этого варианта GDC. Посадка и высадка используют эти ограничения. Для общей проверки возможности высадки доступны построения на карте. При сложной геометрии отсутствие места и ближайшие позиции Emergency подтверждает игрок' };
  }
  if (field === 'transport') return { groups: ['transport'], status: 'частично',
    reason: 'Посадка, запрет обычной высадки в фазу посадки, Hazard Rolls до Combat и Emergency Disembark. Для одиночного пассажира с круглыми основаниями на ровном поле движок находит ближайшее место Emergency и проверяет невозможность Tactical перед Combat. Для отрядов, смешанных контуров и рельефа найденное легальное построение Tactical блокирует Combat, а найденное построение Emergency исключает уничтожение пассажира. Место вне боя имеет приоритет. При отсутствии найденного построения или спорной ближайшей позиции требуется подтверждение игрока' };
  if (field === 'special' && key === 'transport' && [
    'coronus grav-carrier', 'impulsor', 'repulsor', 'repulsor executioner', 'battlewagon', "big'ed bossbunka", 'gorkanaut',
    'gunwagon', 'hunta rig', 'kill rig', 'morkanaut', 'stompa', 'trukk', 'drop pod', 'land raider', 'land raider crusader',
    'land raider redeemer', 'rhino',
  ].includes(lexical(item.card)) && ['adeptuscustodes', 'blacktemplar', 'orks', 'space_marines'].includes(item.faction)) {
    return { groups: ['transport'], status: 'реализовано', reason: 'Проверен импорт вместимости, ограничений пассажиров и веса мест для этого варианта карточки. Посадка и высадка используют эти данные' };
  }
  if (key === 'daemon primarch of slaanesh' && item.card === 'Fulgrim') return { groups: ['mode', 'reaction'], status: 'реализовано',
    reason: 'Три формы Fulgrim с уведомлением в начале чужой командной фазы, применением эффектов и сетевым откатом выбора' };
  const common = core.find(([pattern]) => pattern.test(name));
  if (common && (field === 'core' || field === 'faction')) return { groups: [common[1]], status: common[2], reason: common[3] };
  if (field === 'core') return { excluded: 'passive_core' };
  if (field === 'faction') {
    if (['Assigned Agents', 'Disparate Paths'].includes(name)) return { excluded: 'roster_only' };
    const rule = faction[name];
    return rule ? { groups: [rule[0]], status: known?.[0] ?? 'нет', reason: known?.[1] ?? rule[1] } : { excluded: 'passive_or_reference_faction' };
  }
  const rule = normalize(description);
  if ([...stratagemDiscountRules.keys()].some(name => lexical(name) === key) && /reduce the cp cost.*by 1/i.test(rule)) {
    return { groups: ['stratagem'], status: 'реализовано',
      reason: 'Скидка 1 CP применяется к встроенным стратагемам и записям карточек GDC. Проверены условия каждого носителя, лимит раунда по армии или модели, дальность, скидка через вторую цель, цели в резерве и сразу после уничтожения, журнал, повтор и откат. У отдельных внешних стратагем игрок сверяет особые условия и разыгрывает их эффект по карточке' };
  }
  if (['aethersails', 'flank speed', 'revenant jet pack', 'translocation shroud', 'whirling death'].includes(key) &&
      /do not make an advance roll/i.test(rule)) {
    return { groups: ['movement'], status: 'реализовано',
      reason: 'Advance использует фиксированную дистанцию без броска. Сервер проверяет проход через местность у Translocation Shroud и вертикальный участок при живом Bodyguard у Jain Zar. Два клиента проверяют радиальное действие, журнал и откат каждого варианта' };
  }
  if (item.card === 'Raider') {
    const variants = {
      'vanguard of the dark city': ['mode', 'реализовано', 'В начале своей командной фазы выбирает один из четырёх режимов. Проверены сеть и откат'],
      'masters of the shadowed sky': ['objectives', 'реализовано', 'При пассажирах Kabalite Warriors закрепляет контролируемую цель. Проверены сеть и откат'],
      'speed of the kill': ['transport', 'реализовано', 'Wyches высаживаются целиком в 6″ с ограничениями выбранного типа высадки. Два клиента проверяют Tactical вне обычных 3″, журнал, возврат на борт и повтор после отката'],
      'visions of butchery': ['mode', 'реализовано', 'Живые Wracks на борту увеличивают Attacks только у Bladevanes and chainsnares. Внешний бой показывает бонус. Два клиента проверяют разделение увеличенного пула и повтор после отката'],
      'aethersails': ['movement', 'реализовано', 'При пассажирах Drukhari доступны перебросы Advance и Charge без CP. Два клиента проверяют Advance, журнал, восстановление исходного броска и повтор после отката'],
    };
    const variant = variants[key];
    if (variant) return { groups: [variant[0]], status: variant[1], reason: variant[2] };
  }
  if (securedObjectiveRules.some(name => lexical(name) === key) && /objective marker remains under your control/i.test(rule)) {
    return { groups: ['objectives'], status: 'реализовано',
      reason: 'В конце своей Command автоматически закрепляется контролируемая цель. Удержание сохраняется при равном OC до превосходства соперника в конце фазы. Проверены все карточки, включая Sadistic Raiders из транспорта и Ancient Collector у присоединённого лидера. Сетевой сценарий Shock Troops с откатом' };
  }
  const crossedImpact = moveImpactRules.find(impact => 'crossed' in impact && proximityMoveRuleKey(impact.name) === proximityMoveRuleKey(name));
  if (crossedImpact && /moved over/i.test(rule)) {
    return { groups: ['movement', crossedImpact.name === 'Flying Horror' ? 'morale' : crossedImpact.name === 'Flame-wreathed' ? 'timed' : 'damage'],
      status: 'реализовано', reason: 'Маршрут определяет допустимые цели. Серверные варианты Normal/Advance, ограничения цели и разрешение эффекта. Сетевой сценарий Swooping Predator с откатом' };
  }
  if (moveImpactRules.some(impact => !('crossed' in impact) && proximityMoveRuleKey(impact.name) === proximityMoveRuleKey(name)) &&
      /mortal\s+wounds?/i.test(rule)) {
    if (/^bomb squigs?$/.test(proximityMoveRuleKey(name))) return { groups: ['damage', 'enemy', 'timed'], status: 'реализовано',
      reason: 'После Normal в своей Movement выбирается цель в 12″ с подтверждением видимости. Бросок 3+ наносит D3 смертельных ран. Проверены четыре карточки, лимиты расхода, права Kommandos после разделения и жетоны Breaka Boyz с откатом на двух клиентах' };
    if (key === 'plunder') return { groups: ['damage', 'enemy', 'timed'], status: 'реализовано',
      reason: 'После Normal в Movement и после реактивного Normal выбирается видимая цель в 12″, бросок 2+ наносит D3+1 смертельных ран. Реакция проверена на двух клиентах с журналом и откатом. Scouts является отдельным видом движения по Core Rules 24.32' };
    if (key === 'demolition run' || key === 'grenade pack flyover') return {
      groups: ['damage', 'enemy', 'timed'], status: 'реализовано', reason: known[1],
    };
    return { groups: ['damage', 'enemy', 'timed'], status: 'частично',
      reason: 'Радиальный выбор в конце подходящего перемещения, автоматические дальность и броски. Игрок подтверждает видимость. Сетевые сценарии Demolition Run и Bomb Squigs с откатом' };
  }
  if (chargeImpactRules.some(impact => lexical(impact.name) === key) && /(?:ends?|makes?)\s+a\s+charge\s+move/i.test(rule) &&
      /mortal\s+wounds?/i.test(rule)) {
    return { groups: key === 'kroot linebreakers' ? ['damage', 'morale', 'enemy'] : ['damage', 'enemy'],
      status: 'реализовано',
      reason: key === 'crushing charge' ? 'Проверены бесплатный переброс чарджа, обязательный выбор вовлечённого врага и D3 смертельных ран за каждый 4+ на D6 модели в бою с целью' :
        'Радиальный выбор связанного противника после чарджа, броски и распределение смертельных ран. Владелец выбирает порядок нескольких эффектов. Проверены все варианты, сетевые сценарии с журналом и откатом' };
  }
  if (field === 'wargear' && key === 'resurrection orb') {
    return { groups: item.card === 'Catacomb Command Barge' ? ['models', 'friendly', 'timed'] : ['models', 'timed'],
      status: 'реализовано',
      reason: item.card === 'Catacomb Command Barge'
        ? 'В конце фазы выбирает подходящую дружественную цель в 6″ для Reanimation Protocols на D6. Проверены экипировка, общий лимит в ход, сеть и откат'
        : 'В конце фазы активирует Reanimation Protocols на D6 для своего отряда раз за битву. Проверены экипировка, лимит армии в ход, резерв и вместимость транспорта, оба клиента, журнал и откат' };
  }
  if (field === 'wargear' && /narthecium$/.test(key) && /return 1 destroyed model/i.test(rule)) {
    return { groups: ['models'], status: 'реализовано',
      reason: 'Выбор допустимого носителя и возвращение обычной модели на карту, в резерв или в транспорт при наличии места. Проверены три даташита и сетевой сценарий Brotherhood Terminator Squad' };
  }
  if (/^narthecium\b/.test(key) && /D3\+1/i.test(rule)) {
    return { groups: ['models'], status: 'реализовано',
      reason: 'Живой медик запускает D3+1 лечения, затем возвращает обычные модели. Проверены три даташита, резерв, вместимость транспорта, возврат модели на два клиента, журнал и откат' };
  }
  if (field === 'other' && ['self-repair mechanisms', 'repair auto-simulacra', 'unstoppable monster', 'regenerating monstrosities'].includes(key)) {
    return { groups: ['models'], status: 'реализовано',
      reason: key === 'regenerating monstrosities' ? 'Выбор раненой модели при нескольких кандидатах на поле и в резерве. Проверено по сети с откатом и с выбором AI' :
        'Автоматическое восстановление D3 в заданный момент Command на поле и в резерве. Проверены обе стороны и границы фазы' };
  }
  if (field === 'other' && repairRuleNames.has(proximityMoveRuleKey(name)) && /regains up to d3/i.test(rule)) {
    return { groups: ['friendly', 'models'], status: 'реализовано',
      reason: key === 'forgewrought expertise' ? 'В конце Movement дальность проверяется до отряда, затем выбирается его раненая модель. Ironkin Assistant даёт фиксированные 3 раны. Проверены лимит отряда, карта, журнал и откат' :
        'Проверены допустимая модель, дальность, окно фазы, лимит повторного ремонта и временный эффект карточки. Technomancer и Enginseer Adeptus Mechanicus проверены по сети с откатом' };
  }
  if (key === 'fortification' && /desperate escape|hazard rolls/i.test(rule)) return { groups: ['restricted', 'movement'], status: 'реализовано',
    reason: 'Стрельба по врагу, связанному только с Fortifications, доступна с −1 к Hit, кроме Close-quarters. При Fall Back отряд без Battle-shock автоматически проходит Hazard. Проверены оба эффекта и маршрут через модель' };
  if (field === 'other' && rileByMovementRules.has(proximityMoveRuleKey(name)) && /riled up/i.test(rule)) {
    const verified = ['Nazdreg', 'Beastboss', 'Beastboss on Squigosaur', 'Warboss', 'Warboss in Mega Armour', 'Deffkilla Wartrike'].includes(item.card);
    return { groups: ['friendly'], status: verified ? 'реализовано' : 'частично',
      reason: 'Выбор подходящего отряда в 6″ при начале или завершении движения, снятие Battle-shock и riled up. Для Deffkilla Wartrike эффект включает пассажиров. Проверены сеть, журнал и откат' };
  }
  if (field === 'other' && proximityMoveRuleKey(name) === 'makari, hoist dat banner!' && /riled up/i.test(rule)) {
    return { groups: ['friendly'], status: 'реализовано',
      reason: 'Радиальный выбор отрядов с лимитом по номеру раунда. Riled up применяется без снятия Battle-shock. Проверены сеть, журнал и откат' };
  }
  if (field === 'other' && key === 'idol of belligerence' && /riled up/i.test(rule)) {
    return { groups: ['transport'], status: 'реализовано',
      reason: 'Riled up применяется к высадившимся пассажирам Stompa без снятия Battle-shock. Проверены сеть, журнал и откат' };
  }
  if (field === 'other' && key === 'rapid deployment' && ['Taurox', 'Inquisitorial Chimera', 'Devilfish'].includes(item.card)) {
    return { groups: ['transport', 'movement'], status: 'реализовано',
      reason: 'После завершённого Advance автоматически предлагается Shock Disembark по актуальной карточке. Проверены три импортированных карточки, запрет Charge, журнал и двухклиентский откат Taurox' };
  }
  if (field === 'wargear' && key.startsWith('drakolithe') && /enemy unit ends a move within 8/i.test(rule)) {
    return { groups: ['reaction', 'damage'], status: 'реализовано',
      reason: 'Учёт жетонов снаряжения, радиальное применение, выбор получателя смертельной раны и откат. Проверено для обоих даташитов' };
  }
  if (known && ['devastating charge', 'terminatus assault', 'mobbed', 'horrifying visage'].includes(key)) {
    return { groups: key === 'horrifying visage' ? ['reaction', 'morale', 'enemy'] : ['morale'], status: known[0], reason: known[1] };
  }
  if (known && key === 'neocapacitor shields') return { groups: ['reaction', 'morale', 'enemy'], status: known[0], reason: known[1] };
  if (known && key === 'black rage') return { groups: ['movement', 'restricted'], status: known[0], reason: known[1] };
  if (field === 'other' && proximityMoveRuleKey(name) === "pilin' out" && /enemy unit ends a move within 8/i.test(rule)) {
    return { groups: ['reaction', 'transport'], status: 'реализовано',
      reason: 'Уведомление владельцу, выбор в меню Trukk и Rapid Disembark на карте. Сетевой сценарий с откатом проверен' };
  }
  if (field === 'other' && proximityMoveRules.has(proximityMoveRuleKey(name)) && /enemy unit ends a move within 8/i.test(rule)) {
    return { groups: ['reaction', 'movement'], status: 'реализовано',
      reason: 'Уведомление, радиальное меню и нормальное движение в чужую фазу. Сетевой сценарий проверен для этой способности' };
  }
  if (/\b(?:cannot be (?:given enhancements|your warlord)|must be your warlord|army can only include|cannot include more than|can be attached to the following)\b/i.test(rule)) {
    return { excluded: 'roster_only' };
  }
  const groups = Object.entries(patterns).filter(([, pattern]) => pattern.test(rule)).map(([group]) => group);
  if (known) return { groups: groups.length ? groups : ['timed'], status: known[0], reason: known[1] };
  if (groups.length && groups.every(group => ['stratagem', 'restricted', 'formation', 'morale'].includes(group)) &&
      !/\b(?:you can|you may|select|choose|must take|becomes battle-shocked|can use|can make)\b/i.test(rule)) {
    return { excluded: 'passive_or_dice_only' };
  }
  if (groups.length) return { groups, status: 'нет', reason: groups.includes('reaction') ? 'Уведомление владельцу и действие в окне реакции' :
    groups[0] === 'formation' ? 'Контекст подготовки ростера или расстановки' : 'Выбор или отдельное изменение состояния через контекст действия' };
  if (/\b(?:can|may|must) (?:perform|attempt|issue|declare|take|make|spend|place|choose|select|move)\b|\b(?:select|choose) (?:one|a|any|up to)\b/i.test(rule) &&
      !/\b(?:re-roll|characteristic|save rolls?|hit rolls?|wound rolls?|keyword|benefit of cover)\b/i.test(rule)) {
    return { review: 'Нет явного попадания в схему. Проверить применение вручную' };
  }
  return { excluded: 'passive_or_dice_only' };
}

function brief(text) {
  return normalize(text).replace(/\s+/g, ' ').trim().slice(0, 340);
}

const items = [];
const sourcePaths = new Set();
let indexedCards = 0;
let excludedLegends = 0;
for (const { id, count } of manifest.files) {
  const path = `${manifest.commit}/${id}.json`;
  const source = JSON.parse(readFileSync(new URL(path, data), 'utf8'));
  const armyRules = new Map((source.rules?.army ?? []).map((rule, index) => [lexical(rule.name.en), {
    text: rule.rules.map(block => block.text?.en).filter(text => text && text !== '-').join(' '), index,
  }]));
  if (source.datasheets.length !== count) throw new Error(`Manifest mismatch: ${id}`);
  for (const [index, card] of source.datasheets.entries()) {
    if (card.isLegends || card.legends || legends.excluded[id]?.[card.id]) {
      excludedLegends++;
      continue;
    }
    if (source.isCombatPatrol || card.isCombatPatrol) continue;
    if (!inventoryKeys.delete(`${id}.json#${card.id}`)) throw new Error(`Unlisted or duplicate profile: ${id}/${card.id}`);
    indexedCards++;
    const push = (field, name, description, pointer, weaponSupport) => {
      const rule = field === 'faction' ? armyRules.get(lexical(name)) : undefined;
      const sourcePath = `${path}#/datasheets/${index}/${pointer}`;
      if (sourcePaths.has(sourcePath)) throw new Error(`Duplicate source pointer: ${sourcePath}`);
      sourcePaths.add(sourcePath);
      items.push({ faction: id, card: card.name.en, id: card.id, field, name,
        description: description ?? rule?.text ?? '', source: sourcePath,
        ruleSource: rule && `${path}#/rules/army/${rule.index}`, weaponSupport });
    };
    for (const [field, values] of Object.entries(card.abilities ?? {})) {
      if (!Array.isArray(values)) {
        push(field, field === 'damaged' ? values.range?.en ?? 'Damaged' : 'Invulnerable save', values.description?.en, `abilities/${field}`);
        continue;
      }
      for (const [ability, entry] of values.entries()) {
        const pointer = `abilities/${field}/${ability}`;
        push(field, entry.name.en, entry.description?.en, pointer);
        for (const [option, effect] of (entry.abilities ?? []).entries()) {
          push('primarch_option', effect.name.en, effect.description?.en, `${pointer}/abilities/${option}`);
        }
      }
    }
    if (card.transport?.en) push('transport', 'Transport', card.transport.en, 'transport');
    for (const [index, option] of (card.wargearOptions ?? []).entries()) {
      push('wargear_options', option.instruction?.en ?? 'Wargear options', '', `wargearOptions/${index}`);
    }
    const supportedExtraAttacks = (card.meleeWeapons ?? []).flatMap(weapon => weapon.profiles)
      .filter(profile => profile.keywords?.some(rule => lexical(rule) === 'extra attacks'))
      .every(profile => {
        const weapon = weaponFromStats(profile, profile.name.en, 1);
        return weapon && supportsAutomaticMelee(weapon);
      });
    for (const field of ['rangedWeapons', 'meleeWeapons']) {
      for (const [weapon, entry] of (card[field] ?? []).entries()) {
        if (entry.profiles.length > 1) {
          const names = entry.profiles.map(profile => deathwingChainfistName(card.id, profile.name.en, profile.attacks ?? profile.a, profile.strength ?? profile.s));
          const nativeAlternatives = new Set(names.map(lexical)).size === names.length && entry.profiles.every((profile, index) => {
            const weaponProfile = weaponFromStats(profile, names[index], 1);
            const ability = weaponProfile && automaticWeaponAbilities(weaponProfile);
            return ability && !ability.oneShot &&
              (field === 'rangedWeapons' ? supportsAutomaticShooting(weaponProfile) : supportsAutomaticMelee(weaponProfile));
          });
          push('weapon_profile_choice', names.join(' / '), '', `${field}/${weapon}`, { nativeAlternatives });
        }
        for (const [profile, entryProfile] of entry.profiles.entries()) {
          const weaponProfile = weaponFromStats(entryProfile, entryProfile.name.en, 1);
          const ranged = field === 'rangedWeapons';
          const native = weaponProfile && (ranged ? supportsAutomaticShooting(weaponProfile) : supportsAutomaticMelee(weaponProfile));
          const weaponSupport = { ranged, native, allExtra: !ranged && supportedExtraAttacks };
          for (const [keyword, rule] of (entryProfile.keywords ?? []).entries()) {
            const pointer = `${field}/${weapon}/profiles/${profile}/keywords/${keyword}`;
            push('weapon', rule, entryProfile.name.en, pointer, weaponSupport);
          }
        }
      }
    }
  }
}
if (inventoryKeys.size || indexedCards !== inventory.length) throw new Error(`Inventory mismatch: ${indexedCards} vs ${inventory.length}`);

function tsv(rows) {
  return rows.map(row => row.map(value => String(value ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n') + '\n';
}
const ledger = [['faction', 'datasheet', 'datasheet_id', 'field', 'ability', 'decision', 'mechanics', 'status', 'source']];
const actions = [['mechanism', 'family', 'also', 'faction', 'datasheet', 'datasheet_id', 'ability', 'trigger', 'target', 'action', 'surface',
  'interface_reason', 'status', 'source', 'army_rule_source']];
const review = [['faction', 'datasheet', 'datasheet_id', 'field', 'ability', 'reason', 'source']];
const groupCounts = new Map();
const families = new Map();

const sharedActions = [
  [/^Pilin[’'] Out\./i, 'reactive_transport_disembark'],
  [/desperate escape test/i, 'desperate_escape_at_fall_back'],
  [/\b(?:officer|order)\b/i, 'issue_order'],
  [/\b(?:deadly demise|explode)\b/i, 'death_damage'],
  [/\b(?:fight after|fight on death|shoot on death|before .*removed from play)\b/i, 'death_reaction'],
  [/\b(?:repair|regain|restore|heal)\b[^.!?]{0,100}\b(?:lost )?wounds?\b/i, 'restore_wounds'],
  [/\b(?:return|revive)\b[^.!?]{0,100}\bdestroyed models?\b/i, 'return_destroyed_model'],
  [/\b(?:return|remove|placed?)\b[^.!?]{0,100}\b(?:strategic reserves|from the battlefield)\b/i, 'reposition_via_reserves'],
  [/\b(?:sticky objectives|remains under your control|remains under your army.s control)\b/i, 'retain_objective_control'],
  [/\b(?:select|choose)\b[^.!?]{0,80}\benemy\b[^.!?]{0,140}\bbattle[- ]shock\b/i, 'enemy_battle_shock_test'],
  [/\b(?:surge move|fade back|normal move of up to)\b/i, 'reactive_move'],
  [/\b(?:firing deck|embarked models?[^.!?]{0,30}weapon)\b/i, 'borrow_passenger_weapon'],
  [/\b(?:reinforcements|strategic reserves|deep strike)\b/i, 'reserve_entry_or_restriction'],
  [/\b(?:psychic roll|psychic level)\b/i, 'activate_psychic_power'],
  [/\b(?:fire overwatch|overwatch)\b/i, 'overwatch'],
  [/\b(?:ends? (?:a|its) charge move|after (?:charg(?:e|ing)|a charge))\b[^.!?]{0,130}\bbattle[- ]shock\b/i, 'post_charge_battle_shock'],
  [/\b(?:see|visible)\b[^.!?]{0,100}\b(?:mortal wounds?|damage)\b/i, 'selected_target_direct_damage'],
  [/\b(?:advance|normal|fall[- ]back) move\b[^.!?]{0,120}\b(?:mortal wounds?|moved over)\b/i, 'movement_damage'],
  [/\b(?:select|choose)\b[^.!?]{0,80}\benemy\b/i, 'select_enemy_effect'],
  [/\b(?:select|choose)\b[^.!?]{0,80}\b(?:friendly|from your army)\b/i, 'select_friendly_effect'],
];

function actionFamily(item, group) {
  if (item.field === 'weapon') return 'weapon_' + lexical(item.name).replace(/[^a-z]+/g, '_');
  if (item.field === 'weapon_profile_choice') return 'weapon_profile_selection';
  const key = lexical(item.name);
  if (destructionRevivalRules.some(rule => lexical(rule.name) === key)) return 'end_of_phase_model_revival';
  if (['guns blazing', 'one-man army', 'multi-threat eliminator'].includes(key)) return 'shoot_after_attacks_against_nearby_ally';
  const text = `${item.name}. ${brief(item.description)}`;
  return sharedActions.find(([pattern]) => pattern.test(text))?.[1] ?? group + '_' +
    lexical(item.name).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, '');
}

function surface(item, groups) {
  if (lexical(item.name) === 'daemonic patrons') return 'радиальное меню + контекст атаки';
  if (destructionRevivalRules.some(rule => lexical(rule.name) === lexical(item.name))) return 'окно конца фазы + карта';
  if (['devastating charge', 'terminatus assault', 'mobbed'].includes(lexical(item.name))) return 'автоматически после чарджа';
  if (groups.includes('reaction')) return 'уведомление + радиальное меню';
  if (item.field === 'weapon' || item.field === 'weapon_profile_choice' || groups.includes('damage') && /precision|close.range killers/i.test(item.name)) return 'контекст атаки';
  if (groups[0] === 'formation') return 'подготовка партии';
  if (item.field === 'faction' && ['Waaagh!', 'Blessings of Khorne', 'Combat Doctrines', 'Shadow in the Warp'].includes(item.name)) return 'окно фазы или раунда';
  if (groups[0] === 'reserves' || groups[0] === 'movement' || groups[0] === 'transport') return 'радиальное меню + карта';
  return 'радиальное меню или окно фазы';
}

for (const item of items) {
  const { faction, card, id, field, name, description, source, ruleSource } = item;
  const { groups, status, reason, excluded, review: note } = classify(item);
  ledger.push([faction, card, id, field, name, groups ? 'include' : excluded ?? 'review', groups?.join(' | '), status, source]);
  if (note) review.push([faction, card, id, field, name, note, source]);
  if (!groups) continue;
  groupCounts.set(groups[0], (groupCounts.get(groups[0]) ?? 0) + 1);
  const rule = brief(description);
  const trigger = rule.match(/\b(?:at the (?:start|end)|in (?:your|either player|the)|when|each time|once per|while|before|after)\b[^,.;]{5,135}/i)?.[0];
  const target = rule.match(/\b(?:select|choose|pick|nominate|designate|target|each)\b[^.!?;]{5,125}/i)?.[0];
  const family = actionFamily(item, groups[0]);
  const touch = surface(item, groups);
  const same = families.get(family) ?? { count: 0, groups: new Set(), statuses: new Set(), surfaces: new Set(), examples: new Set() };
  same.count++;
  same.groups.add(groupNames[groups[0]]);
  same.statuses.add(status);
  same.surfaces.add(touch);
  if (same.examples.size < 5) same.examples.add(`${faction}/${card}/${name}`);
  families.set(family, same);
  actions.push([groups[0], family, groups.slice(1).join(' | '), faction, card, id, name,
    trigger ?? (field === 'weapon' ? 'Объявление или разрешение атаки' : 'См. указанное правило'),
    target ?? (field === 'weapon' ? rule : 'См. условия правила'), rule || reason, touch, reason, status, source, ruleSource]);
}
actions.splice(1, actions.length - 1, ...actions.slice(1).sort((a, b) => a[0].localeCompare(b[0]) ||
  a[1].localeCompare(b[1]) || a[3].localeCompare(b[3]) || a[4].localeCompare(b[4])));

mkdirSync(output, { recursive: true });
writeFileSync(new URL('radial-abilities.tsv', output), tsv(actions));
writeFileSync(new URL('radial-ability-ledger.tsv', output), tsv(ledger));
writeFileSync(new URL('radial-ability-review.tsv', output), tsv(review));
writeFileSync(new URL('radial-mechanisms.tsv', output), tsv([
  ['family', 'mechanisms', 'entries', 'status', 'surface', 'examples'],
  ...[...families].sort(([a], [b]) => a.localeCompare(b)).map(([family, group]) => [family, [...group.groups].join(' | '), group.count,
    [...group.statuses].join(' | '), [...group.surfaces].join(' | '), [...group.examples].join(' | ')]),
]));
console.log(JSON.stringify({ commit: manifest.commit, factions: manifest.files.length, cards: indexedCards, excludedLegends, entries: items.length,
  included: actions.length - 1, families: families.size, unresolved: review.length - 1, groups: Object.fromEntries(groupCounts) }, null, 2));
