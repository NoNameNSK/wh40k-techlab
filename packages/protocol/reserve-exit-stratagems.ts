type ReserveExitCard = {
  id: string;
  detachment: string;
  otherDetachment?: string;
  cost: 1 | 2;
  keywords: readonly (readonly string[])[];
  excluded?: readonly string[];
  enemyDistance?: 'engagement' | 'horizontal-3';
  engagementExemption?: string;
  edge?: { limit: number; wholly: boolean; combinedEdges?: true };
  pair?: { keyword: string; otherKeyword?: string; exclude?: true };
  restore?: 'guardians' | 'non-character';
  deepStrikeRequired?: true;
  temporaryDeepStrikeKeyword?: string;
  nextMovementRequired?: true;
  window?: 'own-command-end' | 'enemy-reinforcement' | 'enemy-fall-back';
};

export const registeredReserveExitStratagems = {
  'The Realm of Chaos': { id: '9522b230-17e6-5c9a-89ec-d6ab5776d09a', detachment: 'Daemonic Incursion', cost: 1,
    keywords: [['LEGIONES DAEMONICA']], pair: { keyword: 'LEGIONES DAEMONICA' }, nextMovementRequired: true },
  'Delirium Unmade': { id: '9c9bbf19-eae7-5a74-a248-23b99116271e', detachment: 'Scintillating Legion', cost: 1,
    keywords: [['LEGIONES DAEMONICA', 'TZEENTCH']], enemyDistance: 'engagement', pair: { keyword: 'TZEENTCH' } },
  'Clandestine Reposition': { id: '2f90989b-5631-5941-9fd1-a1079787e9e5', detachment: 'Cohort Acquisitus', cost: 1,
    keywords: [['INFILTRATORS'], ['PTERAXII']], enemyDistance: 'engagement' },
  'Mobile Exploitation': { id: '03cf8551-bcc1-5553-a46c-ba8e3e50b02f', detachment: 'Mercenary Oathband', cost: 1,
    keywords: [['HERNKYN']], enemyDistance: 'engagement', pair: { keyword: 'HERNKYN' } },
  'Instinctive Hunters': { id: '7404de4f-335a-509c-8d1d-2d9986123752', detachment: 'Da Big Hunt', cost: 1,
    keywords: [['BEAST SNAGGA']], enemyDistance: 'engagement', edge: { limit: 6, wholly: false } },
  'Redirected Strike': { id: '91ad35e4-e9ca-568a-85d4-5ec19cd4e955', detachment: 'Augurium Task Force', cost: 1,
    keywords: [['GREY KNIGHTS', 'PSYKER']], deepStrikeRequired: true, enemyDistance: 'engagement', window: 'own-command-end' },
  'Mirage of Echoes': { id: '721f123f-838a-5c9f-8515-aa9c871c2d72', detachment: 'Augurium Task Force', cost: 1,
    keywords: [['GREY KNIGHTS', 'PSYKER']], deepStrikeRequired: true, enemyDistance: 'engagement', window: 'enemy-reinforcement' },
  'Duty Unending': { id: '0a330054-47ac-52ff-a83c-b9fd57b9d349', detachment: 'Brotherhood Strike', cost: 1,
    keywords: [['GREY KNIGHTS']], deepStrikeRequired: true, enemyDistance: 'engagement', window: 'enemy-fall-back' },
  'Angelic Descent': { id: '1b5496ac-0324-5af1-8ba3-e2893564766c', detachment: 'Army of Faith', cost: 1,
    keywords: [['ADEPTA SORORITAS', 'JUMP PACK']], enemyDistance: 'engagement' },
  'Rapid Tactical Relocation': { id: 'b2bbba8b-faa7-5d57-b2e4-9a212d8762e5', detachment: 'Ordo Xenos, Alien Hunters', cost: 1,
    keywords: [['INQUISITOR'], ['DEATHWATCH', 'INFANTRY']], enemyDistance: 'engagement', nextMovementRequired: true },
  'Site-To-Site Teleportation': { id: 'b664ce50-07bf-54f7-8668-b902f4078f2a', detachment: 'Black Spear Task Force', cost: 1,
    keywords: [['ADEPTUS ASTARTES', 'INFANTRY']], enemyDistance: 'engagement', temporaryDeepStrikeKeyword: 'KILL TEAM' },
  'Unto the Burning Skies': { id: '5d8ce413-bf81-565f-9982-c352f60265fd', detachment: 'Angelic Inheritors', cost: 1,
    keywords: [['ADEPTUS ASTARTES', 'JUMP PACK'], ['THE SANGUINOR']], enemyDistance: 'engagement', engagementExemption: 'THE SANGUINOR' },
  'Tactical withdrawal': { id: '9663be4b-b5b9-5f1f-9aa1-95a03ccc71d0', detachment: 'Phobos Shadow Force', cost: 1,
    keywords: [['PHOBOS'], ['SCOUT SQUAD']], enemyDistance: 'engagement' },
  'Into Darkness': { id: 'a3529a27-6e68-5494-aac4-e8a42aa522fc', detachment: 'Shadowmark Talon', cost: 1,
    keywords: [['ADEPTUS ASTARTES', 'INFANTRY']], enemyDistance: 'engagement' },
  'Gunship Extraction': { id: '5f92a486-01c8-5a03-89e2-9d65f53becbc', detachment: 'Terminator Storm Force', cost: 1,
    keywords: [['ADEPTUS ASTARTES', 'TERMINATOR']], enemyDistance: 'engagement' },
  'Blackstar Extraction': { id: '71a0403d-568b-52d9-b398-ceb887b523c9', detachment: 'Deathwatch Support', cost: 1,
    keywords: [['KILL TEAM']], enemyDistance: 'engagement' },
  'Withdraw and Regroup': { id: '9e2297d1-18cd-5f7b-895e-b5796438996f', detachment: 'Spearpoint Task Force', cost: 1,
    keywords: [['ADEPTUS ASTARTES', 'MOUNTED'], ['ADEPTUS ASTARTES', 'SPEEDER']], enemyDistance: 'engagement' },
  'Co-ordinated Strike': { id: '3af5e368-7951-5310-99bc-09c82dd57979', detachment: 'Saga of the Beastslayer', cost: 1,
    keywords: [['BLOOD CLAWS'], ['THUNDERWOLF CAVALRY'], ['WULFEN']], enemyDistance: 'engagement', edge: { limit: 9, wholly: false } },
  'Dark Apparitions': { id: '931bd7e1-a60f-5e4c-a5c1-192178feda19', detachment: 'Carnival of Excess', cost: 2,
    keywords: [['DAEMONETTES']], enemyDistance: 'engagement' },
  'Programmed Withdrawal': { id: '0362be3d-062f-5cfd-822e-5faa02a0945c', detachment: 'Skitarii Hunter Cohort', cost: 1,
    keywords: [['SICARIAN'], ['SKITARII', 'INFANTRY'], ['SKITARII', 'MOUNTED']], pair: { keyword: 'SICARIAN' } },
  'Exit the Stage': { id: '2c14f06d-ef23-5ba2-9c70-8fc062b3339c', detachment: 'Ghosts of the Webway', cost: 1,
    otherDetachment: 'Fateful Performance', keywords: [['HARLEQUINS']], enemyDistance: 'engagement' },
  'Skyward Lunge': { id: '50458d5a-18e3-58f5-88e9-f5f762b031b0', detachment: 'Serpent’s Brood', cost: 1,
    keywords: [['HARLEQUINS', 'VEHICLE'], ['HARLEQUINS', 'MOUNTED']], enemyDistance: 'engagement' },
  'Cost of Victory': { id: '4df058ed-dedc-5dbb-bac6-3e4dc0ae6867', detachment: 'Guardian Battlehost', cost: 1,
    keywords: [['GUARDIANS']], enemyDistance: 'engagement', restore: 'guardians' },
  'Withdraw and Reinforce': { id: '6fe958eb-da2e-537f-aac7-b457b0a51eac', detachment: 'Eldritch Raiders', cost: 1,
    keywords: [['ANHRATHE']], enemyDistance: 'engagement', restore: 'non-character' },
  'Webway Tunnel': { id: '6856676c-bee7-57f2-9d7b-8870d48afd32', detachment: 'Warhost', cost: 1,
    keywords: [['ASURYANI', 'INFANTRY']], enemyDistance: 'engagement', edge: { limit: 9, wholly: true } },
  'Scouting Outriders': { id: '08d1ec06-04f2-5f35-8e68-b3c53512f2ba', detachment: 'Recon Element', cost: 1,
    keywords: [['ASTRA MILITARUM', 'MOUNTED'], ['ASTRA MILITARUM', 'WALKER']], enemyDistance: 'engagement', edge: { limit: 10, wholly: true } },
  'Encircling Surge': { id: '3de8f0df-a755-5a07-b3ba-5aa55367baea', detachment: 'Huron’s Marauders', cost: 1,
    keywords: [['HERETIC ASTARTES']], excluded: ['MONSTER', 'VEHICLE'], enemyDistance: 'engagement', edge: { limit: 6, wholly: false } },
  'Binding Shadow': { id: '08c37eec-68ae-5198-b5b8-48f234e30464', detachment: 'Shadow Legion', cost: 1,
    keywords: [['SHADOW LEGION', 'HERETIC ASTARTES'], ['SHADOW LEGION', 'LEGIONES DAEMONICA']],
    enemyDistance: 'engagement', pair: { keyword: 'HERETIC ASTARTES', otherKeyword: 'LEGIONES DAEMONICA' } },
  'Encircling Pack': { id: 'a8e34b92-338a-56ff-9cc0-22e25d6c9b6e', detachment: 'Houndpack Lance', cost: 1,
    keywords: [['WAR DOG']], enemyDistance: 'engagement', edge: { limit: 12, wholly: true } },
  'Outflanking Strike': { id: '309d27df-ad67-5017-a31c-834751a6ca6f', detachment: 'Rapid Evisceration', cost: 1,
    keywords: [['EMPEROR’S CHILDREN', 'TRANSPORT']], pair: { keyword: 'DEDICATED TRANSPORT' }, edge: { limit: 9, wholly: true } },
  'Cruel Raiders': { id: '9097240d-0d81-58da-8236-de2cf2e6a9c4', detachment: 'Mercurial Host', cost: 1,
    keywords: [['EMPEROR’S CHILDREN']], enemyDistance: 'horizontal-3', edge: { limit: 9, wholly: true } },
  'Expeditious Exit': { id: '24b1a428-e7ea-5db4-970f-27956f4ee64c', detachment: 'Brotherhood Strike', cost: 2,
    keywords: [['GREY KNIGHTS', 'PSYKER', 'INFANTRY']], deepStrikeRequired: true },
  'Encircling the Prey': { id: '787145ea-89f0-56ad-bedd-7ab1bd2d9d7a', detachment: 'Outlander Claw', cost: 1,
    keywords: [['GENESTEALER CULTS', 'MOUNTED'], ['GENESTEALER CULTS', 'VEHICLE']], enemyDistance: 'engagement', edge: { limit: 9, wholly: true, combinedEdges: true } },
  'Resistance Tunnels': { id: '0df137a4-470d-5339-b4ea-fd1316b13ae5', detachment: 'Final Day', cost: 1,
    keywords: [['GENESTEALER CULTS'], ['TYRANIDS']], enemyDistance: 'engagement' },
  'Return to the Shadows': { id: 'e1f95c74-5feb-5963-b101-77a06e70e245', detachment: 'Host of Ascension', cost: 1,
    keywords: [['GENESTEALER CULTS', 'INFANTRY']], enemyDistance: 'engagement' },
  'Flanking Manoeuvres': { id: '0f3693be-81cf-545b-9a95-f27e80a8eab2', detachment: 'Freeblade Company', cost: 1,
    keywords: [['ARMIGER']], enemyDistance: 'engagement', edge: { limit: 9, wholly: false } },
  'Wall of Mirrors': { id: '2b4d2e28-dd3e-5b61-ac04-e23f2fe48201', detachment: 'Kauyon', cost: 1,
    keywords: [['STEALTH'], ['GHOSTKEEL'], ['COMMANDER SHADOWSUN']] },
  'Glimmershift Portal': { id: '08f58480-c6ac-5c98-adb7-767c3f7d653a', detachment: 'Changehost of Deceit', cost: 1,
    keywords: [['SCINTILLATING LEGIONS']], enemyDistance: 'horizontal-3', pair: { keyword: 'MONSTER', exclude: true } },
  'Hidden Accessways': { id: 'e37e6c6b-963a-5933-8c13-4385911be997', detachment: 'Dêlve Assault Shift', cost: 1,
    keywords: [['CTHONIAN BESERKS'], ['HEARTHKYN WARRIORS'], ['HERNKYN YAEGIRS']], enemyDistance: 'engagement' },
  'Murder-Call': { id: '58dd46dc-19ae-577e-b11e-fca00667d32f', detachment: 'Khorne Daemonkin', cost: 1,
    keywords: [['BLOOD LEGIONS']], enemyDistance: 'engagement' },
} satisfies Record<string, ReserveExitCard>;

export type RegisteredReserveExitStratagem = keyof typeof registeredReserveExitStratagems;
export const registeredReserveExitStratagemNames = Object.keys(registeredReserveExitStratagems) as RegisteredReserveExitStratagem[];

export function reserveExitCard(rule: string): ReserveExitCard | undefined {
  return Object.hasOwn(registeredReserveExitStratagems, rule) ? registeredReserveExitStratagems[rule as RegisteredReserveExitStratagem] : undefined;
}
