import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../data/gdc-11th/', import.meta.url);
const output = new URL('../playtest/ability-coverage/', import.meta.url);
const read = (base, file) => JSON.parse(readFileSync(new URL(file, base), 'utf8'));
const manifest = read(source, 'manifest.json');
const factions = manifest.files.map(({ id }) => ({
  file: id,
  ...read(source, manifest.commit + '/' + id + '.json'),
}));
const known = new Map();
const emptyEvidence = { code: [], ui: [], tests: [] };
const evidence = (status, code, ui, tests) => ({ status, evidence: { code, ui, tests } });
const implemented = {
  'Surprise Assault': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Enraged Behemoths': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/attack-dice.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Questing Tendrils': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Vanguard Prime': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/main.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']),
  Mindhunger: evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/deployment.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Hyper-adaptations': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/invasion-fleet.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Leader-beasts': evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'],
    ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Higher Imperatives': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/singular-purpose.tsx'], ['tests/warrior-bioform.test.ts', 'tests/proximity-reactions.spec.ts']),
  'Feed the Swarm': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx'], ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Synaptic Imperatives': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx', 'apps/web/model-datasheet.tsx'],
    ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts']),
  'Insurmountable Odds': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx'], ['tests/warrior-bioform.test.ts', 'tests/proximity-reactions.spec.ts']),
  'Pledges to the Dark Prince': evidence('partial', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/invasion-fleet.test.ts']),
  'Soul Forge Boons': evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'],
    ['tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
  'Slaves to None': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/csm-detachments.test.ts', 'tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
  'Focus of Hatred': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
  'Debt to the Soul Forge': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/combat.tsx', 'apps/web/attack-dice.tsx'], ['tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
  'Desperate Devotion': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
    ['apps/web/battlefield.tsx'], ['tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
  'Experimental Augmentations': evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
    ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/attack-stratagems.test.ts', 'tests/attack-stratagems.spec.ts']),
};
const tyranidEnhancements = new Set(['Synaptic Strategy', 'Tremor Senses', 'Vanguard Intellect', 'Trygon Prime']);
const penitentProfileEnhancements = new Set([
  '4d5847dc-4a1b-5ab7-adf9-f0d504995de8', '551843ea-c06f-5fb1-9301-c9dab0dcbb5b',
]);
const marineDoctrineRepeatRules = new Set([
  'Mastered Doctrines', 'Codex Discipline', 'Assault Mastery', 'Devastator Mastery', 'Tactical Mastery',
]);
const marineTacticalEnhancements = new Set([
  'f8f0ce79-6c8e-53f4-af93-11253ee73867', 'f943ec4c-3c5d-55a3-993f-42d1a6bab674',
  '1fd1dc6a-9239-50b9-96e8-1d989c473367',
]);
const marineArmourEnhancements = new Set([
  '05125fc8-6c62-5404-bf27-e454e5eb9893', 'b725d1b5-a82b-50f5-bc64-2173f20a828a',
]);
const wrathOfTheRockEnhancements = {
  'd340659c-8466-500c-ba73-2806bf71677b': ['apps/web/battle-shock.tsx', 'tests/proximity-reactions.spec.ts'],
  'ef957b84-c730-5514-b37d-495f30385c52': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
  'b30fd8fe-28bf-5e65-89c4-9c56642efddd': ['apps/web/model-datasheet.tsx', 'tests/detachment-redeployment.spec.ts'],
};
const marshalsHouseholdEnhancements = new Set([
  'e9bbb2b4-b6d9-552f-8523-b90bcf8dcf36', '1cf46912-4cf3-5448-bf63-a0d97ebeca42',
]);
const ironcladEnhancements = new Set([
  '78d9ca9d-ab33-58b5-a300-6971f610a2a3', '63d28169-27b5-5581-aebc-3a5ae3709b1b',
]);
const devastatorEnhancements = new Set([
  '4c18bd51-1f8b-5b6d-b5d9-09dbc330acf9', '9cef560e-412f-5398-9d39-7f27c5af63e6',
]);
const marineWeaponEnhancements = new Set([
  'd628df91-87b8-515f-b7a4-98bec3fc6b52', '3d38f9ca-1c3d-5c2e-9b5e-06a77939d4c9',
  '261571d4-c42d-56c4-83ca-cb0726cd16b5',
]);
const doomedEnhancements = {
  '7cf09d3f-ab4c-5d7c-8679-31e593c37d73': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
  'f8115284-ffd7-5425-94d0-cf68c1d16986': ['apps/web/model-datasheet.tsx', 'tests/proximity-reactions.spec.ts'],
};
const terminatorStormEnhancements = {
  '5954b14c-7559-5b94-bfad-edd318529896': 'apps/web/model-datasheet.tsx',
  '21db7609-2ccb-5c1e-a13b-36a97fe733ec': 'apps/web/deployment.tsx',
};
const gravisSiegeEnhancements = {
  'a773d1dc-e008-50fb-a38a-6644262d2380': 'apps/web/model-datasheet.tsx',
  '98c44586-889e-52b0-ba0e-2f3208afdced': 'apps/web/battlefield.tsx',
};
const gravisLinebreakerEnhancements = {
  '1664cd50-ef0a-5d93-b8fb-3f99c627f532': 'apps/web/attack-dice.tsx',
  'b145dfd2-ce7d-5de4-aae4-03c7f2f1e568': 'apps/web/battlefield.tsx',
};
const darkflightEnhancements = {
  'cb39783d-d586-5d3b-847c-3e72784fa13a': 'apps/web/approval.tsx',
  '95ebde92-8ce9-5db1-8058-e0647047b7f9': 'apps/web/deployment.tsx',
};
const tacticusAttackEnhancements = {
  '5381da36-cd6d-552a-a344-da2c81da177b': ['apps/web/approval.tsx', 'tests/proximity-reactions.spec.ts'],
  '321fd352-d278-54c9-920e-e3c7d7d66fc0': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
};
const godEmperorEnhancements = {
  '716ffd4c-aacc-5506-aea0-f03b071b5052': ['apps/web/battlefield.tsx', 'tests/rules.spec.ts'],
  '9c297695-453a-5fcd-bbc0-a287ffb95344': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
};
const ironstormEnhancements = {
  '285babbc-123b-5d15-af38-59542c990266': ['apps/web/model-datasheet.tsx', 'tests/proximity-reactions.spec.ts'],
  '3136ce25-d853-52c7-8a4a-9ece695c99a9': ['apps/web/model-datasheet.tsx', 'tests/detachment-redeployment.spec.ts'],
};
const innerCircleEnhancements = {
  'f06aa199-1c4b-53c9-b700-2c7c797394a5': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
  '0ea5d724-56d7-501c-b142-fbed47678cce': ['apps/web/attack-dice.tsx', 'tests/rules.spec.ts'],
};
const phobosShockEnhancements = new Set([
  'f02617a8-5004-5d18-bb0f-375d4e212e51', '6ec5fdec-d468-566d-b784-0bf5e7e12ca3',
]);
const phobosShadowEnhancements = {
  '0ff9f0fd-3334-56b0-9f75-dffc1b76638c': ['apps/web/attack-dice.tsx', 'tests/rules.spec.ts'],
  'cd0491d5-d4db-50a5-87e1-3c0427c0b7af': ['apps/web/battlefield.tsx', 'tests/proximity-reactions.spec.ts'],
};
const gauntletEnhancements = {
  '8bd9923d-5646-5b59-9779-1554bb0ecea9': ['apps/web/battlefield.tsx', 'tests/detachment-redeployment.spec.ts'],
  '041944fb-57f7-5256-8ebc-8358ceb47abc': ['apps/web/battlefield.tsx', 'tests/rules.spec.ts'],
};
const greatWolfEnhancements = {
  'f3c58de0-4486-5185-a2b7-a2c92d569e44': 'apps/web/deployment.tsx',
  '7425c2fa-f6cf-5846-b211-ed584daa0aaf': 'apps/web/model-datasheet.tsx',
  '9e793e75-5ed8-506a-8543-8e239e668afb': 'apps/web/deployment.tsx',
};
const crusaderVowEnhancements = {
  'ffa76697-9d70-5340-9802-22a650c9ae0d': 'apps/web/battlefield.tsx',
  '2d0e6653-9fa0-59e0-994b-a523fcbeed90': 'apps/web/model-datasheet.tsx',
  '59176205-0d37-5d9a-89c2-83f1b06f6092': 'apps/web/model-datasheet.tsx',
  '4ab880d6-80fc-5783-bcaa-1ba94473beb8': 'apps/web/battlefield.tsx',
};
const ceramiteEnhancements = {
  '7acbe8f6-8fb2-55d3-b910-b2dfcd820a44': 'apps/web/battlefield.tsx',
  'e7f2f221-c036-590c-b908-3000eb67707d': 'apps/web/battlefield.tsx',
  'a1c49cc4-2dff-5462-ad0c-ff5ab8ba594d': 'apps/web/deployment.tsx',
  '9b97efe5-eaec-57e1-a7c2-f770fc9d62c0': 'apps/web/model-datasheet.tsx',
};
const angelicEnhancements = {
  'a1cb946f-e30f-5179-8096-73d91179a968': 'apps/web/battlefield.tsx',
  'a3151a31-551b-5122-b4c5-893595ff8bf7': 'apps/web/battlefield.tsx',
  'a282de68-0c90-5eba-a0d6-5e9b2ed46d28': 'apps/web/battlefield.tsx',
  '9df5889d-6f8d-5ee7-9514-57b6898f139c': 'apps/web/battlefield.tsx',
};
const shadowmarkEnhancements = {
  '1ca86a79-02d6-53f6-b41f-a2022c044d46': 'apps/web/model-datasheet.tsx',
  'ce1b27a4-047b-513d-8544-29c3a2ea5a43': 'apps/web/deployment.tsx',
  'cb95c60d-e206-5bd4-8dab-2aef8dd434e1': 'apps/web/deployment.tsx',
  '8c83b803-f0f2-5c50-9b11-3db2c36e14e4': 'apps/web/battlefield.tsx',
};
const forgefatherEnhancements = {
  'ef659238-bb17-529e-8456-1592a93ceb87': 'apps/web/attack-dice.tsx',
  'db4e5173-bf25-59d2-9356-dc62c122bc97': 'apps/web/model-datasheet.tsx',
  '860f849f-fe8a-562c-a2fd-3ff9c4b3cf50': 'apps/web/attack-dice.tsx',
  '0f354ef7-f102-57a3-a0fa-6d2f134dd9e3': 'apps/web/model-datasheet.tsx',
};
const medusaEnhancements = {
  'ddf69114-5469-5d9c-9407-dba86828437a': 'apps/web/model-datasheet.tsx',
  '2377dfed-a2ee-507d-aacc-9affdeb49756': 'apps/web/approval.tsx',
  'b1b3dd93-7455-5b42-94b6-f0c8142817fd': 'apps/web/battlefield.tsx',
  'a3554d47-59cf-590e-8ac5-93bef2a45247': 'apps/web/battlefield.tsx',
};
const assaultBrethrenEnhancements = new Set([
  'd30c5867-37f6-5bd1-9caa-b7b1e4bad4ff', '53fefc55-5a10-55d5-bd83-2630df2707e8',
]);
const firestormEnhancements = {
  '5846ce26-2d67-5d68-a74f-d6606db3ff0d': ['apps/web/battle-shock.tsx', 'tests/proximity-reactions.spec.ts'],
  '28b3b8a9-d468-5d0f-8472-799ac6cb125b': ['apps/web/deployment.tsx', 'tests/detachment-redeployment.spec.ts'],
};
const encarmineEnhancements = {
  'bb1597db-fbe4-577d-9bcd-c4c28eae612d': 'apps/web/battlefield.tsx',
  '38153008-1c50-5570-bfc0-451dec8ee54d': 'apps/web/combat.tsx',
};
const beastslayerEnhancements = {
  'f3e469fe-2b43-55ea-bb68-3a83dad5448d': 'apps/web/model-datasheet.tsx',
  'e7019f2e-995a-5f90-b2e9-808998e3fa93': 'apps/web/deployment.tsx',
};
const blackSpearEnhancements = {
  '3f2f3d7d-98ec-5275-9a97-8cfec9561a1e': 'apps/web/model-datasheet.tsx',
  '91feb9a5-0af7-5284-b956-f1a4bef0217f': 'apps/web/battlefield.tsx',
  'fe561cfd-8989-516e-b80f-e0b8ec366d4c': 'apps/web/attack-dice.tsx',
};
const fenrisEnhancements = {
  '07480931-cea0-5548-8afd-49a0b48f0a7d': 'apps/web/battlefield.tsx',
  '479529c5-1b7a-53b6-b233-4f2c8e6d7463': 'apps/web/model-datasheet.tsx',
};
const spearpointEnhancements = {
  'ab124320-a452-5a28-a284-cfd9c9ef1b17': 'apps/web/battlefield.tsx',
  '54ffe5cd-4fa8-5e44-8e5e-ac6dbfe90010': 'apps/web/deployment.tsx',
  'f5e2ac6b-cc7e-5aed-bde9-a06ecfeb292d': 'apps/web/model-datasheet.tsx',
  '5c5dee63-b857-5611-ad40-316f0b2a2798': 'apps/web/model-datasheet.tsx',
};
const hallowedMartyrEnhancements = new Set([
  '258998c0-1b1a-56f0-bcda-266e06d5e9d9',
  'b3112641-8dcc-563b-8295-f6afdc1aca45',
  'b5b25e98-ca3a-567e-ba51-a0a6a0af5399',
]);
const bringersOfFlameEnhancements = new Set([
  '6fe83448-8c81-5994-ad03-f390ec81b4fd',
  '06bc7540-81a9-5d78-b941-5d04d1dc5508',
]);
const redeploymentEnhancements = new Set([
  'Alien Cunning', 'Neuronode', 'Veiled Hunter', 'Shedskin Raiment', 'Guerrilla Honours', 'Tactical Perfection', 'Strategic Slaughter',
]);
const ingressRules = new Set(['Transdimensional Deployment', 'Fury From The Dêlve', 'Fury of Titan', 'Warp Rifts', 'Skyborne Loons', 'Dakka! Dakka! Dakka!']);
const ingressCombatEnhancementIds = new Set([
  '46a7efb2-334c-5de3-a506-dca767f11f97', '200e6b8b-a05c-5dfd-a0ac-722b66bd8dc0',
]);
const reserveReturnDetachmentRules = new Set(['On Gilded Wings', 'Enemy Within', 'Hyperphasing', 'Warp Portals']);
const reserveReturnEnhancementIds = new Set([
  'c669fa05-fecf-5df5-9d58-b8e2dfd4ec19', '646b6e4e-def8-5751-8469-ce4ae529b9ea',
  '7eeb242e-874e-5532-85a0-2e16e12bfeb2', '6c0eb9c9-7a04-508a-a760-e9d0b387193a',
  '50829442-b8f8-5239-b6ff-cd0c76363cbd',
  'af68dafc-237c-5909-abaa-b03f5528b7ed',
  '490219cb-97a8-551c-815c-bad981e2fb0e', 'd4085d5d-f60f-5619-9448-e09a0c0d9baa',
  'b8f17c13-62d0-5d0c-a743-c179bfd7ba6f', 'd3e2c0ba-3b41-5a1a-b399-11f7d3da9be0',
  '8193c288-5d08-5642-814e-1d77b3561489', '734b4c68-2eb5-506a-a67c-bab89d2c37f8',
  'ece0e342-1635-524b-84b1-facd1d42dab6',
  'ed6c82d5-530f-58d2-8ff9-cdec3a41140b',
]);
const deepStrikeEnhancementIds = new Set([
  '74463ff6-8aed-52c4-8002-18cfee44f146', '281b01dc-31cf-5ce3-8209-58211a44e3d7',
  'c89e4fbb-8873-5574-a303-ef7c3ac099d1', '7684e4c7-384f-50f9-bc3d-dc099cadaf7b',
  '668231ec-cfe8-5732-9da9-cf7a15737a9f', '2c76910c-ea23-580b-807a-c81dc9c2c050',
]);
const fightOpeningMoraleEnhancements = new Set([
  '4bcddb0e-2706-5496-80e0-cf7e2d5964df',
  'b4828be2-6bd1-5336-ba5a-7da43644fcb6',
  'e67e2823-eaa9-588d-8095-8ef4fa7ff1d7',
  'c917bf10-bade-50dd-b028-4085f020776e',
]);
const commandCpEnhancements = new Set([
  'c893bf2f-c929-5474-95c1-5f5cec5dad38',
  '960b6c11-f3b6-53b6-8cc3-74fbb2f60549',
  'c5b7258a-2b11-5a88-8771-d649c11fc0e3',
]);
const repairEnhancements = new Set([
  '95f3734c-a94d-5d00-9855-ce28f8699bf7',
  '7044b527-34d1-5d3f-9f40-1c7f74bd8167',
  'ee57261e-b6df-5d20-98ae-b83f16735675',
]);
const reanimationEnhancements = new Set([
  '5fd0618c-a284-5e20-9964-7b0b6e24ec55',
  '7c8bfc07-c400-5003-9371-956773bb6197',
  '8a1a9ddb-54a1-5390-a5b7-3eea7294a284',
]);
const textOnly = { status: 'text', evidence: emptyEvidence };
const english = value => value?.en ?? value;
const isCurrent = record => !record.isLegends && !record.legends && !/legends/i.test(record.source ?? '');

for (const faction of factions) {
  for (const detachment of faction.detachments ?? []) {
    if (known.has(detachment.id)) throw new Error('Duplicate detachment ' + detachment.id);
    known.set(detachment.id, {
      id: detachment.id,
      sourceFile: faction.file,
      name: english(detachment.name),
      faction: detachment.faction,
      armyConstraints: {
        detachmentPoints: detachment.detachmentPoints,
        forceDispositions: detachment.forceDispositions.map(({ id, name }) => ({ id, name: english(name) })),
        uniqueTags: detachment.uniqueTags,
      },
      rules: [],
      enhancements: [],
      included: isCurrent(detachment),
    });
  }
}

function resolve(id) {
  const detachment = known.get(id);
  if (!detachment) throw new Error('Unknown detachment ' + id);
  return detachment;
}

for (const faction of factions) {
  for (const group of faction.rules?.detachment ?? []) {
    const detachment = resolve(group.detachment_id);
    for (const rule of group.rules.filter(isCurrent)) {
      const name = english(rule.name);
      detachment.rules.push({
        name, source: rule.source,
        sections: rule.rules.map(section => Object.fromEntries(
          Object.entries(section).map(([key, value]) => [key, english(value)]))),
        ...(detachment.name === 'Pantheon of Woe' && name === 'Cosmic Distortion'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Canoptek Court' && name === 'Power Matrix'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/scoring.tsx', 'apps/web/approval.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Obeisance Phalanx' && name === 'Worthy Foes'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.sourceFile === 'adeptuscustodes' && name === 'Flare Shields'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'adeptuscustodes' && name === 'Moritoi Ancients'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx', 'apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Honoured Companions' && name === 'Companion’s Watch'
          ? evidence('verified', ['apps/server/match.ts'], ['apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Aquilan Shield' && name === 'Gilded Guardians'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx', 'apps/web/combat.tsx'],
            ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Solar Watch' && name === 'Talon Sortie'
          ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Shadowkeepers' && name === 'Wardens of the Dark Cells'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/attack-dice.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/proximity-reactions.spec.ts'])
          : detachment.name === 'Emperor’s Chosen' && name === 'Magna Imperator'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx', 'apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/proximity-reactions.spec.ts'])
          : detachment.sourceFile === 'adeptuscustodes' && ['Heralds of the Throne', 'Assemblage of Might', 'Martial Mastery', 'Silent Sisterhood'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Haloscreed Battle Clade' && name === 'Noospheric Transference'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.sourceFile === 'adeptusmechanicus' && ['Murderous Imperative', 'Stealth Optimisation'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Cohort Acquisitus' && name === 'Noospheric Recon'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Reaper’s Wager' && name === 'Callous Competition'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/scoring.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.sourceFile === 'drukhari' && ['Alliance of Agony', 'Rain of Cruelty', 'Stitchflesh Abominations', 'Murderous Agenda'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'drukhari' && ['Contracted Harvest', 'Darkest Artifice', 'Exacting Cruelty'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Spectacle of Spite' && name === 'Combat Drugs'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'aeldari' && ['Acrobatic Onslaught', 'Dance of Distortion', 'Far-reaching Doom', 'Skilled Crews'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'aeldari' && ['Path of the Warrior', 'Defend At All Costs', 'Martial Grace',
            'Yriel’s Own', 'Veterans of the Void', 'Relentless Raiders', 'Boons of the Brood', 'Ride the Wind',
            'Shepherds of the Dead', 'Strength from Death', 'Strands of Fate'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'tau' && ['Bonded Heroes', 'Killing Blow', 'Integrated Command Structure', 'Hunter’s Instincts',
            'Skirmish Fighters', 'expert fieldcraft', 'Superior Craftsmanship', 'Patient Hunter'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'gsc' && ['Integrated Tactics', 'Brood Brothers', 'Enemy Within', 'Hypermorphic Fury',
            'Rapid Takeover', 'Psionic Parasitism', 'Unquestioning Fanaticism', 'Killer Reputation', 'Hordes of the Faithful', 'A Perfect Ambush'].includes(name)
          ? evidence('verified',
            ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'greyknights' && ['Prescient Redeployment', 'Searing Soulflame', 'Channelled Force', 'Echojump',
            'Hallowed Ground', 'Fury of Titan', 'Duty Before All', 'Dauntless Champions', 'Mailed Fist'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'agents' && ['At All Costs', 'Deathwatch Mission Tactics', 'Root out Heresy', 'Destroy the Daemonic',
            'Extremis Sanction'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/main.tsx', 'apps/web/scoring.tsx', 'apps/web/deployment.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Coterie of the Conceited' && name === 'Pledges to the Dark Prince'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/main.tsx', 'apps/web/scoring.tsx'], ['tests/invasion-fleet.test.ts'])
          : detachment.sourceFile === 'emperors_children' && ['Frantic Focus', 'Entitled to Victory', 'Eager to Kill', 'Mechanised Murder',
            'Quicksilver Grace', 'Exquisite Swordsmanship', 'Daemonic Empowerment', 'Sensational Performance', 'Master of the Pageant',
            'Internal Rivalries'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/invasion-fleet.test.ts'])
          : detachment.sourceFile === 'votann' && ['Sagitaur Spearhead', 'Eye of the Hunt', 'Mobile Sensor Relays',
            'Avatars of the Ancestors', 'Methodical Annihilation', 'Optimal Application', 'Assailed From Every Angle',
            'Martial Leverage', 'Fury From The Dêlve', 'Ruthless Reinvestment'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && name === 'Kindred Sorcery'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/main.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && name === 'Ensorcelled Animus'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && name === 'Warpfire Infusion'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && name === 'Flow of Magic'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && ['Infernal Pacts', 'Warpmeld Sacrifice'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/approval.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'chaos_spacemarines' && name === 'Tyrannical Motivation'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'],
            ['tests/csm-detachments.test.ts', 'tests/attack-stratagems.spec.ts'])
          : detachment.sourceFile === 'chaos_spacemarines' && ['Raiders and Reavers', 'Marks of Chaos', 'Terror Descends (Aura)',
            'Masters of Misdirection', 'Iron Fortitude', 'Prey on the Weak', 'Rain of Ruin',
            'Empyric Wellspring', 'Terror Made Manifest'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/army-panel.tsx', 'apps/web/approval.tsx'], ['tests/csm-detachments.test.ts'])
          : detachment.sourceFile === 'chaos_spacemarines' && implemented[name]
          ? implemented[name]
          : detachment.sourceFile === 'chaos_spacemarines' && name !== 'Warp Portals'
          ? evidence('unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx', 'apps/web/approval.tsx'], [])
          : detachment.sourceFile === 'chaosdaemons' && ['First Prince of Chaos', 'shudderblink', 'Loci of Power', 'Seductive Gambit'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/daemon-detachments.test.ts'])
          : detachment.sourceFile === 'chaosdaemons' && ['Melancholic Miasma', 'Fates In Flux'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/approval.tsx', 'apps/web/attack-dice.tsx'], ['tests/attack-stratagems.test.ts'])
          : detachment.sourceFile === 'chaosdaemons' && ['Warp Rifts', 'Unholy Avalanche'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'], ['tests/chaos-daemons-unverified.test.ts'])
          : detachment.sourceFile === 'chaosdaemons' && ['Blood Tainted', 'Murdercall', 'Beguiling Aura'].includes(name)
          ? evidence('unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'], [])
          : detachment.sourceFile === 'orks' && ['Unstoppable Momentum', 'Suspiciously Well Organised', 'Adrenaline Junkies', 'Displays of Savagery',
            'Skyborne Loons', 'Wreckin’ and Lootin’', 'Get Stuck In', 'Sneaky Little Gitz'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'], ['tests/ork-implemented-unverified.test.ts'])
          : detachment.sourceFile === 'orks' && ['Dakka! Dakka! Dakka!', 'Powers of da Waaagh!', 'Unpredictable Genius'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/ork-detachments.test.ts'])
          : detachment.sourceFile === 'orks' && ['Unstoppable Momentum', 'Suspiciously Well Organised', 'Adrenaline Junkies',
            'Displays of Savagery', 'Skyborne Loons', 'Wreckin’ and Lootin’', 'Get Stuck In', 'Sneaky Little Gitz',
            'Da Hunt is On', 'Mob-handed Brutality'].includes(name)
          ? evidence('unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/model-datasheet.tsx'], [])
          : detachment.sourceFile === 'orks' && name === 'Try Dat Button!'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'], ['tests/ork-detachments.test.ts'])
          : detachment.sourceFile === 'worldeaters' && ['Relentless Rage', 'Brazen Fury', 'Adamantine Avalanche', 'Blood Tithe',
            'Idols of Khorne', 'Rush to the Fray', 'Rampaging Terrors', 'Wrath of Khorne'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/main.tsx', 'apps/web/battlefield.tsx'], ['tests/world-eaters-detachments.test.ts'])
          : detachment.sourceFile === 'thousandsons' && name.startsWith('Sorcerous Invigoration')
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'thousandsons' && ['All-seeing Mutant Hordes', 'All is Dust'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'deathguard' && ['Worldblight', 'Hypervirulent Strains', 'Manifold Maladies',
            'Reverberant Rancidity', 'Warped and Rusted Animus', 'Deadly Vectors', 'Verminous Haze', 'Miasmic Bombardment', 'Numberless Horde'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'chaosknights' && ['Paragons of Terror', 'Scenting Fear', 'Annihilate the Unworthy', 'Marked Prey', 'Wretched Thralls', 'Masters of the Pack', 'Tyrannical Court', 'Malefic Surge'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/main.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'imperialknights'
          ? evidence(['Bold Gallantry', 'Cogbound Alliance', 'Dauntless Defenders', 'Knightly Teachings', 'Heroes of Legend',
            'Driven from their Lairs', 'Valour’s Reward', 'Rain of Devastation', 'Knights of Legend'].includes(name) ? 'verified' : 'partial',
            ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/chivalry.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/chivalric-oath.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'astramilitarum' && ['Born Soldiers', 'Absolutist Principles', 'Designated Targets', 'Ruthless Discipline',
            'Fire Zone Purge', 'Armoured Fist', 'Masters of Camouflage', 'Ceaseless Cannonade', 'Squadron Command',
            'Iron Tread', 'Artillery Support'].includes(name) || detachment.sourceFile === 'astramilitarum' &&
            detachment.name === 'Armoured Infantry' && name === 'Order'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.sourceFile === 'adeptusmechanicus' && [
            'War-form Mantles', 'Benedictions of the Omnissiah', 'Cyber-static Canticles',
            'Cyber-psalm Programming', 'Acquisition at any Cost', 'Rad-Bombardment'
          ].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/approval.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
          : detachment.name === 'Dread Host' && name === 'Instruments of the Emperor’s Wrath'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'], ['apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/proximity-reactions.spec.ts'])
          : detachment.name === 'Cursed Legion' && name === 'Cold Fervour'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/scoring.tsx', 'apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Cryptek Conclave' && name === 'Technosorcerous Augmentations'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
            ['apps/web/combat.tsx', 'apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Annihilation Legion' && name === 'Annihilation Protocol'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Starshatter Arsenal' && name === 'Relentless Onslaught'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === "The Phaeron's Armoury" && name === 'Empowered Engines'
          ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Hand of the Dynasty' && name === 'Hypermotility Protocols'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/attack-dice.tsx', 'apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Awakened Dynasty' && name === 'Command Protocols'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Sanctified Orators' && name === 'Hymns of Battle'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/army-panel.tsx', 'apps/web/model-datasheet.tsx', 'apps/web/battle-shock.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Chorus of Condemnation' && name === 'Angelic Judgement'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Army of Faith' && name === 'Sacred Rites'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/combat.tsx', 'apps/web/scoring.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Champions of Faith' && name === 'Righteous Purpose'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx', 'apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Sacred Champions' && name === 'Holy Quest'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/army-reference.ts', 'apps/server/database.ts'],
            ['apps/web/detachment-setup.tsx', 'apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Bringers of Flame' && name === 'Fervent Purgation'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Hallowed Martyrs' && name === 'The Blood of Martyrs'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/attack-dice.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : detachment.name === 'Penitent Host' && name === 'Desperate For Redemption'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : name === '’Ard as Nails'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/combat.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : reserveReturnDetachmentRules.has(name)
          ? evidence(['Hyperphasing', 'Warp Portals', 'On Gilded Wings'].includes(name) ? 'verified' : 'unverified',
            ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/approval.tsx', 'apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
          : ingressRules.has(name)
            ? evidence(name === 'Transdimensional Deployment' ? 'verified' : 'unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
              name === 'Transdimensional Deployment' ? ['apps/web/deployment.tsx', 'apps/web/attack-dice.tsx'] : ['apps/web/deployment.tsx'],
              ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === "Forgefather's Seekers" && name === "Vulkan's Quest"
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === "Medusa's Wrath" && name === 'Armoured Wrath'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/approval.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Shadowmark Talon' && name === 'Shadow Tactics'
              ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Vow-sworn Crusaders' && name === 'Templar Vows'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Ceramite Sentinels' && name === 'Adaptive Defence'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/scoring.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Angelic Inheritors' && name === 'Legacy of the Angel'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts'])
            : detachment.name === 'Saga of the Great Wolf' && name === 'Master of Wolves'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Gauntlet Task Force' && name === 'Combined Deployment'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Inner Circle Task Force' && name === 'Vowed Target'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Phobos Shadow Force' && name === 'Shadow Masters'
              ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx'], ['tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Phobos Shock Force' && name === 'Vanguard Ambushers'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/scoring.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Ironstorm Spearhead' && name === 'Ironstorm Auto-targeters'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/approval.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Fist of the God-Emperor' && name === 'Purge and Sanctify'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Tacticus Attack Force' && name === 'Wrath of the Chapter'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx'], ['tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Darkflight Pursuit' && name === 'Black-winged Vigilance'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Gravis Linebreaker Force' && name === 'Walking Fortress'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Spearpoint Task Force' && name === 'Storm-swift Onslaught'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/main.tsx', 'apps/web/battlefield.tsx'],
                ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Champions of Fenris' && name === 'The Great Wolf Watches'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : ['Black Spear Task Force', 'Deathwatch Support'].includes(detachment.name) && name === 'Mission Tactics'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/combat.tsx', 'apps/web/model-datasheet.tsx'],
                ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Saga of the Beastslayer' && name === 'Legendary Slayers'
              ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/roster.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Tacticus Firestorm Force' && name === 'Codex Fire-patterns'
              ? evidence('verified', ['packages/protocol/combat.ts', 'packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Gravis Siege Force' && name === 'Indomitable Defence'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Terminator Storm Force' && name === 'Death Blow'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Wrath of the Doomed' && name === "Sanguinius' Fury"
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Ironclad Champions' && name === 'Enduring Vengeance'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === "Marshal's Household" && name === 'Faith-fuelled Resolve'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Wrath of the Rock' && name === 'Dutiful Tenacity'
              ? evidence('verified', ['apps/server/match.ts'],
                ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.name === 'Encarmine Speartip' && name === 'Wrath of Angels'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
            : detachment.name === 'Stormlance Task Force' && name === 'Lightning-fast Strike'
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
            : detachment.sourceFile === 'space_marines' && marineDoctrineRepeatRules.has(name)
              ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
                ['apps/web/main.tsx', 'apps/web/scoring.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
              : ['tyranids', 'emperors_children'].includes(detachment.sourceFile) ? implemented[name] ?? textOnly : textOnly),
      });
    }
  }
  for (const enhancement of (faction.enhancements ?? []).filter(isCurrent)) {
    const detachment = resolve(enhancement.detachment_id);
    const name = english(enhancement.name);
    detachment.enhancements.push({
      id: enhancement.id, name, source: enhancement.source, cost: enhancement.cost,
      keywords: enhancement.keywords, excludes: enhancement.excludes,
      equipableByNonCharacter: enhancement.equipableByNonCharacter,
      description: english(enhancement.description),
      ...(detachment.sourceFile === 'gsc' && ['Martial Espionage', 'Adaptive Reprisal', 'The Hero Returned', 'Fire-point Commander',
        'Talons of the Sire', 'Mark of the Star Children (Upgrade)', 'Predatory Instincts', 'Biomorph Adaptation',
        'Mutagenic Regeneration', 'Alien Majesty', 'Serpentine Tactics', 'Cartographic Data-leech', 'Starfall Shells', 'Assault Commando',
        'Synaptic Auger', 'Enraptured Damnation', 'Vanguard Tyrant', 'Inhuman Integration', 'Gene-sire’s Reliquant', 'Denunciator of Tyrants',
        'Deeds that Speak to the Masses', 'Incendiary Inspiration', 'Contraband Munitions', 'Gene-tailored Toxins', 'Inspired to Greatness',
        'Devious Disguises (Upgrade)', 'Prowling Agitant', 'A Chink In Their Armour', 'Our Time is Nigh', 'Assassination Edict'].includes(name)
        ? evidence('verified',
          ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
        : detachment.sourceFile === 'greyknights' && ['Grimoire of Conjunctions', 'Shield of Prophecy', 'One Foot in the Future',
          'Doomseer’s Amulet', 'Precognicient Volleys (Upgrade)', 'Boons of Deimos (Upgrade)', 'Sigil of the Hunt', 'Ephemeral Tome',
          'Sixty-sixth Seal', 'Pyresoul (Psychic)', 'Predestined Coordinates (Upgrade)', 'Astral Overlap (Upgrade)',
          'Mandulian Reliquary', 'Radiant Champion', 'Phial of the Abyss', 'Paragon of Sanctity', 'Banishing Wave (Psychic)',
          'Blinding Aura', 'Tome of Forbidden Ways', 'Eye of the Augurium', 'Inescapable Judgement (Psychic)', 'Sanctic Reaper',
          'Nemesis Rounds', 'Psychic Celerity', 'Vigilance of Titan', 'Driven by Duty', 'Quickening Foci', 'Sigil of Exigence',
          'Spiritus Machina'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], name === 'Sigil of Exigence'
            ? ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'] : ['tests/subterranean-assault.test.ts'])
        : detachment.sourceFile === 'agents' && ['Combat Landers', 'Clandestine Operation', 'Formidable Resolve', 'Blackweave Shroud',
          'Ignis Judicium', 'Daemon Slayer', 'Grimoire of True Names (Aura)', 'Amulet of Auto-chastisement', 'Intraneural Biotech',
          'Esoteric Explosives', 'Micromelta Rounds', 'Fleetmaster', 'Digital Weapons', 'Liber Heresius', 'No Escape (Aura)',
          'Witch Hunter', 'Universal Anathema', 'Beacon Angelis', 'Decoy Targets'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          [['Combat Landers', 'Clandestine Operation'].includes(name) ? 'apps/web/deployment.tsx' : 'apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts'])
        : detachment.name === 'Coterie of the Conceited' && ['Pledge of Eternal Servitude', 'Pledge of Dark Glory', 'Pledge of Mortal Pain',
          'Pledge of Unholy Fortune'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/invasion-fleet.test.ts'])
        : detachment.sourceFile === 'emperors_children' && ['Euphoric Crown', 'Howling Plate', 'Beguiling Grotesquerie (Upgrade)',
          'Eager Patrons (Upgrade)', 'Frenzied Ferocity (Upgrade)', 'Cacophonic Accompaniment', 'Spearhead Striker', 'Sublime Prescience',
          'Accomplished Tactician', 'Heretek Adept', 'Steeped in Suffering', 'Intoxicating Musk', 'Tactical Perfection', 'Loathsome Dexterity',
          'Distortion', 'Blinding Speed', 'Faultless Opportunist', 'Dark Blessings', 'Warp Walker', 'Possessed Blade', 'Empyric Suffusion',
          'Spiritsliver', 'Soulstain Made Manifest', 'Tears of the Phoenix', 'Exalted Patron', 'Rise to the Challenge',
          'Eager to Prove', 'Repulsed by Weakness', 'Proud and Vainglorious', 'Slayer of Champions'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx', 'apps/web/approval.tsx'], ['tests/invasion-fleet.test.ts'])
        : detachment.sourceFile === 'votann' && ['Pan-spectral Lockons (Upgrade)', 'Shroudwërke Talismans (Upgrade)',
          'Saturation Rounds (Upgrade)', 'Optimised Attack Lines (Upgrade)', 'Tactical Alchemy', 'Trivärg Cyber Implant',
          'Precursive Judgement', 'Signature Restoration', 'Ironskein', 'High Kâhl', 'Bastion Shield', 'Quake Multigenerator',
          'Fârstrydr Node', 'Calculated Tenacity', 'Mantle of Elders', 'Graviton Vault', 'Eye for Weakness', 'Writ of Acquisition',
          'Surgical Saboteur', 'Nomad Strategist', 'Oathbound Speculator', 'Dead Reckoning', 'Iron Ambassador', 'Ancestral Crest',
          'Dêlvewerke Navigator', 'Multiwave System Jammer', 'Quake Supervisor', 'Piledriver', 'Mercenary Prospector',
          'Metaphysical Brokerage', 'Etacarn SB9 Targeting Implant', 'Asset Manipulator'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : detachment.sourceFile === 'thousandsons' && ['Thicket of Bladed Bone (Upgrade)', 'Risen Rubricae', 'Arcane Thralls (Aura)',
          'Lord of the Rubricae', 'Stave Abominus', 'Lord of Forbidden Lore', 'Incandaeum', 'Eldritch Vortex of E’Taph', 'Unravelled Fates',
          'Curse of Life', 'Eruption of Vitality', 'Occulus Infernum', 'Walking Rampart', 'Warp Syphon', 'Perplexing Cloak',
          'Warp-Cursed Runemaster', 'Arcane Might', 'Empowered Manifestation', 'Empyric Onslaught', 'Noctilith Mantle',
          'Nethershriek Mind-Eater', 'Diabolic Savant', 'Duplicitous Malediction', 'Tome of True Names', 'Warpmeld Dagger',
          'Diamond of Distortion', 'Bray Lord', 'Flowing Flesh'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/deployment.tsx', 'apps/web/battle-shock.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
        : detachment.sourceFile === 'chaos_spacemarines' && name === 'Soul Link'
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'],
          ['tests/csm-detachments.test.ts', 'tests/attack-stratagems.spec.ts'])
        : detachment.sourceFile === 'chaos_spacemarines' && ['Mark of the Hound', 'Tyrant’s Lash', 'Talisman of Burning Blood', 'Falsehood',
          'Crown of Worms', 'Cursed Fang', 'Shroud of Obfuscation', 'Iron Artifice', 'Ironbound Enmity', 'Shadowcowl Talisman', 'Pact of Cursed Pinions',
          'Touched by the Warp', 'Conduit of Chaos', 'Night’s Shroud', 'Living Carapace', 'Surgical Precision',
          'Voice of the Tyrant', 'Eager for Bloodshed', 'Raid Leader', 'Invigorated Mechatendrils', 'Tzagulla',
          'Akshur’s Binding Runes', 'Eye of the Warp', 'Forge’s Blessing', 'Eye of Tzeentch', 'Cybinfernal Font',
          'Mark of the Soul Forges', 'Eyes of the Hunter', 'Empyric Symbiote', 'Eye of Oblivion', 'Despot’s Claim',
          'Dread Reaver', 'Pact of Destruction', 'Infernal Fulgurite', 'Helm of All-Seeing', 'Warp-Fuelled Thrusters',
          'Warp-fuelled Thrusters', 'Greyveil Hex', 'Prime Test Subject', 'Warp Tracer', 'Willbreaker', 'Intoxicating Elixir', 'Orbs of Unlife',
          'Warmaster’s Gift', 'Eager for Vengeance', 'Soul Harvester', 'Eye of Abaddon', 'Weaponised Hatred',
          'Incendiary Goad', 'Cultist’s Brand', 'Warped Foresight', 'Amulet of Tainted Vigour', 'Dread Reputation', 'Bastion Plate',
          'Tempting Addendum', 'Fratricidal Trophies', 'Mark of Legend', 'Terrorglut Parasite', 'Sorrowscent Vulture'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx', 'apps/web/army-panel.tsx'], ['tests/csm-detachments.test.ts'])
        : detachment.sourceFile === 'chaos_spacemarines' && !['Eater of Dread', 'Wyredjinn'].includes(name)
        ? evidence('unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx', 'apps/web/approval.tsx'], [])
        : detachment.sourceFile === 'chaosdaemons' && ['A’rgath, The King of Blades', 'The Everstave', 'The Endless Gift',
          'Soulstealer', 'Font of Spores (Aura)', 'Droning Shroud (Aura)', 'Mantle of Gloom (Aura)', 'Fade to Darkness', 'Malice Made Manifest',
          'Soul-shattering Charge (Upgrade)'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/model-datasheet.tsx'], ['tests/chaos-daemons-unverified.test.ts'])
        : detachment.sourceFile === 'chaosdaemons' && ['Brazenmaw', 'Slaughterthirst (Aura)', 'Leaping Shadows', 'Improbable Shield (Aura)',
          'Bane-forged Weapons (Upgrade)', 'Apocalyptic Steeds (Upgrade)', 'Swollen with Power (Upgrade)', 'Maggot Maws', 'Cankerblight (Aura)'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/approval.tsx', 'apps/web/model-datasheet.tsx'], ['tests/daemon-detachments.test.ts'])
        : detachment.sourceFile === 'chaosdaemons'
        ? evidence('unverified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/approval.tsx', 'apps/web/model-datasheet.tsx'], [])
        : detachment.sourceFile === 'orks' && ['Da Gobshot Thunderbuss', 'Brutal But Kunnin’', 'Ferocious Show-off'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'], ['tests/ork-implemented-unverified.test.ts'])
        : detachment.sourceFile === 'orks' && ["'Ardboyz (Upgrade)", 'Supa-glowy Fing', 'Warphead', "Da Boss is Watchin'", 'Dreadherder',
          'Morgog’s Finkin’ Cap', 'Enhanced Runt-maw (Upgrade)', 'Temperamental Shokka (Upgrade)'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/ork-detachments.test.ts'])
        : detachment.sourceFile === 'orks' && ['Boss Boomer (Upgrade)', 'Targetin’ Gizmos (Upgrade)', 'Proper Killy', 'Blitzboss',
          'Da Gobshot Thunderbuss', 'Surly as a Squiggoth', 'Brutal But Kunnin’', 'Throat-slittas (Upgrade)', 'Kill Kommanda',
          'Smoky Gubbinz (Upgrade)', 'Competitive Streak', 'Wimp-kickaz (Upgrade)', 'Tellyporta Boss', 'Impulsive Recon (Upgrade)',
          'Flyboss (Upgrade)', "Kaptin's Hat", 'Supa-snazz Dakka (Upgrade)', "Headwoppa's Killchoppa", 'Kunnin’ But Brutal',
          'Follow Me Ladz', 'Extra Sneaky (Upgrade)', 'Minefield Detail (Upgrade)', "Targetin' Squigs", 'Da Krunch', "'Eadbanger",
          'It Came from da Drops', 'Glory Hog', 'Cybork Boosta', 'Ferocious Show-off', 'Mekwaaagh! Mastermind'].includes(name)
        ? evidence('unverified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'], ['apps/web/model-datasheet.tsx'], [])
        : detachment.sourceFile === 'worldeaters'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/main.tsx', 'apps/web/battlefield.tsx'], ['tests/world-eaters-detachments.test.ts'])
        : detachment.sourceFile === 'deathguard' && ['Furnace of Plagues', 'Revolting Regeneration', 'Daemon Weapon of Nurgle', 'Arch Contaminator',
          'Rejuvenating Swarm', 'Host of the Hybridised Pox', 'Cornucophagus', 'Fell Harvester', 'Lancet of the Worldsore (Upgrade)',
          'Parasitic Woe‑reaper (Upgrade)', 'Vile Vigour', 'Warprot Talisman', 'Helm of The Fly King', 'Beckoning Blight',
          'Insectile Murmuration (Upgrade)', 'Plagueveil (Upgrade)', 'Eye of Affliction', 'Bilemaw Blight', 'Shriekworm Familiar', 'Tendrilous Emissions',
          'Entropic Knell', 'Tome of Bounteous Blessings', 'Final Ingredient', 'Visions of Virulence', 'Witherbone Pipes', 'Lord of the Walking Pox',
          'Sorrowsyphon', 'Talisman of Burgeoning'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx'], ['tests/subterranean-assault.test.ts'])
        : detachment.sourceFile === 'chaosknights' &&
          ['Nightmare’s Master', 'Tyrant’s Shadow', 'Malevolent Heraldry', 'Veil of Medrengard', 'Pterrorshade Rookery',
            'Hate-filled Dominion', 'Snarling Rivalry (Upgrade)', 'Soul-spoor Auspicator (Upgrade)', 'Preyslayer’s Mantle',
            'Final Howl (Aura)', 'Loping Predator', 'Panoply of the Cursed Knights', 'Iconoclast Idol (Aura)', 'Cruel Lashmaster (Aura)',
            'Hunter’s Helm', 'Octagram of Conjuration', 'Aspect of the Beast', 'Throne Tyrannicus', 'Throne Mechanicum of Skulls',
            'Blade of Celerity', 'Putrid Carapace', 'Mirror of Fates', 'Blessing of the Dark Master', 'Warp-borne Stalker',
            'Knight Diabolus', 'Blasphemous Engine', 'Fleshmetal Fusion', 'Bestial Aspect'].includes(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/main.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/faction-mechanics.test.ts'])
        : detachment.sourceFile === 'imperialknights'
        ? evidence(['Knight of the Opus Machina (Aura)', 'Vengeful Tread', 'Mentor’s Pride', 'Wyrmslayer Divination',
          'Gyro-optimised Actuators (Upgrade)', 'Blessed Plate', 'Sanctuary', 'Hunter’s Eye', 'Mysterious Guardian',
          'Bearer of the Iron Chalice', 'Magos Questoris', 'Bearer of the Evanescent Ion', 'Bearer of the Judicant’s Helm',
          'Bearer of the Lancer’s Sigil', 'Herald of Triumph', 'Acquisitor-at-Arms', 'Archeotech Autoloaders',
          'Bringer of Justice', 'Purgation’s Hand', 'Augury Halo', 'Fables of Nightmare', 'Pennant of Silvered Fury',
          'Crushing Condemnation', 'Tales of Heroism', 'Martial Tuition', 'Ancestral Overbleed (Upgrade)'].includes(name) ? 'verified' : 'partial',
          ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts', 'tests/faction-mechanics.test.ts'])
        : detachment.sourceFile === 'astramilitarum' && (['Death Mask of Ollanius', 'Drill Commander', 'Reactive Command',
          'Sharp Eyes (Upgrade)', 'Exemplar of Duty (Upgrade)', 'Long-range Scout (Upgrade)', 'Recon Star (Upgrade)', 'Abhuman Detail',
          'Aquilan Eye', 'Spec Ops Veteran', 'Laud Hailer', 'Bombast-class Vox-array', 'Priority Drop Beacon',
          'Bold Leadership', 'Sacred Unguents', 'Smoke Grenades', 'Vanguard Honours', 'Guerrilla Honours',
          'Scare Gas Grenades', 'Survival Gear', 'Tripwires', 'Battalion Commander', 'Titan Killer', 'Engine Speaker',
          'Assault Hatches', 'Exemplary Officer', 'Master Manoeuvrist', 'Omnissian Unguents (Aura)', 'Calm Under Fire',
          'Indomitable Steed', 'Regimental Banner', 'Veteran Crew', 'Eager Advance', 'Flash Grenades', 'Legacy Sidearm',
          'Stalwart’s Honours'].includes(name) || ['Combined Arms', 'Armoured Infantry'].includes(detachment.name) && name === 'Grand Strategist')
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : spearpointEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [spearpointEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : fenrisEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [fenrisEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : blackSpearEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [blackSpearEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['668231ec-cfe8-5732-9da9-cf7a15737a9f', '2c76910c-ea23-580b-807a-c81dc9c2c050'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/deployment.tsx'], ['tests/detachment-redeployment.spec.ts'])
        : beastslayerEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [beastslayerEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : encarmineEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [encarmineEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : firestormEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [firestormEnhancements[enhancement.id][0]], ['tests/rules.spec.ts', firestormEnhancements[enhancement.id][1]])
        : enhancement.id === '58e76deb-d82e-58fe-abc9-05b60988a2b9'
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '8c95f58a-bec7-5204-8ade-d297fdc599ec'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
        : assaultBrethrenEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/roster.ts'],
          ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
        : forgefatherEnhancements[enhancement.id] || medusaEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [forgefatherEnhancements[enhancement.id] || medusaEnhancements[enhancement.id]],
          ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : shadowmarkEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [shadowmarkEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : crusaderVowEnhancements[enhancement.id] || ceramiteEnhancements[enhancement.id] || angelicEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [crusaderVowEnhancements[enhancement.id] || ceramiteEnhancements[enhancement.id] || angelicEnhancements[enhancement.id]],
          ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : greatWolfEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [greatWolfEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : gauntletEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [gauntletEnhancements[enhancement.id][0]], [gauntletEnhancements[enhancement.id][1]])
        : innerCircleEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [innerCircleEnhancements[enhancement.id][0]], [innerCircleEnhancements[enhancement.id][1]])
        : phobosShadowEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [phobosShadowEnhancements[enhancement.id][0]], [phobosShadowEnhancements[enhancement.id][1]])
        : phobosShockEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : ironstormEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [ironstormEnhancements[enhancement.id][0]], ['tests/rules.spec.ts', ironstormEnhancements[enhancement.id][1]])
        : godEmperorEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [godEmperorEnhancements[enhancement.id][0]], [godEmperorEnhancements[enhancement.id][1]])
        : tacticusAttackEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [tacticusAttackEnhancements[enhancement.id][0]], [tacticusAttackEnhancements[enhancement.id][1]])
        : darkflightEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [darkflightEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : gravisLinebreakerEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [gravisLinebreakerEnhancements[enhancement.id]],
          ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : gravisSiegeEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [gravisSiegeEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : terminatorStormEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [terminatorStormEnhancements[enhancement.id]], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : doomedEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [doomedEnhancements[enhancement.id][0]], ['tests/rules.spec.ts', doomedEnhancements[enhancement.id][1]])
        : enhancement.id === 'bfdf8e4f-ca63-56d5-ae63-e175b5cd1e67'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : marineWeaponEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'],
          ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
        : devastatorEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : ironcladEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : marshalsHouseholdEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : wrathOfTheRockEnhancements[enhancement.id]
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [wrathOfTheRockEnhancements[enhancement.id][0]], ['tests/rules.spec.ts', wrathOfTheRockEnhancements[enhancement.id][1]])
        : enhancement.id === 'e0f4822f-ccfe-5156-9485-14783775d135'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : marineArmourEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/rules.spec.ts', 'tests/detachment-redeployment.spec.ts'])
        : marineTacticalEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx'], ['tests/rules.spec.ts', 'tests/proximity-reactions.spec.ts'])
        : ['0f80482f-9b9e-5d76-8e28-0f71543f59c6', 'ea5f0755-61bb-5383-85be-0cd58dcca393',
          'c3b8fc90-c909-597e-92f5-d0d6a08c8007', '0fd20125-2a7b-53d9-8e5f-82f11fe62d94'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : [
          '73f8c280-0740-5f56-9bfe-211338ef087a', '5d0a1650-f484-5831-a64f-5a15086c2a55',
          '681a416f-628b-5227-a982-843c26ce274e', '1260edbc-07ac-5262-9e28-5ba895b81bad',
          '388d8fcb-af6c-5948-a8ad-767cfe0daba5', 'fbebe6be-ffe7-5df8-8b9d-ac302cb60b25',
          'dba5244d-a62e-515b-8254-6bee594810f7', '462314ea-589b-56e8-84ac-2490972d175e',
          '9a0482f9-53fb-55d1-9d29-da648b905ecd', '256987eb-9c6a-5eb7-aa13-3729b9e0ae4f',
          '7e1dabc2-4432-5d35-bc98-34801054216c', 'ea352670-c330-5228-9c70-8cbdee1db70a',
          '91082c55-b9f8-59d2-8cf0-d2feeb9a84c3', '921da230-c6cd-50ff-9264-a734997a2568',
          '42b7bc02-b938-59d3-b0ca-f1617c562e52', 'bc85acc5-ea99-5315-b819-e0d975499852',
          'cd27aee1-4eb0-5695-a0b3-93165e389558', '25bcf628-9264-586c-adde-9c07cd1d186b',
          '031e9d53-b366-5438-b7f2-1a1a1531b1b2', 'ec15b168-0be9-5cca-9101-49d385fcc0b9'
        ].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/approval.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['ce516bc3-a9ba-59df-853d-85c5bbe938e7', '877748b4-170a-5aa3-89e9-0b0793ad1495',
          '11218ffe-0a57-5ef5-9993-6885d2e8bfd9', '04d9bfa3-563b-5a05-82d4-1766bee351dd'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['11f5aa0f-ac7e-55b5-8e77-d0094a920102', 'ca31d43e-a9e0-52b4-8004-5ddc2a0ef00b',
          '4c1bd012-bccf-524e-bf0b-47a51d6f5330', '7530314d-9f4b-5d49-9588-f319b6b5ac93',
          '671a8f38-5e61-550d-a321-dad89ec70b9c', '342b82b9-8ed7-583e-8004-3fd6c9c89e87'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/combat.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['597afefd-6a24-59d1-ab53-ec77c42d9d8a', '9b92ce83-f70d-592e-a80b-2083b86a5fde',
          'bb775f64-d532-58aa-9b25-29acff767551', '87a5dd44-56d8-5c0f-87ef-6e50556b56b7'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['2a1fe1d6-aa31-52e5-b3d7-faa424a5d764', 'c906b566-ac27-5ce5-ae6a-810af0c7504a',
          '8bb12efa-cb37-5d47-9adb-8c0d028e3b70', 'e8f70a67-70e3-575b-abbd-b6089d68bfae',
          '158ec325-db3f-5ab6-bae5-4625d58c3800', '907e6ba9-f0c7-5e7d-bd4d-88aa6d3123cd',
          'c25ae5bb-98cf-5e00-8ba3-1e0f200386eb', '0cc2cc1e-d364-5411-8edf-2eee2704210c',
          '7c8bfc07-c400-5003-9371-956773bb6197', '0c97162d-cc45-566b-b9a9-8369c5a34fdc',
          '1c209ac4-caad-530b-a451-74ee90cc7023', '724c5a16-7e69-5c8a-a42c-740d990c99c8',
          '8b7961d1-c958-56f9-81b9-c8b2bef7a234', '281b01dc-31cf-5ce3-8209-58211a44e3d7',
          '2309a6f3-fb44-584d-a5e1-55e4b098fc41', 'c483686e-57fc-5335-a7c5-f3346e1a8c0e'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx', 'apps/web/deployment.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['d2f4f362-9376-57a0-b82b-27a8354e0ffa', '27cb2ce6-0704-52c1-8d9e-ba302d0f5243',
          'cd459bd8-7b9f-5536-a60e-5bbd8174c87e', '04afb711-4711-5e17-b933-9cc5eeaaa77d',
          'f346a86a-a29d-544b-ba0a-4d75d1b364c1', 'abaedcb3-251b-51fe-a99d-62db77db4e89',
          'fc758d4f-f386-5d84-9559-8296569e4044', '9d068447-3cc8-5235-abbc-86fde7f0001b',
          '183adba3-812b-56ff-8530-ce730708cbb2', 'a22e7f61-f769-58ee-b046-d2b0b03bd45d',
          'e5e2a9df-ae12-5a0f-b981-9583b9e51bdf', 'a948cce5-b375-56f9-9153-cbad4319d175'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['2c49e215-8d97-5eaf-99b9-a47b1199037e', 'dd73ff97-f6da-5bf6-a62f-098bc8eae319',
          'e37071e9-6464-567f-b6d4-fc388c82324a', '6c73d18d-ac39-5278-94b9-55e7177975fc',
          '675a6706-474b-5804-9935-6b66ab1b6564', '61a72592-1cd6-5bb9-9826-c4305bc9ab55',
          'e71abc4a-a242-5cd5-8699-7c36a0bc845c', '2d12016e-bbbe-5486-828b-51ba88206bbd',
          '657a693d-f57a-5be1-a6a3-bef24b8d4da4', 'be6ce130-98c3-5082-ac69-46f7c1c7274b',
          '7cdc1938-3c02-516d-a639-235915d03975', '09137b36-b4cb-59f0-9aee-c108cec2860e',
          '308679b6-4c85-5487-8f1c-cbc9378997cf', '64e4827d-be8c-5daf-97e8-bfd359eb9f49',
          'a120f0dd-6c8c-5fd3-b08c-7e6196717f49', '7dd44d35-1fce-5225-ba30-2967e312dd83',
          '28e3eafa-354d-5dc6-a682-da25de3dd291', '5e3d9be9-98d2-5cf1-9d03-876d0554cdcc'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx', 'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts'])
        : [
          '73ea0ea2-34a4-5d6e-95b2-f3407609d394',
          'be8d73f0-d43c-57b2-b6ec-4c2fcfa4a21a', 'a50d96e3-be0e-5d29-8b52-4cf131e62c33',
          '253eeae3-4a54-5d08-b194-8233757c53d0', 'bbfa3df8-630b-5a6c-94d9-16afd73a5f39',
          '4d830d57-92e4-5064-bfd2-dbb383779be3', 'ee42b854-4529-5227-a60d-63f7501a2158',
          'c4ea3701-3e69-59b3-997f-5a39516a2125', '4f875461-e788-5bab-b545-e86a8bd5671b',
          'c9e99ad2-3ce8-52e6-b06c-f5b65e5ab86b', '5ba2120d-67ab-5ba6-a46f-d886b79464d4',
          '0ad238be-1d6d-5d3f-a4d5-0b6540832587', '6e969fd4-a743-5bfe-8541-85aa43b0daad',
          '86f38f5a-417a-5041-ba7a-d669f6237060', 'a1ea6b6d-2b07-5070-acb6-49b7f76f3ce0',
          'bef7a706-036a-5734-911a-6732ebdd5f97', '021c5fa4-4893-5d19-ba46-6d422ff758fc',
          'b04b1c2c-bda9-5f12-a73b-50b97e9a0c66', '3ae2bca2-7d57-509c-b8ed-e7e615157fef',
          '8c644daa-ee8e-5929-bfa6-b51405ffcc36'
        ].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts'])
        : [
          '6ddf03da-bea2-574b-a9e0-9d7bab291bfd', '50829442-b8f8-5239-b6ff-cd0c76363cbd',
          '3a97deaf-f8fd-565c-a814-1ad2ef8043c0', '0b1943f2-5578-50ec-a573-bcd8a232a7fc',
          'fbc88955-2fbc-5236-aea0-0ec4a425ff98', '72d589d7-722c-5334-955a-32c5fd615fb8',
          '3f177ab3-2406-5f35-85e7-d5774b796c6c', '20524ae6-2307-571b-9577-a9d7f87c9793',
          '03698bfd-6d3c-5ebb-8fb7-12dcef811d7d', '45b3735b-d683-52e1-93ed-299855354423',
          '17da6ed3-c85a-511c-ad45-7e0be55ff920', '09da85e4-09bd-56c8-bd4b-2ccc0f601cc9',
          '7f52d920-8122-5c00-bf6b-fa7367bc6ea3', '088bdb63-3026-54b3-b4a1-7dd2eda2754d',
          '43c723a8-44ad-54fc-8c10-77f413b85070', '684e2efa-cf7e-517c-9080-a1a340f0531e',
          '018f33eb-508d-581f-a37c-eb1caf4f5a16', '21ac89ed-99ab-5546-9a18-ea026bb45336',
          '1d05b80c-1e2b-53d0-931a-3b4cdd59cf9a', '8c120023-0f8b-55d7-85cd-6765a44f959e',
          '29296910-5b8c-540b-ab72-c9b1ea5c2fea', '33ecd95e-b225-5df8-95a8-5868b525e957',
          '01adb5f1-71b3-5f21-9e7f-74cbcdc16337'
        ].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/deployment.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['b06a9cc0-cf90-52fa-895d-25888fde7d80', '359740e1-1e73-5501-b14e-e8a477797b75'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts'])
        : ['4601a831-1424-5065-b032-291f1e519f91', 'fec2c887-eea9-5941-8782-0ef874c4fb4e',
          'af511214-22ba-5abc-bf07-61ce0a936259', '4a868ef1-6f4b-51e5-a606-a270a24c1ae6',
          '29533c45-5ac9-5017-9a11-b9e9d6a7f6fa', '444487bb-2953-53fb-ba72-0db27ee30b70',
          '28254d08-497e-5759-a52f-61e38bc35dd7', '9485f4a4-92f9-5a36-b059-e9fd1f67f9b4'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['bfdab3d4-94c0-5a26-91de-b4e1f539b463', '49d1f2c3-7059-521f-9a65-d6dc3ba2df90',
          '62697234-3f53-5eb3-8153-dccc61514eca', '90d27e04-0aef-5ce2-aa57-0e9b66d1e713'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/approval.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['a077b5dc-22db-5930-848c-82648ea4ca8b', '9b5ca021-99f9-5bbe-b809-8e6a41bb6e06',
          'd0072964-84bc-5b71-a68b-d3ed7a44427d', 'e57c3172-5017-52e8-8864-93a176ffa13f', '2d925346-25bb-5c17-b115-97f5eac65bc2',
          '2d0e5820-981e-5f90-8b0b-cf32039cee45', '60027550-2809-55ec-ada2-5b2134c71f4c', '1b165a67-1477-5fde-8230-3de269012e5e',
          'b67fc30a-02f5-5c4d-ae5c-1b212e5d67e6', '8eb3c4ac-5fcf-53e7-b23e-8c3bfc3e9907', '5bb3057b-7a7e-5db9-9f8d-3068e956d123'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx', 'apps/web/approval.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['277fc5bc-1db7-549e-9a2a-9dfe6313954e', '4987feaf-4f1e-5fc7-aa8a-f8422c0d1b65',
          '3ad7b9cc-ec7b-561d-a6b2-faf6dcaf0c6d', 'f65e1754-d5c2-5596-b68d-0971096f2997'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battlefield.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['0616ceea-d499-5485-a2c0-dc449f35d920', 'e7c78b88-ec05-5f1f-909d-fc001a0da0db'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'], ['apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['50cde7aa-5a4d-51cc-9beb-46815b9fb6dd', 'e808b70f-763d-5432-be25-582d2987558e'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Not a Shell Wasted' ? 'apps/web/attack-dice.tsx' : 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts'])
        : ['9462412e-636f-5585-b739-b9394f340671', 'f2d70dbf-9d2f-5c3a-aa88-3f3c6ed7fbe6'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts'])
        : ['19dbc6f9-bdcb-5c1e-835c-8317ecb0455d', '9d36a7f1-337a-5ebf-8745-4fe9bf5120a3'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['0032c15c-0d9f-5f7f-b961-287d32f28540', 'f51cf3a5-8a00-5be6-a3d7-0681f6a18526',
        'bd9bdaeb-3a8e-5f8f-8768-9182486de9d6', '1e2b0519-eeac-5062-a529-1b6bc12a75c5'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          name === 'Singularity Matrix' ? ['apps/web/main.tsx'] : ['apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['a53eb657-505c-5aeb-ac03-2bbb2e40c71e', '6397de0f-8d86-53a2-ac1d-ad70646dae8c',
        'c6a156b5-4bc1-5499-962f-a79f47be0a10', '906f1800-2cbc-5139-8539-9c33ee88ad50'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Dimensional Sanctum' ? 'apps/web/model-datasheet.tsx' : name === 'Hyperphasic Fulcrum' ? 'apps/web/attack-dice.tsx' :
            'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['6fbfabb0-a8b0-575e-895c-db821b8bd37e', '2900511c-26b6-506c-9e0e-ad050e205e75',
        'd1964c81-ca98-5a43-978e-152223e5527e', 'b80285b9-fa99-5938-92ea-95a374d888f1'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Unflinching Will' ? 'apps/web/model-datasheet.tsx' :
            name === 'Honourable Combatant' ? 'apps/web/scoring.tsx' : name === 'Eternal Conqueror' ? 'apps/web/approval.tsx' : 'apps/web/attack-dice.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['4b389eff-917f-5805-ba45-9fede2df4a69', 'c732feaa-faf2-5731-b402-052814fdd71c',
        '8d71f910-697e-50e0-9bea-a7c734ecae52', '5e9a77a7-b835-53ab-b7b7-25f2c8a452f2'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Cursed Circlet' ? 'apps/web/battlefield.tsx' :
            name === 'Mark of the Nekrosor' ? 'apps/web/attack-dice.tsx' : 'apps/web/model-datasheet.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['c8705359-1575-5cf4-b33b-7eed2af3cac7', '2f8d622c-90eb-5961-be5b-95ce8dae0676',
        'c4b6ddee-7aa6-5abc-8c02-6def3ff251bc', '383ae074-a7c5-56b2-b3bb-8042a485e740'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          name === 'Gravitic Bolas' ? ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'] :
            name === 'Quantum Abacus' ? ['apps/web/scoring.tsx'] : ['apps/web/combat.tsx', 'apps/web/model-datasheet.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['ec922dd9-6e51-53bf-86d1-944752a8c5c9', '20785df6-57a6-5d81-86dd-538cf6d9de53',
        '4bb62d0e-aa5b-52c6-9c99-999772f0ec0a'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Soulless Reaper' ? 'apps/web/battlefield.tsx' : name === 'Eternal Madness' ? 'apps/web/combat.tsx' : 'apps/web/approval.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['d9459c14-56d6-5b6b-ab5e-5fefbcff8849', '2374c36f-54cc-56eb-b688-4468cea68c4b'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['a6b333fd-72fe-53ad-93c0-9f9c00236a98', '50c90a4f-3cfd-5872-a313-4b6ea82a57f1'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Dread Majesty (Aura)' ? 'apps/web/attack-dice.tsx' : 'apps/web/model-datasheet.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '4da23ba5-692e-5c16-8839-ab46ebb9d6ad'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', 'apps/web/battle-shock.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '27892177-61f2-5c79-8304-9909a85a632b'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/combat.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['c7ebd9fd-8127-57b4-bd07-2d1b8c9ff151', '462defc9-b7b3-5347-9a11-c30d5f3abc9b'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'],
          [name === 'Tools of Dominion (Upgrade)' ? 'apps/web/attack-dice.tsx' : 'apps/web/battlefield.tsx',
            'apps/web/model-datasheet.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['99c29c93-cfb6-5e60-a755-eea343aaf6e3', 'dbebee83-08f5-5685-989c-9c7396b11518',
        '7f07ac14-7ddc-5ae3-96bd-365962c8fe05'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/attack-dice.tsx', ...(name === 'Phasal Subjugator (Aura)' ? [] : ['apps/web/model-datasheet.tsx'])],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '76df9640-be70-5ada-86fe-dd11ec875208'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx'], ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['511f5830-d001-541d-aae1-d7c308d515d9', 'b2784ac7-9bf6-5adb-a87a-c99b746cf8c2'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx'], ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['e7bc0555-04b6-5d6f-b34f-6bb64677e903', '77e54505-4eb4-5828-a1b7-b2e7007365bd'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/model-datasheet.tsx', name === 'Instinctive Defence' ? 'apps/web/battlefield.tsx' : 'apps/web/attack-dice.tsx'],
          ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['916030ab-86c8-58e1-8843-de3a532fb773', 'edd05529-a7aa-5b31-b657-77c035d96b67',
          '32fc69f8-2520-589a-99fd-497d8dccf2a9'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          name === 'Stalker' ? ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx', 'apps/web/attack-dice.tsx'] :
            name === 'Chameleonic' ? ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'] : ['apps/web/battle-shock.tsx', 'apps/web/battlefield.tsx'],
          ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['e28f49cd-3880-5b0c-993a-5ea0516f6b88', '3db456ff-1445-574f-8d28-ac1ed38a573c'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['16c85b10-2b97-5854-9a9a-02c99eeeeafb', '05d2834a-a670-5c0d-9a5a-63ad849b9d78',
          '988601db-0626-5473-b639-3607d699d2a1'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Synaptic Control' ? 'apps/web/attack-dice.tsx' : 'apps/web/model-datasheet.tsx'],
          ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '99da3437-31b9-5850-9a52-e2892995922e'
        ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'],
          ['apps/web/approval.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['9e75243b-b777-50ec-8967-4846e939516e', '4b900e67-33fc-5dd4-9930-54448af5791d', '4eba52a6-1a06-518f-8def-91b40ec15be5',
        '2711a479-61b8-52dc-969d-3eed2203d5f2'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts',
          ...(name === 'Triptych of the Macharian Crusade' ? ['packages/protocol/combat.ts'] : [])],
          ['apps/web/scoring.tsx', ...(name === 'Divine Aspect' ? ['apps/web/battlefield.tsx', 'apps/web/main.tsx'] :
            name === 'Triptych of the Macharian Crusade' ? ['apps/web/combat.tsx'] :
              name === 'Blade of Saint Ellynor' ? ['apps/web/model-datasheet.tsx'] : [])],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '89c4114e-691b-5d13-9e3e-52586248002c'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/combat.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['48eeb0d1-a6a4-5827-beed-a69748dd860b', '692668cc-5f32-5324-8dcd-302357ccb900', 'c692bc8c-3b93-5ea2-a326-2bd1d67310b5'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          name === 'Sanctified Amulet' ? ['apps/web/battlefield.tsx'] : ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx',
            ...(name === 'Eyes of the Oracle' ? ['apps/web/scoring.tsx'] : [])],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['60c5375e-0af0-54a8-923b-b7dc8c3b1b9c', 'e20b88e7-bd65-50b6-9991-eb8de145867f'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '2cbc0ee4-1b9a-544b-a55a-45c5cb401879' || enhancement.id === 'a2123439-1480-5237-9dd7-8801ef044a03'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Righteous Rage' ? 'apps/web/combat.tsx' : 'apps/web/battlefield.tsx', 'apps/web/scoring.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : bringersOfFlameEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', ...(name === 'Fire and Fury' ? ['apps/server/match.ts'] : [])],
          ['apps/web/model-datasheet.tsx', ...(name === 'Fire and Fury' ? ['apps/web/attack-dice.tsx'] : [])],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === 'dbc93e34-9b18-5eda-bf54-fa44a06d98cb'
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts', 'apps/server/ai-policy.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : hallowedMartyrEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts',
          ...(name === 'Mantle of Ophelia' ? ['packages/protocol/combat.ts'] : [])],
          [name === 'Saintly Example' ? 'apps/web/scoring.tsx' : 'apps/web/attack-dice.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['656f7705-49ef-5d50-bb5a-7803683c72fa', '28bd915e-12f9-5b4e-a901-013bf4e71053'].includes(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : penitentProfileEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts'], ['apps/web/model-datasheet.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : fightOpeningMoraleEnhancements.has(enhancement.id)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          ['apps/web/main.tsx', 'apps/web/battlefield.tsx'], ['tests/faction-mechanics.test.ts', 'tests/faction-morale.spec.ts'])
        : commandCpEnhancements.has(enhancement.id)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/scoring.tsx'], ['tests/faction-mechanics.test.ts', 'tests/faction-cp.spec.ts'])
        : repairEnhancements.has(enhancement.id)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/faction-mechanics.test.ts', 'tests/faction-repair.spec.ts'])
        : reanimationEnhancements.has(enhancement.id)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/faction-mechanics.test.ts',
              enhancement.id === '8a1a9ddb-54a1-5390-a5b7-3eea7294a284' ? 'tests/detachment-redeployment.spec.ts' : 'tests/faction-repair.spec.ts'])
        : enhancement.id === '06c8a2b1-36b1-525b-86f8-7f6618f4a5f8'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : detachment.name === 'Unending Swarm' && ['Relentless Hunger', 'Naturalised Camouflage', 'Piercing Talons', 'Adrenalised Onslaught'].includes(name)
          ? evidence('verified',
            ['packages/protocol/index.ts', 'apps/server/match.ts', ...(name === 'Naturalised Camouflage' ? ['packages/protocol/combat.ts'] : [])],
            { 'Relentless Hunger': ['apps/web/model-datasheet.tsx'], 'Naturalised Camouflage': ['apps/web/battlefield.tsx', 'apps/web/scoring.tsx'],
              'Piercing Talons': ['apps/web/approval.tsx', 'apps/web/attack-dice.tsx'], 'Adrenalised Onslaught': ['apps/web/battlefield.tsx'] }[name],
            ['tests/warrior-bioform.test.ts', name === 'Adrenalised Onslaught' ? 'tests/proximity-reactions.spec.ts' : 'tests/detachment-redeployment.spec.ts'])
        : detachment.name === 'Crusher Stampede' && ['Ominous Presence', 'Enraged Reserves', 'Null Nodules', 'Monstrous Nemesis'].includes(name)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            [{ 'Ominous Presence': 'apps/web/model-datasheet.tsx', 'Enraged Reserves': 'apps/web/battlefield.tsx',
              'Null Nodules': 'apps/web/approval.tsx', 'Monstrous Nemesis': 'apps/web/attack-dice.tsx' }[name],
            ...(name === 'Null Nodules' ? ['apps/web/scoring.tsx'] : [])],
            ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['6131766b-f569-51e2-9776-92dfd2c68bb9', '45370037-f6af-5931-b457-acee803c6881'].includes(enhancement.id)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx', 'apps/web/attack-dice.tsx'], ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ['fb9b12fa-92be-5a55-b94c-720db47d9fd6', 'b998c441-2d17-5804-9dbf-c09e8cfdc7e9'].includes(enhancement.id)
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/model-datasheet.tsx'], ['tests/warrior-bioform.test.ts', 'tests/proximity-reactions.spec.ts'])
        : enhancement.id === '80815722-5313-58fb-9751-11daeb7cd0e3'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
            ['apps/web/combat.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '595253a7-1f7e-5be7-8b63-430af9ddda1f'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/proximity-reactions.spec.ts'])
        : detachment.name === 'Subterranean Assault' && tyranidEnhancements.has(name)
        ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
          [name === 'Trygon Prime' ? 'apps/web/model-datasheet.tsx' : 'apps/web/battlefield.tsx'],
          ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === 'c333da7a-cf92-5c0d-88b5-b590482d06f4'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/combat.ts', 'apps/server/match.ts'],
            ['apps/web/approval.tsx', 'apps/web/battlefield.tsx'], ['tests/invasion-fleet.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '1c2d6547-edf2-5f1a-97bb-4a38f5feb283'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '8e64729b-09a4-5a2c-8635-849bd1b8b17e'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/scoring.tsx'], ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === '605d0ef8-73ff-5a41-9fa3-ee5ba3f03d43'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/battlefield.tsx'],
            ['tests/warrior-bioform.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === 'b6e76426-aaf9-5236-beef-b6483c687ef1'
          ? evidence('verified', ['packages/protocol/index.ts', 'packages/protocol/sight.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx', 'apps/web/battle-shock.tsx', 'apps/web/scoring.tsx', 'apps/web/combat.tsx', 'apps/web/model-datasheet.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : reserveReturnEnhancementIds.has(enhancement.id)
          ? evidence(['Dimensional Overseer', 'Deathwing Assault', 'Veil of Darkness', 'Mysterious Guardian',
            'Umbralefic Crystal', 'Webway Pathstone', 'Warp-borne Stalker', 'Beckoning Blight', 'Gift of the Prescient',
            'Clarion of Urgency'].includes(name)
            ? 'verified' : 'unverified',
            ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === 'fd98a2f0-a24b-58d0-8402-4f5f3f75b2bc'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'], ['apps/web/combat.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : ingressCombatEnhancementIds.has(enhancement.id)
          ? evidence(['Purity of Purpose', 'Arisen Tyrant'].includes(name) ? 'verified' : 'partial',
            ['packages/protocol/index.ts', 'apps/server/match.ts', ...(name === 'Arisen Tyrant' ? ['packages/protocol/combat.ts', 'apps/server/ai-policy.ts'] : [])],
            name === 'Arisen Tyrant' ? ['apps/web/approval.tsx', 'apps/web/attack-dice.tsx'] : ['apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : deepStrikeEnhancementIds.has(enhancement.id)
          ? evidence(name === 'Osteoclave Fulcrum' ? 'verified' : 'unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            name === 'Osteoclave Fulcrum' ? ['apps/web/deployment.tsx', 'apps/web/battlefield.tsx', 'apps/web/model-datasheet.tsx'] :
              ['apps/web/deployment.tsx', 'apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : enhancement.id === 'dc02c094-29d5-5d96-b6a4-bc57b1c12613'
          ? evidence('verified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/battlefield.tsx'], ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts'])
        : redeploymentEnhancements.has(name)
          ? evidence(name === 'Neuronode' ? 'verified' : 'unverified', ['packages/protocol/index.ts', 'apps/server/match.ts'],
            ['apps/web/deployment.tsx', 'apps/web/battlefield.tsx'],
            ['tests/subterranean-assault.test.ts', 'tests/detachment-redeployment.spec.ts']) : textOnly),
    });
  }
}

const detachments = [...known.values()].filter(entry => entry.included).map(({ included, ...entry }) => {
  const statuses = [...entry.rules, ...entry.enhancements].map(item => item.status);
  const status = statuses.every(value => value === 'text') ? 'text'
    : statuses.some(value => value === 'partial' || value === 'text') ? 'partial'
    : statuses.some(value => value === 'unverified') ? 'unverified' : 'verified';
  const embeddedRequirements = entry.rules.flatMap(rule => rule.sections
    .filter(section => typeof section.text === 'string' &&
      /restrictions:|when mustering|cannot be taken with another|your army (?:can include|cannot include|must include)/i.test(section.text))
    .map(section => ({ rule: rule.name, sectionOrder: section.order })));
  return { ...entry, status, armyConstraints: { ...entry.armyConstraints, embeddedRequirements } };
});
writeFileSync(new URL('detachment-inventory.json', output), JSON.stringify({ sourceCommit: manifest.commit, detachments }, null, 2) + '\n');
console.log(JSON.stringify({
  detachments: detachments.length,
  rules: detachments.flatMap(entry => entry.rules).length,
  enhancements: detachments.flatMap(entry => entry.enhancements).length,
}));
