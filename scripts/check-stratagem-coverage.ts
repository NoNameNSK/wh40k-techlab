import { z } from 'zod';
import { attackBoostStratagems, hasBuiltInStratagem, normalizeDetachmentName, normalizeKeyword, postShotStratagems, rangedLethalStratagems,
  attackDefenceStratagems, chargeMortalStratagems, commandHealingStratagems, fallBackInterruptionStratagems, objectiveStratagems, reactiveMovementStratagems,
  paidCloseDeepStrikeStratagems, registeredReserveExitStratagems, shootingReactionStratagem, transhumanSwiftness, endFightMoveRules,
  dutyIsNeverDone, gauntletAggressiveDisembarkationId } from '@techlab/protocol';
import { fillCoreStratagems } from '../apps/server/core-stratagems.ts';
import { gdcCore, gdcFaction, gdcManifest } from '../apps/server/gdc-files.ts';

const localized = z.object({ en: z.string().trim().min(1) });
const ruleText = z.object({ en: z.string().trim() });
const cardSchema = z.object({ id: z.string().optional(), name: localized, detachment: z.string().nullish(),
  cost: z.number().nullish(), phase: z.array(z.string()).nullish(), turn: z.string().nullish(), source: z.string().nullish(),
  when: ruleText.nullish(), target: ruleText.nullish(), effect: ruleText.nullish(), restrictions: ruleText.nullish() });
const catalogueSchema = z.object({
  source: z.string().optional(),
  detachments: z.array(z.object({ name: localized })).default([]),
  stratagems: z.array(cardSchema).default([]),
});
type Card = z.infer<typeof cardSchema>;

const evidence: Record<string, Record<string, string>> = {
  space_marines: { 'Vengeful Animus': 'tests/attack-stratagems.test.ts: Vengeful Animus' },
  core: {
    'Command Re-roll': 'tests/rules.spec.ts: Advance Command Re-roll; Weapon Hazardous',
    'Epic Challenge': 'tests/epic-challenge.test.ts',
    'Insane Bravery': 'tests/insane-bravery.test.ts',
    Explosives: 'tests/rules.spec.ts: A Worthy Skull',
    'Crushing Impact': 'tests/rules.spec.ts: free independent Crushing Impact',
    'Rapid Ingress': 'tests/rules.spec.ts: Rapid Ingress pays CP',
    'Fire Overwatch': 'tests/rules.spec.ts: Tarantula Sentry Battery',
    Smokescreen: 'tests/rules.spec.ts: free Smokescreen',
    'Heroic Intervention': 'tests/combat.spec.ts: Heroic Intervention charges',
    Counteroffensive: 'tests/rules.spec.ts: Destroyer of Futures',
  },
  tyranids: {
    'Adrenal Surge': 'tests/invasion-fleet.test.ts',
    'Rapid Regeneration': 'tests/invasion-fleet.test.ts',
    'Death Frenzy': 'tests/invasion-fleet.test.ts',
    Overrun: 'tests/invasion-fleet.test.ts',
    'Predatory Imperative': 'tests/invasion-fleet.test.ts',
    'Endless Swarm': 'tests/invasion-fleet.test.ts',
    'Secure Biomass': 'tests/invasion-fleet.test.ts',
    'Ablative Carapace': 'tests/invasion-fleet.test.ts',
    Tyrannoformed: 'tests/invasion-fleet.test.ts',
    'Synaptic Channelling': 'tests/invasion-fleet.test.ts',
    'Reinforced Hive Node': 'tests/invasion-fleet.test.ts',
    'Override Instincts': 'tests/invasion-fleet.test.ts',
    'Irresistible Will': 'tests/invasion-fleet.test.ts',
    'The Smothering Shadow': 'tests/invasion-fleet.test.ts',
    'Invisible Hunter': 'tests/retreat-below.test.ts',
    'Assassin Beasts': 'tests/epic-challenge.test.ts',
    'Seeded Broods': 'tests/retreat-below.test.ts',
    'Unseen Lurkers': 'tests/invasion-fleet.test.ts',
    'Surprise Assault': 'tests/invasion-fleet.test.ts: Vanguard Surprise Assault',
    'Hypersensory Scillia': 'tests/retreat-below.test.ts',
    'Teeming Masses': 'tests/invasion-fleet.test.ts',
    'Swarming Masses': 'tests/invasion-fleet.test.ts',
    'Preservation Imperative': 'tests/invasion-fleet.test.ts',
    'Bounding Advance': 'tests/invasion-fleet.test.ts',
    'Unending Waves': 'tests/invasion-fleet.test.ts',
    'Swarm-guided Salvoes': 'tests/invasion-fleet.test.ts',
    'Rampaging Monstrosities': 'tests/detachment-attacks.test.ts',
    'Savage Roar': 'tests/invasion-fleet.test.ts',
    'Subdermal Cysts': 'tests/attack-stratagems.test.ts',
    'Untrammelled Ferocity': 'tests/invasion-fleet.test.ts',
    'Corrosive Viscera': 'tests/rules.spec.ts: Corrosive Viscera adjusts the pending Deadly Demise',
    'Synaptic Goading': 'tests/invasion-fleet.test.ts',
    'Lesser Prey': 'tests/detachment-attacks.test.ts',
    'Catalytic Biofortification': 'tests/invasion-fleet.test.ts',
    'Tanglestrike Rounds': 'tests/invasion-fleet.test.ts',
    'Imperative Dominance': 'tests/invasion-fleet.test.ts',
    'Rapacious Hunger': 'tests/invasion-fleet.test.ts',
    'Reclaim Biomass': 'tests/invasion-fleet.test.ts',
    'Broodguard Impulse': 'tests/invasion-fleet.test.ts',
    'Alien Physiology': 'tests/invasion-fleet.test.ts',
    'Parasitic Payload': 'tests/invasion-fleet.test.ts',
    'Synaptic Micronodes': 'tests/invasion-fleet.test.ts',
    'Counterpredation': 'tests/invasion-fleet.test.ts',
    'Hypersensory Adaptations': 'tests/invasion-fleet.test.ts',
    'Scanner Gheist': 'tests/retreat-below.test.ts',
    'Retreat Below': 'tests/retreat-below.test.ts',
    'Adaptive Optimisation': 'tests/retreat-below.test.ts',
    'Enfilading Emergence': 'tests/retreat-below.test.ts',
    'Swarming Assault': 'tests/retreat-below.test.ts',
    'Replenishing Swarms': 'tests/retreat-below.test.ts',
    'Tunnel Network': 'tests/retreat-below.test.ts',
  },
  emperors_children: {
    'Martial Perfection': 'tests/invasion-fleet.test.ts',
    'Unshakeable Opponents': 'tests/invasion-fleet.test.ts',
    'Unbound Arrogance': 'tests/invasion-fleet.test.ts',
    'Protection of the Dark Prince': 'tests/invasion-fleet.test.ts',
    'Embrace the Pain': 'tests/invasion-fleet.test.ts',
    'Armour of Abhorrence': 'tests/invasion-fleet.test.ts',
    'Delight in Agony': 'tests/invasion-fleet.test.ts',
    'Warp Plunge': 'tests/retreat-below.test.ts',
    'Psychedelic Soulflame': 'tests/detachment-attacks.test.ts',
    'Agonised Cacophony': 'tests/invasion-fleet.test.ts',
    'Absolute Sensory Overload': 'tests/invasion-fleet.test.ts',
    'Possessive Mania': 'tests/invasion-fleet.test.ts',
    'Honour Is for Fools': 'tests/epic-challenge.test.ts',
  },
  adeptasororitas: { 'Sanctified Immolation': 'tests/rules.spec.ts: Deadly Demise' },
  deathguard: { 'Putrid Detonation': 'tests/rules.spec.ts: Deadly Demise' },
  necrons: { 'Disharmonisation Cascade': 'tests/rules.spec.ts: Deadly Demise' },
  imperialknights: { 'Vow of Retribution': 'tests/detachment-attacks.test.ts', 'Noble Sacrifice': 'tests/rules.spec.ts: Deadly Demise' },
};

const deadlyDemiseBrowser = new Set(['Sanctified Immolation', 'Putrid Detonation', 'Disharmonisation Cascade', 'Noble Sacrifice', 'Vengeful Animus']);

const verifiedUi = new Set([
  'Retreat Below', 'Adaptive Optimisation', 'Enfilading Emergence', 'Swarming Assault', 'Replenishing Swarms', 'Tunnel Network',
  'Epic Challenge', 'Secure Biomass', 'Ablative Carapace', 'Adrenal Surge', 'Tyrannoformed', 'Synaptic Channelling', 'Reinforced Hive Node',
  'Override Instincts', 'Irresistible Will', 'The Smothering Shadow', 'Invisible Hunter', 'Assassin Beasts', 'Seeded Broods',
  'Unseen Lurkers', 'Surprise Assault', 'Hypersensory Scillia',
  'Teeming Masses', 'Swarming Masses', 'Preservation Imperative', 'Bounding Advance', 'Unending Waves',
  'Swarm-guided Salvoes', 'Savage Roar', 'Subdermal Cysts', 'Untrammelled Ferocity', 'Corrosive Viscera',
  'Synaptic Goading', 'Catalytic Biofortification', 'Tanglestrike Rounds', 'Imperative Dominance',
  'Rapacious Hunger', 'Reclaim Biomass', 'Broodguard Impulse',
  'Alien Physiology', 'Parasitic Payload', 'Synaptic Micronodes', 'Counterpredation', 'Hypersensory Adaptations', 'Scanner Gheist',
  'Delight in Agony', 'Warp Plunge', 'Agonised Cacophony', 'Absolute Sensory Overload', 'Possessive Mania', 'Honour Is for Fools',
]);

const testedAttackCardIds = new Set([
  ...Object.values(rangedLethalStratagems), ...Object.values(postShotStratagems), ...Object.values(attackDefenceStratagems).flatMap(card => [card, ...(card.variants ?? [])]),
  ...Object.values(attackBoostStratagems).flatMap(card => [card, ...(card.variants ?? [])]),
].map(card => card.id));

const shootingReactionBrowserIds = new Set<string>(['Catalytic Stimulus', 'We Are Vengeance', 'Battle Instincts', 'Rage-fuelled Response',
  'Impetuosity', 'Reactive Reposition', 'Enfolding Nightmare', 'Goaded to Fury', 'Unrelenting Advance', 'Berzerker’s Wrath', 'Fury Unleashed', 'Burning Vengeance',
  'Evasive Repositioning', 'Stirred to Action', 'Devout Fanaticism', 'Reavers’ Reaction', 'To the Favoured the Spoils', 'Goaded Beast']
  .map(rule => shootingReactionStratagem(rule)!.id));
const verifiedNativeCardIds = new Set([
  '72096899-0105-5af7-af6a-295a3db09e42', // Vengeance of the Machine Cult
  'a89cd102-47b4-5153-917e-b5d78be4a821', // Helm Conditioning
  'e8b4f877-a50c-5165-9dd3-79a653f25df2', // Spiteful Demise, Lords of Dread
  'e960f886-2860-5595-8a9e-e8fcbca14a09', // Avenge the Masters!
  '43183616-83ae-5182-85f5-2f1a57e82e0b', // Pterrorshades
  'f17e0cd4-693a-5ce6-9c42-2f0ff33d65b3', // Dark Sacrifice
  'adf293b6-0e5c-5f82-91e2-6a3ec35f4058', // Crushed Like Vermin
  'dd253b19-9d76-5d48-9f90-5404bc3614be', // Animalistic Rage
  '01eb1d93-4823-5b73-abed-911b2dd24e4c', // Synergistic Empowerment
  'a885c645-ea98-5a63-ac1e-b1f4745a9edb', // Unnatural Aggression
  '0ad80d6e-6fe9-5321-945b-7a041bd25838', // No Escape
  'a461e787-ed57-5692-a78f-9c5691c5d283', // Selfless Service
  '4faaf7c3-53dd-5c04-8f04-0b791428fa75', // Indomitable Guardians
  'a3433a26-d111-5eed-906c-a452fd225aea', // Swift as the Eagle, Guardians of the Throne
  '896f4809-f95d-56b6-96f5-2d2e6f3d63f1', // Golden Light of the Moiraides
  'c596974f-51fd-592f-93ff-637c23e7a701', // Gilded Champion
  '2a5ffa9d-9e7e-59f6-8bf1-fb6eebdb925e', // Pinpoint Counter-offensive
  'bc085bca-5aaf-5a84-932f-29782ae4f2e7', // Join the Hunt
  'f29d95b8-3174-5ff1-bcf0-b54e88658fbf', // Fail-safe Detonator
  '7abc8715-25ee-594f-90cf-78caa31d0412', // EMP Grenades
  '9364c511-9b2b-5239-907f-4c64bf7cafd7', // Combat Embarkation
  'e568a301-e260-5db0-8900-23e9676946c8', // Unwavering Phalanx
  'f5746c3f-d615-52dc-ab8b-01b18b36367d', // Arcane Focus
  'f0aab781-2c7a-5f24-b13d-3cf6a1ccbb60', // Gift of Change
  '37a3a55f-363a-5619-975f-7133f08af933', // Deranged Ferocity
  'fd111bd9-3acc-5937-bbcc-c8f5c494d896', // Blessed Transmutations
  'cd170d57-cc72-56a8-9e65-76a24d4cf804', // Warpflame Gargoyles
  '8b94121f-f054-50b2-b98e-4f8fda9e8d7e', // Hyperphasic Recall
  '53f83d54-b38f-5dd5-8b9f-3204ffd1c274', // Protocol of the Eternal Revenant
  '0877ae89-1b7a-5b45-bf40-184d59533277', // Plague of Woes
  '7a02757f-d2f8-5766-9af0-fbff44f6232a', // Spiteful Demise
  '025a2306-b48f-5e93-a124-a15d863c7bc3', // Fool’s Flight
  'e0451747-9f93-5a64-8440-b24e9d32331d', // Carnival of Excess
  '810d5f80-dc70-51af-8212-7ef0abd09053', // From Beyond the Veil
  'cdf62d20-7c6c-5f84-82c9-b96bd85790fa', // Vengeance for the Martyr!
  '0887d3d2-f423-5476-901d-5c79e2706b45', // In the Shadow of Iron
  'c790d9e0-6f4e-577c-9eff-7d3e55c63b19', // Regimental Reinforcements
  'cc6f461a-c3de-574b-922a-91d61164d555', // Evasive Vanguard
  'b862dc56-43d8-57b9-9c8a-f24e7017e474', // Along Shadowed Trails
  '5a0de83a-94e3-5d6e-a0d2-4bd9502f5b2f', // The Path of Anguish
  '16330360-a23e-52ef-b2c4-1ad3a9be9ea9', // Lying in Wait
  '277d7a48-a0b1-5a09-bcf4-bd49b2012111', // The Downtrodden Rise
  'b4b94258-d5f0-548d-8b1a-40dde0c63b41', // New Horizons
  'de418991-8050-5b78-ba0c-f4c1cf829a7b', // Opportunistic Escalation
  '40f5aad5-85e7-5f64-aabb-90deb561613a', // Outflanking Armour
  'da2d1ad8-261c-5e11-bd6b-0319c839dec6', // Staged Death
  'ab97f05b-0454-59e3-9eb0-379ae22553ec', // Bloody Dance
  'ed448520-61ca-510a-bfbf-388d6d1e35b7', // Vengeful Sorrow
  'b3e08569-a616-5bda-aaa8-6a59cca0b009', // Skyborne Sanctuary, Warhost
  'b2e1b831-d7c5-5fe9-9b18-87429c25e58e', // Skyborne Sanctuary, Aspect Host
  '7ef3309a-1ca7-5929-804a-616eb3018af5', // Exit the Stage, Fateful Performance
  'b2dab3d2-8eaf-5ba7-869c-55ce66106565', // Keep It Runnin’
  'b7560bdd-b842-549f-9924-fd0b8d0d2af2', // Flyin’ Headbutt
  'b623087d-14ba-5384-8fbf-32a409847992', // Goaded Into Action
  '3774a5d3-b29f-5595-818a-d23d0e926ee4', // Infested War Zone
  '541c59c8-2557-5fc6-89cf-0c5d3a819718', // A Challenge Met
  'd8cb07f1-0125-57f2-aa72-35031ea13503', // Enemies Without Number
  '96efabd7-72db-583f-9314-07371137409c', // Postmortality
  '0974dceb-354b-5fc3-bdd8-36fe9064108a', // Sustained by Agony
  'f64b33db-b506-5040-9344-9a1e9e6d19cf', // Ecstatic Slaughter
  '63aed25e-4164-5018-a848-5010c745b582', // On to the Next
  '60257362-45fc-5f58-b0e7-e7bacb329382', // Cut Down the Weak
  attackDefenceStratagems['Reactive Disembarkation'].id,
  shootingReactionStratagem('Vengeful Surge')!.id,
  shootingReactionStratagem('Momentum Feedback')!.id,
  shootingReactionStratagem('Insanity’s Ire')!.id,
  attackBoostStratagems['Heightened Jealousy'].id,
  attackBoostStratagems['Diabolic Majesty'].id,
  attackBoostStratagems['Devoted Duellists'].id,
  attackDefenceStratagems['Beautiful Death'].id,
  attackBoostStratagems['Refusal to be Outdone'].id,
  'dca63860-e0ef-5282-bfd6-12e0fe0b6a60', // Shield of Faith
  attackBoostStratagems['Light of the Emperor'].id,
  '51f52e1f-6fa2-56a5-a468-6dc4a66a226c', // Divine Intervention
  attackBoostStratagems['Devastating Reprise'].id,
  attackBoostStratagems['Righteous Blows'].id,
  attackBoostStratagems['Rites of Fire'].id,
  shootingReactionStratagem('Blazing Ire')!.id,
  attackBoostStratagems['Carry Forth the Faithful'].id,
  attackBoostStratagems['Unflinching Determination'].id,
  attackBoostStratagems['Inspirational Battle canticles'].id,
  registeredReserveExitStratagems['Angelic Descent'].id,
  'e65ba6e0-f11e-59e2-9553-eaaef8dcd81c', // Ensnaring Trap
  attackDefenceStratagems['Displacer Field'].id,
  attackDefenceStratagems['Selfless Bodyguard'].id,
  '5590ca83-8e00-5789-9a7c-48efde7eb607', // Ordo Xenos Adaptive Tactics
  attackBoostStratagems['Rites of Exorcism'].id,
  dutyIsNeverDone.id,
  transhumanSwiftness.id,
  ...endFightMoveRules.flatMap(rule => 'stratagem' in rule ? [rule.stratagem.id] : []),
  attackBoostStratagems['Slayers of Abominations'].id,
  attackBoostStratagems['Doctrinal Flexibility'].id,
  attackBoostStratagems['Dread Crusaders'].id,
  attackBoostStratagems['Blind Grenades'].id,
  registeredReserveExitStratagems['Rapid Tactical Relocation'].id,
  'b72f9e66-a0a8-548a-94ca-2082c9035d13', // Veiled Blade Prime Target
  attackBoostStratagems['Line of Fire'].id,
  attackBoostStratagems['Emperor’s Will'].id,
  attackDefenceStratagems['Orbital Oversight'].id,
  attackDefenceStratagems['Stalwart Protector'].id,
  attackBoostStratagems['Sump-smog Screen'].id,
  attackBoostStratagems['Scramble Field'].id,
  attackBoostStratagems['Scrambled Coordinates'].id,
  attackBoostStratagems['Daemonic Possession'].id,
  attackBoostStratagems['Touch of the Arkifane'].id,
  attackBoostStratagems['Ruination’s Bounty'].id,
  attackDefenceStratagems['Undying Hatred'].variants!.find(card => card.detachment === 'Devotees of Destruction')!.id,
  'adb137c6-599d-5ec9-8b28-277f41e9c9e4', // Detonator
  attackBoostStratagems['Diabolic Regeneration'].id,
  attackBoostStratagems['Fleshy Curse'].id,
  attackBoostStratagems['Horrific Incursion'].id,
  attackBoostStratagems['Warp-twisted Terrors'].id,
  attackBoostStratagems['Sadistic Display'].id,
  attackBoostStratagems['Bloody Example'].id,
  attackBoostStratagems['Hardened Killers'].id,
  attackBoostStratagems['Vengeful Destruction'].id,
  attackBoostStratagems['Bringers of Despair'].id,
  attackBoostStratagems['Endless Ire'].id,
  attackBoostStratagems['Desperate Pledge'].id,
  attackBoostStratagems['Glut of Souls'].id,
  attackBoostStratagems['Chosen for Glory'].id,
  attackBoostStratagems['Crazed Focus'].id,
  attackBoostStratagems['Infernal Sacrifice'].id,
  '759c4a49-8d62-5392-b1c4-630ca11c25f3', // Merciless Pursuit
  'f95d48fb-8bc4-5a99-a6b4-438559df0f50', // Eye of the Gods
  attackBoostStratagems['Specimens For The Spider'].id,
  attackDefenceStratagems['Brutal Attrition'].id,
  attackDefenceStratagems['Selfless Demise'].id,
  attackDefenceStratagems['Mortal Thralls'].id,
  attackBoostStratagems['Delayed Mutations'].id,
  attackBoostStratagems['Black Crusade'].id,
  attackBoostStratagems['Eye of the Swarm'].id,
  attackBoostStratagems['Territorial Infection'].id,
  attackBoostStratagems['Blooming Pestilence'].id,
  attackBoostStratagems['Plaguesurge'].id,
  attackBoostStratagems['Stinking Mire'].id,
  attackBoostStratagems['Nauseating Paroxysms'].id,
  attackBoostStratagems['Gnawing Hunger'].id,
  attackBoostStratagems['Avatars of Decay'].id,
  attackBoostStratagems['Shock and Horror'].id,
  attackBoostStratagems['Death’s Heads'].id,
  attackBoostStratagems['Aggravus Spasms'].id,
  attackBoostStratagems['Bloodrust Deluge'].id,
  attackBoostStratagems['Overwhelming Generosity'].id,
  attackBoostStratagems['Simultaneous Contamination'].id,
  attackDefenceStratagems['Shambling Wall'].id,
  attackDefenceStratagems['Grip of the Walking Pox'].id,
  attackBoostStratagems['Blighted Land'].id,
  attackBoostStratagems['All Is Rot'].id,
  attackBoostStratagems['Mobile Vector'].id,
  '60518aaa-8a9f-5620-b81a-870bd7d9655c', // Smeared With Filth
  'a04f96d4-8df2-5145-876f-e74b689c0b82', // Persistent Pests
  attackBoostStratagems['Order the Advance'].id,
  attackBoostStratagems['Vox-relay'].id,
  attackBoostStratagems['Over the Top'].id,
  attackBoostStratagems['Callous Sacrifice'].id,
  '8f518594-4a9a-58ee-aa22-c5d418f00170', // Reinforcements!
  attackBoostStratagems['Coordinated Action'].id,
  attackBoostStratagems['Minefield'].id,
  attackBoostStratagems['On My Position'].id,
  '711e8166-a38a-5c56-97a4-168e5558853b', // Inspired Command
  '5fcd0f5a-e471-5eb7-a505-c56984b9b556', // Snap To It
  '9ef83424-c2e8-5255-91b4-7c6fadc00c13', // Drawn to the Slaughter
  '785da88f-b262-5bbb-8e69-699e98fcc306', // Daemontide
  '5314ca30-a1cb-5849-9bec-cefa045b6b82', // Bloody Vengeance
  'a15eb1e2-f3d0-5f9e-a14a-2517bfcd3848', // Endless Pursuit of Violence
  'f738bea0-e412-5cdf-837a-bbdb47bbfceb', // Aggressive Disembarkation
  gauntletAggressiveDisembarkationId,
  '21bab921-4064-5532-827f-9cdd7f0d77d9', // Brazen Idol
  '57acd8db-11ed-5a45-8e66-4fcce82d34ce', // Daemonic Fury
  '90a05d7c-b995-56d9-a415-2fc75ea26518', // Blessing of Burning Blood
  '28c1f8cd-4545-5561-9d2d-58deccba91eb', // A Worthy Skull
  '0d8d6f2c-97d8-5814-924f-aeb9754422d2', // Summoned by Slaughter
  'caf19b29-f1e4-5e06-93a6-c22328c56813', // Hasty Extraction
  '2699d79b-20fe-5468-a917-182d3df3b0d6', // Move Out
]);
const additionalAttackBrowserIds = new Set([
  objectiveStratagems['In Sacrifice, Victory'].id,
  objectiveStratagems['Mortis Snares'].id,
  postShotStratagems['Death Begets Vengeance'].id,
  attackBoostStratagems['Adamantine Terror'].id,
  attackBoostStratagems['Might of the machine Spirit'].id,
  attackBoostStratagems['Ancient Fury'].id,
  attackBoostStratagems['Instant of Grace'].id,
  attackBoostStratagems['Birth of a Saga'].id,
  attackBoostStratagems['Skyborne Surveillance'].id,
  attackBoostStratagems['Purgation Push'].id,
  attackBoostStratagems['Point-blank Brutality'].id,
  attackBoostStratagems['Forged in Fire'].id,
  attackBoostStratagems['No Barrier to Retribution'].id,
  attackBoostStratagems['Knights of Iron'].id,
  attackBoostStratagems['Upstoppable Advance'].id,
  attackBoostStratagems['Flawless Riders'].id,
  attackBoostStratagems['Fenrisian Ferocity'].id,
  attackBoostStratagems['Establish Supremacy'].id,
  attackDefenceStratagems['Stand to the End'].id,
  attackBoostStratagems['Augmented Targeting'].id,
  attackBoostStratagems['Suppressed Weapons'].id,
  attackBoostStratagems['Strike from the Shadows'].id,
  ...attackBoostStratagems['Strike from the Shadows'].variants!.map(variant => variant.id),
  registeredReserveExitStratagems['Site-To-Site Teleportation'].id,
  attackBoostStratagems['Blazing Earth'].id,
  objectiveStratagems['Storm and Secure'].id,
  attackBoostStratagems['Measured Strategist'].id,
  attackBoostStratagems['Tactical Mastery'].id,
  attackBoostStratagems['Adaptive Tactics'].id,
  attackBoostStratagems['Ultramarian Adaptivity'].id,
  attackBoostStratagems['Adaptive Strategy'].id,
  attackBoostStratagems['Feint and Thrust'].id,
  attackBoostStratagems['Wrath and Ruin'].id,
  attackBoostStratagems["Grimnar's Command"].id,
  attackBoostStratagems["Lion's Will"].id,
  attackBoostStratagems['Unyielding Might'].id,
  attackBoostStratagems['For the Emperor!'].id,
  'b8149e46-62be-5ba3-b46a-862a34c077e1',
  attackDefenceStratagems['A Worthy Death'].id,
  attackDefenceStratagems['Duty in Death'].id,
  postShotStratagems['Hail of Vengeance'].id,
  postShotStratagems['Power of the Machine Spirit'].id,
  attackBoostStratagems['Sudden Onslaught'].id,
  registeredReserveExitStratagems['Tactical withdrawal'].id,
  registeredReserveExitStratagems['Unto the Burning Skies'].id,
  objectiveStratagems['Stand Unyielding'].id,
  registeredReserveExitStratagems['Into Darkness'].id,
  registeredReserveExitStratagems['Gunship Extraction'].id,
  registeredReserveExitStratagems['Blackstar Extraction'].id,
  registeredReserveExitStratagems['Withdraw and Regroup'].id,
  registeredReserveExitStratagems['Co-ordinated Strike'].id,
  attackBoostStratagems['Priority Strike'].id,
  attackBoostStratagems['Murderous Fusillade'].id,
  attackDefenceStratagems['Tactical Foresight'].id,
  attackDefenceStratagems['Hurtling Targets'].id,
  attackDefenceStratagems['Umbral Evasion'].id,
  attackDefenceStratagems['Evasive Manoeuvers'].id,
  attackDefenceStratagems['Tactical Dreadnought Fortitude'].id,
  attackDefenceStratagems['Heroic Resolve'].id,
  attackBoostStratagems['Courage and Honour!'].id,
  attackBoostStratagems['Might of angels'].id,
  attackBoostStratagems['Unbridled Feroicity'].id,
  attackBoostStratagems['Run Them Through!'].id,
  attackBoostStratagems['HunTR’s Mark'].id,
  attackBoostStratagems['Distillers of Fear'].id,
  attackBoostStratagems['Ruthless Killers'].id,
  attackBoostStratagems['Superior Craftsmanship'].id,
  attackBoostStratagems['Unstoppable Force'].id,
  attackBoostStratagems['Trophy Hunter'].id,
  attackBoostStratagems['Moment of Glory'].id,
  attackBoostStratagems['Warpcharged Engines'].id,
  attackBoostStratagems['Preternatural Rapidity'].id,
  attackBoostStratagems['Chant of Electrotraction'].id,
  attackBoostStratagems['Lash of Guilt'].id,
  attackBoostStratagems['Seize the Prize'].id,
  attackBoostStratagems['Reavers’ Flurry'].id,
  attackBoostStratagems['Font of Filth'].id,
  attackBoostStratagems['Transcendent Celerity'].id,
  attackBoostStratagems['Ensorcelled Infusion'].id,
  attackDefenceStratagems['Shroud Protocols'].id,
  attackDefenceStratagems['Psychic Shield'].id,
  attackDefenceStratagems['Deadly Deceivers'].id,
  attackDefenceStratagems['Unholy Fortitude'].id,
  attackDefenceStratagems['Sheathed In Brass'].id,
  attackDefenceStratagems['Grotesque Fortitude'].id,
  attackBoostStratagems['Mortarion’s Teachings'].id,
  attackBoostStratagems['Unlimited Endurance'].id,
  attackBoostStratagems['Unceasing Onslaught'].id,
  attackBoostStratagems['Rabid Infusion'].id,
  attackBoostStratagems['Ceaseless Onslaught'].id,
  attackBoostStratagems['Full-Throttle Assault'].id,
  attackBoostStratagems['Aggressive Impulse'].id,
  attackBoostStratagems['Blades of Asuryan'].id,
  attackBoostStratagems['Point-blank Destruction'].id,
  attackBoostStratagems['Point-Blank Purgation'].id,
  attackBoostStratagems['Doom Inescapable'].id,
  attackBoostStratagems['Devastating Sorcery'].id,
  attackBoostStratagems['Truesilver Channelling'].id,
  attackBoostStratagems['Combat Debarkation'].id,
  attackBoostStratagems['Dynamic Breakthrough'].id,
  attackBoostStratagems['Infernal Fusillade'].id,
  attackBoostStratagems['Execution Order'].id,
  attackBoostStratagems.Murkshadows.id,
  attackBoostStratagems['Suffering and Sacrifice'].id,
  attackBoostStratagems['Chronosorcerous Bleed'].id,
  attackBoostStratagems['Deceptive Glamour'].id,
  attackDefenceStratagems['Fractal Disjunction'].id,
  attackBoostStratagems['Guided Retreat'].id,
  attackBoostStratagems['Eradication Protocols'].id,
  attackBoostStratagems['Neural Overload'].id,
  attackBoostStratagems['Precision Onslaught'].id,
  attackBoostStratagems['Cynosure of Eradication'].id,
  attackBoostStratagems['Chronoshift'].id,
  attackBoostStratagems['Omnilocked Strafing'].id,
  attackBoostStratagems['Mobile Lethality'].id,
  attackDefenceStratagems['Countertemporal Shift'].id,
  attackDefenceStratagems['Evasive Protocols'].id,
  attackDefenceStratagems['Subsurface Quantumweave'].id,
  attackBoostStratagems['Spreading Madness'].id,
  attackBoostStratagems['Dominance Protocols'].id,
  attackBoostStratagems['Potentiality Syphon'].id,
  attackBoostStratagems['Reanimation Crypts'].id,
  attackBoostStratagems['Auto-oracular Retrieval'].id,
  attackBoostStratagems['Endless Servitude'].id,
  attackDefenceStratagems['Fateful Role'].id,
  attackDefenceStratagems['Duty Unto Death'].id,
  attackBoostStratagems['Urgent Metamorphosis'].id,
  attackBoostStratagems['Pounce on the Prey'].id,
  attackBoostStratagems['Shadows’ Reach'].id,
  attackBoostStratagems['Sculpting the Stage'].id,
  attackBoostStratagems['A Trophy for the Throne'].id,
  attackBoostStratagems['Horrifying Violence'].id,
  attackBoostStratagems['Daemonic Strength'].id,
  attackBoostStratagems['Apoplectic Clarity'].id,
  attackBoostStratagems['Bloodthirsty Horde'].id,
  attackBoostStratagems['Skulls for the Skull Throne!'].id,
  attackBoostStratagems['Warp Stalkers'].id,
  attackBoostStratagems['Trail of Destruction'].id,
  attackDefenceStratagems['Wrath Beyond Reason'].id,
  attackDefenceStratagems['Thick-skulled Obdurance'].id,
  attackBoostStratagems['Final Hour'].id,
  attackBoostStratagems['Close-range Detection'].id,
  attackDefenceStratagems['Acrobatic Display'].variants!.find(card => card.detachment === 'Exhibition of Slaughter')!.id,
  '0d6b82c0-0efb-570c-9f4c-dee8e5072163',
  ...Object.values(reactiveMovementStratagems).map(card => card.id),
  ...shootingReactionBrowserIds,
  ...Object.values(commandHealingStratagems).map(card => card.id),
  ...Object.values(fallBackInterruptionStratagems).map(card => card.id),
]);

const dependencies: Record<string, string> = {
  '4ac040ec-6497-50a4-a045-5bba6af7039c': 'track-character-after-resolving-malefic-surge',
  '50929b6a-b98a-5fd9-82c2-0dbe8e71e1cd': 'verify-objective-wholly-within-hexwarp-thrallband-flow-of-magic',
  '5444efe0-de68-5a56-9ba7-982a07c49c70': 'verify-unit-wholly-within-hallowed-ground',
  'a29e7664-d8f6-5b8a-a403-d9413e1a1b55': 'query-gate-warden-lance-defensive-line',
  'ad0ea8e7-b772-5874-b03d-38cf2e4fdfd2': 'query-gate-warden-lance-defensive-line',
  'fb9c7358-b2e3-5e67-8264-500845e03fcc': 'query-hexwarp-thrallband-flow-of-magic',
  'd47c8669-3842-59db-9c0b-a9c47501fc38': 'query-pantheon-of-woe-unravelling-unit',
  'fb298aa5-dd35-5a2e-b4c6-a0e2a2ce456e': 'carry-selected-model-through-standalone-mortal-allocation',
  '840cff96-7af1-59ae-94d3-c1da83815d41': 'query-kabalite-cartel-contract-target',
  'f50743a0-e49a-548f-ab85-60d406e34845': 'query-gate-warden-lance-defensive-line',
  '9bb9fbff-26bb-502e-81f7-13f6649e2913': 'verify-model-membership-in-hallowed-ground',
  'bdab2361-fa56-55fe-800f-03f723353f86': 'verify-unit-membership-in-flow-of-magic-and-resolve-target-after-shot',
  '00eda189-7d70-584e-8e39-7654b88a32ce': 'query-slaaneshs-chosen-favoured-champions',
  'eb0a2556-e172-59de-ab32-55cb6890184a': 'query-pantheon-of-woe-unravelling-attacker',
  'bb3830ff-59df-52ac-aa7f-dd0946fb107c': 'allow-optional-aspect-shrine-token-spend-with-stratagem',
  'a8465871-9e0d-55c7-84fb-a4cfa340eef4': 'query-unit-wholly-in-hexwarp-thrallband-flow-of-magic',
};

function cardKey(faction: string, card: Card) {
  return [faction, normalizeDetachmentName(card.detachment ?? ''), normalizeKeyword(card.name.en)].join(':');
}

function entry(faction: string, card: Card, source: string) {
  const name = card.name.en;
  const attackBrowser = card.id !== undefined && testedAttackCardIds.has(card.id);
  const reserveBrowser = !!card.id && Object.values(registeredReserveExitStratagems).some(rule => rule.id === card.id);
  const objectiveBrowser = !!card.id && Object.values(objectiveStratagems).some(rule => rule.id === card.id);
  const reactiveBrowser = !!card.id && Object.values(reactiveMovementStratagems).some(rule => rule.id === card.id);
  const shootingReactionBrowser = !!card.id && shootingReactionBrowserIds.has(card.id);
  const commandHealingBrowser = !!card.id && Object.values(commandHealingStratagems).some(rule => rule.id === card.id);
  const fallBackInterruptionBrowser = !!card.id && Object.values(fallBackInterruptionStratagems).some(rule => rule.id === card.id);
  const chargeMortalBrowser = !!card.id && Object.values(chargeMortalStratagems).some(rule => rule.id === card.id);
  const closeStrikeBrowser = !!card.id && Object.values(paidCloseDeepStrikeStratagems).some(rule =>
    rule.id === card.id || 'variant' in rule && rule.variant.id === card.id);
  const extraBrowser = reactiveBrowser || shootingReactionBrowser || commandHealingBrowser || fallBackInterruptionBrowser || closeStrikeBrowser ||
    card.id === '0d6b82c0-0efb-570c-9f4c-dee8e5072163';
  const sharedBrowser = attackBrowser || reserveBrowser || objectiveBrowser || extraBrowser ||
    deadlyDemiseBrowser.has(name) && !!evidence[faction]?.[name];
  const nativeBrowser = !!card.id && verifiedNativeCardIds.has(card.id);
  const specificBrowser = chargeMortalBrowser || nativeBrowser || card.id === '4290abb4-8c5a-5746-bb1d-0f776ee92e5c' ||
    card.id === '49e44c8b-72ea-5027-a2f9-1191d9261671' || card.id === '85824870-5cda-54f3-8dc8-055f94000e18' ||
    card.id === '6b9a903d-43a0-539a-a244-8861394d612b' || card.id === 'b739f23e-4f8f-5f9e-a7f1-260f31f709a8' ||
    card.id === '03a43e6c-85b1-598b-8e79-a066c46b3172' || card.id === '22df6fef-42f7-5732-9583-4e4dcd4bbb69' ||
    !!card.id && additionalAttackBrowserIds.has(card.id) ||
    name === 'Binding Shadow' && reserveBrowser || name === 'Sanctified Immolation' && deadlyDemiseBrowser.has(name);
  const verifiedBy = reserveBrowser ? 'tests/retreat-below.test.ts' :
    attackBrowser || objectiveBrowser || extraBrowser || chargeMortalBrowser || nativeBrowser || card.id === '4290abb4-8c5a-5746-bb1d-0f776ee92e5c'
      ? 'tests/attack-stratagems.test.ts' : evidence[faction]?.[name];
  const builtIn = hasBuiltInStratagem(name, card.detachment ?? undefined);
  const dependency = card.id !== undefined && dependencies[card.id] || null;
  const status = verifiedBy ? 'verified-mechanic' : dependency ? 'awaiting-engine-dependency' : builtIn ? 'built-in-needs-audit' : 'manual-needs-audit';
  const gap = sharedBrowser || specificBrowser ? 'audit-rule-variants' : verifiedBy ? 'audit-rule-variants-and-browser-flow' : dependency ??
    (builtIn ? 'prove-target-window-effect-and-ui' :
      'audit-existing-effect-then-connect-native-window-target-effect-and-ui');
  return { key: cardKey(faction, card), faction, detachment: card.detachment ?? null, id: card.id ?? null, name, source,
    cost: card.cost ?? null, phases: card.phase ?? [], turn: card.turn ?? null, window: card.when?.en || null,
    targets: card.target?.en || null, effect: card.effect?.en || null, restrictions: card.restrictions?.en || null,
    status, engine: verifiedBy ? 'tested-scenarios' : builtIn ? 'registered-native' : 'manual-payment',
    ui: specificBrowser ? 'native-controls-browser-tested' : sharedBrowser ? 'native-controls-shared-browser-tested' : verifiedUi.has(name) ? 'native-controls-browser-unverified' :
      builtIn || verifiedBy ? 'native-controls-audit-required' : 'generic-army-panel',
    gap, dependency, verification: { engine: verifiedBy ?? null, browser: sharedBrowser || specificBrowser ? 'tests/attack-stratagems.spec.ts' : null } };
}

const manifest = await gdcManifest();
const source = (id: string) => 'https://github.com/game-datacards/datasources/blob/' + manifest.commit + '/11th/gdc/' + id + '.json';
const core = catalogueSchema.parse(await gdcCore());
const entries = fillCoreStratagems(core.stratagems.map(card => ({ name: card.name.en, url: '' })))
  .map(card => {
    const published = core.stratagems.find(item => item.name.en === card.name);
    const localizedText = (value?: string) => value ? { en: value } : undefined;
    return entry('core', { ...published, name: { en: card.name }, cost: published?.cost ?? card.cost,
      phase: published?.phase ?? card.phases, turn: published?.turn ?? card.turn,
      when: published?.when ?? localizedText(card.when), target: published?.target ?? localizedText(card.target),
      effect: published?.effect ?? localizedText(card.effect), restrictions: published?.restrictions ?? localizedText(card.restrictions),
    }, published ? source('core') : card.url);
  });
const keys = new Set<string>();
const excluded = { legends: 0, unknownDetachment: 0, duplicate: 0 };
for (const { id } of manifest.files.filter(file => file.id !== 'core')) {
  const catalogue = catalogueSchema.parse(await gdcFaction(id));
  if (/legend/i.test(catalogue.source ?? '')) { excluded.legends += catalogue.stratagems.length; continue; }
  const detachments = new Set(catalogue.detachments.map(card => normalizeDetachmentName(card.name.en)));
  for (const card of catalogue.stratagems) {
    if (/legend/i.test(card.source ?? '')) { excluded.legends++; continue; }
    if (card.detachment && !detachments.has(normalizeDetachmentName(card.detachment))) { excluded.unknownDetachment++; continue; }
    const key = cardKey(id, card);
    if (keys.has(key)) { excluded.duplicate++; continue; }
    keys.add(key);
    entries.push(entry(id, card, source(id)));
  }
}
const totals = entries.reduce<Record<string, number>>((counts, row) => {
  counts[row.status] = (counts[row.status] ?? 0) + 1;
  return counts;
}, {});
const faction = process.argv.find(arg => arg.startsWith('--faction='))?.split('=')[1];
const detachment = process.argv.find(arg => arg.startsWith('--detachment='))?.split('=')[1];
const status = process.argv.find(arg => arg.startsWith('--status='))?.split('=')[1];
const queue = entries.filter(row => (!faction || faction === row.faction) &&
  (!detachment || normalizeDetachmentName(detachment) === normalizeDetachmentName(row.detachment ?? '')) &&
  (!status || status === row.status));
const previousTotal = 1213;
console.log(JSON.stringify({ catalogue: manifest.commit, total: entries.length, previousTotal, delta: entries.length - previousTotal,
  excluded, totals, ...(process.argv.includes('--all') || faction || detachment || status ? { entries: queue } : {}) }, null, 2));
