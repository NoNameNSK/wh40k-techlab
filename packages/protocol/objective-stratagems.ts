type ObjectiveStratagemCard = {
  id: string;
  detachment: string;
  phase?: 0 | 1 | 2;
  keywordGroups: readonly (readonly string[])[];
  opening?: true;
  closing?: true;
  modelTarget?: true;
  destroyed?: 'current-control' | 'prior-phase-control';
  priorUnitControl?: true;
  noEnemyInRange?: true;
  anyTurn?: true;
  order?: 'Duty and Honour!';
  embarked?: { keywords: readonly string[]; requireUnshaken?: true };
  excluded?: readonly string[];
  minimumControl?: 5;
  markerEffect?: 'corrupted' | 'warded' | 'mutated';
  snare?: true;
  visibleMarker?: { distance?: number; visibilityNotRequired?: true; excludeAcquisition?: true };
  opponentTurn?: true;
};

export const objectiveStratagems = {
  'Corrupting Taint': { id: '4ac040ec-6497-50a4-a045-5bba6af7039c', detachment: 'Infernal Lance', phase: 0,
    keywordGroups: [['CHAOS KNIGHTS', 'CHARACTER']] },
  'Arcane Venting': { id: 'ac38b079-84e2-5049-820d-e94a90a07537', detachment: 'Sekhetar Cohort', phase: 1,
    closing: true, keywordGroups: [['SEKHETAR ROBOTS']] },
  'Warding Hex': { id: '50929b6a-b98a-5fd9-82c2-0dbe8e71e1cd', detachment: 'Hexwarp Thrallband', phase: 0,
    anyTurn: true, keywordGroups: [['THOUSAND SONS', 'PSYKER']] },
  'Marker Beacon': { id: '57058f2e-5100-55f3-8d52-020ce444af9f', detachment: 'Advanced Acquisition Cadre', phase: 1,
    closing: true, keywordGroups: [['PATHFINDER TEAM'], ['STEALTH BATTLESUITS']] },
  'Victory Before Death': { id: 'becbae63-b3f6-53f0-b30e-5491ca4449d4', detachment: 'Grav-Assault Force',
    anyTurn: true, keywordGroups: [['GRAV-ASSAULT']], destroyed: 'current-control', noEnemyInRange: true },
  'Impenetrable Bastion': { id: '0cdb2712-51a1-5d1e-9638-2a27a4da2e06', detachment: 'Emperor’s Chosen',
    phase: 1, closing: true, keywordGroups: [['ADEPTUS CUSTODES']], excluded: ['MONSTER', 'VEHICLE'] },
  'Solar Pulse': { id: '05958ce3-37ae-5d7b-b68f-1ea63900fee8', detachment: 'Canoptek Court', phase: 2, opening: true,
    keywordGroups: [['CRYPTEK']], modelTarget: true, visibleMarker: { distance: 18, visibilityNotRequired: true } },
  'Extinction Order': { id: '6bd01140-db02-573f-9e95-0500d70e16c5', detachment: 'Rad-Zone Corps', phase: 0,
    keywordGroups: [['TECH-PRIEST']], modelTarget: true, visibleMarker: { distance: 24, visibilityNotRequired: true } },
  'Infoslave Skull': { id: '9a7c3ecb-135f-554d-bcaf-b635d7c7f430', detachment: 'Explorator Maniple', phase: 0,
    keywordGroups: [['TECH-PRIEST']], modelTarget: true, visibleMarker: { distance: 24, visibilityNotRequired: true, excludeAcquisition: true } },
  'Auto-divinatory Targeting': { id: 'ae2c9d8a-d0f2-5394-90ac-144934876ece', detachment: 'Cohort Cybernetica', phase: 0,
    keywordGroups: [['LEGIO CYBERNETICA'], ['ADEPTUS MECHANICUS', 'VEHICLE']], visibleMarker: { visibilityNotRequired: true } },
  'Signal Pox': { id: '22882755-842d-5443-b9ad-024d21ec405f', detachment: 'Death Lord’s Chosen', phase: 0,
    keywordGroups: [['LORD OF VIRULENCE']], modelTarget: true, visibleMarker: { distance: 30 } },
  'Eyestinger Storm': { id: '52cf2721-0ccd-5f88-81f6-f9ae9d46a94d', detachment: 'Mortarion’s Hammer', phase: 0,
    keywordGroups: [['DEATH GUARD', 'VEHICLE']], opponentTurn: true, visibleMarker: {} },
  'Captivating Performance': { id: '7dc88dbe-7247-579a-9e77-8ab093b02721', detachment: 'Twilight Flickers', phase: 1,
    keywordGroups: [['TROUPE']], closing: true },
  'Dubious Restraint': { id: 'a0feb08a-588b-587d-84d7-f677aa108162', detachment: 'Taktikal Brigade', phase: 1,
    keywordGroups: [['BOYZ'], ['KOMMANDOS'], ['STORMBOYZ']], opening: true, closing: true },
  'Mortis Snares': { id: '261d05e0-befe-5301-9f73-1ffcfa95a92e', detachment: 'Phobos Shadow Force', phase: 1,
    keywordGroups: [['PHOBOS'], ['SCOUT SQUAD']], closing: true, snare: true },
  'Will of the Conqueror': { id: '67b709ee-a1f7-5fc8-a373-560628694a49', detachment: 'Hand of the Dynasty', phase: 1,
    keywordGroups: [['IMMORTALS'], ['NECRON WARRIORS']], closing: true },
  'Stand Unyielding': { id: '2de35863-bc8e-56fa-9165-1b18f13de163', detachment: 'Gravis Siege Force', phase: 1,
    keywordGroups: [['GRAVIS']], closing: true },
  'Storm and Secure': { id: '5c201e51-0820-5750-8c5f-67e1d71b7416', detachment: 'Gauntlet Task Force', phase: 1,
    keywordGroups: [['ADEPTUS ASTARTES', 'TRANSPORT']], closing: true, embarked: { keywords: ['ADEPTUS ASTARTES', 'BATTLELINE'] } },
  'In Sacrifice, Victory': { id: '922d2b8b-ad96-54aa-8928-f4f12a968920', detachment: 'Wrath of the Rock', anyTurn: true,
    keywordGroups: [['DEATHWING'], ['RAVENWING']], destroyed: 'prior-phase-control', priorUnitControl: true, noEnemyInRange: true },
  'Hero’s Tread': { id: 'cfdd8a4e-c08a-5525-bf4b-91ec0e77e366', detachment: 'Questoris Companions', phase: 0,
    keywordGroups: [['IMPERIAL KNIGHTS', 'TITANIC']], closing: true, modelTarget: true, minimumControl: 5 },
  'Spirit Token': { id: '199d21a4-b9ac-5220-ab13-9bcb8c024f75', detachment: 'Spirit Conclave', phase: 1,
    keywordGroups: [['WRAITHBLADES'], ['WRAITHGUARD']], opening: true },
  'Renegade Claim': { id: 'b739f23e-4f8f-5f9e-a7f1-260f31f709a8', detachment: 'Renegade Warband', phase: 1,
    keywordGroups: [['HERETIC ASTARTES']] },
  'Warp-Tainted': { id: '9d3ecab3-daab-59e3-a22e-48d6cd6d9108', detachment: 'Warpstrike Champions', phase: 1,
    keywordGroups: [['HERETIC ASTARTES', 'TERMINATOR'], ['OBLITERATORS'], ['MUTILATORS']] },
  'No Retreat!': { id: 'f083c475-5eb1-5182-ac41-01a848ecb9b8', detachment: 'Grizzled Company', phase: 0,
    keywordGroups: [['ASTRA MILITARUM']], order: 'Duty and Honour!' },
  'Advance and Claim': { id: '16aa0991-5af1-5231-a16f-bbef059fff0d', detachment: 'Rapid Evisceration', phase: 0,
    keywordGroups: [['EMPEROR’S CHILDREN', 'TRANSPORT']], embarked: { keywords: ['TORMENTORS'], requireUnshaken: true } },
  'Desecration of Worlds': { id: 'd222be7c-5e5f-5ca8-a5ac-76bba18f807c', detachment: 'Grand Coven', phase: 0,
    keywordGroups: [['THOUSAND SONS', 'PSYKER']] },
  'Mutate Landscape': { id: '492fdadb-d5fa-5ded-9c43-59a8448d4ae4', detachment: 'Warpforged Cabal', phase: 0,
    keywordGroups: [['THOUSAND SONS', 'PSYKER']], markerEffect: 'mutated' },
  'Final Redemption': { id: '03a43e6c-85b1-598b-8e79-a066c46b3172', detachment: 'Penitent Host',
    anyTurn: true, keywordGroups: [['PENITENT']], destroyed: 'current-control' },
  'Cached Acquisition': { id: '03783d4f-03da-58e8-9efa-88ada405e714', detachment: 'Explorator Maniple',
    anyTurn: true, keywordGroups: [['ADEPTUS MECHANICUS']], destroyed: 'current-control' },
  'Pall of Dread': { id: '6f16be63-c009-5d9c-83f8-dc3c3a44a273', detachment: 'Devoted of Ynnead',
    anyTurn: true, keywordGroups: [['YNNARI']], destroyed: 'prior-phase-control' },
  'Blood Offering': { id: '546d2e83-6191-562e-8af1-47418ba0b14b', detachment: 'Berzerker Warband',
    anyTurn: true, keywordGroups: [['WORLD EATERS']], destroyed: 'prior-phase-control' },
  'Claimed for the Dark Gods': { id: '012f3988-2875-5f1c-9ab2-383a45c5e426', detachment: 'Lords of Dread', phase: 0,
    keywordGroups: [['CHAOS KNIGHTS', 'CHARACTER']], opening: true, minimumControl: 5 },
  'Corrupt Realspace': { id: 'fd85a76c-9615-540d-b818-0601cdbb5aa0', detachment: 'Daemonic Incursion', phase: 0,
    keywordGroups: [['LEGIONES DAEMONICA']], opening: true, anyTurn: true, markerEffect: 'corrupted' },
  'Ritual of Warding': { id: '75f4eea8-c0a4-5057-9bfb-533ebed9d5dc', detachment: 'Ordo Malleus, Daemon Hunters', phase: 0,
    keywordGroups: [['INQUISITOR'], ['INQUISITORIAL AGENTS'], ['ORDO MALLEUS']], opening: true, anyTurn: true, markerEffect: 'warded' },
} as const satisfies Record<string, ObjectiveStratagemCard>;

export type ObjectiveStratagem = keyof typeof objectiveStratagems;
export const objectiveStratagemNames = Object.keys(objectiveStratagems) as ObjectiveStratagem[];

export function objectiveStratagemCard(rule: ObjectiveStratagem): ObjectiveStratagemCard {
  return objectiveStratagems[rule];
}
