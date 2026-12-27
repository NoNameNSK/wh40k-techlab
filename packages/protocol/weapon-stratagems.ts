export const rangedLethalStratagemNames = [
  'Lethal Dosage', 'Purging Fire', 'Close-range Shoot-out', 'Skirling Magicks', 'Headhunter Doctrine', 'No Shot Wasted',
] as const;

export type RangedLethalStratagem = typeof rangedLethalStratagemNames[number];

export const postShotStratagems = {
  'Pulse Onslaught': { id: '9cacb8fa-e5e5-5868-9e5b-21a8cb2340bd', detachment: 'Mont’ka', cost: 2,
    keyword: 'T’AU EMPIRE', requires: ['INFANTRY'], excludedKeyword: 'KROOT' },
  'Nanosaturation': { id: '87472d72-c476-54a5-b519-292a20f13eb4', detachment: 'Hand of the Dynasty', cost: 1,
    keyword: 'NECRONS', anyKeyword: ['IMMORTALS', 'NECRON WARRIORS'], reprisal: 'targeted', snapOnly: true },
  'Suppress and Overwhelm': { id: '224cdb27-ab21-543a-93b9-bcb72cf8f4c3', detachment: 'Brood Brothers Auxilia', cost: 1,
    keyword: 'ASTRA MILITARUM' },
  'Avenge the Star Children': { id: 'b15023ae-96cf-5d68-b5dd-b909c38f16d1', detachment: 'Final Day', cost: 1,
    keyword: 'TYRANIDS', requires: ['CHARACTER'], afterLoss: true, wholeUnitLoss: true },
  'Saintly Paroxysm': { id: 'e0c764dc-5a0a-52bd-a323-d8654e1445cb', detachment: 'Biosanctic Broodsurge', cost: 1,
    keyword: 'GENESTEALER CULTS', requires: ['CHARACTER'], afterLoss: true },
  'Vengeance Flare': { id: '56b23298-990f-5efe-8c82-597ca3b70e04', detachment: 'Brandfast Oathband', cost: 1,
    keyword: 'LEAGUES OF VOTANN', requires: ['INFANTRY'], reprisal: 'hit' },
  'Tectonic Fracture': { id: 'dc25e8a5-f6d1-5588-8257-9d6a4c3cc854', detachment: 'Dêlve Assault Shift', cost: 1,
    keyword: 'CTHONIAN EARTHSHAKERS' },
  'Delayed-Fire Rounds': { id: '8acf56fe-c052-550b-938c-d368754825fa', detachment: 'Hearthfyre Arsenal', cost: 1,
    keyword: 'LEAGUES OF VOTANN', anyKeyword: ['BRÔKHYR', 'IRONKIN STEELJACKS', 'ARKANYST EVALUATOR'] },
  'Gun-crazy Show-offs': { id: 'd69da10d-e1e9-5e4e-a332-35c5a50b22cb', detachment: 'Wreckas', cost: 1,
    keyword: 'ORKS', anyKeyword: ['FLASH GITZ', 'TANKBUSTAS'], reprisal: 'hit' },
  'Psy‑chaff Volley': { id: '640647d3-2bc8-5a99-84a8-ed894365df56', detachment: 'Null Maiden Vigil', cost: 1,
    keyword: 'ANATHEMA PSYKANA', unitName: 'Prosecutor Squad' },
  'Eldritch Suppression': { id: '8c6721c5-f419-5008-a30a-160ad956bbb1', detachment: 'Path of the Outcast', cost: 1,
    keyword: 'AELDARI', anyKeyword: ['RANGERS', 'SHROUD RUNNERS'] },
  'Casting Back the Veil': { id: '22df6fef-42f7-5732-9583-4e4dcd4bbb69', detachment: 'Path of the Outcast', cost: 1,
    keyword: 'AELDARI', anyKeyword: ['RANGERS', 'SHROUD RUNNERS'] },
  'Shattering Salvo': { id: 'daf4076e-2255-5ff9-bfdc-cffdd53ab113', detachment: 'Steel Hammer', cost: 1,
    keyword: 'ASTRA MILITARUM', requires: ['TITANIC'] },
  'Withering Firepower': { id: 'ec76a168-720d-5daa-b8de-ade3278fa692', detachment: 'Steel Hammer', cost: 1,
    keyword: 'ASTRA MILITARUM', requires: ['VEHICLE'] },
  'Intimidating Reminder': { id: '80be9ee3-77ef-5ad0-8806-aaaf465bc96a', detachment: 'Bastions of Tyranny', cost: 1,
    keyword: 'KNIGHT TYRANT' },
  'Fire Shocked': { id: '4f3d1ee8-4c49-541f-a91d-9b6c6d7d219a', detachment: 'Dominus Foebreakers', cost: 1,
    keyword: 'IMPERIAL KNIGHTS', requires: ['DOMINUS'] },
  'Domination Fire': { id: '38ae1897-87d2-5655-9bae-245c13f4dfb4', detachment: 'Tactical Brethren', cost: 1,
    keyword: 'ADEPTUS ASTARTES' },
  'Suppression Volleys': { id: '34abbb1c-8303-510d-9690-ee306d4c3d2a', detachment: 'Gravis Siege Force', cost: 1,
    keyword: 'GRAVIS' },
  'Illuminated Priority': { id: '6d5adbab-1681-57c9-bc3b-ccdf5607aa57', detachment: 'Brandfast Oathband', cost: 1,
    keyword: 'LEAGUES OF VOTANN', requires: ['VEHICLE'] },
  Spiritsear: { id: 'bbd2b9e6-1461-5200-a870-c0ea22b2fa09', detachment: 'Fires of Purgation', cost: 1,
    keyword: 'PURGATION SQUAD' },
  'Poisoner’s Art': { id: '26edbe7e-c2b3-591c-8877-59ddbcd11cf6', detachment: 'Covenite Coterie', cost: 1,
    keyword: 'HAEMONCULUS COVENS' },
  'Combined Fire': { id: 'd8b8292f-8645-5225-aed7-75f7160ec2dc', detachment: 'Armoured Infantry', cost: 1, keyword: 'ARMOURED SKIRMISHER' },
  'Servo-designators': { id: 'a7a852ab-dac0-543d-9eb7-3e8ae33b04ac', detachment: 'Bridgehead Strike', cost: 1, keyword: 'MILITARUM TEMPESTUS' },
  'Animus Curse': { id: '20ad86e3-197f-5596-84d7-0b16feb407e5', detachment: 'Cryptek Conclave', cost: 1, keyword: 'CRYPTEK', afterLoss: true },
  'Curse of the Cryptek': { id: 'f17d5ed3-f61a-567d-b2f9-461eed423b7a', detachment: 'Canoptek Court', cost: 1,
    keyword: 'CRYPTEK', afterLoss: true },
  'Death Begets Vengeance': { id: '551bdd5b-d13b-5cb1-89cd-0f89e751b1a7', detachment: 'Wrath of the Doomed', cost: 1,
    keyword: 'DEATH COMPANY', afterLoss: true, wholeUnitLoss: true },
  'Praise the Fallen': { id: 'd4c09986-0b6b-56ce-a164-48db993b0796', detachment: 'Hallowed Martyrs', cost: 1,
    keyword: 'ADEPTA SORORITAS', reprisal: 'own-casualty' },
  'Hail of Vengeance': { id: '9cbd001b-2660-583e-b914-ac29c12762d9', detachment: 'Devastator Brethren', cost: 2,
    keyword: 'ADEPTUS ASTARTES', reprisal: 'own-casualty' },
  'Analytic Reprisals': { id: 'ce3cec55-ccac-550f-8569-0c6daa5e2cf5', detachment: 'Eradication Cohort', cost: 1,
    keyword: 'SKITARII', requires: ['INFANTRY'], reprisal: 'own-casualty' },
  'Reactive Reprisal': { id: '40e9ce12-7431-5d97-9003-da6fb4e7e0f3', detachment: 'Needgaârd Oathband', cost: 2,
    keyword: 'LEAGUES OF VOTANN', reprisal: 'targeted', doctrine: 'Fortify Takeover' },
  'Power of the Machine Spirit': { id: '521f27d4-9989-5d8b-8c84-36cafd65580b', detachment: "Medusa's Wrath", cost: 1,
    keyword: 'ADEPTUS ASTARTES', requires: ['VEHICLE'], reprisal: 'targeted', unengaged: true, snapUnlessHalfStrength: true },
  'Vaul’s Vengeance': { id: '03968a9d-7a29-5ece-a2a1-7ad66fe7bd2d', detachment: 'Guardian Battlehost', cost: 1,
    keyword: 'WAR WALKERS', reprisal: 'destroyed-unit', casualtyKeywords: ['DIRE AVENGERS', 'GUARDIANS'], fight: true },
  'Exact Punishment': { id: 'd652754c-c004-5ee6-af92-d8b056eba8a0', detachment: 'Ordo Hereticus, Purgation Force', cost: 1,
    keyword: 'AGENTS OF THE IMPERIUM', anyKeyword: ['ADEPTUS ARBITES', 'INQUISITORIAL AGENTS', 'ORDO HERETICUS'],
    reprisal: 'destroyed-unit', casualtyKeywords: ['AGENTS OF THE IMPERIUM'], casualtyDistance: 6 },
  'Protocol of the Vengeful Stars': { id: 'c0862c12-ded7-5ddb-aaf2-7ce126463cf5', detachment: 'Awakened Dynasty', cost: 2,
    keyword: 'NECRONS', requires: ['CHARACTER'], reprisal: 'destroyed-unit', casualtyKeywords: ['NECRONS'], casualtyDistance: 6 },
  'Revenge of the Rubricae': { id: 'ef10226b-365c-5413-b362-a02620397bf8', detachment: 'Rubricae Phalanx', cost: 1,
    keyword: 'RUBRICAE', reprisal: 'destroyed-model', casualtyKeywords: ['PSYKER'], casualtyFaction: 'THOUSAND SONS', casualtyDistance: 6 },
  'Preventative Purge': { id: 'ecb45503-42e0-5f85-962e-41204a25ab2d', detachment: 'Hearthfyre Arsenal', cost: 1,
    keyword: 'LEAGUES OF VOTANN', anyKeyword: ['BRÔKHYR THUNDERKYN', 'IRONKIN STEELJACKS'], reprisal: 'fall-back', hitPenalty: 1 },
  'Rapid Reactions': { id: '8af25990-5ccc-5b5d-9f26-6c1532b715a8', detachment: 'Aquilan Shield', cost: 1,
    keyword: 'ADEPTUS CUSTODES', requires: ['INFANTRY'], reprisal: 'fall-back' },
} as const;

export function postShotStratagem(rule: string) {
  return Object.hasOwn(postShotStratagems, rule) ? postShotStratagems[rule as keyof typeof postShotStratagems] : undefined;
}

const mortalDefenceCards = {
  'Incantation of the Iron Soul': ['fb298aa5-dd35-5a2e-b4c6-a0e2a2ce456e', 'Data-psalm Conclave', ['CULT MECHANICUS'], 4],
  'Shield of Denial': ['70dfd1f0-56bf-5801-98b7-bb2e0acf3480', 'Champions of Faith', ['ADEPTA SORORITAS'], 6],
  'Faithful Fortitude': ['827aa69f-315a-514d-8f86-958de1be0e03', 'Sacred Champions', ['CELESTIAN SACRESANTS'], 5],
  'Layered Wards': ['4697a0e7-2540-5d27-8334-5e621185182d', 'Armoured Warhost', ['AELDARI', 'VEHICLE'], 5],
  'Feral Arrogance': ['bc293816-02dc-5dfa-9219-05f897696fbd', 'Helhunt Lance', ['CHAOS KNIGHTS'], 5],
  'Rune-cursed Stronghold': ['c184cb51-b6bd-5c36-b832-277c96192ea0', 'Bastions of Tyranny', ['KNIGHT TYRANT'], 5],
  'Truesilver Aegis': ['b93f6fef-057c-5567-a125-121df64c8bcd', 'Argent Assault', ['PALADIN SQUAD'], 4],
  'Omnissiah’s Grace': ['853d4bc4-be2a-53da-8edf-30cdf1663230', 'Questor Forgepact', ['IMPERIAL KNIGHTS'], 5],
  'Spirits of Iron': ['53c7e0e6-eb01-5a74-9627-e096526d728a', "Medusa's Wrath", ['ADEPTUS ASTARTES'], 5],
  'Layered Ceramite': ['f4bb6cbf-45bf-5d93-aa2d-2994df8c646d', 'Ironstorm Spearhead', ['ADEPTUS ASTARTES', 'VEHICLE'], 5],
  'Truesilver Will': ['a5e23d44-4f3e-551e-87bc-21e384504d61', 'Sanctic Spearhead', ['GREY KNIGHTS', 'PSYKER', 'VEHICLE'], 4],
  'Wolf Totems': ['3674de12-0f51-54af-a024-0dc3fc3c6661', 'Saga of the Great Wolf', ['ADEPTUS ASTARTES'], 5],
  'Relentless Rebirth': ['5df8653d-08d3-535b-9222-36976408b2b4', 'Ritual of Regeneration', ['THOUSAND SONS', 'PSYKER'], 5],
  'Scorn the Witch': ['dce2c688-1a9f-5b65-bd0d-a5082f9bda6a', 'Vessels of Wrath', ['WORLD EATERS', 'CHARACTER'], 4],
} as const satisfies Record<string, readonly [string, string, readonly string[], 4 | 5 | 6]>;

export const mortalDefenceStratagemNames = Object.keys(mortalDefenceCards) as (keyof typeof mortalDefenceCards)[];

const fightOnDeathStratagems = {
  'Wrath of the Doomed': { id: 'a8465871-9e0d-55c7-84fb-a4cfa340eef4', detachment: 'Hexwarp Thrallband', cost: 1,
    keywords: ['THOUSAND SONS'], fightOnDeath: 4 },
  'Chronodistortion': { id: 'eb0a2556-e172-59de-ab32-55cb6890184a', detachment: 'Pantheon of Woe',
    cost: 1, keywords: ['NECRONS'], fightOnDeath: 4 },
  'Loyal to the End': { id: 'e265332a-84fc-53ec-8d64-dbd90a38efe7', detachment: 'Heroes of the Uprising',
    cost: 1, keywords: ['KILLER'], modelKeyword: 'KILLER', fightOnDeath: 2, retainUntilFight: true },
  'To Their Final Breath': { id: 'bb3830ff-59df-52ac-aa7f-dd0946fb107c', detachment: 'Aspect Host',
    cost: 1, keywords: [], anyKeyword: ['ASPECT WARRIORS', 'AVATAR OF KHAINE'], fightOnDeath: 4 },
  'Too Arrogant to Die': { id: '83d70b70-71d8-54db-a1b2-1741a1d591f6', detachment: 'Bully Boyz',
    cost: 1, keywords: [], anyKeyword: ['MEGANOBZ', 'NOBZ'], fightOnDeath: 4, retainUntilFight: true, deathRollRiledUp: true },
  'Orks Is Never Beaten': { id: 'a9e9ea1c-6601-5342-8744-409e40db21b3', detachment: 'War Horde',
    cost: 1, keywords: ['ORKS'], excludedKeyword: 'TITANIC', fightOnDeath: 4, retainUntilFight: true, deathRollRiledUp: true },
  'Crazed Rampage': { id: '60d88238-78d9-557a-8e4b-fa7118c5b0a6', detachment: 'Dread Mob',
    cost: 1, keywords: ['ORKS', 'WALKER'], excludedKeyword: 'TITANIC', fightOnDeath: 4, retainUntilFight: true,
    deathRollModifier: { unitKeyword: 'DEFF DREAD', bonus: 3 } },
  'Unending Fidelity': { id: '3764d4f6-2720-5e1e-be51-c460b23a70a4', detachment: 'Hallowed Conclave',
    cost: 1, keywords: ['GREY KNIGHTS', 'INFANTRY'], fightOnDeath: 4 },
  'Beautiful Death': { id: '00eda189-7d70-584e-8e39-7654b88a32ce', detachment: 'Slaanesh’s Chosen', cost: 1,
    keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], fightOnDeath: 4 },
  'Duty Unto Death': { id: '347ba52c-2702-50ac-88e6-4c266708cbc3', detachment: 'Inner Circle Task Force', cost: 1,
    keywords: ['DEATHWING'], fightOnDeath: 4, deathRollAgainstVowedObjective: true, retainUntilFight: true,
    variants: [{ id: 'c0e9d2b0-7e5c-514b-ad98-3f3e7fccd9c3', detachment: 'Auric Champions', keywords: ['ADEPTUS CUSTODES'],
      fightOnDeath: 3, retainUntilFight: true, deathRollAgainstVowedObjective: undefined,
      deathRollModifier: { modelKeyword: 'CHARACTER', bonus: 1 } }] },
  'Death Ecstasy': { id: '85824870-5cda-54f3-8dc8-055f94000e18', detachment: 'Peerless Bladesmen', cost: 2,
    keywords: ['EMPEROR’S CHILDREN'], fightOnDeath: 1 },
  'Spirit of the Martyr': { id: '3f0385ea-9188-5265-82a2-18018b42465e', detachment: 'Hallowed Martyrs', cost: 2,
    keywords: ['ADEPTA SORORITAS'], fightOnDeath: 1 },
  'Verse of Vengeance': { id: '973d39e6-78d8-5ad3-82fc-5ef48efa81e2', detachment: 'Data-psalm Conclave', cost: 1,
    keywords: ['CULT MECHANICUS'], modelKeyword: 'CULT MECHANICUS', fightOnDeath: 4 },
  'Heroes’ Fall': { id: '8cfe1e5a-eb05-5165-8182-cc96066968ac', detachment: 'Ghosts of the Webway', cost: 1,
    keywords: ['HARLEQUINS'], fightOnDeath: 4 },
  'Parting the Veil': { id: '0c49e0d7-7335-524f-985e-e64ce4b1ded0', detachment: 'Devoted of Ynnead', cost: 2,
    keywords: ['YNNARI'], fightOnDeath: 1 },
  'Trench Fighters': { id: '6ea32a6d-70ef-5d58-8004-1e990faee199', detachment: 'Siege Regiment', cost: 1,
    keywords: ['ASTRA MILITARUM', 'INFANTRY'], fightOnDeath: 4, deathRollModifier: { modelKeyword: 'REGIMENT', bonus: 2 } },
  'Undying Hatred': { id: '0581bf87-5cc8-561b-9cf5-5926241a9861', detachment: 'Renegade Warband', cost: 1,
    keywords: ['HERETIC ASTARTES'], fightOnDeath: 4 },
  'Eternal Hate': { id: '39215416-8f78-56a0-9ca8-bd64c640b0fb', detachment: 'Pactbound Zealots', cost: 1,
    keywords: ['HERETIC ASTARTES'], fightOnDeath: 4, deathRollModifier: { unitKeyword: 'KHORNE', bonus: 1 } },
  'Masters Are Watching': { id: 'd6783df9-5316-5ca1-83a3-c93ecff54754', detachment: 'Creations of Bile', cost: 1,
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], fightOnDeath: 4, deathRollModifier: { unitKeyword: 'DAMNED', bonus: -1 } },
  'Wrath Undeniable': { id: 'e501aa6f-fb18-5e19-920f-7b5aedd778a0', detachment: 'Blood Legion', cost: 1,
    keywords: ['LEGIONES DAEMONICA', 'KHORNE'], fightOnDeath: 4 },
  'Undying Spite': { id: '17d8f442-4f48-5329-94c4-9c74fe67307a', detachment: 'Death Lord’s Chosen', cost: 1,
    keywords: ['TERMINATOR'], fightOnDeath: 4 },
  'Berserk Fugue': { id: 'ef5891ec-e4b4-5ce3-815d-40f76eb030d9', detachment: 'Spectacle of Spite', cost: 2,
    keywords: ['WYCH CULT'], fightOnDeath: 1 },
  'Necessary End': { id: '5921057b-33f3-54ec-973b-91bcbb9d9fe3', detachment: 'Augurium Task Force', cost: 1,
    keywords: ['GREY KNIGHTS', 'INFANTRY'], fightOnDeath: 'battle-round' },
  'Sentinels of Eternity': { id: '9c0ad6d2-1a56-5802-970b-ffce6c598a24', detachment: 'Obeisance Phalanx', cost: 1,
    keywords: [], anyKeyword: ['LYCHGUARD', 'TRIARCH PRAETORIANS'], fightOnDeath: 4 },
  'Fateful Role': { id: '0d35e3b4-5376-53cc-b15b-5471611dc64d', detachment: 'Reaper’s Wager', cost: 1,
    keywords: [], anyKeyword: ['DRUKHARI', 'HARLEQUINS'], fightOnDeath: 4, deathRollLosingWager: true },
  'Immortal Fury': { id: 'c2d3aa68-ff98-5af0-87b1-30ed8a823539', detachment: 'Possessed Slaughterband', cost: 2,
    keywords: ['WORLD EATERS', 'POSSESSED'], fightOnDeath: 1 },
} as const satisfies Record<string, Omit<AttackDefenceConfig, 'phases'>>;

export const fightOnDeathStratagemNames = Object.keys(fightOnDeathStratagems) as (keyof typeof fightOnDeathStratagems)[];

export const attackDefenceStratagemNames = [
  'Hidden Hunters', 'Autoreactive Camouflage',
  'Kaleidoscopic Tempest', 'Warp Fields',
  'Rapturous Agony', 'Incorporeal Entities', 'Flickering Reality', 'In Auramite clad', 'Vigil Unending', 'Subdermal Cysts',
  'Scriptural Prognosis',
  'Slunk from the Underbelly',
  'Hulking Brutes', 'Speediest Freeks',
  'Built To Last',
  'Aegis Eternal',
  'Brutal Attrition', 'Selfless Demise', 'Mortal Thralls', 'Shambling Wall', 'Grip of the Walking Pox',
  'Double-cross', 'Grot Shields',
  'Connoisseurs of Pain',
  'Reactive Disembarkation',
  'Shroud Protocols', 'Psychic Shield', 'Deadly Deceivers', 'Fractal Disjunction', 'Countertemporal Shift',
  'Evasive Protocols', 'Subsurface Quantumweave',
  'Unholy Fortitude', 'Sheathed In Brass', 'Grotesque Fortitude',
  ...mortalDefenceStratagemNames,
  ...fightOnDeathStratagemNames,
  'Bastion of Faith',
  'Stalking Focus',
  'Microscarab Swarm',
  'Blinding Radiance',
  'Macabre Resilience', 'Shield Nodes', 'Combat Stimms', 'Daemonic Resistance', 'Shining Resolve', 'Survivor of Strife', 'Unyielding Forms', 'Lancebreaker',
  'Lightning-fast Reactions', 'Monstrous Visages', 'Overwhelming Excess', 'Murderer’s Circus', 'Fighting Shadows',
  'Uncanny Reactions', 'Deft Parry', 'Capricious Reactions', 'Forewarned Evasion', 'Image of Death', 'Masks of Death', 'Sulphurous Veil',
  'Purity of Suffering', 'Bionic Endurance', 'Yriel’s Example', 'Steadfast Determination', 'Courageous Stand', 'Stimm Injectors',
  'In the Shadow of Brass Idols',
  'Luminescent Blessing', 'Diabolic Bulwark', 'Night Shield', 'Deft Manoeuvring', 'Rotate Ion Shields', 'Quantum Deflection', 'Warped Vicissitude',
  'Shield of Aversion', 'Additional Armour', 'Unfailingly Obdurate', 'Empyric Dislocation',
  'Hellforged Construction', 'Beasthide Manifestation', 'Let Duty Be Your Shield', 'Hex-Marked Armour',
  'Wraithbone Armour', 'Ablative Plating', 'Runes of Disdain', 'Disgustingly Resilient', 'Insensible to Pain',
  'Wrath Beyond Reason', 'Thick-skulled Obdurance', 'Stalwart Protector', 'Orbital Oversight', 'Displacer Field', 'Selfless Bodyguard',
  'Devoted Crew', 'Nanoassembly Protocols', 'Counterfire Defence Systems', 'Implacable Guardians', 'Frenzied Resilience',
  'Contemptuous Disregard', 'Armour of Contempt', 'Truesilver Armour',
  'Acrobatic Display', 'Brëkkeknots',
  'Cloak and Shadow', 'Festering Miasma', 'Shining Veil', 'Dispersed Formation',
  'Weavewërke Buttress', 'Void Hardened',
  'Armour of Corruption', 'Daemonic Invulnerability',
  'Forewarned', 'Angels Defiant',
  'Spiralling Evasion', 'Inviolate Jurisdiction', 'Insensate Bloodthirst', 'Hyperstimms', 'Disdain for the Weak', 'Warding Chant',
  'Psychic Dominion', 'Hexagrammic Wards', 'Aura of Vengeance', 'Entropic Damping',
  'Blinding Blurs of Vengeance', 'In the Shadow of Great Wings', 'Wings of Shadow', 'Storm of Darkness',
  'Courageous Diversion',
  'Baleful Halo', 'Bulwark Imperative', 'Incense Exhausts',
  'Benevolence of the Omnissiah',
  'A Worthy Death', 'Duty in Death',
  'Stand to the End',
  'Tactical Foresight', 'Hurtling Targets', 'Umbral Evasion', 'Evasive Manoeuvers',
  'Tactical Dreadnought Fortitude', 'Heroic Resolve',
] as const;
type AttackDefenceStratagem = typeof attackDefenceStratagemNames[number];

type AttackDefenceConfig = {
  id: string;
  detachment: string;
  cost: 1 | 2;
  phases: readonly number[];
  keywords: readonly string[];
  anyKeyword?: readonly string[];
  keywordGroups?: readonly (readonly string[])[];
  excludedKeyword?: string;
  excludedKeywords?: readonly string[];
  objective?: true;
  requiresObjective?: true;
  controlledObjective?: true;
  greaterStrengthOnly?: true;
  unconditionalWhileEntrenched?: true;
  hitPenalty?: true;
  hitPenaltyClosest?: true;
  proactive?: 'opening' | 'phase' | 'own-command';
  expires?: 'own-command';
  partner?: StratagemPartner;
  hitPenaltyAura?: { sourceKeywords: readonly string[]; beneficiaryKeywords: readonly string[]; distance: number };
  meleeHitPenalty?: true;
  stealth?: true;
  detectionReduction?: 3;
  woundPenalty?: true;
  sourceNearSupport?: BoostSupportCondition;
  feelNoPain?: 4 | 5 | 6;
  feelNoPainUnitKeyword?: string;
  feelNoPainAgainstShocked?: 5;
  feelNoPainAgainstDamageOne?: 5;
  feelNoPainSupport?: { threshold: 5; options: readonly BoostSupportCondition[] };
  fightOnDeath?: 1 | 2 | 3 | 4 | 'battle-round';
  deathRollAgainstVowedObjective?: true;
  retainUntilFight?: true;
  retainForFight?: 'unmodified' | 'assault-doctrine';
  deathRollModifier?: { modelKeyword?: string; unitKeyword?: string; bonus: -1 | 1 | 2 | 3 };
  deathRollRiledUp?: true;
  minimumHitRoll?: 4;
  deathRollLosingWager?: true;
  mortalFeelNoPain?: 4 | 5 | 6;
  mortalModelKeyword?: string;
  righteousMortalFeelNoPain?: 5;
  toughnessBonus?: 1 | 2;
  armourSave?: 3;
  armourCharacteristicBonus?: 1;
  requiresHidden?: true;
  attached?: true;
  anyAttackPhase?: true;
  psychicFeelNoPain?: 4;
  incomingPsychicHazardous?: true;
  attackerHazardous?: 'all' | 'melee' | 'psychic';
  attackerWithin?: 18;
  invulnerable?: 4 | 5;
  invulnerableInHallowedGround?: true;
  invulnerableUnitKeywords?: readonly { keyword: string; save: 4 | 5 }[];
  apPenalty?: 'attack' | 'phase';
  damageReduction?: true;
  damageReductionOnAllocation?: true;
  damageReductionDuration?: 'attack' | 'turn';
  invulnerableRerollOnes?: true;
  cover?: true;
  coverageScreen?: true;
  maxAttackRange?: number;
  loneOperativeAttackRange?: number;
  rangeKeyword?: string;
  excludedModelKeyword?: string;
  variants?: readonly { id: string; detachment: string; keywords: readonly string[]; proactive?: 'opening' | 'phase';
    excludedKeyword?: string; apPenalty?: 'attack' | 'phase'; greaterStrengthOnly?: true;
    phases?: readonly number[]; anyKeyword?: readonly string[]; fightOnDeath?: AttackDefenceConfig['fightOnDeath']; retainUntilFight?: true;
    deathRollAgainstVowedObjective?: true; deathRollModifier?: AttackDefenceConfig['deathRollModifier'] }[];
  doctrine?: 'Hostile Acquisition' | 'Fortify Takeover';
  modelKeyword?: string;
};

const mortalDefenceTargetConditions: Partial<Record<keyof typeof mortalDefenceCards, Pick<AttackDefenceConfig, 'anyKeyword' | 'excludedKeyword'>>> = {
  'Wolf Totems': { anyKeyword: ['INFANTRY', 'MOUNTED'] },
  'Relentless Rebirth': { anyKeyword: ['INFANTRY', 'MOUNTED'] },
  'Scorn the Witch': { excludedKeyword: 'EPIC HERO' },
};

export const attackDefenceStratagems: Record<AttackDefenceStratagem, AttackDefenceConfig> = {
  'In Auramite clad': { id: '3382cb8d-9697-5959-956a-832bc6a62b07', detachment: 'Emperor’s Chosen', cost: 1,
    phases: [2, 4], keywords: ['ADEPTUS CUSTODES'], excludedKeyword: 'CUSTODIAN WARDENS', apPenalty: 'attack',
    variants: [{ id: 'fa68d712-d452-5be8-aca5-a8a46b510dc2', detachment: 'Guardians of the Throne', keywords: ['ADEPTUS CUSTODES'] }] },
  'Vigil Unending': { id: '2f510216-1810-535c-be0b-8369f2ab6b55', detachment: 'Lions of the Emperor', cost: 2,
    phases: [2, 4], keywords: ['ADEPTUS CUSTODES', 'TERMINATOR'], damageReduction: true, damageReductionDuration: 'attack' },
  'Subdermal Cysts': { id: '83d2eb5a-94d6-5f30-a8e0-1bb007683c67', detachment: 'Crusher Stampede', cost: 2,
    phases: [2, 4], keywords: ['TYRANIDS', 'MONSTER'], damageReduction: true, damageReductionDuration: 'attack' },
  'Flickering Reality': { id: '83a34e4a-1c3f-5ee4-ae4b-dc6a4d5cada1', detachment: 'Scintillating Legion', cost: 1,
    phases: [4], keywords: ['LEGIONES DAEMONICA', 'TZEENTCH'] },
  'Rapturous Agony': { id: 'c22e59b9-e4b1-5ca6-99e4-6b8634cfdec6', detachment: 'Legion of Excess', cost: 1,
    phases: [2, 4], keywords: ['LEGIONES DAEMONICA', 'SLAANESH'], excludedKeywords: ['MONSTER', 'VEHICLE'],
    greaterStrengthOnly: true },
  'Incorporeal Entities': { id: 'b42ba4e6-a52d-5f99-9c64-1c30b1c6cecc', detachment: 'Warptide', cost: 1,
    phases: [2], keywords: ['LEGIONES DAEMONICA', 'BATTLELINE'], greaterStrengthOnly: true },
  'Scriptural Prognosis': { id: 'c0cf3eeb-9677-568a-b439-5b2c94bc39ac', detachment: 'Lords of the Forge',
    phases: [2, 4], keywords: ['TECH-PRIEST'], cost: 1, requiresObjective: true, apPenalty: 'attack' },
  'Slunk from the Underbelly': { id: '7e6bbf5e-1fc2-5ef4-8bc4-3046cffcd7ee', detachment: 'Xenocult Masses', cost: 1,
    phases: [2], keywords: ['NEOPHYTE HYBRIDS'], apPenalty: 'phase' },
  'Built To Last': { id: 'f35b59ac-cf98-5440-92d7-17fe0c072bce', detachment: 'Armoured Trailblazers', cost: 1,
    phases: [2], keywords: ['SAGITAUR'], greaterStrengthOnly: true },
  'Grot Shields': { id: '3833e8c1-50ab-5fc9-960a-bb8e3bc46865', detachment: 'Runt Swarm',
    cost: 1, phases: [2], keywords: ['ORKS', 'INFANTRY'], excludedKeyword: 'GRETCHIN',
    partner: { keywords: ['GRETCHIN'], required: true, distance: 3 } },
  'Hulking Brutes': { id: 'dc200dd4-0262-531a-9162-d0648c20b3b9', detachment: 'Bully Boyz',
    cost: 1, phases: [2], keywords: [], anyKeyword: ['MEGANOBZ', 'NOBZ'], greaterStrengthOnly: true },
  'Speediest Freeks': { id: '74000df5-075a-546b-aef9-e6987482afb4', detachment: 'Kult of Speed',
    cost: 1, phases: [2], keywords: ['SPEED FREEKS'], minimumHitRoll: 4 },
  'Aegis Eternal': { id: '9bb9fbff-26bb-502e-81f7-13f6649e2913', detachment: 'Warpbane Task Force',
    cost: 1, phases: [2], keywords: ['GREY KNIGHTS', 'INFANTRY'], invulnerable: 4, invulnerableInHallowedGround: true },
  'Brutal Attrition': { id: '033f24b2-eeab-514b-85d4-4d0c2f1298a2', detachment: 'Fellhammer Siege-host',
    phases: [4], keywords: ['HERETIC ASTARTES', 'INFANTRY'], excludedKeyword: 'DAMNED', cost: 1 },
  'Selfless Demise': { id: '8c5a4a3b-edd5-5be8-9c3e-58385195ae99', detachment: 'Chaos Cult',
    phases: [4], keywords: ['DAMNED'], cost: 1 },
  'Shambling Wall': { id: 'f666b889-ff81-5c43-8d4d-cc9bfc2ed7b2', detachment: 'Shamblerot Vectorium',
    cost: 1, phases: [2], keywords: ['DEATH GUARD'], partner: { keywords: ['POXWALKERS'], distance: 3, visible: true, required: true } },
  'Grip of the Walking Pox': { id: 'eaa59a50-50ba-55f6-9a13-2e2fc44b956b', detachment: 'Shamblerot Vectorium',
    cost: 1, phases: [4], keywords: ['POXWALKERS'] },
  'Mortal Thralls': { id: '8ca9e76d-59c3-5629-ad47-9c6faa0f3e35', detachment: 'Chaos Cult',
    phases: [2], keywords: ['HERETIC ASTARTES'], cost: 1,
    partner: { keywords: ['DAMNED'], distance: 3, visible: true, required: true } },
  'Double-cross': {
    id: '8363cc7d-0648-53bd-9efa-e3e72d229796', detachment: 'Kabalite Cartel', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['KABAL', 'BLADES FOR HIRE'],
    partner: { keywords: ['DRUKHARI'], excludedKeyword: 'VEHICLE', distance: 80, required: true },
  },
  'Connoisseurs of Pain': { id: 'b881e853-9162-5f86-8ae8-42daa86611be', detachment: 'Covenite Coterie',
    phases: [2, 4], keywords: ['DRUKHARI'], cost: 1, apPenalty: 'attack' },
  'Reactive Disembarkation': { id: '1155a3ca-8319-53ff-96ce-17b682ce6583', detachment: 'Rapid Evisceration',
    cost: 1, phases: [2], keywords: ['EMPEROR’S CHILDREN', 'TRANSPORT'] },
  ...Object.fromEntries<AttackDefenceConfig>(fightOnDeathStratagemNames.map(name =>
    [name, { ...fightOnDeathStratagems[name], phases: name === 'Unending Fidelity' ? [2, 4] : [4] }])) as Record<keyof typeof fightOnDeathStratagems, AttackDefenceConfig>,
  'Heroes’ Fall': { ...fightOnDeathStratagems['Heroes’ Fall'], phases: [4], variants: [
    { id: 'd7ee6fbf-dd7e-5041-a9b0-4d0da115d5f7', detachment: 'Fateful Performance', keywords: ['HARLEQUINS'], retainUntilFight: true },
  ] },
  'Undying Hatred': {
    ...fightOnDeathStratagems['Undying Hatred'], phases: [4],
    variants: [{ id: 'a278489e-0907-55bd-a896-fc204f634228', detachment: 'Devotees of Destruction',
      keywords: [], anyKeyword: ['HAVOCS', 'OBLITERATORS'], phases: [2], fightOnDeath: undefined, greaterStrengthOnly: true }],
  },
  'Blinding Radiance': {
    id: '654d2c07-d287-5918-b4ec-adb722d81b71', detachment: 'Army of Faith', cost: 1, phases: [2, 4],
    keywords: ['ADEPTA SORORITAS'], hitPenalty: true,
    hitPenaltyAura: { sourceKeywords: ['JUMP PACK'], beneficiaryKeywords: ['INFANTRY'], distance: 3 },
  },
  'Microscarab Swarm': {
    id: 'def6c1b5-e2ec-50ce-bc46-04f36b945451', detachment: 'Cryptek Conclave', cost: 1, phases: [2, 4],
    keywords: ['CRYPTEK', 'INFANTRY'],
    invulnerableUnitKeywords: [{ keyword: 'NECRON WARRIORS', save: 5 }, { keyword: 'IMMORTALS', save: 4 }],
  },
  'Bastion of Faith': {
    id: '1de9308a-ca2b-5491-a6cd-9be725396073', detachment: 'Champions of Faith', cost: 1, phases: [4],
    keywords: ['CELESTIAN SACRESANTS'], hitPenalty: true,
    partner: { sourceRighteous: true, keywords: ['CELESTIAN SACRESANTS'], distance: 6 },
  },
  'Benevolence of the Omnissiah': {
    id: 'ef5bfa3f-ae25-57eb-aa95-5cd270172a29', detachment: 'Cohort Cybernetica', cost: 1, phases: [0], keywords: [],
    keywordGroups: [['LEGIO CYBERNETICA'], ['ADEPTUS MECHANICUS', 'VEHICLE']], proactive: 'own-command', expires: 'own-command',
  },
  'Baleful Halo': {
    id: '808ee044-325a-51df-bed6-524926edb514', detachment: 'Rad-Zone Corps', cost: 2, phases: [4],
    keywords: ['ADEPTUS MECHANICUS'], excludedKeyword: 'VEHICLE', woundPenalty: true,
    partner: { sourceKeyword: 'BATTLELINE', keywords: ['SKITARII'], excludedKeyword: 'BATTLELINE', distance: 6 },
  },
  'Bulwark Imperative': {
    id: 'e465f2f7-deaa-533b-8376-3fc59e1f8830', detachment: 'Rad-Zone Corps', cost: 2, phases: [2],
    keywords: ['SKITARII'], invulnerable: 4,
    partner: { sourceKeyword: 'BATTLELINE', keywords: ['SKITARII'], excludedKeyword: 'BATTLELINE', distance: 6 },
  },
  'Incense Exhausts': {
    id: 'f31b17c8-007e-5a9d-977d-35b45ba43f07', detachment: 'Explorator Maniple', cost: 1, phases: [2],
    keywords: ['ADEPTUS MECHANICUS', 'INFANTRY'], stealth: true, cover: true,
    partner: { keywords: ['ADEPTUS MECHANICUS', 'SMOKE'], distance: 6, required: true },
  },
  'Courageous Diversion': {
    id: '7008574c-3104-58e5-bc1f-163d795f8b54', detachment: 'Recon Element', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM'], anyKeyword: ['INFANTRY', 'MOUNTED'], proactive: 'opening',
    feelNoPain: 6, hitPenaltyClosest: true,
  },
  'Blinding Blurs of Vengeance': {
    id: 'be55a9fa-2289-58ac-bdba-3a6dee2d6757', detachment: 'Encarmine Speartip', cost: 1, phases: [2],
    keywords: ['SANGUINARY GUARD'], stealth: true, detectionReduction: 3,
  },
  'In the Shadow of Great Wings': {
    id: '9f4f8319-603e-5cf0-9875-8c6d7f112224', detachment: 'Angelic Inheritors', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES', 'CHARACTER'], stealth: true, detectionReduction: 3,
  },
  'Wings of Shadow': {
    id: '48d32f69-de21-5766-8efe-2fb608ec1d34', detachment: 'Darkflight Pursuit', cost: 1, phases: [2],
    keywords: ['RAVENWING'], anyKeyword: ['FLY', 'MOUNTED'], stealth: true,
  },
  'Storm of Darkness': {
    id: 'd3dfaa80-8275-5dc0-b07d-598f3d9f32eb', detachment: 'Traitoris Lance', cost: 1, phases: [2, 4],
    keywords: ['CHAOS KNIGHTS'], stealth: true, meleeHitPenalty: true,
  },
  'Psychic Dominion': {
    id: '351c206f-cf9c-5c1d-9497-858b7d355086', detachment: 'Grand Coven', cost: 1, phases: [0, 1, 2, 3, 4, 5],
    keywords: ['THOUSAND SONS'], anyAttackPhase: true, psychicFeelNoPain: 4, incomingPsychicHazardous: true,
  },
  'Hexagrammic Wards': {
    id: '5a018515-849d-55d7-87f3-a1d5a5db616c', detachment: 'Ordo Malleus, Daemon Hunters', cost: 1, phases: [2, 4],
    keywords: ['ORDO MALLEUS'], attackerHazardous: 'psychic',
  },
  'Aura of Vengeance': {
    id: '346acf46-eaaf-5476-8c43-44ad19a80a76', detachment: 'Argent Assault', cost: 1, phases: [4],
    keywords: ['PALADIN SQUAD'], attackerHazardous: 'melee',
  },
  'Entropic Damping': {
    id: 'f917788b-9320-55d8-970e-783088e66236', detachment: 'Hypercrypt Legion', cost: 1, phases: [2],
    keywords: ['TITANIC'], attackerHazardous: 'all', attackerWithin: 18,
  },
  ...Object.fromEntries<AttackDefenceConfig>(mortalDefenceStratagemNames.map(name => {
    const [id, detachment, keywords, mortalFeelNoPain] = mortalDefenceCards[name];
    return [name, { id, detachment, keywords, cost: 1, phases: [0, 1, 2, 3, 4, 5], mortalFeelNoPain,
      mortalModelKeyword: name === 'Incantation of the Iron Soul' ? 'CULT MECHANICUS' : undefined,
      righteousMortalFeelNoPain: name === 'Shield of Denial' ? 5 : undefined, ...mortalDefenceTargetConditions[name] }];
  })) as Record<keyof typeof mortalDefenceCards, AttackDefenceConfig>,
  'Spiralling Evasion': {
    id: '7d5ab8ab-5c1d-5ea4-a39b-9b3a418b1543', detachment: 'Windrider Host', cost: 1, phases: [2],
    keywords: [], keywordGroups: [['ASURYANI', 'MOUNTED'], ['VYPER'], ['VYPERS']], invulnerable: 4,
  },
  'Inviolate Jurisdiction': {
    id: 'ced186bf-aff1-5233-b80f-58b919918ed2', detachment: 'Ordo Hereticus, Purgation Force', cost: 1, phases: [2, 4],
    keywords: [], keywordGroups: [['ADEPTUS ARBITES'], ['INQUISITORIAL AGENTS'], ['ORDO HERETICUS', 'INFANTRY']],
    requiresObjective: true, feelNoPain: 5,
  },
  'Insensate Bloodthirst': {
    id: '9826584f-d9d0-5874-bd96-a4621b10e6fa', detachment: 'Hunting Warpack', cost: 1, phases: [4],
    keywords: ['WAR DOG'], feelNoPain: 5,
  },
  'Hyperstimms': {
    id: '6194c2b5-eab3-58bb-8e0e-a8224f896b8d', detachment: 'Veiled Blade Elimination Force', cost: 2, phases: [2, 4],
    keywords: ['AGENTS OF THE IMPERIUM', 'CHARACTER'], toughnessBonus: 1, feelNoPain: 4, feelNoPainUnitKeyword: 'EVERSOR ASSASSIN',
  },
  'Disdain for the Weak': {
    id: 'e798f1e3-1b9f-50f9-9fe7-cd3db9177eaa', detachment: 'Traitoris Lance', cost: 1, phases: [4],
    keywords: ['CHAOS KNIGHTS'], feelNoPain: 6, feelNoPainAgainstShocked: 5,
  },
  'Warding Chant': {
    id: '375490e8-f5af-5d47-88bc-dd8455d9fc5d', detachment: 'Banishers', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS', 'PSYKER'], feelNoPainAgainstDamageOne: 5,
  },
  'Forewarned': {
    id: 'e50d1b10-28df-5cdb-8926-9ed89df0a5dc', detachment: 'Seer Council', cost: 1, phases: [4],
    keywords: ['ASURYANI', 'INFANTRY'], excludedKeyword: 'WRAITH CONSTRUCT', hitPenalty: true, woundPenalty: true,
    sourceNearSupport: { distance: 9, modelKeywords: ['ASURYANI', 'PSYKER'] },
  },
  'Shroud Protocols': {
    id: '2a20cd1c-eda4-56db-a8d1-07b5848691c9', detachment: 'Skitarii Hunter Cohort', cost: 1, phases: [2],
    keywords: ['SKITARII', 'INFANTRY'], maxAttackRange: 18,
  },
  'Hidden Hunters': { id: 'bde43123-a2b1-5d3a-8fbf-85fac4e2706a', detachment: 'Kroot Hunting Pack', cost: 1,
    phases: [2], keywords: ['KROOT'], maxAttackRange: 18 },
  'Kaleidoscopic Tempest': { id: 'fb9c7358-b2e3-5e67-8264-500845e03fcc', detachment: 'Hexwarp Thrallband', cost: 1,
    phases: [2], keywords: ['THOUSAND SONS', 'PSYKER'], stealth: true, detectionReduction: 3 },
  'Warp Fields': { id: 'db42844c-8b8a-582c-8469-5ad134297a6c', detachment: 'Sekhetar Cohort', cost: 1,
    phases: [2], keywords: ['SEKHETAR ROBOTS'], greaterStrengthOnly: true,
    sourceNearSupport: { distance: 12, modelKeywords: ['THOUSAND SONS', 'PSYKER'] } },
  'Autoreactive Camouflage': { id: '6fdd8c91-2a64-59e9-94e1-54aee49e98ce', detachment: 'Advanced Acquisition Cadre', cost: 1,
    phases: [2], keywords: [], anyKeyword: ['PATHFINDER TEAM', 'STEALTH BATTLESUITS'], requiresHidden: true, armourCharacteristicBonus: 1 },
  'Psychic Shield': {
    id: '30c7e0f0-6d67-5d4c-8361-243c247a0c36', detachment: 'Seer Council', cost: 1, phases: [2],
    keywords: ['ASURYANI', 'INFANTRY'], excludedKeyword: 'WRAITH CONSTRUCT',
    sourceNearSupport: { distance: 9, modelKeywords: ['ASURYANI', 'PSYKER'] }, maxAttackRange: 18,
  },
  'Deadly Deceivers': {
    id: '8aeb35ea-2fa6-574c-94ca-45bca1346cdc', detachment: 'Kabalite Cartel', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['KABAL', 'BLADES FOR HIRE'], maxAttackRange: 18,
  },
  'Fractal Disjunction': {
    id: 'fb555809-7189-5f78-b96c-8e8ad976e18b', detachment: 'Changehost of Deceit', cost: 1, phases: [2],
    keywords: ['SCINTILLATING LEGIONS'], excludedKeyword: 'MONSTER', maxAttackRange: 18,
  },
  'Countertemporal Shift': {
    id: '3b141f21-ec52-501e-8a63-05b973c22951', detachment: 'Canoptek Court', cost: 1, phases: [2],
    keywords: ['CANOPTEK'], maxAttackRange: 18,
  },
  'Evasive Protocols': {
    id: '061d9eef-ad62-5866-bcc4-385bb56d2650', detachment: 'Skyshroud Spearhead', cost: 1, phases: [2],
    keywords: ['NECRONS', 'MOUNTED'], greaterStrengthOnly: true,
  },
  'Subsurface Quantumweave': {
    id: '22c4c17e-7b64-515f-b2e8-809216b5b0bb', detachment: "The Phaeron's Armoury", cost: 1, phases: [2, 4],
    keywords: ['NECRONS', 'TITANIC', 'FLY'], apPenalty: 'attack',
  },
  'Unholy Fortitude': {
    id: 'c93c4d28-ecf5-56fb-90bb-996f9d9a2378', detachment: 'Cult of the Arkifane', cost: 1, phases: [2],
    keywords: ['SOUL FORGE'], toughnessBonus: 1,
  },
  'Sheathed In Brass': {
    id: 'fae6d31f-d0ee-54f2-89b1-bd119da27937', detachment: 'Blood Legion', cost: 1, phases: [2],
    keywords: ['LEGIONES DAEMONICA', 'KHORNE'], armourSave: 3,
  },
  'Grotesque Fortitude': {
    id: '5954bcb2-6b71-5524-a370-87c4b50ab0cb', detachment: 'Champions of Contagion', cost: 1, phases: [2, 4],
    keywords: ['DEATH GUARD'], attached: true, toughnessBonus: 2,
  },
  'Angels Defiant': {
    id: '0af3850c-bec6-58f0-9198-f87fc5b1b85b', detachment: 'Fist of the God-Emperor', cost: 1, phases: [2, 4],
    keywords: ['CRUSADER SQUAD'], greaterStrengthOnly: true,
  },
  'Armour of Corruption': {
    id: 'ba964792-5fdb-569d-89f3-19011f5a35ba', detachment: 'Warpstrike Champions', cost: 2, phases: [4],
    keywords: ['HERETIC ASTARTES'], anyKeyword: ['TERMINATOR', 'OBLITERATORS', 'MUTILATORS'], damageReduction: true,
    damageReductionDuration: 'turn',
  },
  'Daemonic Invulnerability': {
    id: '540f824a-bcfc-5ec1-b279-b725e9aa8f75', detachment: 'Daemonic Incursion', cost: 1, phases: [2],
    keywords: ['LEGIONES DAEMONICA'], invulnerableRerollOnes: true,
  },
  'Macabre Resilience': {
    id: 'e7134acb-c092-5322-9dd6-fa2bd053c4a4', detachment: 'Devoted of Ynnead', cost: 1,
    phases: [2, 4], keywords: ['YNNARI'], anyKeyword: ['INFANTRY', 'MOUNTED'], excludedKeyword: 'WRAITH CONSTRUCT',
  },
  'Shield Nodes': {
    id: '1b1c8e72-acbd-5ee1-a263-32ee377793a9', detachment: 'Guardian Battlehost', cost: 1,
    phases: [2, 4], keywords: [], anyKeyword: ['DIRE AVENGERS', 'GUARDIANS'], objective: true,
  },
  'Combat Stimms': {
    id: '346887de-b8dd-5201-b251-6650fe528b55', detachment: 'Mercurial Host', cost: 2,
    phases: [4], keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'],
  },
  'Daemonic Resistance': {
    id: '10d39589-481f-5751-8ea1-9e2e97ff949a', detachment: 'Possessed Slaughterband', cost: 2,
    phases: [2, 4], keywords: ['WORLD EATERS', 'POSSESSED'],
  },
  'Shining Resolve': {
    id: '0cac1953-541b-5cdb-b904-201c72163f34', detachment: 'Hallowed Conclave', cost: 1,
    phases: [2], keywords: ['GREY KNIGHTS', 'INFANTRY'], greaterStrengthOnly: true,
  },
  'Survivor of Strife': {
    id: 'a3df2f82-820b-55b9-a5ac-67c30f86a4cf', detachment: 'Freeblade Company', cost: 1,
    phases: [2], keywords: ['IMPERIAL KNIGHTS'], greaterStrengthOnly: true,
  },
  'Lancebreaker': {
    id: 'ad0ea8e7-b772-5874-b03d-38cf2e4fdfd2', detachment: 'Gate Warden Lance', cost: 1,
    phases: [4], keywords: ['IMPERIAL KNIGHTS'], greaterStrengthOnly: true,
  },
  'Unyielding Forms': {
    id: '3b548210-fc11-58f5-80a1-8220c2b02c6e', detachment: 'Starshatter Arsenal', cost: 2,
    phases: [2, 4], keywords: ['NECRONS'], anyKeyword: ['VEHICLE', 'MOUNTED'], excludedKeyword: 'TITANIC', greaterStrengthOnly: true,
  },
  'Lightning-fast Reactions': {
    id: 'bc4e6861-0236-51e2-aa32-aa8be8aa7343', detachment: 'Warhost', cost: 1, phases: [2, 4],
    keywords: ['ASURYANI'], excludedKeyword: 'WRAITH CONSTRUCT', hitPenalty: true,
  },
  'Monstrous Visages': {
    id: '1c027875-85be-5a66-bdc9-07fdfff20e61', detachment: 'Creations of Bile', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], hitPenalty: true,
  },
  'Overwhelming Excess': {
    id: 'b0c82fd7-29cc-57f0-8863-78bf64c58a28', detachment: 'Legion of Excess', cost: 1, phases: [2, 4],
    keywords: ['LEGIONES DAEMONICA', 'SLAANESH'], hitPenalty: true,
  },
  'Murderer’s Circus': {
    id: '7b46f0c2-b484-551c-9f94-f0be314bab7e', detachment: 'Reaper’s Wager', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['DRUKHARI', 'HARLEQUINS'], hitPenalty: true,
  },
  'Fighting Shadows': {
    id: '02a61c7f-a8a7-5ccc-90ba-e5e088a1fb63', detachment: 'Realspace Raiders', cost: 1, phases: [2, 4],
    keywords: ['DRUKHARI'], excludedKeyword: 'HAEMONCULUS COVENS', hitPenalty: true,
  },
  'Uncanny Reactions': {
    id: '09611916-ca7c-50a8-b1c1-8dd8999fee4b', detachment: 'Carnival of Excess', cost: 1, phases: [2],
    keywords: ['SLAANESH'], hitPenalty: true,
  },
  'Tactical Foresight': {
    id: '97e95099-a688-5358-a78d-0fd2d98bc1e1', detachment: 'Blade of Ultramar', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], greaterStrengthOnly: true,
  },
  'Stand to the End': {
    id: '2a2d9c7e-ffe8-5ad9-8944-b3a2a7c91915', detachment: 'Ceramite Sentinels', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], excludedKeywords: ['MONSTER', 'VEHICLE'], greaterStrengthOnly: true, unconditionalWhileEntrenched: true,
  },
  'A Worthy Death': {
    id: 'ddd9b757-4e5f-5741-98db-0dfedfa054d4', detachment: 'Gladius Task Force', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], retainForFight: 'unmodified',
  },
  'Duty in Death': {
    id: 'a83e9040-d501-56f9-b9f9-abec719a9d3f', detachment: 'Assault Brethren', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], retainForFight: 'assault-doctrine',
  },
  'Hurtling Targets': {
    id: '26f50aa6-ef21-52ba-9506-b91fdabb93ea', detachment: 'Stormlance Task Force', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], anyKeyword: ['MOUNTED', 'SPEEDER'], hitPenalty: true,
  },
  'Umbral Evasion': {
    id: '5fc5cf3d-9dd7-538d-8890-8b0f661bad76', detachment: 'Phobos Shock Force', cost: 1, phases: [2],
    keywords: ['PHOBOS'], hitPenalty: true,
  },
  'Evasive Manoeuvers': {
    id: '77aa032c-a318-5e4e-b732-789341763ad9', detachment: 'Spearpoint Task Force', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], anyKeyword: ['MOUNTED', 'SPEEDER'], woundPenalty: true,
  },
  'Deft Parry': {
    id: 'be4c3687-f5ee-581e-8b17-b291b0d8d13e', detachment: 'Peerless Bladesmen', cost: 1, phases: [4],
    keywords: ['EMPEROR’S CHILDREN'], hitPenalty: true,
  },
  'Capricious Reactions': {
    id: 'fc144d7b-760d-52c7-81f8-716ca6d5918f', detachment: 'Mercurial Host', cost: 1, phases: [2],
    keywords: ['EMPEROR’S CHILDREN'], hitPenalty: true,
  },
  'Forewarned Evasion': {
    id: '0ab2f006-5fd3-55e0-bb6b-f84bac462acb', detachment: 'Augurium Task Force', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS', 'WALKER'], hitPenalty: true,
  },
  'Image of Death': {
    id: '3f206f61-9f84-58e2-b49f-b67e37d3e725', detachment: 'Cursed Legion', cost: 1, phases: [2, 4],
    keywords: ['DESTROYER CULT'], hitPenalty: true,
  },
  'Masks of Death': {
    id: 'cea99773-4039-5909-b6ee-64c81c05223c', detachment: 'Annihilation Legion', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['DESTROYER CULT', 'FLAYED ONES'], hitPenalty: true,
  },
  'Sulphurous Veil': {
    id: '1e5a9ee2-96a9-5f0d-baf6-da3443b44d09', detachment: 'Changehost of Deceit', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['THOUSAND SONS', 'SCINTILLATING LEGIONS'], hitPenalty: true,
  },
  'Purity of Suffering': {
    id: 'bb20dc5d-8b4b-5165-ba9a-a9d1d78f8446', detachment: 'Penitent Host', cost: 1, phases: [2, 4],
    keywords: ['PENITENT'], modelKeyword: 'PENITENT', feelNoPain: 4,
  },
  'Bionic Endurance': {
    id: 'cee766de-c323-54e9-8998-75495ac02161', detachment: 'Skitarii Hunter Cohort', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['SICARIAN', 'PTERAXII', 'SYDONIAN'], feelNoPain: 5,
  },
  'Yriel’s Example': {
    id: '5b97e8c9-3154-510d-afed-511f32afae82', detachment: 'Eldritch Raiders', cost: 1, phases: [4],
    keywords: ['AELDARI', 'INFANTRY'], excludedKeyword: 'WRAITH CONSTRUCT', feelNoPain: 5,
  },
  'Steadfast Determination': {
    id: 'e981092b-18e0-509b-9fd8-c29379c4be32', detachment: 'Fellhammer Siege-host', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], excludedKeyword: 'DAMNED', feelNoPain: 5,
  },
  'Courageous Stand': {
    id: '39d423ce-a665-5cce-8b46-d0f38af84fd3', detachment: 'Questoris Companions', cost: 1, phases: [2, 4],
    keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], feelNoPain: 6,
  },
  'Stimm Injectors': {
    id: '38fd0e3e-9208-5d2b-8ec8-221f06bdb19b', detachment: 'Retaliation Cadre', cost: 1, phases: [2, 4],
    keywords: ['T’AU EMPIRE', 'BATTLESUIT'], feelNoPain: 6,
  },
  'In the Shadow of Brass Idols': {
    id: 'ad97a9cd-7b70-5077-ba2c-8155cff2432d', detachment: 'Cult of Blood', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['JAKHALS', 'GOREMONGERS'], feelNoPain: 6,
    feelNoPainSupport: { threshold: 5, options: [
      { distance: 6, keywords: ['WORLD EATERS', 'MONSTER'] },
      { distance: 9, keywords: ['WORLD EATERS', 'TITANIC'] },
    ] },
  },
  'Luminescent Blessing': {
    id: '45154f3b-f181-504c-a0a0-38152f85fb8d', detachment: 'Data-psalm Conclave', cost: 1, phases: [2],
    keywords: ['CULT MECHANICUS'], modelKeyword: 'CULT MECHANICUS', invulnerable: 4,
  },
  'Diabolic Bulwark': {
    id: '77bac96d-5ec1-5f5a-b62f-f73f02c46a4a', detachment: 'Infernal Lance', cost: 1, phases: [2],
    keywords: ['CHAOS KNIGHTS'], invulnerable: 4,
  },
  'Night Shield': {
    id: '9cb17a1a-dc71-5963-adca-7dfd4d7cd56d', detachment: 'Skysplinter Assault', cost: 1, phases: [2],
    keywords: ['DRUKHARI', 'VEHICLE'], invulnerable: 4,
  },
  'Deft Manoeuvring': {
    id: 'c55ea430-bdf3-5c1c-be0b-eeb6e081edf8', detachment: 'Outlander Claw', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['ACHILLES RIDGERUNNERS', 'ATALAN JACKALS'], invulnerable: 4,
  },
  'Rotate Ion Shields': {
    id: '8bf61afb-8b34-5eab-955e-983d9ce49ba0', detachment: 'Valourstrike Lance', cost: 1, phases: [2],
    keywords: ['IMPERIAL KNIGHTS'], invulnerable: 4,
  },
  'Quantum Deflection': {
    id: '7fe0131f-9c6f-5b13-bcf6-b8592c8dab5e', detachment: 'Hypercrypt Legion', cost: 1, phases: [2, 4],
    keywords: ['NECRONS', 'VEHICLE'], invulnerable: 4,
  },
  'Warped Vicissitude': {
    id: '10b0f637-a0ea-555b-b99a-0849ca04c07e', detachment: 'Warpmeld Pact', cost: 1, phases: [2, 4],
    keywords: ['TZAANGORS'], invulnerable: 4,
  },
  'Shield of Aversion': {
    id: 'f14bd68a-4150-5694-ac93-2d53cb0626b2', detachment: 'Bringers of Flame', cost: 1, phases: [2, 4],
    keywords: ['ADEPTA SORORITAS'], apPenalty: 'attack',
  },
  'Additional Armour': {
    id: 'a0044bc6-3533-582e-aef3-7e0e6106dd5e', detachment: 'Grizzled Company', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM'], apPenalty: 'phase',
  },
  'Unfailingly Obdurate': {
    id: 'e200b0e0-6b92-5e10-bcbb-4e383a459cc0', detachment: 'Renegade Raiders', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES'], excludedKeyword: 'DAMNED', apPenalty: 'attack',
  },
  'Empyric Dislocation': {
    id: 'ab5f3f11-e1ff-5d34-b252-0f78ca2cb08d', detachment: 'Warpstrike Champions', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES'], excludedKeyword: 'DAMNED', apPenalty: 'attack',
  },
  'Hellforged Construction': {
    id: 'cd648c64-7d90-5bc2-851c-962ad96f12c6', detachment: 'Infernal Lance', cost: 1, phases: [4],
    keywords: ['CHAOS KNIGHTS'], apPenalty: 'attack',
  },
  'Stalking Focus': {
    id: 'fc793892-2416-5644-b68d-c178ea04de2a', detachment: 'Hunting Warpack', cost: 1, phases: [2],
    keywords: ['WAR DOG'], requiresObjective: true, apPenalty: 'attack',
  },
  'Beasthide Manifestation': {
    id: 'c529c3f5-5050-5dd9-8521-5704bc938bfe', detachment: 'Helhunt Lance', cost: 1, phases: [2, 4],
    keywords: ['CHAOS KNIGHTS'], apPenalty: 'attack',
  },
  'Let Duty Be Your Shield': {
    id: '8f44a942-ff2a-5363-a171-86f76efd8de9', detachment: 'Spearhead-at-Arms', cost: 1, phases: [2],
    keywords: ['ARMIGER'], apPenalty: 'phase',
  },
  'Hex-Marked Armour': {
    id: 'd89746b9-f772-5d31-b3ab-d78b24f2a5be', detachment: 'Warpforged Cabal', cost: 1, phases: [2, 4],
    keywords: ['THOUSAND SONS', 'VEHICLE'], apPenalty: 'attack',
  },
  'Wraithbone Armour': {
    id: '2a68b7e9-750f-5593-96d7-65c67d38957e', detachment: 'Spirit Conclave', cost: 1, phases: [2, 4],
    keywords: ['WRAITH CONSTRUCT'], excludedKeyword: 'TITANIC', damageReduction: true,
  },
  'Ablative Plating': {
    id: '92bc31fb-595f-574f-8042-942509f004f9', detachment: 'Hammer of the Emperor', cost: 2, phases: [2],
    keywords: ['ASTRA MILITARUM', 'VEHICLE'], damageReduction: true, damageReductionOnAllocation: true,
  },
  'Runes of Disdain': {
    id: 'f46c4790-ff8a-5367-86af-783d9f03a5e7', detachment: 'Lords of Dread', cost: 2, phases: [2, 4],
    keywords: ['CHAOS KNIGHTS', 'CHARACTER'], damageReduction: true,
  },
  'Disgustingly Resilient': {
    id: 'b7469816-745d-5b2f-8da3-cb56487d7c2f', detachment: 'Virulent Vectorium', cost: 2, phases: [2, 4],
    keywords: ['DEATH GUARD'], damageReduction: true,
  },
  'Insensible to Pain': {
    id: 'ed1fc7d1-d776-54e9-b33b-8b8d65cc1c17', detachment: 'Realspace Raiders', cost: 2, phases: [2, 4],
    keywords: ['HAEMONCULUS COVENS'], damageReduction: true,
  },
  'Wrath Beyond Reason': {
    id: 'c0eb2b02-bcec-56d2-9895-2fab39173ea6', detachment: 'Butchers of Khorne', cost: 2, phases: [2],
    keywords: ['TERMINATOR SQUAD'], damageReduction: true, damageReductionDuration: 'attack',
  },
  'Thick-skulled Obdurance': {
    id: 'f44659d3-5a21-5c35-8ead-bd593886551a', detachment: 'Abhuman Auxiliaries', cost: 1, phases: [2, 4],
    keywords: [], keywordGroups: [['BULLGRYN SQUAD'], ['OGRYN SQUAD']], requiresObjective: true, apPenalty: 'attack',
  },
  'Stalwart Protector': {
    id: 'ef171695-babb-5e3d-ac1d-5dbbbada684f', detachment: 'Combined Arms', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM', 'VEHICLE'], coverageScreen: true,
  },
  'Orbital Oversight': {
    id: 'a5f72f45-4cd0-5f61-a30f-f85e1a4f5018', detachment: 'Veiled Blade Elimination Force', cost: 1, phases: [2],
    keywords: ['AGENTS OF THE IMPERIUM', 'INFANTRY'], maxAttackRange: 18, loneOperativeAttackRange: 6,
  },
  'Displacer Field': {
    id: '349d586f-0990-537a-9968-afa9d9347451', detachment: 'Imperialis Fleet', cost: 1, phases: [2],
    keywords: ['AGENTS OF THE IMPERIUM', 'CHARACTER'], excludedKeyword: 'OFFICIO ASSASSINORUM', invulnerable: 4,
  },
  'Selfless Bodyguard': {
    id: '56efbd99-5d6f-5458-943e-e603442df134', detachment: 'Imperialis Fleet', cost: 1, phases: [2, 4],
    keywords: ['AGENTS OF THE IMPERIUM'], attached: true,
  },
  'Devoted Crew': {
    id: 'c123070f-8096-5387-b442-30cf595f7b1c', detachment: 'Outlander Claw', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['GOLIATH ROCKGRINDER', 'GOLIATH TRUCK'], damageReduction: true,
  },
  'Nanoassembly Protocols': {
    id: '8e11bc9f-ff06-5876-b3b9-1e6f8b9fcc8a', detachment: 'Obeisance Phalanx', cost: 1, phases: [2, 4],
    keywords: ['NECRONS', 'VEHICLE'], damageReduction: true,
  },
  'Counterfire Defence Systems': {
    id: 'c0e2da84-ac0a-5916-99ad-04f0ff34c67c', detachment: 'Mont’ka', cost: 2, phases: [2],
    keywords: ['T’AU EMPIRE'], damageReduction: true,
  },
  'Implacable Guardians': {
    id: '8280fc66-69ff-53cf-a1df-66e8e1ff91c1', detachment: 'Rubricae Phalanx', cost: 2, phases: [2],
    keywords: ['RUBRIC MARINES', 'PSYKER'], excludedModelKeyword: 'PSYKER', damageReduction: true,
  },
  'Frenzied Resilience': {
    id: '364dbf55-d7e2-5449-81bc-c929811c1c0e', detachment: 'Berzerker Warband', cost: 2, phases: [4],
    keywords: ['WORLD EATERS'], damageReduction: true,
  },
  'Tactical Dreadnought Fortitude': {
    id: '5b08d960-25e9-53c6-89e6-99e646740ed5', detachment: 'Terminator Storm Force', cost: 2, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES', 'TERMINATOR'], damageReduction: true,
  },
  'Heroic Resolve': {
    id: '4163a28e-32c3-5ba9-a76f-18a4ec3a4a23', detachment: 'Champions of Fenris', cost: 2, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES', 'CHARACTER'], damageReduction: true,
  },
  'Contemptuous Disregard': {
    id: '5e28084b-9550-561b-986c-5517b45e85e0', detachment: 'Veterans of the Long War', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES'], excludedKeyword: 'DAMNED', apPenalty: 'attack',
    variants: [{ id: '88b399d8-5c76-5b60-a629-7b154ca3433b', detachment: 'Court of the Phoenician',
      keywords: ['EMPEROR’S CHILDREN'], excludedKeyword: undefined, apPenalty: undefined,
      proactive: 'phase', greaterStrengthOnly: true }],
  },
  'Armour of Contempt': {
    id: 'a62d36df-8706-5f7b-bba9-dd9db8778c45', detachment: 'Ordo Xenos, Alien Hunters', cost: 1, phases: [2, 4],
    keywords: ['DEATHWATCH'], apPenalty: 'attack',
    variants: [
      { id: '5890f4f9-eea3-5a34-9bef-0b0f9562cd17', detachment: 'Black Spear Task Force', keywords: ['ADEPTUS ASTARTES'] },
      { id: '56e27aef-9963-5ca2-aa87-0f6522bcb0fe', detachment: 'Blade of Ultramar', keywords: ['ADEPTUS ASTARTES'] },
      { id: '5bbc6657-a9f4-5b26-9a2e-e3be14eab3f2', detachment: 'Gladius Task Force', keywords: ['ADEPTUS ASTARTES'] },
      { id: '1a97f479-5b1a-525e-90d3-90a228cd4f7a', detachment: 'Tactical Brethren', keywords: ['ADEPTUS ASTARTES'] },
      { id: '163980a1-ca7e-5bda-87bc-0b039e81f93a', detachment: 'Devastator Brethren', keywords: ['ADEPTUS ASTARTES'] },
      { id: '4c22ce4f-9405-54cc-b4e3-2f3c86673f8b', detachment: 'Assault Brethren', keywords: ['ADEPTUS ASTARTES'] },
    ],
  },
  'Truesilver Armour': {
    id: '525a13c3-f319-5bef-8a34-85bed30d8bf4', detachment: 'Ordo Malleus, Daemon Hunters', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS TERMINATOR SQUAD'], apPenalty: 'attack',
  },
  'Acrobatic Display': {
    id: '65531ba9-df00-592e-b7a7-330440a65877', detachment: 'Spectacle of Spite', cost: 1, phases: [2],
    keywords: ['WYCH CULT'], invulnerable: 5,
    variants: [{ id: 'abbf1abe-d1d7-5822-8d1e-fddc42ad3528', detachment: 'Exhibition of Slaughter', keywords: ['WYCH CULT'] }],
  },
  'Brëkkeknots': {
    id: '9b19ff6e-cff4-5fbb-9536-0bc00fe708e5', detachment: 'Hearthband', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['KÂHL', 'ÛTHAR THE DESTINED', 'EINHYR HEARTHGUARD'], invulnerable: 4,
    variants: [{ id: '628d2269-9ed5-5e29-87fa-84da34f51fbd', detachment: 'Hearthguard Covenant',
      keywords: [], anyKeyword: ['EINHYR HEARTHGUARD'] }],
  },
  'Cloak and Shadow': {
    id: '2ab30da6-6f26-56eb-8554-3beb7611414b', detachment: 'Corsair Coterie', cost: 1, phases: [2],
    keywords: ['AELDARI', 'INFANTRY'], controlledObjective: true, cover: true, maxAttackRange: 18,
  },
  'Festering Miasma': {
    id: '86115939-ac20-5245-b7d0-12959d482faf', detachment: 'Pactbound Zealots', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], cover: true, maxAttackRange: 18, rangeKeyword: 'NURGLE',
  },
  'Shining Veil': {
    id: '37ac57dc-898b-5a6e-9df6-5b2dd400c1d9', detachment: 'Brotherhood Strike', cost: 1, phases: [2],
    keywords: ['GREY KNIGHTS'], cover: true,
  },
  'Dispersed Formation': {
    id: 'b6432619-26fa-5667-8e2d-fae314164f75', detachment: 'Persecution Prospect', cost: 1, phases: [2],
    keywords: ['LEAGUES OF VOTANN'], anyKeyword: ['INFANTRY', 'MOUNTED'], cover: true,
  },
  'Weavewërke Buttress': {
    id: 'bf87265f-5e18-548e-9efd-b9c3627b03a6', detachment: 'Dêlve Assault Shift', cost: 1, phases: [2],
    keywords: ['LEAGUES OF VOTANN', 'INFANTRY'], doctrine: 'Hostile Acquisition',
  },
  'Void Hardened': {
    id: '1005669e-d725-5b9a-8675-ce3ebe1be036', detachment: 'Needgaârd Oathband', cost: 1, phases: [2, 4],
    keywords: ['LEAGUES OF VOTANN'], doctrine: 'Fortify Takeover', apPenalty: 'attack',
  },
};

export function attackDefenceStratagem(rule: string): AttackDefenceConfig | undefined {
  return Object.hasOwn(attackDefenceStratagems, rule) ? attackDefenceStratagems[rule as AttackDefenceStratagem] : undefined;
}

type FallBackStratagemConfig = {
  id: string; detachment: string; keywords: readonly string[]; cost?: 2;
  anyKeyword?: readonly string[];
  keywordGroups?: readonly (readonly string[])[];
  grant: 'shoot' | 'charge' | 'both' | 'choose' | 'action'; chargeWith?: string; bothWith?: string;
  partner?: StratagemPartner;
  onDeclaration?: true;
  advanceAssault?: true;
  advanceCharge?: true;
};

export const fallBackStratagems = {
  'Pitiless Focus': { id: 'c84762fe-0dfe-5fb3-8c71-66c67462d411', detachment: 'Bastions of Tyranny',
    keywords: ['KNIGHT TYRANT'], grant: 'shoot', onDeclaration: true },
  'Strands of Time': { id: 'af38cfd8-8174-5e5f-a440-c5e8630fc50f', detachment: 'Hexwarp Thrallband',
    keywords: ['THOUSAND SONS', 'PSYKER'], grant: 'choose' },
  'Prismatic Displacement': { id: 'afa81e43-8e70-597c-aa49-86d2dca3a6ce', detachment: 'Servants of Change',
    keywords: ['MUTANT'], keywordGroups: [['INFANTRY'], ['MOUNTED']], grant: 'both', onDeclaration: true, advanceAssault: true, advanceCharge: true },
  'Temporal Instability': { id: '99952d8d-2326-5549-9dc9-af4103753080', detachment: 'Servants of Change',
    keywords: ['MUTANT'], keywordGroups: [['INFANTRY'], ['MOUNTED']], grant: 'action', onDeclaration: true },
  'In the Shadow of Giants': { id: 'ae7c33b1-4b80-5efe-a9aa-37935b41e335', detachment: 'Questor Forgepact',
    keywords: ['ADEPTUS MECHANICUS'], grant: 'action', onDeclaration: true },
  'Multitudinous Limbs': { id: '32d15e3c-528e-50cb-9138-a956961af896', detachment: 'Ritual of Regeneration',
    keywords: ['THOUSAND SONS', 'PSYKER'], keywordGroups: [['INFANTRY'], ['MOUNTED']], grant: 'action', onDeclaration: true },
  'At Spear’s Length': { id: '7973930c-52cd-57e8-a61d-3cc4fc11280b', detachment: 'Solar Watch',
    keywords: ['ADEPTUS CUSTODES'], grant: 'shoot', onDeclaration: true },
  'Manoeuvre and Fire': { id: '54af0ff0-6715-5b5e-b5e8-8ed258afaa3a', detachment: 'Aquilan Shield',
    keywords: ['ADEPTUS CUSTODES'], grant: 'both', onDeclaration: true },
  'Overloaded Safeguards': { id: '16e9202e-ad98-570d-bd6c-7705d80b2676', detachment: 'Lords of the Forge',
    keywords: ['TECH-PRIEST'], grant: 'both', onDeclaration: true },
  'Lurk and Strike': { id: 'a18e8e1f-fd20-59d3-8eed-4d19d7f349e8', detachment: 'Purestrain Broodswarm',
    keywords: ['PURESTRAIN GENESTEALERS'], grant: 'charge', onDeclaration: true },
  'Lethal Ruse': { id: '32c48d7b-49fb-5204-87a4-d8c21bf849b1', detachment: 'Corsair Coterie',
    keywords: ['AELDARI'], grant: 'charge' },
  'Vectored Engines': { id: 'e562b08e-fa91-53fb-ab4e-6d1ab2221d3c', detachment: 'Armoured Warhost',
    keywords: ['AELDARI', 'VEHICLE'], grant: 'shoot', onDeclaration: true },
  'Mind Mostly on the Mission': { id: 'bb29a113-7f32-5ec0-baaf-7818f62e720b', detachment: 'Taktikal Brigade',
    keywords: ['ORKS'], anyKeyword: ['BOYZ', 'KOMMANDOS', 'STORMBOYZ'], grant: 'action', onDeclaration: true },
  'Soul-locked': { id: '5b85c215-1e48-5329-aeec-fbd3788e3d6f', detachment: 'Fires of Purgation',
    keywords: ['GREY KNIGHTS', 'PURGATION SQUAD'], grant: 'shoot', onDeclaration: true },
  'Raking Pass': { id: '64c6d69c-a0a1-5235-8060-9bbf1bf54e12', detachment: 'Murdertalon Raiders',
    keywords: ['HERETIC ASTARTES', 'INFANTRY', 'FLY'], grant: 'charge', onDeclaration: true },
  'Unflinching Determination': { id: '6422fee7-280f-5fae-adb8-71451fef49fc', detachment: 'Sacred Champions',
    keywords: ['CELESTIAN SACRESANTS'], grant: 'both', onDeclaration: true, advanceAssault: true, advanceCharge: true },
  'Mobile Lethality': { id: '2fb1b154-c8b5-5ab4-880e-2f86f03f50ff', detachment: 'Spearpoint Task Force',
    keywords: ['ADEPTUS ASTARTES'], grant: 'shoot', onDeclaration: true, advanceAssault: true },
  'Guided Retreat': { id: 'd6b652c2-672a-5176-95c7-ceccbe544c45', detachment: 'Haloscreed Battle Clade',
    keywords: ['ADEPTUS MECHANICUS'], grant: 'both', onDeclaration: true },
  'Omnilocked Strafing': { id: 'd140bf34-d627-5ce4-adb8-630338cdb27f', detachment: 'Skyshroud Spearhead',
    keywords: ['NECRONS', 'MOUNTED'], grant: 'shoot', onDeclaration: true },
  'Urgent Metamorphosis': { id: '69edd9b0-a07b-58da-a169-1b0dd25e224b', detachment: 'Tools of Torment',
    keywords: ['HAEMONCULUS COVENS'], grant: 'charge', onDeclaration: true },
  'Sculpting the Stage': { id: '1cd6bf16-faac-52a6-b015-086596d7d5d2', detachment: 'Exhibition of Slaughter',
    keywords: ['WYCH CULT'], grant: 'action', onDeclaration: true },
  'Boundless Zeal': { id: '0441c667-bdb5-5cb0-bf6d-90daa60ead02', detachment: 'Penitent Host', keywords: ['ADEPTA SORORITAS'], grant: 'choose', bothWith: 'PENITENT' },
  'Indefatigable Dedication': { id: 'fa76752a-a477-5dc2-923d-aafbe9c62927', detachment: 'Champions of Faith', keywords: ['ADEPTA SORORITAS'], grant: 'shoot', chargeWith: 'Righteous' },
  'Unrelenting Aggression': { id: '498eb7ba-5ee8-5950-8f31-5313ee6fd9be', detachment: 'Eradication Cohort', keywords: ['ADEPTUS MECHANICUS'], grant: 'shoot', chargeWith: 'SKITARII' },
  'Mocking Flight': { id: '642ffdda-2b8b-5fc5-a7ac-f490392c9eff', detachment: 'Ghosts of the Webway', keywords: ['HARLEQUINS'], grant: 'both' },
  'Feigned Retreat': { id: '52eb931a-9ff9-573b-8236-c8ee94eb4c5e', detachment: 'Warhost', keywords: ['ASURYANI'], grant: 'both' },
  'Steel Heart': { id: 'f684719e-d04d-5626-bdbe-c34177143bd2', detachment: 'Ordo Malleus, Daemon Hunters', keywords: ['GREY KNIGHTS TERMINATOR SQUAD'], grant: 'both' },
  'Tactical Withdrawal': { id: '8fec06c9-2bc6-5648-b6f0-66464e345e4e', detachment: 'Hammer of the Emperor', keywords: ['SQUADRON'], grant: 'shoot' },
  'Coils of Deception': { id: '8cf0897e-42a8-5e59-923e-f4bcc498cdfa', detachment: 'Deceptors', keywords: ['HERETIC ASTARTES'], grant: 'shoot' },
  'Relentless Terror': { id: '28dc8d66-6242-5657-9dcd-2101fcdf3d07', detachment: 'Nightmare Hunt', keywords: ['HERETIC ASTARTES', 'INFANTRY'], grant: 'both' },
  'Contemptuous Volleys': { id: '51afb6f7-0e94-50b8-a839-b0d9abebb8e4', detachment: 'Helhunt Lance', keywords: ['CHAOS KNIGHTS'], grant: 'both' },
  'Cunning Hunter': { id: '5c6cf6e3-3359-5c95-b7c7-9dff5ccf1713', detachment: 'Houndpack Lance', keywords: ['WAR DOG'], grant: 'both' },
  'Feigned Weakness': { id: 'ba710666-e719-59c0-8eca-119e9e841362', detachment: 'Spectacle of Spite', keywords: ['DRUKHARI'], grant: 'both' },
  'Redoubled Assault': { id: '1cbbc376-2948-5d40-b05b-fea6851b0f3d', detachment: 'Sanctic Spearhead', keywords: ['GREY KNIGHTS', 'VEHICLE'], grant: 'both' },
  'Unstoppable Warrior': { id: '33beed1c-4e87-5a95-b20e-08bdd56d6dbf', detachment: 'Questoris Companions', keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], cost: 2, grant: 'both' },
  'Guerrilla Warriors': { id: '9ab8d24a-cd85-5091-8458-b48a63a1d5f8', detachment: 'Kroot Hunting Pack', keywords: ['KROOT'], grant: 'both' },
  'Ardent Automata': { id: '9467274f-7188-513a-94b6-4b16d9ffa5d6', detachment: 'Rubricae Phalanx', keywords: ['RUBRICAE'], grant: 'both' },
  'Ordered Retreat': { id: 'd8ab87fb-0810-52d9-9cd3-a58f3a2112d9', detachment: 'Needgaârd Oathband', keywords: ['LEAGUES OF VOTANN'], grant: 'both' },
  'Unyielding Aggression': { id: '81783e71-bc05-51ad-b97c-d22fb5415793', detachment: 'Hearthband', keywords: ['LEAGUES OF VOTANN', 'INFANTRY'], grant: 'both' },
  'Grand Artifice': { id: 'cae6aad6-27c0-5de4-8f30-41238375d627', detachment: 'Mercenary Oathband', keywords: ['LEAGUES OF VOTANN'], grant: 'both' },
  'Cyberspirit Machinations': { id: '0f2266aa-6d7b-57dc-a087-7af479afa67c', detachment: 'Warpforged Cabal',
    keywords: ['THOUSAND SONS', 'VEHICLE'], grant: 'both', partner: { keywords: ['THOUSAND SONS', 'PSYKER'], distance: 6, required: true } },
} satisfies Record<string, FallBackStratagemConfig>;
export const fallBackStratagemNames = Object.keys(fallBackStratagems) as (keyof typeof fallBackStratagems)[];
const dreadTalonsRelentlessTerror: FallBackStratagemConfig = { id: 'c2993b05-c427-5179-8f62-16e7e5dde404', detachment: 'Dread Talons',
  keywords: ['HERETIC ASTARTES', 'INFANTRY'], grant: 'charge' };

type MobilityStratagemConfig = {
  id: string; detachment: string; keywords: readonly string[]; phases: readonly number[];
  advance?: 'shoot' | 'charge' | 'both'; retreat?: 'shoot' | 'charge' | 'both'; ends: 'phase' | 'turn';
  rangedAssault?: true;
  chargePassengers?: string;
  normalMoveBonus?: 5;
  openingPhase?: true; beforeMoving?: true; keywordGroups?: readonly (readonly string[])[];
  excludedKeywords?: readonly string[]; enhancedKeyword?: string; enhancedRetreat?: true; requiresShadowOfChaos?: true;
  fixedAdvance?: true | string;
  movementWindow?: 'selected-advance' | 'completed-advance' | 'completed-advance-or-retreat';
  chargeBonusForTargetsOnObjective?: true;
  chargeRequiresEngagedTarget?: string;
};

const mobilityStratagems = {
  'Inexorable Advance': { id: '99e18e99-6219-5acb-8a5f-45392d4cb0fb', detachment: 'Rubricae Phalanx', phases: [1],
    keywords: ['RUBRICAE'], rangedAssault: true, ends: 'turn' },
  'Aggressive Mobility': { id: '879bcf3c-7a1f-5c3a-a394-b170f7de8650', detachment: 'Mont’ka', phases: [1],
    keywords: ['T’AU EMPIRE'], beforeMoving: true, fixedAdvance: true, ends: 'phase' },
  'Alien Expertise': { id: 'df194ac2-9e97-5f72-b303-b8a39db3c021', detachment: 'Auxiliary Cadre', phases: [1],
    keywords: [], keywordGroups: [['KROOT'], ['VESPID STINGWINGS']], movementWindow: 'selected-advance', advance: 'charge', ends: 'turn' },
  'Protocol of the Sudden Storm': { id: 'eea0dbfe-e39a-585f-804e-8c38a78bb620', detachment: 'Awakened Dynasty',
    phases: [1], keywords: ['NECRONS'], rangedAssault: true, ends: 'turn' },
  '’Ere We Go': { id: '7a171636-03e1-53ef-808f-0b57606c7167', detachment: 'Green Tide', phases: [1], keywords: [],
    keywordGroups: [['BEAST SNAGGA BOYZ'], ['BOYZ']], ends: 'phase', movementWindow: 'selected-advance' },
  'Emperor’s Will': { id: '20a41010-d7fd-550e-854d-26536b0214f1', detachment: 'Imperialis Fleet', phases: [1],
    keywords: ['AGENTS OF THE IMPERIUM'], advance: 'shoot', retreat: 'shoot', ends: 'turn' },
  'Chronoshift': { id: '26fbbe90-1d00-5f73-8c86-f6fbff1adf5c', detachment: 'Starshatter Arsenal', phases: [1],
    keywords: ['NECRONS'], keywordGroups: [['VEHICLE'], ['MOUNTED']], excludedKeywords: ['TITANIC'],
    beforeMoving: true, fixedAdvance: true, ends: 'phase' },
  'Expedited Purge Protocol': { id: '59a68e42-4c84-547c-a069-4805408643df', detachment: 'Skitarii Hunter Cohort',
    phases: [3], keywords: ['SKITARII'], advance: 'charge', ends: 'phase' },
  'Wind of Blades': { id: '4e1d108d-5e12-56b0-b06b-30e4560324be', detachment: 'Windrider Host', phases: [1], keywords: [],
    keywordGroups: [['ASURYANI', 'MOUNTED'], ['VYPER'], ['VYPERS']], advance: 'both', retreat: 'both', ends: 'turn', beforeMoving: true },
  'Striking Stride': { id: '7769c584-f37a-552d-933a-757cbb5e5e37', detachment: 'Serpent’s Brood', phases: [3], keywords: ['HARLEQUINS'], advance: 'charge', ends: 'phase' },
  'At the Tyrant’s Command': { id: '414d8580-c55e-580e-a6c2-8418c2dedf01', detachment: 'Huron’s Marauders', phases: [1],
    keywords: ['HERETIC ASTARTES'], excludedKeywords: ['MONSTER', 'VEHICLE'], advance: 'both', ends: 'turn' },
  'Reckless Haste': { id: 'e178fa99-fdbc-5252-8c18-64ad6d14eb08', detachment: 'Chaos Cult', phases: [3], keywords: ['DAMNED'], advance: 'charge', ends: 'turn' },
  'Malicious Surge': { id: '3cc2f54d-cba4-5147-a2fb-b134d8ab5d2f', detachment: 'Nightmare Hunt', phases: [3],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], advance: 'charge', ends: 'phase' },
  'Warp Flicker': { id: 'fb034044-1db2-5651-92c9-72aa1a1c1377', detachment: 'Warpstrike Champions', phases: [1], keywords: [],
    keywordGroups: [['HERETIC ASTARTES', 'TERMINATOR'], ['OBLITERATORS'], ['MUTILATORS']], advance: 'both', ends: 'turn' },
  'Torpefying Refrain': { id: '8fd074a0-77e1-571d-81d8-3241f8425b5d', detachment: 'Pactbound Zealots', phases: [1],
    keywords: ['HERETIC ASTARTES'], retreat: 'charge', enhancedKeyword: 'SLAANESH', enhancedRetreat: true, ends: 'turn' },
  Autostimulants: { id: '71770a73-8529-59ad-a1e2-2664b378658b', detachment: 'Creations of Bile', phases: [3], keywords: ['HERETIC ASTARTES', 'INFANTRY'],
    openingPhase: true, advance: 'charge', ends: 'turn' },
  'Blood Begets Skulls': { id: '87bfcca9-9c23-5793-abf7-0ff1e9ba4542', detachment: 'Blood Legion', phases: [3],
    keywords: ['LEGIONES DAEMONICA', 'KHORNE'], advance: 'charge', ends: 'phase' },
  'Warp Surge': { id: 'e1527a5f-36b5-57e9-8125-9f9b000a5a6f', detachment: 'Daemonic Incursion', phases: [3],
    keywords: ['LEGIONES DAEMONICA'], advance: 'charge', ends: 'phase', requiresShadowOfChaos: true },
  'Touched by Tzeentch': { id: '11381006-f1f8-5267-b9ff-d61f96c9e90c', detachment: 'Warpmeld Pact', phases: [1],
    keywords: ['TZEENTCH', 'MUTANT'], openingPhase: true, advance: 'both', ends: 'turn' },
  'Time to Strike': { id: '07224579-9d36-5b80-abb7-0a1b89354ff8', detachment: 'Guardian Battlehost', phases: [1],
    keywords: ['STORM GUARDIANS'], beforeMoving: true, advance: 'both', fixedAdvance: true, ends: 'turn' },
  'Honour the Prince': { id: '37a607cf-70f5-55a7-a6dc-7e0d34a32d62', detachment: 'Mercurial Host', phases: [1],
    keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'], beforeMoving: true, fixedAdvance: true, ends: 'phase' },
  'Warpcharged Engines': { id: '724ddc08-4556-58a9-a981-db70fdcc3724', detachment: 'Renegade Raiders', phases: [1],
    keywords: ['HERETIC ASTARTES'], keywordGroups: [['TRANSPORT'], ['MOUNTED']], beforeMoving: true, fixedAdvance: true, ends: 'phase' },
  'Lash of Guilt': { id: '65b8145a-38b6-583c-8fd4-1d1f334aadf0', detachment: 'Penitent Host', phases: [1],
    keywords: ['PENITENT'], movementWindow: 'selected-advance', advance: 'charge', fixedAdvance: 'PENITENT ENGINES', ends: 'turn' },
  'Carry Forth the Faithful': { id: '4645fe4d-36e1-5ce1-9440-4d3b9da65b9f', detachment: 'Bringers of Flame',
    phases: [1], keywords: ['ADEPTA SORORITAS', 'TRANSPORT'], movementWindow: 'selected-advance', ends: 'turn' },
  'Seize the Prize': { id: '186a2d71-6bd5-562c-b6ad-e5be386c5a34', detachment: 'Huron’s Marauders', phases: [1],
    keywords: ['HERETIC ASTARTES'], excludedKeywords: ['MONSTER', 'VEHICLE'],
    movementWindow: 'selected-advance', fixedAdvance: true, ends: 'phase' },
  'Sudden Onslaught': { id: '7831461e-ab62-5911-bc52-2d623bd500e9', detachment: 'Stormlance Task Force', phases: [1],
    keywords: ['ADEPTUS ASTARTES'], keywordGroups: [['MOUNTED'], ['SPEEDER']],
    movementWindow: 'selected-advance', fixedAdvance: true, ends: 'phase' },
  'Full-Throttle Assault': { id: '711e548f-b1e1-56c4-9814-c33c9f25bb66', detachment: 'Goretrack Onslaught', phases: [1],
    keywords: ['WORLD EATERS', 'RHINO'], beforeMoving: true, chargePassengers: 'WORLD EATERS', ends: 'phase' },
  'Aggressive Impulse': { id: 'd00bc98b-685b-5377-918f-19d6fce25e4c', detachment: 'Haloscreed Battle Clade', phases: [1],
    keywords: ['SKORPIUS DUNERIDER'], beforeMoving: true, chargePassengers: 'ADEPTUS MECHANICUS', ends: 'phase' },
  Murkshadows: { id: '631c47be-c3b3-50a4-8f09-b24ff3128113', detachment: 'Plague Legion', phases: [1],
    keywords: ['LEGIONES DAEMONICA', 'NURGLE', 'INFANTRY'], normalMoveBonus: 5, ends: 'phase' },
  'Preternatural Rapidity': { id: 'ef6bed83-2bbe-5adc-9644-fd6e4b57290d', detachment: 'Dread Host', phases: [1],
    keywords: ['ADEPTUS CUSTODES'], movementWindow: 'completed-advance', advance: 'charge', ends: 'turn' },
  'Unceasing Onslaught': { id: 'fd2d9cd1-9d8a-5a9c-ad12-ece9281fdba6', detachment: 'Might of the Moritoi', phases: [1],
    keywords: ['ADEPTUS CUSTODES', 'DREADNOUGHT'], movementWindow: 'completed-advance', advance: 'charge', rangedAssault: true, ends: 'turn' },
  'Unlimited Endurance': { id: '8d8e292d-37f7-5a60-ad21-e23cf93f6ca8', detachment: 'Guardians of the Throne', phases: [1],
    keywords: ['ADEPTUS CUSTODES'], movementWindow: 'completed-advance', advance: 'charge', rangedAssault: true, ends: 'turn' },
  'Chant of Electrotraction': { id: '1686391d-7e8d-522f-8258-12ec2e34699f', detachment: 'Luminen Auto-Choir', phases: [1],
    keywords: ['ELECTRO-PRIESTS'], movementWindow: 'selected-advance', advance: 'charge', ends: 'turn' },
  'Reaver’s Haste': { id: 'b31fc0d2-de5c-587a-bd2d-5da935948f46', detachment: 'Renegade Raiders', phases: [3],
    keywords: ['HERETIC ASTARTES'], keywordGroups: [['INFANTRY'], ['MOUNTED']], advance: 'charge', ends: 'phase',
    chargeBonusForTargetsOnObjective: true },
  'Sycophantic Surge': { id: 'dcea49fb-8e56-51a5-84c9-1a7b0fa25729', detachment: 'Carnival of Excess', phases: [3],
    keywords: ['LEGIONS OF EXCESS'], advance: 'charge', retreat: 'charge', ends: 'phase', chargeRequiresEngagedTarget: 'EMPEROR’S CHILDREN' },
  'Blazing Advance': { id: '6b9a903d-43a0-539a-a244-8861394d612b', detachment: 'Hammer of the Emperor', phases: [1],
    keywords: ['SQUADRON'], movementWindow: 'completed-advance', advance: 'shoot', ends: 'turn' },
  'Mobile Firebase': { id: 'f01feb14-1edf-5d40-8743-831b6a1d22ed', detachment: 'Armoured Infantry', phases: [1],
    keywords: ['ARMOURED SKIRMISHER'], movementWindow: 'completed-advance-or-retreat', advance: 'shoot', retreat: 'shoot', ends: 'turn' },
  'Shorten The Odds': { id: '662bde34-5738-57e7-ae02-bdcb40fde301', detachment: 'Reaper’s Wager', phases: [1],
    keywords: [], keywordGroups: [['DRUKHARI'], ['HARLEQUINS']], movementWindow: 'completed-advance', advance: 'both', ends: 'turn' },
  'Forge-Fire Surge': { id: '6858c840-f990-5ea8-9c89-b8aae12a51c1', detachment: 'Cult of the Arkifane', phases: [1],
    keywords: ['HERETIC ASTARTES'], movementWindow: 'completed-advance', advance: 'shoot', enhancedKeyword: 'SOUL FORGE', ends: 'turn' },
  'Apoplectic Frenzy': { id: '115a0d0b-5a78-548b-b718-551cfd9fbd6e', detachment: 'Berzerker Warband', phases: [1],
    keywords: ['KHORNE BERZERKERS'], movementWindow: 'selected-advance', advance: 'charge', ends: 'turn' },
  Celerity: { id: '79f334e7-bcd3-5ca4-8027-0e0b7b502f26', detachment: 'Banishers', phases: [3],
    keywords: ['GREY KNIGHTS', 'PSYKER', 'INFANTRY'], advance: 'charge', ends: 'turn' },
  'Darting Attacks': { id: 'cf81227e-d68a-5654-9a2d-575278e02c8f', detachment: 'Final Day', phases: [2, 3],
    keywords: ['TYRANIDS'], retreat: 'both', ends: 'phase' },
  'Driven By The Past': { id: '315fdeed-7f62-5d25-879f-68334a1d43b2', detachment: 'Questoris Companions', phases: [3],
    keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], advance: 'charge', ends: 'turn' },
  'Driven to Butchery': { id: '54297f79-09f4-51ae-ae8b-edbf11c25453', detachment: 'Cursed Legion', phases: [2, 3],
    keywords: ['DESTROYER CULT'], advance: 'both', ends: 'turn' },
} satisfies Record<string, MobilityStratagemConfig>;
export const mobilityStratagemNames = Object.keys(mobilityStratagems) as (keyof typeof mobilityStratagems)[];

type TerrainStratagemConfig = {
  id: string; detachment: string; keywords: readonly string[]; phases: readonly number[];
  keywordGroups?: readonly (readonly string[])[]; beforeMoving?: true; includesRetreat?: true;
  beforeCharge?: true;
  excludedKeywords?: readonly string[]; modelCrossing?: true; modelsOnly?: true; blockedModels?: readonly string[];
  selectedCharge?: true; onChargeDeclaration?: true; onFallBackDeclaration?: true; grantsMobile?: true;
  passEscapeHazards?: true; maxUnits?: 2; pairKeywords?: readonly [string, string]; optionalPair?: true;
};

const terrainStratagems = {
  'Untrammelled Ferocity': { id: '9f77fb00-ea59-56e7-9146-e930eb6b7692', detachment: 'Crusher Stampede',
    keywords: ['TYRANIDS', 'MONSTER'], phases: [1, 3], beforeMoving: true, includesRetreat: true, onChargeDeclaration: true, onFallBackDeclaration: true, grantsMobile: true },
  'Flush the Quarry': { id: 'b165036b-b790-5e70-8c2f-b3d6658d610a', detachment: 'Helhunt Lance',
    keywords: ['CHAOS KNIGHTS', 'TITANIC'], phases: [1], includesRetreat: true, modelCrossing: true, passEscapeHazards: true },
  'The Land Writhes': { id: '72862b43-010c-5a62-ae5b-b9e0bc6149d2', detachment: 'Servants of Change',
    keywords: ['MONSTER', 'MUTANT'], phases: [1], beforeMoving: true, grantsMobile: true },
  'Unstoppable momentum': { id: '6bed44cd-fad9-5d66-8360-7a02fd9bc569', detachment: 'Might of the Moritoi',
    keywords: ['ADEPTUS CUSTODES', 'DREADNOUGHT'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'Warp-riders': { id: '22d002a7-5d50-553e-9b3b-bf10eadc21bc', detachment: 'Cavalcade of Chaos',
    keywords: ['LEGIONES DAEMONICA', 'MOUNTED'], phases: [1], beforeMoving: true, grantsMobile: true },
  'Stomping Juggernaut': { id: '68a18cc3-0a89-5328-8a49-16f79912fbe7', detachment: 'Dread Mob',
    keywords: ['ORKS', 'WALKER'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'No Barrier to Retribution': { id: '4c4bf307-afb1-52fa-96e5-7e08125477c6', detachment: 'Wrath of the Doomed',
    keywords: ['DEATH COMPANY DREADNOUGHT'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'Knights of Iron': { id: '2c334dd3-3bca-5690-bf67-1bcd4b7fcae0', detachment: 'Wrath of the Rock',
    keywords: ['RAVENWING'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'Upstoppable Advance': { id: 'debe7a79-37a8-5397-be4a-abf4defbe365', detachment: 'Ironclad Champions',
    keywords: ['DREADNOUGHT'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'Flawless Riders': { id: '55165411-16e6-56ab-8558-6b65c42b6b7c', detachment: 'Spearpoint Task Force',
    keywords: ['ADEPTUS ASTARTES', 'MOUNTED'], phases: [1, 3], beforeMoving: true, onChargeDeclaration: true, grantsMobile: true },
  'Fenrisian Ferocity': { id: 'e9c6f5d2-706d-560d-b46c-ae4decf6029d', detachment: 'Saga of the Great Wolf',
    keywords: ['ADEPTUS ASTARTES'], keywordGroups: [['MOUNTED'], ['WALKER']], phases: [1, 3], beforeMoving: true,
    onChargeDeclaration: true, grantsMobile: true },
  'Trail of Destruction': {
    id: '03363867-3969-5479-b5f5-cc44e1d36d9a', detachment: 'Brazen Engines',
    keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], phases: [1], beforeMoving: true, includesRetreat: true,
  },
  'Warp Stalkers': {
    id: '2d494bf8-f6f5-5fde-8dd8-b8f11d1b750b', detachment: 'Possessed Slaughterband',
    keywords: ['WORLD EATERS', 'POSSESSED'], phases: [1, 3], beforeMoving: true, beforeCharge: true,
    includesRetreat: true, modelCrossing: true, modelsOnly: true, blockedModels: ['MONSTER', 'VEHICLE'], passEscapeHazards: true,
  },
  'Dynamic Breakthrough': {
    id: '3d3a8a53-93f9-5fa4-b4bf-be1ef3523680', detachment: 'Rapid Evisceration',
    keywords: ['EMPEROR’S CHILDREN', 'VEHICLE'], phases: [1], beforeMoving: true,
    includesRetreat: true, modelCrossing: true, modelsOnly: true, blockedModels: ['MONSTER', 'VEHICLE'], passEscapeHazards: true,
  },
  'Crash Through': { id: '5e388f08-3c00-5bf4-a2cf-77d7cfdff813', detachment: 'Hammer of the Emperor',
    keywords: ['ASTRA MILITARUM', 'VEHICLE'], phases: [1, 3], beforeMoving: true },
  'Adamantine Behemoth': { id: 'c9ef60ad-e8f6-5eba-8ba5-dc62733ecc14', detachment: 'Steel Hammer',
    keywords: ['ASTRA MILITARUM', 'VEHICLE'], phases: [1, 3], beforeMoving: true },
  'Unstoppable Rampage': { id: 'ae8f749d-facc-525b-9986-3711f279b2db', detachment: 'Soulforged Warpack',
    keywords: [], keywordGroups: [['HERETIC ASTARTES', 'VEHICLE'], ['VASHTORR THE ARKIFANE']], phases: [1, 3], beforeMoving: true },
  'Gore-hungry Onslaught': { id: '554dd42d-4476-58bc-886c-8cc3c44ac0c3', detachment: 'Blood Legion',
    keywords: ['LEGIONES DAEMONICA', 'KHORNE'], phases: [1, 3], includesRetreat: true },
  'Rot and Renewal': { id: '9827aff3-13fe-515f-a06b-92e71d12a5c1', detachment: 'Plague Legion',
    keywords: ['LEGIONES DAEMONICA', 'NURGLE'], phases: [1, 3], includesRetreat: true },
  'Fateborne Nightmares': { id: '9e188812-a1b9-5a23-9f9f-ae5943038cc5', detachment: 'Scintillating Legion',
    keywords: ['LEGIONES DAEMONICA', 'TZEENTCH'], phases: [1, 3], includesRetreat: true },
  'Phantasmal Longing': { id: '7f529a8d-06cb-5258-af12-bd1a3033bebb', detachment: 'Legion of Excess',
    keywords: ['LEGIONES DAEMONICA', 'SLAANESH'], phases: [1, 3], includesRetreat: true },
  'Fleshy Avalanche': { id: '10f1a690-b005-5e7f-9754-3766c2d0a0a5', detachment: 'Tallyband Summoners',
    keywords: ['PLAGUE LEGIONS', 'MONSTER'], phases: [1, 3], beforeMoving: true },
  'Relentless Grind': { id: '3af9fc5c-ec55-50c7-96dd-bc7e772df24b', detachment: 'Mortarion’s Hammer',
    keywords: ['DEATH GUARD', 'VEHICLE'], phases: [1, 3], beforeMoving: true },
  'Sinuous Breach': { id: 'f2f69105-0e4f-581d-8c2f-f50b6a3a5c15', detachment: 'Court of the Phoenician',
    keywords: ['EMPEROR’S CHILDREN', 'DAEMON'], phases: [1, 3], beforeMoving: true },
  'Force Wave': { id: '753cfc27-a718-5a41-8b79-8f580bd8f2c4', detachment: 'Sanctic Spearhead',
    keywords: ['GREY KNIGHTS', 'VEHICLE'], phases: [1, 3], beforeMoving: true },
  'Bastion Running': { id: '5eb4ebf7-5f03-5a27-80ac-9a4739a5376d', detachment: 'Brandfast Oathband',
    keywords: ['HEKATON LAND FORTRESS'], phases: [1], beforeMoving: true },
  'Smash Through': { id: '886bb564-995a-52d5-a8ab-152c25af7e61', detachment: 'Goretrack Onslaught',
    keywords: ['WORLD EATERS', 'VEHICLE'], phases: [1], beforeMoving: true },
  'Dimensional Tunnel': { id: 'f78e3892-2913-55ca-9111-4f7104db6513', detachment: 'Starshatter Arsenal',
    keywords: ['NECRONS'], keywordGroups: [['VEHICLE'], ['MOUNTED']], excludedKeywords: ['TITANIC'], phases: [1],
    includesRetreat: true, modelCrossing: true },
  'Imperious Advance': { id: '307de1b3-0bbf-5fce-a5f8-6c1ad86d1663', detachment: 'Traitoris Lance',
    keywords: [], keywordGroups: [['WAR DOG'], ['TITANIC', 'CHAOS KNIGHTS']], phases: [1, 3], includesRetreat: true,
    modelCrossing: true, passEscapeHazards: true, maxUnits: 2, pairKeywords: ['WAR DOG', 'WAR DOG'], optionalPair: true },
  'Single-minded Strike': { id: '0c866bdc-f5df-573a-988c-40c8e1097b12', detachment: 'Spectacle of Slaughter',
    keywords: ['FLAWLESS BLADES'], phases: [3], selectedCharge: true, modelCrossing: true, modelsOnly: true, blockedModels: ['MONSTER', 'VEHICLE'] },
} satisfies Record<string, TerrainStratagemConfig>;
export const terrainStratagemNames = Object.keys(terrainStratagems) as (keyof typeof terrainStratagems)[];

export const attackBoostStratagemNames = [
  'Repelling Sphere', 'Sanctified Kill Zone', 'Circle of Sanctuary', 'By Thought Alone', 'Argent Wrath',
  'Flames of Sanctity', 'Fires of Covenant', 'Hexwrought Reprisal',
  'Dread Power', 'Impending Krunch', 'Fungus-fuel Injection', 'Close-range Dakka', 'Mow ’Em Down', 'Kustom Dakka', 'Drive-By Bustin’',
  'Grab It', 'While Their Backs are Turned', 'Readied Brawlers', 'Delicious Eating Squigs', 'Breakin’ Heads', 'Mob Mentality',
  'Overflight', 'Venomous Wrath', 'Phantasmal Mirage', 'Nomads of the Hidden Way', 'Into the Breach', 'Fire and Fade',
  'Presentiment of Dread', 'Isha’s Fury', 'Pirates’ Due', 'Warrior Focus', 'Preternatural Precision', 'Seer’s Eye', 'Soul Bridge', 'Fangs of the Brood',
  'Death Answers Death', 'Unshrouded Truth',
  'Ranger Tactics', 'Frontier Momentum', 'Exposed Flaws', 'Honour of the Hold', 'Ancestral Sentence', 'Cyberstimm Infusion',
  'Fury of the Hearth', 'Unwavering Accuracy', 'Augmented Assault', 'Scornful Analysis', 'Inexorable Efficiency',
  'Optimal Expenditure', 'Privateer Arsenal',
  'Adaptable Avarice', 'First Concern', 'Cogitated Need', 'Secure Positions',
  'Stimulated Bio-surge', 'Crawling Horror', 'Psi Surge', 'Coordinated Trap', 'A Deadly Snare', 'Eyes of the Cult',
  'Divine Imperative', 'Tireless Fervour', 'Living up to Legend', 'Bio-horror Revelation', 'Acceptable Losses',
  'Shade Path', 'Soulseeing', 'Archagonists', 'Pyrogenesis', 'Impossible Eclipse',
  'Skulls Beget Blood', 'Bilious Blessing', 'Sensory Excruciation',
  ...fallBackStratagemNames,
  ...mobilityStratagemNames,
  ...terrainStratagemNames,
  'Clear and Secure', 'Ruinous Raid', 'Profane Zeal', 'Soul-Tally Offerings',
  'Blades From Beyond', 'Dispense Justice', 'Psybolt Ammunition', 'Skyborne Annihilation', 'Violent Excess', 'Methodical Murder',
  'Chant of the Remorseless Fist', 'Opening Salvo', 'Abominus-Class Targets', 'Gene-twisted Muscle', 'Merciless Reclamation',
  'Outcast Ambush', 'Furious Cannonade', 'Balefire Boon', 'Draught of Terror', 'Making A Point', 'Close-quarters Excruciation',
  'Soulsight',
  'Titanic Duel', 'Protocol of the Conquering Tyrant', 'Fail Not The Blood God',
  'Prime Target',
  'Masters of the Void', 'Close-quarters Barrage', 'Corrupted Munitions', 'Focused Firepower', 'Droning Horror',
  'Fields of Fire', 'Binharic Offence',
  'Mordian Minute', 'Thunderstomp',
  'Divine Guidance',
  'Fate Inescapable',
  'Passion of the Penitent', 'Targeting Override', 'Eradication Protocols', 'Neural Overload', 'Warding Salvoes', 'Accuracy Under Pressure',
  'Flare Burst', 'Supporting Ordnance', 'Echoes of the Conduit Wars', 'Death From On High',
  'Isolate and Destroy', 'Slayers of Nightmares',
  'Symbiotic Destruction',
  'Honoured Interred',
  'Pitiless Cannonade', 'Seeping Virulence', 'Blessings of Filth', 'Appointed Hour', 'Primed and Readied', 'Enslaved Artifice',
  'Frenzied Devotion',
  'Faith and Fury', 'Servo-Driven Charge', 'Presaged Rehearsal', 'Violent Acquisition', 'Crack Shots', 'Veteran Sharpshooters',
  "For the Emperor's Honour!", 'Strike Now for Glory', 'Scour and Seize', 'Never Outgunned', 'Plunging Talons', 'Warp Vision',
  'Inescapable Justice', 'Malicious Frenzy',
  'Encroaching Darkness', 'Dark Harvest',
  'Experimental Ammunition',
  'Prey on the Weak', 'Grim Reapers', 'Prideful Superiority', 'Aggressive Anticipation', 'Fresh Vectors',
  'Hyperferocity', 'Clutching Corruption', 'Armed To Da Teef', 'Strength from Exile',
  'Emissaries of Ynnead', 'Prioritised Victim',
  'Pre-calibrated Purge Solution',
  'Persistent Assailants', 'Drawn to Despair', 'Creeping Blight',
  'Inevitable Annihilation', 'Bearers of His Light', 'Spoor of the Unholy', 'Molecular Targeting',
  'Cleansing Flames', 'Blitzing Firepower', 'Will-sapping Salvo',
  'Suffer Not The Unfaithful', 'To The Heart Of Heresy',
  'Focused Fire', 'Point-blank Ambush', 'Engine of Wrath',
  'Pious Enmity', 'Long, Uncontrolled Bursts', "Champion's Guidance", 'Coordinated Crossfire',
  'Eye of the Pack',
  'Crucible of Battle',
  'Stun Grenades', 'Tribute of Emphatic Veneration',
  'Unbowed Conviction',
  'Path of the Righteous',
  'A Trap Well Laid', 'Fever Visions', 'Ficklefire', 'Entrophasic Aura Targeting', 'Dimensional Corridor', 'Particle Pulse',
  'Molecular Erosion', 'Your Time Is Nigh', 'Suboptimal Facade', 'Murderous Reanimation', 'Mortis Protocols',
  'Protocol of the Undying Legions', 'Mass Transmogrification', 'Protocol of the Hungry Void', 'Untapped Power',
  'Fury of the Emperor', 'Emperor’s Domain', 'Advanced Stabilisers', 'Inexorable', 'Superhuman Focus', 'Shield of Honour', 'Unleash the Lions', 'The Torchstar Gambit',
  'Righteous Blows',
  'Rites of Fire',
  'Devastating Reprise',
  'Light of the Emperor',
  'Refusal to be Outdone',
  'Heightened Jealousy',
  'Diabolic Majesty',
  'Devoted Duellists',
  'Terrifying Spectacle',
  'Eager for the Kill',
  'Tailored Toxins',
  'Preternatural Agility',
  'Symphony of Suffering',
  'Dividends of Agony',
  'Taken Alive',
  'Instinctive Spite',
  'Vicious Blades',
  'Raid and Fade',
  'Scintillating Tempo',
  'A Threat Ended', 'Surging Broodworship', 'Suffer No Rival', 'Exemplary Vigilance',
  'Storm of devastation', 'Lay Low the Tyrants', 'Annihilating Force',
  'Mercy is Weakness', 'Methodical Brutality', 'Fangs of the Pack', 'Auxiliary Contract',
  'The Arro’kon Protocol',
  'From All Sides',
  'Motive Imperative',
  'Euphoric Inspiration',
  'Incessant Violence',
  'Lightning Wrath', 'Devout Push',
  'Tactical Focus', 'Violent Crescendo', 'Hyper-metabolic Vigour', 'Sure of Purpose',
  'Relentless Assault',
  'Raider’s Spoils', 'Territorial Obsession',
  'Cosmic Storm', 'Glowin’ Dakka', 'Experimental Modifications', 'Immolation Protocols', 'Storm of Fire', 'Gene-wrought Might',
  'Gravimetric Grenade', 'Tanglefoot Grenades', 'Impeding Fire', 'Siegecraft', 'Chronosorcerous Bleed',
  'Machine Spirit Resurgent',
  'Conquerors Without Mercy',
  'Threat-Cogitation Targeters',
  'Cruel Bladesman', 'Deadly Debut', 'Hack and Slash', 'Channelled Wrath',
  'Grim Responsibility', 'Salting the Wound', 'Planned Strikes', 'Hit ’Em Harder',
  'Anathema Blademastery', 'Avowed Destruction', 'Focused Fury', 'Spear Thrust and Sabre Swing',
  'Dakkastorm', 'Never Enough Dakka', 'Vindictive Artillerists', 'Merciless Veterans', 'Unshackled Wrath',
  'Wreathed in Warpflame', 'Killers from the Dark Spires', 'Tip of the Talon', 'Relics of the Dark Age', 'Dragonfire Rounds',
  'Sanctified Blows', 'Avenge the Fallen', 'Purgation Sweep', 'Furious Fusillade', 'Let the Galaxy Burn', 'Call to Murder',
  'Giants of the Battlefield', 'Unbridled Carnage', 'Focused Ferocity', 'Aspire to Infamy',
  'Focused Immolation', 'Fanatical Hail',
  'Harmonised Exorcism', 'Defect Scrutiny', 'Guided By Unity', 'Firing Hot',
  'Purgation Pattern', 'Siegebreaker Strike', 'Portal of Spite',
  'Kraken Rounds',
  'Hellfire Rounds', 'Chaos Bane',
  'Righteous Vengeance', 'Pick Them Off', 'Depthless Cruelty', 'Pitiless Hunters', 'Talons Sunk Deep',
  'Malignance Magnified', 'The Spoor of Frailty', 'No Prey too Big',
  'Run Them Through!', 'HunTR’s Mark', 'Distillers of Fear',
  'Ruthless Killers', 'Superior Craftsmanship',
  'Courage and Honour!', 'Might of angels', 'Unbridled Feroicity',
  "Lion's Will", 'Unyielding Might', 'For the Emperor!',
  'Measured Strategist', 'Tactical Mastery', 'Adaptive Tactics', 'Ultramarian Adaptivity', 'Adaptive Strategy',
  'Feint and Thrust', 'Wrath and Ruin', "Grimnar's Command",
  'Blazing Earth',
  'Adamantine Terror',
  'Might of the machine Spirit', 'Ancient Fury', 'Skyborne Surveillance', 'Purgation Push',
  'Instant of Grace', 'Birth of a Saga',
  'Slayers of Abominations',
  'Doctrinal Flexibility',
  'Strike from the Shadows', 'Suppressed Weapons', 'Low Profile', 'Burst of Speed', 'Rapid Dispersal', 'Final Hour', 'Close-range Detection',
  'Coordinated Action',
  'Minefield', 'On My Position', 'Sump-smog Screen', 'Scramble Field', 'Scrambled Coordinates', 'Flexible Command', 'Order the Advance', 'Vox-relay',
  'Over the Top', 'Callous Sacrifice',
  'Line of Fire',
  'Blind Grenades', 'Photon Grenades', 'Grav-inhibitor Field',
  'Dread Crusaders',
  'Rites of Exorcism',
  'Touch of the Arkifane', 'Daemonic Possession', 'Ruination’s Bounty', 'Diabolic Regeneration', 'Fleshy Curse',
  'Horrific Incursion', 'Warp-twisted Terrors', 'Sadistic Display', 'Bloody Example', 'Hardened Killers',
  'Vengeful Destruction', 'Bringers of Despair', 'Endless Ire',
  'Desperate Pledge', 'Glut of Souls',
  'Chosen for Glory', 'Crazed Focus', 'Infernal Sacrifice',
  'Specimens For The Spider', 'Delayed Mutations', 'Black Crusade',
  'Eye of the Swarm', 'Territorial Infection', 'Blooming Pestilence', 'Plaguesurge',
  'Stinking Mire', 'Nauseating Paroxysms',
  'Gnawing Hunger', 'Avatars of Decay',
  'Shock and Horror',
  'Death’s Heads',
  'Aggravus Spasms',
  'Bloodrust Deluge', 'Overwhelming Generosity',
  'Simultaneous Contamination',
  'Holy Avarice', 'Repolarised Augurs', 'Microdrone Support', 'Coordinate to Engage', 'A Tempting Trap', 'The Grisly Feast',
  'Ectoplasmic Extrusion', 'Scouring Warpflame', 'Egotistical Power', 'Mutagenic Magicks', 'Deranged Ferocity', 'Malevolent Animus',
  'Coursing Thralls', 'Leash of the Masters', 'Unleash Balefire', 'Profane Symbiosis',
  'A Long Leash',
  'Merciless Fusillade', 'Hungry for Combat',
  'Vox-Howl',
  'Aggressor Imperative', 'Priority Reclamation', 'Transcendent Cogitation', 'Machine Superiority',
  'Litany of the Electromancer',
  'Reactive Safeguard',
  'Neural Lash',
  'Honoured to Serve',
  'Full Tilt',
  'Fortress of Intimidation',
  'Foebreaker Firestorm',
  'Point-Blank Barrage',
  'Virtue of Courage', 'Exemplar’s Wisdom', 'Thin Their Ranks', 'Mantle of the Mentor', 'Squires of the Hunt',
  'Marshal the Defence', 'Drive Them Out!', 'Steadfast Superiority', 'Titanic Bombardment', 'Ground-shaking Strides',
  'Blighted Land',
  'All Is Rot',
  'Mobile Vector',
  'Inspirational Battle canticles',
  'Augmented Targeting',
  'Establish Supremacy',
  'Priority Strike', 'Murderous Fusillade',
  'Unstoppable Force', 'Trophy Hunter', 'Moment of Glory',
  'Reavers’ Flurry', 'Font of Filth', 'Transcendent Celerity', 'Ensorcelled Infusion',
  'Mortarion’s Teachings',
  'Rabid Infusion',
  'Ceaseless Onslaught',
  'Blades of Asuryan', 'Point-blank Destruction', 'Point-Blank Purgation',
  'Point-blank Brutality', 'Forged in Fire',
  'Doom Inescapable',
  'Truesilver Channelling', 'Devastating Sorcery',
  'Combat Debarkation',
  'Infernal Fusillade',
  'Execution Order',
  'Suffering and Sacrifice', 'Deceptive Glamour', 'Precision Onslaught', 'Cynosure of Eradication', 'Spreading Madness', 'Dominance Protocols',
  'Potentiality Syphon', 'Reanimation Crypts', 'Auto-oracular Retrieval', 'Endless Servitude', 'Pounce on the Prey', 'Shadows’ Reach',
  'A Trophy for the Throne', 'Horrifying Violence', 'Daemonic Strength', 'Apoplectic Clarity', 'Bloodthirsty Horde',
  'Skulls for the Skull Throne!',
] as const;
type AttackBoostStratagem = typeof attackBoostStratagemNames[number];
export const attackBoostWeaponModes = ['lethal', 'sustained', 'lance', 'lethalLance', 'lethalSustained', 'hazardousCombined', 'strengthOnly', 'hazardousAp',
  'fallBackShoot', 'fallBackCharge', 'ballisticSkill', 'rapidFireAttacks', 'saveCharacteristic', 'ignoresCover', 'coverLethal', 'coverSustained'] as const;
export type AttackBoostWeaponMode = typeof attackBoostWeaponModes[number];
export const attackBoostWeaponModeLabels: Record<AttackBoostWeaponMode, string> = {
  lethal: 'Lethal Hits', sustained: 'Sustained Hits 1', lance: 'Lance', lethalLance: 'Lethal Hits + Lance',
  lethalSustained: 'Lethal Hits + Sustained Hits 1',
  hazardousCombined: 'Lethal Hits + Sustained Hits 1 + Hazardous',
  strengthOnly: '+1 Strength', hazardousAp: '+1 Strength +1 AP + Hazardous',
  fallBackShoot: 'Стрельба после Fall Back', fallBackCharge: 'Чардж после Fall Back',
  ballisticSkill: '+1 Ballistic Skill', rapidFireAttacks: '+1 Attacks · Rapid Fire', saveCharacteristic: '+1 Save',
  ignoresCover: 'Ignores Cover', coverLethal: 'Ignores Cover + Lethal Hits', coverSustained: 'Ignores Cover + Sustained Hits 1',
};
export type AttackKeywordGrant = {
  lethalHits?: boolean;
  psychic?: true;
  devastatingWounds?: true;
  sustainedHits?: 1 | 2;
  ignoresCover?: true;
  precision?: true;
  assault?: true;
  heavy?: true;
  rapidFire?: 1;
  lance?: boolean;
  hazardous?: boolean;
  anti?: readonly { keyword: string; threshold: 2 | 4 | 5 }[];
  antiExcludesDevastating?: true;
};
export type BoostSupportCondition = {
  distance: number;
  keywords?: readonly string[];
  modelKeywords?: readonly string[];
  anyKeyword?: readonly string[];
  visible?: true;
  unitVisibility?: true;
};
type StratagemPartner = { sourceKeyword?: string; sourceRighteous?: true; keywords: readonly string[]; excludedKeyword?: string;
  distance: number; required?: true; visible?: true };
type AttackBoostConfig = {
  id: string;
  detachment: string;
  cost: 1 | 2;
  phases: readonly number[];
  ownTurn?: true;
  opponentTurn?: true;
  anyTurn?: true;
  expires?: 'own-command' | 'battle-round' | 'turn';
  keywords: readonly string[];
  anyKeyword?: readonly string[];
  keywordGroups?: readonly (readonly string[])[];
  order?: 'First Rank, Fire! Second Rank, Fire!';
  excludedKeywords?: readonly string[];
  disembarked?: true;
  afterNormalTransportDisembark?: true;
  onShootingCompletion?: true;
  disembarkedAfterNormal?: true;
  deepStrikeArrival?: true;
  reserveArrival?: true;
  maxUnits?: 2;
  pairKeywords?: readonly [string, string];
  optionalPair?: true;
  pairEnemyInRange?: true;
  openingPhase?: true;
  onChargeDeclaration?: true;
  closingPhase?: true;
  onlyMarkedEnemy?: true;
  engagedEnemyChoice?: true;
  enemyChoice?: { distance: number; visible?: true; exclude?: readonly string[]; unengagedSource?: true };
  requiresWeaponKeywords?: readonly ('torrent' | 'melta')[];
  moraleMark?: 'hit-penalty' | 'hit-penalty-on-failure' | 'shock-minus-one';
  immediatelyAfterMove?: true;
  destructionMorale?: { destroyed: 'unit' | 'character'; range: 6 | 12; excludesVehiclesAndMonsters?: true };
  fallBack?: FallBackStratagemConfig;
  mobility?: MobilityStratagemConfig;
  terrain?: TerrainStratagemConfig;
  chargeBonus?: 1 | 2;
  chargeBonusAgainstEngaged?: 2;
  chargeBonusForAlliedCharges?: { keyword: string; limit: number };
  engagementConsolidation?: 6;
  entrenchedObjectiveConsolidation?: true;
  fightMoveRoll?: 'pileIn' | 'consolidate' | 'both';
  fightMoveDistance?: 6;
  fightMoveClosestEnemyUnit?: true;
  chargePenalty?: { amount: 1 | 2; target: 'enemy' | 'protected'; nonCumulative?: true };
  charged?: true;
  belowStartingStrength?: true;
  belowHalfStrength?: true;
  righteous?: true;
  attached?: true;
  engagedSource?: true;
  unengagedSource?: true;
  hiddenSource?: true;
  engagedEnemyBattleShockPenalty?: 1;
  preserveHiddenAfterShooting?: true;
  fightsFirst?: { minimumCharacters: number };
  objectiveControlBonus?: { base: 1; vehicle?: 3; expires: 'own-command' | 'next-command'; requiresObjective?: true };
  combatDoctrine?: { modes: readonly ('assault' | 'devastator' | 'tactical')[]; additive?: true; mission?: true };
  onFightSelection?: true;
  onShootingSelection?: boolean;
  afterTargetsSelected?: true;
  afterTargetWithin?: number;
  canHaveAttacked?: true;
  targetObjective?: true;
  targetAcquisitionObjective?: true;
  targetKeywords?: readonly string[];
  closestTarget?: true;
  targetExcludedKeywords?: readonly string[];
  targetEngagedWith?: string;
  targetEnemyDeployment?: true;
  targetAfflicted?: true;
  wasFightTarget?: true;
  partner?: StratagemPartner;
  targetWithin?: number;
  targetWithinOfUnit?: number;
  visibleTarget?: true;
  isolatedTarget?: 6;
  isolatedSource?: 9;
  reroll?: 'hit-and-wound' | 'hit-and-wound-ones' | 'hit' | 'hit-ones' | 'wound' | 'wound-ones';
  rerollHitOnesWithHaloOverride?: true;
  rerollHalfRange?: true;
  woundRerollHalfRange?: true;
  woundRerollAgainst?: readonly string[];
  woundTwos?: true;
  singleAttackRerolls?: true;
  damageRerollModelKeywords?: readonly string[];
  upgradeRerollAgainst?: string;
  upgradeRerollFrom?: string;
  upgradeRerollIfLedBy?: string;
  upgradeRerollNear?: readonly BoostSupportCondition[];
  upgradeRerollNearTarget?: BoostSupportCondition;
  upgradeRerollWhenRiledUp?: true;
  upgradeRerollBelowStartingStrength?: true;
  rerollWhenTargetShocked?: true;
  hitRerollAura?: { keyword: string; distance: number };
  grantsWhenTargetShocked?: true;
  grants?: AttackKeywordGrant;
  weaponProfileChanges?: {
    keywords?: readonly string[]; names?: readonly string[]; excludesBlast?: true;
    torrentOnly?: true; blastOnly?: true; removesBlast?: true; attackBonus?: 1;
    range?: number; rangeBonus?: number; damage?: number;
  };
  psychicOnly?: true;
  modes?: readonly { mode: AttackBoostWeaponMode; keyword?: string; entrenched?: true; targetKeywords?: readonly string[]; excludedTargets?: readonly string[] }[];
  improvedSustainedKeywords?: readonly string[];
  woundBonus?: true;
  apBonus?: true | 2;
  apTorrentOnly?: true;
  apDoctrine?: 'devastator' | 'assault';
  criticalWoundAp?: true;
  criticalHit?: 5;
  successfulCriticalHit?: 5;
  miracleOnKill?: true;
  apUnitKeyword?: string;
  righteousAp?: true;
  strengthBonus?: 1 | 2;
  damageBonus?: 1;
  rangeBonus?: 6;
  attackBonus?: 1 | 2 | 6;
  fixedWeaponAttacks?: Readonly<Record<string, number>>;
  grantsOnlyToTorrent?: true;
  sustainedHitsByTargetSize?: { sustainedOne: number; sustainedTwo: number };
  criticalHitWithInnateSustained?: 5;
  fixedDamageForModel?: { keyword: string; value: 3 };
  assaultHalfRange?: true;
  torrentAttackMode?: 'purgation' | 'fixed-six';
  ballisticBonus?: true;
  weaponSkillBonus?: true;
  hitBonus?: true;
  ignoreHitRollPenalties?: true;
  ignoreSkillPenalties?: true;
  ignoreApPenalties?: true;
  ignoreBallisticSkillPenalties?: true;
  ignoreMovementPenalties?: true;
  ignoreWoundRollPenalties?: true | string;
  weapons?: readonly string[];
  modelKeyword?: string;
  modelAnyKeyword?: readonly string[];
  whollyInPowerMatrix?: true;
  excludedModelKeyword?: string;
  variants?: readonly {
    id: string; detachment: string; keywords?: readonly string[]; onShootingSelection?: boolean;
    cost?: 1 | 2;
    strengthBonus?: 1 | 2; apBonus?: true; singleAttackRerolls?: true;
    anyKeyword?: readonly string[];
    charged?: true;
    onFightSelection?: true;
    reroll?: AttackBoostConfig['reroll'];
    hitBonus?: true; woundBonus?: true; chooseEnemy?: true; targetKeywords?: readonly string[]; upgradeRerollAgainst?: string; upgradeRerollFrom?: string;
    phases?: readonly number[]; targetState?: AttackBoostConfig['targetState']; fightMoveDistance?: 6;
    grants?: AttackKeywordGrant;
    fallBack?: FallBackStratagemConfig;
    combatDoctrine?: AttackBoostConfig['combatDoctrine'];
  }[];
  chooseEnemy?: true | BoostSupportCondition;
  targetNearSupport?: BoostSupportCondition;
  sourceNearSupport?: BoostSupportCondition;
  targetState?: 'below-starting' | 'below-half' | 'shocked-or-below-half';
  woundRerollCondition?: 'source-below-half' | 'target-below-half';
  woundBonusCondition?: 'target-below-half' | 'stronger-target' | 'tougher-than-source';
};

export const attackBoostStratagems: Record<AttackBoostStratagem, AttackBoostConfig> = {
  'Advanced Stabilisers': { id: 'e32f9192-4bfc-5d09-a0d2-5823dd884a30', detachment: 'Grav-Assault Force', cost: 1,
    phases: [2], ownTurn: true, keywords: ['GRAV-ASSAULT'], onShootingSelection: true, grants: { assault: true } },
  'Inexorable': { id: '4b2117b4-3e81-5977-b109-0ea2ea7c7ab6', detachment: 'Solar Watch', cost: 1,
    phases: [1], ownTurn: true, keywords: ['ADEPTUS CUSTODES'], expires: 'turn',
    mobility: { id: '4b2117b4-3e81-5977-b109-0ea2ea7c7ab6', detachment: 'Solar Watch', phases: [1],
      keywords: ['ADEPTUS CUSTODES'], beforeMoving: true, ends: 'turn' } },
  'Superhuman Focus': { id: 'c1c6a304-14cd-55e5-94fb-e8bcf2c64105', detachment: 'Emperor’s Chosen', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, keywords: ['ADEPTUS CUSTODES'], closingPhase: true, canHaveAttacked: true,
    variants: [{ id: '89d41bb7-b916-51f4-9200-21f02508c7d9', detachment: 'Guardians of the Throne' }] },
  'Fury of the Emperor': { id: 'ae30de40-2a41-53fd-9c13-ef142ece3dfc', detachment: 'Lions of the Emperor', cost: 1,
    phases: [3], ownTurn: true, keywords: ['ADEPTUS CUSTODES', 'TERMINATOR'], onChargeDeclaration: true, chargeBonus: 2 },
  'Unleash the Lions': { id: 'ca15635c-33e5-5a31-9dcd-9885eb550978', detachment: 'Lions of the Emperor', cost: 1,
    phases: [0], ownTurn: true, keywords: ['ADEPTUS CUSTODES', 'TERMINATOR'] },
  'The Torchstar Gambit': { id: '3ae4d318-ec42-58f9-b14f-7b66adbce3b2', detachment: 'Retaliation Cadre', cost: 1,
    phases: [2], ownTurn: true, keywords: ['T’AU EMPIRE', 'BATTLESUIT', 'FLY'], canHaveAttacked: true, onShootingCompletion: true },
  'Microdrone Support': { id: 'efc153d3-3281-53f7-9aea-2c55be52f35b', detachment: 'Advanced Acquisition Cadre', cost: 1,
    phases: [2], ownTurn: true, keywords: [], anyKeyword: ['PATHFINDER TEAM', 'STEALTH BATTLESUITS'], canHaveAttacked: true },
  'Ectoplasmic Extrusion': { id: '151cf830-3443-50f6-aab3-db3777c29b0b', detachment: 'Sekhetar Cohort', cost: 1,
    phases: [2], ownTurn: true, keywords: ['SEKHETAR ROBOTS'], canHaveAttacked: true,
    sourceNearSupport: { distance: 12, modelKeywords: ['THOUSAND SONS', 'PSYKER'] } },
  'Scouring Warpflame': { id: 'bdab2361-fa56-55fe-800f-03f723353f86', detachment: 'Hexwarp Thrallband', cost: 1,
    phases: [2], ownTurn: true, keywords: ['THOUSAND SONS', 'PSYKER'], grants: { ignoresCover: true } },
  'Egotistical Power': { id: '26b1f1d2-e62b-58ae-a2af-b4b8736a4f47', detachment: 'Grand Coven', cost: 1,
    phases: [0], ownTurn: true, keywords: ['THOUSAND SONS', 'PSYKER'], expires: 'own-command' },
  'Mutagenic Magicks': { id: '57b996ea-adb8-5b89-9802-f83f0c891e75', detachment: 'Ritual of Regeneration', cost: 1,
    phases: [4], anyTurn: true, openingPhase: true, keywords: ['THOUSAND SONS', 'PSYKER'], chooseEnemy: true, engagedEnemyChoice: true },
  'Deranged Ferocity': { id: '37a3a55f-363a-5619-975f-7133f08af933', detachment: 'Warpmeld Pact', cost: 1,
    phases: [4], anyTurn: true, keywords: ['TZEENTCH', 'MUTANT'], onFightSelection: true, fightMoveDistance: 6 },
  'Malevolent Animus': { id: 'bc311634-ea5d-5599-8a56-37c59cb0191c', detachment: 'Warpforged Cabal', cost: 1,
    phases: [0], ownTurn: true, keywords: ['THOUSAND SONS', 'VEHICLE'], expires: 'own-command',
    sourceNearSupport: { distance: 6, modelKeywords: ['THOUSAND SONS', 'PSYKER'] },
    ignoreSkillPenalties: true, ignoreHitRollPenalties: true, ignoreWoundRollPenalties: true, ignoreMovementPenalties: true },
  'Coursing Thralls': { id: 'd709b8fb-1f42-5a7f-91a2-285b0dca77f0', detachment: 'Iconoclast Fiefdom', cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['DAMNED'], chooseEnemy: true, enemyChoice: { distance: 12, visible: true } },
  'Leash of the Masters': { id: 'a913567a-ab24-5768-bcab-a91be5103312', detachment: 'Hunting Warpack', cost: 1,
    phases: [2], ownTurn: true, keywords: ['WAR DOG'], canHaveAttacked: true, onShootingCompletion: true },
  'Unleash Balefire': { id: 'a188c33d-82fb-5894-b6cb-004d3df9aa34', detachment: 'Infernal Lance', cost: 1,
    phases: [2], ownTurn: true, keywords: ['CHAOS KNIGHTS'] },
  'Profane Symbiosis': { id: 'c4045988-1450-5b91-a4e5-4bc0f11fafe5', detachment: 'Infernal Lance', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, closingPhase: true, keywords: ['CHAOS KNIGHTS'], canHaveAttacked: true },
  'A Long Leash': { id: '6c488927-484e-5ea9-a445-e861214578b6', detachment: 'Traitoris Lance', cost: 1,
    phases: [0], ownTurn: true, keywords: ['ABHORRENT'], canHaveAttacked: true },
  'Merciless Fusillade': { id: '5057e5c6-cc7a-5cb2-8c6f-3c669016c80c', detachment: 'Helhunt Lance', cost: 1,
    phases: [2, 4], openingPhase: true, keywords: ['CHAOS KNIGHTS', 'TITANIC'], chooseEnemy: true, onlyMarkedEnemy: true,
    grants: { sustainedHits: 1 } },
  'Hungry for Combat': { id: 'dcd66bf0-393a-5638-9f16-d734afb4465f', detachment: 'Houndpack Lance', cost: 1,
    phases: [4], anyTurn: true, openingPhase: true, keywords: ['WAR DOG'], chooseEnemy: true, onlyMarkedEnemy: true, criticalHit: 5 },
  'Vox-Howl': { id: '6359b880-643f-5983-83b2-3d3150a80f84', detachment: 'Houndpack Lance', cost: 2,
    phases: [2, 4], anyTurn: true, openingPhase: true, keywords: ['WAR DOG', 'CHARACTER'], canHaveAttacked: true },
  'Coordinate to Engage': { id: '2642040b-bd46-5aff-bc7d-cd1077a05555', detachment: 'Kauyon', cost: 1,
    phases: [2], ownTurn: true, keywords: ['T’AU EMPIRE'] },
  'A Tempting Trap': { id: 'b1132aa3-2de4-5b08-a70b-e34b31ddfc3d', detachment: 'Kauyon', cost: 1,
    phases: [2], ownTurn: true, keywords: ['T’AU EMPIRE'] },
  'The Grisly Feast': { id: 'de1b4e12-d9e3-5037-8294-4114f0600b23', detachment: 'Kroot Hunting Pack', cost: 1,
    phases: [4], anyTurn: true, keywords: ['KROOT'], canHaveAttacked: true },
  'Shield of Honour': { id: 'a296d77b-9477-5166-8b23-e9593edcfcd0', detachment: 'Guardians of the Throne', cost: 1,
    phases: [4], anyTurn: true, openingPhase: true, keywords: ['ADEPTUS CUSTODES'], keywordGroups: [['INFANTRY'], ['MOUNTED']] },
  'Emperor’s Domain': { id: '17926493-aa72-5a03-9de9-56070d17bbc8', detachment: 'Honoured Companions', cost: 1,
    phases: [4], keywords: ['TRUSTED SENTINEL'], canHaveAttacked: true, entrenchedObjectiveConsolidation: true },
  'Untapped Power': { id: 'fa695769-c703-59a4-a41e-dcf43b53f7db', detachment: 'Cryptek Conclave', cost: 1,
    phases: [2], ownTurn: true, keywords: ['CRYPTEK'] },
  'Protocol of the Hungry Void': { id: 'd5cfd1ca-eec9-52be-8bae-ec975ceab06d', detachment: 'Awakened Dynasty', cost: 1,
    phases: [4], keywords: ['NECRONS'], strengthBonus: 1, onFightSelection: true },
  'Mass Transmogrification': { id: '8dc612d3-3ec0-5cbb-b624-c57a3ebbc0b1', detachment: 'Pantheon of Woe', cost: 1,
    phases: [2, 4], keywords: ['NECRONS'], excludedKeywords: ['MONSTER'], canHaveAttacked: true },
  'Murderous Reanimation': { id: 'e6776b4e-f366-54ee-bb13-f977b67cf427', detachment: 'Annihilation Legion', cost: 1,
    phases: [4], keywords: [], anyKeyword: ['DESTROYER CULT', 'FLAYED ONES'], canHaveAttacked: true },
  'Mortis Protocols': { id: '56e5e43e-c54a-558c-89b8-8bc45cf1a517', detachment: 'Cursed Legion', cost: 1,
    phases: [2, 4], keywords: ['NECRONS'], excludedKeywords: ['MONSTER', 'VEHICLE'], canHaveAttacked: true },
  'Protocol of the Undying Legions': { id: 'f36a9052-ac71-5b35-97c5-9cea1e3cb857', detachment: 'Awakened Dynasty', cost: 1,
    phases: [2, 4], anyTurn: true, keywords: ['NECRONS'], canHaveAttacked: true },
  'Suboptimal Facade': { id: '93813cd1-c590-51e7-9d02-c0387ac61678', detachment: 'Canoptek Court', cost: 1,
    phases: [3], keywords: ['CANOPTEK'], opponentTurn: true, onChargeDeclaration: true, whollyInPowerMatrix: true },
  'Molecular Erosion': { id: 'b9838b15-4d00-5807-90d7-f4d35517e8f9', detachment: 'Pantheon of Woe', cost: 1,
    phases: [0], anyTurn: true, keywords: ['NECRONS', 'MONSTER'], chooseEnemy: true,
    enemyChoice: { distance: Infinity, visible: true } },
  'Your Time Is Nigh': { id: '15585868-4f61-5e47-811c-9606f103815d', detachment: 'Obeisance Phalanx', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, keywords: ['NECRONS', 'WARLORD'], canHaveAttacked: true },
  'Dimensional Corridor': { id: '35fa9965-c9bb-5df8-9635-65cca14a246d', detachment: 'Hypercrypt Legion', cost: 2,
    phases: [3], ownTurn: true, keywords: ['NECRONS'] },
  'Particle Pulse': { id: '0363682b-d1af-54c1-8056-23a5b9d1655b', detachment: "The Phaeron's Armoury", cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['NECRONS', 'TITANIC', 'FLY'],
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true } },
  'Entrophasic Aura Targeting': { id: 'd47c8669-3842-59db-9c0b-a9c47501fc38', detachment: 'Pantheon of Woe', cost: 1,
    phases: [2, 4], keywords: ['NECRONS'], excludedKeywords: ['MONSTER'], reroll: 'hit-ones', onFightSelection: true },
  'Skulls Beget Blood': { id: 'b2088fc3-f4e0-5161-9d41-fdded3fd9bd8', detachment: 'Blood Legion', cost: 1,
    phases: [2], ownTurn: true, keywords: ['LEGIONES DAEMONICA', 'KHORNE'], anyKeyword: ['INFANTRY', 'MOUNTED'],
    chooseEnemy: true, enemyChoice: { distance: 8, visible: true, unengagedSource: true } },
  'Bilious Blessing': { id: '2bfc3aaf-0b6c-5c7a-88d3-2c5157517d45', detachment: 'Lords of the Warp', cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['LEGIONES DAEMONICA', 'CHARACTER', 'NURGLE'], excludedKeywords: ['MONSTER'],
    chooseEnemy: true, enemyChoice: { distance: 8, visible: true } },
  'Sensory Excruciation': { id: '6ab14c9e-7e48-5a50-ad99-4e436828f7ed', detachment: 'Legion of Excess', cost: 1,
    phases: [0], ownTurn: true, keywords: ['LEGIONES DAEMONICA', 'SLAANESH', 'MONSTER'] },
  'Pyrogenesis': { id: '5276ac31-2368-5701-b36c-aa1103d222d9', detachment: 'Scintillating Legion', cost: 1,
    phases: [2, 4], keywords: ['LEGIONES DAEMONICA', 'TZEENTCH'], strengthBonus: 2 },
  'Impossible Eclipse': { id: '24c5f86e-7efc-5746-a247-89e5d2e9bf91', detachment: 'Scintillating Legion', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, canHaveAttacked: true, keywords: ['LEGIONES DAEMONICA', 'TZEENTCH', 'MONSTER'] },
  'Shade Path': { id: '011de349-d8b7-55be-8e64-90dc447ade1d', detachment: 'Shadow Legion', cost: 2, phases: [3],
    opponentTurn: true, openingPhase: true, keywords: ['SHADOW LEGION'], chooseEnemy: true, enemyChoice: { distance: 12, visible: true },
    chargePenalty: { amount: 1, target: 'enemy' } },
  'Soulseeing': { id: '7c4896c2-83bf-5e4c-9deb-5d2fa26002a6', detachment: 'Warptide', cost: 1, phases: [2],
    ownTurn: true, openingPhase: true, keywords: ['LEGIONES DAEMONICA', 'BATTLELINE'], chooseEnemy: true,
    enemyChoice: { distance: 12, visible: true } },
  'Archagonists': { id: 'a5fffac9-c5fc-5f4e-973a-621b4ee39f33', detachment: 'Legion of Excess', cost: 2,
    phases: [4], maxUnits: 2, keywords: ['LEGIONES DAEMONICA', 'SLAANESH'], woundBonus: true },
  'Acceptable Losses': { id: 'd36aeaa7-df11-5e97-903b-3028fc69b83a', detachment: 'Brood Brothers Auxilia', cost: 2,
    phases: [2], ownTurn: true, keywords: ['ASTRA MILITARUM'], chooseEnemy: true },
  'Bio-horror Revelation': { id: '19bcd994-568a-583d-b40c-238a5873fbba', detachment: 'Biosanctic Broodsurge', cost: 1,
    phases: [2], anyTurn: true, opponentTurn: true, openingPhase: true, keywords: [],
    anyKeyword: ['ABERRANTS', 'BIOPHAGUS', 'PURESTRAIN GENESTEALERS'] },
  'Living up to Legend': { id: '607a902a-a9c9-5410-86a6-dd0e1f43dd96', detachment: 'Heroes of the Uprising', cost: 1,
    phases: [2, 4], canHaveAttacked: true, keywords: ['KILLER'] },
  'Divine Imperative': { id: 'fb3d324b-f3b5-55ae-933f-8d0dd5e82af4', detachment: 'Final Day', cost: 1,
    phases: [3], ownTurn: true, onChargeDeclaration: true, keywords: ['GENESTEALER CULTS'], chargeBonus: 1 },
  'Tireless Fervour': { id: '850c4216-889e-543b-86da-abd85427daab', detachment: 'Xenocreed Congregation', cost: 1,
    phases: [3], ownTurn: true, keywords: [], anyKeyword: ['ACOLYTE HYBRIDS', 'HYBRID METAMORPHS', 'NEOPHYTE HYBRIDS'],
    mobility: { id: '850c4216-889e-543b-86da-abd85427daab', detachment: 'Xenocreed Congregation', keywords: [], phases: [3],
      advance: 'charge', retreat: 'charge', ends: 'phase' } },
  'Eyes of the Cult': { id: '9bec74c3-a642-505d-9f5b-3a9d11e69ea2', detachment: 'Xenocult Masses', cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['NEOPHYTE HYBRIDS'] },
  'A Deadly Snare': { id: '0517fbe5-9ae1-596d-85f4-139380ee65ce', detachment: 'Host of Ascension', cost: 1,
    phases: [3], opponentTurn: true, onChargeDeclaration: true, keywords: ['GENESTEALER CULTS', 'INFANTRY'] },
  'Psi Surge': { id: '9da992e0-f3a6-5cf0-85fa-aa0a1aa5949b', detachment: 'Final Day', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, openingPhase: true, keywords: ['TYRANIDS'], expires: 'own-command' },
  'Coordinated Trap': { id: '6fb64e00-7487-5a68-8d96-76f66ab1deeb', detachment: 'Host of Ascension', cost: 2,
    phases: [2, 4], openingPhase: true, keywords: ['GENESTEALER CULTS'], maxUnits: 2,
    pairKeywords: ['GENESTEALER CULTS', 'GENESTEALER CULTS'], chooseEnemy: true, onlyMarkedEnemy: true, woundBonus: true },
  'Stimulated Bio-surge': { id: 'f1c98af1-831a-508d-8eb0-226b1774714a', detachment: 'Biosanctic Broodsurge', cost: 1,
    phases: [3], ownTurn: true, keywords: [], anyKeyword: ['ABERRANTS', 'BIOPHAGUS', 'PURESTRAIN GENESTEALERS'], chargeBonus: 2 },
  'Crawling Horror': { id: '8db1334a-66ed-56f1-acb7-1e52adbca5eb', detachment: 'Purestrain Broodswarm', cost: 1,
    phases: [1], opponentTurn: true, openingPhase: true, keywords: ['PURESTRAIN GENESTEALERS'], expires: 'turn' },
  'Cogitated Need': { id: 'fd7a6ac4-92bb-53e2-9b2c-fe895bc4a8f5', detachment: 'Hearthfyre Arsenal', cost: 1,
    phases: [1], opponentTurn: true, closingPhase: true, keywords: ['IRONKIN STEELJACKS'] },
  'Secure Positions': { id: '670cf48e-fb1b-5fb6-90d5-4b6215caf3fe', detachment: 'Brandfast Oathband', cost: 1,
    phases: [0, 1, 2, 3, 4], ownTurn: true, closingPhase: true, canHaveAttacked: true, keywords: ['LEAGUES OF VOTANN', 'TRANSPORT'] },
  'First Concern': { id: '0c1198e3-72d7-5374-ab65-62c114d7237b', detachment: 'Hearthfyre Arsenal', cost: 1,
    phases: [2], ownTurn: true, keywords: [], anyKeyword: ['BRÔKHYR', 'IRONKIN STEELJACKS', 'ARKANYST EVALUATOR'],
    canHaveAttacked: true, onShootingCompletion: true },
  'Adaptable Avarice': { id: 'c4a2e4ae-ac16-5b39-85a0-498663fba1d7', detachment: 'Persecution Prospect', cost: 1,
    phases: [0, 1, 2, 3, 4], anyTurn: true, openingPhase: true, keywords: ['LEAGUES OF VOTANN', 'CHARACTER'] },
  'Optimal Expenditure': { id: '57ae1991-5d82-52f3-9c23-f92f3a9bfe82', detachment: 'Mercenary Oathband', cost: 1,
    phases: [4], keywords: ['LEAGUES OF VOTANN', 'INFANTRY'], reroll: 'hit-and-wound-ones' },
  'Privateer Arsenal': { id: 'b7dd9496-4a3d-52bb-8f24-3aa6dafb47fa', detachment: 'Mercenary Oathband', cost: 1,
    phases: [2], keywords: ['LEAGUES OF VOTANN', 'INFANTRY'], reroll: 'hit-and-wound-ones' },
  'Ranger Tactics': { id: 'b53fb86a-2fa9-5ec8-833e-fb508662d7e9', detachment: 'Persecution Prospect', cost: 1,
    phases: [2], keywords: ['LEAGUES OF VOTANN'], reroll: 'hit' },
  'Frontier Momentum': { id: 'c14e0f6e-8f94-5006-8178-5fc6f4622a5d', detachment: 'Persecution Prospect', cost: 1,
    phases: [1], ownTurn: true, keywords: ['HERNKYN'], mobility: { id: 'c14e0f6e-8f94-5006-8178-5fc6f4622a5d',
      detachment: 'Persecution Prospect', phases: [1], keywords: ['HERNKYN'], fixedAdvance: true, beforeMoving: true, ends: 'phase' } },
  'Exposed Flaws': { id: 'f52f3096-94cc-5015-84de-2fea0a010e6e', detachment: 'Persecution Prospect', cost: 1,
    phases: [2], keywords: ['HERNKYN'], reroll: 'wound' },
  'Honour of the Hold': { id: 'fb059eae-3adc-5be6-8149-71cc1ee2e0e8', detachment: 'Needgaârd Oathband', cost: 1,
    phases: [4], keywords: ['LEAGUES OF VOTANN'], chooseEnemy: true, engagedEnemyChoice: true, apBonus: true },
  'Ancestral Sentence': { id: '4a6a84c2-5e51-508e-989d-7761f9120dc5', detachment: 'Needgaârd Oathband', cost: 1,
    phases: [2], keywords: ['LEAGUES OF VOTANN'], grants: { sustainedHits: 1 } },
  'Cyberstimm Infusion': { id: '91e1f05c-84d5-5762-9c6c-e6fc2628087a', detachment: 'Dêlve Assault Shift', cost: 1,
    phases: [4], keywords: ['CTHONIAN BESERKS'], reroll: 'wound-ones' },
  'Fury of the Hearth': { id: 'e5cd068e-a5f1-5774-95d3-61e58f45b20a', detachment: 'Hearthband', cost: 1,
    phases: [2], keywords: ['EINHYR HEARTHGUARD'], strengthBonus: 1, variants: [
      { id: '990be390-04ae-564e-a7ff-392c4b22c06a', detachment: 'Hearthguard Covenant', onShootingSelection: true },
    ] },
  'Unwavering Accuracy': { id: 'cd762689-315b-5dac-bce1-083a82fc3c8c', detachment: 'Hearthfyre Arsenal', cost: 2,
    phases: [2], keywords: ['BRÔKHYR THUNDERKYN'], ignoreSkillPenalties: true, ignoreHitRollPenalties: true,
    ignoreWoundRollPenalties: true, ignoreApPenalties: true },
  'Augmented Assault': { id: 'c65f7728-8455-5f14-839b-aa0c9e512cdf', detachment: 'Dêlve Assault Shift', cost: 1,
    phases: [1], ownTurn: true, keywords: ['CTHONIAN BESERKS'], mobility: { id: 'c65f7728-8455-5f14-839b-aa0c9e512cdf',
      detachment: 'Dêlve Assault Shift', phases: [1], keywords: ['CTHONIAN BESERKS'], advance: 'charge', beforeMoving: true, ends: 'turn' } },
  'Scornful Analysis': { id: '7d13536d-efe9-5ce0-8cc9-24c6842db0bd', detachment: 'Farseekers', cost: 1, phases: [2],
    keywords: ['HERNKYN'], openingPhase: true, chooseEnemy: true, enemyChoice: { distance: 12, visible: true } },
  'Inexorable Efficiency': { id: '0a9c970d-cbb3-5b5c-86d5-bcf286080b83', detachment: 'Brandfast Oathband', cost: 1,
    phases: [2], keywords: ['LEAGUES OF VOTANN'], mobility: { id: '0a9c970d-cbb3-5b5c-86d5-bcf286080b83',
      detachment: 'Brandfast Oathband', phases: [2], keywords: ['LEAGUES OF VOTANN'], retreat: 'shoot', ends: 'phase' } },
  'Unshrouded Truth': { id: '1abdfd5a-8cf4-5733-ade9-3799b5974a4b', detachment: 'Seer Council', cost: 1,
    phases: [1], ownTurn: true, keywords: ['ASURYANI', 'INFANTRY'], excludedKeywords: ['WRAITH CONSTRUCT'],
    sourceNearSupport: { keywords: ['ASURYANI', 'PSYKER'], distance: 9 },
    mobility: { id: '1abdfd5a-8cf4-5733-ade9-3799b5974a4b', detachment: 'Seer Council', phases: [1],
      keywords: ['ASURYANI', 'INFANTRY'], ends: 'phase', beforeMoving: true } },
  'Death Answers Death': { id: '0bbbac8c-1177-5564-b5c7-8cd39f566655', detachment: 'Devoted of Ynnead', cost: 1,
    phases: [2], anyTurn: true, opponentTurn: true, closingPhase: true, keywords: ['YNNARI'], excludedKeywords: ['WRAITH CONSTRUCT'] },
  'Fangs of the Brood': { id: 'a9860375-e37d-5753-955e-e1cf02629bd4', detachment: 'Serpent’s Brood', cost: 1,
    phases: [4], anyTurn: true, openingPhase: true, keywords: ['TROUPE'] },
  'Seer’s Eye': { id: '9c4f1b17-5276-5062-9a0c-53435d4c7edf', detachment: 'Spirit Conclave', cost: 1,
    phases: [2, 4], keywords: ['WRAITH CONSTRUCT'], chooseEnemy: true,
    partner: { keywords: ['AELDARI', 'PSYKER'], required: true, distance: 12 } },
  'Soul Bridge': { id: '987411d2-acf0-5a85-a23f-fc22651786f8', detachment: 'Spirit Conclave', cost: 1, phases: [0], ownTurn: true,
    keywords: [], anyKeyword: ['WRAITHBLADES', 'WRAITHGUARD', 'WRAITHLORD'],
    partner: { keywords: ['ASURYANI', 'PSYKER'], required: true, distance: 80 } },
  'Preternatural Precision': { id: '4728bb5c-af48-5466-94d2-0b2a213d00af', detachment: 'Aspect Host', cost: 1, phases: [2],
    keywords: ['ASPECT WARRIORS'], modes: [{ mode: 'ignoresCover' }, { mode: 'lethal' }, { mode: 'sustained' },
      { mode: 'coverLethal' }, { mode: 'coverSustained' }, { mode: 'lethalSustained' }] },
  'Presentiment of Dread': { id: '96422a1e-2528-539e-8b3a-86a2039b6eaf', detachment: 'Seer Council', cost: 1, phases: [0],
    keywords: ['ASURYANI', 'PSYKER'], chooseEnemy: true, enemyChoice: { distance: 18, visible: true }, anyTurn: true },
  'Isha’s Fury': { id: '2f2ffc08-f561-5ae9-9a1e-7718444d435c', detachment: 'Seer Council', cost: 1, phases: [1],
    keywords: ['ASURYANI', 'PSYKER'], chooseEnemy: true, enemyChoice: { distance: 9 }, opponentTurn: true },
  'Pirates’ Due': { id: 'd6e0fec4-fb60-56c0-b033-b4d7ac3598cb', detachment: 'Corsair Coterie', cost: 1, phases: [4],
    keywords: ['AELDARI'], reroll: 'wound-ones' },
  'Warrior Focus': { id: 'fcd1e7b0-bbc8-5a92-94b0-335129124aa1', detachment: 'Aspect Host', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['ASPECT WARRIORS', 'AVATAR OF KHAINE'], ignoreSkillPenalties: true, ignoreHitRollPenalties: true },
  'Overflight': { id: '7ec74e62-99e4-5057-a051-03cee6dfd800', detachment: 'Windrider Host', cost: 1,
    phases: [2, 4], ownTurn: true, closingPhase: true, canHaveAttacked: true, keywords: ['ASURYANI', 'MOUNTED'] },
  'Venomous Wrath': { id: '1fe4d110-d1cd-567b-b8cc-192bfcc681e7', detachment: 'Serpent’s Brood', cost: 1,
    phases: [2], ownTurn: true, keywords: ['HARLEQUINS', 'VEHICLE'] },
  'Phantasmal Mirage': { id: '36427c63-baac-5fbd-b108-07f88e9f3c3c', detachment: 'Twilight Flickers', cost: 1,
    phases: [2], ownTurn: true, canHaveAttacked: true, onShootingCompletion: true, keywords: ['HARLEQUINS', 'VEHICLE'] },
  'Nomads of the Hidden Way': { id: 'aecf8905-acba-5458-98a4-0457a76ab861', detachment: 'Path of the Outcast', cost: 1,
    phases: [2], ownTurn: true, canHaveAttacked: true, onShootingCompletion: true, keywords: [], anyKeyword: ['RANGERS', 'SHROUD RUNNERS'] },
  'Into the Breach': { id: '18655cb6-4394-5cc0-8da6-feccb083c4b3', detachment: 'Corsair Coterie', cost: 1,
    phases: [2], ownTurn: true, canHaveAttacked: true, onShootingCompletion: true, keywords: ['ANHRATHE'] },
  'Fire and Fade': { id: 'ea427e38-b275-5c17-9568-16e703968291', detachment: 'Warhost', cost: 1,
    phases: [2], ownTurn: true, canHaveAttacked: true, onShootingCompletion: true, keywords: ['ASURYANI', 'INFANTRY'],
    excludedKeywords: ['AIRCRAFT', 'ASURMEN', 'WRAITH CONSTRUCT'] },
  'Mob Mentality': { id: '471181c0-c7ce-50bf-8cfa-2a7289185e82', detachment: 'Green Tide',
    cost: 1, phases: [0], ownTurn: true, keywords: ['ORKS', 'INFANTRY'] },
  'Breakin’ Heads': { id: '2958001b-cd9b-5b1f-aa8d-5c559874339a', detachment: 'War Horde',
    cost: 1, phases: [0, 1, 2, 3, 4], anyTurn: true, canHaveAttacked: true, keywords: ['ORKS', 'INFANTRY'] },
  'Readied Brawlers': { id: '95ee98f7-ad9f-5e96-9748-aa7766dd7a8f', detachment: 'Blitz Brigade',
    cost: 1, phases: [1], ownTurn: true, keywords: ['WAGON'], immediatelyAfterMove: true },
  'Delicious Eating Squigs': { id: '0a811e3a-2536-5ef4-a0a1-a70548e7e7c1', detachment: 'Kult of Speed',
    cost: 1, phases: [1], ownTurn: true, keywords: ['RUKKATRUKK SQUIGBUGGIES'] },
  'Grab It': { id: '5a6b576b-f4cb-5185-824e-7541a70fba7b', detachment: 'Wreckas', cost: 1, phases: [2], ownTurn: true,
    keywords: [], anyKeyword: ['BREAKA BOYZ', 'FLASH GITZ', 'TANKBUSTAS'], canHaveAttacked: true, onShootingCompletion: true },
  'While Their Backs are Turned': { id: 'ba28ad80-d6ee-590e-ae5e-2f49a1f353e8', detachment: 'Taktikal Brigade',
    cost: 1, phases: [1], opponentTurn: true, closingPhase: true, keywords: [], anyKeyword: ['BOYZ', 'KOMMANDOS', 'STORMBOYZ'] },
  'Dread Power': { id: '50f22607-3547-5511-aa05-c578cbdebfdd', detachment: 'Dread Mob',
    cost: 1, phases: [1], ownTurn: true, keywords: ['ORKS', 'WALKER'] },
  'Impending Krunch': { id: '6bcbc555-2cbf-5d9d-a9cc-0b94f262f2a0', detachment: 'Blitz Brigade',
    cost: 1, phases: [3], ownTurn: true, charged: true, canHaveAttacked: true, keywords: ['ORKS', 'WAGON'] },
  'Fungus-fuel Injection': { id: '0eb6ea2d-0af1-57b5-b963-921c435a85b1', detachment: 'War Horde',
    cost: 1, phases: [1], ownTurn: true, keywords: ['ORKS'], anyKeyword: ['MOUNTED', 'VEHICLE'],
    mobility: { id: '0eb6ea2d-0af1-57b5-b963-921c435a85b1', detachment: 'War Horde', phases: [1],
      keywords: ['ORKS'], ends: 'phase', beforeMoving: true } },
  'Close-range Dakka': { id: '5b7101ea-0c3f-5ff5-8903-22c47423efec', detachment: 'War Horde',
    cost: 1, phases: [2], keywords: ['ORKS'], onShootingSelection: true },
  'Mow ’Em Down': { id: '32f0d5d7-2a2b-582f-859e-491bc1266c04', detachment: 'War Horde',
    cost: 1, phases: [4], keywords: ['ORKS', 'VEHICLE'], excludedKeywords: ['WALKER'], charged: true, onFightSelection: true },
  'Kustom Dakka': { id: '037a6a32-a5d0-55f8-993a-a2acb8b26f6d', detachment: 'Shoota Boyz',
    cost: 1, phases: [2], keywords: ['ORKS', 'INFANTRY'], onShootingSelection: true, woundBonus: true },
  'Drive-By Bustin’': { id: '227384ec-4394-5bc7-9f45-90f69807a1ca', detachment: 'Wreckas',
    cost: 1, phases: [2], keywords: ['ORKS', 'TRANSPORT'], onShootingSelection: true },
  'Hexwrought Reprisal': { id: '5f8dd849-dd68-5d7d-b56d-a5649592d15d', detachment: 'Banishers',
    cost: 1, phases: [0, 1, 2, 3, 4], anyTurn: true, closingPhase: true, canHaveAttacked: true,
    keywords: ['GREY KNIGHTS', 'PSYKER'], chooseEnemy: true },
  'Flames of Sanctity': { id: '9003102c-9212-5b35-809d-7115246f5aad', detachment: 'Warpbane Task Force',
    cost: 1, phases: [4], anyTurn: true, closingPhase: true, canHaveAttacked: true, keywords: ['PURIFIER SQUAD'] },
  'Fires of Covenant': { id: 'fb101707-751e-595e-98c6-a9fb417947da', detachment: 'Warpbane Task Force',
    cost: 1, phases: [1], opponentTurn: true, openingPhase: true, keywords: ['GREY KNIGHTS', 'INFANTRY'] },
  'Shock and Horror': { id: '3531b006-d7ec-53d0-b33c-ef9cb487d652', detachment: 'Shamblerot Vectorium', cost: 1,
    phases: [3], ownTurn: true, charged: true, canHaveAttacked: true, keywords: ['DEATH GUARD'] },
  'Argent Wrath': { id: '57aa8173-7d09-5b58-9397-8b24dbf3f2c7', detachment: 'Sanctic Spearhead',
    cost: 1, phases: [3], ownTurn: true, keywords: ['GREY KNIGHTS', 'VEHICLE'], charged: true, canHaveAttacked: true },
  'Reactive Safeguard': {
    id: '8ed1db2b-8fe9-587e-ac67-ba65c07d720f', detachment: 'Explorator Maniple', cost: 1, phases: [3],
    keywords: ['ADEPTUS MECHANICUS', 'INFANTRY'], opponentTurn: true, onChargeDeclaration: true,
    partner: { keywords: ['ADEPTUS MECHANICUS', 'TRANSPORT'], distance: 3, required: true },
  },
  'Litany of the Electromancer': {
    id: 'fdabc5fc-8053-59c4-bea7-8164c0d6751e', detachment: 'Data-psalm Conclave', cost: 1, phases: [2],
    keywords: ['CULT MECHANICUS'], canHaveAttacked: true,
  },
  'Aggressor Imperative': {
    id: '589e4400-cbb7-5f7a-83f5-439af5e356ea', detachment: 'Rad-Zone Corps', cost: 1, phases: [1], keywords: ['SKITARII'],
    partner: { sourceKeyword: 'BATTLELINE', keywords: ['SKITARII'], excludedKeyword: 'BATTLELINE', distance: 6 },
    mobility: { id: '589e4400-cbb7-5f7a-83f5-439af5e356ea', detachment: 'Rad-Zone Corps', phases: [1], keywords: ['SKITARII'],
      beforeMoving: true, fixedAdvance: true, ends: 'phase' },
  },
  'Marshal the Defence': {
    id: '951ce1fb-5ee4-55e5-8b8c-adeea30cc80d', detachment: 'Gate Warden Lance', cost: 1,
    phases: [1], ownTurn: true, keywords: ['IMPERIAL KNIGHTS'], maxUnits: 2,
    mobility: { id: '951ce1fb-5ee4-55e5-8b8c-adeea30cc80d', detachment: 'Gate Warden Lance', phases: [1],
      keywords: ['IMPERIAL KNIGHTS'], beforeMoving: true, ends: 'phase' },
  },
  'Ground-shaking Strides': {
    id: '10071fbf-6f85-53f4-98aa-ea6f31eab075', detachment: 'Dominus Foebreakers', cost: 1,
    phases: [1], ownTurn: true, keywords: ['IMPERIAL KNIGHTS', 'DOMINUS'],
    mobility: { id: '10071fbf-6f85-53f4-98aa-ea6f31eab075', detachment: 'Dominus Foebreakers', phases: [1],
      keywords: ['IMPERIAL KNIGHTS', 'DOMINUS'], beforeMoving: true, ends: 'phase' },
  },
  'Neural Lash': {
    id: '66395a63-214f-5dcc-a7ea-ff2fd737082d', detachment: 'Throne-bonded Outriders', cost: 1,
    phases: [0], keywords: ['IMPERIAL KNIGHTS', 'TITANIC'],
    partner: { keywords: ['ARMIGER'], distance: 12, required: true },
  },
  'Honoured to Serve': {
    id: '16d90aa9-279a-588f-98c2-e37e124635a5', detachment: 'Throne-bonded Outriders', cost: 1,
    phases: [2], ownTurn: true, onShootingCompletion: true, canHaveAttacked: true, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'],
  },
  'Full Tilt': {
    id: '3caa71b2-1789-5db2-b62f-f5c4af1cfab4', detachment: 'Valourstrike Lance', cost: 2,
    phases: [1], ownTurn: true, keywords: ['IMPERIAL KNIGHTS'],
    mobility: { id: '3caa71b2-1789-5db2-b62f-f5c4af1cfab4', detachment: 'Valourstrike Lance', phases: [1],
      keywords: ['IMPERIAL KNIGHTS'], beforeMoving: true, ends: 'phase' },
    variants: [{ id: '467ee003-3791-5f57-ac58-c4d682543cbe', detachment: 'Freeblade Company', cost: 1 }],
  },
  'Fortress of Intimidation': {
    id: 'f5dbd509-f0f5-5940-9310-040de263ff5d', detachment: 'Gate Warden Lance', cost: 1,
    phases: [3], opponentTurn: true, openingPhase: true, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'],
  },
  'Foebreaker Firestorm': {
    id: 'd2dfdd36-bbed-5a7a-8de3-903242afaf8e', detachment: 'Dominus Foebreakers', cost: 1,
    phases: [2], ownTurn: true, keywords: ['IMPERIAL KNIGHTS', 'DOMINUS'], engagedSource: true, onShootingSelection: true,
    weaponProfileChanges: { blastOnly: true, removesBlast: true, attackBonus: 1 },
  },
  'Point-Blank Barrage': {
    id: '4d40076c-d8f7-5e4f-b7b0-21a996894343', detachment: 'Freeblade Company', cost: 1,
    phases: [2], ownTurn: true, keywords: ['IMPERIAL KNIGHTS'],
  },
  'Virtue of Courage': {
    id: 'de4b599f-c97c-5638-82f4-5e9abf38988e', detachment: 'Spearhead-at-Arms', cost: 1,
    phases: [4], openingPhase: true, keywords: ['IMPERIAL KNIGHTS'], anyKeyword: ['ARMIGER', 'TITANIC'], chooseEnemy: true, hitBonus: true,
  },
  'Exemplar’s Wisdom': {
    id: '7d9063a3-f31f-520f-892c-44e80edb6280', detachment: 'Spearhead-at-Arms', cost: 1,
    phases: [2], ownTurn: true, onShootingCompletion: true, canHaveAttacked: true,
    keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], chooseEnemy: true, apBonus: true,
  },
  'Thin Their Ranks': {
    id: '566d6681-aa9b-5bc8-abad-d45584621dc1', detachment: 'Spearhead-at-Arms', cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['IMPERIAL KNIGHTS'], anyKeyword: ['ARMIGER', 'TITANIC'], grants: { rapidFire: 1 },
  },
  'Mantle of the Mentor': {
    id: 'bb62e835-03fc-5e8c-88a4-6ab37e017ca0', detachment: 'Spearhead-at-Arms', cost: 1,
    phases: [2], ownTurn: true, openingPhase: true, keywords: ['IMPERIAL KNIGHTS'], anyKeyword: ['ARMIGER', 'TITANIC'],
  },
  'Squires of the Hunt': {
    id: '50e1f6c4-6328-559d-8609-564b16289199', detachment: 'Spearhead-at-Arms', cost: 1,
    phases: [4], opponentTurn: true, closingPhase: true, canHaveAttacked: true, keywords: ['IMPERIAL KNIGHTS'], anyKeyword: ['ARMIGER', 'TITANIC'],
  },
  'Drive Them Out!': {
    id: 'f50743a0-e49a-548f-ab85-60d406e34845', detachment: 'Gate Warden Lance', cost: 1,
    phases: [2, 4], keywords: ['IMPERIAL KNIGHTS'], criticalHit: 5,
  },
  'Steadfast Superiority': {
    id: 'a29e7664-d8f6-5b8a-a403-d9413e1a1b55', detachment: 'Gate Warden Lance', cost: 1,
    phases: [4], keywords: ['IMPERIAL KNIGHTS'], reroll: 'hit',
  },
  'Titanic Bombardment': {
    id: '96d3cd41-5c3b-52d5-918a-ae0aee36a73f', detachment: 'Gate Warden Lance', cost: 1,
    phases: [2], ownTurn: true, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], grants: { sustainedHits: 2 },
  },
  'Priority Reclamation': {
    id: '80789b91-275e-56b0-a3e0-45ef873235ae', detachment: 'Explorator Maniple', cost: 1, phases: [4],
    keywords: ['ADEPTUS MECHANICUS'], canHaveAttacked: true,
  },
  'Transcendent Cogitation': {
    id: '8ffcb6f5-3b5d-5821-a632-d1b882abb0ad', detachment: 'Cohort Cybernetica', cost: 1, phases: [0], keywords: [],
    keywordGroups: [['LEGIO CYBERNETICA'], ['ADEPTUS MECHANICUS', 'VEHICLE']], expires: 'own-command',
  },
  'Machine Superiority': {
    id: '83b5e67d-9af8-5335-a06b-ce6180c25b44', detachment: 'Cohort Cybernetica', cost: 1, phases: [0], keywords: [],
    keywordGroups: [['LEGIO CYBERNETICA'], ['ADEPTUS MECHANICUS', 'VEHICLE']],
    mobility: { id: '83b5e67d-9af8-5335-a06b-ce6180c25b44', detachment: 'Cohort Cybernetica', phases: [0], keywords: [],
      retreat: 'shoot', ends: 'turn' },
  },
  'Holy Avarice': { id: '90559132-547c-5724-b4a6-443c5087e818', detachment: 'Lords of the Forge',
    cost: 1, phases: [2], ownTurn: true, keywords: ['TECH-PRIEST'] },
  'Repolarised Augurs': { id: 'bf86f3aa-05d0-53f1-978b-07f9149864a4', detachment: 'Cohort Acquisitus',
    cost: 1, phases: [1], opponentTurn: true, openingPhase: true, keywords: ['RECON AUGURY'], unengagedSource: true },
  'Simultaneous Contamination': { id: '14cb55e3-6325-51f1-b44e-853af5042911', detachment: 'Paragons of Putrescence',
    cost: 1, phases: [2], ownTurn: true, keywords: ['DEATH GUARD', 'CHARACTER'] },
  'By Thought Alone': { id: 'f9438fc1-2554-5348-964b-ede9524634ac', detachment: 'Immaterial Interdiction',
    cost: 1, phases: [2], ownTurn: true, keywords: ['GREY KNIGHTS', 'INTERCEPTOR SQUAD'] },
  'Circle of Sanctuary': { id: '7f5a6bdc-5c65-5d95-9c56-4a170fefaf18', detachment: 'Banishers',
    cost: 1, phases: [1], opponentTurn: true, openingPhase: true, keywords: ['GREY KNIGHTS', 'CHARACTER'] },
  'Repelling Sphere': { id: '0be7ff57-7590-58e8-befc-a71bef1f8d1c', detachment: 'Warpbane Task Force',
    cost: 1, phases: [3], opponentTurn: true, openingPhase: true, keywords: ['GREY KNIGHTS', 'INFANTRY'],
    chargePenalty: { amount: 1, target: 'protected' } },
  'Sanctified Kill Zone': { id: '5444efe0-de68-5a56-9ba7-982a07c49c70', detachment: 'Warpbane Task Force',
    cost: 1, phases: [2, 4], keywords: ['GREY KNIGHTS'], reroll: 'wound-ones' },
  'A Trap Well Laid': {
    id: 'b3b87ba2-8066-5cd2-aedd-5bebf852f774', detachment: 'Kroot Hunting Pack', cost: 1, phases: [2, 4],
    keywords: ['KROOT'],
  },
  'Fever Visions': {
    id: 'c4127645-e226-5842-aaaf-023d5c79b00d', detachment: 'Plague Legion', cost: 1, phases: [2, 4],
    keywords: ['LEGIONES DAEMONICA', 'NURGLE'], hitBonus: true, onFightSelection: true,
  },
  ...Object.fromEntries<AttackBoostConfig>(fallBackStratagemNames.map(name => {
    const card: FallBackStratagemConfig = fallBackStratagems[name];
    return [name, { ...card, cost: card.cost ?? 1, phases: [1], ownTurn: true, fallBack: card, chooseEnemy: name === 'Lethal Ruse' ? true : undefined,
      mobility: card.grant === 'action' || card.advanceAssault ? { id: card.id, detachment: card.detachment, keywords: card.keywords,
        phases: [1], movementWindow: 'selected-advance', ends: 'turn', rangedAssault: card.advanceAssault,
        advance: card.advanceCharge ? 'charge' : undefined } : undefined,
      variants: name === 'Relentless Terror' ? [{ ...dreadTalonsRelentlessTerror, fallBack: dreadTalonsRelentlessTerror }] : undefined }];
  })) as Record<keyof typeof fallBackStratagems, AttackBoostConfig>,
  ...Object.fromEntries<AttackBoostConfig>(mobilityStratagemNames.map(name => {
    const card: MobilityStratagemConfig = mobilityStratagems[name];
    return [name, { ...card, cost: 1, ownTurn: true, mobility: card }];
  })) as Record<keyof typeof mobilityStratagems, AttackBoostConfig>,
  ...Object.fromEntries<AttackBoostConfig>(terrainStratagemNames.map(name => {
    const card: TerrainStratagemConfig = terrainStratagems[name];
    return [name, { ...card, cost: 1, ownTurn: true, terrain: card, canHaveAttacked: card.selectedCharge,
      openingPhase: name === 'Flush the Quarry' ? true : undefined }];
  })) as Record<keyof typeof terrainStratagems, AttackBoostConfig>,
  'Path of the Righteous': {
    id: 'a565deb9-3526-5b20-a96d-3735dfdec51b', detachment: 'Champions of Faith', cost: 1, phases: [4],
    keywords: ['ADEPTA SORORITAS'],
  },
  'Unbowed Conviction': {
    id: 'd67f7ae9-1cc9-580d-93ac-f74083bfc03a', detachment: "Medusa's Wrath", cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES'], ownTurn: true, expires: 'own-command', belowStartingStrength: true,
    ignoreSkillPenalties: true, ignoreHitRollPenalties: true, ignoreWoundRollPenalties: true,
  },
  'Stun Grenades': {
    id: '1be61002-f617-5f5b-823e-a0862c41dd92', detachment: 'Ordo Hereticus, Purgation Force', cost: 1, phases: [1, 2, 3, 4],
    keywords: [], keywordGroups: [['ADEPTUS ARBITES'], ['INQUISITORIAL AGENTS'], ['ORDO HERETICUS', 'GRENADES']],
    openingPhase: true, anyTurn: true, chooseEnemy: true, moraleMark: 'hit-penalty',
    enemyChoice: { distance: 8, visible: true, exclude: ['MONSTER', 'VEHICLE'], unengagedSource: true },
  },
  'Tribute of Emphatic Veneration': {
    id: '8d3e6a95-88bc-5e71-823d-30ef9bda0cc8', detachment: 'Data-psalm Conclave', cost: 1, phases: [1],
    keywords: ['CULT MECHANICUS'], openingPhase: true, ownTurn: true, chooseEnemy: true,
    moraleMark: 'hit-penalty-on-failure', enemyChoice: { distance: 18 },
  },
  'Crucible of Battle': {
    id: '4faa8fa7-12ad-5d4c-a84e-345c649faf18', detachment: "Forgefather's Seekers", cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], afterTargetsSelected: true, afterTargetWithin: 6, reroll: 'hit-and-wound-ones',
  },
  'Eye of the Pack': {
    id: '9278dc11-7c4d-5f3c-af85-10abdff4fc81', detachment: 'Saga of the Great Wolf', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onShootingSelection: true, onFightSelection: true,
    reroll: 'wound-ones', woundTwos: true,
  },
  'Pious Enmity': {
    id: '6936faef-35ed-544d-a825-5973b0d7eec3', detachment: 'Vow-sworn Crusaders', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['CHAPLAIN', 'JUDICIAR'], onFightSelection: true,
    reroll: 'hit-and-wound-ones', woundRerollAgainst: ['MONSTER', 'VEHICLE'],
  },
  'Long, Uncontrolled Bursts': {
    id: 'c055a527-66fe-5e47-9923-925169d40696', detachment: 'Flyboyz', cost: 1, phases: [2],
    keywords: ['ORKS'], anyKeyword: ['AIRCRAFT', 'DEFFKOPTAS'], onShootingSelection: true, targetKeywords: ['FLY'], reroll: 'hit',
  },
  "Champion's Guidance": {
    id: '3ca6658d-8e3b-57e8-bffe-071352c74017', detachment: 'Champions of Fenris', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES', 'CHARACTER'], onFightSelection: true, reroll: 'hit-and-wound-ones',
  },
  'Coordinated Crossfire': {
    id: '079c3fdc-f580-5f66-a8f8-0ae8e99bde5b', detachment: 'Armoured Trailblazers', cost: 1, phases: [2],
    keywords: ['SAGITAUR'], maxUnits: 2, pairKeywords: ['SAGITAUR', 'SAGITAUR'], optionalPair: true,
    openingPhase: true, chooseEnemy: true, reroll: 'hit-and-wound-ones',
  },
  'Focused Fire': {
    id: 'b5c4f53e-af13-5507-a02f-643d8ce946d8', detachment: 'Mont’ka', cost: 1, phases: [2],
    keywords: ['T’AU EMPIRE'], maxUnits: 2, pairKeywords: ['T’AU EMPIRE', 'T’AU EMPIRE'], chooseEnemy: true,
    onlyMarkedEnemy: true, openingPhase: true, apBonus: true,
  },
  'Point-blank Ambush': {
    id: '05c331a7-755b-5fb8-9d94-e8cd592a1930', detachment: 'Kauyon', cost: 1, phases: [2],
    keywords: ['T’AU EMPIRE'], targetWithin: 9, apBonus: true,
  },
  'Engine of Wrath': {
    id: '0e6579c2-a65f-54de-9450-cff72e491b8b', detachment: 'Steel Hammer', cost: 1, phases: [4],
    keywords: ['ASTRA MILITARUM', 'TITANIC'], chooseEnemy: true, engagedEnemyChoice: true,
    onlyMarkedEnemy: true, apBonus: 2, attackBonus: 6,
  },
  'To The Heart Of Heresy': {
    id: '03de9e4c-cd61-5387-aa47-c2079e2536f9', detachment: 'Champions of Faith', cost: 1, phases: [4],
    keywords: ['ADEPTA SORORITAS'], strengthBonus: 1, righteousAp: true,
  },
  'Suffer Not The Unfaithful': {
    id: 'fd983395-9cd5-597e-915e-e42cd7eab955', detachment: 'Champions of Faith', cost: 1, phases: [2, 4],
    keywords: ['ADEPTA SORORITAS'], righteous: true, modes: [{ mode: 'lethal' }, { mode: 'sustained' }],
  },
  'Cleansing Flames': {
    id: 'c1dbade7-bb6d-5be9-bb66-402606fbbea0', detachment: 'Bringers of Flame', cost: 2, phases: [2],
    keywords: ['ADEPTA SORORITAS'], grants: { devastatingWounds: true }, grantsOnlyToTorrent: true,
  },
  'Blitzing Firepower': {
    id: '12a93ce9-56c2-592e-a68e-2a7d8219e9cc', detachment: 'Warhost', cost: 1, phases: [2],
    keywords: ['ASURYANI'], targetWithin: 12, grants: { sustainedHits: 1 }, criticalHitWithInnateSustained: 5,
  },
  'Will-sapping Salvo': {
    id: '0aa63aeb-d748-5b5c-aeaa-1bf59912e3ea', detachment: 'Veiled Blade Elimination Force', cost: 1, phases: [2],
    keywords: ['AGENTS OF THE IMPERIUM', 'INFANTRY'], grants: { sustainedHits: 1 },
    fixedDamageForModel: { keyword: 'CULEXUS ASSASSIN', value: 3 },
  },
  'Inevitable Annihilation': {
    id: '1c0032ec-c260-51fb-8624-5dd450bdeb31', detachment: 'Grav‑Assault Force', cost: 1, phases: [2],
    keywords: ['GRAV-ASSAULT'], onShootingSelection: true, ignoreSkillPenalties: true, ignoreHitRollPenalties: true,
  },
  'Bearers of His Light': {
    id: 'dba3cf9d-655f-5e15-8c98-559730169104', detachment: 'Emissaries Imperatus', cost: 1, phases: [4],
    keywords: ['ADEPTUS CUSTODES'], onFightSelection: true, ignoreHitRollPenalties: true, ignoreWoundRollPenalties: true,
  },
  'Spoor of the Unholy': {
    id: '4d729b4a-275e-579a-be71-3578acf9d832', detachment: 'Vow-sworn Crusaders', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, onFightSelection: true, ignoreSkillPenalties: true, ignoreHitRollPenalties: true,
  },
  'Molecular Targeting': {
    id: 'f06fa0ef-917a-57c2-955d-325a082d942c', detachment: 'Cryptek Conclave', cost: 1, phases: [2, 4],
    keywords: ['NECRONS'], onShootingSelection: false, ignoreSkillPenalties: true, ignoreHitRollPenalties: true, ignoreWoundRollPenalties: 'CRYPTEK',
  },
  'Conquerors Without Mercy': {
    id: '54724592-ba6e-53e5-a8a0-d26e17121c65', detachment: 'Traitoris Lance', cost: 1, phases: [4],
    keywords: ['CHAOS KNIGHTS'], charged: true, apBonus: true,
  },
  'Machine Spirit Resurgent': {
    id: 'e2b0e072-4af6-547f-8480-fa32847a835b', detachment: 'Cohort Cybernetica', cost: 1, phases: [0], keywords: [],
    keywordGroups: [['LEGIO CYBERNETICA'], ['ADEPTUS MECHANICUS', 'VEHICLE']], ownTurn: true, expires: 'own-command',
    belowStartingStrength: true, reroll: 'hit-and-wound', woundRerollCondition: 'source-below-half',
  },
  'Persistent Assailants': {
    id: '3ff7a1aa-b63a-500b-bf56-ab027fc3303e', detachment: 'Fellhammer Siege-host', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES'], wasFightTarget: true, reroll: 'hit-and-wound', woundRerollCondition: 'source-below-half',
  },
  'Drawn to Despair': {
    id: '66eb473f-df63-5743-946a-b27ae0578b6e', detachment: 'Mortarion’s Hammer', cost: 1, phases: [2],
    keywords: ['DEATH GUARD'], targetExcludedKeywords: ['AIRCRAFT'], visibleTarget: true, targetEnemyDeployment: true, reroll: 'hit',
  },
  'Creeping Blight': {
    id: '1be5c187-e118-5591-90f9-f037375798e5', detachment: 'Virulent Vectorium', cost: 1, phases: [2],
    keywords: ['DEATH GUARD', 'INFANTRY'], targetAfflicted: true, reroll: 'hit-and-wound',
  },
  'Pre-calibrated Purge Solution': {
    id: 'd16ad4df-0a8d-54be-a226-26203fae91af', detachment: 'Rad-Zone Corps', cost: 1, phases: [2],
    keywords: ['ADEPTUS MECHANICUS'], targetEnemyDeployment: true, reroll: 'hit',
    partner: { sourceKeyword: 'BATTLELINE', keywords: ['SKITARII'], excludedKeyword: 'BATTLELINE', distance: 6 },
  },
  'Threat-Cogitation Targeters': {
    id: '7078acae-7566-5f7d-bba6-857242e0cba0', detachment: 'Eradication Cohort', cost: 1, phases: [2],
    keywords: ['SKITARII', 'VEHICLE'], damageRerollModelKeywords: ['MONSTER', 'VEHICLE'],
  },
  'Emissaries of Ynnead': {
    id: 'bc9c6619-f172-5e2b-9e6c-6df63a2dace2', detachment: 'Devoted of Ynnead', cost: 1, phases: [4],
    keywords: ['YNNARI', 'INFANTRY'], afterTargetsSelected: true, reroll: 'hit-ones', upgradeRerollBelowStartingStrength: true,
  },
  'Prioritised Victim': {
    id: '8beba557-7d7a-5e11-a5de-4f94c0d008ed', detachment: 'Kabalite Agonysts', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['BLADES FOR HIRE', 'KABAL'], afterTargetsSelected: true, targetKeywords: ['CHARACTER'], reroll: 'hit-and-wound-ones',
  },
  'Prey on the Weak': {
    id: '5dd7c994-3660-5b2f-a624-a3c076d22bc3', detachment: 'Nightmare Hunt', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], targetState: 'shocked-or-below-half', reroll: 'hit',
  },
  'Grim Reapers': {
    id: 'b4fad5a9-75ef-5dd7-8288-89f3aca51297', detachment: 'Death Lord’s Chosen', cost: 1, phases: [4],
    keywords: ['TERMINATOR'], targetExcludedKeywords: ['MONSTER', 'VEHICLE'], reroll: 'hit',
  },
  'Prideful Superiority': {
    id: '64ea744e-30e3-5815-9e43-e18218b4abf9', detachment: 'Court of the Phoenician', cost: 2, phases: [4],
    keywords: ['EMPEROR’S CHILDREN'], targetKeywords: ['CHARACTER'], reroll: 'hit-and-wound',
  },
  'Aggressive Anticipation': {
    id: 'f87691db-a841-5ae3-80e4-a5d20e77a591', detachment: 'Augurium Task Force', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS', 'PSYKER'], reroll: 'hit',
  },
  'Fresh Vectors': {
    id: 'a78d9b21-8f05-55d3-b475-69153b459aba', detachment: 'Contagion Engines', cost: 1, phases: [2, 4],
    keywords: ['CONTAGION ENGINE'], onShootingSelection: true, onFightSelection: true, reroll: 'wound-ones',
  },
  'Hyperferocity': {
    id: '0159b22b-a4c2-57c0-81ba-f9fc8fffe87a', detachment: 'Final Day', cost: 1, phases: [4],
    keywords: ['GENESTEALER CULTS'], reroll: 'wound-ones', upgradeRerollNearTarget: { distance: 6, keywords: ['TYRANIDS'] },
  },
  'Clutching Corruption': {
    id: '4925f641-7bcc-5304-a4f2-756787762a32', detachment: 'Tallyband Summoners', cost: 1, phases: [4],
    keywords: ['DEATH GUARD'], targetEngagedWith: 'PLAGUE LEGIONS', reroll: 'hit',
  },
  'Armed To Da Teef': {
    id: '39e391ed-1f31-5fe5-afe3-8e106b618663', detachment: 'Bully Boyz', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['MEGANOBZ', 'NOBZ'], onFightSelection: true, onShootingSelection: true,
    reroll: 'hit-ones', upgradeRerollWhenRiledUp: true,
  },
  'Strength from Exile': {
    id: '82398863-fabc-54a8-8f9a-e8ed50d191d2', detachment: 'Freeblade Company', cost: 1, phases: [2, 4],
    keywords: ['IMPERIAL KNIGHTS'], isolatedSource: 9, reroll: 'hit-and-wound-ones',
  },
  'Experimental Ammunition': {
    id: 'f0b13fea-6614-58dc-a1bb-4a441e33eccf', detachment: 'Experimental Prototype Cadre', cost: 1, phases: [2],
    keywords: ['BATTLESUIT', 'CHARACTER'], onShootingSelection: true, strengthBonus: 1,
    modes: [{ mode: 'strengthOnly' }, { mode: 'hazardousAp' }],
  },
  'Encroaching Darkness': {
    id: 'a5ee85b1-93c9-58f7-8897-b4809d7b2a7a', detachment: 'Shadow Legion', cost: 1, phases: [2],
    keywords: ['SHADOW LEGION'], anyKeyword: ['HERETIC ASTARTES', 'LEGIONES DAEMONICA'], maxUnits: 2, optionalPair: true,
    pairKeywords: ['HERETIC ASTARTES', 'LEGIONES DAEMONICA'], reserveArrival: true, grants: { ignoresCover: true },
  },
  'Dark Harvest': {
    id: 'f9aa7c00-d87c-54f0-adb0-45ef5b616e67', detachment: 'Realspace Raiders', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['WRACKS', 'DRUKHARI'], maxUnits: 2, optionalPair: true,
    pairKeywords: ['WRACKS', 'WRACKS'], openingPhase: true, grants: { lethalHits: true },
  },
  'Faith and Fury': {
    id: 'b97960c0-2b6a-5aa0-9c15-af198a9cc4f6', detachment: 'Army of Faith', cost: 1, phases: [4],
    keywords: ['ADEPTA SORORITAS'], grants: { lance: true }, miracleOnKill: true,
  },
  'Servo-Driven Charge': {
    id: 'f4042bcd-f44e-504b-bf4c-e607df28f4f8', detachment: 'Eradication Cohort', cost: 1, phases: [4],
    keywords: ['ADEPTUS MECHANICUS'], grants: { lance: true },
  },
  'Presaged Rehearsal': {
    id: 'ad129723-2faa-5cea-a992-c15a567e8404', detachment: 'Twilight Flickers', cost: 1, phases: [4],
    keywords: ['TROUPE'], onFightSelection: true, grants: { lance: true },
  },
  'Violent Acquisition': {
    id: '05b223f2-f6a8-5517-852e-94610ce15ff7', detachment: 'Imperialis Fleet', cost: 2, phases: [2, 4],
    keywords: ['AGENTS OF THE IMPERIUM'], targetObjective: true, grants: { sustainedHits: 1, lance: true, ignoresCover: true },
  },
  'Crack Shots': {
    id: '57d6fdd6-f263-5cd2-86bc-8ae58c6a1867', detachment: 'Recon Element', cost: 1, phases: [2],
    keywords: ['PLATOON'], grants: { precision: true },
  },
  'Veteran Sharpshooters': {
    id: '12e0627d-fcf6-5cf7-8d10-89230532a758', detachment: 'Grizzled Company', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM'], grants: { ignoresCover: true },
  },
  "For the Emperor's Honour!": {
    id: '0b77eeab-daeb-5f28-90e2-6c8440576be1', detachment: 'Vow-sworn Crusaders', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onFightSelection: true, grants: { precision: true },
  },
  'Strike Now for Glory': {
    id: '63c39b68-ae21-5271-a4bf-f99564e43325', detachment: 'Angelic Inheritors', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, grants: { sustainedHits: 1 },
  },
  'Scour and Seize': {
    id: '76041f2d-654e-55df-871b-f4e46910f485', detachment: 'Renegade Raiders', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES'], targetObjective: true, grants: { precision: true },
  },
  'Never Outgunned': {
    id: '08ed3141-7083-5fc6-8ea8-ebdf87b679b8', detachment: 'Renegade Warband', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES'], onShootingSelection: true, onFightSelection: true, modes: [{ mode: 'lethal' }, { mode: 'sustained' }],
  },
  'Plunging Talons': {
    id: '1e877e60-dd4e-552f-827a-a25d08b942e3', detachment: 'Murdertalon Raiders', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY', 'FLY'], charged: true, onFightSelection: true, grants: { lance: true },
  },
  'Warp Vision': {
    id: '2ccad215-1447-5884-ab3e-505b1005751d', detachment: 'Infernal Lance', cost: 1, phases: [2],
    keywords: ['CHAOS KNIGHTS'], grants: { ignoresCover: true },
  },
  'Inescapable Justice': {
    id: '54dc0c31-5cd4-54a4-99a1-0fea1cd6f85c', detachment: 'Wrath of the Rock', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true, grants: { precision: true },
  },
  'Malicious Frenzy': {
    id: '1f97d8b1-fb90-5288-979a-a90ebf03ac37', detachment: 'Reaper’s Wager', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['DRUKHARI', 'HARLEQUINS'], modes: [{ mode: 'lethal' }, { mode: 'sustained' }],
  },
  'Frenzied Devotion': {
    id: 'a583ca77-b0bf-5258-a538-0c01fa4028b1', detachment: 'Xenocreed Congregation', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['ACOLYTE HYBRIDS', 'HYBRID METAMORPHS', 'NEOPHYTE HYBRIDS'], excludedModelKeyword: 'CHARACTER',
    attackBonus: 1, weaponSkillBonus: true, grants: { hazardous: true },
  },
  'Pitiless Cannonade': {
    id: 'c64bbb4f-c5b4-56c5-b93b-1a9a7f8911c5', detachment: 'Fellhammer Siege-host', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], targetState: 'below-half', successfulCriticalHit: 5,
  },
  'Seeping Virulence': {
    id: 'c38d6759-6b14-5f3b-bacf-4c434a92eedc', detachment: 'Plague Legion', cost: 1, phases: [4],
    keywords: ['LEGIONES DAEMONICA', 'NURGLE'], criticalHit: 5,
  },
  'Blessings of Filth': {
    id: '2dbb4123-0932-5ebf-a3a3-a6eee849c94d', detachment: 'Champions of Contagion', cost: 1, phases: [2, 4],
    keywords: ['DEATH GUARD'], attached: true, criticalHit: 5,
  },
  'Appointed Hour': {
    id: '3de883b1-b3de-59e7-bdaa-8ef79c87409e', detachment: 'Augurium Task Force', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS', 'PSYKER'], criticalHit: 5,
  },
  'Primed and Readied': {
    id: '7a10c273-ecb8-5ab5-9a64-4402b97853f9', detachment: 'Host of Ascension', cost: 1, phases: [2, 4],
    keywords: ['GENESTEALER CULTS'], onShootingSelection: true, onFightSelection: true, strengthBonus: 1,
  },
  'Enslaved Artifice': {
    id: '080ee195-d375-548f-b1c3-817d0f38e8de', detachment: 'Obeisance Phalanx', cost: 1, phases: [2, 4],
    keywords: ['NECRONS'], excludedKeywords: ['TITANIC'], criticalHit: 5,
  },
  'Honoured Interred': {
    id: '63713ac3-843b-5203-adea-01374d65ce01', detachment: 'Might of the Moritoi', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS CUSTODES', 'DREADNOUGHT'], canHaveAttacked: true,
    hitRerollAura: { keyword: 'ADEPTUS CUSTODES', distance: 6 },
  },
  'Symbiotic Destruction': {
    id: '4f957bb7-055f-5517-aa06-d87f3115aa0d', detachment: 'Brood Brothers Auxilia', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['ASTRA MILITARUM', 'GENESTEALER CULTS'], maxUnits: 2,
    pairKeywords: ['ASTRA MILITARUM', 'GENESTEALER CULTS'], chooseEnemy: true, pairEnemyInRange: true,
    onlyMarkedEnemy: true, reroll: 'wound-ones',
  },
  'Isolate and Destroy': {
    id: '0ef52204-0490-5929-b76c-f63dc99387f9', detachment: 'Skitarii Hunter Cohort', cost: 1, phases: [2],
    keywords: [], keywordGroups: [['SICARIAN'], ['PTERAXII'], ['SYDONIAN'], ['IRONSTRIDER BALLISTARII'], ['SKITARII', 'MOUNTED']],
    woundBonus: true, isolatedTarget: 6,
  },
  'Slayers of Nightmares': {
    id: 'cb200fdf-59ca-5929-af17-03e563d55d26', detachment: 'Emissaries Imperatus', cost: 1, phases: [4],
    keywords: ['ADEPTUS CUSTODES'], onFightSelection: true, woundBonus: true, woundBonusCondition: 'tougher-than-source',
  },
  'Passion of the Penitent': {
    id: 'ac128c2d-3551-5236-beb8-b55cb925468c', detachment: 'Penitent Host', cost: 1, phases: [4],
    keywords: ['PENITENT'], modelKeyword: 'PENITENT', successfulCriticalHit: 5,
  },
  'Targeting Override': {
    id: '61d30692-2ad8-50f2-8ab6-302ac4aa84c4', detachment: 'Haloscreed Battle Clade', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS MECHANICUS'], criticalHit: 5,
  },
  'Eradication Protocols': {
    id: 'c4f3aa7d-f895-50d0-8dc4-ffc98814b587', detachment: 'Haloscreed Battle Clade', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS MECHANICUS'], reroll: 'wound-ones', rerollHitOnesWithHaloOverride: true,
  },
  'Neural Overload': {
    id: 'aef8479e-0767-5d4c-8d5a-52c9f771b922', detachment: 'Haloscreed Battle Clade', cost: 1, phases: [1],
    ownTurn: true, keywords: ['ADEPTUS MECHANICUS'], expires: 'own-command',
  },
  'Warding Salvoes': {
    id: 'b45a9400-f47f-5ce5-85a5-bbfbefc29f71', detachment: 'Guardian Battlehost', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['DIRE AVENGERS', 'GUARDIANS'], targetObjective: true, reroll: 'wound',
  },
  'Accuracy Under Pressure': {
    id: 'ea9fe880-2e44-5dd7-a939-d3e80aff2944', detachment: 'Steel Hammer', cost: 2, phases: [2],
    keywords: ['ASTRA MILITARUM'], reroll: 'hit',
  },
  'Flare Burst': {
    id: '2e0a20b0-4b9b-5f71-b47f-e16d8b393459', detachment: 'Siege Regiment', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM', 'CHARACTER'], targetWithin: 12, visibleTarget: true, reroll: 'hit',
  },
  'Supporting Ordnance': {
    id: 'fda3cc64-e67a-5a70-84e5-1ae60819b150', detachment: 'Armoured Infantry', cost: 1, phases: [2],
    keywords: ['ARMOURED SKIRMISHER'], targetKeywords: ['MONSTER', 'VEHICLE'], visibleTarget: true, reroll: 'hit',
  },
  'Echoes of the Conduit Wars': {
    id: 'f4f67f76-a32c-5560-bf3c-9caf5063136d', detachment: 'Luminen Auto-Choir', cost: 1, phases: [2, 4],
    keywords: ['ELECTRO-PRIESTS'], onShootingSelection: true, onFightSelection: true, targetObjective: true, reroll: 'hit-and-wound-ones',
  },
  'Death From On High': {
    id: 'cc8de67b-c13e-5ece-9890-a062793551c5', detachment: 'Windrider Host', cost: 1, phases: [2, 4],
    keywords: [], keywordGroups: [['ASURYANI', 'MOUNTED'], ['VYPER'], ['VYPERS']], reserveArrival: true, reroll: 'wound',
  },
  'Fate Inescapable': {
    id: '4ff63eac-a160-58ce-a2e8-34159479aca6', detachment: 'Seer Council', cost: 1, phases: [2],
    keywords: ['ASURYANI', 'INFANTRY'], excludedKeywords: ['WRAITH CONSTRUCT'],
    sourceNearSupport: { distance: 9, modelKeywords: ['ASURYANI', 'PSYKER'] },
    grants: { ignoresCover: true }, criticalWoundAp: true,
  },
  'Divine Guidance': {
    id: '1a0185a3-df5c-5146-8239-78708e711ad9', detachment: 'Army of Faith', cost: 1,
    phases: [2, 4], keywords: ['ADEPTA SORORITAS'], apBonus: true, miracleOnKill: true,
  },
  'Mordian Minute': {
    id: '3bee60ed-7f90-5480-80ec-d926dd1f5cca', detachment: 'Grizzled Company', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM', 'INFANTRY'], order: 'First Rank, Fire! Second Rank, Fire!', strengthBonus: 1,
  },
  'Thunderstomp': {
    id: '9ad003b4-3fc8-522e-a65f-79dfd496aab4', detachment: 'Valourstrike Lance', cost: 1, phases: [4],
    keywords: ['IMPERIAL KNIGHTS'], weapons: ['armoured feet', 'titanic feet'],
    fixedWeaponAttacks: { 'armoured feet': 8, 'titanic feet': 12 }, apBonus: true,
  },
  'Fields of Fire': {
    id: 'cf220ecb-94d1-5948-a231-a615faf2ca2a', detachment: 'Combined Arms', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['REGIMENT', 'SQUADRON'], maxUnits: 2, pairKeywords: ['REGIMENT', 'SQUADRON'], chooseEnemy: true, apBonus: true,
  },
  'Binharic Offence': {
    id: '7118d7f9-4de6-5b8c-90a8-e77fc8bb691c', detachment: 'Skitarii Hunter Cohort', cost: 2, phases: [2, 4],
    keywords: ['SKITARII'], maxUnits: 2, pairKeywords: ['SKITARII', 'SKITARII'], chooseEnemy: true,
    onlyMarkedEnemy: true, openingPhase: true, apBonus: true,
  },
  'Close-quarters Barrage': {
    id: '308ed48a-7abc-5812-a189-43eb80e71f8f', detachment: 'Imperialis Fleet', cost: 1,
    phases: [2], keywords: ['VOIDFARERS'], targetWithin: 12, strengthBonus: 1, apBonus: true,
  },
  'Masters of the Void': {
    id: 'ce68cf8b-01e8-5317-8b3d-fdc0d49071c5', detachment: 'Imperialis Fleet', cost: 1,
    phases: [1], keywords: ['VOIDFARERS', 'CHARACTER'], ownTurn: true,
  },
  'Corrupted Munitions': {
    id: 'e45bf53a-5aa0-59ed-bfb0-e9bc0caaefcb', detachment: 'Renegade Warband', cost: 1,
    phases: [2], keywords: ['HERETIC ASTARTES'], onShootingSelection: true, apBonus: true,
  },
  'Focused Firepower': {
    id: 'ff6cb219-3c68-5a51-b2b1-86303fcd69e1', detachment: 'Windrider Host', cost: 1,
    phases: [2], keywords: [], keywordGroups: [['ASURYANI', 'MOUNTED'], ['VYPER'], ['VYPERS']], apBonus: true,
  },
  'Droning Horror': {
    id: '38f3804d-1994-53a3-ba27-c179b5ee92a5', detachment: 'Flyblown Host', cost: 1,
    phases: [2], keywords: ['PLAGUE MARINES'], onShootingSelection: true, reroll: 'hit-and-wound-ones', woundRerollHalfRange: true,
  },
  'Prime Target': {
    id: '4167d2df-770b-52b4-b7aa-feca759b3469', detachment: 'Guardians of the Throne', cost: 1,
    phases: [2], keywords: ['ADEPTUS CUSTODES'], onShootingSelection: true, singleAttackRerolls: true,
    variants: [{ id: 'b72f9e66-a0a8-548a-94ca-2082c9035d13', detachment: 'Veiled Blade Elimination Force',
      phases: [2, 4], keywords: ['AGENTS OF THE IMPERIUM'], onShootingSelection: false, singleAttackRerolls: undefined,
      targetKeywords: ['CHARACTER'], reroll: 'wound-ones', upgradeRerollAgainst: 'WARLORD', upgradeRerollFrom: 'OFFICIO ASSASSINORUM' }],
  },
  'Titanic Duel': {
    id: 'f8338b87-8806-59dd-bed5-72d99b6db992', detachment: 'Questoris Companions', cost: 1, phases: [2, 4],
    keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], targetKeywords: ['MONSTER', 'TITANIC', 'WALKER'], hitBonus: true, woundBonus: true,
    variants: [{ id: 'b3fb3067-ad1e-5218-a2c8-9bdfc932bec4', detachment: 'Lords of Dread',
      keywords: ['CHAOS KNIGHTS', 'CHARACTER'], chooseEnemy: true, targetKeywords: ['MONSTER', 'VEHICLE'],
      hitBonus: undefined, woundBonus: undefined, reroll: 'hit-and-wound-ones', upgradeRerollAgainst: 'TITANIC' }],
  },
  'Protocol of the Conquering Tyrant': {
    id: '072db439-ac34-5e0d-86ef-33a934397d15', detachment: 'Awakened Dynasty', cost: 1, phases: [2],
    keywords: ['NECRONS'], reroll: 'hit-ones', rerollHalfRange: true, upgradeRerollIfLedBy: 'NECRONS',
  },
  'Fail Not The Blood God': {
    id: '431b01aa-693a-5401-ab07-72a9f7166976', detachment: 'Cult of Blood', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['JAKHALS', 'GOREMONGERS'], reroll: 'hit-ones', upgradeRerollNear: [
      { distance: 6, keywords: ['WORLD EATERS', 'MONSTER'] }, { distance: 9, keywords: ['WORLD EATERS', 'TITANIC'] },
    ],
  },
  'Clear and Secure': {
    id: '89100658-94a5-5ea3-bb46-4934e2123202', detachment: 'Mechanised Assault', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM'], disembarked: true, targetObjective: true, reroll: 'hit-and-wound',
  },
  'Righteous Blows': {
    id: 'dea8f517-c444-53b1-878f-51bf28ffc348', detachment: 'Bringers of Flame', cost: 1, phases: [4],
    keywords: ['ADEPTA SORORITAS'], grants: { lethalHits: true },
  },
  'Light of the Emperor': {
    id: 'ff8a3b1f-0fdf-5462-9730-444d385a99ac', detachment: 'Army of Faith', cost: 2, phases: [0],
    keywords: ['ADEPTA SORORITAS'], anyTurn: true, canHaveAttacked: true,
  },
  'Refusal to be Outdone': {
    id: '929bd090-fe90-57a7-a19a-6bc3a0cecec6', detachment: 'Slaanesh’s Chosen', cost: 1, phases: [3],
    keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], onChargeDeclaration: true, ownTurn: true,
  },
  'Heightened Jealousy': {
    id: '023a7462-2069-588a-a6de-641f6d9e9d29', detachment: 'Slaanesh’s Chosen', cost: 1, phases: [2, 4],
    keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], canHaveAttacked: true,
  },
  'Diabolic Majesty': {
    id: 'ef54cf00-005c-53c4-a730-29b4838a2768', detachment: 'Slaanesh’s Chosen', cost: 1, phases: [2, 4],
    keywords: ['EMPEROR’S CHILDREN'], canHaveAttacked: true,
  },
  'Devoted Duellists': {
    id: '85114209-f887-5133-8f59-8735ec896538', detachment: 'Slaanesh’s Chosen', cost: 1, phases: [4],
    keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], chooseEnemy: true, grants: { sustainedHits: 1 },
  },
  'Terrifying Spectacle': {
    id: '992f07d1-d3b1-5b07-9970-5877bf33af38', detachment: 'Peerless Bladesmen', cost: 1, phases: [0],
    keywords: ['EMPEROR’S CHILDREN'], opponentTurn: true, anyTurn: true, canHaveAttacked: true,
  },
  'Eager for the Kill': {
    id: 'f7ce332f-ad58-53ff-86f1-b1515cb4031f', detachment: 'Realspace Raiders', cost: 1, phases: [1],
    keywords: ['DRUKHARI'], openingPhase: true, ownTurn: true, maxUnits: 2, pairKeywords: ['WYCHES', 'WYCHES'],
    mobility: { id: 'f7ce332f-ad58-53ff-86f1-b1515cb4031f', detachment: 'Realspace Raiders', phases: [1],
      keywords: ['DRUKHARI'], beforeMoving: true, ends: 'phase', fixedAdvance: true },
  },
  'Tailored Toxins': {
    id: '840cff96-7af1-59ae-94d3-c1da83815d41', detachment: 'Kabalite Cartel', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['KABAL', 'BLADES FOR HIRE'], chooseEnemy: true, criticalHit: 5,
  },
  'Preternatural Agility': {
    id: '76280f71-032c-5bde-b767-fdff391ec948', detachment: 'Spectacle of Spite', cost: 1, phases: [1, 3],
    keywords: ['WYCH CULT'], openingPhase: true, ownTurn: true,
    terrain: { id: '76280f71-032c-5bde-b767-fdff391ec948', detachment: 'Spectacle of Spite', keywords: ['WYCH CULT'],
      phases: [1, 3], modelCrossing: true, modelsOnly: true },
  },
  'Symphony of Suffering': {
    id: '41a6794c-9ffd-53d2-8f54-c7f25c0a580c', detachment: 'Covenite Coterie', cost: 1, phases: [4],
    keywords: ['DRUKHARI'], canHaveAttacked: true,
  },
  'Dividends of Agony': {
    id: '1b57568f-93c6-5b5a-bc81-123d1a9f02c8', detachment: 'Tools of Torment', cost: 1, phases: [4],
    keywords: ['HAEMONCULUS COVENS'], canHaveAttacked: true, chooseEnemy: true, enemyChoice: { distance: 12, visible: true },
  },
  'Taken Alive': {
    id: '6265fb12-36e0-56a0-8d74-469e8749c775', detachment: 'Kabalite Cartel', cost: 1, phases: [4],
    keywords: ['DRUKHARI'], hitBonus: true,
  },
  'Instinctive Spite': {
    id: '499f4b57-4204-5c78-abbc-80a6ef392934', detachment: 'Realspace Raiders', cost: 1, phases: [2, 4],
    keywords: ['DRUKHARI'], openingPhase: true, maxUnits: 2, pairKeywords: ['BATTLELINE', 'BATTLELINE'],
    targetState: 'below-half', hitBonus: true, woundBonus: true,
  },
  'Vicious Blades': {
    id: '9396dabb-33b7-5760-8b81-54ceb61f5cf7', detachment: 'Skysplinter Assault', cost: 1, phases: [4],
    keywords: ['DRUKHARI', 'TRANSPORT'], afterTargetsSelected: true,
  },
  'Raid and Fade': {
    id: '92579df0-1032-5d39-af06-85d6cc78f7fb', detachment: 'Realspace Raiders', cost: 2, phases: [2],
    keywords: ['DRUKHARI'], excludedKeywords: ['SCOURGES', 'AIRCRAFT'], ownTurn: true, closingPhase: true,
    canHaveAttacked: true, maxUnits: 2, pairKeywords: ['KABALITE WARRIORS', 'KABALITE WARRIORS'],
  },
  'Scintillating Tempo': {
    id: '95c2a035-9092-5f1e-82f7-1698a427ec91', detachment: 'Reaper’s Wager', cost: 1, phases: [1, 3],
    keywords: [], anyKeyword: ['DRUKHARI', 'HARLEQUINS'], ownTurn: true, onChargeDeclaration: true,
  },
  'Rites of Fire': {
    id: '5fcfaa5e-1b06-5a31-b617-68cf3736b041', detachment: 'Bringers of Flame', cost: 1, phases: [2],
    keywords: ['ADEPTA SORORITAS'], disembarked: true, targetWithin: 6, targetObjective: true, woundBonus: true,
  },
  'Ruinous Raid': {
    id: '6e872405-501e-5888-a718-e6760a395852', detachment: 'Renegade Raiders', cost: 1, phases: [2, 4], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], disembarked: true, targetObjective: true, reroll: 'hit-and-wound',
  },
  'Profane Zeal': {
    id: '6dc8b9be-98aa-5fe6-bce2-222d32037885', detachment: 'Pactbound Zealots', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES', 'CHAOS UNDIVIDED'], reroll: 'wound',
  },
  'Soul-Tally Offerings': {
    id: '8e67e619-c79e-50b4-95a6-44149b14796e', detachment: 'Cult of the Arkifane', cost: 2, phases: [2, 4],
    keywords: ['SOUL FORGE'], targetKeywords: ['CHARACTER', 'MONSTER', 'VEHICLE'], reroll: 'wound',
  },
  'Blades From Beyond': {
    id: 'f356024c-026b-5d09-8f01-a86215068522', detachment: 'Spirit Conclave', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['WRAITHBLADES', 'WRAITHLORD', 'WRAITHKNIGHT'], grants: { devastatingWounds: true },
    variants: [{ id: 'c2556a7f-d13a-5074-b79d-b3f5a37da066', detachment: 'Immaterial Interdiction',
      keywords: ['INTERCEPTOR SQUAD'], anyKeyword: undefined, charged: true, onFightSelection: true, grants: { lance: true } }],
  },
  'Dispense Justice': {
    id: '69fbaa96-ad27-5af9-82a3-68aefff0e310', detachment: 'Ordo Hereticus, Purgation Force', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['ADEPTUS ARBITES', 'INQUISITORIAL AGENTS', 'ORDO HERETICUS'], grants: { lethalHits: true },
  },
  'Psybolt Ammunition': {
    id: 'df3ad4f1-739a-5f32-a9d0-f90c013c45f0', detachment: 'Ordo Malleus, Daemon Hunters', cost: 1, phases: [2],
    keywords: ['GREY KNIGHTS TERMINATOR SQUAD'], grants: { lethalHits: true, psychic: true },
  },
  'Skyborne Annihilation': {
    id: '921603b6-3f9d-5745-81b3-28e933369a05', detachment: 'Skysplinter Assault', cost: 1, phases: [2],
    keywords: ['DRUKHARI'], disembarked: true, grants: { sustainedHits: 1 },
    improvedSustainedKeywords: ['KABALITE WARRIORS', 'HAND OF THE ARCHON'],
  },
  'Violent Excess': {
    id: '195ae3f7-8ba5-50a6-822f-12ed8feed238', detachment: 'Mercurial Host', cost: 1, phases: [4],
    keywords: ['EMPEROR’S CHILDREN'], grants: { sustainedHits: 1 },
  },
  'Methodical Murder': {
    id: 'c80dbbc0-55dc-519b-8a55-df0b52fd4bf6', detachment: 'Cursed Legion', cost: 1, phases: [2, 4],
    keywords: ['NECRONS'], excludedKeywords: ['MONSTER', 'VEHICLE'], grants: { sustainedHits: 1 },
  },
  'Chant of the Remorseless Fist': {
    id: 'a21eecde-e0af-5088-9aa9-25568d64ed1f', detachment: 'Data-psalm Conclave', cost: 1, phases: [4],
    keywords: ['CULT MECHANICUS'], modelKeyword: 'CULT MECHANICUS', woundBonus: true,
  },
  'Opening Salvo': {
    id: 'eefa0236-c2dc-5813-b591-cfeaf5ad65f0', detachment: 'Armoured Infantry', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM'], disembarked: true, woundBonus: true,
  },
  'Abominus-Class Targets': {
    id: 'a677600b-1170-5a64-9107-31c5aeda6bdb', detachment: 'Sanctic Spearhead', cost: 1, phases: [2, 4],
    keywords: ['GREY KNIGHTS'], targetKeywords: ['MONSTER', 'VEHICLE'], woundBonus: true,
  },
  'A Threat Ended': {
    id: 'cf5f0be5-ce6e-51e7-bd13-34d946921734', detachment: 'Argent Assault', cost: 1, phases: [4],
    keywords: ['PALADIN SQUAD'], onFightSelection: true, grants: { precision: true },
  },
  'Surging Broodworship': {
    id: 'c8b965ee-336a-521b-b678-99952847cf77', detachment: 'Heroes of the Uprising', cost: 1, phases: [2, 4],
    keywords: ['KILLER'], modelKeyword: 'KILLER', onShootingSelection: true, onFightSelection: true, grants: { devastatingWounds: true },
  },
  'Suffer No Rival': {
    id: '4c7b5337-cb96-5343-9092-c2ab8563c90f', detachment: 'Obeisance Phalanx', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['LYCHGUARD', 'TRIARCH'], grants: { precision: true },
  },
  'Exemplary Vigilance': {
    id: '770a414e-0010-59ba-82a6-091f24b37f16', detachment: 'Blade of Ultramar', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, grants: { ignoresCover: true },
  },
  'Storm of devastation': {
    id: '23d16a9e-8818-54c8-bf9c-35255cb6ad32', detachment: 'Gladius Task Force', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, grants: { ignoresCover: true },
  },
  'Lay Low the Tyrants': {
    id: 'b8c4a312-de8a-5e0d-bae1-33bfcb616959', detachment: 'Shadowmark Talon', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onFightSelection: true, grants: { precision: true },
  },
  'Annihilating Force': {
    id: '99cc949e-c81d-51a3-b529-dcd8c10ee724', detachment: 'Gravis Siege Force', cost: 1, phases: [2, 4],
    keywords: ['GRAVIS'], onShootingSelection: true, onFightSelection: true, grants: { lethalHits: true },
    variants: [{ id: '68fc0f87-e5ca-5e4d-a166-0aa0ff1228e6', detachment: 'Gravis Linebreaker Force' }],
  },
  'Mercy is Weakness': {
    id: 'c43de6ef-fd0d-592e-9d2f-9b87ccd22371', detachment: 'Ironclad Champions', cost: 1, phases: [2, 4],
    keywords: ['DREADNOUGHT'], onShootingSelection: true, onFightSelection: true, modes: [{ mode: 'lethal' }, { mode: 'sustained' }],
  },
  'Methodical Brutality': {
    id: '80bc322b-1314-5444-844c-eab70dd85458', detachment: "Medusa's Wrath", cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, onFightSelection: true, grants: { sustainedHits: 1 },
  },
  'Fangs of the Pack': {
    id: 'f458f640-d4df-5a2b-ab70-dcde516fbf7f', detachment: 'Saga of the Great Wolf', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], anyKeyword: ['INFANTRY', 'MOUNTED'], onFightSelection: true, grants: { precision: true },
  },
  'Auxiliary Contract': {
    id: 'cd8cbe09-fe91-59c6-9b1d-f2e861b22dc8', detachment: 'Mercenary Oathband', cost: 1, phases: [2, 4],
    keywords: ['LEAGUES OF VOTANN'], anyKeyword: ['INFANTRY', 'MOUNTED'], grants: { precision: true },
  },
  'The Arro’kon Protocol': {
    id: '4b324146-eab6-5d9d-a6f9-542e95d97983', detachment: 'Retaliation Cadre', cost: 1, phases: [2],
    keywords: ['T’AU EMPIRE', 'BATTLESUIT'], sustainedHitsByTargetSize: { sustainedOne: 6, sustainedTwo: 11 },
  },
  'From All Sides': {
    id: 'd21248ed-50cd-536c-82bd-0a0d5378e26e', detachment: 'Deceptors', cost: 1, phases: [3], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], openingPhase: true, chargeBonusForAlliedCharges: { keyword: 'HERETIC ASTARTES', limit: 3 },
  },
  'Motive Imperative': {
    id: 'd359cff5-de77-5fbd-be44-ae43c7b7000c', detachment: 'Cohort Cybernetica', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS MECHANICUS', 'VEHICLE'], expires: 'own-command',
  },
  'Euphoric Inspiration': {
    id: 'd447a9ce-bf18-5c52-b0ed-0af93e9fe630', detachment: 'Court of the Phoenician', cost: 1, phases: [3], ownTurn: true,
    keywords: ['EMPEROR’S CHILDREN', 'DAEMON'], canHaveAttacked: true,
  },
  'Incessant Violence': {
    id: 'ee33f5f5-9581-54cf-a080-8060fad7b3cc', detachment: 'Peerless Bladesmen', cost: 1, phases: [4],
    keywords: ['EMPEROR’S CHILDREN'], canHaveAttacked: true, engagementConsolidation: 6,
  },
  'Lightning Wrath': {
    id: '539aa927-5717-5c7a-8d2b-2b762cffcfc6', detachment: 'Dread Host', cost: 1, phases: [4],
    keywords: ['ADEPTUS CUSTODES'], canHaveAttacked: true, fightMoveRoll: 'pileIn',
  },
  'Devout Push': {
    id: '6a97778e-d39e-52cc-934b-4bd26df54ae2', detachment: 'Vow-sworn Crusaders', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], canHaveAttacked: true, fightMoveRoll: 'both',
  },
  'Tactical Focus': {
    id: '448107ed-1578-50cb-bd8b-86bda5331baf', detachment: 'Tacticus Attack Force', cost: 1, phases: [4],
    keywords: ['TACTICUS'], canHaveAttacked: true, fightMoveRoll: 'consolidate',
  },
  'Violent Crescendo': {
    id: 'cb9750fb-3373-57d5-8508-14746e108acc', detachment: 'Carnival of Excess', cost: 2, phases: [4],
    keywords: ['SLAANESH'], anyKeyword: ['BEASTS', 'INFANTRY', 'MOUNTED'], fightMoveDistance: 6, fightMoveClosestEnemyUnit: true,
  },
  'Hyper-metabolic Vigour': {
    id: 'b62d2145-f250-54d1-bb35-3a8064c20644', detachment: 'Biosanctic Broodsurge', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['ABERRANTS', 'BIOPHAGUS', 'PURESTRAIN GENESTEALERS'], fightMoveDistance: 6, fightMoveClosestEnemyUnit: true,
  },
  'Sure of Purpose': {
    id: 'b6000478-0929-5f49-bf6f-0ff8ad2cd3f8', detachment: 'Hearthband', cost: 1, phases: [4],
    keywords: ['LEAGUES OF VOTANN'], fightMoveDistance: 6,
  },
  'Relentless Assault': {
    id: 'baf29b98-0567-5052-aa3a-3fa16b8f2bae', detachment: 'Tacticus Firestorm Force', cost: 1, phases: [2, 4],
    keywords: ['TACTICUS'], onShootingSelection: true, onFightSelection: true,
    modes: [{ mode: 'lethal', targetKeywords: ['MONSTER', 'VEHICLE'] }, { mode: 'sustained', excludedTargets: ['MONSTER', 'VEHICLE'] }],
    variants: [{ id: '5fe3228a-caae-587c-8187-0619a033958a', detachment: 'Tacticus Attack Force' }],
  },
  'Raider’s Spoils': {
    id: '1ea5d42c-06e2-59b4-a18a-7d110aca126d', detachment: 'Eldritch Raiders', cost: 1, phases: [0],
    keywords: ['ANHRATHE'], engagedSource: true, objectiveControlBonus: { base: 1, expires: 'next-command' },
  },
  'Territorial Obsession': {
    id: 'dc6ec107-5e31-58b7-ab92-80643e7d3783', detachment: 'Obeisance Phalanx', cost: 1, phases: [0], ownTurn: true,
    keywords: [], anyKeyword: ['LYCHGUARD', 'TRIARCH'], objectiveControlBonus: { base: 1, vehicle: 3, expires: 'own-command' },
  },
  "Lion's Will": {
    id: 'dfb159f2-4dd9-5119-8fbf-52f79c6402d8', detachment: 'Wrath of the Rock', cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES'], objectiveControlBonus: { base: 1, expires: 'next-command', requiresObjective: true },
  },
  'Unyielding Might': {
    id: '7157e8ee-597c-5625-be22-8cb4d22a7cbc', detachment: 'Ceramite Sentinels', cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES'], objectiveControlBonus: { base: 1, expires: 'next-command', requiresObjective: true },
  },
  'For the Emperor!': {
    id: '9f57d88c-8a47-5320-a2b7-4453add4410e', detachment: 'Tacticus Firestorm Force', cost: 1, phases: [0],
    keywords: ['TACTICUS'], objectiveControlBonus: { base: 1, expires: 'next-command', requiresObjective: true },
  },
  'Measured Strategist': {
    id: '4253c080-5e0d-54ba-ab69-d2dca971f456', detachment: 'Angelic Inheritors', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES', 'CHARACTER'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Doctrinal Flexibility': {
    id: 'ac23c3e4-58fe-5471-ae6c-e80370e8394d', detachment: 'Fist of the God-Emperor', cost: 1, phases: [0], ownTurn: true,
    keywords: ['CRUSADER SQUAD'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Tactical Mastery': {
    id: 'ec9f4236-3cdc-5378-a5f6-8b75f25dec97', detachment: 'Wrath of the Rock', cost: 1, phases: [0], ownTurn: true,
    keywords: [], anyKeyword: ['DEATHWING', 'RAVENWING'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Adaptive Tactics': {
    id: 'd0538dd1-5d91-545e-a8f0-2733efa19a70', detachment: 'Black Spear Task Force', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
    variants: [{ id: '5590ca83-8e00-5789-9a7c-48efde7eb607', detachment: 'Ordo Xenos, Alien Hunters',
      keywords: ['DEATHWATCH'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'], mission: true } }],
  },
  'Ultramarian Adaptivity': {
    id: '1357b538-80e0-59d0-a7cf-48aee56ca1a9', detachment: 'Blade of Ultramar', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Adaptive Strategy': {
    id: 'b7fdceba-cbea-554c-b203-f7b292720d7a', detachment: 'Gladius Task Force', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Feint and Thrust': {
    id: 'f91a8409-5ada-5a35-afd9-46c1cd893131', detachment: 'Shadowmark Talon', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], combatDoctrine: { modes: ['tactical'], additive: true },
  },
  'Wrath and Ruin': {
    id: '5f83120d-93dd-58c6-a934-e58a108fc031', detachment: "Forgefather's Seekers", cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], combatDoctrine: { modes: ['assault', 'tactical'] },
  },
  "Grimnar's Command": {
    id: '3b2fdb0e-69da-5302-871e-1aa1dd375f19', detachment: 'Saga of the Great Wolf', cost: 1, phases: [0], ownTurn: true,
    keywords: ['ADEPTUS ASTARTES'], excludedKeywords: ['MONSTER', 'VEHICLE'], combatDoctrine: { modes: ['assault', 'devastator', 'tactical'] },
  },
  'Cosmic Storm': {
    id: 'b61377b7-dd86-5cb2-85c5-3f7ad06f4420', detachment: "The Phaeron's Armoury", cost: 1, phases: [2],
    keywords: [], anyKeyword: ['OBELISK', 'TESSERACT VAULT'], onShootingSelection: true, weapons: ['Tesla Sphere'], apBonus: true,
  },
  'Glowin’ Dakka': {
    id: 'b0e2d638-f65a-56a3-9294-9242af059103', detachment: 'Shoota Boyz', cost: 1, phases: [2],
    keywords: ['ORKS', 'INFANTRY'], onShootingSelection: true, targetWithin: 9, apBonus: true,
  },
  'Experimental Modifications': {
    id: '33ac4db0-baf6-5ab8-9453-3092c077a72e', detachment: 'Auxiliary Cadre', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['KROOT', 'VESPID STINGWINGS'], onShootingSelection: true, onFightSelection: true, apBonus: true,
  },
  'Immolation Protocols': {
    id: '92b34493-b5ed-5dc4-bfbc-3d078fc15f96', detachment: "Forgefather's Seekers", cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onShootingSelection: true, apBonus: true, apTorrentOnly: true,
  },
  'Storm of Fire': {
    id: '34047340-d4a7-5924-82fd-7e10ed2e2227', detachment: 'Devastator Brethren', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, grants: { ignoresCover: true }, apDoctrine: 'devastator',
  },
  'Gene-wrought Might': {
    id: 'c1ccf1c7-aea4-533e-85d8-f8a062b00bed', detachment: 'Assault Brethren', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true, grants: { lance: true }, apDoctrine: 'assault',
  },
  'Gravimetric Grenade': {
    id: '49e44c8b-72ea-5027-a2f9-1191d9261671', detachment: 'Solar Watch', cost: 1, phases: [3], opponentTurn: true, openingPhase: true,
    keywords: ['ADEPTUS CUSTODES'], chooseEnemy: true, enemyChoice: { distance: 12, visible: true, unengagedSource: true },
    chargePenalty: { amount: 1, target: 'enemy' },
  },
  'Blazing Earth': {
    id: 'ac3d7740-2ea1-5fbe-bb5c-e00056c241c8', detachment: "Forgefather's Seekers", cost: 1, phases: [3],
    opponentTurn: true, openingPhase: true, keywords: ['ADEPTUS ASTARTES'], requiresWeaponKeywords: ['torrent', 'melta'],
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true, unengagedSource: true },
    chargePenalty: { amount: 1, target: 'enemy' },
  },
  'Stinking Mire': {
    id: 'd6edd874-f86a-5e19-868d-0c01765bfb57', detachment: 'Mortarion’s Hammer', cost: 1, phases: [3],
    keywords: ['DEATH GUARD', 'VEHICLE'], opponentTurn: true, openingPhase: true, chooseEnemy: true,
    enemyChoice: { distance: 12, visible: true, unengagedSource: true }, chargePenalty: { amount: 1, target: 'enemy' },
  },
  'Nauseating Paroxysms': {
    id: '68c430ee-3076-50b0-a3f9-ac0a40e738da', detachment: 'Flyblown Host', cost: 1, phases: [4],
    keywords: ['PLAGUE MARINES'], openingPhase: true, chooseEnemy: true, engagedSource: true, engagedEnemyChoice: true,
    moraleMark: 'shock-minus-one',
  },
  'Tanglefoot Grenades': {
    id: '407b0366-05ff-5e78-b28c-c5fc8cf37913', detachment: 'Recon Element', cost: 1, phases: [3], opponentTurn: true, openingPhase: true,
    keywords: ['ASTRA MILITARUM', 'GRENADES'], chooseEnemy: true, enemyChoice: { distance: 12, visible: true },
    chargePenalty: { amount: 1, target: 'enemy' },
  },
  'Chronosorcerous Bleed': {
    id: '9f4ea08f-b2f3-5e89-bffe-6945678e7967', detachment: 'Changehost of Deceit', cost: 1,
    phases: [3], opponentTurn: true, openingPhase: true, keywords: [],
    keywordGroups: [['THOUSAND SONS', 'PSYKER'], ['SCINTILLATING LEGIONS']],
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true, unengagedSource: true },
    chargePenalty: { amount: 1, target: 'enemy' },
  },
  'Impeding Fire': {
    id: '508b723d-4633-5a91-bdf3-58bf9bf08a99', detachment: 'Eldritch Raiders', cost: 1, phases: [3], opponentTurn: true, openingPhase: true,
    keywords: [], anyKeyword: ['RANGERS', 'SHROUD RUNNERS', 'STARFANG'], chooseEnemy: true,
    enemyChoice: { distance: 36, visible: true, exclude: ['TITANIC'] }, chargePenalty: { amount: 2, target: 'enemy', nonCumulative: true },
  },
  Siegecraft: {
    id: '8e8e1923-ace0-51d3-bcaf-fa390fbda9fe', detachment: 'Fellhammer Siege-host', cost: 1, phases: [3], opponentTurn: true, openingPhase: true,
    keywords: ['HERETIC ASTARTES'], chargePenalty: { amount: 2, target: 'protected', nonCumulative: true },
  },
  'Gene-twisted Muscle': {
    id: '4b6cd7fa-e488-5f2e-8e6f-2180b1c663fd', detachment: 'Biosanctic Broodsurge', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['ABERRANTS', 'BIOPHAGUS', 'PURESTRAIN GENESTEALERS'],
    targetKeywords: ['MONSTER', 'VEHICLE'], woundBonus: true,
  },
  'Merciless Reclamation': {
    id: '93102d77-2717-580d-a217-d479a94a260b', detachment: 'Starshatter Arsenal', cost: 2, phases: [2, 4],
    keywords: ['NECRONS'], excludedKeywords: ['MONSTER', 'TITANIC'], targetObjective: true, woundBonus: true,
  },
  'Outcast Ambush': {
    id: '55aecdc7-f419-59ec-803e-625d7a6b36ff', detachment: 'Corsair Coterie', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['RANGERS', 'SHROUD RUNNERS'], grants: { ignoresCover: true, rapidFire: 1 }, apBonus: true,
  },
  'Furious Cannonade': {
    id: '37d73946-7692-53b3-9d65-58eb6fd94c61', detachment: 'Hammer of the Emperor', cost: 1, phases: [2],
    keywords: ['SQUADRON'], targetWithin: 12, apBonus: true,
  },
  'Balefire Boon': {
    id: '92a65644-0621-5d60-85c6-dee177692156', detachment: 'Cult of the Arkifane', cost: 1, phases: [2, 4],
    keywords: ['SOUL FORGE'], apBonus: true,
  },
  'Draught of Terror': {
    id: '182447de-9c76-5132-8218-e0cc75fa0c65', detachment: 'Daemonic Incursion', cost: 1, phases: [2, 4],
    keywords: ['LEGIONES DAEMONICA'], apBonus: true, reroll: 'wound', rerollWhenTargetShocked: true,
  },
  'Making A Point': {
    id: '4c89c34d-eac3-5e67-bdb8-e57ffb02ad7e', detachment: 'Kabalite Cartel', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['KABALITE WARRIORS', 'HAND OF THE ARCHON'], apBonus: true, ballisticBonus: true,
  },
  'Close-quarters Excruciation': {
    id: '34223687-701b-5d4c-bf7f-fe79b7250e67', detachment: 'Court of the Phoenician', cost: 1, phases: [2],
    keywords: ['EMPEROR’S CHILDREN'], modelKeyword: 'EMPEROR’S CHILDREN', targetWithin: 12, apBonus: true, strengthBonus: 1,
  },
  'Soulsight': {
    id: 'b8e4f128-431a-5ebe-9c38-27a934a3e17a', detachment: 'Devoted of Ynnead', cost: 1, phases: [2],
    keywords: ['YNNARI'], grants: { lethalHits: true, ignoresCover: true },
    variants: [{ id: 'f47d0086-0d97-5e3d-97e0-32dc905be66f', detachment: 'Armoured Warhost',
      keywords: ['AELDARI', 'VEHICLE'], onShootingSelection: true, singleAttackRerolls: true, grants: {} }],
  },
  'Cruel Bladesman': {
    id: 'c0275131-f1dd-5277-bc17-a558b7d163a1', detachment: 'Peerless Bladesmen', cost: 1, phases: [4],
    keywords: ['EMPEROR’S CHILDREN'], charged: true, apBonus: true,
  },
  'Deadly Debut': {
    id: 'd9c8ab1e-34c3-5b81-a9aa-2132f754ef4a', detachment: 'Spectacle of Spite', cost: 1, phases: [4],
    keywords: ['DRUKHARI'], charged: true, apUnitKeyword: 'WYCHES', grants: { lethalHits: true },
  },
  'Hack and Slash': {
    id: 'f9af764a-2c67-5580-9818-643f1fa98469', detachment: 'Berzerker Warband', cost: 1, phases: [4],
    keywords: ['WORLD EATERS'], charged: true, apBonus: true,
  },
  'Channelled Wrath': {
    id: 'b5203202-6c3e-50ee-a175-8188bea74689', detachment: 'Shadow Legion', cost: 1, phases: [4],
    keywords: ['SHADOW LEGION'], apUnitKeyword: 'KHORNE', grants: { lance: true },
  },
  'Grim Responsibility': {
    id: '4840cf90-9ee5-5725-9f8a-87593b8275b3', detachment: 'Shadowkeepers', cost: 1, phases: [4],
    keywords: ['ADEPTUS CUSTODES', 'INFANTRY'], onFightSelection: true,
    targetKeywords: ['CHARACTER', 'MONSTER'], grants: { lethalHits: true },
  },
  'Salting the Wound': {
    id: 'fb9a1045-2abc-5453-9cf5-d5fa197f43cb', detachment: 'Tools of Torment', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['CRONOS', 'TALOS'], onFightSelection: true,
    grantsWhenTargetShocked: true, grants: { devastatingWounds: true },
  },
  'Planned Strikes': {
    id: 'ce941535-5014-570b-be97-460e5f538d33', detachment: 'Exhibition of Slaughter', cost: 1, phases: [4],
    keywords: ['WYCH CULT'], onFightSelection: true, grants: { lethalHits: true },
  },
  'Hit ’Em Harder': {
    id: '49ee67c8-a194-5b4f-a683-1a4d5122eb9c', detachment: 'War Horde', cost: 1, phases: [4],
    keywords: ['ORKS'], onFightSelection: true, grants: { lethalHits: true },
  },
  'Anathema Blademastery': {
    id: 'b0c3a47b-acce-5837-a058-cf41c49610b9', detachment: 'Null Maiden Vigil', cost: 1, phases: [4],
    keywords: ['VIGILATOR SQUAD'], onFightSelection: true, modes: [{ mode: 'sustained' }, { mode: 'lethal' }],
  },
  'Avowed Destruction': {
    id: '56fbc2b1-376f-58da-b04c-24fe930a1ded', detachment: 'Fist of the God-Emperor', cost: 1, phases: [4],
    keywords: ['CRUSADER SQUAD'], onFightSelection: true, modes: [{ mode: 'lethal' }, { mode: 'sustained' }],
  },
  'Focused Fury': {
    id: 'c425c228-3ae6-57c7-a2a0-6e73169ffad1', detachment: 'Angelic Inheritors', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true, modes: [{ mode: 'lethal' }, { mode: 'lethalLance', keyword: 'CHARACTER' }],
  },
  'Spear Thrust and Sabre Swing': {
    id: '6498a49c-c65b-5ed8-9426-0445cb387136', detachment: 'Spearpoint Task Force', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true,
    modes: [{ mode: 'lethal' }, { mode: 'lance' }, { mode: 'lethalLance', keyword: 'MOUNTED' }],
  },
  'Dakkastorm': {
    id: 'd337041e-4d71-5763-ba90-fa0bf1f0260b', detachment: 'Kult of Speed', cost: 1, phases: [2],
    keywords: ['SPEED FREEKS'], onShootingSelection: true, grants: { sustainedHits: 1 },
  },
  'Never Enough Dakka': {
    id: 'eea70f9e-45b1-5246-a795-d2334d8093cf', detachment: 'Shoota Boyz', cost: 1, phases: [2],
    keywords: ['ORKS', 'INFANTRY'], onShootingSelection: true, grants: { sustainedHits: 1 },
  },
  'Vindictive Artillerists': {
    id: '4856c494-3df4-507f-b839-f921f6631363', detachment: 'Madcap Meks', cost: 1, phases: [2],
    keywords: ['MEK GUNZ'], onShootingSelection: true,
    modes: [{ mode: 'lethal' }, { mode: 'sustained' }, { mode: 'hazardousCombined' }],
  },
  'Merciless Veterans': {
    id: '78e1c9d0-dc23-5d68-8b9f-96fcd6a481ab', detachment: 'Terminator Storm Force', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES', 'TERMINATOR'], onShootingSelection: true, grants: { lethalHits: true, sustainedHits: 1 },
  },
  'Unshackled Wrath': {
    id: '275c4bba-a378-5d23-94ef-1dc8b2e1c481', detachment: 'Eradication Cohort', cost: 1, phases: [2],
    keywords: ['SKITARII'], modes: [{ mode: 'lethal' }, { mode: 'sustained' }, { mode: 'hazardousCombined' }],
  },
  'Wreathed in Warpflame': {
    id: 'd2caa3a9-c363-57e2-941f-3372428853a6', detachment: 'Cabal of Chaos', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES', 'PSYKER'], onShootingSelection: true, grants: { ignoresCover: true },
  },
  'Killers from the Dark Spires': {
    id: 'ad5d942f-9833-5d91-b1ef-7a1739fb8e1e', detachment: 'Kabalite Agonysts', cost: 1, phases: [2],
    keywords: ['KABALITE WARRIORS'], onShootingSelection: true, grants: { ignoresCover: true },
  },
  'Tip of the Talon': {
    id: '4056ed8b-ccdd-5419-8d06-b160a0f35fce', detachment: 'Aquilan Shield', cost: 1, phases: [2],
    keywords: ['ADEPTUS CUSTODES'], onShootingSelection: true, targetWithinOfUnit: 9, strengthBonus: 1,
  },
  'Relics of the Dark Age': {
    id: '6cd078ea-ca8c-5691-b9ee-81c79d9a4d3d', detachment: 'Wrath of the Rock', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], anyKeyword: ['INFANTRY', 'MOUNTED'], onShootingSelection: true, strengthBonus: 2,
  },
  'Dragonfire Rounds': {
    id: 'f1f1bfd4-3cbd-5182-b88e-7dde63c35dda', detachment: 'Black Spear Task Force', cost: 1, phases: [2],
    keywords: ['KILL TEAM'], onShootingSelection: true, reroll: 'wound-ones', grants: { ignoresCover: true },
    variants: [{ id: '70026b15-466e-52c3-9a6b-eda89ef5a789', detachment: 'Deathwatch Support' },
      { id: '6adc103e-3e55-5bcc-afd0-26e4addf1a69', detachment: 'Ordo Xenos, Alien Hunters', keywords: ['DEATHWATCH', 'INFANTRY'],
        onShootingSelection: false, reroll: undefined, grants: { assault: true, ignoresCover: true } }],
  },
  'Sanctified Blows': {
    id: '34879c30-436e-523a-8f82-744cc0b23a24', detachment: 'Sacred Champions', cost: 1, phases: [4],
    keywords: ['CELESTIAN SACRESANTS'], onFightSelection: true, attackBonus: 1, strengthBonus: 1,
  },
  'Avenge the Fallen': {
    id: '133839b9-b30d-513b-a082-6785a2af77b7', detachment: 'Honoured Companions', cost: 1, phases: [4],
    keywords: ['TRUSTED SENTINEL'], onFightSelection: true, belowStartingStrength: true, attackBonus: 2, excludedModelKeyword: 'CHARACTER',
  },
  'Purgation Sweep': {
    id: '50aab4b1-8a5e-51b1-aa35-bc92bfe465e7', detachment: 'Null Maiden Vigil', cost: 1, phases: [2],
    keywords: ['WITCHSEEKER SQUAD'], onShootingSelection: true, torrentAttackMode: 'purgation',
  },
  'Furious Fusillade': {
    id: '8c2e5b43-aa52-585d-b013-649e76e600a7', detachment: 'Siege Regiment', cost: 1, phases: [2],
    keywords: ['PLATOON'], attackBonus: 1, assaultHalfRange: true,
  },
  'Let the Galaxy Burn': {
    id: '8bdb0621-c586-511c-8746-ae9eafc2afb2', detachment: 'Veterans of the Long War', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], excludedKeywords: ['TZEENTCH'], grants: { ignoresCover: true }, torrentAttackMode: 'fixed-six',
  },
  'Call to Murder': {
    id: '4c3d4d1b-2616-52ea-8739-446b79fae08d', detachment: 'Lords of the Warp', cost: 1, phases: [4],
    keywords: ['LEGIONES DAEMONICA', 'KHORNE', 'CHARACTER'], excludedKeywords: ['MONSTER'],
    onFightSelection: true, charged: true, attackBonus: 1,
  },
  'Giants of the Battlefield': {
    id: 'dcd77896-5f06-5b9c-aa50-08e5783713d3', detachment: 'Hallowed Conclave', cost: 1, phases: [4],
    keywords: ['GREY KNIGHTS', 'TERMINATOR'], attackBonus: 1,
  },
  'Unbridled Carnage': {
    id: 'e463a4a1-9639-5ff0-9276-ee30fb387905', detachment: 'Green Tide', cost: 1, phases: [4],
    keywords: ['BOYZ'], onFightSelection: true, charged: true, attackBonus: 1,
  },
  'Focused Ferocity': {
    id: '67593488-fbd9-55f9-9f76-f44046b4803f', detachment: 'Butchers of Khorne', cost: 1, phases: [4],
    keywords: ['TERMINATOR SQUAD'], onFightSelection: true, attackBonus: 1,
  },
  'Aspire to Infamy': {
    id: '6fc34aeb-0f46-556e-899c-f93fcf7a4e87', detachment: 'Vessels of Wrath', cost: 1, phases: [4],
    keywords: ['WORLD EATERS', 'CHARACTER'], excludedKeywords: ['EPIC HERO'], modelKeyword: 'CHARACTER',
    onFightSelection: true, attackBonus: 1, strengthBonus: 2,
  },
  'Focused Immolation': {
    id: 'efbf4e70-49d4-5619-8e1e-21dc989ad93f', detachment: 'Fires of Purgation', cost: 1, phases: [2],
    keywords: ['PURGATION SQUAD'], onShootingSelection: true, chooseEnemy: true, grants: { devastatingWounds: true, sustainedHits: 1 },
  },
  'Fanatical Hail': {
    id: 'ce4ef9ee-de3c-5876-9616-522eab85bb26', detachment: 'Xenocult Masses', cost: 1, phases: [2],
    keywords: ['NEOPHYTE HYBRIDS'], onShootingSelection: true, chooseEnemy: true, reroll: 'hit',
  },
  'Harmonised Exorcism': {
    id: '5f0bfc6c-1541-55c8-a2b4-d3810cfabe9f', detachment: 'Chorus of Condemnation', cost: 1, phases: [2],
    keywords: ['EXORCIST'], onShootingSelection: true, hitBonus: true,
    chooseEnemy: { distance: 9, keywords: ['ADEPTA SORORITAS', 'INFANTRY', 'FLY'], visible: true, unitVisibility: true },
  },
  'Devastating Reprise': {
    id: '0c3cfd32-14e7-5c57-8ccf-ad610ba3f288', detachment: 'Chorus of Condemnation', cost: 1, phases: [2],
    keywords: ['ADEPTA SORORITAS', 'INFANTRY', 'FLY'], onShootingCompletion: true,
    chooseEnemy: true, targetExcludedKeywords: ['MONSTER', 'VEHICLE'], grants: { devastatingWounds: true },
  },
  'Defect Scrutiny': {
    id: 'e56e72a3-24b3-5507-8dec-6cecce66b4e1', detachment: 'Cohort Acquisitus', cost: 1, phases: [2],
    keywords: ['ADEPTUS MECHANICUS'], onShootingSelection: true, grants: { ignoresCover: true },
    chooseEnemy: { distance: 12, keywords: ['RECON AUGURY'], visible: true },
  },
  'Guided By Unity': {
    id: '5f8c1db8-f483-5108-b14c-e5d9978c6fb1', detachment: 'Auxiliary Cadre', cost: 1, phases: [2],
    keywords: ['T’AU EMPIRE'], excludedKeywords: ['KROOT', 'VESPID STINGWINGS'], onShootingSelection: true,
    grants: { lethalHits: true }, targetNearSupport: { distance: 9, anyKeyword: ['KROOT', 'VESPID STINGWINGS'] },
  },
  'Firing Hot': {
    id: '6e361d36-36a3-5b07-baeb-d081d5e07feb', detachment: 'Bridgehead Strike', cost: 2, phases: [2],
    keywords: [], anyKeyword: ['MILITARUM TEMPESTUS', 'KASRKIN'], onShootingSelection: true,
    targetWithin: 12, apBonus: true, strengthBonus: 1,
    weapons: ['Hot-shot Lascarbine', 'Hot-shot Lasgun', 'Hot-shot Laspistol', 'Hot-shot Marksman Rifle', 'Hot-shot Volley Gun',
      'Sentry Hot-shot Volley Gun'],
  },
  'Purgation Pattern': {
    id: '98c7424a-90ec-5306-b736-0e2367888ccd', detachment: 'Brotherhood Strike', cost: 1, phases: [2],
    keywords: ['GREY KNIGHTS'], deepStrikeArrival: true, grants: { sustainedHits: 1 },
  },
  'Siegebreaker Strike': {
    id: '342afbf9-d23e-5c2a-9931-60cd4a25a374', detachment: 'Warpstrike Champions', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], deepStrikeArrival: true, maxUnits: 2, grants: { ignoresCover: true },
  },
  'Portal of Spite': {
    id: '26ade695-5885-560c-ac8d-9c12ebcb94bb', detachment: 'Warpstrike Champions', cost: 1, phases: [3], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], deepStrikeArrival: true, chargeBonus: 2,
  },
  'Kraken Rounds': {
    id: '3693209a-8059-5a91-9ba7-773654246e24', detachment: 'Black Spear Task Force', cost: 1, phases: [2],
    keywords: ['KILL TEAM'], onShootingSelection: true, strengthBonus: 1, rangeBonus: 6,
    variants: [
      { id: '3694ff90-7e51-5d1d-b351-d2082e4744e9', detachment: 'Deathwatch Support' },
      { id: 'd9d27c4e-8803-5207-bc63-4d705d69f5df', detachment: 'Ordo Xenos, Alien Hunters',
        keywords: ['DEATHWATCH', 'INFANTRY'], onShootingSelection: false, strengthBonus: undefined, apBonus: true },
    ],
  },
  'Hellfire Rounds': {
    id: 'e0a168fb-3325-505a-8285-7c2b26087f51', detachment: 'Black Spear Task Force', cost: 1, phases: [2],
    keywords: ['KILL TEAM'], onShootingSelection: true,
    grants: { anti: [{ keyword: 'non-vehicle', threshold: 4 }], antiExcludesDevastating: true },
    variants: [
      { id: 'be87bbe1-2e54-5f13-966a-0885e2a6b829', detachment: 'Deathwatch Support' },
      { id: '9eaf36b6-b78b-53bf-92c3-0c248ae31a5e', detachment: 'Ordo Xenos, Alien Hunters',
        keywords: ['DEATHWATCH', 'INFANTRY'], onShootingSelection: false, grants: {
          anti: [{ keyword: 'INFANTRY', threshold: 2 }, { keyword: 'MONSTER', threshold: 5 }], antiExcludesDevastating: true,
        } },
    ],
  },
  'Chaos Bane': {
    id: 'bbe867d3-aea6-5352-acbe-5baecddd3d86', detachment: 'Banishers', cost: 1, phases: [2],
    keywords: ['GREY KNIGHTS', 'PSYKER'], grants: { anti: [{ keyword: 'CHAOS', threshold: 4 }] },
  },
  'Righteous Vengeance': {
    id: '1c361904-d598-5f07-97b6-7ff19020e421', detachment: 'Hallowed Martyrs', cost: 1, phases: [4],
    keywords: ['ADEPTA SORORITAS'], reroll: 'hit-and-wound', woundRerollCondition: 'source-below-half',
  },
  'Pick Them Off': {
    id: '23c494f6-d659-59fd-b263-055c242ffd65', detachment: 'Deceptors', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], targetState: 'below-starting', reroll: 'hit-and-wound', woundRerollCondition: 'target-below-half',
  },
  'Depthless Cruelty': {
    id: '0815d5b4-1c74-59f7-a264-e5f77baa1130', detachment: 'Dread Talons', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], targetState: 'shocked-or-below-half', apBonus: true,
  },
  'Pitiless Hunters': {
    id: '3ee4e32a-8b5b-5c67-adc4-635fb9d41102', detachment: 'Dread Talons', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], targetState: 'shocked-or-below-half', reroll: 'hit-and-wound',
    variants: [{ id: '710dc3fb-d350-580c-b7ac-0595e149ba2f', detachment: 'Annihilation Legion', phases: [4],
      keywords: [], anyKeyword: ['DESTROYER CULT', 'FLAYED ONES'], targetState: undefined, reroll: undefined, fightMoveDistance: 6 }],
  },
  'Talons Sunk Deep': {
    id: 'bd5f566a-a576-54ca-b1b0-95a31fefa178', detachment: 'Nightmare Hunt', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], targetState: 'shocked-or-below-half', apBonus: true,
  },
  'Malignance Magnified': {
    id: '1837fe75-893e-5bee-9f9e-121645d93e94', detachment: 'Champions of Contagion', cost: 2, phases: [2, 4],
    keywords: ['DEATH GUARD'], attached: true, targetState: 'below-starting', reroll: 'hit-and-wound',
  },
  'The Spoor of Frailty': {
    id: 'e92b5fd9-d23e-5f63-8311-1be6f869a3be', detachment: 'Annihilation Legion', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['DESTROYER CULT', 'FLAYED ONES'], targetState: 'below-starting',
    hitBonus: true, woundBonus: true, woundBonusCondition: 'target-below-half',
  },
  'No Prey too Big': {
    id: '5b38d392-db95-54a3-81fa-a1377d58c76d', detachment: 'Eldritch Raiders', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['ANHRATHE', 'RANGERS', 'SHROUD RUNNERS'], woundBonus: true, woundBonusCondition: 'stronger-target',
  },
  'Run Them Through!': {
    id: '86429996-20fd-5377-8043-c24e0d0edcbc', detachment: 'Valourstrike Lance', cost: 1, phases: [4], anyTurn: true,
    keywords: ['IMPERIAL KNIGHTS'], grants: { lance: true },
  },
  'HunTR’s Mark': {
    id: '221a5637-1eea-5b63-bd26-05aca6089070', detachment: 'Needgaârd Oathband', cost: 1, phases: [2], ownTurn: true,
    keywords: ['LEAGUES OF VOTANN'], reroll: 'hit-and-wound-ones',
  },
  'Distillers of Fear': {
    id: '7ec84e48-edc5-5132-a6eb-4e682f2d7160', detachment: 'Covenite Coterie', cost: 1, phases: [4], anyTurn: true,
    keywords: ['HAEMONCULUS COVENS'], grantsWhenTargetShocked: true, grants: { devastatingWounds: true },
  },
  'Ruthless Killers': {
    id: '573e7b27-6e0c-59e0-8034-7814ee2cfb55', detachment: 'Eldritch Raiders', cost: 1, phases: [2, 4],
    keywords: ['CORSAIR VOIDSCARRED'], damageBonus: 1,
  },
  'Superior Craftsmanship': {
    id: 'd4b8e016-6866-5852-8166-03905c17108e', detachment: 'Hearthband', cost: 2, phases: [4],
    keywords: ['LEAGUES OF VOTANN'], targetKeywords: ['MONSTER', 'VEHICLE'], damageBonus: 1,
  },
  'Courage and Honour!': {
    id: '2bcb942a-6711-5a6f-aec7-8fc06c8195db', detachment: 'Blade of Ultramar', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true, grants: { lance: true },
  },
  'Might of angels': {
    id: '246b9232-04d3-5fa7-a5ad-26e753ad9099', detachment: 'Gladius Task Force', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES'], onFightSelection: true, grants: { lance: true },
  },
  'Unbridled Feroicity': {
    id: 'ef29650b-6229-550c-b327-85ada1d8c5e4', detachment: 'Saga of the Beastslayer', cost: 1, phases: [4],
    keywords: [], anyKeyword: ['BLOOD CLAWS', 'THUNDERWOLF CAVALRY', 'WULFEN'], onFightSelection: true, grants: { lance: true },
  },
  'Priority Strike': {
    id: '34ad26aa-1a3f-54a1-99fe-06f9958e5c1d', detachment: 'Ceramite Sentinels', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], anyKeyword: ['INFANTRY', 'MOUNTED'], targetKeywords: ['MONSTER', 'VEHICLE'],
    onShootingSelection: true, onFightSelection: true, woundBonus: true,
  },
  'Augmented Targeting': {
    id: '67a6d02b-cf1f-5c36-9f68-9668dae526b9', detachment: 'Ceramite Sentinels', cost: 1, phases: [2, 4],
    keywords: ['ADEPTUS ASTARTES'], onShootingSelection: true, onFightSelection: true,
    modes: [{ mode: 'lethal' }, { mode: 'sustained' }, { mode: 'lethalSustained', entrenched: true }],
  },
  'Establish Supremacy': {
    id: '8a9d8526-b158-5832-bd52-a37b2012be08', detachment: 'Ceramite Sentinels', cost: 1, phases: [4],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], canHaveAttacked: true, entrenchedObjectiveConsolidation: true,
  },
  'Murderous Fusillade': {
    id: '9b209726-297e-5862-b941-479c022aada7', detachment: 'Shadowmark Talon', cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onShootingSelection: true, reserveArrival: true,
    ballisticBonus: true, apBonus: true,
  },
  'Unstoppable Force': {
    id: 'bf38ce83-cab3-5086-ad95-9cf2495921d2', detachment: 'Dêlve Assault Shift', cost: 1, phases: [4],
    keywords: ['LEAGUES OF VOTANN'], fightMoveDistance: 6,
  },
  'Trophy Hunter': {
    id: 'f7202a27-c037-59f4-bbb1-29a4119238d8', detachment: 'Lords of Dread', cost: 1, phases: [4],
    keywords: ['CHAOS KNIGHTS', 'CHARACTER'], canHaveAttacked: true, engagementConsolidation: 6,
  },
  'Moment of Glory': {
    id: '47b73570-6e7d-5a45-ab42-689515fe4bb1', detachment: 'Questoris Companions', cost: 1, phases: [4],
    keywords: ['IMPERIAL KNIGHTS', 'TITANIC'], canHaveAttacked: true, engagementConsolidation: 6,
  },
  'Reavers’ Flurry': {
    id: 'efcf6e62-08ca-5291-8691-4ba822c8392b', detachment: 'Huron’s Marauders', cost: 1, phases: [4], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], charged: true, attackBonus: 1,
  },
  'Font of Filth': {
    id: 'c33985f9-15b5-5404-9559-4d9b3504b2f7', detachment: 'Mortarion’s Hammer', cost: 1, phases: [2],
    keywords: ['DEATH GUARD', 'VEHICLE'], grants: { assault: true },
  },
  'Transcendent Celerity': {
    id: '19a6ba1c-2638-51b3-90aa-23963723fe09', detachment: 'Xenocreed Congregation', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['ACOLYTE HYBRIDS', 'HYBRID METAMORPHS', 'NEOPHYTE HYBRIDS'], grants: { assault: true },
  },
  'Ensorcelled Infusion': {
    id: '753a2630-065a-5f0c-ae22-753e6a1a07ac', detachment: 'Warpforged Cabal', cost: 2, phases: [2],
    keywords: ['THOUSAND SONS', 'VEHICLE'], sourceNearSupport: { distance: 6, modelKeywords: ['THOUSAND SONS', 'PSYKER'] },
    modelKeyword: 'VEHICLE', grants: { psychic: true }, woundBonus: true,
  },
  'Mortarion’s Teachings': {
    id: '649e2a61-4395-5c2f-8f4c-ce52cab9addf', detachment: 'Death Lord’s Chosen', cost: 1, phases: [2],
    keywords: ['TERMINATOR'], grants: { assault: true, heavy: true },
  },
  'Rabid Infusion': {
    id: '654cc815-9b8f-5d1e-a98b-90d69150732d', detachment: 'Champions of Contagion', cost: 1, phases: [4],
    keywords: ['DEATH GUARD'], openingPhase: true, fightsFirst: { minimumCharacters: 2 },
  },
  'Ceaseless Onslaught': {
    id: '0c49a62e-ea8f-568f-a2ee-b439c8883e4a', detachment: 'Rapid Evisceration', cost: 1, phases: [3], ownTurn: true,
    keywords: ['EMPEROR’S CHILDREN'], disembarkedAfterNormal: true,
  },
  'Blades of Asuryan': {
    id: '97c63479-7280-559a-a329-e302b2d2caf5', detachment: 'Guardian Battlehost', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['DIRE AVENGERS', 'GUARDIANS'], weaponProfileChanges: { keywords: ['Pistol'] },
  },
  'Gnawing Hunger': {
    id: '747f88b0-8642-50ee-a48f-568a19b5b138', detachment: 'Shamblerot Vectorium', cost: 1, phases: [0],
    keywords: ['POXWALKERS'],
  },
  'Bloodrust Deluge': {
    id: '8ca7fe69-3afe-5116-9d77-a75f77519678', detachment: 'Contagion Engines', cost: 1, phases: [2],
    keywords: ['CONTAGION ENGINE'], onShootingSelection: true, chooseEnemy: true, enemyChoice: { distance: Infinity, visible: true },
  },
  'Overwhelming Generosity': {
    id: '50485ad8-5f86-57ea-9207-754cef16d3fa', detachment: 'Virulent Vectorium', cost: 1, phases: [2],
    keywords: ['DEATH GUARD', 'CHARACTER'], openingPhase: true, chooseEnemy: true, enemyChoice: { distance: Infinity, visible: true },
  },
  'Mobile Vector': {
    id: '29c148f4-edce-584d-ad04-01918b7c8454', detachment: 'Champions of Contagion', cost: 1, phases: [1],
    keywords: ['DEATH GUARD', 'CHARACTER'], canHaveAttacked: true,
  },
  'All Is Rot': {
    id: '74c1dc62-1a76-5bb1-b2cc-c392710d41e7', detachment: 'Tallyband Summoners', cost: 1, phases: [2],
    keywords: ['PLAGUE LEGIONS'], engagedSource: true,
  },
  'Ficklefire': {
    id: 'e139d704-ea6c-5921-ac43-33cdc829c8de', detachment: 'Scintillating Legion', cost: 1, phases: [2],
    keywords: ['LEGIONES DAEMONICA', 'TZEENTCH'], engagedSource: true,
  },
  'Blighted Land': {
    id: 'd97e800b-2154-52ae-a1c7-edb292ee09fd', detachment: 'Mortarion’s Hammer', cost: 2, phases: [1],
    keywords: ['DEATH GUARD', 'VEHICLE'], closingPhase: true, canHaveAttacked: true,
  },
  'Aggravus Spasms': {
    id: 'eb063c01-9a47-5ccb-9c4b-63a34d34a3ea', detachment: 'Paragons of Putrescence', cost: 1, phases: [2],
    keywords: ['DEATH GUARD', 'CHARACTER'], openingPhase: true, chooseEnemy: true,
  },
  'Death’s Heads': {
    id: 'da898295-8fab-5313-828a-199caf31cc9c', detachment: 'Champions of Contagion', cost: 1, phases: [2],
    keywords: ['BIOLOGUS PUTRIFIER'], chooseEnemy: true,
    enemyChoice: { distance: 8, visible: true, exclude: ['VEHICLE'], unengagedSource: true },
  },
  'Avatars of Decay': {
    id: '697159c9-9cd2-53a7-a766-e3eba6b754db', detachment: 'Tallyband Summoners', cost: 1, phases: [2],
    keywords: ['PLAGUE LEGIONS'],
  },
  'Eye of the Swarm': {
    id: '2531b67a-bc48-5894-8eb9-38ef811ce891', detachment: 'Flyblown Host', cost: 1, phases: [2],
    keywords: ['PLAGUE MARINES'], onShootingSelection: true, weaponProfileChanges: { keywords: ['Close-quarters'] },
  },
  'Territorial Infection': {
    id: 'd8078013-8bcc-5523-b3f5-51ff914a73f3', detachment: 'Paragons of Putrescence', cost: 1, phases: [0],
    anyTurn: true, openingPhase: true, keywords: ['DEATH GUARD', 'CHARACTER'],
    objectiveControlBonus: { base: 1, expires: 'next-command' },
  },
  'Blooming Pestilence': {
    id: '0758a24c-5d3e-51b9-b23a-574a4c722402', detachment: 'Death Lord’s Chosen', cost: 1, phases: [0, 1, 2, 3, 4],
    anyTurn: true, openingPhase: true, keywords: ['TERMINATOR'],
  },
  'Plaguesurge': {
    id: 'cd928c8a-22d2-521b-96a4-5b60023a206c', detachment: 'Virulent Vectorium', cost: 2, phases: [0],
    keywords: ['DEATH GUARD', 'WARLORD'],
  },
  'Point-blank Destruction': {
    id: '3b12b861-f1fd-5db1-ab4f-e11a19fdea2f', detachment: 'Fellhammer Siege-host', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES'], engagedSource: true, weaponProfileChanges: { keywords: ['Pistol'], excludesBlast: true },
  },
  'Point-blank Brutality': {
    id: '9b4d9c74-d053-5372-a090-063b225243eb', detachment: 'Tacticus Firestorm Force', cost: 1, phases: [2],
    keywords: ['TACTICUS'], engagedSource: true, onShootingSelection: true,
    weaponProfileChanges: { keywords: ['Close-quarters', 'Ignores Cover'], excludesBlast: true },
  },
  'Forged in Fire': {
    id: 'ff7f5f35-4826-54f3-a919-7c7dd9d3a5a4', detachment: "Forgefather's Seekers", cost: 1, phases: [2],
    keywords: ['ADEPTUS ASTARTES'], engagedSource: true, onShootingSelection: true,
    weaponProfileChanges: { keywords: ['Close-quarters'], removesBlast: true, attackBonus: 1, torrentOnly: true },
  },
  'Point-Blank Purgation': {
    id: 'c2a959a2-d3a0-5b70-b0bd-dfd753e06218', detachment: 'Hallowed Conclave', cost: 1, phases: [2],
    keywords: ['GREY KNIGHTS', 'INFANTRY'], weaponProfileChanges: { keywords: ['Pistol', 'Twin-linked'], names: ['storm bolter'] },
  },
  'Doom Inescapable': {
    id: '1806b4ec-ed03-5abb-8765-25470de66372', detachment: 'Aspect Host', cost: 1, phases: [2],
    keywords: ['AVATAR OF KHAINE'], weaponProfileChanges: {
      names: ['the wailing doom – ranged', 'the wailing doom - ranged', 'the wailing doom', 'wailing doom'], range: 18, damage: 8,
    },
  },
  'Truesilver Channelling': {
    id: '4359d1f9-8dee-53a8-8072-4142d32b3aa0', detachment: 'Brotherhood Strike', cost: 2, phases: [4],
    keywords: ['GREY KNIGHTS', 'INFANTRY'], psychicOnly: true, weaponProfileChanges: { keywords: ['Devastating Wounds'] },
  },
  'Devastating Sorcery': {
    id: '0e887bcd-7a5c-51e0-8334-7da62d531618', detachment: 'Grand Coven', cost: 2, phases: [2],
    keywords: ['THOUSAND SONS', 'PSYKER'], psychicOnly: true, weaponProfileChanges: { rangeBonus: 9 }, reroll: 'hit-and-wound',
  },
  'Combat Debarkation': {
    id: '99bc33b3-83ad-5886-b568-bc99289382ca', detachment: 'Mont’ka', cost: 1, phases: [2],
    keywords: ['T’AU EMPIRE', 'INFANTRY'], disembarked: true, closestTarget: true, reroll: 'wound',
  },
  'Infernal Fusillade': {
    id: 'a3a16085-0ae3-5172-a196-ad942de7481b', detachment: 'Rubricae Phalanx', cost: 1, phases: [2],
    keywords: ['THOUSAND SONS', 'PSYKER'],
    weaponProfileChanges: { keywords: ['Psychic'], names: ['inferno bolt pistol', 'inferno boltgun', 'inferno combi-bolter', 'inferno combi-weapon'] },
  },
  'Execution Order': {
    id: '018c10c7-d4e6-5220-a8af-e21263c49661', detachment: 'Ordo Hereticus, Purgation Force', cost: 2, phases: [0], ownTurn: true,
    keywords: [], keywordGroups: [['ADEPTUS ARBITES'], ['INQUISITORIAL AGENTS'], ['ORDO HERETICUS', 'INFANTRY']],
    expires: 'own-command', chooseEnemy: true, targetKeywords: ['CHARACTER'], grants: { precision: true },
  },
  'Suffering and Sacrifice': {
    id: '0a69d500-8fee-5800-812a-24430564adca', detachment: 'Hallowed Martyrs', cost: 1, phases: [4],
    openingPhase: true, keywords: [],
    keywordGroups: [['ADEPTA SORORITAS', 'INFANTRY'], ['ADEPTA SORORITAS', 'WALKER']],
  },
  'Deceptive Glamour': {
    id: 'c66cbb87-77f1-5034-a0ce-e6893feee725', detachment: 'Changehost of Deceit', cost: 2, phases: [4],
    openingPhase: true, keywords: ['THOUSAND SONS'],
  },
  'Precision Onslaught': {
    id: '5fcd5b55-ec3c-586e-99b3-892a012263ac', detachment: 'Eradication Cohort', cost: 1, phases: [3],
    ownTurn: true, onChargeDeclaration: true, keywords: ['SICARIAN'],
  },
  'Cynosure of Eradication': {
    id: '7012710f-9923-5c0c-bc16-05c726407f74', detachment: 'Canoptek Court', cost: 2, phases: [2, 4],
    openingPhase: true, keywords: [], anyKeyword: ['CRYPTEK', 'CANOPTEK'], modelAnyKeyword: ['CRYPTEK', 'CANOPTEK'],
    whollyInPowerMatrix: true, grants: { devastatingWounds: true },
  },
  'Spreading Madness': {
    id: '23196a40-7b69-5ce9-abe9-75ebcdf506e6', detachment: 'Cursed Legion', cost: 1, phases: [3],
    ownTurn: true, keywords: ['NECRONS'], excludedKeywords: ['MONSTER', 'VEHICLE'], chargeBonusAgainstEngaged: 2,
  },
  'Dominance Protocols': {
    id: 'a096e0d5-69d2-5557-b5d4-69992306646a', detachment: 'Hand of the Dynasty', cost: 1, phases: [0],
    anyTurn: true, keywords: ['IMMORTALS'], objectiveControlBonus: { base: 1, expires: 'next-command' },
  },
  'Potentiality Syphon': {
    id: '295b44dc-27ac-5e8a-9a30-9350bc4c6940', detachment: 'Cryptek Conclave', cost: 1, phases: [0],
    opponentTurn: true, keywords: ['NECRONS'],
  },
  'Endless Servitude': {
    id: 'db173d66-9dd9-5300-90db-b150c88437c8', detachment: 'Starshatter Arsenal', cost: 1, phases: [4],
    ownTurn: true, closingPhase: true, keywords: ['NECRONS'], excludedKeywords: ['MONSTER', 'TITANIC'],
  },
  'Reanimation Crypts': {
    id: '700ce6a1-58f5-54e6-990d-50eebd491cc0', detachment: 'Hypercrypt Legion', cost: 1, phases: [0],
    ownTurn: true, keywords: ['NECRONS', 'WARLORD'],
  },
  'Auto-oracular Retrieval': {
    id: '2f22c2eb-4dd0-5dd8-9474-aed95d829005', detachment: 'Explorator Maniple', cost: 2, phases: [2],
    keywords: ['ADEPTUS MECHANICUS'], disembarked: true, targetAcquisitionObjective: true, woundBonus: true,
  },
  'Pounce on the Prey': {
    id: '8271346c-facb-571a-af34-0708f13f4422', detachment: 'Skysplinter Assault', cost: 1, phases: [1],
    ownTurn: true, keywords: ['DRUKHARI', 'INFANTRY'], afterNormalTransportDisembark: true,
  },
  'Shadows’ Reach': {
    id: 'bd91bfaf-db82-5cd3-961d-73486373c262', detachment: 'Kabalite Agonysts', cost: 1, phases: [2],
    ownTurn: true, keywords: [], anyKeyword: ['BLADES FOR HIRE', 'KABAL'], onShootingCompletion: true, preserveHiddenAfterShooting: true,
  },
  'Suppressed Weapons': {
    id: 'a4d4afae-4f81-5c7d-929f-8f1a39cac5b4', detachment: 'Shadowmark Talon', cost: 1, phases: [2],
    ownTurn: true, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], onShootingCompletion: true, preserveHiddenAfterShooting: true,
  },
  'Final Hour': {
    id: 'c13bafc8-a3cf-5773-b772-86ef52646c1d', detachment: 'Hammer of the Emperor', cost: 1, phases: [0],
    keywords: ['SQUADRON'], excludedKeywords: ['OFFICER'], ownTurn: true, belowHalfStrength: true,
    expires: 'battle-round',
  },
  'Purgation Push': {
    id: '069dad24-781c-57c9-bfb3-ae6bef371ac0', detachment: 'Gravis Linebreaker Force', cost: 1, phases: [2],
    ownTurn: true, keywords: ['GRAVIS'], onShootingCompletion: true,
  },
  'Skyborne Surveillance': {
    id: '2b796bac-9ff9-5a4b-a433-c443ca3c1be3', detachment: 'Darkflight Pursuit', cost: 1, phases: [2],
    keywords: ['RAVENWING', 'FLY'], ownTurn: true, onShootingCompletion: true,
  },
  'Close-range Detection': {
    id: 'd1996b61-2f6f-5038-8ee7-30e369414a4f', detachment: 'Designation Force', cost: 1, phases: [2],
    keywords: [], keywordGroups: [['SCOUT SENTINEL'], ['SCOUT SENTINELS'], ['ASTRA MILITARUM', 'INFANTRY']], ownTurn: true, openingPhase: true,
  },
  'Coordinated Action': {
    id: '7185be74-a6ce-54bb-ab95-14f62d1bc380', detachment: 'Combined Arms', cost: 1, phases: [0, 1, 2, 3, 4],
    keywords: ['REGIMENT'], anyTurn: true, openingPhase: true,
    partner: { keywords: ['SQUADRON'], visible: true, required: true, distance: 6 },
  },
  'Minefield': {
    id: 'c5b59361-f505-560c-84ba-cb6e4431077e', detachment: 'Siege Regiment', cost: 1, phases: [3],
    keywords: ['PLATOON'], opponentTurn: true, openingPhase: true,
  },
  'On My Position': {
    id: 'cb195aca-9064-5b3a-97fb-a05ea9875f83', detachment: 'Bridgehead Strike', cost: 1, phases: [3],
    keywords: ['REGIMENT'], opponentTurn: true, closingPhase: true, engagedSource: true,
  },
  'Sump-smog Screen': {
    id: 'a7fdd5b5-1a41-586a-85b8-a20f63b6d70e', detachment: 'Designation Force', cost: 1, phases: [2],
    keywords: ['ASTRA MILITARUM', 'INFANTRY', 'SMOKE'], anyTurn: true, opponentTurn: true, openingPhase: true,
  },
  'Scramble Field': {
    id: '8bc5a3a6-9715-5342-9e74-c4359bd2a1ae', detachment: 'Recon Element', cost: 1, phases: [1],
    keywords: ['ASTRA MILITARUM', 'INFANTRY'], opponentTurn: true, openingPhase: true,
  },
  'Scrambled Coordinates': {
    id: 'acf6a561-f08d-558c-92b2-090cad0e940f', detachment: 'Deceptors', cost: 1, phases: [1],
    keywords: ['HERETIC ASTARTES'], opponentTurn: true, openingPhase: true,
  },
  'Touch of the Arkifane': {
    id: 'fa8fff35-ccbf-5286-b476-327c5af2e955', detachment: 'Cult of the Arkifane', cost: 1,
    phases: [0, 1, 2, 3, 4, 5], keywords: ['HERETIC ASTARTES'], excludedKeywords: ['DAMNED'],
    anyTurn: true, canHaveAttacked: true,
  },
  'Daemonic Possession': {
    id: '6306dd39-897a-5e71-a8f4-166962f6db54', detachment: 'Soulforged Warpack', cost: 1,
    phases: [0], keywords: ['HERETIC ASTARTES', 'VEHICLE'], excludedKeywords: ['DAEMON'], ownTurn: true,
  },
  'Ruination’s Bounty': {
    id: 'f2a31f7b-9480-53be-8af5-37a1a03bbd11', detachment: 'Devotees of Destruction', cost: 1,
    phases: [2], keywords: [], anyKeyword: ['HAVOCS', 'OBLITERATORS'], onShootingSelection: true,
    grants: { lethalHits: true, sustainedHits: 1 },
  },
  'Diabolic Regeneration': {
    id: '017025c3-eac6-52d0-b257-da8a62dce08a', detachment: 'Creations of Bile', cost: 1, phases: [0],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], excludedKeywords: ['DAMNED'], ownTurn: true,
  },
  'Fleshy Curse': {
    id: 'da317f3e-cdd1-5334-afd5-389ea3a03d9a', detachment: 'Cabal of Chaos', cost: 1, phases: [2],
    keywords: ['HERETIC ASTARTES', 'PSYKER'], openingPhase: true,
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true },
  },
  'Horrific Incursion': {
    id: '3d91293d-0a04-5a20-8b24-2577dc30fa4f', detachment: 'Nightmare Hunt', cost: 1, phases: [1], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], reserveArrival: true, chooseEnemy: true, moraleMark: 'shock-minus-one',
    enemyChoice: { distance: 12, visible: true, exclude: ['MONSTER', 'VEHICLE'] },
  },
  'Warp-twisted Terrors': {
    id: '69b30efc-dcfe-557f-acff-539a9935c05e', detachment: 'Murdertalon Raiders', cost: 1, phases: [1], ownTurn: true,
    keywords: ['WARP TALONS'], chooseEnemy: true, moraleMark: 'shock-minus-one', immediatelyAfterMove: true,
    enemyChoice: { distance: 9, visible: true, exclude: ['MONSTER', 'VEHICLE'] },
  },
  'Sadistic Display': {
    id: '53ec71f0-723b-5884-b6ab-8520d7198105', detachment: 'Nightmare Hunt', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES'], anyTurn: true, canHaveAttacked: true,
    destructionMorale: { destroyed: 'unit', range: 6, excludesVehiclesAndMonsters: true },
  },
  'Bloody Example': {
    id: '6efa1bac-148b-5b12-842d-5748a88470a4', detachment: 'Dread Talons', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES'], anyTurn: true, canHaveAttacked: true, destructionMorale: { destroyed: 'character', range: 12 },
  },
  'Hardened Killers': {
    id: 'dfb81cd7-bb97-58f7-bd4d-63e1b087e487', detachment: 'Huron’s Marauders', cost: 1, phases: [0],
    keywords: ['DAMNED'], ownTurn: true, modes: [{ mode: 'ballisticSkill' }, { mode: 'rapidFireAttacks' }, { mode: 'saveCharacteristic' }],
  },
  'Vengeful Destruction': {
    id: '0fff2b11-7ad4-5730-b983-618e4b0e12e1', detachment: 'Renegade Warband', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES'], anyKeyword: ['INFANTRY', 'MOUNTED'], woundBonus: true,
  },
  'Bringers of Despair': {
    id: '4fe9c6f1-6fdb-57c9-bcae-84bf26b1341d', detachment: 'Veterans of the Long War', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES'], excludedKeywords: ['DAMNED'], anyTurn: true,
  },
  'Endless Ire': {
    id: '97f85589-f78e-5ae5-93ee-f0bc7baeee5b', detachment: 'Veterans of the Long War', cost: 2, phases: [0, 1, 2, 3, 4, 5],
    keywords: ['HERETIC ASTARTES', 'CHARACTER'], excludedKeywords: ['DAMNED'], anyTurn: true, canHaveAttacked: true,
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true },
  },
  'Desperate Pledge': {
    id: '8d467cb1-ea55-568c-84fa-07096c975f64', detachment: 'Soulforged Warpack', cost: 1, phases: [2, 4],
    keywords: ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE'], apBonus: true,
  },
  'Glut of Souls': {
    id: '839fc7c2-ff35-5448-8330-90382ff4ced6', detachment: 'Soulforged Warpack', cost: 1, phases: [4],
    keywords: ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE'], excludedKeywords: ['TITANIC'], anyTurn: true,
  },
  'Chosen for Glory': {
    id: 'd1b97a72-ca2d-5546-b21b-f01af4e77649', detachment: 'Chaos Cult', cost: 1, phases: [2, 4],
    keywords: ['DAMNED'], reroll: 'hit',
  },
  'Crazed Focus': {
    id: 'd82c45c1-ae46-58ce-af88-014452ffcf2a', detachment: 'Chaos Cult', cost: 1, phases: [2],
    keywords: ['DAMNED'], apBonus: true, strengthBonus: 1,
  },
  'Infernal Sacrifice': {
    id: '3a6cd037-e8e0-51dd-9c52-745985e220a0', detachment: 'Chaos Cult', cost: 1, phases: [4],
    keywords: ['DAMNED'], attackBonus: 1, strengthBonus: 1,
  },
  'Specimens For The Spider': {
    id: '9ffe4b33-4478-52e4-b98d-70c9ab4992d2', detachment: 'Creations of Bile', cost: 2, phases: [4],
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], anyTurn: true, targetKeywords: ['CHARACTER'], reroll: 'wound',
  },
  'Delayed Mutations': {
    id: 'f6c4d23f-ab64-5812-9f69-e3121f9cdc08', detachment: 'Creations of Bile', cost: 2, phases: [0], ownTurn: true,
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], excludedKeywords: ['DAMNED'],
  },
  'Black Crusade': {
    id: 'fecc5990-d853-5df2-91a0-2903a47a0b16', detachment: 'Veterans of the Long War', cost: 1, phases: [1], ownTurn: true,
    keywords: ['HERETIC ASTARTES'], anyKeyword: ['INFANTRY', 'MOUNTED'], excludedKeywords: ['DAMNED'],
    mobility: { id: 'fecc5990-d853-5df2-91a0-2903a47a0b16', detachment: 'Veterans of the Long War', keywords: ['HERETIC ASTARTES'],
      phases: [1], advance: 'shoot', retreat: 'shoot', ends: 'turn' },
  },
  'Flexible Command': {
    id: 'ba90aee4-f66e-526e-8778-040dd57e4acb', detachment: 'Combined Arms', cost: 2, phases: [0],
    keywords: ['ASTRA MILITARUM', 'OFFICER'], ownTurn: true,
  },
  'Order the Advance': {
    id: 'f6e00763-c480-5352-8cfb-67e03648f718', detachment: 'Armoured Infantry', cost: 1, phases: [1],
    keywords: ['ASTRA MILITARUM', 'OFFICER'], ownTurn: true, openingPhase: true,
  },
  'Vox-relay': {
    id: '9692f057-ac5c-532f-aae5-84d5288a59a9', detachment: 'Mechanised Assault', cost: 1, phases: [0],
    keywords: ['INFANTRY', 'OFFICER'], ownTurn: true,
  },
  'Over the Top': {
    id: 'cbd0e26d-e812-5fd0-808a-8ab1600a2fcb', detachment: 'Siege Regiment', cost: 2, phases: [0],
    keywords: ['ASTRA MILITARUM', 'INFANTRY', 'OFFICER'], ownTurn: true, openingPhase: true,
  },
  'Callous Sacrifice': {
    id: '19bb1866-5d2b-547f-a051-5e708a21349d', detachment: 'Siege Regiment', cost: 1, phases: [2],
    keywords: ['PLATOON'], ownTurn: true, engagedSource: true,
  },
  'Line of Fire': {
    id: 'f2541c1c-b869-5d92-9d32-3dc4a068ade1', detachment: 'Ordo Hereticus, Purgation Force', cost: 1, phases: [2],
    keywords: [], anyKeyword: ['ADEPTUS ARBITES', 'INQUISITORIAL AGENTS', 'ORDO HERETICUS'], ownTurn: true,
  },
  'Blind Grenades': {
    id: 'a96ed507-87d4-57b4-bb77-96b3d1aea8e8', detachment: 'Veiled Blade Elimination Force', cost: 1, phases: [3],
    keywords: [], keywordGroups: [['AGENTS OF THE IMPERIUM', 'GRENADES'], ['VINDICARE ASSASSIN']],
    opponentTurn: true, onChargeDeclaration: true,
  },
  'Photon Grenades': { id: 'd3400580-1b05-5c46-ba3a-d49c8ce1af02', detachment: 'Kauyon', cost: 1, phases: [3],
    keywords: ['T’AU EMPIRE', 'GRENADES'], opponentTurn: true, onChargeDeclaration: true,
    chargePenalty: { amount: 2, target: 'enemy' } },
  'Grav-inhibitor Field': { id: '00b92da1-4106-5db5-a30b-8cc1e280212e', detachment: 'Retaliation Cadre', cost: 1, phases: [3],
    keywords: ['T’AU EMPIRE', 'BATTLESUIT'], opponentTurn: true, onChargeDeclaration: true },
  'Dread Crusaders': {
    id: '9b199fab-b71b-5f98-aad4-9cfdc4cbdfb4', detachment: 'Vow-sworn Crusaders', cost: 1, phases: [3],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], opponentTurn: true, onChargeDeclaration: true,
  },
  'Rites of Exorcism': {
    id: 'ece2dd26-12c5-5a5d-93c6-8357be5a1252', detachment: 'Ordo Malleus, Daemon Hunters', cost: 1, phases: [2, 4],
    keywords: [], anyKeyword: ['INQUISITOR', 'INQUISITORIAL AGENTS', 'ORDO MALLEUS'],
    chooseEnemy: true, enemyChoice: { distance: 12, visible: true }, targetKeywords: ['DAEMON'], canHaveAttacked: true,
  },
  'Inspirational Battle canticles': {
    id: '37c04bf2-bfb1-5ba7-b44f-b02be8b94619', detachment: 'Chorus of Condemnation', cost: 1, phases: [0],
    keywords: [], keywordGroups: [['ADEPTA SORORITAS', 'INFANTRY', 'FLY'], ['EXORCIST']], anyTurn: true, openingPhase: true,
  },
  'Low Profile': {
    id: '8bca0a8f-ee1a-562e-bd36-f32b3e20af54', detachment: 'Abhuman Auxiliaries', cost: 1, phases: [2],
    ownTurn: true, keywords: ['RATLINGS'], onShootingCompletion: true, preserveHiddenAfterShooting: true,
  },
  'Burst of Speed': {
    id: '20c3a31c-e3ca-50cb-8e2e-d2f50326601f', detachment: 'Armoured Infantry', cost: 1, phases: [1],
    ownTurn: true, keywords: ['ASTRA MILITARUM'], closingPhase: true,
  },
  'Rapid Dispersal': {
    id: 'a6f80ee4-7af4-5168-b5a6-e7297bab3831', detachment: 'Mechanised Assault', cost: 1, phases: [1],
    ownTurn: true, keywords: ['ASTRA MILITARUM', 'INFANTRY'], disembarked: true,
  },
  'Strike from the Shadows': {
    id: '21927cfa-c348-5006-9bb8-7142926c5cbd', detachment: 'Phobos Shock Force', cost: 1, phases: [2, 4],
    keywords: ['PHOBOS'], onShootingSelection: true, onFightSelection: true, hiddenSource: true,
    strengthBonus: 1, grants: { lethalHits: true },
    variants: [{ id: '7d2b72cf-d6b8-516b-928a-47d6d98ed8b3', detachment: 'Phobos Shadow Force' }],
  },
  'A Trophy for the Throne': {
    id: '82796ffc-5e4d-5af8-bae7-158beca1bd4e', detachment: 'Butchers of Khorne', cost: 1, phases: [4],
    keywords: ['TERMINATOR SQUAD'], onFightSelection: true, targetKeywords: ['MONSTER', 'VEHICLE'], woundBonus: true,
  },
  'Horrifying Violence': {
    id: 'e574de77-43d5-54d1-8630-b6ef4e742d38', detachment: 'Possessed Slaughterband', cost: 1, phases: [0],
    opponentTurn: true, keywords: ['WORLD EATERS', 'POSSESSED'], engagedEnemyBattleShockPenalty: 1,
  },
  'Adamantine Terror': {
    id: 'e70fa400-dc1f-5ac3-b69d-723e511dd9f6', detachment: 'Ironclad Champions', cost: 1, phases: [4],
    openingPhase: true, keywords: ['DREADNOUGHT'], engagedEnemyBattleShockPenalty: 1,
  },
  'Might of the machine Spirit': {
    id: 'dd208ff8-d056-5b5f-bdba-ffa61a00661f', detachment: 'Ironstorm Spearhead', cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES', 'VEHICLE'], excludedKeywords: ['DEDICATED TRANSPORT', 'FLY', 'WALKER'],
    ownTurn: true, expires: 'own-command', ignoreBallisticSkillPenalties: true, ignoreMovementPenalties: true,
    ignoreHitRollPenalties: true, ignoreWoundRollPenalties: true,
  },
  'Ancient Fury': {
    id: '0ad0d262-776f-5a93-89be-4dfa3cb41617', detachment: "Medusa's Wrath", cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES', 'DREADNOUGHT'], ownTurn: true, expires: 'own-command',
    objectiveControlBonus: { base: 1, expires: 'own-command' },
  },
  'Slayers of Abominations': {
    id: 'fb47e994-3ed7-5ac3-ba45-0e2a85b51abf', detachment: "Marshal's Household", cost: 1, phases: [4],
    keywords: ['SWORD BRETHREN SQUAD'], onFightSelection: true, targetKeywords: ['MONSTER', 'VEHICLE'], strengthBonus: 2,
  },
  'Instant of Grace': {
    id: '8fc356eb-7a74-5ee2-9d1b-41741b3264c6', detachment: 'Angelic Inheritors', cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], ownTurn: true, expires: 'own-command',
  },
  'Birth of a Saga': {
    id: 'e3cca15d-a9e4-576d-82ed-3970d754bae5', detachment: 'Champions of Fenris', cost: 1, phases: [0],
    keywords: ['ADEPTUS ASTARTES'], excludedKeywords: ['MONSTER', 'VEHICLE'], ownTurn: true, expires: 'own-command',
  },
  'Daemonic Strength': {
    id: '52055d1e-eb49-518e-8967-fbf184582f96', detachment: 'Possessed Slaughterband', cost: 1, phases: [4],
    keywords: ['WORLD EATERS', 'POSSESSED'], onFightSelection: true,
  },
  'Apoplectic Clarity': {
    id: 'bd483e76-c7a8-59df-8f07-b68159bf4f22', detachment: 'Brazen Engines', cost: 1, phases: [2, 4],
    keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], onShootingSelection: true, onFightSelection: true,
    ignoreSkillPenalties: true, ignoreHitRollPenalties: true, ignoreWoundRollPenalties: true,
  },
  'Bloodthirsty Horde': {
    id: '6a39961b-10d8-5df6-9ee1-6e01b7e10ace', detachment: 'Cult of Blood', cost: 1, phases: [4],
    keywords: ['WORLD EATERS'], anyKeyword: ['JAKHALS', 'GOREMONGERS'],
  },
  'Skulls for the Skull Throne!': {
    id: '243c7fb6-db13-5df2-9f5f-aab54e5c529f', detachment: 'Berzerker Warband', cost: 1, phases: [4],
    keywords: ['WORLD EATERS'], canHaveAttacked: true,
  },
};

export function attackBoostStratagem(rule: string): AttackBoostConfig | undefined {
  return Object.hasOwn(attackBoostStratagems, rule) ? attackBoostStratagems[rule as AttackBoostStratagem] : undefined;
}

export const rangedLethalStratagems: Record<RangedLethalStratagem, {
  id: string;
  detachment: string;
  cost: number;
  timing: 'before-selection' | 'on-selection';
  keywords: readonly string[];
  anyKeyword?: readonly string[];
  excludedKeywords?: readonly string[];
  objective?: true;
  order?: true;
  targetWithin?: number;
  targetKeywords?: readonly string[];
}> = {
  'Lethal Dosage': {
    id: 'caa7a9c2-99d7-5266-9749-7df818f31d94',
    detachment: 'Rad-Zone Corps', cost: 1, timing: 'before-selection', keywords: ['ADEPTUS MECHANICUS'],
  },
  'Purging Fire': {
    id: 'e975fd3b-74c4-5b0e-adcc-68072ddc14c8',
    detachment: 'Grizzled Company', cost: 1, timing: 'before-selection', keywords: ['ASTRA MILITARUM'], order: true, objective: true,
  },
  'Close-range Shoot-out': {
    id: '95911dda-615c-50b3-9c9e-d9d87dba72ab',
    detachment: 'Outlander Claw', cost: 1, timing: 'on-selection', keywords: ['GENESTEALER CULTS'],
    anyKeyword: ['MOUNTED', 'VEHICLE'], targetWithin: 18,
  },
  'Skirling Magicks': {
    id: '0d2b9b7f-4445-5c1c-ad65-b93895bc0636',
    detachment: 'Lords of the Warp', cost: 1, timing: 'on-selection', keywords: ['LEGIONES DAEMONICA', 'CHARACTER', 'TZEENTCH'],
    excludedKeywords: ['MONSTER'],
  },
  'Headhunter Doctrine': {
    id: 'e621e518-7a17-555e-a6ad-62a708768fdf',
    detachment: 'Ironstorm Spearhead', cost: 1, timing: 'on-selection', keywords: ['ADEPTUS ASTARTES', 'VEHICLE'],
    excludedKeywords: ['DEDICATED TRANSPORT', 'FLY', 'WALKER'], targetKeywords: ['MONSTER', 'VEHICLE'],
  },
  'No Shot Wasted': {
    id: '27270455-e885-5ef4-9a4b-11b7745a2883',
    detachment: 'Farseekers', cost: 1, timing: 'on-selection', keywords: ['HERNKYN'],
  },
};
