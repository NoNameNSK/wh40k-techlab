import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { activeProximityShot, attackBoostStratagems, boardModelProfile, chargeMortalStratagems, command, commandHealingStratagems, fightOrder, guardOrderStratagems, increasedDetectionRange, initial, objectiveControlForState, reactiveMovementStratagemEntries, unitActionPermissions, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const profile: ModelProfile = {
  name: 'Ranger', count: 1, movement: 6, wounds: 2, toughness: 3, save: 5, leadership: 7, oc: 1,
  keywords: ['Adeptus Mechanicus'], footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Rifle', range: 30, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
};

async function mountMatch(page: Page, state: Snapshot, seed?: number, reference?: Partial<import('@techlab/protocol').ArmyReference>) {
  const dist = process.env.TECHLAB_STRATAGEM_WEB_DIST;
  if (dist) await page.route('http://localhost:4249/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ path: join(dist, 'index.html') });
    if (/^\/assets\/[\w.-]+$/.test(pathname)) return route.fulfill({ path: join(dist, pathname) });
    return route.fulfill({ status: 404 });
  });
  const code = 'ABCDE12345';
  let result: ReturnType<typeof applyAction> | undefined;
  await page.addInitScript(value => localStorage.setItem('techlab-session', JSON.stringify({ code: value, seat: 1 })), code);
  await page.route('**/api/rooms/' + code + '/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/layouts')) return route.fulfill({ path: 'tests/fixtures/layouts.json' });
    if (pathname.endsWith('/mission-pack')) return route.fulfill({ json: {
      pack: JSON.parse(readFileSync('tests/fixtures/missions.json', 'utf8')),
    } });
    if (pathname.includes('/army-reference/')) return route.fulfill({ json: {
      core: [], profiles: [], factions: [], unmatchedDetachments: [], coreUnavailable: false, factionUnavailable: false, ...reference,
    } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    const publish = (version: number) => socket.send(JSON.stringify({ type: 'state', room: {
      code, version, snapshot: state, seats: 2,
      events: result ? [{ version, actor: 1, label: result.label, voided: false }] : [],
    } }));
    socket.onMessage(message => {
      const parsed = command.safeParse(JSON.parse(String(message)));
      if (!parsed.success || !['useRangedLethalStratagem', 'useRosterStratagem', 'selectShootingUnit', 'resolveAttackRoll', 'rollCharge', 'rollCountercharge', 'chooseChargeTargets',
        'declineAttackStratagem', 'declineOpeningRosterStratagem', 'resolvePostShotImpact', 'recordManualStratagem',
        'resolveDeadlyDemise', 'resolveMoveImpact', 'useAnimalisticRage', 'placeModel', 'moveUnit', 'reformUnit', 'positionSelection', 'useRegisteredReserveExit', 'proposeShot',
        'useObjectiveStratagem', 'useChargeMortalStratagem', 'acceptProximityMove', 'finishProximityMove', 'useCommandHealingStratagem',
        'resolveDivineIntervention', 'resolvePostmortality', 'resolveStagedDeath', 'resolveGildedChampion', 'resolveEmpGrenades', 'resolveArcaneFocus',
        'resolveThousandSonsChargeReaction', 'useBlessedTransmutations', 'selectMurderousAgenda', 'resolveShieldOfFaith', 'chooseChaosMarkedEnemy', 'resolveOutOfPhaseCharge', 'useSustainedByAgony',
        'startDesperatePact', 'resolveScreamingDescent', 'useEyeOfTheGods', 'resolveSpiderSpecimens',
        'chooseBileAugmentations', 'rerollBileAugmentations', 'selectDelayedMutation', 'chooseHuronMotivation', 'useCsmEnhancement', 'useTwistedDoctrine',
        'resolveFallBackInterruption', 'resolveEscapeHazards', 'useHiddenAmongstTheDead', 'arriveUnit', 'finishCharge',
        'chooseKhorneBlessing', 'selectKhorneIdol', 'useBloodTitheStratagem', 'chooseBloodTithe', 'useDrawnToTheSlaughter', 'useBloodyVengeance', 'useDaemontide',
        'embarkUnit', 'useDrawnToTheSlaughter', 'declineSummonedSlaughter', 'resolveCombatEmbarkation', 'useMoveOut', 'issueGuardOrder',
        'resolveChargeImpact', 'resolveCounteroffensive', 'resolveSmokescreen', 'resolveCallousSacrificeLoss',
        'rollCountercharge', 'setUnitAction', 'resolveSummonTheCult', 'resolveCultAmbush', 'resolvePlagueMiasma',
        'resolveFlickeringReality', 'useHyperphasicRecall', 'useSynergisticEmpowerment', 'rollAdvance', 'rerollAdvance', 'assignBondsman'].includes(parsed.data.action.type)) return;
      const apply = () => applyAction(state, [], 1, parsed.data.action);
      result = seed === undefined ? apply() : withEvaluationSeed(seed, apply);
      state = result.state;
      publish(parsed.data.version + 1);
    });
    publish(1);
  });
  await page.goto(dist ? 'http://localhost:4249/' : '/');
  return () => result;
}

test('roster rules and stratagems open only on activation', async ({ page }) => {
  const roster = [{ name: 'Rangers', models: [profile] }];
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const both = applyAction(one, [], 2, { type: 'setRoster', roster }).state;
  await mountMatch(page, { ...both, firstPlayer: 1, active: 1, phase: 2 }, undefined, {
    factions: [{ name: 'Adeptus Mechanicus', rules: [{ name: 'Doctrina Imperatives', url: '', effect: 'Army rule text' }], detachments: [] }],
    core: [{ name: 'Command Re-roll', url: '', effect: 'Stratagem text', cost: 1 }],
  });
  await page.getByRole('button', { name: 'Я', exact: true }).click();
  const panel = page.locator('.army-panel.side-1');
  const popup = page.locator('.army-rule-tooltip');
  await panel.getByText('Правила армии', { exact: true }).click();
  const rule = panel.getByRole('button', { name: 'Doctrina Imperatives' });
  await rule.hover();
  await expect(popup).toHaveCount(0);
  await rule.focus();
  await expect(popup).toHaveCount(0);
  await rule.click();
  await expect(popup).toContainText('Army rule text');
  await page.mouse.move(0, 0);
  await popup.click();
  await expect(popup).toBeVisible();
  await rule.click();
  await expect(popup).toHaveCount(0);
  await panel.getByText('Стратагемы', { exact: true }).click();
  await panel.getByText('Основные', { exact: true }).click();
  const stratagem = panel.getByRole('button', { name: /Command Re-roll/ });
  await stratagem.hover();
  await expect(popup).toHaveCount(0);
  await stratagem.click();
  await expect(popup).toContainText('Stratagem text');
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(panel).toBeVisible();
  await stratagem.press('Enter');
  await expect(popup).toBeVisible();
  await panel.getByText('Основные', { exact: true }).click();
  await expect(popup).toHaveCount(0);
});

test('Contemptuous Disregard is available to Flawless Blades while confirming incoming fire', async ({ page }) => {
  const blades = { ...profile, name: 'Flawless Blade', keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Court of the Phoenician'],
    roster: [{ name: 'Flawless Blades', models: [blades] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Rangers', models: [profile] }] }).state;
  const [target, attacker] = ready.models!;
  target.position = { x: 20, y: 20 };
  attacker.position = { x: 30, y: 20 };
  const pending = applyAction({ ...ready, firstPlayer: 2, active: 2, phase: 2,
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } }, [], 2,
    { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  const defence = page.getByRole('group', { name: 'Необязательная защита' })
    .getByRole('button', { name: /Contemptuous Disregard.*Flawless Blades/ });
  await defence.click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(1);
  expect(result()?.state.pending?.type).toBe('shot');
  await expect(defence).toHaveCount(0);
});

test('a map volley assigns all in-range models from the selected unit', async ({ page }) => {
  const rifle = { ...profile.weapons![0], range: 12 };
  const own = applyAction(initial, [], 1, { type: 'setRoster',
    roster: [{ name: 'Rangers', models: [{ ...profile, count: 3, weapons: [rifle] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster',
    roster: [{ name: 'Target', models: [profile] }] }).state;
  const [first, second, distant, target] = ready.models!;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, phase: 2,
    models: [
      { ...first, position: { x: 20, y: 20 } }, { ...second, position: { x: 22, y: 22 } },
      { ...distant, position: { x: 5, y: 20 } }, { ...target, position: { x: 30, y: 20 } },
    ],
  });
  const board = page.getByLabel('Игровое поле');
  const source = board.getByRole('button', { name: 'Ranger ' + first.id, exact: true });
  await source.scrollIntoViewIfNeeded();
  const from = (await source.boundingBox())!;
  const to = (await board.getByRole('button', { name: 'Ranger ' + target.id, exact: true }).boundingBox())!;
  const drawer = page.locator('button[data-drawer-edge="left"]').first();
  await expect(drawer).toBeVisible();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(board).toHaveClass(/is-dragging/);
  await expect(drawer).toBeHidden();
  await expect(source).toBeVisible();
  await expect(board.locator('.attack-drag-line')).toBeVisible();
  await page.mouse.up();
  await expect(board).not.toHaveClass(/is-dragging/);
  await expect(drawer).toBeVisible();
  await page.getByRole('button', { name: 'Вся стрельба отряда', exact: true }).click();
  const draft = page.getByRole('complementary', { name: 'Черновик атаки' });
  await expect(draft).toContainText('Rifle ×2');
  await draft.getByRole('button', { name: 'Рассчитать', exact: true }).click();
  await expect.poll(() => result()?.state.pending).toMatchObject({
    type: 'shot', attacker: first.id, target: target.id,
    additionalWeapons: [{ attacker: second.id, target: target.id, weapon: 0 }],
  });
});

for (const [rule, card] of Object.entries(chargeMortalStratagems)) test(rule + ' targets an engaged unit after the charge is complete', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Charging unit', models: [{ ...profile, keywords: [card.keyword, ...(rule === 'Grind Them Underfoot' ? ['GREY KNIGHTS'] : []),
      ...(rule === 'Cavalcade of Blades' ? ['LEGIONES DAEMONICA'] : [])] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Engaged enemy', models: [{ ...profile, wounds: 3 }] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3, crushingImpactWindow: '1-0',
    charges: { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [4, 4], target: '2-0' } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Engaged enemy · 1D6 · 1 CP', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/Engaged enemy.*1D6/);
});

test('Shock and Horror is available on the Death Guard token after its charge', async ({ page }) => {
  const rule = 'Shock and Horror';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shamblerot Vectorium'],
    roster: [{ name: 'Charging unit', models: [{ ...profile, keywords: ['DEATH GUARD'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Engaged enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3, crushingImpactWindow: '1-0',
    charges: { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [4, 4], target: '2-0' } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Charging unit', exact: true }).click();
  await dialog.getByRole('button', { name: /Charging unit.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.battleShockResults?.[0]?.unit).toBe('2-0');
});

test('Wall of Steel offers the optional Yield Point payment in the charge dialog', async ({ page }) => {
  const rule = 'Wall of Steel';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hearthfyre Arsenal'],
    roster: [{ name: 'Ironkin Steeljacks', models: [{ ...profile, keywords: ['LEAGUES OF VOTANN', 'IRONKIN STEELJACKS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Infantry', models: [{ ...profile, keywords: ['INFANTRY'] }] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3, crushingImpactWindow: '1-0',
    charges: { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [4, 4], target: '2-0' } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, yieldPoints: { 1: 2 } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Infantry.*3D6.*2 YP/ }).click();
  expect(result()?.state.yieldPoints?.[1]).toBe(0);
  expect(result()?.state.yieldLedger?.[1]?.spent).toBe(2);
});

test('New Horizons boards an eligible Votann unit during the enemy Fight transition', async ({ page }) => {
  const faction = 'LEAGUES OF VOTANN';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Mercenary Oathband'],
    roster: [{ name: 'Hearthkyn', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
      { name: 'Sagitaur', models: [{ ...profile, keywords: [faction, 'VEHICLE', 'TRANSPORT'],
        transport: { capacity: 6, accepts: [faction] } }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, phase: 4, active: 2,
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    pending: { type: 'transition', approvals: [], reaction: null }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'New Horizons' }).getByRole('button', { name: /Hearthkyn.*Sagitaur.*1 CP/ }).click();
  expect(result()?.state.setup?.formations?.[1].passengers).toEqual([{ unit: 0, transport: '1-1-0-0' }]);
});

test('Opportunistic Escalation starts the Sagitaur movement from its token', async ({ page }) => {
  const rule = 'Opportunistic Escalation';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brandfast Oathband'],
    roster: [{ name: 'Sagitaur', models: [{ ...profile, keywords: ['LEAGUES OF VOTANN', 'VEHICLE', 'SAGITAUR'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, phase: 2, active: 2, round: 1,
    armyFactions: { 1: 'Leagues of Votann' },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    proximityMove: { owner: 1, trigger: '2-0', options: [{ unit: '1-0', rule, reactionRules: [rule] }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Sagitaur · Opportunistic Escalation', exact: true }).click();
  await page.getByRole('button', { name: /Opportunistic Escalation.*1 CP/ }).click();
  expect(result()?.state.proximityMove?.options[0].limit).toBeGreaterThan(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, detachment, keywords, active, round, cp] of [
  ['Outflanking Armour', 'Armoured Trailblazers', ['LEAGUES OF VOTANN', 'VEHICLE', 'SAGITAUR'], 2, 2, 1],
  ['From Beyond the Veil', 'Cavalcade of Chaos', ['LEGIONES DAEMONICA', 'MOUNTED'], 1, 1, 2],
] as const) test(rule + ' can be selected and placed from the reserve list', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Reserve', models: [{ ...profile, name: 'Reserve', keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, phase: 1, active, round,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 2 ? { x: 35, y: 20 } : null })),
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    pending: { type: 'transition', approvals: [], reaction: active === 2 ? 1 : null }, scores: { 1: { cp, primary: 0, secondary: 0 } } });
  if (active === 1) await page.getByRole('dialog', { name: 'Завершение фазы' }).getByRole('button', { name: 'Свернуть' }).click();
  await page.getByRole('button', { name: 'Reserve · Reserve · 1-0-0-0', exact: true }).click();
  await page.getByRole('combobox', { name: 'Rapid Ingress', exact: true }).selectOption({ label: rule + ' · ' + cp + ' CP' });
  const field = page.getByLabel('Игровое поле');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: bounds.width / 20, y: bounds.height / 2 } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.label).toContain(rule);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Evasive Vanguard stages a threatened Cult Ambush marker on the map', async ({ page }) => {
  const rule = 'Evasive Vanguard';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Biosanctic Broodsurge'],
    roster: [{ name: 'Cultists', models: [profile] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, phase: 1, active: 2, round: 2,
    models: ready.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 14 : 33, y: 25 } })),
    cultAmbush: { points: {}, offers: [], units: {}, markers: { marker: { owner: 1, movementTurn: 5, position: { x: 24, y: 25 } } } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const threatened = applyAction(state, [], 2, { type: 'placeModel', id: '2-0-0-0', position: { x: 29, y: 25 } }).state;
  const result = await mountMatch(page, threatened);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Маркер 1.*1 CP/ }).click();
  const field = page.getByLabel('Игровое поле');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: bounds.width / 4, y: bounds.height / 2 } });
  expect(result()?.state.cultAmbush?.markers.marker.position).toBeDefined();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('The Downtrodden Rise enables map placement without a marker', async ({ page }) => {
  const rule = 'The Downtrodden Rise';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Xenocreed Congregation'],
    roster: [{ name: 'Neophyte Hybrids', models: [{ ...profile, keywords: ['GENESTEALER CULTS', 'NEOPHYTE HYBRIDS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, phase: 1, active: 2, round: 2,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 1 ? null : { x: 40, y: 20 } })),
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    cultAmbush: { points: {}, offers: [], units: { '1-0': { turn: 5 } }, ingress: 1, markers: {} },
    pending: { type: 'transition', approvals: [], reaction: 1 }, scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /The Downtrodden Rise.*Neophyte Hybrids.*2 CP/ }).click();
  const field = page.getByLabel('Игровое поле');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: bounds.width / 3, y: bounds.height / 2 } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.label).toMatch(/The Downtrodden Rise/);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Regimental Reinforcements is offered for a fallen eligible regiment', async ({ page }) => {
  const rule = 'Regimental Reinforcements';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brood Brothers Auxilia'],
    roster: [{ name: 'Regiment', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'REGIMENT', 'INFANTRY'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, phase: 2, active: 2, round: 1,
    models: own.models?.map(model => ({ ...model, wounds: 0, position: null })),
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    manualStratagemCasualties: { phase: '1:2:2', models: [{ id: '1-0-0-0', position: { x: 15, y: 20 }, destroyedByUnit: '2-0' }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Regiment.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/Regimental Reinforcements.*D6/);
});

test('Skulls for the Skull Throne! opens a central choice and preserves active Blessings', async ({ page }) => {
  const rule = 'Skulls for the Skull Throne!';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Berzerker Warband'],
    roster: [{ name: 'Berzerkers', models: [{ ...profile, keywords: ['WORLD EATERS', 'KHORNE BERZERKERS'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    khorneBlessings: { 1: { round: 1, dice: [], active: ['Unbridled Bloodlust', 'Total Carnage'], finished: true } },
    skullThroneBlessing: { owner: 1, unit: '1-0' } });
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: /Blessings of Khorne.*1 CP/ }).click();
  await expect(prompt.getByText(/Кубы/)).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  const options = prompt.getByRole('button', { name: /[23]×[1-6]/ });
  if (await options.count()) {
    await options.first().click();
    expect(result()?.state.khorneBlessings?.[1]?.active).toHaveLength(3);
  } else {
    await prompt.getByRole('button', { name: 'Пропустить', exact: true }).click();
    expect(result()?.state.khorneBlessings?.[1]?.active).toHaveLength(2);
  }
  await expect(prompt).toHaveCount(0);
});

for (const { rule, detachment, name, keywords } of [
  { rule: 'Drawn to the Slaughter', detachment: 'Cult of Blood', name: 'Jakhals', keywords: ['WORLD EATERS', 'JAKHALS'] },
  { rule: 'Reinforcements!', detachment: 'Combined Arms', name: 'Regiment', keywords: ['ASTRA MILITARUM', 'INFANTRY', 'REGIMENT'] },
]) test(rule + ' returns a full-strength unit to Strategic Reserves from its central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name, models: [{ ...profile, keywords }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase: 2,
    setup: { sideWinner: 2, defender: 2, ready: [1, 2] },
    models: own.models?.map(model => ({ ...model, wounds: 0, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:2', models: [{ id: own.models![0].id, position: { x: 20, y: 20 } }] } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: name + ' · 2 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.setup?.formations?.[1].reserves).toEqual([1]);
  expect(result()?.state.models?.find(model => model.id === '1-1-0-0')?.wounds).toBe(profile.wounds);
  await expect(dialog).toHaveCount(0);
});

test('Bloody Vengeance shows the destroyed unit and the marked enemy in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cult of Blood'],
    roster: [{ name: 'Prince', models: [{ ...profile, keywords: ['WORLD EATERS', 'MONSTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Destroyer', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index ? model.wounds : 0,
      position: { x: index ? 26 : 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:2', models: [
      { id: ready.models![0].id, position: { x: 20, y: 20 }, destroyedByUnit: '2-0' },
    ] } });
  const dialog = page.getByRole('dialog', { name: 'Bloody Vengeance' });
  await dialog.getByRole('button', { name: 'Prince → Destroyer · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.bloodyVengeancePrey?.[1]).toEqual(['2-0']);
  await expect(dialog).toHaveCount(0);
});

test('Daemontide opens the central selector and enters the model return flow', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Khorne Daemonkin'], roster: [
    { name: 'Caller', models: [{ ...profile, keywords: ['WORLD EATERS'] }] },
    { name: 'Flesh Hounds', models: [{ ...profile, keywords: ['BLOOD LEGIONS', 'BEAST'], count: 2 }] },
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models?.map((model, index) => ({ ...model, wounds: index === 2 ? 0 : model.wounds,
      position: index === 2 ? null : { x: 20 + 4 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'Daemontide' })
    .getByRole('button', { name: 'Caller → Flesh Hounds · BEAST · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.reanimation?.queue[0]).toMatchObject({ unit: '1-1', rule: 'Daemontide', remaining: 1 });
});

for (const [rule, detachment, faction] of [
  ['Endless Pursuit of Violence', 'Goretrack Onslaught', 'WORLD EATERS'],
  ['Duty is Never Done', 'Gauntlet Task Force', 'ADEPTUS ASTARTES'],
] as const) test(rule + ' embarks from the closing Fight prompt', async ({ page }) => {
  const start = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Infantry', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
    { name: 'Rhino', models: [{ ...profile, keywords: [faction, 'TRANSPORT', 'VEHICLE'],
      transport: { capacity: 6, accepts: [faction] } }] },
  ] }).state;
  const result = await mountMatch(page, { ...start, firstPlayer: 1, active: 1, round: 1, phase: 4,
    fighting: { phase: '1:1:4', used: ['1-0'], eligible: ['1-0'] },
    pending: { type: 'transition', reaction: null, approvals: [2] },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    models: start.models?.map((model, index) => ({ ...model, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Infantry → Rhino · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.setup?.formations?.[1].passengers).toEqual([{ unit: 0, transport: '1-1-0-0' }]);
  await expect(dialog).toHaveCount(0);
});

for (const [detachment, faction, targetX, destinationX] of [
  ['Goretrack Onslaught', 'WORLD EATERS', 26, 24.5], ['Gauntlet Task Force', 'ADEPTUS ASTARTES', 33, 23.75],
] as const) test(detachment + ' stages Aggressive Disembarkation from the radial menu', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Passengers', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
    { name: 'Rhino', models: [{ ...profile, name: 'Rhino', keywords: [faction, 'RHINO', 'TRANSPORT', 'VEHICLE'],
      transport: { capacity: 6, accepts: [faction] } }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 0, transport: '1-1-0-0' }] }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, position: model.id === '1-0-0-0' ? null :
      { x: model.owner === 2 ? targetX : 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Rhino 1-1-/ }).click();
  await page.getByRole('button', { name: 'Aggressive Disembarkation · Passengers · 1 CP', exact: true }).click();
  const mode = page.getByLabel('Режим высадки');
  await expect(mode).toHaveValue('aggressive');
  const board = page.getByLabel('Игровое поле').first();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await board.click({ position: { x: box!.width * destinationX / 60, y: box!.height * 20 / 44 } });
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.find(model => model.id === '1-0-0-0')?.position?.x).toBeGreaterThan(destinationX - 0.3);
});

for (const { rule, faction, detachment, cost } of [
  { rule: 'Burning Vengeance', faction: 'ADEPTUS ASTARTES', detachment: "Forgefather's Seekers", cost: 1 },
  { rule: 'Blazing Ire', faction: 'ADEPTA SORORITAS', detachment: 'Bringers of Flame', cost: 2 },
]) test(rule + ' selects a passenger in the radial menu and opens return fire after landing', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Rhino', models: [{ ...profile, keywords: [faction, 'TRANSPORT', 'VEHICLE'], transport: { capacity: 6, accepts: [faction] } }] },
    { name: 'Chosen squad', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
    { name: 'Other squad', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    setup: { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [1, 2].map(unit => ({ unit, transport: '1-0-0-0' })) }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, position: model.id === '1-0-0-0' ? { x: 20, y: 20 } :
      model.owner === 2 ? { x: 27, y: 20 } : null })), scores: { 1: { cp: cost, primary: 0, secondary: 0 } } };
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const offered = withRecordedMatchRandom([1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rhino · ' + rule, exact: true }).click();
  await page.getByRole('button', { name: rule + ' · Chosen squad · ' + cost + ' CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  await expect(page.getByRole('button', { name: /Other squad.*Rapid Disembark/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Chosen squad · Rapid Disembark', exact: true }).click();
  const board = page.getByLabel('Игровое поле').first();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await board.click({ position: { x: box!.width * 22 / 60, y: box!.height * 20 / 44 } });
  expect(activeProximityShot(result()!.state, 1)?.target).toBe('2-0');
});

test('Reactive Disembarkation puts passengers on the board before offering attack approval again', async ({ page }) => {
  const rule = 'Reactive Disembarkation';
  const faction = 'EMPEROR’S CHILDREN';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Rapid Evisceration'], roster: [
    { name: 'Rhino', models: [{ ...profile, keywords: [faction, 'TRANSPORT'], transport: { capacity: 6, accepts: [faction] } }] },
    { name: 'Passengers', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    setup: { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 1, transport: '1-0-0-0' }] }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, position: model.id === '1-0-0-0' ? { x: 20, y: 20 } :
      model.owner === 2 ? { x: 30, y: 20 } : null })), scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  await page.getByRole('button', { name: /Reactive Disembarkation.*Rhino.*1 CP/ }).click();
  await page.getByRole('button', { name: 'Passengers · Rapid Disembark', exact: true }).click();
  const board = page.getByLabel('Игровое поле').first();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await board.click({ position: { x: box!.width * 20 / 60, y: box!.height * 25 / 44 } });
  expect(result()?.state.proximityMove).toBeUndefined();
  expect(result()?.state.pending?.type).toBe('shot');
});

for (const rule of ['Righteous Blows', 'Rites of Fire']) test(rule + ' shows the Battle-shock target choice at the center of the board', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Bringers of Flame'],
    roster: [{ name: 'Battle Sisters', models: [{ ...profile, keywords: ['ADEPTA SORORITAS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: rule === 'Righteous Blows' ? 4 : 2,
    models: ready.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 20 : 24, y: 20 } })),
    postShotChoice: [{ owner: 1, source: '1-0-0-0', rule, targets: ['2-0'] }] };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: rule });
  await expect(prompt.getByRole('button', { name: 'Пропустить' })).toHaveCount(0);
  await prompt.getByRole('button', { name: 'Opponent', exact: true }).click();
  expect(result()?.state.postShotChoice).toBeUndefined();
});

test('Devastating Reprise offers the Seraphim and the enemy hit by the Exorcist', async ({ page }) => {
  const rule = 'Devastating Reprise';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Chorus of Condemnation'], roster: [
    { name: 'Exorcist', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'EXORCIST'] }] },
    { name: 'Seraphim', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'FLY', 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy squad', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 3, y: 20 } })),
    shootingCompletionStratagemWindow: { unit: '1-0', phase: '1:1:2', hits: ['2-0'] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Seraphim.*Enemy squad.*1 CP/ }).click();
  expect(result()?.state.rosterStratagemEffects?.['Attack boost enemy:1-1']).toBe('2-0');
});

test('Divine Intervention lets the owner discard specific Miracle dice in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'], roster: [
    { name: 'Canoness', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'CHARACTER'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    miracleDice: { 1: [{ id: 1, value: 2 }, { id: 2, value: 6 }] } };
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, killed);
  const prompt = page.getByRole('dialog', { name: 'Divine Intervention' });
  await prompt.getByRole('button', { name: 'Miracle die 2', exact: true }).first().click();
  await prompt.getByRole('button', { name: /Применить.*1 CP/ }).click();
  expect(result()?.state.miracleDice?.[1]?.map(die => die.id)).not.toContain(1);
  expect(result()?.state.miracleDice?.[1]?.map(die => die.id)).toContain(2);
  expect(result()?.state.willOfIron?.[0]?.discardedMiracles).toBe(1);
});

test('Light of the Emperor can bless a Jump Pack unit during the opponent Command phase', async ({ page }) => {
  const rule = 'Light of the Emperor';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'],
    roster: [{ name: 'Seraphim', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'INFANTRY', 'JUMP PACK'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase: 0,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Seraphim', exact: true }).click();
  await prompt.getByRole('button', { name: /Seraphim.*2 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Shield of Faith offers the injured unit and a nearby Jump Pack unit in the central prompt', async ({ page }) => {
  const rule = 'Shield of Faith';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'], roster: [
    { name: 'Sisters', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'INFANTRY'] }] },
    { name: 'Seraphim', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'INFANTRY', 'JUMP PACK'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    shieldOfFaithWindow: { unit: '1-0', phase: '1:2:2' } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: rule });
  await expect(prompt.getByRole('button', { name: /Sisters.*1 CP/ })).toBeVisible();
  await prompt.getByRole('button', { name: /Seraphim.*1 CP/ }).click();
  expect(result()?.state.rosterStratagemEffects?.[rule + ':1-1']).toBe('1:2:2');
});

test('Devoted Duellists pays once for three selected Character units into the same enemy', async ({ page }) => {
  const rule = 'Devoted Duellists';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Slaanesh’s Chosen'],
    roster: ['First Lord', 'Second Lord', 'Third Lord'].map(name => ({ name, models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'] }] })) }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy squad', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 3, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  for (const name of ['First Lord', 'Second Lord', 'Third Lord']) await prompt.getByRole('checkbox', { name }).check();
  await prompt.getByRole('button', { name: /Enemy squad.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(Object.values(result()?.state.rosterStratagemEffects ?? {}).filter(effect => effect === rule)).toHaveLength(3);
});

for (const rule of ['Heightened Jealousy', 'Diabolic Majesty']) test(rule + ' appears in the Favoured Champions prompt after a claim', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Slaanesh’s Chosen'],
    roster: [{ name: 'Lord Exultant', models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy squad', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 3, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, favouredChampions: { 1: { unit: '1-0', claimedTurn: 3 } },
    rosterStratagemEffects: { 'Favoured Champions kill:1-0': '1:1:2', 'Favoured Champions changed:1-0': '1:1:2' } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: 'Favoured Champions' });
  await prompt.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const retreat of [true, false]) test((retreat ? 'Cut Down the Weak' : 'Ecstatic Slaughter') + ' offers a valid charge in the central prompt', async ({ page }) => {
  const rule = retreat ? 'Cut Down the Weak' : 'Ecstatic Slaughter';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [retreat ? 'Peerless Bladesmen' : 'Carnival of Excess'],
    roster: [
      { name: 'Charger', models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'] }] },
      { name: 'Daemonettes', models: [{ ...profile, keywords: ['LEGIONS OF EXCESS'] }] },
    ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: retreat ? 1 : 4,
    models: ready.models?.map((model, index) => ({ ...model,
      position: [{ x: 20, y: 20 }, { x: 19, y: 23 }, { x: 25, y: 20 }][index] })),
    scores: { 1: { cp: retreat ? 2 : 1, primary: 0, secondary: 0 } },
    outOfPhaseCharge: { owner: 1, rule, trigger: retreat ? '2-0' : '1-1' } };
  if (retreat) state.fallBacks = { '2-0': { turn: 4, mode: 'ordered', moved: true } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: rule });
  if (!retreat) await prompt.getByRole('button', { name: 'Enemy', exact: true }).click();
  await prompt.getByRole('button', { name: /Charger.*[12] CP/ }).click();
  expect(result()?.state.charges?.['1-0']?.targets).toEqual(['2-0']);
});

test('Staged Death offers a slain Harlequin’s return in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ghosts of the Webway'], roster: [
    { name: 'Shadowseer', models: [{ ...profile, name: 'Shadowseer', wounds: 5, keywords: ['HARLEQUINS', 'CHARACTER'] }] },
  ] }).state;
  const board: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 2, round: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const slain = applyAction(board, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, slain);
  await page.getByRole('dialog', { name: 'Staged Death' }).getByRole('button', { name: /Вернуть.*1 CP/ }).click();
  expect(result()?.state.willOfIron?.[0]?.wounds).toBe(3);
});

test('Bloody Dance offers a Harlequin charge against the selected enemy', async ({ page }) => {
  const rule = 'Bloody Dance';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ghosts of the Webway'], roster: [
    { name: 'Troupe', models: [{ ...profile, keywords: ['HARLEQUINS', 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, applyAction(state, [], 2, { type: 'request' }).state);
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Enemy', exact: true }).click();
  await prompt.getByRole('button', { name: /Troupe.*1 CP/ }).click();
  expect(result()?.state.charges?.['1-0']?.targets).toEqual(['2-0']);
});

test('Flyin’ Headbutt offers a nearby enemy instead of the Deadly Demise roll', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Flyboyz'], roster: [
    { name: 'Dakkajet', models: [{ ...profile, name: 'Dakkajet', keywords: ['ORKS', 'AIRCRAFT'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, phase: 2, round: 1,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index ? model.wounds : 0, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, deadlyDemise: ['1-0-0-0'] });
  const prompt = page.getByRole('dialog', { name: 'Deadly Demise' });
  await prompt.getByRole('button', { name: /Headbutt.*Enemy.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0].position).toBeNull();
});

test('Fail-safe Detonator offers explicit die values on the Deadly Demise prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Retaliation Cadre'], roster: [
    { name: 'Battlesuit', models: [{ ...profile, keywords: ['T’AU EMPIRE', 'BATTLESUIT'], rules: ['Deadly Demise D3'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, phase: 2, round: 1,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index ? model.wounds : 0, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } }, deadlyDemise: ['1-0-0-0'] });
  const prompt = page.getByRole('dialog', { name: 'Deadly Demise' });
  await expect(prompt.getByRole('button', { name: 'Fail-safe Detonator · 6 · 2 CP' })).toBeVisible();
  await prompt.getByRole('button', { name: 'Fail-safe Detonator · 1 · 2 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.deadlyDemiseDamage).toBeUndefined();
});

test('Lords of Dread Spiteful Demise can be applied from the central Deadly Demise prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lords of Dread'], roster: [
    { name: 'Knight', models: [{ ...profile, keywords: ['CHAOS KNIGHTS', 'CHARACTER'], rules: ['Deadly Demise 3'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, lost);
  const prompt = page.getByRole('dialog', { name: 'Deadly Demise' });
  await prompt.getByRole('button', { name: 'Spiteful Demise · 4+ · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.deadlyDemise).toEqual(['1-0-0-0']);
});

test('Avenge the Masters names the killer in a central prompt and marks it on selection', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Iconoclast Fiefdom'], roster: [
    { name: 'Knight', models: [{ ...profile, name: 'Knight', keywords: ['CHAOS KNIGHTS'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  lost.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const result = await mountMatch(page, lost);
  await page.getByRole('dialog', { name: 'Avenge the Masters!' }).getByRole('button', { name: 'Knight → Enemy · 1 CP' }).click();
  expect(result()?.state.bloodyVengeancePrey?.[1]).toEqual(['2-0']);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Vengeance of the Machine Cult names the eligible Mechanicus unit and the killer', async ({ page }) => {
  const rule = 'Vengeance of the Machine Cult';
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questor Forgepact'], roster: [
    { name: 'Knight', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'] }] },
    { name: 'Skitarii Rangers', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  lost.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const result = await mountMatch(page, lost);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Skitarii Rangers → Enemy · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.rosterStratagemEffects?.[rule + ':1:2-0']).toBe('battle');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Pterrorshades becomes selectable after an enemy fails Battle-shock', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Traitoris Lance'], roster: [
    { name: 'Knight', models: [{ ...profile, name: 'Knight', keywords: ['CHAOS KNIGHTS'], wounds: 6 }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...profile, wounds: 8 }] },
  ] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, wounds: 3, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const failed = applyAction(state, [], 2, { type: 'rollBattleShock', id: '2-0-0-0', dice: [1, 1] }).state;
  const result = await mountMatch(page, failed);
  await page.getByRole('dialog', { name: 'Pterrorshades' }).getByRole('button', { name: 'Knight → Enemy · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain('Pterrorshades');
});

test('Dark Sacrifice prompts for the Damned unit and the Knight that will heal', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Iconoclast Fiefdom'], roster: [
    { name: 'Cultists', models: [{ ...profile, name: 'Cultist', keywords: ['DAMNED'], wounds: 8 }] },
    { name: 'Knight', models: [{ ...profile, name: 'Knight', keywords: ['CHAOS KNIGHTS'], wounds: 16 }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 1 ? 2 : model.wounds, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: 'Dark Sacrifice' }).getByRole('button', { name: 'Cultists → Knight · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  const [cultist, knight] = result()!.state.models!;
  expect(8 - cultist.wounds).toEqual(knight.wounds - 2);
});

test('Crushed Like Vermin offers payment against the infantry crossed during movement', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lords of Dread'], roster: [
    { name: 'Knight', models: [{ ...profile, name: 'Knight', keywords: ['CHAOS KNIGHTS', 'CHARACTER'], rules: ['Titanic Strides'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Infantry', models: [{ ...profile, keywords: ['INFANTRY'], wounds: 12 }] },
  ] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2.5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const moved = applyAction(state, [], 1, { type: 'reformUnit', id: '1-0-0-0', moves: [{ id: '1-0-0-0', position: { x: 26, y: 20 } }] }).state;
  const result = await mountMatch(page, moved);
  await page.getByRole('dialog', { name: 'Crushed Like Vermin' }).getByRole('button', { name: 'Infantry · 2-0 · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain('Crushed Like Vermin');
});

test('Animalistic Rage is selectable before the destroyed War Dog rolls Deadly Demise', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Houndpack Lance'], roster: [
    { name: 'War Dog', models: [{ ...profile, name: 'War Dog', keywords: ['CHAOS KNIGHTS', 'WAR DOG'], rules: ['Deadly Demise 3'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 8, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const result = await mountMatch(page, destroyed);
  await page.getByRole('dialog', { name: 'Deadly Demise' }).getByRole('button', { name: 'Animalistic Rage · Стрельба → Enemy · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.deadlyDemise).toBeUndefined();
  expect(result()?.state.proximityMove?.trigger).toBe('2-0');
});

test('EMP Grenades shows the enemy vehicle and the eligible Kroot unit in a central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Kroot Hunting Pack'], roster: [
    { name: 'Kroot', models: [{ ...profile, keywords: ['KROOT', 'GRENADES'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Vehicle', models: [{ ...profile, keywords: ['VEHICLE'] }] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, phase: 2, round: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const result = await mountMatch(page, shot);
  await page.getByRole('dialog', { name: 'EMP Grenades' }).getByRole('button', { name: 'Kroot · 1 CP' }).click();
  expect(result()?.state.rosterStratagemEffects?.['EMP Grenades:2-0']).toBe('1:2:2');
});

test('Infested War Zone offers the destroyed Gretchin in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Runt Swarm'], roster: [
    { name: 'Gretchin', models: [{ ...profile, keywords: ['ORKS', 'GRETCHIN'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, phase: 2, round: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, models: own.models?.map(model => ({ ...model, wounds: 0, position: null })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:2', models: [{ id: '1-0-0-0', position: { x: 20, y: 20 }, destroyedByUnit: '2-0' }] } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: 'Infested War Zone' }).getByRole('button', { name: /Gretchin.*2 CP/ }).click();
  expect(result()?.state.setup?.formations?.[1]?.reserves).toEqual([1]);
});

for (const [rule, detachment, keywords, phase] of [
  ['Machine Superiority', 'Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE'], 0],
  ['Transcendent Cogitation', 'Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE'], 0],
  ['Aggressor Imperative', 'Rad-Zone Corps', ['SKITARII', 'BATTLELINE'], 1],
  ['Litany of the Electromancer', 'Data-psalm Conclave', ['CULT MECHANICUS', 'ELECTRO-PRIESTS'], 2],
  ['Priority Reclamation', 'Explorator Maniple', ['ADEPTUS MECHANICUS'], 4],
  ['Repolarised Augurs', 'Cohort Acquisitus', ['RECON AUGURY'], 1],
  ['Marshal the Defence', 'Gate Warden Lance', ['IMPERIAL KNIGHTS'], 1],
  ['Ground-shaking Strides', 'Dominus Foebreakers', ['IMPERIAL KNIGHTS', 'DOMINUS'], 1],
  ['Drive Them Out!', 'Gate Warden Lance', ['IMPERIAL KNIGHTS'], 2],
  ['Steadfast Superiority', 'Gate Warden Lance', ['IMPERIAL KNIGHTS'], 4],
  ['Titanic Bombardment', 'Gate Warden Lance', ['IMPERIAL KNIGHTS', 'TITANIC'], 2],
  ['Honoured to Serve', 'Throne-bonded Outriders', ['IMPERIAL KNIGHTS', 'ARMIGER'], 2],
  ['Point-Blank Barrage', 'Freeblade Company', ['IMPERIAL KNIGHTS', 'VEHICLE'], 2],
] as const) test(rule + ' presents its printed activation and CP payment', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Source', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const active = rule === 'Repolarised Augurs' ? 2 : 1;
  const period = '1:' + active + ':' + phase;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active, phase, round: 1, phaseOpening: period,
    ...(rule === 'Honoured to Serve' ? { shootingCompletionStratagemWindow: { unit: '1-0', phase: period } } : {}),
    ...(rule === 'Priority Reclamation' ? { fightMovement: { phase: period, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
      fighting: { phase: period, used: ['1-0'], eligible: ['1-0'] } } : {}),
    acquisitionObjectives: { 1: { index: 0, turn: 2 } },
    layout: { id: 'gate', name: 'Gate', terrain: [], objectives: rule === 'Steadfast Superiority' || rule === 'Titanic Bombardment' ?
      [{ name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } }] :
      [{ name: 'Gate', marker: { x: 28, y: 20 } }] },
    ...(rule === 'Steadfast Superiority' || rule === 'Titanic Bombardment' ? { knightFoundations: { 1: [0, 1] } } : {}),
    models: ready.models?.map((model, index) => ({ ...model, position: {
      x: 20 + index * (rule === 'Litany of the Electromancer' ? 6 : rule === 'Steadfast Superiority' ? 1 : 14), y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  if (rule === 'Honoured to Serve') {
    await dialog.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
    expect(result()?.state.scores?.[1]?.cp).toBe(0);
    return;
  }
  if (rule === 'Repolarised Augurs') {
    await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
    await dialog.getByRole('button', { name: 'Source', exact: true }).click();
  } else {
    if (rule === 'Machine Superiority' || rule === 'Transcendent Cogitation') {
      await page.getByRole('dialog', { name: 'Auto-divinatory Targeting' }).getByRole('button', { name: 'Пропустить' }).click();
    }
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  }
  await dialog.getByRole('button', { name: /Source.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Reactive Safeguard displays the eligible transport in the charge reaction dialog', async ({ page }) => {
  const rule = 'Reactive Safeguard';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Explorator Maniple'], roster: [
    { name: 'Defender', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS', 'INFANTRY'] }] },
    { name: 'Dunerider', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS', 'TRANSPORT'],
      transport: { capacity: 6, accepts: ['ADEPTUS MECHANICUS'] } }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, phase: 3, round: 1,
    layout: { id: 'gate', name: 'Gate', terrain: [], objectives: [{ name: 'Gate', marker: { x: 20, y: 20 } }] },
    acquisitionObjectives: { 1: { index: 0, turn: 2 } },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map((model, index) => ({ ...model, position: index === 1 ? { x: 20, y: 23 } : { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const pending = applyAction(state, [], 2, { type: 'rollCharge', id: state.models![2].id, targets: ['1-0'] }).state;
  const result = await mountMatch(page, pending);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Defender.*Dunerider.*1 CP/ }).click();
  expect(result()?.state.models?.[0]?.position).toBeNull();
});

test('Neural Lash selects a shocked Armiger from the central stratagem chooser', async ({ page }) => {
  const rule = 'Neural Lash';
  const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Throne-bonded Outriders'], roster: [
    { name: 'Titanic Knight', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'] }] },
    { name: 'Armiger', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 6 * index, y: 20 }, battleShocked: index === 1 })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Titanic Knight', exact: true }).click();
  await dialog.getByRole('button', { name: /Titanic Knight.*Armiger.*1 CP/ }).click();
  expect(result()?.state.models?.[1].battleShocked).toBe(false);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Helm Conditioning shows the extended Bondsman target in the radial menu', async ({ page }) => {
  const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Throne-bonded Outriders'], roster: [
    { name: 'Knight Errant', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS'], rules: ['Errant’s Duty'] }] },
    { name: 'Armiger', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 10 + 16 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Helm Conditioning · Armiger · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.bondsmanGrants?.['1-1-0-0']?.source).toBe('1-0-0-0');
});

for (const [detachment, cost] of [['Valourstrike Lance', 2], ['Freeblade Company', 1]] as const) {
  test('Full Tilt displays the CP cost for ' + detachment, async ({ page }) => {
    const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
      roster: [{ name: 'Armiger', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] }] }).state;
    const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
      models: ready.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
      scores: { 1: { cp: cost, primary: 0, secondary: 0 } } });
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: `Full Tilt · ${cost} CP`, exact: true }).click();
    await page.getByRole('dialog', { name: 'Full Tilt' }).getByRole('button', { name: `Armiger · ${cost} CP`, exact: true }).click();
    await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
  });
}

test('Fortress of Intimidation appears at the start of the enemy Charge phase', async ({ page }) => {
  const rule = 'Fortress of Intimidation';
  const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Gate Warden Lance'],
    roster: [{ name: 'Knight', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'] }] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3, phaseOpening: '1:2:3',
    knightFoundations: { 1: [0, 1] }, layout: { id: 'line', name: 'Defensive line', terrain: [], objectives: [
      { name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } },
    ] }, models: ready.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Knight', exact: true }).click();
  await dialog.getByRole('button', { name: 'Knight · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, phase] of [['Virtue of Courage', 4], ['Exemplar’s Wisdom', 2], ['Thin Their Ranks', 2],
  ['Mantle of the Mentor', 2], ['Squires of the Hunt', 4]] as const) {
  test(rule + ' offers the bonded Armiger in the central prompt', async ({ page }) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Spearhead-at-Arms'], roster: [
      { name: 'Knight', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'TITANIC'] }] },
      { name: 'Bonded Armiger', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] },
      { name: 'Unbonded Armiger', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] },
    ] }).state;
    const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
    const reserve = rule === 'Squires of the Hunt';
    const exemplars = rule === 'Exemplar’s Wisdom';
    const active = reserve ? 2 : 1;
    const period = `1:${active}:${phase}`;
    const result = await mountMatch(page, { ...ready, firstPlayer: 1, active, phase, round: 1,
      phaseOpening: reserve || exemplars ? undefined : period,
      ...(reserve ? { pending: { type: 'transition', approvals: [], reaction: null }, setup: { sideWinner: 1, ready: [1, 2] } } : {}),
      ...(exemplars ? { shootingCompletionStratagemWindow: { unit: '1-0', phase: period, hits: ['2-0'] } } : {}),
      bondsmanGrants: { '1-1-0-0': { source: '1-0-0-0', turn: 2, rule: 'Errant’s Duty' } },
      models: ready.models?.map((model, index) => ({ ...model, position: { x: reserve && index === 1 ? 6 : 15 + index * 4, y: 20 } })),
      scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
    const dialog = page.getByRole('dialog', { name: rule });
    if (exemplars) await dialog.getByRole('button', { name: `${rule} · Knight`, exact: true }).click();
    else {
      if (rule === 'Mantle of the Mentor') await page.getByRole('dialog', { name: 'Thin Their Ranks' }).getByRole('button', { name: 'Пропустить' }).click();
      await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
      await dialog.getByRole('button', { name: 'Knight', exact: true }).click();
    }
    await expect(dialog.getByRole('checkbox', { name: 'Unbonded Armiger', exact: true })).toHaveCount(0);
    await dialog.getByRole('checkbox', { name: 'Bonded Armiger', exact: true }).check();
    await dialog.getByRole('button', { name: /1 CP/, exact: false }).click();
    await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
    if (reserve) expect(result()?.state.setup?.formations?.[1].reserves).toEqual([1]);
    else expect(result()?.state.rosterStratagemEffects?.[rule + ':1-1']).toBe(period);
  });
}

test('Clandestine Reposition is offered during the opponent’s end-of-turn transition', async ({ page }) => {
  const rule = 'Clandestine Reposition';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cohort Acquisitus'],
    roster: [{ name: 'Infiltrators', models: [{ ...profile, keywords: ['SICARIAN', 'INFILTRATORS'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, phase: 4, round: 1,
    pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Infiltrators.*1 CP/ }).click();
  expect(result()?.state.setup?.formations?.[1]?.reserves).toEqual([0]);
});

test('Mobile Vector attaches the selected Lord to eligible Terminators on the map', async ({ page }) => {
  const rule = 'Mobile Vector';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Contagion'],
    roster: [
      { name: 'Lord of Virulence', models: [{ ...profile, keywords: ['DEATH GUARD', 'CHARACTER'] }] },
      { name: 'Deathshroud Terminators', models: [{ ...profile, keywords: ['DEATH GUARD', 'TERMINATOR'] }] },
    ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, phase: 1, round: 1,
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Mobile Vector · 1 CP', exact: true }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Lord of Virulence.*Deathshroud Terminators.*1 CP/ }).click();
  expect(result()?.state.models?.map(model => model.id)).toContain('1-1-1-0');
});

test('Smeared With Filth selects an enemy that fought the destroyed Poxwalkers', async ({ page }) => {
  const rule = 'Smeared With Filth';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shamblerot Vectorium'],
    roster: [{ name: 'Poxwalkers', models: [{ ...profile, keywords: ['POXWALKERS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Killer', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, phase: 4, round: 1,
    models: ready.models?.map(model => ({ ...model, wounds: model.owner === 1 ? 0 : model.wounds,
      position: model.owner === 1 ? null : { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:4', models: [{ id: '1-0-0-0', position: { x: 20, y: 21 }, destroyedByUnit: '2-0' }] } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Poxwalkers.*Killer.*1 CP/ }).click();
  expect(result()?.state.rosterStratagemEffects?.[rule + ' victim:2-0']).toBe('battle');
});

test('Blighted Land offers in-range terrain when the player closes Movement', async ({ page }) => {
  const rule = 'Blighted Land';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Mortarion’s Hammer'],
    roster: [{ name: 'Vehicle', models: [{ ...profile, keywords: ['DEATH GUARD', 'VEHICLE'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, phase: 1, round: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    pending: { type: 'transition', approvals: [], reaction: null }, scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    layout: { id: 'terrain', name: 'Rubble', objectives: [], terrain: [{ name: 'Rubble', category: 'light', height: 1,
      platforms: [], polygon: [{ x: 25, y: 21 }, { x: 29, y: 21 }, { x: 29, y: 24 }, { x: 25, y: 24 }] }] } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Vehicle.*1.*2 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, detachment, name, keywords, cost] of [
  ['Persistent Pests', 'Tallyband Summoners', 'Nurglings', ['NURGLINGS'], 1],
  ['Join the Hunt', 'Kroot Hunting Pack', 'Kroot', ['KROOT', 'INFANTRY'], 2],
] as const) test(rule + ' offers the destroyed squad in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name, models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, phase: 2, round: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, models: own.models?.map(model => ({ ...model, wounds: 0, position: null })),
    scores: { 1: { cp: cost, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:2', models: [{ id: '1-0-0-0', position: { x: 20, y: 20 } }] } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: name + ' · ' + cost + ' CP' }).click();
  expect(result()?.state.setup?.formations?.[1]?.reserves).toEqual([1]);
});

test('Pinpoint Counter-offensive shows both the casualty and its killer', async ({ page }) => {
  const rule = 'Pinpoint Counter-offensive';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Mont’ka'],
    roster: [{ name: 'Pathfinder Team', models: [{ ...profile, keywords: ['T’AU EMPIRE', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Killer', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, phase: 2, round: 1,
    models: ready.models?.map(model => ({ ...model, wounds: model.owner === 1 ? 0 : model.wounds,
      position: model.owner === 1 ? null : { x: 30, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    manualStratagemCasualties: { phase: '1:2:2', models: [{ id: '1-0-0-0', position: { x: 20, y: 20 }, destroyedByUnit: '2-0' }] } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Pathfinder Team → Killer · 1 CP' }).click();
  expect(result()?.state.bloodyVengeancePrey?.[1]).toEqual(['2-0']);
});

for (const [rule, detachment, keywords] of [
  ['Simultaneous Contamination', 'Paragons of Putrescence', ['DEATH GUARD', 'CHARACTER']],
  ['Holy Avarice', 'Lords of the Forge', ['ADEPTUS MECHANICUS', 'TECH-PRIEST']],
  ['Microdrone Support', 'Advanced Acquisition Cadre', ['T’AU EMPIRE', 'PATHFINDER TEAM', 'INFANTRY']],
] as const) test(rule + ' is playable immediately after marking the unit’s action on the map', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Character', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, phase: 2, round: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })), scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const token = page.getByRole('button', { name: /^Ranger 1-0-/ });
  await token.click();
  await page.getByRole('button', { name: 'Экшен', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: /Character.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Leechspore Eruption selects a wounded source and a nearby enemy on the map', async ({ page }) => {
  const rule = 'Leechspore Eruption';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Virulent Vectorium'],
    roster: [{ name: 'Source', models: [{ ...profile, keywords: ['DEATH GUARD'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Quarry', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, phase: 0, round: 1,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 1 : model.wounds, position: { x: 20 + index * 3, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: /Leechspore Eruption.*Quarry.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(rule);
});

test('Circle of Sanctuary applies the reserve-denial aura from the chosen Character', async ({ page }) => {
  const rule = 'Circle of Sanctuary';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Banishers'], roster: [
    { name: 'Brotherhood Champion', models: [{ ...profile, name: 'Brotherhood Champion', keywords: ['GREY KNIGHTS', 'CHARACTER'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase: 1, phaseOpening: '1:2:1',
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Выбрать отряд' }).click();
  await prompt.getByRole('button', { name: 'Brotherhood Champion', exact: true }).click();
  await prompt.getByRole('button', { name: /Brotherhood Champion.*12.*1 CP/ }).click();
  expect(result()?.state.rosterStratagemEffects?.[rule + ' bearer:1-0-0-0']).toBe('1:2:1');
});

for (const [rule, detachment, keywords] of [
  ['A Challenge Met', 'Spectacle of Spite', ['DRUKHARI', 'WYCH CULT']],
  ['Fool’s Flight', 'Blood Legion', ['LEGIONES DAEMONICA', 'KHORNE']],
  ['Unnatural Aggression', 'Cursed Legion', ['NECRONS', 'INFANTRY']],
  ['No Escape', 'Shadowkeepers', ['ADEPTUS CUSTODES', 'INFANTRY']],
  ['Selfless Service', 'Emissaries Imperatus', ['ADEPTUS CUSTODES', 'INFANTRY']],
] as const) test(rule + ' offers the eligible unit a reactive charge', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Charger', models: [{ ...profile, keywords: [...keywords] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: rule === 'Unnatural Aggression' || rule === 'Selfless Service' ? 3 : 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    fallBacks: { '2-0': { turn: 4, mode: 'ordered', moved: true } },
    outOfPhaseCharge: { owner: 1, rule, trigger: '2-0' } });
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Enemy', exact: true }).click();
  await prompt.getByRole('button', { name: new RegExp('Charger.*' + (rule === 'Selfless Service' ? 1 : 2) + ' CP') }).click();
  expect(result()?.state.charges?.['1-0']?.targets).toEqual(['2-0']);
});

test('Plague of Woes offers payment before the first Battle-shock and then lists a different target', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Plague Legion'],
    roster: [{ name: 'Plague host', models: [{ ...profile, keywords: ['LEGIONES DAEMONICA', 'NURGLE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster',
    roster: ['First enemy', 'Second enemy'].map(name => ({ name, models: [{ ...profile, leadership: 7 }] })) }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 3, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const miasma = page.getByRole('dialog', { name: 'Melancholic Miasma' });
  await miasma.getByRole('button', { name: 'Plague of Woes · Plague host · 1 CP' }).click();
  await miasma.getByRole('button', { name: 'First enemy', exact: true }).click();
  await page.getByRole('dialog', { name: 'Результат Battle-shock' }).getByRole('button', { name: 'Продолжить' }).click();
  const plague = page.getByRole('dialog', { name: 'Plague of Woes' });
  await expect(plague.getByRole('button', { name: 'First enemy', exact: true })).toHaveCount(0);
  await plague.getByRole('button', { name: 'Second enemy', exact: true }).click();
  expect(result()?.label).toContain('Plague of Woes');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Spiteful Demise is offered centrally before the Deadly Demise roll', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shadow Legion'],
    roster: [{ name: 'Daemon', models: [{ ...profile, keywords: ['LEGIONES DAEMONICA', 'SLAANESH'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const id = ready.models![0].id;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4,
    models: ready.models?.map(model => model.owner === 1 ? { ...model, position: null, wounds: 0 } :
      { ...model, position: { x: 21, y: 20 } }),
    manualStratagemCasualties: { phase: '1:2:4', models: [{ id, position: { x: 20, y: 20 } }] },
    deadlyDemise: [id], scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: 'Spiteful Demise' });
  await prompt.getByRole('button', { name: 'Daemon → Enemy · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.deadlyDemise).toContain(id);
});

test('Synergistic Empowerment grants a nearby model CRYPTEK via the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
    { name: 'Cryptek', models: [{ ...profile, name: 'Cryptek', keywords: ['NECRONS', 'CRYPTEK'] }] },
    { name: 'Warrior', models: [{ ...profile, name: 'Warrior', keywords: ['NECRONS', 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2, phaseOpening: '1:1:2',
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'Synergistic Empowerment' }).getByRole('button', { name: 'Cryptek → Warrior · 1 CP' }).click();
  await page.getByRole('button', { name: /^Warrior 1-1-/ }).click({ modifiers: ['Alt'] });
  await expect(page.getByRole('region', { name: 'Профиль модели' }).getByText(/INFANTRY.*CRYPTEK/)).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Hyperphasic Recall moves the surviving Infantry token from its old position to the Monolith', async ({ page }) => {
  const rule = 'Hyperphasic Recall';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'], roster: [
    { name: 'Infantry', models: [{ ...profile, name: 'Infantry', keywords: ['NECRONS', 'INFANTRY'], count: 2 }] },
    { name: 'Monolith', models: [{ ...profile, name: 'Monolith', keywords: ['NECRONS', 'MONOLITH', 'VEHICLE'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] }, scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 1 ? 0 : model.wounds,
      position: index === 1 ? null : { x: [25, 26, 15, 36][index], y: 20 } })),
    rosterStratagemEffects: { [rule + ' trigger:1-0']: '1:2:2' } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Infantry → Monolith · 2 CP' }).click();
  const field = page.getByLabel('Игровое поле');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: bounds.width * 19 / 60, y: bounds.height / 2 } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.state.hyperphasicRecall).toBeUndefined();
  expect(result()?.state.models?.[0].position?.x).toBeLessThan(22);
});

test('Golden Light of the Moiraides is offered on a legal reserve arrival', async ({ page }) => {
  const rule = 'Golden Light of the Moiraides';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Dread Host'], roster: [
    { name: 'Reserve', models: [{ ...profile, name: 'Reserve', keywords: ['ADEPTUS CUSTODES', 'TERMINATOR'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    models: ready.models?.map(model => ({ ...model, position: model.owner === 2 ? { x: 35, y: 20 } : null })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Reserve · Reserve · 1-0-0-0', exact: true }).click();
  const field = page.getByLabel('Игровое поле');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: bounds.width / 20, y: bounds.height / 2 } });
  await page.getByRole('button', { name: 'Выход из резерва · ' + rule + ' · 2 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0].position).toBeTruthy();
  expect(result()?.label).toContain(rule);
});

test('Arcane Focus shows all Psychic test dice and allows the 3D6 reroll before resolving', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Grand Coven'], roster: [
    { name: 'Sorcerer', models: [{ ...profile, keywords: ['THOUSAND SONS', 'PSYKER'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    cabalRitual: { owner: 1, source: '1-0-0-0', rule: 'Doombolt', dice: [1, 2, 3], focusPending: true } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: 'Doombolt' });
  await expect(prompt.getByText(/1 \+ 2 \+ 3/)).toBeVisible();
  await prompt.getByRole('button', { name: 'Arcane Focus · перебросить 3D6 · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain('Arcane Focus');
});

test('Gift of Change offers the fallen Character and records its exact location', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warpmeld Pact'], roster: [
    { name: 'Sorcerer', models: [{ ...profile, name: 'Sorcerer', keywords: ['THOUSAND SONS', 'PSYKER', 'CHARACTER'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, lost);
  await page.getByRole('dialog', { name: 'Gift of Change' }).getByRole('button', { name: 'Sorcerer · 1 CP' }).click();
  expect(result()?.state.giftOfChange?.[0]?.origin).toEqual({ x: 20, y: 20 });
});

test('Blessed Transmutations offers a Psyker and its eligible Tzaangors through the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warpmeld Pact'], roster: [
    { name: 'Sorcerer', models: [{ ...profile, name: 'Sorcerer', keywords: ['THOUSAND SONS', 'PSYKER'] }] },
    { name: 'Tzaangors', models: [{ ...profile, name: 'Tzaangor', keywords: ['TZAANGORS'], count: 2 }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 2 ? 0 : model.wounds,
      position: index === 2 ? null : { x: 20 + 5 * index, y: 20 } })), scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'Blessed Transmutations' }).getByRole('button', { name: 'Sorcerer → Tzaangors · 1 CP' }).click();
  expect(result()?.state.reanimation?.queue[0]?.eligibleModels).toEqual(['1-1-0-1']);
});

for (const [rule, detachment, keywords] of [
  ['Unwavering Phalanx', 'Rubricae Phalanx', ['THOUSAND SONS', 'RUBRIC MARINES']],
  ['Warpflame Gargoyles', 'Warpforged Cabal', ['THOUSAND SONS', 'VEHICLE']],
] as const) test(rule + ' shows the engaged unit after the enemy completes its charge', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Defender', models: [{ ...profile, keywords: [...keywords] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    charges: { '2-0': { phase: '1:2:3', dice: [6, 6], targets: ['1-0'], successful: true, moved: false } } };
  const moved = applyAction(state, [], 2, { type: 'reformUnit', id: '2-0-0-0', moves: [{ id: '2-0-0-0', position: { x: 21.5, y: 20 } }] }).state;
  const result = await mountMatch(page, moved);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Defender · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(rule);
});

test('Gilded Champion offers the used datasheet ability in the central prompt', async ({ page }) => {
  const ability = 'Archeotech Teleport‑shunter (Once per battle, per unit)';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Auric Champions'], roster: [
    { name: 'Captain', models: [{ ...profile, name: 'Captain', rules: [ability], keywords: ['ADEPTUS CUSTODES', 'CHARACTER'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    models: ready.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 20 : 35, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const used = applyAction(state, [], 1, { type: 'returnToReserves', id: '1-0-0-0', mode: 'reserve', source: { kind: 'datasheet', rule: ability } }).state;
  const result = await mountMatch(page, used);
  await page.getByRole('dialog', { name: 'Gilded Champion' }).getByRole('button', { name: 'Использовать · 1 CP' }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(ability);
});

test('Enemies Without Number offers the Archon a new eligible target', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Kabalite Cartel'], roster: [
    { name: 'Archon', models: [{ ...profile, keywords: ['DRUKHARI', 'ARCHON', 'WARLORD'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Tank', models: [{ ...profile, keywords: ['VEHICLE'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, phase: 0, round: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    murderousAgenda: { 1: { mode: 'Sow Fear and Terror', target: '2-1', completed: true } },
    rosterStratagemEffects: { 'Completed Contract:1': '1:1:0' } });
  const prompt = page.getByRole('dialog', { name: 'Enemies Without Number' });
  await prompt.getByRole('button', { name: /Show of Strength.*Tank.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.murderousAgenda?.[1]).toEqual({ mode: 'Show of Strength', target: '2-0' });
});

test('Postmortality offers the Pain tokens available to return the Haemonculus', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Covenite Coterie'], roster: [
    { name: 'Haemonculus', models: [{ ...profile, name: 'Haemonculus', wounds: 4, keywords: ['DRUKHARI', 'HAEMONCULUS', 'CHARACTER'] }] },
  ] }).state;
  const onBoard: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 2, round: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, painTokens: { 1: 2 } };
  const killed = applyAction(onBoard, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, killed);
  const prompt = page.getByRole('dialog', { name: 'Postmortality' });
  await prompt.getByRole('button', { name: /2 Pain.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.painTokens?.[1]).toBe(0);
});

test('Sustained by Agony offers the wounded daemon in the central prompt', async ({ page }) => {
  const rule = 'Sustained by Agony';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Carnival of Excess'],
    roster: [
      { name: 'Slayer', models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN'] }] },
      { name: 'Fiend', models: [{ ...profile, wounds: 5, keywords: ['LEGIONS OF EXCESS'] }] },
    ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 }, wounds: index ? 1 : model.wounds })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, rosterStratagemEffects: { 'Carnival kill phase:1-0': '1:1:4' } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Slayer.*Fiend.*1 CP/ }).click();
  expect(result()?.state.models?.[1].wounds).toBe(4);
});

test('On to the Next offers the transport and winning unit at the end of Fight', async ({ page }) => {
  const rule = 'On to the Next';
  const faction = 'EMPEROR’S CHILDREN';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Rapid Evisceration'], roster: [
    { name: 'Rhino', models: [{ ...profile, keywords: [faction, 'TRANSPORT'], transport: { capacity: 6, accepts: [faction] } }] },
    { name: 'Slayer', models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 4,
    pending: { type: 'transition', approvals: [], reaction: null },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, rosterStratagemEffects: { 'Fight kill phase:1-1': '1:1:4' } };
  const result = await mountMatch(page, state);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Slayer.*Rhino.*1 CP/ }).click();
  expect(result()?.state.setup?.formations?.[1]?.passengers).toEqual([{ unit: 1, transport: '1-0-0-0' }]);
});

test('Fury Unleashed offers Berzerkers only and follows their landing with a Surge prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Goretrack Onslaught'], roster: [
    { name: 'Rhino', models: [{ ...profile, name: 'Rhino', keywords: ['WORLD EATERS', 'RHINO', 'TRANSPORT', 'VEHICLE'],
      transport: { capacity: 6, accepts: ['WORLD EATERS'] } }] },
    { name: 'Berzerkers', models: [{ ...profile, keywords: ['WORLD EATERS', 'KHORNE BERZERKERS', 'INFANTRY'] }] },
    { name: 'Jakhals', models: [{ ...profile, keywords: ['WORLD EATERS', 'JAKHALS', 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    setup: { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [1, 2].map(unit => ({ unit, transport: '1-0-0-0' })) }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, position: model.id === '1-0-0-0' ? { x: 20, y: 20 } :
      model.owner === 2 ? { x: 27, y: 20 } : null })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, hit);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Rhino.*Unrelenting Advance/ }).click();
  await page.getByRole('button', { name: 'Fury Unleashed · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  await expect(page.getByRole('button', { name: /Jakhals.*Rapid Disembark/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Berzerkers · Rapid Disembark', exact: true }).click();
  const board = page.getByLabel('Игровое поле').first();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await board.click({ position: { x: box!.width * 22 / 60, y: box!.height * 20 / 44 } });
  expect(result()?.state.proximityMove?.options[0].rule).toBe('Fury Unleashed Surge');
});

test('Brazen Idol is selected on one monster after choosing the army Idol in the center', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cult of Blood'], roster: [
    { name: 'Prince', models: [{ ...profile, name: 'Prince', keywords: ['WORLD EATERS', 'MONSTER'] }] },
    { name: 'Jakhals', models: [{ ...profile, keywords: ['WORLD EATERS', 'JAKHALS'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0',
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'Idols of Khorne' }).getByRole('button', { name: 'Idol of Burning Wrath', exact: true }).click();
  await page.getByRole('button', { name: /^Prince 1-0-/ }).click();
  await page.getByRole('button', { name: 'Brazen Idol · Idol of Blessed Blood · 2 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.khorneIdols?.[1].active).toBe('Idol of Burning Wrath');
  expect(result()?.state.brazenIdol?.['1-0'].active).toBe('Idol of Blessed Blood');
});

test('A Worthy Skull spends CP and chooses a Blood Tithe blessing in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Khorne Daemonkin'],
    roster: [{ name: 'Prince', models: [{ ...profile, keywords: ['WORLD EATERS', 'MONSTER'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    bloodTithe: { 1: { points: 1, active: [] } }, worthySkullOffer: { owner: 1, unit: '1-0' } });
  const dialog = page.getByRole('dialog', { name: 'A Worthy Skull' });
  await dialog.getByRole('button', { name: 'Prince · D3 BTP · 1 CP', exact: true }).click();
  await dialog.getByRole('button', { name: 'Enraged Abjuration · 2 BTP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.bloodTithe?.[1].active).toEqual(['Enraged Abjuration']);
  await expect(dialog).toHaveCount(0);
});

for (const rule of ['Daemonic Fury', 'Blessing of Burning Blood'] as const) test(rule + ' selects a pair in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Khorne Daemonkin'], roster: [
    { name: 'Prince', models: [{ ...profile, keywords: ['WORLD EATERS', 'MONSTER'] }] },
    { name: 'Bloodletters', models: [{ ...profile, keywords: ['BLOOD LEGIONS'] }] },
  ] }).state;
  const openFight = rule === 'Daemonic Fury';
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, round: 1, active: openFight ? 1 : 2, phase: openFight ? 4 : 2,
    phaseOpening: openFight ? '1:1:4' : undefined, scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })) };
  const initialState = openFight ? state : applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const result = await mountMatch(page, initialState);
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Bloodletters → Prince · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (openFight) expect(result()?.state.daemonicFury?.['1-0']).toBeTruthy();
  else expect(result()?.state.phaseDefences?.[rule + ':1-0']?.save).toBe(5);
  await expect(dialog).toHaveCount(0);
});

test('Summoned by Slaughter opens the reserve placement directly from the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Khorne Daemonkin'], roster: [
    { name: 'Prince', models: [{ ...profile, name: 'Prince', keywords: ['WORLD EATERS', 'MONSTER'] }] },
    { name: 'Bloodletters', models: [{ ...profile, name: 'Bloodletter', keywords: ['BLOOD LEGIONS', 'BLOODLETTERS'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 2, phase: 2,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [1], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, wounds: model.id === '1-0-0-0' ? 0 : model.wounds,
      position: model.id === '1-0-0-0' ? { x: 29, y: 20 } : model.owner === 2 ? { x: 20, y: 20 } : null })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    summonedSlaughterWindow: { phase: '2:2:2', origins: [{ id: '1-0-0-0', position: { x: 29, y: 20 } }] } });
  await page.getByRole('dialog', { name: 'Summoned by Slaughter' })
    .getByRole('button', { name: 'Bloodletters → Prince · 1 CP', exact: true }).click();
  const board = page.getByLabel('Игровое поле').first();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await board.click({ position: { x: box!.width * 30 / 60, y: box!.height * 20 / 44 } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.find(model => model.id === '1-1-0-0')?.position?.x).toBeGreaterThan(29);
});

for (const rule of ['Hasty Extraction', 'Move Out', 'Combat Embarkation'] as const) test(rule + ' embarks the selected unit from its central prompt', async ({ page }) => {
  const tau = rule === 'Combat Embarkation';
  const faction = tau ? 'T’AU EMPIRE' : 'ASTRA MILITARUM';
  const passenger = tau ? 'Pathfinder Team' : 'Cadians';
  const transport = tau ? 'Devilfish' : 'Chimera';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [tau ? 'Kauyon' : 'Mechanised Assault'], roster: [
    { name: passenger, models: [{ ...profile, keywords: [faction, 'INFANTRY'] }] },
    { name: transport, models: [{ ...profile, keywords: [faction, 'VEHICLE', 'TRANSPORT'],
      transport: { capacity: 6, accepts: [faction] } }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const charge = rule !== 'Move Out';
  const state: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: charge ? 3 : 4,
    setup: { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    models: ready.models?.map(model => ({ ...model, position: {
      x: model.owner === 2 ? 30 : 20, y: model.id === '1-1-0-0' ? 22 : 20,
    } })),
    pending: charge ? null : { type: 'transition', approvals: [2], reaction: null, endTurn: true },
    charges: charge ? { '2-0': { phase: '1:2:3', successful: true, moved: false, dice: [6, 6] } } : undefined,
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, charge ?
    applyAction(state, [], 2, { type: 'chooseChargeTargets', id: '2-0-0-0', targets: ['1-0'] }).state : state);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: passenger + ' → ' + transport + ' · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.setup?.formations?.[1].passengers).toEqual([{ unit: 0, transport: '1-1-0-0' }]);
  if (charge) expect(result()?.state.combatEmbarkation?.changed).toBe(true);
});

test('Death Begets Vengeance marks the enemy that destroyed the Death Company unit', async ({ page }) => {
  const rule = 'Death Begets Vengeance';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Wrath of the Doomed'],
    roster: [{ name: 'Death Company', models: [{ ...profile, keywords: ['DEATH COMPANY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 1 : model.wounds, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [victim, attacker] = state.models!;
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: victim.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([6, 6, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Свернуть' }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Enemy · 1 CP' }).click();
  await expect.poll(() => result()?.state.postShotEffects?.['2-0']?.[0]?.rule).toBe(rule);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Power of the Machine Spirit offers normal and snap return fire at half strength', async ({ page }) => {
  const rule = 'Power of the Machine Spirit';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["Medusa's Wrath"],
    roster: [{ name: 'Dreadnought', models: [{ ...profile, wounds: 8, keywords: ['ADEPTUS ASTARTES', 'VEHICLE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 4 : model.wounds, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [victim, attacker] = state.models!;
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: victim.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Свернуть' }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await expect(prompt.getByRole('button', { name: 'Enemy · Snap shooting · 1 CP' })).toBeVisible();
  await prompt.getByRole('button', { name: 'Enemy · Normal shooting · 1 CP' }).click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
  expect(activeProximityShot(result()!.state, 1)?.target).toBe('2-0');
  expect(activeProximityShot(result()!.state, 1)?.snapShooting).toBeUndefined();
});

test('Hail of Vengeance offers return fire at the squad that inflicted casualties', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Devastator Brethren'],
    roster: [{ name: 'Devastators', models: [{ ...profile, count: 2, keywords: ['ADEPTUS ASTARTES'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 1 : model.wounds, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const [victim, , attacker] = state.models!;
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: victim.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([6, 6, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  expect(offered.postShotChoice?.[0]?.rule).toBe('Hail of Vengeance');
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Свернуть' }).click();
  await page.getByRole('dialog', { name: 'Hail of Vengeance' }).getByRole('button', { name: /Enemy.*2 CP/ }).click();
  expect(activeProximityShot(result()!.state, 1)?.target).toBe('2-0');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Sanctified Immolation is paid and resolved from the Deadly Demise dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'],
    roster: [{ name: 'Transport', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'VEHICLE'], rules: ['Deadly Demise 2'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...profile, wounds: 8 }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 4 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [destroyed, target] = opening.models!;
  const pending = applyAction(opening, [], 1, { type: 'destroyModels', ids: [destroyed.id] }).state;
  const result = await mountMatch(page, pending);
  const dialog = page.getByRole('dialog', { name: /Deadly Demise/ });
  await dialog.getByRole('button', { name: /Sanctified Immolation.*1 CP/ }).click();
  await expect(dialog.getByRole('button', { name: /Нанести смертельные раны.*Sanctified Immolation/ })).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  await dialog.getByRole('button', { name: /Нанести смертельные раны/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.models?.find(model => model.id === target.id)?.wounds).toBe(6);
  expect(result()?.label).toContain('Sanctified Immolation');
});

test('Vengeful Animus sets a destroyed vehicle’s Deadly Demise die to six', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["Medusa's Wrath"],
    roster: [{ name: 'Dreadnought', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'VEHICLE'], rules: ['Deadly Demise 2'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...profile, wounds: 8 }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 4 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [destroyed, target] = opening.models!;
  const pending = applyAction(opening, [], 1, { type: 'destroyModels', ids: [destroyed.id] }).state;
  const result = await mountMatch(page, pending);
  const dialog = page.getByRole('dialog', { name: /Deadly Demise/ });
  await dialog.getByRole('button', { name: /Vengeful Animus.*1 CP/ }).click();
  await dialog.getByRole('button', { name: /Vengeful Animus/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.models?.find(model => model.id === target.id)?.wounds).toBe(6);
  expect(result()?.label).toMatch(/D6: 6.*Vengeful Animus/);
});

test('Shield of Denial offers 5+ against mortal wounds for a Righteous unit', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Faith'],
    roster: [{ name: 'Sacresants', models: [{ ...profile, keywords: ['ADEPTA SORORITAS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy',
    models: [{ ...profile, weapons: [{ ...profile.weapons![0], keywords: ['DEVASTATING WOUNDS'] }] }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    righteousPurpose: { 1: { turn: 2, units: ['1-0'] } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = opening.models!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const roll = withEvaluationSeed(260, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, roll);
  const dialog = page.getByRole('dialog', { name: 'Shield of Denial' });
  await dialog.getByRole('button', { name: 'FNP 5+ · 1 CP' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.lastShot?.dicePools?.[0]?.feelNoPain[0].threshold).toBe(5);
});

test('Microscarab Swarm shows the Immortals’ invulnerable threshold in the defence prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'],
    roster: [{ name: 'Immortals', models: [{ ...profile, keywords: ['INFANTRY', 'IMMORTALS'] },
      { ...profile, sourceUnit: 'Cryptek', keywords: ['CRYPTEK', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: model.owner === 2 ? 35 : 20 + 2 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const defender = opening.models!.find(model => model.owner === 1)!;
  const attacker = opening.models!.find(model => model.owner === 2)!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  const payment = page.getByRole('button', { name: /Microscarab Swarm.*Immortals.*1 CP.*Invulnerable 4\+/ });
  await payment.click();
  await expect(payment).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Crucible of Battle is offered on a declared manual attack within six inches', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["Forgefather's Seekers"],
    roster: [{ name: 'Infantry', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 7 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const plan = applyAction(opening, [], 1, { type: 'declareManualAttack', id: opening.models![0].id, targets: ['2-0'] }).state;
  const result = await mountMatch(page, plan);
  const prompt = page.getByRole('dialog', { name: 'Crucible of Battle' });
  await prompt.getByRole('button', { name: /Crucible of Battle.*Infantry.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.manualAttack?.targets).toEqual(['2-0']);
});

test('Stun Grenades opens during the opponent’s phase and picks its target on the board', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Hereticus, Purgation Force'],
    roster: [{ name: 'Arbites', models: [{ ...profile, keywords: ['ADEPTUS ARBITES'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [{ ...profile, keywords: ['INFANTRY'] }] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2, phaseOpening: '1:2:2',
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 8 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: 'Stun Grenades' });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Arbites', exact: true }).click();
  await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
  await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  await dialog.getByRole('button', { name: /Arbites.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.postShotEffects?.['2-0']?.[0]?.rule).toBe('Stun Grenades');
});

test('Boundless Zeal offers a choice of shooting or charging after Fall Back', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'],
    roster: [{ name: 'Sisters', models: [{ ...profile, keywords: ['ADEPTA SORORITAS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 2.5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const source = opening.models![0];
  const draft = applyAction(opening, [], 1, { type: 'declareFallBack', id: source.id, mode: 'ordered' }).state;
  const retreated = applyAction(draft, [], 1, { type: 'finishFallBack', unit: '1-0',
    moves: [{ id: source.id, position: { x: 16, y: 20 } }] }).state;
  const result = await mountMatch(page, retreated);
  const dialog = page.getByRole('dialog', { name: 'Стратагема после Fall Back' });
  await expect(dialog.getByRole('button', { name: /Boundless Zeal.*Стрельба.*1 CP/ })).toBeVisible();
  await dialog.getByRole('button', { name: /Boundless Zeal.*Чардж.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.fallBacks?.['1-0']?.chargeAfter).toBe(true);
  expect(result()?.state.fallBacks?.['1-0']?.shootAfter).toBeUndefined();
});

test('Overloaded Safeguards offers shooting and charging while declaring Fall Back', async ({ page }) => {
  const rule = 'Overloaded Safeguards';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lords of the Forge'],
    roster: [{ name: 'Priest', models: [{ ...profile, keywords: ['TECH-PRIEST'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const draft = applyAction(opening, [], 1, { type: 'declareFallBack', id: opening.models![0].id, mode: 'ordered' }).state;
  const result = await mountMatch(page, draft);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Overloaded Safeguards.*1 CP/ }).click();
  expect(result()?.state.fallBacks?.['1-0']).toMatchObject({ shootAfter: true, chargeAfter: true });
});

test('In the Shadow of Giants offers action eligibility while declaring Fall Back', async ({ page }) => {
  const rule = 'In the Shadow of Giants';
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questor Forgepact'],
    roster: [{ name: 'Skitarii Rangers', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS'] }] },
      { name: 'Knight Errant', models: [{ ...profile, keywords: ['IMPERIAL KNIGHTS', 'VEHICLE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map(model => ({ ...model, position: model.id.startsWith('1-1-') ? null : { x: model.owner === 1 ? 20 : 22, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const draft = applyAction(opening, [], 1, { type: 'declareFallBack', id: opening.models![0].id, mode: 'ordered' }).state;
  const result = await mountMatch(page, draft);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /In the Shadow of Giants.*1 CP/ }).click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
  expect(unitActionPermissions({ ...result()!.state, phase: 2 }, '1-0').retreated).toBe(true);
});

test('Guided Retreat offers a Halo Override hazard reroll with its source visible', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Haloscreed Battle Clade'],
    roster: [{ name: 'Skitarii', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 2 * index, y: 20 } })),
    haloOverrides: { 1: { turn: 2, mode: 'Muted Servomotors', targets: ['1-0'] } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const draft = applyAction(opening, [], 1, { type: 'declareFallBack', id: opening.models![0].id, mode: 'desperate' }).state;
  const result = await mountMatch(page, draft);
  await page.getByRole('dialog', { name: 'Guided Retreat', exact: true })
    .getByRole('button', { name: /Guided Retreat.*1 CP/ }).click();
  const hazard = page.getByRole('dialog', { name: 'Desperate Escape', exact: true });
  await expect(hazard.getByText('Guided Retreat', { exact: true })).toBeVisible();
  await hazard.getByRole('button', { name: /^Куб 1:/ }).click();
  await hazard.getByRole('button', { name: 'Перебросить выбранные кубы' }).click();
  await expect(hazard).toHaveCount(0);
  expect(result()?.label).toContain('Guided Retreat');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const card of [
  { rule: 'Mobile Lethality', detachment: 'Spearpoint Task Force', keywords: ['ADEPTUS ASTARTES'], benefit: 'Стрельба' },
  { rule: 'Unflinching Determination', detachment: 'Sacred Champions', keywords: ['CELESTIAN SACRESANTS'], benefit: 'Стрельба и чардж' },
  { rule: 'Omnilocked Strafing', detachment: 'Skyshroud Spearhead', keywords: ['NECRONS', 'MOUNTED'], benefit: 'Стрельба' },
  { rule: 'Urgent Metamorphosis', detachment: 'Tools of Torment', keywords: ['HAEMONCULUS COVENS'], benefit: 'Чардж' },
  { rule: 'Raking Pass', detachment: 'Murdertalon Raiders', keywords: ['HERETIC ASTARTES', 'INFANTRY', 'FLY'], benefit: 'Чардж' },
  { rule: 'Sculpting the Stage', detachment: 'Exhibition of Slaughter', keywords: ['WYCH CULT'], benefit: 'Действия миссий' },
]) test(card.rule + ' offers its effect when the unit declares Fall Back', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Retreating unit', models: [{ ...profile, keywords: card.keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 2 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const draft = applyAction(opening, [], 1, { type: 'declareFallBack', id: opening.models![0].id, mode: 'ordered' }).state;
  const result = await mountMatch(page, draft);
  const prompt = page.getByRole('dialog', { name: card.rule, exact: true });
  await prompt.getByRole('button', { name: card.rule + ' · ' + card.benefit + ' · 1 CP' }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.fallBacks?.['1-0']?.moved).toBe(false);
  expect(result()?.state.fallBacks?.['1-0']?.shootAfter).toBe(card.benefit.startsWith('Стрельба') ? true : undefined);
  expect(result()?.state.fallBacks?.['1-0']?.chargeAfter).toBe(card.benefit === 'Чардж' || card.benefit.endsWith('чардж') ? true : undefined);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, detachment, keywords] of [
  ['Sculpting the Stage', 'Exhibition of Slaughter', ['DRUKHARI', 'WYCH CULT']],
  ['Mobile Lethality', 'Spearpoint Task Force', ['ADEPTUS ASTARTES']],
  ['Unflinching Determination', 'Sacred Champions', ['CELESTIAN SACRESANTS']],
  ['Carry Forth the Faithful', 'Bringers of Flame', ['ADEPTA SORORITAS', 'TRANSPORT']],
] as const) test(rule + ' is offered before rolling Advance', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Advancing unit', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(state, [], 1, { type: 'rollAdvance', id: state.models![0].id }).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Стратагема перед броском Advance' })
    .getByRole('button', { name: rule + ' · Advancing unit · 1 CP' }).click();
  expect(result()?.state.advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Neural Overload offers all four Override modes and applies the chosen mode', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Haloscreed Battle Clade'],
    roster: [{ name: 'Skitarii', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS', 'INFANTRY'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: 'Neural Overload', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: 'Neural Overload' });
  await prompt.getByRole('button', { name: 'Skitarii', exact: true }).click();
  await expect(prompt.getByRole('button', { name: /Skitarii.*1 CP/ })).toHaveCount(4);
  await prompt.getByRole('button', { name: /Skitarii.*Microactuator Bracing.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  const updated = result()!.state;
  expect(updated.scores?.[1]?.cp).toBe(0);
  expect(boardModelProfile(updated, updated.models![0])?.toughness).toBe(4);
});

test('Precision Onslaught opens its decision before the charge dice are visible', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Eradication Cohort'],
    roster: [{ name: 'Sicarians', models: [{ ...profile, keywords: ['ADEPTUS MECHANICUS', 'SICARIAN'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(state, [], 1, { type: 'rollCharge', id: state.models![0].id, targets: ['2-0'] }).state;
  expect(offered.charges?.['1-0']).toBeUndefined();
  const result = await mountMatch(page, offered);
  const prompt = page.getByRole('dialog', { name: 'Precision Onslaught' });
  await prompt.getByRole('button', { name: 'Precision Onslaught · 1 CP' }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.charges?.['1-0']?.dice).toHaveLength(2);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const rule of ['No Barrier to Retribution', 'Knights of Iron', 'Upstoppable Advance', 'Flawless Riders',
  'Fenrisian Ferocity'] as const) test(rule + ' offers Mobile when declaring a charge', async ({ page }) => {
  const card = attackBoostStratagems[rule];
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Charger', models: [{ ...profile, keywords: [...card.keywords, ...(card.keywordGroups?.[0] ?? [])] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(state, [], 1, { type: 'rollCharge', id: state.models![0].id, targets: ['2-0'] }).state;
  expect(offered.charges?.['1-0']).toBeUndefined();
  const result = await mountMatch(page, offered);
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  const updated = result()!.state;
  expect(updated.charges?.['1-0']?.dice).toHaveLength(2);
  expect(boardModelProfile(updated, updated.models![0])?.keywords).toContain('MOBILE');
  expect(updated.scores?.[1]?.cp).toBe(0);
});

test('Cynosure of Eradication offers its conditional Fight opening selection in the Power Matrix', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Canoptek Court'],
    roster: [{ name: 'Cryptek', models: [{ ...profile, keywords: ['NECRONS', 'CRYPTEK'] }] }] }).state;
  const bounds = (left: number, right: number) => [{ x: left, y: 1 }, { x: right, y: 1 }, { x: right, y: 39 }, { x: left, y: 39 }];
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase: 4, phaseOpening: '1:2:4',
    setup: { defender: 1, sideWinner: 1, ready: [] },
    layout: { id: 'matrix', name: 'Matrix', objectives: [], terrain: [], zones: { defender: bounds(1, 22), attacker: bounds(36, 59) } },
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: 'Cynosure of Eradication' });
  await prompt.getByRole('button', { name: 'Выбрать отряд' }).click();
  await prompt.getByRole('button', { name: 'Cryptek', exact: true }).click();
  await prompt.getByRole('button', { name: /Cryptek.*2 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const card of [
  { rule: 'Potentiality Syphon', detachment: 'Cryptek Conclave', keywords: ['NECRONS', 'CRYPTEK'], active: 2 as const },
  { rule: 'Reanimation Crypts', detachment: 'Hypercrypt Legion', keywords: ['NECRONS', 'WARLORD'], active: 1 as const },
]) test(card.rule + ' heals its permitted unit through the roster stratagem dialog', async ({ page }) => {
  const reserves = card.active === 1;
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Bearer', models: [{ ...profile, keywords: card.keywords }] },
      { name: 'Reserve', models: [{ ...profile, keywords: ['NECRONS'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: card.active, round: 1, phase: 0,
    setup: { defender: 1, sideWinner: 1, ready: [], formations: {
      1: { reserves: [1], pointLimit: 2000, passengers: [] },
      2: { reserves: [], pointLimit: 2000, passengers: [] },
    } },
    layout: { id: 'healing', name: 'Healing', terrain: [], objectives: [{ name: 'Centre', marker: { x: 20, y: 20 } }] },
    models: own.models?.map((model, index) => ({ ...model, position: index ? null : { x: 20, y: 20 },
      wounds: 1, maxWounds: 5 })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: card.rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: card.rule });
  await prompt.getByRole('button', { name: 'Bearer', exact: true }).click();
  await prompt.getByRole('button', { name: /Bearer.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  const updated = result()!.state;
  expect(updated.scores?.[1]?.cp).toBe(0);
  expect(updated.models![reserves ? 1 : 0].wounds).toBeGreaterThanOrEqual(reserves ? 2 : 3);
  expect(updated.models![reserves ? 0 : 1].wounds).toBe(1);
});

test('Burst of Speed rolls and stages a Normal move during Movement closing approval', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Infantry'],
    roster: [{ name: 'Cadians', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'INFANTRY'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1,
    pending: { type: 'transition', approvals: [], reaction: null },
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 }, movementUsed: { phase: '1:1:1', distance: 1 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: 'Burst of Speed' });
  await prompt.getByRole('button', { name: 'Выбрать отряд' }).click();
  await prompt.getByRole('button', { name: 'Cadians', exact: true }).click();
  await prompt.getByRole('button', { name: /Cadians.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.proximityMove?.options[0]).toMatchObject({ rule: 'Burst of Speed', unit: '1-0' });
  expect(result()?.state.proximityMove?.options[0]?.limit).toBeGreaterThanOrEqual(1);
});

test('Endless Servitude prompts before confirming the end of the Fight phase', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Starshatter Arsenal'],
    roster: [{ name: 'Immortals', models: [{ ...profile, keywords: ['NECRONS', 'INFANTRY'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 4,
    pending: { type: 'transition', approvals: [], reaction: null },
    layout: { id: 'healing', name: 'Healing', terrain: [], objectives: [{ name: 'Centre', marker: { x: 20, y: 20 } }] },
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 }, wounds: 1, maxWounds: 5 })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: 'Endless Servitude' });
  await prompt.getByRole('button', { name: 'Выбрать отряд' }).click();
  await prompt.getByRole('button', { name: 'Immortals', exact: true }).click();
  await prompt.getByRole('button', { name: /Immortals.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.models?.[0].wounds).toBeGreaterThan(1);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Pounce on the Prey opens centrally after transport passengers disembark', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skysplinter Assault'],
    roster: [{ name: 'Passengers', models: [{ ...profile, keywords: ['DRUKHARI', 'INFANTRY'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1, disembarkStratagemWindow: '1-0',
    arrivals: { '1-0': { round: 1, active: 1, phase: 1, method: 'transport', afterTransportNormal: true, rapid: true } },
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: 'Pounce on the Prey' });
  await prompt.getByRole('button', { name: 'Pounce on the Prey · 1 CP' }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.arrivals?.['1-0']?.transportCharge).toBe('Pounce on the Prey');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const source of ['Inspired Command', 'Snap To It'] as const) test(source + ' selects and pays for an order from the officer token', async ({ page }) => {
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum',
    detachments: [guardOrderStratagems[source].detachment], roster: [
      { name: 'Officer', models: [{ ...profile, keywords: [...guard, 'OFFICER'],
        officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
      { name: 'Troops', models: [{ ...profile, keywords: [...guard, 'REGIMENT'] }] },
    ] }).state;
  const phase = source === 'Snap To It' ? 1 : 0;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase, phaseOpening: '1:2:' + phase,
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: source + ' · 1 CP', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: source });
  await prompt.getByRole('combobox', { name: 'Приказ' }).selectOption('Take Aim!');
  await prompt.getByRole('button', { name: 'Troops', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.guardOrders?.['1-1']).toEqual(['Take Aim!']);
});

test('ordinary map charge rolls before allowing target selection', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Near', models: [profile] }, { name: 'Far', models: [profile] },
  ] }).state;
  const positions = [20, 24, 33];
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, phase: 3,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: positions[index], y: 20 } })),
  }, 1200);
  const board = page.getByLabel('Игровое поле');
  await board.getByRole('button', { name: 'Ranger 1-0-0-0', exact: true }).click();
  await page.getByRole('button', { name: 'Чардж', exact: true }).click();
  await expect(board.locator('.is-charge-target')).toHaveCount(0);
  await page.getByRole('button', { name: 'Бросить 2D6', exact: true }).click();
  await expect.poll(() => result()?.state.charges?.['1-0']?.dice).toHaveLength(2);
  expect(result()?.state.charges?.['1-0']?.targets).toBeUndefined();
  await expect(board.locator('.is-charge-target')).toHaveCount(1);
  await board.getByRole('button', { name: 'Ranger 2-0-0-0', exact: true }).click();
  await page.getByRole('button', { name: 'Подтвердить цели (1)', exact: true }).click();
  await expect.poll(() => result()?.state.charges?.['1-0']?.targets).toEqual(['2-0']);
});

test('Ensnaring Trap declares a charge from the Callidus token in the opponent’s reaction window', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Veiled Blade Elimination Force'],
    roster: [{ name: 'Callidus', models: [{ ...profile, name: 'Callidus', keywords: ['AGENTS OF THE IMPERIUM', 'INFANTRY', 'CALLIDUS ASSASSIN'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3,
    pending: { type: 'transition', approvals: [], reaction: 1 },
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const collapse = page.getByRole('dialog').getByRole('button', { name: 'Свернуть', exact: true });
  if (await collapse.isVisible()) await collapse.click();
  await page.getByRole('button', { name: /^Callidus 1-0-/ }).click();
  await page.getByRole('button', { name: 'Ensnaring Trap · 1 CP', exact: true }).click();
  await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  await page.getByRole('button', { name: 'Бросить 2D6 (1)', exact: true }).click();
  await expect.poll(() => result()?.state.charges?.['1-0']?.countercharge).toBe('ensnaringTrap');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Ordo Xenos Adaptive Tactics offers the printed Deathwatch Mission Tactics', async ({ page }) => {
  const rule = 'Adaptive Tactics';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Xenos, Alien Hunters'],
    roster: [{ name: 'Kill Team', models: [{ ...profile, keywords: ['DEATHWATCH'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models!.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Kill Team', exact: true }).click();
  await dialog.getByRole('button', { name: 'Kill Team · Malleus Tactics · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.unitDoctrines?.['1-0']).toMatchObject({ modes: ['tactical'], mission: true });
});

for (const [rule, detachment, keywords] of [
  ['Blind Grenades', 'Veiled Blade Elimination Force', ['AGENTS OF THE IMPERIUM', 'VINDICARE ASSASSIN']],
  ['Dread Crusaders', 'Vow-sworn Crusaders', ['ADEPTUS ASTARTES', 'INFANTRY']],
  ['Photon Grenades', 'Kauyon', ['T’AU EMPIRE', 'GRENADES']],
  ['Grav-inhibitor Field', 'Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT']],
] as const) test(rule + ' shows only the defending choice before the enemy charge roll', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(start, [], 2, { type: 'rollCharge', id: start.models![1].id, targets: ['1-0'] }).state;
  const result = await mountMatch(page, offered);
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule === 'Blind Grenades') expect(result()?.state.charges?.['2-0']?.penalty).toBe(2);
  else expect(result()?.state.battleShockResults?.at(-1)?.rule).toBe(rule);
});

test('Refusal to be Outdone opens after choosing an engaged target and offers the paid reroll', async ({ page }) => {
  const rule = 'Refusal to be Outdone';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Slaanesh’s Chosen'], roster: [
    { name: 'Lord Exultant', models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'] }] },
    { name: 'Engaging ally', models: [profile] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 2 ? { x: 29, y: 20 } :
      { x: model.id === '1-0-0-0' ? 20 : 29, y: model.id === '1-0-0-0' ? 20 : 21 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const declared = applyAction(state, [], 1, { type: 'rollCharge', id: '1-0-0-0', targets: ['2-0'] }).state;
  const result = await mountMatch(page, declared);
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Callous Sacrifice shows the loss count and removes a Platoon token with Delete', async ({ page }) => {
  const rule = 'Callous Sacrifice';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'], roster: [
    { name: 'Firing squad', models: [profile] },
    { name: 'Platoon', models: [{ ...profile, name: 'Platoon', keywords: ['ASTRA MILITARUM', 'PLATOON'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: [30, 20, 21][index], y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [source, platoon, target] = state.models!;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-1'] }).state;
  const pending = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 4], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const result = await mountMatch(page, resolved);
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await expect(report).toBeVisible();
  await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Предстоит снять моделей: 1');
  await dialog.getByRole('button', { name: 'Показать на карте' }).click();
  await page.getByRole('button', { name: /^Platoon 1-1-/ }).hover();
  await page.keyboard.press('Delete');
  await expect.poll(() => result()?.state.models?.find(model => model.id === platoon.id)?.wounds).toBe(0);
});

test('On My Position offers the engaged Regiment at the end of the opponent’s charge phase', async ({ page }) => {
  const rule = 'On My Position';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Bridgehead Strike'],
    roster: [{ name: 'Regiment', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'REGIMENT'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3,
    pending: { type: 'transition', approvals: [2], reaction: null },
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Regiment', exact: true }).click();
  await dialog.getByRole('button', { name: 'Regiment · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/On My Position.*3D3/);
});

test('Minefield offers its actual charge-response roll in the central prompt', async ({ page }) => {
  const rule = 'Minefield';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'],
    roster: [{ name: 'Platoon', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'PLATOON'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3, phaseOpening: '1:2:3',
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const charger = paid.models![1];
  const rolled = withRecordedMatchRandom([6, 6], () =>
    applyAction(paid, [], 2, { type: 'rollCharge', id: charger.id, targets: ['1-0'] })).state;
  const moved = applyAction(rolled, [], 2, { type: 'moveUnit', id: charger.id, position: { x: 21, y: 20 } }).state;
  const result = await mountMatch(page, moved);
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Charger · бросить кубы', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.label).toContain('Minefield · ' + state.models![0].id + ' → 2-0');
});

test('Inspirational Battle canticles selects the nearby battle-shocked Sororitas in its opening prompt', async ({ page }) => {
  const rule = 'Inspirational Battle canticles';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Chorus of Condemnation'],
    roster: ['Exorcist', 'Nearby'].map((name, index) => ({ name, models: [{
      ...profile, name, keywords: index ? ['ADEPTA SORORITAS'] : ['ADEPTA SORORITAS', 'EXORCIST'],
    }] })) }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase: 0, phaseOpening: '1:2:0',
    models: own.models!.map((model, index) => ({ ...model, battleShocked: !!index, position: { x: 20 + 5 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Exorcist', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Nearby' }).check();
  await dialog.getByRole('button', { name: 'Выбрано 1 · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.models?.[1].battleShocked).toBe(false);
});

test('Order the Advance lets the officer select nearby units for the free reroll', async ({ page }) => {
  const rule = 'Order the Advance';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Armoured Infantry'],
    roster: ['Officer', 'Nearby', 'Distant'].map((name, index) => ({ name, models: [{
      ...profile, keywords: index ? guard : [...guard, 'OFFICER'],
    }] })) }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1, phaseOpening: '1:1:1',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Officer', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Distant' })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: 'Nearby' }).check();
  await dialog.getByRole('button', { name: 'Выбрано 1 · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.rosterStratagemEffects?.[rule + ':1-1']).toBe('1:1:1');
});

test('Over the Top sends one order from the selected officer to two distant regiments', async ({ page }) => {
  const rule = 'Over the Top';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Siege Regiment'], roster: [
    { name: 'Officer unit', models: [{ ...profile, name: 'Officer', keywords: [...guard, 'OFFICER', 'INFANTRY'],
      officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
    ...['Regiment 1', 'Regiment 2'].map(name => ({ name, models: [{ ...profile, name, keywords: [...guard, 'INFANTRY', 'REGIMENT'] }] })),
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 10 + index * 10, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Officer unit', exact: true }).click();
  await dialog.getByRole('button', { name: 'Officer · 2 CP', exact: true }).click();
  await page.getByRole('button', { name: /^Officer 1-0-/ }).click();
  await page.getByRole('button', { name: 'Over the Top · Move! Move! Move!', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Regiment 1' }).check();
  await dialog.getByRole('checkbox', { name: 'Regiment 2' }).check();
  await dialog.getByRole('button', { name: 'Move! Move! Move! · выбрано 2', exact: true }).click();
  await expect.poll(() => result()?.state.guardOrders).toEqual({ '1-1': ['Move! Move! Move!'], '1-2': ['Move! Move! Move!'] });
});

test('Vox-relay offers the embarked officer and a distant transport through the carrier token', async ({ page }) => {
  const rule = 'Vox-relay';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Mechanised Assault'], roster: [
    { name: 'Officer', models: [{ ...profile, name: 'Officer', keywords: [...guard, 'OFFICER', 'INFANTRY'],
      officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
    ...['Carrier', 'Distant transport'].map(name => ({ name, models: [{ ...profile, name, keywords: [...guard, 'TRANSPORT'] }] })),
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models!.map((model, index) => ({ ...model, position: index ? { x: 10 + index * 10, y: 20 } : null })),
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 0, transport: own.models![1].id }] }, 2: { reserves: [], passengers: [] },
    } }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Officer', exact: true }).click();
  await dialog.getByRole('button', { name: 'Officer · 1 CP', exact: true }).click();
  await page.getByRole('button', { name: /^Carrier 1-1-/ }).click();
  await page.getByRole('button', { name: 'Vox-relay · Officer', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Приказ' }).selectOption('Take Aim!');
  await dialog.getByRole('button', { name: 'Distant transport', exact: true }).click();
  await expect.poll(() => result()?.state.guardOrders?.['1-2']).toEqual(['Take Aim!']);
});

test('Flexible Command lets the player include three officers in one payment', async ({ page }) => {
  const rule = 'Flexible Command';
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Combined Arms'],
    roster: Array.from({ length: 3 }, (_, index) => ({ name: 'Officer ' + (index + 1), models: [{
      ...profile, keywords: ['ASTRA MILITARUM', 'OFFICER'], officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] },
    }] })) }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  for (let index = 1; index <= 3; index++) await dialog.getByRole('checkbox', { name: 'Officer ' + index }).check();
  await dialog.getByRole('button', { name: 'Выбрано 3 · 2 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  for (let index = 0; index < 3; index++) expect(result()?.state.rosterStratagemEffects?.[rule + ':1-' + index]).toBe('1:1:0');
});

test('Coordinated Action picks a visible squadron to share the regiment’s order', async ({ page }) => {
  const rule = 'Coordinated Action';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Combined Arms'], roster: [
    { name: 'Regiment', models: [{ ...profile, keywords: [...guard, 'REGIMENT'] }] },
    { name: 'Squadron', models: [{ ...profile, keywords: [...guard, 'SQUADRON'] }] },
  ] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase: 1, phaseOpening: '1:2:1',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    guardOrders: { '1-0': ['Take Aim!'] }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Regiment', exact: true }).click();
  await dialog.getByRole('button', { name: 'Regiment + Squadron · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.rosterStratagemEffects?.[rule + ' partner:1-1']).toBe('1-0');
});

for (const { rule, detachment, keywords } of [
  { rule: 'Shadows’ Reach', detachment: 'Kabalite Agonysts', keywords: ['KABAL', 'DRUKHARI', 'INFANTRY'] },
  { rule: 'Suppressed Weapons', detachment: 'Shadowmark Talon', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] },
  { rule: 'Skyborne Surveillance', detachment: 'Darkflight Pursuit', keywords: ['RAVENWING', 'FLY'] },
  { rule: 'Purgation Push', detachment: 'Gravis Linebreaker Force', keywords: ['GRAVIS'] },
  { rule: 'Low Profile', detachment: 'Abhuman Auxiliaries', keywords: ['ASTRA MILITARUM', 'RATLINGS', 'INFANTRY'] },
]) test(rule + ' offers a paid choice after the shooting report', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Shooter', models: [{ ...profile, keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  if (rule === 'Purgation Push') state.layout = { id: 'objective', name: 'Objective', terrain: [],
    objectives: [{ name: 'Objective', marker: { x: 27, y: 20 } }] };
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: state.models![0].id, target: state.models![1].id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const result = await mountMatch(page, shot);
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: rule + ' · 1 CP' }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule === 'Skyborne Surveillance') expect(result()?.state.rosterStratagemEffects?.[rule + ':1-0']).toBe('1:1:2');
  else if (rule === 'Purgation Push') expect(result()?.state.proximityMove?.options[0]?.limit).toBe(5);
  else expect(result()?.state.rosterStratagemEffects?.[rule + ' Hidden:1-0']).toBe('3');
});

for (const detachment of ['Phobos Shock Force', 'Phobos Shadow Force']) test(detachment + ' offers Strike from the Shadows to Hidden Phobos', async ({ page }) => {
  const rule = 'Strike from the Shadows';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Phobos squad', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY', 'PHOBOS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const area = [{ x: 19, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 19, y: 22 }];
  const wall = [{ x: 19, y: 21 }, { x: 22, y: 21 }, { x: 22, y: 22 }, { x: 19, y: 22 }];
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    layout: { id: 'hidden', name: 'Hidden', objectives: [], terrainAreas: [area],
      terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: wall, platforms: [] }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await expect(page.getByRole('button', { name: rule, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Phobos squad', exact: true }).click();
  await prompt.getByRole('button', { name: /Phobos squad.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Crash Through opens a real drag route across a dense wall', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hammer of the Emperor'],
    roster: [{ name: 'Tank', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'VEHICLE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'wall', name: 'Wall fixture', objectives: [], terrain: [{ name: 'Tall wall', category: 'dense',
      polygon: [{ x: 22, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 25 }, { x: 22, y: 25 }], height: 5, platforms: [] }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Crash Through', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Crash Through' });
  await dialog.getByRole('button', { name: 'Tank', exact: true }).click();
  await dialog.getByRole('button', { name: /Tank.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  const source = page.getByRole('button', { name: /^Ranger 1-0-/ });
  await source.scrollIntoViewIfNeeded();
  const token = await source.boundingBox();
  const opponent = await page.getByRole('button', { name: /^Ranger 2-0-/ }).boundingBox();
  expect(token && opponent).toBeTruthy();
  const fromX = token!.x + token!.width / 2;
  const fromY = token!.y + token!.height / 2;
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-board-model]')?.getAttribute('data-board-model'),
    { x: fromX, y: fromY })).toBe('1-0-0-0');
  const destination = fromX + (opponent!.x + opponent!.width / 2 - fromX) * 5.5 / 12;
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(destination, fromY, { steps: 9 });
  await page.mouse.up();
  await expect.poll(() => result()?.state.models?.[0].position?.x ?? 0).toBeGreaterThan(24);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Reactive Reprisal names the responding unit and charges 2 CP in the central prompt', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Needgaârd Oathband'],
    roster: [{ name: 'Votann defender', models: [{ ...profile, keywords: ['LEAGUES OF VOTANN'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    armyFactions: { 1: 'Leagues of Votann' }, votannDoctrine: { 1: 'Fortify Takeover' },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const [receiver, foe] = opening.models!;
  const shot = applyAction(opening, [], 2, { type: 'proposeShot', attacker: foe.id, target: receiver.id, weapon: 0 }).state;
  const result = await mountMatch(page, withEvaluationSeed(1, () => applyAction(shot, [], 1, { type: 'approve' })).state);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Reactive Reprisal' });
  await expect(dialog).toContainText('Votann defender');
  await dialog.getByRole('button', { name: /Opponent.*2 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.proximityMove?.options[0]?.shooting).toBe(true);
});

test('Full-Throttle Assault allows dragging the passenger token for its rolled Charge after Rapid Disembark', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Goretrack Onslaught'],
    roster: [{ name: 'Passengers', models: [{ ...profile, keywords: ['WORLD EATERS', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const charge: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 3,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 23 + 7 * index, y: 20 } })),
    arrivals: { '1-0': { round: 1, active: 1, phase: 1, method: 'transport', rapid: true, afterTransportNormal: true,
      transportCharge: 'Full-Throttle Assault' } },
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: false } },
  };
  const result = await mountMatch(page, charge);
  const source = page.getByRole('button', { name: /^Ranger 1-0-/ });
  await source.click();
  const token = await source.boundingBox();
  const target = await page.getByRole('button', { name: /^Ranger 2-0-/ }).boundingBox();
  expect(token && target).toBeTruthy();
  const startX = token!.x + token!.width / 2;
  const startY = token!.y + token!.height / 2;
  const finishX = startX + (target!.x + target!.width / 2 - startX) * 5.4 / 7;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(finishX, startY, { steps: 8 });
  await page.mouse.up();
  const confirm = page.getByRole('button', { name: 'Подтвердить чардж', exact: true });
  if (await confirm.isEnabled()) await confirm.click();
  await expect.poll(() => result()?.state.models?.[0]?.position?.x ?? 0).toBeGreaterThan(28);
});

test('Binding Shadow selects both allied units from the board and sends them to reserve', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shadow Legion'],
    roster: [{ name: 'Heretic', models: [{ ...profile, keywords: ['SHADOW LEGION', 'HERETIC ASTARTES'] }] },
      { name: 'Daemon', models: [{ ...profile, keywords: ['SHADOW LEGION', 'LEGIONES DAEMONICA'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4,
    setup: { sideWinner: 1, ready: [1, 2] }, pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 10 + 8 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog').getByRole('button', { name: 'Свернуть' }).click();
  await page.getByRole('button', { name: 'Binding Shadow · 1 CP', exact: true }).click();
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: /^Ranger 1-1-/ }).click();
  await page.getByRole('button', { name: 'В стратегический резерв · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.setup?.formations?.[1]?.reserves).toEqual([0, 1]);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain('Binding Shadow');
});

for (const card of [
  { rule: 'Into Darkness', detachment: 'Shadowmark Talon', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] },
  { rule: 'Site-To-Site Teleportation', detachment: 'Black Spear Task Force', keywords: ['ADEPTUS ASTARTES', 'INFANTRY', 'KILL TEAM'],
    deepStrike: true },
  { rule: 'Rapid Tactical Relocation', detachment: 'Ordo Xenos, Alien Hunters', keywords: ['AGENTS OF THE IMPERIUM', 'INQUISITOR'],
    deepStrike: true },
  { rule: 'Angelic Descent', detachment: 'Army of Faith', keywords: ['ADEPTA SORORITAS', 'JUMP PACK'] },
  { rule: 'Unto the Burning Skies', detachment: 'Angelic Inheritors', keywords: ['THE SANGUINOR'], engaged: true },
  { rule: 'Tactical withdrawal', detachment: 'Phobos Shadow Force', keywords: ['SCOUT SQUAD'] },
  { rule: 'Gunship Extraction', detachment: 'Terminator Storm Force', keywords: ['ADEPTUS ASTARTES', 'TERMINATOR'] },
  { rule: 'Blackstar Extraction', detachment: 'Deathwatch Support', keywords: ['KILL TEAM'] },
  { rule: 'Withdraw and Regroup', detachment: 'Spearpoint Task Force', keywords: ['ADEPTUS ASTARTES', 'SPEEDER'] },
  { rule: 'Co-ordinated Strike', detachment: 'Saga of the Beastslayer', keywords: ['BLOOD CLAWS'] },
]) test(card.rule + ' sends the selected model’s unit to Strategic Reserves before the turn ends', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Extracted unit', models: [{ ...profile, keywords: card.keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4,
    setup: { sideWinner: 1, ready: [1, 2] }, pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 6 + (card.engaged ? 1 : 14) * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog').getByRole('button', { name: 'Свернуть' }).click();
  await page.getByRole('button', { name: card.rule + ' · 1 CP', exact: true }).click();
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'В стратегический резерв · 1 CP', exact: true }).click();
  await expect.poll(() => result()?.state.setup?.formations?.[1]?.reserves).toEqual([0]);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(card.rule);
  if (card.deepStrike) expect(result()?.state.temporaryIngressDeepStrike?.['1-0']).toBeDefined();
});

for (const card of [
  { rule: 'Gravimetric Grenade', detachment: 'Solar Watch', keywords: ['ADEPTUS CUSTODES'] },
  { rule: 'Chronosorcerous Bleed', detachment: 'Changehost of Deceit', keywords: ['SCINTILLATING LEGIONS'] },
  { rule: 'Blazing Earth', detachment: "Forgefather's Seekers", keywords: ['ADEPTUS ASTARTES'], weaponKeywords: ['Torrent'] },
  { rule: 'Stinking Mire', detachment: 'Mortarion’s Hammer', keywords: ['DEATH GUARD', 'VEHICLE'] },
]) test(card.rule + ' offers an opposing Charge phase decision and lets the player target a token', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: card.keywords,
      weapons: card.weaponKeywords ? [{ ...profile.weapons![0], keywords: card.weaponKeywords }] : profile.weapons }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Charger', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 3, phaseOpening: '1:2:3',
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 7 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: card.rule });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Defender' }).click();
  await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
  await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  await dialog.getByRole('button', { name: /Defender.*Charger.*1 CP/ }).click();
  await expect.poll(() => result()?.state.rosterStratagemEffects?.[`Charge penalty ${card.rule}:2-0`]).toBe('1:2:3');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const rule of ['Death’s Heads', 'Aggravus Spasms', 'Bloodrust Deluge', 'Overwhelming Generosity'] as const) test(rule + ' selects its eligible enemy on the map', async ({ page }) => {
  const card = attackBoostStratagems[rule];
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Source', models: [{ ...profile, keywords: [...card.keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Quarry', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2, phaseOpening: '1:1:2',
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * (rule === 'Aggravus Spasms' ? 3 : 6), y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  if ('openingPhase' in card) {
    await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  } else {
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    if (rule === 'Bloodrust Deluge') {
      await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
    }
    await page.getByRole('button', { name: rule, exact: true }).click();
  }
  await dialog.getByRole('button', { name: 'Source', exact: true }).click();
  await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
  await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  await dialog.getByRole('button', { name: /Source.*Quarry.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Nauseating Paroxysms offers the engaged enemy from the opening decision', async ({ page }) => {
  const rule = 'Nauseating Paroxysms';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Flyblown Host'],
    roster: [{ name: 'Plague Marines', models: [{ ...profile, keywords: ['PLAGUE MARINES'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Engaged enemy', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4, phaseOpening: '1:2:4',
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Выбрать отряд' }).click();
  await dialog.getByRole('button', { name: 'Plague Marines', exact: true }).click();
  await dialog.getByRole('button', { name: /Plague Marines.*Engaged enemy.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.battleShockResults?.[0]?.unit).toBe('2-0');
});

test('Death Ecstasy names the response centrally and permits dragging its destroyed token onto a target', async ({ page }) => {
  const melee = { ...profile, weapons: [{ ...profile.weapons![0], name: 'Blade', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Peerless Bladesmen'],
    roster: [{ name: 'Fighter', models: [{ ...melee, keywords: ['EMPEROR’S CHILDREN'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Attacker', models: [melee] }] }).state;
  const [source, target] = ready.models!;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: [{ ...source, wounds: 0, position: { x: 20, y: 20 } }, { ...target, position: { x: 22, y: 20 } }],
    fightOnDeath: [source.id], fightOnDeathRules: { [source.id]: 'Death Ecstasy' } });
  await page.getByRole('dialog', { name: 'Death Ecstasy' }).getByRole('button', { name: 'Выбрать цель на карте' }).click();
  const token = page.getByRole('button', { name: /^Ranger 1-0-/ });
  await token.scrollIntoViewIfNeeded();
  const from = await token.boundingBox();
  const to = await page.getByRole('button', { name: /^Ranger 2-0-/ }).boundingBox();
  expect(from && to).toBeTruthy();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('complementary', { name: 'Черновик атаки' }).getByRole('button', { name: 'Рассчитать' }).click();
  await expect.poll(() => result()?.state.pending).toMatchObject({ type: 'shot', attacker: source.id, target: target.id });
});

for (const { rule, detachment, keywords, completed, effect, fixed, assault } of [
  { rule: 'Blazing Advance', detachment: 'Hammer of the Emperor', keywords: ['ASTRA MILITARUM', 'SQUADRON', 'VEHICLE'],
    completed: true, effect: 'advanceShoot' },
  { rule: 'Preternatural Rapidity', detachment: 'Dread Host', keywords: ['ADEPTUS CUSTODES'],
    completed: true, effect: 'advanceCharge' },
  { rule: 'Chant of Electrotraction', detachment: 'Luminen Auto-Choir', keywords: ['ELECTRO-PRIESTS'],
    completed: false, effect: 'advanceCharge' },
  { rule: 'Lash of Guilt', detachment: 'Penitent Host', keywords: ['PENITENT', 'PENITENT ENGINES'],
    completed: false, effect: 'advanceCharge', fixed: true },
  { rule: 'Seize the Prize', detachment: 'Huron’s Marauders', keywords: ['HERETIC ASTARTES'],
    completed: false, fixed: true },
  { rule: 'Sudden Onslaught', detachment: 'Stormlance Task Force', keywords: ['ADEPTUS ASTARTES', 'SPEEDER'],
    completed: false, fixed: true },
  { rule: 'Unceasing Onslaught', detachment: 'Might of the Moritoi', keywords: ['ADEPTUS CUSTODES', 'DREADNOUGHT'],
    completed: true, effect: 'advanceCharge', assault: true },
  { rule: 'Unlimited Endurance', detachment: 'Guardians of the Throne', keywords: ['ADEPTUS CUSTODES'],
    completed: true, effect: 'advanceCharge', assault: true },
]) test(rule + ' opens in the center at the correct Advance window', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Fighter', models: [{ ...profile, keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const model = state.models![0];
  const rolled = withEvaluationSeed(3, () => applyAction(state, [], 1, { type: 'rollAdvance', id: model.id })).state;
  const window = completed ? applyAction(rolled, [], 1, { type: 'moveUnit', id: model.id, position: { x: 23, y: 20 } }).state : rolled;
  const result = await mountMatch(page, window);
  const prompt = page.getByRole('dialog', { name: completed ? 'Стратагема после Advance или Fall Back' : 'Стратагема перед броском Advance' });
  await prompt.getByRole('button', { name: new RegExp(rule + '.*Fighter.*1 CP') }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (effect) expect(result()?.state.rosterStratagemEffects?.['Combat after movement ' + effect + ':1-0']).toBeDefined();
  if (fixed) expect(result()?.state.advances?.['1-0']).toMatchObject({ fixed: true, roll: 6 });
  if (assault) expect(result()?.state.rosterStratagemEffects?.['Ranged Assault:1-0']).toBeDefined();
});

test('Rabid Infusion grants Fights First through the opening Fight phase dialog', async ({ page }) => {
  const character = { ...profile, keywords: ['DEATH GUARD', 'CHARACTER'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Contagion'],
    roster: [{ name: 'Champions', models: [character, character] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4, phaseOpening: '1:1:4',
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    models: ready.models?.map((model, index) => ({ ...model, position: model.owner === 1 ? { x: 20, y: 20 + index } : { x: 21, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: 'Rabid Infusion' });
  await prompt.getByRole('button', { name: 'Выбрать отряд' }).click();
  await prompt.getByRole('button', { name: 'Champions', exact: true }).click();
  await prompt.getByRole('button', { name: /Champions.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(fightOrder(result()!.state).selectable.find(unit => unit.id === '1-0')?.first).toBe(true);
});

for (const [rule, detachment, keyword] of [
  ['Wind-Swift Evasion', 'Stormlance Task Force', 'ADEPTUS ASTARTES'],
  ['Opportunistic Raiders', 'Renegade Raiders', 'HERETIC ASTARTES'],
] as const) test(rule + ' offers a paid Normal move through the end-of-Fight reaction menu', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Riders', models: [{ ...profile, keywords: [keyword, 'MOUNTED'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const phase = '1:1:4';
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    fighting: { phase, used: ['1-0', '2-0'], eligible: ['1-0', '2-0'] },
    fightMovement: { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(state, [], 1, { type: 'request' }).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Riders · ' + rule, exact: true }).click();
  await page.getByRole('button', { name: rule + ' · Normal move · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule === 'Opportunistic Raiders') expect(result()?.state.proximityMove?.options[0]?.limit).toBe(12);
  else expect(result()?.state.proximityMove?.options[0]?.useMoveCharacteristic).toBe(true);
});

for (const [rule, detachment, keywords] of [
  ['Transhuman Swiftness', 'Tacticus Attack Force', ['ADEPTUS ASTARTES', 'TACTICUS']],
  ['Carnival of Excess', 'Lords of the Warp', ['LEGIONES DAEMONICA', 'CHARACTER', 'SLAANESH']],
  ['Indomitable Guardians', 'Shadowkeepers', ['ADEPTUS CUSTODES', 'INFANTRY']],
] as const) test(rule + ' offers central fight priority', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Fighter', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const active = rule === 'Indomitable Guardians' ? 2 : 1;
  const state: Snapshot = { ...ready, firstPlayer: 1, active, round: 1, phase: 4,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    fighting: { phase: '1:' + active + ':4', used: ['2-0'] }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    layout: { id: 'fight', name: 'Fight', terrain: [], objectives: [{ name: 'Objective', marker: { x: 20, y: 20 } }] } };
  const result = await mountMatch(page, state);
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Fighter · ' + rule + ' · 1 CP' }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.fightActivation?.unit).toBe('1-0');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, card] of reactiveMovementStratagemEntries.flatMap(([rule, card]) =>
  [[rule, card] as const, ...(card.variant ? [[rule, { ...card, ...card.variant }] as const] : [])]))
test(rule + ' (' + card.detachment + ') offers its paid reaction on the board', async ({ page }) => {
  const cost = card.cost ?? 1;
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Responder', models: [{ ...profile, keywords: [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: cost, primary: 0, secondary: 0 } } };
  const mover = start.models![1];
  const position = { x: 27, y: 20 };
  const offered = card.afterReserve ? (() => {
    start.round = 2;
    start.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [0], passengers: [] },
    } };
    start.models![0].position = { x: 16, y: 20 };
    mover.position = null;
    return applyAction(start, [], 2, { type: 'arriveUnit', id: mover.id,
      placements: [{ id: mover.id, position: { x: 5, y: 20 } }] }).state;
  })() : card.afterEngagedEnemyRetreat ? (() => {
    mover.position = { x: 21, y: 20 };
    if (rule === 'Blood-fuelled Cruelty') {
      start.rosterStratagemEffects = { 'Blood-fuelled Cruelty engagement:1-0:2-0': '1:2:1' };
      mover.wounds = mover.maxWounds = 8;
    }
    const retreat = applyAction(start, [], 2, { type: 'declareFallBack', id: mover.id, mode: 'ordered' }).state;
    return applyAction(retreat, [], 2, { type: 'finishFallBack', unit: '2-0', moves: [{ id: mover.id, position }] }).state;
  })() : applyAction(start, [], 2, { type: 'moveUnit', id: mover.id, position }).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Responder · ' + rule, exact: true }).click();
  await page.getByRole('button', { name: rule + (card.surge ? ' · Opponent' : '') + ' · ' + cost + ' CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  const limit = result()?.state.proximityMove?.options[0]?.limit;
  if (card.distance === 'D6') {
    expect(limit).toBeGreaterThanOrEqual(1);
    expect(limit).toBeLessThanOrEqual(6);
    expect(result()?.label).toContain('D6: ' + limit);
  } else if (card.distance === 'D3+3') {
    expect(limit).toBeGreaterThanOrEqual(4);
    expect(limit).toBeLessThanOrEqual(6);
    expect(result()?.label).toContain('D3+3: ' + (limit! - 3));
  } else expect(limit).toBe(rule === 'Blood-fuelled Cruelty' ? profile.movement : 6);
});

for (const { rule, detachment, keywords, vehicle } of [
  { rule: 'Khaine’s Vengeance', detachment: 'Aspect Host', keywords: ['ASURYANI', 'ASPECT WARRIORS'] },
  { rule: 'Feeding Frenzy', detachment: 'Soulforged Warpack', keywords: ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE'] },
  { rule: 'Punish the Craven', detachment: 'Vessels of Wrath', keywords: ['WORLD EATERS', 'CHARACTER'], vehicle: true },
  { rule: 'Unsparing Execution', detachment: "Marshal's Household", keywords: ['SWORD BRETHREN SQUAD'], vehicle: true },
  { rule: 'Mireslick', detachment: 'Tallyband Summoners', keywords: ['PLAGUE LEGIONS'] },
  { rule: 'Soulrot Flux', detachment: 'Contagion Engines', keywords: ['CONTAGION ENGINE'], vehicle: true },
]) test(rule + ' offers a central paid reaction to an eligible Fall Back', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Responder', models: [{ ...profile, keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [{ ...profile, keywords: [vehicle ? 'VEHICLE' : 'INFANTRY'] }] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(start, [], 2, { type: 'declareFallBack', id: start.models![1].id, mode: 'ordered' }).state;
  const result = await mountMatch(page, offered);
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Responder · 1 CP', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule !== 'Mireslick' && rule !== 'Soulrot Flux') expect(result()?.state.fallBacks?.['2-0']?.mode).toBe('desperate');
  else expect(result()?.label).toContain(rule);
});

test('Shadow of Anarch lists a separate reserve option for a Deep Strike unit', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Banishers'],
    roster: [{ name: 'Responder', models: [{ ...profile, keywords: ['GREY KNIGHTS', 'PSYKER'], rules: ['Deep Strike'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const offered = applyAction(start, [], 2, { type: 'moveUnit', id: start.models![1].id, position: { x: 27, y: 20 } }).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Shadow of Anarch' }).getByRole('button', { name: 'Responder · Shadow of Anarch' }).click();
  await expect(page.getByRole('button', { name: 'Shadow of Anarch · 1 CP', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Shadow of Anarch · в резерв · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0]?.position).toBeNull();
  expect(result()?.state.setup?.formations?.[1].deepStrike).toEqual([0]);
});

test('Hidden Amongst The Dead exposes Standard Deep Strike in the reserve chooser', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shamblerot Vectorium'],
    roster: [{ name: 'Poxwalkers', models: [{ ...profile, name: 'Poxwalker', keywords: ['DEATH GUARD', 'POXWALKERS'] }] }] }).state;
  const start: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 2, phase: 1, setup: {
    sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } },
  }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, start);
  await page.getByRole('group', { name: 'Резервы', exact: true }).getByRole('button', { name: /^Poxwalker/ }).click();
  await page.getByRole('button', { name: 'Hidden Amongst The Dead · 1 CP', exact: true }).click();
  await expect(page.getByLabel('Режим Deep Strike')).toHaveValue('Standard Deep Strike');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const { rule, detachment, name, keywords } of [
  { rule: 'Rapid Manifestation', detachment: 'Possessed Slaughterband', name: 'Exalted Eightbound', keywords: ['WORLD EATERS', 'EXALTED EIGHTBOUND'] },
  { rule: 'Relic Teleportarium', detachment: 'Inner Circle Task Force', name: 'Deathwing Knights', keywords: ['ADEPTUS ASTARTES', 'DEATHWING'] },
  { rule: 'Screaming Descent', detachment: 'Dread Talons', name: 'Warp Talons', keywords: ['HERETIC ASTARTES', 'JUMP PACK'] },
]) test(rule + ' shows its cost and resolves six-inch placement from the reserve tray', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name, models: [{ ...profile, name, keywords, rules: ['Deep Strike'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent',
    models: [rule === 'Screaming Descent' ? { ...profile, keywords: ['INFANTRY'] } : profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 2, phase: 1,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 2 ? { x: 30, y: 20 } : null })),
    setup: { defender: 1, sideWinner: 1, ready: [], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('group', { name: 'Deep Strike', exact: true }).getByRole('button', { name: new RegExp('^' + name) }).click();
  const mode = page.getByLabel('Режим Deep Strike');
  await expect(mode.locator('option[value="' + rule + '"]')).toHaveText(rule + ' · свыше 6″, 1 CP, без чарджа');
  await mode.selectOption(rule);
  const field = page.locator('.battlefield');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: 22 / 60 * bounds.width, y: 20 / 44 * bounds.height } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.state.arrivals?.['1-0']?.closeDeepStrike).toBe(rule);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule === 'Screaming Descent') {
    const dialog = page.getByRole('dialog', { name: rule });
    await dialog.getByRole('button', { name: 'Opponent · 2-0', exact: true }).click();
    expect(result()?.state.battleShockResults?.at(-1)?.rule).toBe(rule);
  }
});

for (const [rule, detachment, keywords] of [
  ['Scramble Field', 'Recon Element', ['ASTRA MILITARUM', 'INFANTRY']],
  ['Scrambled Coordinates', 'Deceptors', ['HERETIC ASTARTES']],
] as const) test(rule + ' offers the defender a central decision before committing the reserve placement', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Patrol', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Reserves', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 2, phase: 1,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 1 ? { x: 14, y: 20 } : null })),
    setup: { defender: 1, sideWinner: 1, ready: [], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [0], passengers: [] },
    } }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const target = state.models![1];
  const offered = applyAction(state, [], 2, { type: 'arriveUnit', id: target.id,
    placements: [{ id: target.id, position: { x: 4, y: 20 } }] }).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Patrol', exact: true }).click();
  await dialog.getByRole('button', { name: 'Patrol · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[1].position).toBeNull();
});

test('Imposing Arrival uses its eight-inch edge band from the Strategic Reserves tray', async ({ page }) => {
  const rule = 'Imposing Arrival';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Steel Hammer'],
    roster: [{ name: 'Tank', models: [{ ...profile, name: 'Tank', keywords: ['ASTRA MILITARUM', 'TITANIC'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 2, phase: 1,
    models: ready.models?.map(model => ({ ...model, position: model.owner === 2 ? { x: 14.5, y: 20 } : null })),
    setup: { defender: 1, sideWinner: 1, ready: [], formations: {
      1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('group', { name: 'Резервы', exact: true }).getByRole('button', { name: /^Tank/ }).click();
  const mode = page.getByLabel('Режим подкрепления');
  await expect(mode.locator('option[value="' + rule + '"]')).toHaveText(rule + ' · свыше 6″, в пределах 8″ от края, 1 CP');
  await mode.selectOption(rule);
  const field = page.locator('.battlefield');
  const bounds = (await field.boundingBox())!;
  await field.click({ position: { x: 7 / 60 * bounds.width, y: 20 / 44 * bounds.height } });
  await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
  expect(result()?.state.arrivals?.['1-0']?.closeDeepStrike).toBe(rule);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Adamantine Terror opens a penalized Battle-shock choice at the start of Fight', async ({ page }) => {
  const rule = 'Adamantine Terror';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ironclad Champions'],
    roster: [{ name: 'Dreadnought', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'DREADNOUGHT'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 4, phaseOpening: '1:2:4',
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Выбрать отряд', exact: true }).click();
  await prompt.getByRole('button', { name: 'Dreadnought', exact: true }).click();
  await prompt.getByRole('button', { name: /Dreadnought.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/Adamantine Terror.*−1/);
});

test('Horrifying Violence starts a penalized Battle-shock check in the opponent Command phase', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Possessed Slaughterband'],
    roster: [{ name: 'Possessed', models: [{ ...profile, keywords: ['WORLD EATERS', 'POSSESSED'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: 'Horrifying Violence', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: 'Horrifying Violence' });
  await prompt.getByRole('button', { name: 'Possessed', exact: true }).click();
  await prompt.getByRole('button', { name: /Possessed.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/Horrifying Violence.*−1/);
});

test('Catalytic Stimulus opens after attack results and spends CP from the unit’s radial menu', async ({ page }) => {
  const rule = 'Catalytic Stimulus';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Court of the Phoenician'],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: ['EMPEROR’S CHILDREN'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = start.models!;
  const pending = applyAction(start, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Defender · ' + rule, exact: true }).click();
  await page.getByRole('button', { name: rule + ' · Opponent · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.proximityMove?.options[0]?.surgeTarget).toBe('2-0');
});

for (const card of [
  { rule: 'We Are Vengeance', detachment: 'Darkflight Pursuit', keywords: ['RAVENWING', 'FLY'] },
  { rule: 'Battle Instincts', detachment: 'Saga of the Great Wolf', keywords: ['ADEPTUS ASTARTES', 'MOUNTED'] },
  { rule: 'Reactive Reposition', detachment: 'Starshatter Arsenal', keywords: ['NECRONS'], d6: true },
  { rule: 'Enfolding Nightmare', detachment: 'Covenite Coterie', keywords: ['HAEMONCULUS COVENS'], surge: true },
  { rule: 'Goaded to Fury', detachment: 'Brazen Engines', keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], surge: true },
  { rule: 'Goaded Beast', detachment: 'Helhunt Lance', keywords: ['CHAOS KNIGHTS'], surge: true, damaged: true },
  { rule: 'Stirred to Action', detachment: 'Abhuman Auxiliaries', keywords: ['ASTRA MILITARUM', 'BULLGRYN SQUAD'], surge: true },
  { rule: 'Devout Fanaticism', detachment: 'Penitent Host', keywords: ['ADEPTA SORORITAS', 'PENITENT'], surge: true },
  { rule: 'Vengeful Surge', detachment: 'Slaanesh’s Chosen', keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], surge: true },
  { rule: 'Momentum Feedback', detachment: 'Luminen Auto-Choir', keywords: ['ELECTRO-PRIESTS'], surge: true },
  { rule: 'Insanity’s Ire', detachment: 'Annihilation Legion', keywords: ['DESTROYER CULT'], surge: true },
  { rule: 'Unrelenting Advance', detachment: 'Goretrack Onslaught', keywords: ['WORLD EATERS', 'VEHICLE'], hit: true },
  { rule: 'Reavers’ Reaction', detachment: 'Renegade Warband', keywords: ['HERETIC ASTARTES', 'INFANTRY'], hit: true },
  { rule: 'To the Favoured the Spoils', detachment: 'Huron’s Marauders', keywords: ['HERETIC ASTARTES'], surge: true, damaged: true },
  { rule: 'Rage-fuelled Response', detachment: 'Wrath of the Doomed', keywords: ['DEATH COMPANY'], surge: true },
  { rule: 'Impetuosity', detachment: 'Saga of the Beastslayer', keywords: ['WULFEN'], surge: true },
]) test(card.rule + ' prompts after shooting and spends CP from the radial menu', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: card.keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = start.models!;
  const pending = applyAction(start, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = () => applyAction(pending, [], 1, { type: 'approve' }).state;
  const offered = card.rule === 'Goaded Beast' ? [71, 109, 713, 1211, 2217, 4782, 9171, 10293]
    .map(seed => withEvaluationSeed(seed, approve)).find(state => state.proximityMove) ?? withEvaluationSeed(71, approve) :
    card.damaged ? withRecordedMatchRandom([6, 6, 1], approve) :
    card.hit ? withRecordedMatchRandom([6, 1], approve) : withEvaluationSeed(1972, approve);
  if (card.rule === 'Goaded Beast') expect(offered.proximityMove?.options[0]?.reactionRules ?? [], JSON.stringify(offered.lastShot)).toContain(card.rule);
  const result = await mountMatch(page, offered);
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: card.rule }).getByRole('button', { name: 'Defender · ' + card.rule, exact: true }).click();
  const radialLabel = card.rule + (card.surge ? ' · Opponent' : '') + ' · 1 CP';
  await page.getByRole('button', { name: radialLabel, exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.proximityMove?.options[0]?.limit).toBeGreaterThanOrEqual(card.surge || card.d6 ? 1 : 4);
  expect(result()?.state.proximityMove?.options[0]?.limit).toBeLessThanOrEqual(6);
  if (card.hit) expect(result()?.state.proximityMove?.options[0]?.limit).toBe(6);
});

test('Displacer Field exposes its already-paid move after the attack report', async ({ page }) => {
  const rule = 'Displacer Field';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Imperialis Fleet'],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: ['AGENTS OF THE IMPERIUM', 'CHARACTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = start.models!;
  const pending = applyAction(start, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const offered = withRecordedMatchRandom([1], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: 'Реакция на действие соперника' }).getByRole('button', {
    name: 'Defender · ' + rule, exact: true,
  }).click();
  await page.getByRole('button', { name: rule, exact: true }).click();
  expect(result()?.state.proximityMove?.options[0].limit).toBe(6);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Evasive Repositioning offers the Entrenched move in the radial menu after taking damage', async ({ page }) => {
  const rule = 'Evasive Repositioning';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ceramite Sentinels'],
    roster: [{ name: 'Defender', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    layout: { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area], objectives: [] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = start.models!;
  const pending = applyAction(start, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Defender · ' + rule, exact: true }).click();
  await page.getByRole('button', { name: rule + ' · D3+3 · 1 CP', exact: true }).click();
  expect(result()?.state.proximityMove?.options[0]?.limit).toBeGreaterThanOrEqual(4);
  expect(result()?.state.proximityMove?.options[0]?.limit).toBeLessThanOrEqual(6);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Berzerker’s Wrath is offered alongside Blood Surge and moves up to eight inches', async ({ page }) => {
  const rule = 'Berzerker’s Wrath';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Berzerker Warband'],
    roster: [{ name: 'Berzerkers', models: [{ ...profile, count: 2, wounds: 1, rules: ['Blood Surge'],
      keywords: ['WORLD EATERS', 'KHORNE BERZERKERS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: [20, 21.2, 28][index], y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, , attacker] = start.models!;
  const pending = applyAction(start, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, offered);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: 'Реакция на действие соперника' })
    .getByRole('button', { name: 'Berzerkers · Blood Surge', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Blood Surge · Opponent', exact: true })).toBeVisible();
  await page.getByRole('button', { name: rule + ' · Opponent · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.proximityMove?.options[0]?.limit).toBe(8);
});

for (const [rule, card] of Object.entries(commandHealingStratagems).filter(([name]) => name !== 'Leechspore Eruption')) test(rule + ' heals a model from the radial menu', async ({ page }) => {
  const keywords = [...card.keywords, ...('anyKeywords' in card ? [card.anyKeywords[0]] : [])];
  const cost = 'cost' in card ? card.cost : 1;
  if (rule === 'Foetid Resurgence') keywords.push('MONSTER');
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Healable model', models: [{ ...profile, wounds: 5, keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 1 : model.wounds,
      position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: cost, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule + ' · ' + card.healing + ' ран · ' + cost + ' CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0]?.wounds).toBeGreaterThan(1);
});

test('Soul Forge Boons shows its granted keywords and Save, and enables fixed Biomechanoid Regeneration', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cult of the Arkifane'],
    roster: [{ name: 'Vehicle', models: [{ ...profile, wounds: 8, save: 3, keywords: ['HERETIC ASTARTES', 'VEHICLE'] }] }] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models?.map(model => ({ ...model, wounds: 2, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, state);
  const token = page.getByRole('button', { name: /^Ranger 1-0-/ });
  await token.click({ modifiers: ['Alt'] });
  const sheet = page.getByRole('region', { name: 'Профиль модели' });
  await expect(sheet.getByText(/DAEMON.*SOUL FORGE/)).toBeVisible();
  await expect(sheet.getByText('5+', { exact: true })).toBeVisible();
  await token.click();
  await page.getByRole('button', { name: 'Biomechanoid Regeneration · 3 ран · 1 CP', exact: true }).click();
  expect(result()?.state.models?.[0]?.wounds).toBe(5);
});

for (const [rule, detachment, keywords, phase] of [
  ['Daemonic Possession', 'Soulforged Warpack', ['HERETIC ASTARTES', 'VEHICLE'], 0],
  ['Desperate Pledge', 'Soulforged Warpack', ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE'], 2],
  ['Glut of Souls', 'Soulforged Warpack', ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE'], 4],
  ['Chosen for Glory', 'Chaos Cult', ['HERETIC ASTARTES', 'DAMNED'], 2],
  ['Crazed Focus', 'Chaos Cult', ['HERETIC ASTARTES', 'DAMNED'], 2],
  ['Infernal Sacrifice', 'Chaos Cult', ['HERETIC ASTARTES', 'DAMNED'], 4],
  ['Black Crusade', 'Veterans of the Long War', ['HERETIC ASTARTES', 'INFANTRY'], 1],
  ['Touch of the Arkifane', 'Cult of the Arkifane', ['HERETIC ASTARTES', 'INFANTRY'], 2],
  ['Ruination’s Bounty', 'Devotees of Destruction', ['HERETIC ASTARTES', 'HAVOCS'], 2],
] as const) test(rule + ' is available for a legal unit from the radial menu', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Test unit', models: [{ ...profile, keywords: [...keywords], rules: ['Dark Pacts'], leadership: 6 }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, rule === 'Ruination’s Bounty'
    ? applyAction(state, [], 1, { type: 'selectShootingUnit', id: state.models![0].id }).state : state);
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: /1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (phase === 0) expect(result()?.state.models?.[0]?.keywords).toContain('DAEMON');
  else if (rule === 'Black Crusade') expect(result()?.state.rosterStratagemEffects?.['Black Crusade wounds:1-0']).toBe('0');
  else expect(result()?.state.rosterStratagemEffects?.[rule + ':1-0']).toBe('1:1:' + phase);
});

test('Delayed Mutations chooses the additional effect after the self-damage window', async ({ page }) => {
  const rule = 'Delayed Mutations';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Creations of Bile'],
    roster: [{ name: 'Henchem', models: [{ ...profile, wounds: 6, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: 'Experimental Augmentations' }).getByRole('button', { name: 'Hyperadrenal Infusion' }).click();
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule + ' · 2 CP', exact: true }).click();
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /2 CP/ }).click();
  expect(result()?.state.models?.[0]?.wounds).toBeLessThan(6);
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Supracutaneous Chitination' }).click();
  expect(result()?.state.delayedMutations?.['1-0']?.mode).toBe('Supracutaneous Chitination');
});

test('Specimens For The Spider resolves the chosen Battle-shock target from its central window', async ({ page }) => {
  const rule = 'Specimens For The Spider';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Creations of Bile'],
    roster: [{ name: 'Henchem', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Witness', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 4 * index, y: 20 } })),
    spiderSpecimens: { owner: 1, unit: '1-0', phase: '1:1:4' } });
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'Witness · 2-0', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.battleShockResults?.at(-1)).toMatchObject({ unit: '2-0', rule });
});

test('CSM Tyrannical Motivation applies from the central Command phase decision', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Huron’s Marauders'],
    roster: [{ name: 'Legionaries', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const read = await mountMatch(page, { ...ready, firstPlayer: 1, phaseOpening: '1:1:0' });
  const prompt = page.getByRole('dialog', { name: 'Tyrannical Motivation' });
  await prompt.getByRole('button', { name: 'Mobile Marauders', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  expect(read()?.state.rosterStratagemEffects?.['Tyrannical Motivation:1']).toBe('Mobile Marauders/4');
});

test('CSM Soul Link applies a copied ability from reserve in the central decision', async ({ page }) => {
  const character = { ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY', 'CHARACTER'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Deceptors'], roster: [
    { name: 'Chaos Lord', enhancements: ['Soul Link'], models: [{ ...character, name: 'Chaos Lord' }] },
    { name: 'Sorcerer', models: [{ ...character, name: 'Sorcerer', rules: ['Prescience'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  ready.models![1].position = { x: 12, y: 12 };
  const read = await mountMatch(page, { ...ready, firstPlayer: 1, phaseOpening: '1:1:0' });
  const prompt = page.getByRole('dialog', { name: 'Soul Link · Chaos Lord' });
  await prompt.getByRole('button', { name: /Sorcerer/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(read()?.state.rosterStratagemEffects?.['Soul Link:1-0-0-0']).toBe('1-1-0-0/4');
  expect(read()?.state.models?.[0]?.position).toBeNull();
});

test('CSM Twisted Doctrine starts on the token and asks for its benefit in the central decision', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Renegade Warband'],
    roster: [{ name: 'Legionaries', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  ready.models![0].position = { x: 12, y: 12 };
  const read = await mountMatch(page, { ...ready, firstPlayer: 1, phase: 1 });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Twisted Doctrine · Battle-shock', exact: true }).click();
  await page.getByRole('dialog', { name: 'Результат Battle-shock' }).getByRole('button', { name: 'Продолжить', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: 'Twisted Doctrine · Legionaries' });
  await prompt.getByRole('button', { name: 'Advance и Charge', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  expect(read()?.state.rosterStratagemEffects?.['Twisted Doctrine:1-0']).toBe('3/advance');
});

test('Eye of the Gods is applied from the eligible Character token after a kill', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Pactbound Zealots'],
    roster: [{ name: 'Aspiring Champion', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'CHARACTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Vanquished', models: [profile] }] }).state;
  const victim = ready.models![1].id;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
    models: ready.models!.map((model, index) => index === 1 ? { ...model, wounds: 0, position: null } :
      { ...model, position: { x: 20, y: 20 } }),
    manualStratagemCasualties: { phase: '1:1:4', models: [{ id: victim, position: { x: 21, y: 20 }, destroyedByUnit: '1-0' }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Eye of the Gods · 1 CP', exact: true }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0]?.maxWounds).toBe(3);
});

test('Merciless Pursuit selects exactly one retreating target from the central decision', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Dread Talons'],
    roster: [{ name: 'Pursuer', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Retreater A', models: [profile] }, { name: 'Retreater B', models: [profile] },
  ] }).state;
  const start: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 1,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + [0, 4, 6][index], y: 20 } })),
    fallBacks: { '2-0': { turn: 4, mode: 'ordered', moved: true }, '2-1': { turn: 4, mode: 'ordered', moved: true } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const result = await mountMatch(page, applyAction(start, [], 2, { type: 'request' }).state);
  const dialog = page.getByRole('dialog', { name: 'Merciless Pursuit' });
  const first = dialog.getByRole('button', { name: 'Retreater A', exact: true });
  await first.click();
  await dialog.getByRole('button', { name: 'Retreater B', exact: true }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await dialog.getByRole('button', { name: 'Pursuer · 1 CP', exact: true }).click();
  expect(result()?.state.charges?.['1-0']?.targets).toEqual(['2-1']);
});

test('Desperate Devotion can be chosen on the Damned token before moving', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Chaos Cult'],
    roster: [{ name: 'Damned', models: [{ ...profile, wounds: 8, rules: ['Dark Pacts'], keywords: ['HERETIC ASTARTES', 'DAMNED'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })) });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Desperate Devotion', exact: true }).click();
  expect(result()?.state.rosterStratagemEffects?.['Desperate Devotion:1-0']).toBe('1:1:1');
  expect(result()?.label).toContain('Desperate Pact');
});

test('Detonator offers its opposing Character a central decision before the Deadly Demise roll', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Deceptors'],
    roster: [{ name: 'Saboteur', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'CHARACTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster',
    roster: [{ name: 'Enemy machine', models: [{ ...profile, rules: ['Deadly Demise D3'] }] }] }).state;
  const destroyed = ready.models![1].id;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models!.map((model, index) => ({ ...model, wounds: index ? 0 : model.wounds, position: { x: 20 + 5 * index, y: 20 } })),
    deadlyDemise: [destroyed], scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: 'Detonator' });
  await dialog.getByRole('button', { name: 'Saboteur · 1 CP', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.deadlyDemise).toEqual([destroyed]);
});

test('Hardened Killers offers three profile choices from the Damned token', async ({ page }) => {
  const rule = 'Hardened Killers';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Huron’s Marauders'],
    roster: [{ name: 'Damned', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'DAMNED'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  await expect(dialog.getByRole('button', { name: /Ballistic Skill.*1 CP/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Rapid Fire.*1 CP/ })).toBeVisible();
  await dialog.getByRole('button', { name: /Save.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(boardModelProfile(result()!.state, result()!.state.models![0])?.save).toBe(4);
});

for (const [rule, detachment] of [['Sadistic Display', 'Nightmare Hunt'], ['Bloody Example', 'Dread Talons']] as const)
  test(rule + ' is available through the surviving fighting unit after the qualifying kill', async ({ page }) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
      roster: [{ name: 'Fighter', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] }] }).state;
    const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Destroyed', models: [{ ...profile, keywords: ['CHARACTER'] }] },
      { name: 'Witness', models: [profile] },
    ] }).state;
    const casualty = ready.models![1].id;
    const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
      models: ready.models!.map((model, index) => index === 1 ? { ...model, position: null, wounds: 0 } :
        { ...model, position: { x: 20 + 2 * index, y: 20 } }),
      manualStratagemCasualties: { phase: '1:1:4', models: [{ id: casualty, position: { x: 22, y: 20 }, destroyedByUnit: '1-0' }] },
      scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: rule + ' · 1 CP', exact: true }).click();
    await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /1 CP/ }).click();
    expect(result()?.state.scores?.[1]?.cp).toBe(0);
    expect(result()?.state.battleShockResults?.at(-1)).toMatchObject({ rule, unit: '2-1' });
  });

for (const [detachment, mark] of [['Renegade Warband', 'Vendetta'], ['Veterans of the Long War', 'Focus of Hatred']] as const)
  test(mark + ' selects an enemy at Command opening from the center', async ({ page }) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
      roster: [{ name: 'Fighter', models: [{ ...profile, keywords: ['HERETIC ASTARTES'] }] }] }).state;
    const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Quarry', models: [profile] }] }).state;
    const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0' });
    await page.getByRole('dialog', { name: mark }).getByRole('button', { name: 'Quarry · 2-0', exact: true }).click();
    await expect(page.getByRole('dialog', { name: mark })).toHaveCount(0);
    expect(result()?.state.chaosMarkedTargets?.[1]?.unit).toBe('2-0');
  });

for (const [detachment, rule] of [
  ['Renegade Warband', 'Vengeful Destruction'],
  ['Veterans of the Long War', 'Bringers of Despair'],
  ['Veterans of the Long War', 'Endless Ire'],
] as const) test(rule + ' is offered through the marked-enemy stratagem window', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Fighter', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'INFANTRY', 'CHARACTER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Quarry', models: [profile] }, { name: 'Replacement', models: [profile] },
  ] }).state;
  const cost = rule === 'Endless Ire' ? 2 : 1;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: rule === 'Bringers of Despair' ? 4 : 2,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: 20 + [0, 1, 8][index], y: 20 } })),
    chaosMarkedTargets: { 1: { unit: '2-0', expires: 4 } }, scores: { 1: { cp: cost, primary: 0, secondary: 0 } } };
  if (rule === 'Endless Ire') {
    const enemy = state.models![1];
    state.manualStratagemCasualties = { phase: '1:1:2', models: [{ id: enemy.id, position: enemy.position! }] };
    enemy.position = null;
    enemy.wounds = 0;
  }
  const result = await mountMatch(page, state);
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: rule + ' · ' + cost + ' CP', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: rule });
  if (rule === 'Endless Ire') {
    await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
    await page.getByRole('button', { name: /^Ranger 2-1-/ }).click();
  }
  await dialog.getByRole('button', { name: new RegExp('Fighter.*' + cost + ' CP') }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  if (rule === 'Endless Ire') expect(result()?.state.chaosMarkedTargets?.[1]?.unit).toBe('2-1');
});

for (const [rule, detachment, keywords] of [
  ['Diabolic Regeneration', 'Creations of Bile', ['HERETIC ASTARTES', 'INFANTRY']],
  ['Skinshift', 'Pactbound Zealots', ['HERETIC ASTARTES', 'INFANTRY', 'TZEENTCH']],
] as const) test(rule + ' opens model restoration after activating the radial card', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Legionaries', models: [{ ...profile, count: 2, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const destroyed = ready.models![1].id;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: ready.models!.map((model, index) => index === 1 ? { ...model, wounds: 0, position: null } :
      { ...model, position: { x: 20 + 5 * index, y: 20 } }), scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: (rule === 'Skinshift' ? rule + ' · 3 ран и 1 модель' : rule) + ' · 1 CP', exact: true }).click();
  if (rule === 'Diabolic Regeneration') await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /1 CP/ }).click();
  await expect(page.getByRole('dialog', { name: 'Reanimation Protocols' })).toContainText(rule);
  expect(result()?.state.reanimation?.queue[0]?.eligibleModels).toEqual([destroyed]);
});

test('Renegade Claim lists the controlled marker in the center and secures it for 1 CP', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Renegade Warband'],
    roster: [{ name: 'Renegades', models: [{ ...profile, keywords: ['HERETIC ASTARTES'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'West Gate', marker: { x: 20, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Renegade Claim · 1 CP' }).click();
  const dialog = page.getByRole('dialog', { name: 'Renegade Claim' });
  await dialog.getByRole('button', { name: /Renegades.*West Gate.*1 CP/ }).click();
  await expect.poll(() => result()?.state.objectiveState?.[0]?.secured).toBe(1);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const card of [
  { rule: "Lion's Will", detachment: 'Wrath of the Rock', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'Unyielding Might', detachment: 'Ceramite Sentinels', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'For the Emperor!', detachment: 'Tacticus Firestorm Force', keywords: ['TACTICUS'] },
]) test(card.rule + ' increases the eligible unit’s Objective Control in the opponent’s Command phase', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Marine unit', models: [{ ...profile, keywords: card.keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 0,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'West Gate', marker: { x: 20, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: card.rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: card.rule });
  await prompt.getByRole('button', { name: 'Marine unit', exact: true }).click();
  await prompt.getByRole('button', { name: /Marine unit.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  expect(objectiveControlForState(result()!.state)[0].oc[1]).toBe(2);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const rule of ['Measured Strategist', 'Doctrinal Flexibility', 'Tactical Mastery', 'Adaptive Tactics', 'Ultramarian Adaptivity', 'Adaptive Strategy',
  'Feint and Thrust', 'Wrath and Ruin', "Grimnar's Command"] as const) {
  const card = attackBoostStratagems[rule];
  test(rule + ' lists only available doctrines in the central stratagem chooser', async ({ page }) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
      roster: [{ name: 'Marine unit', models: [{ ...profile, keywords: [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])] }] }] }).state;
    const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
      models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
      scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
    await page.getByRole('button', { name: rule, exact: true }).click();
    const prompt = page.getByRole('dialog', { name: rule });
    await prompt.getByRole('button', { name: 'Marine unit', exact: true }).click();
    await expect(prompt.getByRole('button', { name: /Marine unit.*Doctrine.*1 CP/ })).toHaveCount(card.combatDoctrine!.modes.length);
    await prompt.getByRole('button', { name: 'Marine unit · Tactical Doctrine · 1 CP', exact: true }).click();
    await expect(prompt).toHaveCount(0);
    expect(result()?.state.unitDoctrines?.['1-0']?.modes).toEqual(['tactical']);
    expect(result()?.state.scores?.[1]?.cp).toBe(0);
  });
}

for (const card of [
  { rule: 'Mortis Snares', detachment: 'Phobos Shadow Force', keyword: 'PHOBOS', snare: true },
  { rule: 'Stand Unyielding', detachment: 'Gravis Siege Force', keyword: 'GRAVIS' },
  { rule: 'Will of the Conqueror', detachment: 'Hand of the Dynasty', keyword: 'NECRON WARRIORS' },
]) test(card.rule + ' secures a controlled marker at the end of Movement', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Securing unit', models: [{ ...profile, keywords: [card.keyword] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] }, pending: { type: 'transition', approvals: [], reaction: null },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'West Gate', marker: { x: 20, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: card.rule });
  await prompt.getByRole('button', { name: 'Выбрать контролируемую цель' }).click();
  await page.getByRole('dialog', { name: card.rule }).getByRole('button', { name: /Securing unit.*West Gate.*1 CP/ }).click();
  await expect.poll(() => result()?.state.objectiveState?.[0]?.[card.snare ? 'snaredBy' : 'secured']).toBe(1);
  if (card.snare) await expect(page.getByTitle('West Gate · Mortis Snares')).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const [rule, detachment, keywords] of [
  ['Signal Pox', 'Death Lord’s Chosen', ['DEATH GUARD', 'LORD OF VIRULENCE']],
  ['Eyestinger Storm', 'Mortarion’s Hammer', ['DEATH GUARD', 'VEHICLE']],
  ['Infoslave Skull', 'Explorator Maniple', ['TECH-PRIEST']],
  ['Auto-divinatory Targeting', 'Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE']],
  ['Extinction Order', 'Rad-Zone Corps', ['TECH-PRIEST']],
] as const) test(rule + ' offers a visible marker in the central Command phase dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Source', models: [{ ...profile, keywords: [...keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: rule === 'Eyestinger Storm' ? 2 : 1, round: 1, phase: 0,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 6, y: 20 } })),
    layout: { id: 'plague-marker', name: 'Plague marker', terrain: [], objectives: [
      { name: 'Gate', marker: { x: 27, y: 22 } }, { name: 'Home', marker: { x: 20, y: 25 } }] },
    acquisitionObjectives: { 1: { index: 1, turn: 2 } },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('dialog', { name: rule }).getByRole('button', { name: /Source.*Gate.*1 CP/ }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.objectiveState?.[0]?.secured).toBeUndefined();
});

test('Storm and Secure uses a Transport carrying Battleline to secure a marker', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Gauntlet Task Force'],
    roster: [{ name: 'Transport', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'TRANSPORT'] }] },
      { name: 'Passenger', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'BATTLELINE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 1, transport: '1-0-0-0' }] },
      2: { reserves: [], passengers: [] },
    } }, pending: { type: 'transition', approvals: [], reaction: null },
    models: ready.models?.map((model, index) => ({ ...model, position: index === 1 ? null : { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'West Gate', marker: { x: 20, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const prompt = page.getByRole('dialog', { name: 'Storm and Secure' });
  await prompt.getByRole('button', { name: 'Выбрать контролируемую цель' }).click();
  await prompt.getByRole('button', { name: /Transport.*West Gate.*1 CP/ }).click();
  await expect.poll(() => result()?.state.objectiveState?.[0]?.secured).toBe(1);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const card of [
  { rule: 'Final Redemption', detachment: 'Penitent Host', keywords: ['PENITENT'] },
  { rule: 'In Sacrifice, Victory', detachment: 'Wrath of the Rock', keywords: ['DEATHWING'], priorUnitControl: true },
]) test(card.rule + ' opens a central decision after the last model is destroyed by its marker', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Defending unit', models: [{ ...profile, keywords: card.keywords }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    ...(card.priorUnitControl ? { previousPhaseObjectiveOwners: [1 as const], previousPhaseObjectiveUnits: [['1-0']] } : {}),
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 12 * index, y: 20 } })),
    layout: { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'West Gate', marker: { x: 20, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const casualty = applyAction(state, [], 1, { type: 'setWounds', id: '1-0-0-0', wounds: 0 }).state;
  const result = await mountMatch(page, casualty);
  const dialog = page.getByRole('dialog', { name: card.rule });
  await expect(dialog.getByText('Доступно после уничтожения отряда.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Выбрать контролируемую цель' }).click();
  await dialog.getByRole('button', { name: /Defending unit.*West Gate.*1 CP/ }).click();
  await expect.poll(() => result()?.state.objectiveState?.[0]?.secured).toBe(1);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Casting Back the Veil follows a skipped paid post-shot option and marks the hit enemy', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Path of the Outcast'],
    roster: [{ name: 'Scout', models: [{ ...profile, keywords: ['AELDARI', 'RANGERS'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy patrol', models: [profile] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2, chargeRerollUsed: { 1: '1:1:2' },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [source, target] = state.models!;
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const hit = withEvaluationSeed(1542, () => applyAction(shot, [], 2, { type: 'approve' })).state;
  const result = await mountMatch(page, hit);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('dialog', { name: 'Eldritch Suppression' }).getByRole('button', { name: 'Пропустить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Casting Back the Veil' }).getByRole('button', { name: /Enemy patrol.*1 CP/ }).click();
  const marked = result()?.state;
  expect(marked?.scores?.[1]?.cp).toBe(0);
  expect(increasedDetectionRange(marked!, 1, target)).toBe(6);
});

test('Destined by Fate shows the failed save and damage prevention in the central dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Grand Coven'],
    roster: [{ name: 'Psyker', models: [{ ...profile, keywords: ['THOUSAND SONS', 'PSYKER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = opening.models!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const failedSave = withEvaluationSeed(255, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const window = failedSave.attackRollWindow?.rule === 'Command Re-roll'
    ? applyAction(failedSave, [], 1, { type: 'resolveAttackRoll', choice: 'pass' }).state : failedSave;
  const result = await mountMatch(page, window);
  const dialog = page.getByRole('dialog', { name: 'Destined by Fate' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('status')).toContainText(/сейв [1-4] при 5\+/);
  await dialog.getByRole('button', { name: /Damage 0.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.models?.[0].wounds).toBe(defender.wounds);
  expect(result()?.label).toContain('Destined by Fate');
});

test('Prime Target rerolls the whole Damage roll from the central dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Guardians of the Throne'],
    roster: [{ name: 'Custodian', models: [{ ...profile, keywords: ['ADEPTUS CUSTODES'],
      weapons: [{ ...profile.weapons![0], attacks: 2, damage: '2D6' }] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [attacker, defender] = opening.models!;
  const selected = applyAction(opening, [], 1, { type: 'selectShootingUnit', id: attacker.id }).state;
  const activated = applyAction(selected, [], 1, { type: 'useRosterStratagem', rule: 'Prime Target', units: ['1-0'] }).state;
  const pending = applyAction(activated, [], 1, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const hit = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const wound = withEvaluationSeed(290, () => applyAction(hit, [], 1, { type: 'resolveAttackRoll', choice: 'keep' })).state;
  const window = withEvaluationSeed(290, () => applyAction(wound, [], 1, { type: 'resolveAttackRoll', choice: 'keep' })).state;
  const result = await mountMatch(page, window);
  const dialog = page.getByRole('dialog', { name: 'Prime Target' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Перебросить Damage' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.lastShot?.dicePools?.[0]?.damageDice?.[0]?.rerolls.map(die => die.source)).toEqual(['Prime Target', 'Prime Target']);
  expect(result()?.label).toContain('Prime Target');
});

for (const [rule, detachment, keyword, threshold] of [
  ['Faithful Fortitude', 'Sacred Champions', 'CELESTIAN SACRESANTS', 5],
  ['Incantation of the Iron Soul', 'Data-psalm Conclave', 'CULT MECHANICUS', 4],
] as const) test(rule + ' offers Feel No Pain only when mortal damage is being allocated', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Recipient', models: [{ ...profile, keywords: [keyword] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...profile,
    weapons: [{ ...profile.weapons![0], keywords: ['DEVASTATING WOUNDS'] }] }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 2, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [defender, attacker] = opening.models!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const window = withEvaluationSeed(260, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const result = await mountMatch(page, window);
  const dialog = page.getByRole('dialog', { name: rule });
  await dialog.getByRole('button', { name: 'FNP ' + threshold + '+ · 1 CP' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.lastShot?.dicePools?.[0]?.feelNoPain[0]?.threshold).toBe(threshold);
});

test('Prioritised Victim shows the declared attack and lets the attacker pass before opponent approval', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Kabalite Agonysts'],
    roster: [{ name: 'Kabal Squad', models: [{ ...profile, keywords: ['KABAL'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy Character', models: [{ ...profile, keywords: ['CHARACTER'] }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [attacker, defender] = opening.models!;
  const pending = applyAction(opening, [], 1, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  const dialog = page.getByRole('dialog', { name: 'Prioritised Victim' });
  await expect(dialog).toContainText('Enemy Character');
  await expect(dialog.getByRole('button', { name: /Prioritised Victim.*Kabal Squad.*1 CP/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Продолжить без стратагемы' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(1);
  const saved = result()?.state.pending;
  expect(saved?.type === 'shot' && saved.attackStratagemDeclined).toBe(true);
});

test('Courageous Diversion opens a choice at the start of the opponent’s Shooting phase', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Recon Element'],
    roster: [{ name: 'Infantry', models: [{ ...profile, keywords: ['ASTRA MILITARUM', 'INFANTRY'] }] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 2, round: 1, phase: 2, phaseOpening: '1:2:2',
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const dialog = page.getByRole('dialog', { name: 'Courageous Diversion' });
  await expect(dialog.getByRole('button', { name: 'Выбрать отряд' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Пропустить' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(1);
  expect(result()?.label).toContain('Courageous Diversion');
});

test('Combined Fire offers hit targets and spends CP from its post-shooting dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Infantry'],
    roster: [{ name: 'Armoured Skirmisher', models: [{ ...profile, keywords: ['ARMOURED SKIRMISHER'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [attacker, defender] = opening.models!;
  const pending = applyAction(opening, [], 1, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const hit = withEvaluationSeed(1104, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const result = await mountMatch(page, hit);
  await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Combined Fire' });
  await dialog.getByRole('button', { name: 'Enemy · 1 CP' }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.postShotEffects?.['2-0']?.[0]?.rule).toBe('Combined Fire');
});

test('Ranged Lethal Hits opens the shared chooser, spends CP and records activation', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Rad-Zone Corps'],
    roster: [{ name: 'Rangers', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: own.models?.map(model => ({ ...model, position: { x: 20, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Lethal Dosage', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Lethal Dosage' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /Rangers.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain('Lethal Dosage');
});

test('Siegebreaker Strike selects two arriving units together for one CP', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warpstrike Champions'],
    roster: ['First unit', 'Second unit'].map(name => ({ name, models: [{ ...profile, keywords: ['HERETIC ASTARTES'] }] })) }).state;
  const arrival = { round: 1, active: 1 as const, phase: 1, method: 'reserve' as const, deepStrike: true };
  const result = await mountMatch(page, { ...own, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 2, y: 20 } })),
    arrivals: { '1-0': arrival, '1-1': arrival }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Siegebreaker Strike', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Siegebreaker Strike' });
  await dialog.getByRole('button', { name: 'First unit', exact: true }).click();
  await dialog.getByRole('button', { name: /First unit.*Second unit.*1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toMatch(/First unit, Second unit/);
});

test('Fields of Fire requires Regiment and Squadron and takes its enemy from the map', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Combined Arms'],
    roster: ['REGIMENT', 'SQUADRON'].map(name => ({ name, models: [{ ...profile, keywords: [name] }] })) }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: 'Fields of Fire', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Fields of Fire' });
  await dialog.getByRole('button', { name: 'REGIMENT', exact: true }).click();
  await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
  await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  await dialog.getByRole('button', { name: /REGIMENT \+ SQUADRON → Opponent · 1 CP/ }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.rosterStratagemEffects?.['Attack boost enemy:1-0']).toBe('2-0');
  expect(result()?.state.rosterStratagemEffects?.['Attack boost enemy:1-1']).toBe('2-0');
});

test('Kraken Rounds updates the range displayed around an activated token', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Black Spear Task Force'],
    roster: [{ name: 'Kill Team', models: [{ ...profile, keywords: ['KILL TEAM'],
      weapons: [{ ...profile.weapons![0], range: 12 }] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * 16, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
  const ranges = page.getByLabel('Дальность оружия');
  await expect(ranges.getByText('12″', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kraken Rounds', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Kraken Rounds' });
  await dialog.getByRole('button', { name: 'Kill Team', exact: true }).click();
  await dialog.getByRole('button', { name: /Kill Team.*1 CP/ }).click();
  await expect(ranges.getByText('18″', { exact: true })).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Establish Supremacy adds the objective to the Consolidation choices', async ({ page }) => {
  const rule = 'Establish Supremacy';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ceramite Sentinels'],
    roster: [{ name: 'Intercessors', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 4,
    fighting: { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] },
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    layout: { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area],
      objectives: [{ name: 'West Gate', marker: { x: 16, y: 20 } }] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Intercessors', exact: true }).click();
  await prompt.getByRole('button', { name: /Intercessors.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Консолидация', exact: true }).click();
  await expect(page.getByRole('button', { name: 'West Gate', exact: true })).toBeVisible();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

test('Augmented Targeting offers the combined hit effects for an Entrenched unit', async ({ page }) => {
  const rule = 'Augmented Targeting';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ceramite Sentinels'],
    roster: [{ name: 'Intercessors', models: [{ ...profile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + 10 * index, y: 20 } })),
    layout: { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area], objectives: [] },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Intercessors', exact: true }).click();
  await prompt.getByRole('button', { name: 'Intercessors · Lethal Hits + Sustained Hits 1 · 1 CP', exact: true }).click();
  await expect(prompt).toHaveCount(0);
  expect(result()?.state.rosterStratagemEffects?.['Attack boost mode:1-0']).toBe('lethalSustained');
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
});

for (const defence of [
  { rule: 'Beautiful Death', melee: true, cost: 1, detachment: 'Slaanesh’s Chosen', keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'] },
  { rule: 'Stand to the End', melee: false, cost: 1, detachment: 'Ceramite Sentinels', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] },
  { rule: 'A Worthy Death', melee: true, cost: 1, detachment: 'Gladius Task Force', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'Duty Unto Death', melee: true, cost: 1, detachment: 'Inner Circle Task Force', keywords: ['DEATHWING'] },
  { rule: 'Fateful Role', melee: true, cost: 1, detachment: 'Reaper’s Wager', keywords: ['DRUKHARI'] },
  { rule: 'Wrath Beyond Reason', melee: false, cost: 2, detachment: 'Butchers of Khorne', keywords: ['TERMINATOR SQUAD'], damageReduction: true },
  { rule: 'Thick-skulled Obdurance', melee: false, cost: 1, detachment: 'Abhuman Auxiliaries',
    keywords: ['BULLGRYN SQUAD'], objective: true },
  { rule: 'Stalwart Protector', melee: false, cost: 1, detachment: 'Combined Arms', keywords: ['ASTRA MILITARUM', 'VEHICLE'] },
  { rule: 'Orbital Oversight', melee: false, cost: 1, detachment: 'Veiled Blade Elimination Force',
    keywords: ['AGENTS OF THE IMPERIUM', 'INFANTRY'], rangeLimit: true },
  { rule: 'Displacer Field', melee: false, cost: 1, detachment: 'Imperialis Fleet',
    keywords: ['AGENTS OF THE IMPERIUM', 'CHARACTER'], invulnerable: 4 },
  { rule: 'Selfless Bodyguard', melee: false, cost: 1, detachment: 'Imperialis Fleet',
    keywords: ['AGENTS OF THE IMPERIUM'], attached: true },
  { rule: 'Acrobatic Display', melee: false, cost: 1, detachment: 'Exhibition of Slaughter', keywords: ['WYCH CULT'] },
  { rule: 'Duty in Death', melee: true, cost: 1, detachment: 'Assault Brethren', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'Tactical Foresight', melee: true, cost: 1, detachment: 'Blade of Ultramar', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'Hurtling Targets', melee: false, cost: 1, detachment: 'Stormlance Task Force', keywords: ['ADEPTUS ASTARTES', 'MOUNTED'] },
  { rule: 'Brutal Attrition', melee: true, cost: 1, detachment: 'Fellhammer Siege-host', keywords: ['HERETIC ASTARTES', 'INFANTRY'] },
  { rule: 'Selfless Demise', melee: true, cost: 1, detachment: 'Chaos Cult', keywords: ['DAMNED'] },
  { rule: 'Undying Hatred', melee: false, cost: 1, detachment: 'Devotees of Destruction', keywords: ['HERETIC ASTARTES', 'HAVOCS'] },
  { rule: 'Umbral Evasion', melee: false, cost: 1, detachment: 'Phobos Shock Force', keywords: ['PHOBOS'] },
  { rule: 'Evasive Manoeuvers', melee: false, cost: 1, detachment: 'Spearpoint Task Force', keywords: ['ADEPTUS ASTARTES', 'SPEEDER'], woundPenalty: true },
  { rule: 'Tactical Dreadnought Fortitude', melee: true, cost: 2, detachment: 'Terminator Storm Force', keywords: ['ADEPTUS ASTARTES', 'TERMINATOR'], damageReduction: true },
  { rule: 'Heroic Resolve', melee: false, cost: 2, detachment: 'Champions of Fenris', keywords: ['ADEPTUS ASTARTES', 'CHARACTER'], damageReduction: true },
  { rule: 'Combat Stimms', melee: true, cost: 2, detachment: 'Mercurial Host', keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'] },
  { rule: 'Capricious Reactions', melee: false, cost: 1, detachment: 'Mercurial Host', keywords: ['EMPEROR’S CHILDREN'] },
  { rule: 'Bionic Endurance', melee: false, cost: 1, detachment: 'Skitarii Hunter Cohort', keywords: ['SICARIAN'], fnp: 5 },
  { rule: 'Rotate Ion Shields', melee: false, cost: 1, detachment: 'Valourstrike Lance', keywords: ['IMPERIAL KNIGHTS'], invulnerable: 4 },
  { rule: 'Additional Armour', melee: false, cost: 1, detachment: 'Grizzled Company', keywords: ['ASTRA MILITARUM'] },
  { rule: 'Ablative Plating', melee: false, cost: 2, detachment: 'Hammer of the Emperor', keywords: ['ASTRA MILITARUM', 'VEHICLE'], damageReduction: true },
  { rule: 'Armour of Contempt', melee: false, cost: 1, detachment: 'Gladius Task Force', keywords: ['ADEPTUS ASTARTES'] },
  { rule: 'Shining Veil', melee: false, cost: 1, detachment: 'Brotherhood Strike', keywords: ['GREY KNIGHTS'], cover: true },
  { rule: 'Daemonic Invulnerability', melee: false, cost: 1, detachment: 'Daemonic Incursion',
    keywords: ['LEGIONES DAEMONICA'], invulnerableReroll: true },
  { rule: 'Armour of Corruption', melee: true, cost: 2, detachment: 'Warpstrike Champions',
    keywords: ['HERETIC ASTARTES', 'TERMINATOR'], damageReduction: true },
  { rule: 'Forewarned', melee: true, cost: 1, detachment: 'Seer Council',
    keywords: ['ASURYANI', 'INFANTRY', 'PSYKER'], woundPenalty: true },
  { rule: 'Warding Chant', melee: false, cost: 1, detachment: 'Banishers',
    keywords: ['GREY KNIGHTS', 'PSYKER'], fnpDamageOne: true },
  { rule: 'Psychic Dominion', melee: false, cost: 1, detachment: 'Grand Coven',
    keywords: ['THOUSAND SONS'], psychicDefence: true },
  { rule: 'Shroud Protocols', melee: false, cost: 1, detachment: 'Skitarii Hunter Cohort',
    keywords: ['SKITARII', 'INFANTRY'], rangeLimit: true },
  { rule: 'Psychic Shield', melee: false, cost: 1, detachment: 'Seer Council',
    keywords: ['ASURYANI', 'INFANTRY', 'PSYKER'], rangeLimit: true },
  { rule: 'Deadly Deceivers', melee: false, cost: 1, detachment: 'Kabalite Cartel',
    keywords: ['KABAL'], rangeLimit: true },
  { rule: 'Fractal Disjunction', melee: false, cost: 1, detachment: 'Changehost of Deceit',
    keywords: ['SCINTILLATING LEGIONS'], rangeLimit: true },
  { rule: 'Countertemporal Shift', melee: false, cost: 1, detachment: 'Canoptek Court',
    keywords: ['CANOPTEK'], rangeLimit: true },
  { rule: 'Evasive Protocols', melee: false, cost: 1, detachment: 'Skyshroud Spearhead',
    keywords: ['NECRONS', 'MOUNTED'] },
  { rule: 'Subsurface Quantumweave', melee: true, cost: 1, detachment: "The Phaeron's Armoury",
    keywords: ['NECRONS', 'TITANIC', 'FLY'] },
  { rule: 'Unholy Fortitude', melee: false, cost: 1, detachment: 'Cult of the Arkifane',
    keywords: ['HERETIC ASTARTES', 'VEHICLE'], toughness: 1 },
  { rule: 'Sheathed In Brass', melee: false, cost: 1, detachment: 'Blood Legion',
    keywords: ['LEGIONES DAEMONICA', 'KHORNE'], armourSave: 3 },
  { rule: 'Grotesque Fortitude', melee: false, cost: 1, detachment: 'Champions of Contagion',
    keywords: ['DEATH GUARD'], toughness: 2, attached: true },
  { rule: 'Grip of the Walking Pox', melee: true, cost: 1, detachment: 'Shamblerot Vectorium', keywords: ['POXWALKERS'] },
  { rule: 'Scriptural Prognosis', melee: true, cost: 1, detachment: 'Lords of the Forge', keywords: ['TECH-PRIEST'], objective: true },
  { rule: 'Stalking Focus', melee: false, cost: 1, detachment: 'Hunting Warpack', keywords: ['WAR DOG'], objective: true },
  { rule: 'Lancebreaker', melee: true, cost: 1, detachment: 'Gate Warden Lance', keywords: ['IMPERIAL KNIGHTS'], defensiveLine: true },
]) test(defence.rule + ' appears in attack approval and spends CP', async ({ page }) => {
  const defender = { ...profile, keywords: defence.keywords };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [defence.detachment],
    roster: [{ name: 'Defender', models: defence.attached ? [defender, { ...defender, sourceUnit: 'Leader' }] : [defender] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{
    ...profile, weapons: [{ ...profile.weapons![0], range: defence.melee ? null : 30, keywords: defence.psychicDefence ? ['PSYCHIC'] : [] }],
  }] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: defence.melee ? 4 : 2,
    ...(defence.defensiveLine ? { knightFoundations: { 1: [0, 1] }, layout: { id: 'defensive-line', name: 'Defensive line',
      terrain: [], objectives: [{ name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } }] } } : {}),
    ...(defence.objective ? { layout: { id: 'defence-objective', name: 'Defence objective', terrain: [],
      objectives: [{ name: 'Centre', marker: { x: 20, y: 20 } }] } } : {}),
    fightMovement: { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    models: ready.models?.map((model, index) => ({ ...model,
      position: { x: model.owner === 1 ? 20 - index : 20 + (defence.rangeLimit ? 22 : defence.melee ? 1 : 10), y: 20 } })),
    scores: { 1: { cp: defence.cost, primary: 0, secondary: 0 } } };
  const target = opening.models![0];
  const source = opening.models!.find(model => model.owner === 2)!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', mode: defence.melee ? 'melee' : undefined,
    attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  const label = defence.rule + '.*Defender.*' + defence.cost + ' CP' + (defence.fnp ? '.*FNP ' + defence.fnp : '') +
    (defence.invulnerable ? '.*Invulnerable ' + defence.invulnerable : '') + (defence.damageReduction ? '.*Damage −1' : '') +
    (defence.cover ? '.*укрытие' : '') + (defence.invulnerableReroll ? '.*переброс 1 для Invulnerable Save' : '') +
    (defence.woundPenalty ? '.*−1 к Wound' : '') + (defence.fnpDamageOne ? '.*FNP 5[+] против Damage 1' : '') +
    (defence.psychicDefence ? '.*FNP 4[+] против Psychic.*Hazardous' : '') +
    (defence.toughness ? '.*[+]' + defence.toughness + ' Toughness' : '') + (defence.armourSave ? '.*Save ' + defence.armourSave + '[+]' : '');
  const reaction = page.getByRole('dialog').getByRole('button', { name: new RegExp(label) });
  await reaction.click();
  await expect(reaction).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(defence.rule);
  if (defence.rangeLimit) expect(result()?.state.pending).toBeNull();
});

for (const [rule, detachment, keyword] of [
  ['Mortal Thralls', 'Chaos Cult', 'DAMNED'], ['Shambling Wall', 'Shamblerot Vectorium', 'POXWALKERS'],
] as const) test(rule + ' offers a valid support unit in the attack dialog', async ({ page }) => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Defender', models: [{ ...profile, keywords: ['HERETIC ASTARTES', 'DEATH GUARD', 'INFANTRY'] }] },
    { name: 'Support', models: [{ ...profile, keywords: [keyword, 'INFANTRY'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const opening: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: model.owner === 1 ? 20 : 30, y: index === 1 ? 22 : 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [target, , source] = opening.models!;
  const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = await mountMatch(page, pending);
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(rule + '.*Defender.*Support.*1 CP') }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.state.rosterStratagemEffects?.[rule + ' ally:1-0']).toBe('1-1');
});

for (const rule of ['Point-blank Brutality', 'Forged in Fire', 'Eye of the Swarm', 'Foebreaker Firestorm'] as const) test(rule + ' updates an engaged shooter’s profile', async ({ page }) => {
  const card = attackBoostStratagems[rule];
  const firestorm = rule === 'Foebreaker Firestorm';
  const weapon = { ...profile.weapons![0], ...(rule === 'Forged in Fire' || firestorm ? { hit: null, keywords: ['Torrent'], rulesText: '[Blast 2]' } : {}) };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Shooter', models: [{ ...profile, keywords: [...card.keywords, ...(firestorm ? ['VEHICLE'] : [])], weapons: [weapon] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
  await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
  await page.getByRole('button', { name: rule, exact: true }).click();
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Shooter', exact: true }).click();
  await prompt.getByRole('button', { name: /Shooter.*1 CP/ }).click();
  await expect(prompt).toHaveCount(0);
  const updated = result()!.state;
  const modified = boardModelProfile(updated, updated.models![0])?.weapons?.[0];
  if (!firestorm) expect(modified?.keywords).toContain('Close-quarters');
  expect(updated.scores?.[1]?.cp).toBe(0);
  if (rule === 'Forged in Fire' || firestorm) expect(modified).toMatchObject({ attacks: 2, rulesText: '' });
  else if (rule === 'Point-blank Brutality') expect(modified?.keywords).toContain('Ignores Cover');
});

for (const rule of ['Territorial Infection', 'Blooming Pestilence', 'Plaguesurge', 'Gnawing Hunger', 'Avatars of Decay', 'All Is Rot'] as const) test(rule + ' is playable from the model during its window', async ({ page }) => {
  const card = attackBoostStratagems[rule];
  const phase = rule === 'Avatars of Decay' || rule === 'All Is Rot' ? 2 : 0;
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [card.detachment],
    roster: [{ name: 'Anchor', models: [{ ...profile, keywords: [...card.keywords] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active: 1, round: 1, phase,
    phaseOpening: '1:1:' + phase, models: ready.models?.map((model, index) => ({ ...model, position: { x: 20 + index * (rule === 'All Is Rot' ? 1 : 10), y: 20 } })),
    scores: { 1: { cp: card.cost, primary: 0, secondary: 0 } } });
  if ('openingPhase' in card) {
    await page.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
  } else {
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: rule, exact: true }).click();
  }
  const prompt = page.getByRole('dialog', { name: rule });
  await prompt.getByRole('button', { name: 'Anchor', exact: true }).click();
  await prompt.getByRole('button', { name: new RegExp('Anchor.*' + card.cost + ' CP') }).click();
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(rule);
});

for (const boost of [
  { rule: 'Slayers of Abominations', phase: 4, cost: 1, detachment: "Marshal's Household", keywords: ['SWORD BRETHREN SQUAD'],
    opponent: true, enemyKeywords: ['VEHICLE'] },
  { rule: 'Rites of Exorcism', phase: 2, cost: 1, detachment: 'Ordo Malleus, Daemon Hunters', keywords: ['INQUISITOR'],
    opponent: true, marksTarget: true, enemyKeywords: ['DAEMON'] },
  { rule: 'Fleshy Curse', phase: 2, cost: 1, detachment: 'Cabal of Chaos', keywords: ['HERETIC ASTARTES', 'PSYKER'],
    opening: true, opponent: true, marksTarget: true },
  { rule: 'Horrific Incursion', phase: 1, cost: 1, detachment: 'Nightmare Hunt', keywords: ['HERETIC ASTARTES'],
    arrivedFromReserve: true, opponent: true, marksTarget: true, enemyKeywords: ['INFANTRY'] },
  { rule: 'Warp-twisted Terrors', phase: 1, cost: 1, detachment: 'Murdertalon Raiders', keywords: ['WARP TALONS'],
    recentMove: true, opponent: true, marksTarget: true, enemyKeywords: ['INFANTRY'] },
  { rule: 'Prime Target', phase: 2, cost: 1, detachment: 'Veiled Blade Elimination Force', keywords: ['AGENTS OF THE IMPERIUM'] },
  { rule: 'Line of Fire', phase: 2, cost: 1, detachment: 'Ordo Hereticus, Purgation Force', keywords: ['ADEPTUS ARBITES'] },
  { rule: 'Emperor’s Will', phase: 1, cost: 1, detachment: 'Imperialis Fleet', keywords: ['AGENTS OF THE IMPERIUM'] },
  { rule: 'Instant of Grace', phase: 0, cost: 1, detachment: 'Angelic Inheritors', keywords: ['ADEPTUS ASTARTES', 'INFANTRY', 'BLOOD ANGELS'] },
  { rule: 'Birth of a Saga', phase: 0, cost: 1, detachment: 'Champions of Fenris', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] },
  { rule: 'Ancient Fury', phase: 0, cost: 1, detachment: "Medusa's Wrath", keywords: ['ADEPTUS ASTARTES', 'DREADNOUGHT'] },
  { rule: 'Might of the machine Spirit', phase: 0, cost: 1, detachment: 'Ironstorm Spearhead', keywords: ['ADEPTUS ASTARTES', 'VEHICLE'] },
  { rule: 'Priority Strike', phase: 2, cost: 1, detachment: 'Ceramite Sentinels', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'],
    opponent: true, shootingSelection: true, enemyKeywords: ['VEHICLE'] },
  { rule: 'Priority Strike', phase: 4, cost: 1, detachment: 'Ceramite Sentinels', keywords: ['ADEPTUS ASTARTES', 'MOUNTED'],
    opponent: true, enemyKeywords: ['MONSTER'] },
  { rule: 'Murderous Fusillade', phase: 2, cost: 1, detachment: 'Shadowmark Talon', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'],
    opponent: true, shootingSelection: true, arrivedFromReserve: true },
  { rule: 'Profane Zeal', phase: 2, cost: 1, detachment: 'Pactbound Zealots', keywords: ['Heretic Astartes', 'Chaos Undivided'] },
  { rule: 'Violent Excess', phase: 4, cost: 1, detachment: 'Mercurial Host', keywords: ['Emperor’s Children'] },
  { rule: 'Merciless Reclamation', phase: 2, cost: 2, detachment: 'Starshatter Arsenal', keywords: ['NECRONS'], radial: true },
  { rule: 'Close-quarters Excruciation', phase: 2, cost: 1, detachment: 'Court of the Phoenician', keywords: ['Emperor’s Children'] },
  { rule: 'Soulsight', phase: 2, cost: 1, detachment: 'Devoted of Ynnead', keywords: ['YNNARI'] },
  { rule: 'Cruel Bladesman', phase: 4, cost: 1, detachment: 'Peerless Bladesmen', keywords: ['Emperor’s Children'], charged: true },
  { rule: 'Planned Strikes', phase: 4, cost: 1, detachment: 'Exhibition of Slaughter', keywords: ['WYCH CULT'], opponent: true },
  { rule: 'Avowed Destruction', phase: 4, cost: 1, detachment: 'Fist of the God-Emperor', keywords: ['CRUSADER SQUAD'],
    opponent: true, mode: 'Sustained Hits 1' },
  { rule: 'Vindictive Artillerists', phase: 2, cost: 1, detachment: 'Madcap Meks', keywords: ['MEK GUNZ'],
    opponent: true, shootingSelection: true, mode: 'Hazardous' },
  { rule: 'Relics of the Dark Age', phase: 2, cost: 1, detachment: 'Wrath of the Rock', keywords: ['ADEPTUS ASTARTES', 'INFANTRY'],
    opponent: true, shootingSelection: true },
  { rule: 'Purgation Sweep', phase: 2, cost: 1, detachment: 'Null Maiden Vigil', keywords: ['ANATHEMA PSYKANA', 'INFANTRY'],
    opponent: true, shootingSelection: true, unitName: 'Witchseeker Squad' },
  { rule: 'Focused Immolation', phase: 2, cost: 1, detachment: 'Fires of Purgation', keywords: ['PURGATION SQUAD'],
    opponent: true, shootingSelection: true, marksTarget: true },
  { rule: 'Harmonised Exorcism', phase: 2, cost: 1, detachment: 'Chorus of Condemnation', keywords: ['EXORCIST'],
    opponent: true, shootingSelection: true, marksTarget: true, support: ['ADEPTA SORORITAS', 'INFANTRY', 'FLY'] },
  { rule: 'Hellfire Rounds', phase: 2, cost: 1, detachment: 'Black Spear Task Force', keywords: ['KILL TEAM'],
    opponent: true, shootingSelection: true },
  { rule: 'The Spoor of Frailty', phase: 2, cost: 1, detachment: 'Annihilation Legion', keywords: ['DESTROYER CULT'] },
  { rule: 'Titanic Duel', phase: 2, cost: 1, detachment: 'Lords of Dread', keywords: ['CHAOS KNIGHTS', 'CHARACTER'],
    opponent: true, marksTarget: true, enemyKeywords: ['VEHICLE', 'TITANIC'] },
  { rule: 'Focused Firepower', phase: 2, cost: 1, detachment: 'Windrider Host', keywords: ['VYPER'] },
  { rule: 'Droning Horror', phase: 2, cost: 1, detachment: 'Flyblown Host', keywords: ['PLAGUE MARINES'],
    opponent: true, shootingSelection: true },
  { rule: 'Fate Inescapable', phase: 2, cost: 1, detachment: 'Seer Council', keywords: ['ASURYANI', 'INFANTRY'],
    opponent: true, support: ['ASURYANI', 'PSYKER'] },
  { rule: 'Divine Guidance', phase: 2, cost: 1, detachment: 'Army of Faith', keywords: ['ADEPTA SORORITAS'] },
  { rule: 'Targeting Override', phase: 2, cost: 1, detachment: 'Haloscreed Battle Clade', keywords: ['ADEPTUS MECHANICUS'] },
  { rule: 'Eradication Protocols', phase: 2, cost: 1, detachment: 'Haloscreed Battle Clade', keywords: ['ADEPTUS MECHANICUS'] },
  { rule: 'Primed and Readied', phase: 2, cost: 1, detachment: 'Host of Ascension', keywords: ['GENESTEALER CULTS'], shootingSelection: true, opponent: true },
  { rule: 'Honoured Interred', phase: 2, cost: 1, detachment: 'Might of the Moritoi', keywords: ['ADEPTUS CUSTODES', 'DREADNOUGHT'] },
  { rule: 'Never Outgunned', phase: 2, cost: 1, detachment: 'Renegade Warband', keywords: ['HERETIC ASTARTES'],
    opponent: true, shootingSelection: true, mode: 'Sustained Hits 1' },
  { rule: 'Crack Shots', phase: 2, cost: 1, detachment: 'Recon Element', keywords: ['PLATOON'] },
  { rule: 'Run Them Through!', phase: 4, cost: 1, detachment: 'Valourstrike Lance', keywords: ['IMPERIAL KNIGHTS'], opponent: true },
  { rule: 'Courage and Honour!', phase: 4, cost: 1, detachment: 'Blade of Ultramar', keywords: ['ADEPTUS ASTARTES'], opponent: true },
  { rule: 'Might of angels', phase: 4, cost: 1, detachment: 'Gladius Task Force', keywords: ['ADEPTUS ASTARTES'], opponent: true },
  { rule: 'Unbridled Feroicity', phase: 4, cost: 1, detachment: 'Saga of the Beastslayer', keywords: ['WULFEN'], opponent: true },
  { rule: 'HunTR’s Mark', phase: 2, cost: 1, detachment: 'Needgaârd Oathband', keywords: ['LEAGUES OF VOTANN'] },
  { rule: 'Distillers of Fear', phase: 4, cost: 1, detachment: 'Covenite Coterie', keywords: ['HAEMONCULUS COVENS'], opponent: true },
  { rule: 'Ruthless Killers', phase: 2, cost: 1, detachment: 'Eldritch Raiders', keywords: ['CORSAIR VOIDSCARRED'] },
  { rule: 'Superior Craftsmanship', phase: 4, cost: 2, detachment: 'Hearthband', keywords: ['LEAGUES OF VOTANN'], opponent: true },
  { rule: 'Reavers’ Flurry', phase: 4, cost: 1, detachment: 'Huron’s Marauders', keywords: ['HERETIC ASTARTES'], charged: true },
  { rule: 'Font of Filth', phase: 2, cost: 1, detachment: 'Mortarion’s Hammer', keywords: ['DEATH GUARD', 'VEHICLE'] },
  { rule: 'Mortarion’s Teachings', phase: 2, cost: 1, detachment: 'Death Lord’s Chosen', keywords: ['TERMINATOR'] },
  { rule: 'Transcendent Celerity', phase: 2, cost: 1, detachment: 'Xenocreed Congregation', keywords: ['NEOPHYTE HYBRIDS'] },
  { rule: 'Ensorcelled Infusion', phase: 2, cost: 2, detachment: 'Warpforged Cabal', keywords: ['THOUSAND SONS', 'VEHICLE'],
    support: ['THOUSAND SONS', 'PSYKER'], supportDistance: 4 },
  { rule: 'Unstoppable Force', phase: 4, cost: 1, detachment: 'Dêlve Assault Shift', keywords: ['LEAGUES OF VOTANN'], opponent: true },
  { rule: 'Warpcharged Engines', phase: 1, cost: 1, detachment: 'Renegade Raiders', keywords: ['HERETIC ASTARTES', 'TRANSPORT'] },
  { rule: 'Full-Throttle Assault', phase: 1, cost: 1, detachment: 'Goretrack Onslaught', keywords: ['WORLD EATERS', 'RHINO', 'TRANSPORT'] },
  { rule: 'Aggressive Impulse', phase: 1, cost: 1, detachment: 'Haloscreed Battle Clade', keywords: ['SKORPIUS DUNERIDER', 'TRANSPORT'] },
  { rule: 'Blades of Asuryan', phase: 2, cost: 1, detachment: 'Guardian Battlehost', keywords: ['DIRE AVENGERS'],
    opponent: true, grantsPistol: true },
  { rule: 'Doom Inescapable', phase: 2, cost: 1, detachment: 'Aspect Host', keywords: ['AVATAR OF KHAINE'],
    weaponName: 'The Wailing Doom – Ranged', adjustedWeapon: { range: 18, damage: 8 } },
  { rule: 'Execution Order', phase: 0, cost: 2, detachment: 'Ordo Hereticus, Purgation Force', keywords: ['ADEPTUS ARBITES'],
    opponent: true, marksTarget: true, enemyKeywords: ['CHARACTER'] },
  { rule: 'Suffering and Sacrifice', phase: 4, cost: 1, detachment: 'Hallowed Martyrs',
    keywords: ['ADEPTA SORORITAS', 'INFANTRY'], opponent: true },
  { rule: 'Deceptive Glamour', phase: 4, cost: 2, detachment: 'Changehost of Deceit',
    keywords: ['THOUSAND SONS'], opponent: true },
  { rule: 'Deranged Ferocity', phase: 4, cost: 1, detachment: 'Warpmeld Pact',
    keywords: ['TZEENTCH', 'MUTANT'], opponent: true, radial: true },
  { rule: 'Devastating Sorcery', phase: 2, cost: 2, detachment: 'Grand Coven', keywords: ['THOUSAND SONS', 'PSYKER'],
    psychicWeapon: true, adjustedWeapon: { range: 39 } },
  { rule: 'Infernal Fusillade', phase: 2, cost: 1, detachment: 'Rubricae Phalanx', keywords: ['THOUSAND SONS', 'PSYKER'],
    weaponName: 'Inferno combi-bolter', adjustedWeapon: { keywords: ['Psychic'] } },
  { rule: 'Truesilver Channelling', phase: 4, cost: 2, detachment: 'Brotherhood Strike', keywords: ['GREY KNIGHTS', 'INFANTRY'],
    psychicWeapon: true, opponent: true, adjustedWeapon: { keywords: ['Psychic', 'Devastating Wounds'] } },
  { rule: 'Point-blank Destruction', phase: 2, cost: 1, detachment: 'Fellhammer Siege-host', keywords: ['HERETIC ASTARTES'],
    opponent: true, grantsPistol: true },
  { rule: 'Point-Blank Purgation', phase: 2, cost: 1, detachment: 'Hallowed Conclave', keywords: ['GREY KNIGHTS', 'INFANTRY'],
    opponent: true, grantsPistol: true },
  { rule: 'Ceaseless Onslaught', phase: 3, cost: 1, detachment: 'Rapid Evisceration', keywords: ['EMPEROR’S CHILDREN', 'INFANTRY'],
    opponent: true, afterTransportNormal: true },
  { rule: 'Combat Debarkation', phase: 2, cost: 1, detachment: 'Mont’ka', keywords: ['T’AU EMPIRE', 'INFANTRY'],
    opponent: true, afterTransportNormal: true },
  { rule: 'Auto-oracular Retrieval', phase: 2, cost: 2, detachment: 'Explorator Maniple', keywords: ['ADEPTUS MECHANICUS'],
    afterTransportNormal: true },
  { rule: 'Rapid Dispersal', phase: 1, cost: 1, detachment: 'Mechanised Assault', keywords: ['ASTRA MILITARUM', 'INFANTRY'],
    afterTransportNormal: true },
  { rule: 'Dynamic Breakthrough', phase: 1, cost: 1, detachment: 'Rapid Evisceration', keywords: ['EMPEROR’S CHILDREN', 'VEHICLE'] },
  { rule: 'Warp Stalkers', phase: 1, cost: 1, detachment: 'Possessed Slaughterband', keywords: ['WORLD EATERS', 'POSSESSED'] },
  { rule: 'Trail of Destruction', phase: 1, cost: 1, detachment: 'Brazen Engines', keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'] },
  { rule: 'Murkshadows', phase: 1, cost: 1, detachment: 'Plague Legion', keywords: ['LEGIONES DAEMONICA', 'NURGLE', 'INFANTRY'] },
  { rule: 'Chronoshift', phase: 1, cost: 1, detachment: 'Starshatter Arsenal', keywords: ['NECRONS', 'MOUNTED'] },
  { rule: 'Spreading Madness', phase: 3, cost: 1, detachment: 'Cursed Legion', keywords: ['NECRONS', 'INFANTRY'] },
  { rule: 'Dominance Protocols', phase: 0, cost: 1, detachment: 'Hand of the Dynasty', keywords: ['IMMORTALS'] },
  { rule: 'Final Hour', phase: 0, cost: 1, detachment: 'Hammer of the Emperor', keywords: ['SQUADRON'], belowHalf: true },
  { rule: 'Close-range Detection', phase: 2, cost: 1, detachment: 'Designation Force', keywords: ['SCOUT SENTINEL'],
    opponent: true, opening: true },
  { rule: 'Sump-smog Screen', phase: 2, cost: 1, detachment: 'Designation Force', keywords: ['ASTRA MILITARUM', 'INFANTRY', 'SMOKE'],
    opponent: true, opponentTurn: true, opening: true },
  { rule: 'A Trophy for the Throne', phase: 4, cost: 1, detachment: 'Butchers of Khorne', keywords: ['TERMINATOR SQUAD'],
    opponent: true, charged: true, enemyKeywords: ['VEHICLE'] },
  { rule: 'Daemonic Strength', phase: 4, cost: 1, detachment: 'Possessed Slaughterband',
    keywords: ['WORLD EATERS', 'POSSESSED', 'EXALTED EIGHTBOUND'], opponent: true, charged: true, enemyKeywords: ['VEHICLE'] },
  { rule: 'Bloodthirsty Horde', phase: 4, cost: 1, detachment: 'Cult of Blood',
    keywords: ['WORLD EATERS', 'JAKHALS'], opponent: true },
  { rule: 'Apoplectic Clarity', phase: 2, cost: 1, detachment: 'Brazen Engines',
    keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], opponent: true, shootingSelection: true },
  { rule: 'Apoplectic Clarity', phase: 4, cost: 1, detachment: 'Brazen Engines',
    keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], opponent: true, charged: true },
  { rule: 'Trophy Hunter', phase: 4, cost: 1, detachment: 'Lords of Dread', keywords: ['CHAOS KNIGHTS', 'CHARACTER'],
    opponent: true, consolidate: true },
  { rule: 'Moment of Glory', phase: 4, cost: 1, detachment: 'Questoris Companions', keywords: ['IMPERIAL KNIGHTS', 'TITANIC'],
    opponent: true, consolidate: true },
  { rule: 'Inevitable Annihilation', phase: 2, cost: 1, detachment: 'Grav‑Assault Force', keywords: ['Grav-assault'],
    opponent: true, shootingSelection: true },
  { rule: 'Experimental Ammunition', phase: 2, cost: 1, detachment: 'Experimental Prototype Cadre', keywords: ['BATTLESUIT', 'CHARACTER'],
    opponent: true, shootingSelection: true, mode: '\\+1 Strength \\+1 AP \\+ Hazardous', alternateMode: /Fighter · \+1 Strength · 1 CP/ },
]) test(boost.rule + (['Priority Strike', 'Apoplectic Clarity'].includes(boost.rule) ? (boost.phase === 2 ? ' in Shooting' : ' in Fight') : '') +
  ' is chosen before activation through the roster-stratagem selector', async ({ page }) => {
  const unitName = boost.unitName ?? 'Fighter';
  const baseWeapon = profile.weapons![0];
  const weapon = { ...baseWeapon, name: boost.weaponName ?? (boost.grantsPistol ? 'Storm Bolter' : baseWeapon.name),
    ...(boost.psychicWeapon ? { keywords: ['Psychic'], range: boost.phase === 4 ? null : baseWeapon.range } : {}) };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [boost.detachment],
    roster: [{ name: unitName, models: [{ ...profile, keywords: boost.keywords, weapons: [weapon] }] }, ...(boost.support
      ? [{ name: 'Support', models: [{ ...profile, keywords: boost.support }] }] : [])] }).state;
  const ready = boost.opponent ? applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent',
    models: [{ ...profile, keywords: boost.enemyKeywords ?? profile.keywords }] }] }).state : own;
  const spacing = boost.consolidate ? 7 : boost.phase === 4 || boost.grantsPistol ? 1 : 10;
  const active = boost.opponentTurn ? 2 : 1;
  const result = await mountMatch(page, { ...ready, firstPlayer: 1, active, round: 1, phase: boost.phase,
    phaseOpening: boost.opening || ['Suffering and Sacrifice', 'Deceptive Glamour'].includes(boost.rule) ? '1:' + active + ':' + boost.phase : undefined,
    lastMovement: boost.recentMove ? { phase: '1:1:1', units: ['1-0'] } : undefined,
    arrivals: boost.arrivedFromReserve ? { '1-0': { round: 1, active: 1, phase: 1, method: 'reserve' } } :
      boost.afterTransportNormal ? { '1-0': { round: 1, active: 1, phase: 1,
        method: 'transport', rapid: true, afterTransportNormal: true } } : undefined,
    models: ready.models?.map((model, index) => ({ ...model,
      ...(boost.belowHalf && model.owner === 1 ? { wounds: 1, maxWounds: 4 } : {}),
      position: { x: 20 + index * (model.unit === 'Support' ? boost.supportDistance ?? spacing : spacing), y: 20 } })),
    ...(boost.consolidate ? {
      fighting: { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] },
      fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    } : {}),
    charges: boost.charged ? { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [3, 3] } } : undefined,
    scores: { 1: { cp: boost.cost, primary: 0, secondary: 0 } } });
  if (boost.shootingSelection) {
    await expect(page.getByRole('button', { name: boost.rule, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: 'Выбрать для стрельбы', exact: true }).click();
  }
  if (boost.radial) {
    await page.getByRole('button', { name: /^Ranger 1-0-/ }).click();
    await page.getByRole('button', { name: boost.rule + ' · ' + boost.cost + ' CP', exact: true }).click();
  } else if (boost.opening || ['Suffering and Sacrifice', 'Deceptive Glamour'].includes(boost.rule)) {
    await page.getByRole('dialog', { name: boost.rule }).getByRole('button', { name: 'Выбрать отряд' }).click();
    if (boost.rule === 'Sump-smog Screen') await page.getByRole('button', { name: 'Пропустить · Smokescreen', exact: true }).click();
  } else await page.getByRole('button', { name: boost.rule, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: boost.rule });
  if (!boost.radial) await dialog.getByRole('button', { name: unitName, exact: true }).click();
  if (boost.marksTarget) {
    await dialog.getByRole('button', { name: 'Выбрать цель на карте' }).click();
    await page.getByRole('button', { name: /^Ranger 2-0-/ }).click();
  }
  if (boost.mode) await expect(dialog.getByRole('button', { name: boost.alternateMode ?? /Fighter · Lethal Hits · 1 CP/ })).toBeVisible();
  await dialog.getByRole('button', { name: new RegExp(unitName + '.*' + (boost.mode ?? '') + '.*' + boost.cost + ' CP') }).click();
  await expect(dialog).toHaveCount(0);
  expect(result()?.state.scores?.[1]?.cp).toBe(0);
  expect(result()?.label).toContain(boost.rule);
  if (boost.mode) expect(result()?.label).toMatch(new RegExp(boost.mode));
  if (boost.marksTarget) expect(result()?.label).toContain('→ Opponent');
  if (boost.grantsPistol) expect(boardModelProfile(result()!.state, result()!.state.models![0])?.weapons?.[0].keywords).toContain('Pistol');
  if (boost.adjustedWeapon) expect(boardModelProfile(result()!.state, result()!.state.models![0])?.weapons?.[0]).toMatchObject(boost.adjustedWeapon);
});
