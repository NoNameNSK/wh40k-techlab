import { expect, test } from '@playwright/test';
import pg from 'pg';
import { capturePowerMatrix, cpTurn, initial, layout, movementPhaseKey, replay, sporeMineProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { connect } from './room-client';

test('Sigil of Exigence relocates a token on both boards and restores the targeting window on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const [defender, attacker] = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await defender.request.post('/api/create')).json();
    const second = await (await attacker.request.post('/api/join', { data: { code: first.code } })).json();
    const weapon = { name: 'Test rifle', count: 1, range: 18, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] };
    const start = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctic Spearhead'], roster: [
      { name: 'Librarian', enhancements: ['Sigil of Exigence'], models: [
        { ...sporeMineProfile, name: 'Librarian', keywords: ['Grey Knights', 'Character', 'Infantry'] },
      ] },
    ] }).state;
    const both = applyAction(start, [], 2, { type: 'setRoster', roster: [{ name: 'Shooter', models: [
      { ...sporeMineProfile, name: 'Shooter', keywords: ['Infantry'], weapons: [weapon] },
    ] }] }).state;
    const [librarian, shooter] = both.models!;
    librarian.position = { x: 10, y: 12 };
    shooter.position = { x: 20, y: 12 };
    const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [first.code, state]);
    for (const [context, session] of [[defender, first], [attacker, second]] as const) {
      await context.addInitScript(entry => localStorage.setItem('techlab-session', JSON.stringify(entry)), session);
    }
    const [a, b] = await Promise.all([defender.newPage(), attacker.newPage()]);
    const browserIssues: string[] = [];
    a.on('pageerror', error => browserIssues.push(error.message));
    a.on('websocket', socket => socket.on('socketerror', error => browserIssues.push(error)));
    await Promise.all([a.goto('/'), b.goto('/')]);
    const home = await connect(defender.request, baseURL!, first.code);
    const away = await connect(attacker.request, baseURL!, first.code);
    try {
      await away.send({ type: 'proposeShot', attacker: shooter.id, target: librarian.id, weapon: 0 }, away.current().version);
      const relocate = a.getByRole('button', { name: 'Переставить · Librarian', exact: true });
      await expect.poll(async () => await relocate.isVisible() || browserIssues.join(' · '), { timeout: 10_000 }).toBe(true);
      await relocate.click();
      const field = a.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      await field.click({ position: { x: bounds.width * 44 / 60, y: bounds.height * 12 / 44 } });
      await a.getByRole('button', { name: 'Подтвердить Sigil of Exigence', exact: true }).click();
      await expect.poll(() => away.current().snapshot.pending).toBeNull();
      await expect.poll(() => away.current().snapshot.models?.[0].position?.x).toBeGreaterThan(40);
      await expect(b.locator('[data-board-model="' + librarian.id + '"]')).toBeVisible();
      const { version } = away.current();
      const record = replay.parse(await (await attacker.request.get('/api/rooms/' + first.code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Sigil of Exigence');
      await home.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => away.current().snapshot.models?.[0].position?.x).toBe(10);
      await expect(a.getByRole('button', { name: 'Переставить · Librarian', exact: true })).toBeVisible();
    } finally {
      await Promise.all([home.close(), away.close()]);
    }
  } finally {
    await Promise.all([defender.close(), attacker.close(), pool.end()]);
  }
});

test('Reaper’s Wager updates the shared leader through the central Conductor prompt and rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Reaper’s Wager'], roster: [
      { name: 'Archon', enhancements: ['Conductor of Torment'], models: [
        { ...sporeMineProfile, name: 'Archon', keywords: ['Drukhari', 'Archon', 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    roster.models!.forEach((model, index) => { model.position = { x: 10 + 5 * index, y: 12 }; });
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0, phaseOpening: '2:1:0',
      reaperWager: { 1: 'harlequins' }, painTokens: { 1: 0 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.getByRole('button', { name: 'Применить', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.reaperWager?.[1]).toBe('drukhari');
      await expect(b.getByText('Callous Competition · Drukhari', { exact: true })).toBeVisible();
      expect(observer.current().snapshot.painTokens?.[1]).toBe(1);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Conductor of Torment');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.reaperWager?.[1]).toBe('harlequins');
      await expect(a.getByRole('button', { name: 'Применить', exact: true })).toBeVisible();
    } finally {
      await Promise.all([author.close(), observer.close()]);
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Noospheric Transference selects units in the central dialog and shows the shared mode on both boards', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const scion = { ...sporeMineProfile, name: 'Skitarii', keywords: ['Adeptus Mechanicus', 'Infantry'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Haloscreed Battle Clade'], roster: [
      { name: 'Rangers', models: [scion] },
      { name: 'Vanguard', models: [scion] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    roster.models!.forEach((model, index) => { model.position = { x: 10 + index * 5, y: 10 }; });
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 0 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.getByRole('button', { name: 'Rangers · 1-0', exact: true }).click();
      await a.getByRole('button', { name: 'Vanguard · 1-1', exact: true }).click();
      await a.getByRole('combobox', { name: 'Режим', exact: true }).selectOption('Muted Servomotors');
      await a.getByRole('button', { name: 'Подтвердить HALO OVERRIDE', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.haloOverrides?.[1]?.targets).toEqual(['1-0', '1-1']);
      await expect(b.getByText('Muted Servomotors', { exact: true })).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Noospheric Transference');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.haloOverrides?.[1]).toBeUndefined();
    } finally {
      await Promise.all([author.close(), observer.close()]);
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Sally Forth can be played from the bearer and undone before rolling a charge', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const profile = { ...sporeMineProfile, keywords: ['Adeptus Custodes', 'Infantry'], rules: ['Martial Ka’tah'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Solar Watch'], roster: [
      { name: 'Shield-Captain', enhancements: ['Sally Forth'], models: [
        { ...profile, name: 'Shield-Captain', keywords: [...profile.keywords, 'Character'] },
      ] },
      { name: 'Custodian Guard', models: [{ ...profile, name: 'Custodian Guard' }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    const [captain, guard, target] = roster.models!;
    captain.position = { x: 12, y: 17 };
    guard.position = { x: 12, y: 12 };
    target.position = { x: 19, y: 12 };
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 3 };
    state.phaseOpening = movementPhaseKey(state);
    state.advances = { '1-1': { turn: cpTurn(state), roll: 3 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await page.locator('[data-board-model="' + captain.id + '"]').click();
      await page.getByRole('button', { name: 'Sally Forth · Custodian Guard', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.sallyForth?.[1]?.target).toBe('1-1');
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Sally Forth');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.sallyForth?.[1]).toBeUndefined();
    } finally {
      await Promise.all([author.close(), observer.close()]);
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Combat Deployment is logged and its passenger protection rolls back on both boards', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const transportProfile = { ...sporeMineProfile, name: 'Coronus Grav-carrier',
      keywords: ['Adeptus Custodes', 'Vehicle', 'Transport', 'Grav-assault'], wounds: 8 };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Grav‑Assault Force'], roster: [
      { name: 'Coronus Grav-carrier', enhancements: ['Combat Deployment (Upgrade)'], models: [transportProfile] },
      { name: 'Custodian Guard', models: [{ ...sporeMineProfile, name: 'Custodian Guard', keywords: ['Adeptus Custodes', 'Infantry'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Opponent', models: [{ ...sporeMineProfile, name: 'Opponent', keywords: ['Infantry'] }] },
    ] }).state;
    const [carrier, guard, opponent] = roster.models!;
    carrier.position = { x: 12, y: 12 };
    opponent.position = { x: 22, y: 12 };
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 1,
      layout: layout.parse({ id: 'grav-assault', name: 'Grav-assault', objectives: [], terrain: [] }),
      setup: { defender: 1, sideWinner: 1, ready: [1, 2], formations: {
        1: { reserves: [], passengers: [{ unit: 1, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'arriveUnit', id: guard.id, placements: [{ id: guard.id, position: { x: 15, y: 12 } }] },
        author.current().version);
      for (const page of [a, b]) await expect(page.locator('[data-board-model="' + guard.id + '"]')).toBeVisible();
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-1']?.combatDeployment).toBe(true);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Combat Deployment');
      await observer.send({ type: 'rollback', target: version }, version);
      for (const page of [a, b]) await expect(page.locator('[data-board-model="' + guard.id + '"]')).toHaveCount(0);
      expect(observer.current().snapshot.arrivals?.['1-1']).toBeUndefined();
    } finally {
      await Promise.all([author.close(), observer.close()]);
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [rule, unit] of [
  ['Quantum Goad', 'C’tan Shard of the Nightbringer'],
  ['Singularity Matrix', 'C’tan Shard of the Deceiver'],
  ['Reletavistic Tether', 'Transcendent C’tan'],
] as const)
test(rule + ' is available in its live charge or reserve workflow', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const tether = rule === 'Reletavistic Tether';
    const tax = rule === 'Singularity Matrix';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Pantheon of Woe'], roster: [
      { name: unit, enhancements: [rule], models: [
        { ...sporeMineProfile, name: unit, keywords: ['Necrons', 'Monster', 'Character'], wounds: 8,
          rules: tether ? ['Deep Strike', 'Transdimensional Displacement'] : [] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Tank', models: [{ ...sporeMineProfile, name: 'Tank', keywords: ['Vehicle'], wounds: 8 }] },
    ] }).state;
    const [source, target] = roster.models!;
    if (!tether) source.position = { x: 12, y: 12 };
    target.position = { x: 19.8, y: 12 };
    const state: Snapshot = { ...roster, round: 2, active: tax ? 2 : 1, firstPlayer: 1, phase: tether ? 1 : 3 };
    if (tether) state.setup = { defender: 1, sideWinner: 1, ready: [1, 2],
      formations: { 1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } };
    if (tax) state.scores = { 2: { cp: 2, primary: 0, secondary: 0 } };
    if (!tether && !tax) state.advances = { '1-0': { turn: cpTurn(state), roll: 3 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (tether) {
        await a.getByRole('button', { name: unit + ' · ' + unit + ' · 1-0-0-0', exact: true }).click();
        await a.getByLabel('Режим Deep Strike').selectOption('Reletavistic Tether');
        const field = a.getByLabel('Игровое поле');
        const bounds = (await field.boundingBox())!;
        await field.click({ position: { x: bounds.width * 12 / 60, y: bounds.height * 12 / 44 } });
        await a.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
        await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']?.closeDeepStrike).toBe(rule);
      } else if (tax) {
        await observer.send({ type: 'rollCharge', id: target.id, targets: ['1-0'] }, observer.current().version);
        await expect.poll(() => observer.current().snapshot.charges?.['2-0']?.dice.length).toBe(2);
        await observer.send({ type: 'rerollCharge', id: target.id }, observer.current().version);
        await a.getByRole('button', { name: 'Lord of Deceit · +1 CP', exact: true }).click();
        await expect.poll(() => observer.current().snapshot.scores?.[2]?.cp).toBe(0);
      } else {
        await a.locator('[data-board-model="' + source.id + '"]').click();
        await expect(a.getByRole('button', { name: 'Чардж', exact: true })).toBeVisible();
        await author.send({ type: 'rollCharge', id: source.id, targets: ['2-0'] }, author.current().version);
        await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.dice.length).toBe(2);
      }
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)).toBeDefined();
      await observer.send({ type: 'rollback', target: version }, version);
      if (tether) await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']).toBeUndefined();
      else if (tax) await expect.poll(() => observer.current().snapshot.scores?.[2]?.cp).toBe(2);
      else await expect.poll(() => observer.current().snapshot.charges?.['1-0']).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Pantheon of Woe exposes Animus Damper and Distortion Fields during the phase opening', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const gun = { name: 'Gauss', range: 24, attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Pantheon of Woe'], roster: [
      { name: 'C’tan Shard of the Void Dragon', enhancements: ['Animus Damper'], models: [
        { ...sporeMineProfile, name: 'Void Dragon', keywords: ['Necrons', 'Monster', 'Character'], wounds: 8, weapons: [gun] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Tank', models: [{ ...sporeMineProfile, name: 'Tank', keywords: ['Vehicle'], wounds: 8, leadership: 7, weapons: [gun] }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = { x: 20, y: 14 };
    const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 2 };
    state.phaseOpening = movementPhaseKey(state);
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.getByRole('dialog', { name: 'Animus Damper' }).getByRole('button', { name: 'Tank · 2-0' }).click();
      for (const page of [a, b]) await expect(page.locator('.faction-resources').getByText(/Animus Damper.*Tank.*−1 Hit/)).toBeVisible();
      await a.locator('[data-board-model="' + source.id + '"]').click();
      await a.getByRole('button', { name: 'Distortion Fields · 9″ за 3 смертельные раны', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.distortionFields?.['1-0']).toBe(movementPhaseKey(state));
      const remaining = observer.current().snapshot.models?.find(model => model.id === source.id)?.wounds ?? 0;
      expect(remaining).toBeGreaterThanOrEqual(5);
      expect(remaining).toBeLessThanOrEqual(8);
      for (const page of [a, b]) await expect(page.locator('.faction-resources').getByText(/Distortion Fields 9″/)).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Distortion Fields');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.models?.find(model => model.id === source.id)?.wounds).toBe(8);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Autodivinator', 'Metalodermal Tesla Weave'] as const)
test(rule + ' resolves its triggered effect and rolls back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const auto = rule === 'Autodivinator';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Canoptek Court'], roster: [
      { name: 'Cryptek', enhancements: [rule], models: [
        { ...sporeMineProfile, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], rules: [] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Canoness', models: [{ ...sporeMineProfile, name: 'Canoness', keywords: ['Adepta Sororitas', 'Character'], wounds: 8,
        rules: auto ? ['Fiery Conviction'] : [] }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = { x: 19, y: 14 };
    const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: auto ? 0 : 3 };
    if (auto) {
      state.phaseOpening = movementPhaseKey(state);
      state.miracleDice = { 2: [{ id: 1, value: 2 }] };
    }
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (auto) {
        await b.locator('[data-board-model="' + target.id + '"]').click();
        await b.getByRole('button', { name: 'Fiery Conviction · Miracle Die 2' }).click();
        await expect.poll(() => observer.current().snapshot.scores?.[2]?.cp).toBe(1);
      } else {
        await observer.send({ type: 'rollCharge', id: target.id, targets: ['1-0'] }, observer.current().version);
        await expect.poll(() => observer.current().snapshot.charges?.['2-0']?.dice.length).toBe(2);
      }
      const { version, snapshot } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      if (auto) {
        const die = Number(/Autodivinator · D6: ([1-6])/.exec(event?.label ?? '')?.[1]);
        expect(die).toBeGreaterThan(0);
        expect(snapshot.scores?.[1]?.cp ?? 0).toBe(Number(die >= 2));
      } else {
        const wounds = Number(/Metalodermal Tesla Weave.*D6: [1-6] → ([0-3])/.exec(event?.label ?? '')?.[1]);
        expect(snapshot.models?.find(model => model.id === target.id)?.wounds).toBe(target.wounds - wounds);
      }
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.models?.find(model => model.id === target.id)?.wounds).toBe(target.wounds);
      if (auto) await expect.poll(() => observer.current().snapshot.miracleDice?.[2]?.length).toBe(1);
      else await expect.poll(() => observer.current().snapshot.charges?.['2-0']).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Canoptek Court displays its territory, Infiltrators and selectable Hit reroll', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Gauss', range: 24, attacks: 16, hit: 2, strength: 3, ap: -1, damage: 1, count: 1, keywords: [] };
    const warrior = { ...sporeMineProfile, name: 'Warrior', keywords: ['Necrons', 'Infantry'], oc: 2, rules: [], weapons: [rifle] };
    const cryptek = { ...warrior, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Canoptek Court'], roster: [
      { name: 'Warriors', models: [warrior] },
      { name: 'Cryptek', attachedTo: 0, models: [cryptek], enhancements: ['Hyperphasic Fulcrum'] },
      { name: 'Warriors', models: [warrior] },
      { name: 'Cryptek Sanctum', attachedTo: 2, models: [cryptek], enhancements: ['Dimensional Sanctum'] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...warrior, name: 'Guard', keywords: ['Infantry'], wounds: 20, toughness: 5 }] },
    ] }).state;
    const [source, bearer, infiltrator, sanctum, target] = roster.models!;
    source.position = { x: 18, y: 14 };
    bearer.position = { x: 19, y: 16 };
    infiltrator.position = { x: 25, y: 16 };
    sanctum.position = { x: 26, y: 18 };
    target.position = { x: 29, y: 19 };
    const bounds = (left: number, right: number) => [{ x: left, y: 1 }, { x: right, y: 1 }, { x: right, y: 39 }, { x: left, y: 39 }];
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 2,
      setup: { defender: 1, sideWinner: 1, ready: [] },
      layout: layout.parse({ id: 'matrix', name: 'Matrix', terrain: [], objectives: [{ name: 'Marker', marker: source.position }],
        zones: { defender: bounds(1, 12), attacker: bounds(35, 59) } }) };
    capturePowerMatrix(state);
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    const seeded = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
    expect(seeded.attackRollWindow?.rule).toBe('Power Matrix');
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Power Matrix' });
      await prompt.getByRole('button', { name: 'Свернуть' }).click();
      for (const page of [a, b]) {
        await expect(page.locator('.faction-resources').getByText(/Power Matrix.*нейтральная зона/)).toBeVisible();
        await page.locator('[data-board-model="' + infiltrator.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.getByText('Infiltrators', { exact: true })).toBeVisible();
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      await a.getByRole('region', { name: 'Power Matrix' }).getByRole('button', { name: 'Открыть окно выбора' }).click();
      await prompt.getByRole('button', { name: 'Оставить кубы' }).click();
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.woundRerolls.some(roll =>
        roll.source === 'Hyperphasic Fulcrum')).toBe(true);
      const { version } = observer.current();
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.attackRollWindow?.rule).toBe('Power Matrix');
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Eternal Conqueror', 'Warrior Noble', 'Honourable Combatant'] as const)
test(rule + ' modifies the live combat result and supports rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const melee = rule === 'Warrior Noble';
    const weapon = { name: 'Warscythe', range: melee ? null : 24, attacks: 2, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const overlord = { ...sporeMineProfile, name: 'Overlord', keywords: ['Necrons', 'Noble', 'Character', 'Overlord'],
      weapons: [weapon], rules: [], wounds: 10 };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Obeisance Phalanx'], roster: [
      { name: 'Overlord', models: [overlord], enhancements: [rule] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Officer', models: [{ ...overlord, name: 'Officer', keywords: ['Character', 'Infantry'] }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = melee ? { x: 13.5, y: 14 } : { x: 22, y: 14 };
    const state: Snapshot = { ...roster, round: 2, active: melee ? 2 : 1, firstPlayer: 1, phase: melee ? 4 : 2,
      scores: rule === 'Honourable Combatant' ? { 2: { cp: 1, primary: 0, secondary: 0 } } : {},
      layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: target.position }], terrain: [] }) };
    if (melee) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] },
      consolidate: { passes: [], moved: [] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    const actor = melee ? observer : author;
    const approver = melee ? author : observer;
    try {
      if (rule === 'Honourable Combatant') await actor.send({ type: 'proposeManualShooting', attacker: source.id,
        targets: [{ unit: '2-0', hit: true }], remaining: [{ id: target.id, wounds: 0 }] }, actor.current().version);
      else await actor.send({ type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: melee ? target.id : source.id, target: melee ? source.id : target.id, weapon: 0 }, actor.current().version);
      await expect.poll(() => approver.current().snapshot.pending?.type).toBe(rule === 'Honourable Combatant' ? 'manualShooting' : 'shot');
      const declared = approver.current().version;
      await approver.send({ type: 'approve' }, declared);
      if (rule === 'Eternal Conqueror') {
        const prompt = a.getByRole('dialog', { name: rule, exact: true });
        await expect(prompt.getByRole('checkbox')).toHaveCount(2);
        await prompt.getByRole('checkbox').first().check();
        if (await prompt.getByRole('checkbox').nth(1).isChecked()) await prompt.getByRole('checkbox').nth(1).uncheck();
        await prompt.getByRole('button', { name: 'Подтвердить выбор' }).click();
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0].hitRerolls[0]?.source).toBe(rule);
      } else if (melee) {
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0].hit.threshold).toBe(5);
      } else await expect.poll(() => observer.current().snapshot.scores?.[2]?.cp).toBe(0);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)).toBeDefined();
      await observer.send({ type: 'rollback', target: declared }, version);
      await expect.poll(() => author.current().snapshot.pending?.type).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Obeisance Phalanx marks a foe centrally and displays the Unflinching weapon profile', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Warscythe', range: null, attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const overlord = { ...sporeMineProfile, name: 'Overlord', keywords: ['Necrons', 'Noble', 'Character', 'Overlord'], weapons: [weapon], rules: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Obeisance Phalanx'], roster: [
      { name: 'Unflinching', models: [{ ...overlord, name: 'Unflinching' }], enhancements: ['Unflinching Will'] },
      { name: 'Honourable', models: [{ ...overlord, name: 'Honourable' }], enhancements: ['Honourable Combatant'] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard Officer', models: [{ ...overlord, name: 'Officer', keywords: ['Character', 'Infantry'], wounds: 10 }] },
    ] }).state;
    const [source, honourable, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    honourable.position = { x: 14, y: 14 };
    target.position = { x: 22, y: 14 };
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 0,
      scores: { 2: { cp: 1, primary: 0, secondary: 0 } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Worthy Foes' });
      await prompt.getByRole('button', { name: 'Guard Officer · 2-0' }).click();
      for (const page of [a, b]) {
        await expect(page.locator('.faction-resources').getByText('Worthy Foes · Guard Officer')).toBeVisible();
        await page.locator('[data-board-model="' + source.id + '"]').click({ modifiers: ['Alt'] });
        await expect(page.getByRole('region', { name: 'Профиль модели' }).getByText('Precision · Anti-Infantry 5+')).toBeVisible();
      }
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.worthyFoes?.[1]?.target).toBe('2-0');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Cursed Circlet opens the radial surge after a confirmed casualty', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const model = { ...sporeMineProfile, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cursed Legion'], roster: [
      { name: 'Destroyers', models: [model] },
      { name: 'Destroyer Lord', attachedTo: 0, enhancements: ['Cursed Circlet'], models: [
        { ...model, name: 'Destroyer Lord', keywords: [...model.keywords, 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...model, name: 'Guard', keywords: ['Infantry'] }] },
    ] }).state;
    const [casualty, bearer, shooter] = roster.models!;
    casualty.position = { x: 12, y: 14 };
    bearer.position = { x: 14, y: 14 };
    shooter.position = { x: 22, y: 14 };
    const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const ownerSocket = await connect(owner.request, baseURL!, code);
    const enemySocket = await connect(enemy.request, baseURL!, code);
    try {
      await enemySocket.send({ type: 'proposeManualShooting', attacker: shooter.id, targets: [{ unit: '1-0', hit: true }],
        remaining: [{ id: casualty.id, wounds: 0 }] }, enemySocket.current().version);
      await expect.poll(() => ownerSocket.current().snapshot.pending?.type).toBe('manualShooting');
      await ownerSocket.send({ type: 'approve' }, ownerSocket.current().version);
      const prompt = a.getByRole('dialog').getByRole('button', { name: /Destroyers · Cursed Circlet/ });
      await prompt.click();
      await a.getByRole('button', { name: 'Cursed Circlet · Guard', exact: true }).click();
      await expect.poll(() => enemySocket.current().snapshot.proximityMove?.options[0]?.limit ?? 0).toBeGreaterThan(0);
      const { version } = enemySocket.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Cursed Circlet');
      await enemySocket.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => enemySocket.current().snapshot.proximityMove?.options[0]?.limit).toBeUndefined();
    } finally {
      ownerSocket.close();
      enemySocket.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Cursed Legion displays upgraded profiles and Cold Fervour after a qualifying attack', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Gauss blaster', range: 24, attacks: 12, hit: 4, strength: 4, ap: -6, damage: 3, count: 1, keywords: [] };
    const necron = { ...sporeMineProfile, movement: 8, keywords: ['Necrons', 'Infantry'], rules: [], weapons: [rifle] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cursed Legion'], roster: [
      { name: 'Warriors', models: [{ ...necron, name: 'Warrior' }] },
      { name: 'Overlord', attachedTo: 0, enhancements: ['Destroyer Ankh'], models: [
        { ...necron, name: 'Overlord', keywords: [...necron.keywords, 'Overlord', 'Character'] },
      ] },
      { name: 'Cryptek', enhancements: ['Murdermind'], models: [
        { ...necron, name: 'Cryptek', keywords: [...necron.keywords, 'Cryptek', 'Character'] },
      ] },
      { name: 'Marked Destroyer', enhancements: ['Mark of the Nekrosor'], models: [
        { ...necron, name: 'Marked Destroyer', keywords: [...necron.keywords, 'Destroyer Cult', 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...necron, name: 'Guard', keywords: ['Infantry'], toughness: 4, wounds: 10 }] },
    ] }).state;
    const [guard, ankh, cryptek, marked, target] = roster.models!;
    [guard, ankh, cryptek, marked, target].forEach((model, i) => { model.position = { x: 12 + 3 * i, y: 14 }; });
    target.position = { x: 26, y: 19 };
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of [a, b]) {
        for (const [model, move] of [[ankh, '10″'], [cryptek, '11″']] as const) {
          await page.locator('[data-board-model="' + model.id + '"]').click({ modifiers: ['Alt'] });
          const sheet = page.getByRole('region', { name: 'Профиль модели' });
          await expect(sheet.getByText(move, { exact: true })).toBeVisible();
          await expect(sheet.getByText(/Destroyer Cult/)).toBeVisible();
          await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
        }
      }
      await author.send({ type: 'proposeShot', attacker: marked.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      const declared = observer.current().version;
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(3);
      await observer.send({ type: 'rollback', target: declared }, observer.current().version);
      await expect.poll(() => author.current().snapshot.pending?.type).toBeUndefined();
      await author.send({ type: 'proposeManualShooting', attacker: ankh.id, targets: [{ unit: '2-0', hit: true }],
        remaining: [{ id: target.id, wounds: 4 }] }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('manualShooting');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.coldFervour?.[1]).toBe(cpTurn(state));
      for (const page of [a, b]) await expect(page.locator('.faction-resources').getByText('Cold Fervour · +2 Strength')).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Cold Fervour');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.coldFervour).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Quantum Abacus', 'Gravitic Bolas'] as const)
test(rule + ' resolves on the board and is recorded in the replay', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const quantum = rule === 'Quantum Abacus';
    const rifle = { name: 'Gauss Blaster', range: 24, attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const cryptek = { ...sporeMineProfile, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], rules: [], weapons: [rifle] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
      { name: 'Cryptek', models: [cryptek], enhancements: [rule] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...cryptek, name: 'Guard', keywords: ['Infantry'], wounds: 12, toughness: 4 }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = { x: 19, y: 18 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: quantum ? 3 : 2,
      scores: { 1: { cp: quantum ? 1 : 0, primary: 0, secondary: 0 } },
      layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: source.position }], terrain: [] }) };
    const pending = quantum ? applyAction(state, [], 1, { type: 'rollCharge', id: source.id, targets: ['2-0'] }) :
      applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0,
        weaponModes: [{ source: source.id, mode: 'heavy' }] });
    const seeded = quantum ? pending.state :
      withRecordedMatchRandom([6, 1], () => applyAction(pending.state, [], 2, { type: 'approve' })).state;
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const reroll = a.getByRole('button', { name: /Перебросить 2D6 · 1 CP/ });
      const prompt = a.getByRole('dialog', { name: rule });
      if (quantum) {
        await reroll.click();
        await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.rerolled).toBe(true);
      } else {
        await a.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
        await prompt.getByRole('button', { name: 'Guard · 2-0' }).click();
        for (const page of [a, b]) await expect(page.locator('.faction-resources').getByText('Gravitic Bolas · Guard', { exact: true })).toBeVisible();
      }
      const { snapshot, version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      if (quantum) {
        const die = Number(/Quantum Abacus.*D6: ([1-6]) \+ 1/.exec(event?.label ?? '')?.[1]);
        expect(die).toBeGreaterThan(0);
        expect(snapshot.scores?.[1]?.cp).toBe(Number(die >= 3));
      } else expect(event?.after.postShotEffects?.['2-0']?.[0].rule).toBe('Gravitic Bolas');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(quantum ? reroll : prompt).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Cryptek Conclave shows weapon upgrades and offers the Atomic mode in attack settings', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Gauss Blaster', range: 24, attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const cryptek = { ...sporeMineProfile, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], rules: [], weapons: [rifle] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
      { name: 'Cryptek', models: [cryptek], enhancements: ['Atomic Disintegrators'] },
      { name: 'Cryptek Support', models: [cryptek], enhancements: ['Gauntlet of Compression'] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Tank', models: [{ ...cryptek, name: 'Tank', keywords: ['Vehicle'], wounds: 12 }] },
    ] }).state;
    const [source, support, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    support.position = { x: 14, y: 14 };
    target.position = { x: 20, y: 18 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of [a, b]) {
        await page.locator('[data-board-model="' + support.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.getByText('30″', { exact: true })).toBeVisible();
        await expect(sheet.getByText('Assault', { exact: true })).toBeVisible();
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      const token = a.locator('[data-board-model="' + source.id + '"]');
      await token.scrollIntoViewIfNeeded();
      const from = (await token.boundingBox())!;
      const to = (await a.locator('[data-board-model="' + target.id + '"]').boundingBox())!;
      await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await a.mouse.down();
      await a.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await a.mouse.up();
      await a.getByRole('button', { name: 'Выбрать способности и рассчитать' }).click();
      const modes = a.getByRole('combobox', { name: 'Technosorcerous Augmentations' });
      await expect(modes.getByRole('option')).toHaveCount(8);
      await modes.selectOption('antiVehicle5');
      await a.getByRole('button', { name: 'Предложить стрельбу' }).click();
      await expect.poll(() => {
        const { pending } = observer.current().snapshot;
        return pending?.type === 'shot' ? pending.weaponModes : undefined;
      }).toEqual([{ source: source.id, mode: 'antiVehicle5' }]);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.pending).toMatchObject({ weaponModes: [{ mode: 'antiVehicle5' }] });
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Ingrained Superiority', 'Eternal Madness'] as const)
test(rule + ' opens its combat decision and restores it on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const superiority = rule === 'Ingrained Superiority';
    const rifle = { name: 'Gauss blaster', range: 24, attacks: 12, hit: 2, strength: 12, ap: -1, damage: 1, count: 1, keywords: [] };
    const blade = { ...rifle, name: 'Blade', range: null, attacks: 1 };
    const necron = { ...sporeMineProfile, name: 'Necron', keywords: ['Necrons', 'Infantry'], rules: [], wounds: 10,
      toughness: 4, save: 4, weapons: [rifle, blade] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
      { name: 'Lychguard', models: [necron] },
      { name: 'Overlord', attachedTo: 0, enhancements: [rule], models: [
        { ...necron, name: 'Overlord', keywords: ['Necrons', 'Infantry', 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...necron, name: 'Guard', keywords: ['Infantry'] }] },
    ] }).state;
    const [model, bearer, guard] = roster.models!;
    model.position = { x: 12, y: 15 };
    bearer.position = { x: 12, y: 17 };
    guard.position = superiority ? { x: 20, y: 15 } : { x: 13.5, y: 15 };
    if (!superiority) model.wounds = 1;
    const state: Snapshot = { ...roster, firstPlayer: 1, active: superiority ? 1 : 2, phase: superiority ? 2 : 4 };
    if (!superiority) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] },
      consolidate: { passes: [], moved: [] } };
    const pending = applyAction(state, [], state.active, { type: 'proposeShot', mode: superiority ? undefined : 'melee',
      attacker: superiority ? model.id : guard.id, target: superiority ? guard.id : model.id, weapon: superiority ? 0 : 1 }).state;
    const seeded = superiority ?
      withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state :
      withRecordedMatchRandom([6, 6, 1, 4], () => applyAction(pending, [], 1, { type: 'approve' })).state;
    if (!superiority) expect(seeded.fightOnDeathRules?.[model.id]).toBe('Eternal Madness');
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: rule, exact: true });
      if (superiority) {
        await prompt.getByRole('button', { name: /Critical Wounds/ }).click();
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0].saves[0]?.ap).toBe(-2);
      } else {
        const report = a.getByRole('dialog', { name: 'Результат атаки' });
        await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
        await prompt.getByRole('button', { name: /Пропустить|без атаки|Не атаковать/i }).click();
        await expect.poll(() => observer.current().snapshot.models?.find(candidate => candidate.id === model.id)?.position).toBeNull();
      }
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.some(event => event.version === version)).toBe(true);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Annihilation Protocol offers a free charge reroll against a weakened target', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
      { name: 'Destroyers', models: [{ ...sporeMineProfile, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard', keywords: ['Infantry'], wounds: 10 }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 15 };
    target.position = { x: 18, y: 15 };
    target.wounds = 4;
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 3 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'rollCharge', id: source.id, targets: ['2-0'] }, author.current().version);
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.bonus).toBe(1);
      const reroll = a.getByRole('button', { name: /Перебросить 2D6 · Annihilation Protocol/ });
      await reroll.click();
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.rerolled).toBe(true);
      const { version, snapshot } = observer.current();
      expect(snapshot.charges?.['1-0']?.bonus).toBe(1);
      expect(snapshot.scores?.[1]?.cp ?? 0).toBe(0);
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.label).toContain('Annihilation Protocol');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(reroll).toBeVisible();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Soulless Reaper interrupts Fall Back from the centre prompt and rolls back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const destroyer = { ...sporeMineProfile, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
      { name: 'Destroyers', models: [destroyer] },
      { name: 'Destroyer Lord', attachedTo: 0, enhancements: ['Soulless Reaper'], models: [
        { ...destroyer, name: 'Destroyer Lord', keywords: [...destroyer.keywords, 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...destroyer, name: 'Guard', keywords: ['Infantry'] }] },
    ] }).state;
    const [member, bearer, guard] = roster.models!;
    member.position = { x: 12, y: 15 };
    bearer.position = { x: 9.5, y: 15 };
    guard.position = { x: 13.5, y: 15 };
    const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 1 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const retreating = await connect(enemy.request, baseURL!, code);
    try {
      await retreating.send({ type: 'declareFallBack', id: guard.id, mode: 'ordered' }, retreating.current().version);
      const prompt = a.getByRole('dialog', { name: 'Soulless Reaper' });
      await expect(b.getByText('Соперник реагирует на объявление Fall Back')).toBeVisible();
      await prompt.getByRole('button', { name: 'Бросить D6' }).click();
      await expect.poll(() => retreating.current().snapshot.fallBackInterruption).toBeUndefined();
      const { version, snapshot } = retreating.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      const die = Number(/Soulless Reaper.*D6: ([1-6])/.exec(event?.label ?? '')?.[1]);
      expect(die).toBeGreaterThan(0);
      if (die >= 3) expect(snapshot.stationaryDuringMovement?.['2-0']).toBe(cpTurn(state));
      else expect(snapshot.fallBacks?.['2-0']?.mode).toBe('ordered');
      await retreating.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
    } finally {
      retreating.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Demanding Leader', 'Chrono-impedance Fields'] as const)
test(rule + ' selects a valid unit centrally and shows it on both boards', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Starshatter Arsenal'], roster: [
      { name: 'Chronomancer', enhancements: [rule], models: [
        { ...sporeMineProfile, name: 'Chronomancer', keywords: ['Necrons', 'Character'] },
      ] },
      { name: 'Skimmer', models: [{ ...sporeMineProfile, name: 'Skimmer', keywords: ['Necrons', 'Vehicle'] }] },
      { name: 'Titan', models: [{ ...sporeMineProfile, name: 'Titan', keywords: ['Necrons', 'Vehicle', 'Titanic'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    const [source, skimmer, titan, hostile] = roster.models!;
    source.position = { x: 12, y: 14 };
    skimmer.position = { x: 15, y: 14 };
    titan.position = { x: 12, y: 17 };
    hostile.position = { x: 25, y: 20 };
    const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 0 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.locator('[data-board-model="' + source.id + '"]').click();
      await a.getByRole('button', { name: rule, exact: true }).click();
      const prompt = a.getByRole('dialog', { name: rule });
      await expect(prompt.getByRole('button', { name: /Titan/ })).toHaveCount(0);
      await prompt.getByRole('button', { name: 'Skimmer · 1-1' }).click();
      const mark = (page: typeof a) => page.locator('.faction-resources').getByText(rule + ' · Skimmer', { exact: true });
      for (const page of [a, b]) await expect(mark(page)).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.starshatterCommand?.[source.id + ':' + rule]?.target).toBe('1-1');
      await observer.send({ type: 'rollback', target: version }, version);
      for (const page of [a, b]) await expect(mark(page)).toHaveCount(0);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Starshatter Arsenal presents weapon grants and improves the attack against an objective holder', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Gauss Blaster', range: 24, attacks: 12, hit: 4, strength: 7, ap: -1, damage: 1, count: 1, keywords: [] };
    const necron = { ...sporeMineProfile, name: 'Barge', keywords: ['Necrons', 'Vehicle', 'Character'], rules: [], weapons: [rifle] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Starshatter Arsenal'], roster: [
      { name: 'Barge', models: [necron], enhancements: ['Miniaturised Nebuloscope'] },
      { name: 'Overlord', models: [{ ...necron, name: 'Overlord', keywords: ['Necrons', 'Overlord', 'Character'] }],
        enhancements: ['Dread Majesty (Aura)'] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...necron, name: 'Guard', keywords: ['Infantry'], wounds: 20 }] },
    ] }).state;
    const [source, aura, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    aura.position = { x: 16, y: 14 };
    target.position = { x: 20, y: 18 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: 2,
      layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: target.position }], terrain: [] }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of [a, b]) {
        await page.locator('[data-board-model="' + source.id + '"]').click({ modifiers: ['Alt'] });
        await expect(page.getByRole('region', { name: 'Профиль модели' }).getByText('Assault · Ignores Cover', { exact: true })).toBeVisible();
      }
      await author.send({ type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.length).toBe(1);
      const { snapshot, version } = observer.current();
      const dice = snapshot.lastShot!.dicePools![0];
      const rerolls = [...dice.hitRerolls, ...dice.woundRerolls];
      expect(rerolls.every(roll => roll.source === 'Dread Majesty')).toBe(true);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        await expect(report.getByText(/Броски на попадание.*3\+/)).toBeVisible();
        if (rerolls.length) await expect(report.getByText(/Dread Majesty/).first()).toBeVisible();
      }
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(dice);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Black Spear shows the Thief of Secrets and restores the Tome of Ectoclades on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const watch = ['Adeptus Astartes', 'Deathwatch', 'Character', 'Watch Master', 'Kill Team'];
    const bolter = { name: 'Bolter', count: 1, range: 24, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Black Spear Task Force'], roster: [
      { name: 'Watch Master', enhancements: ['The Tome of Ectoclades'], models: [{
        ...sporeMineProfile, name: 'Watch Master', keywords: watch, rules: ['Combat Doctrines'], weapons: [bolter],
      }] },
      { name: 'Captain', enhancements: ['The Thief of Secrets'], models: [{
        ...sporeMineProfile, name: 'Captain', keywords: ['Adeptus Astartes', 'Deathwatch', 'Character', 'Captain'],
      }] },
    ] }).state;
    const [tome, thief] = roster.models!;
    tome.position = { x: 18, y: 18 };
    thief.position = { x: 25, y: 18 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: 0 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = (page: typeof a, id: string) => page.locator(`[data-board-model="${id}"]`);
      for (const page of [a, b]) {
        await token(page, thief.id).click({ modifiers: ['Alt'] });
        const profile = page.getByRole('region', { name: 'Профиль модели' });
        const sword = profile.locator('.datasheet-weapon').filter({ hasText: 'The Thief of Secrets' });
        await expect(sword.getByText('6', { exact: true })).toHaveCount(2);
        await expect(sword.getByText('-3', { exact: true })).toBeVisible();
        await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      await token(a, tome.id).click();
      const activate = a.getByRole('button', { name: 'The Tome of Ectoclades', exact: true });
      await activate.click();
      const modes = ['assault', 'devastator', 'tactical'];
      await expect.poll(() => observer.current().snapshot.unitDoctrines?.['1-0']?.modes).toEqual(modes);
      for (const page of [a, b]) {
        await token(page, tome.id).click({ modifiers: ['Alt'] });
        const profile = page.getByRole('region', { name: 'Профиль модели' });
        for (const name of ['Assault Doctrine', 'Devastator Doctrine', 'Tactical Doctrine']) {
          await expect(profile.getByText(name, { exact: true })).toBeVisible();
        }
        await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.unitDoctrines?.['1-0']?.modes).toEqual(modes);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.unitDoctrines?.['1-0']).toBeUndefined();
      if (!await activate.isVisible()) await token(a, tome.id).click();
      await expect(activate).toBeEnabled();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Deathwatch Purgatus Tactics offers Precision in the map attack workflow', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const bolter = { name: 'Bolter', count: 1, range: 24, attacks: 12, hit: 3, strength: 12, ap: -6, damage: 1, keywords: ['Torrent'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Deathwatch Support'], roster: [
      { name: 'Fortis Kill Team', points: 200, models: [{ ...sporeMineProfile, name: 'Veteran',
        keywords: ['Adeptus Astartes', 'Deathwatch', 'Kill Team'], rules: ['Combat Doctrines'], weapons: [bolter] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard', keywords: ['Infantry'] }] },
      { name: 'Leader', attachedTo: 0, models: [{ ...sporeMineProfile, name: 'Leader', keywords: ['Character'], wounds: 20 }] },
    ] }).state;
    const [source, target, leader] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = { x: 18, y: 14 };
    leader.position = { x: 18, y: 16 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: 2,
      combatDoctrines: { 1: { mode: 'assault', turn: 5, used: ['assault'] } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = a.locator(`[data-board-model="${source.id}"]`);
      await token.scrollIntoViewIfNeeded();
      const from = (await token.boundingBox())!;
      const to = (await a.locator(`[data-board-model="${target.id}"]`).boundingBox())!;
      await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await a.mouse.down();
      await a.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await a.mouse.up();
      await a.getByRole('button', { name: 'Выбрать способности и рассчитать' }).click();
      await a.getByRole('combobox', { name: /Precision · видимая модель/ }).selectOption(leader.id);
      await a.getByRole('button', { name: 'Предложить стрельбу' }).click();
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      const declaration = observer.current().version;
      await observer.send({ type: 'approve' }, declaration);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })
        .getByText(/Leader.*урон 1/).first()).toBeVisible();
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]?.damage
        .map(entry => entry.id)).toContain(leader.id);
      await observer.send({ type: 'rollback', target: declaration }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const enhancement of ['Prelocational Optimiser', 'Angelic Executioner'] as const)
test(enhancement + ' chooses a weapon mode in the map attack workflow', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const melee = enhancement === 'Angelic Executioner';
    const weapon = { name: melee ? 'Sword' : 'Gauss Blaster', range: melee ? null : 24,
      attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const attacker = { ...sporeMineProfile, name: melee ? 'Jump Captain' : 'Overlord',
      keywords: melee ? ['Adeptus Astartes', 'Jump Pack', 'Character'] : ['Necrons', 'Infantry', 'Character'], rules: [], weapons: [weapon] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [melee ? 'Encarmine Speartip' : "The Phaeron's Armoury"], roster: [
      { name: attacker.name, models: [attacker], enhancements: [enhancement] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...attacker, name: 'Guard', keywords: ['Infantry'], wounds: 20 }] },
    ] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 12, y: 14 };
    target.position = melee ? { x: 13, y: 14 } : { x: 20, y: 18 };
    const state: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: melee ? 4 : 2 };
    if (melee) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] },
      consolidate: { passes: [], moved: [] } };
    else state.eternityGateCharges = { '1-0': cpTurn(state) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = a.locator('[data-board-model="' + source.id + '"]');
      await token.scrollIntoViewIfNeeded();
      const from = (await token.boundingBox())!;
      const to = (await a.locator('[data-board-model="' + target.id + '"]').boundingBox())!;
      await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await a.mouse.down();
      await a.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
      await a.mouse.up();
      await a.getByRole('button', { name: 'Выбрать способности и рассчитать' }).click();
      await a.getByRole('combobox', { name: enhancement }).selectOption('lethal');
      await a.getByRole('button', { name: melee ? 'Предложить ближний бой' : 'Предложить стрельбу' }).click();
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      const declaredVersion = observer.current().version;
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => !!observer.current().snapshot.lastShot || !!observer.current().snapshot.attackRollWindow).toBe(true);
      for (let stage = 0; stage < 6 && observer.current().snapshot.attackRollWindow; stage++) {
        const { snapshot: rolling, version } = observer.current();
        const window = rolling.attackRollWindow!;
        const player = window.owner === 1 ? author : observer;
        await player.send({ type: 'resolveAttackRoll', choice: window.stage === 'casualty' ? { casualtyTarget: target.id } : 'pass' }, version);
        await expect.poll(() => observer.current().version).toBeGreaterThan(version);
      }
      await expect.poll(() => observer.current().snapshot.attackWeaponModes?.[source.id + ':' + enhancement]?.mode).toBe('lethal');
      const { snapshot, version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.attackWeaponModes).toEqual(snapshot.attackWeaponModes);
      await observer.send({ type: 'rollback', target: declaredVersion }, version);
      await expect.poll(() => observer.current().snapshot.attackWeaponModes).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test("The Phaeron's Armoury shows the extra Move and resolves Mortality Shroud", async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["The Phaeron's Armoury"], roster: [
      { name: 'Obelisk', enhancements: ['Mortality Shroud (Aura) (Upgrade)'], models: [
        { ...sporeMineProfile, name: 'Obelisk', movement: 8, keywords: ['Necrons', 'Titanic', 'Fly', 'Obelisk'], rules: [] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard', leadership: 7, keywords: ['Infantry'], wounds: 10 }] },
    ] }).state;
    const [obelisk, target] = roster.models!;
    obelisk.position = { x: 12, y: 14 };
    target.position = { x: 18, y: 14 };
    target.wounds = 9;
    const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 0 };
    state.commandBattleShockStep = movementPhaseKey(state);
    state.scores = { 2: { cp: 1, primary: 0, secondary: 0 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.locator('[data-board-model="' + obelisk.id + '"]').click({ modifiers: ['Alt'] });
      const sheet = a.getByRole('region', { name: 'Профиль модели' });
      await expect(sheet.getByText('14″', { exact: true })).toBeVisible();
      await expect(sheet.getByText('Mortality Shroud', { exact: true })).toBeVisible();
      await expect(b.getByRole('dialog').getByText('Mortality Shroud', { exact: false })).toBeVisible();
      await b.getByRole('button', { name: 'Бросить 2D6' }).click();
      await expect.poll(() => author.current().snapshot.battleShockResults?.at(-1)?.unit).toBe('2-0');
      const { version } = author.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain('Mortality Shroud');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.battleShockResults).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Hand of the Dynasty resolves Rapid Fire after Advance and permits the Warriors action', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Gauss Blaster', range: 24, attacks: 1, hit: 4, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const necron = { ...sporeMineProfile, keywords: ['Necrons', 'Infantry'], rules: [], weapons: [weapon] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hand of the Dynasty'], roster: [
      { name: 'Immortals', models: [{ ...necron, name: 'Immortal' }], enhancements: ['Tools of Dominion (Upgrade)'] },
      { name: 'Necron Warriors', models: [{ ...necron, name: 'Warrior' }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...necron, name: 'Guard', keywords: ['Infantry'], wounds: 20 }] },
    ] }).state;
    const [immortal, warrior, target] = roster.models!;
    immortal.position = { x: 12, y: 14 };
    warrior.position = { x: 15, y: 14 };
    target.position = { x: 20, y: 18 };
    let movement: Snapshot = { ...roster, active: 1, firstPlayer: 1, round: 2, phase: 1 };
    for (const model of [immortal, warrior]) movement = applyAction(movement, [], 1, { type: 'rollAdvance', id: model.id }).state;
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...movement, phase: 2 }]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of [a, b]) {
        await page.locator('[data-board-model="' + immortal.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.getByText('Assault · Rapid Fire 1', { exact: true })).toBeVisible();
      }
      await author.send({ type: 'setUnitAction', id: warrior.id, performing: true }, author.current().version);
      await expect.poll(() => observer.current().snapshot.unitActions?.['1-1']).toBeGreaterThan(0);
      await author.send({ type: 'proposeShot', attacker: immortal.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hit.rolls.length).toBe(2);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]?.hit.rolls).toHaveLength(2);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const detachment of ['Hand of the Dynasty', 'Gravis Linebreaker Force', 'Tacticus Attack Force', 'Vow-sworn Crusaders',
  'Angelic Inheritors'] as const)
test(detachment + ' opens the Scouts action for its upgraded unit', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const gravis = detachment === 'Gravis Linebreaker Force';
    const tacticus = detachment === 'Tacticus Attack Force';
    const templars = detachment === 'Vow-sworn Crusaders';
    const angels = detachment === 'Angelic Inheritors';
    const scouts = tacticus || templars || angels ? 'Scouts 6″' : 'Scouts 5″';
    const name = gravis ? 'Captain in Gravis Armour' : tacticus || angels ? 'Captain' : templars ? 'Marshal' : 'Necron Warriors';
    const enhancement = gravis ? 'Relentless Advance' : tacticus ? 'Spearpoint War Leader' :
      templars ? 'Zealous Vanguard' : angels ? 'Prescient Flash' : 'Enlivened Sentinels (Upgrade)';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: [enhancement], models: [
        { ...sporeMineProfile, name: gravis || tacticus || templars || angels ? name : 'Warrior',
          keywords: gravis || tacticus || templars || angels ? ['Adeptus Astartes', gravis ? 'Gravis' : 'Tacticus', 'Character', 'Infantry'] :
            ['Necrons', 'Infantry', 'Necron Warriors'], rules: [] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    const [warrior, target] = roster.models!;
    warrior.position = { x: 12, y: 14 };
    target.position = { x: 40, y: 25 };
    const state: Snapshot = { ...roster, preBattle: { next: 1, passes: 0 }, firstPlayer: 1 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.getByRole('dialog', { name: 'Предбоевые действия' }).getByRole('button', { name: 'Свернуть' }).click();
      await a.locator('[data-board-model="' + warrior.id + '"]').click();
      await expect(a.getByRole('button', { name: scouts, exact: true })).toBeVisible();
      const position = { x: 16, y: 14 };
      await author.send({ type: 'scoutMove', id: warrior.id, moves: [{ id: warrior.id, position, angle: 0 }] }, author.current().version);
      await expect.poll(() => observer.current().snapshot.models?.find(model => model.id === warrior.id)?.position).toEqual(position);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain(scouts);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.models?.find(model => model.id === warrior.id)?.position).toEqual(warrior.position);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const check of ['Command Protocols', 'Nether-realm Casket', 'Phasal Subjugator', 'Enaegic Dermal Bond',
  'Armour of Antoninus', 'Artificer Armour', 'Dutiful Tenacity and Ancient Weapons', 'Indomitable Defence and Immovable Conquerors',
  'Indefatigable Fortitude'] as const) {
  const marineArmour = check === 'Armour of Antoninus' || check === 'Artificer Armour';
  const dutiful = check === 'Dutiful Tenacity and Ancient Weapons';
  const gravis = check === 'Indomitable Defence and Immovable Conquerors';
  const fortitude = check === 'Indefatigable Fortitude';
  const woundPenalty = dutiful || gravis || fortitude;
  const detachment = check === 'Armour of Antoninus' ? 'Blade of Ultramar' :
    check === 'Artificer Armour' ? 'Gladius Task Force' : dutiful ? 'Wrath of the Rock' : gravis ? 'Gravis Siege Force' :
    fortitude ? 'Gravis Linebreaker Force' : 'Awakened Dynasty';
  test(detachment + ' verifies ' + check + ' on both clients and in replay', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const dermal = check === 'Enaegic Dermal Bond' || marineArmour;
      const threshold = marineArmour ? 5 : 4;
      const stealth = check === 'Nether-realm Casket';
      const aura = check === 'Phasal Subjugator';
      const incoming = dermal || stealth || woundPenalty;
      const weapon = { name: 'Blaster', range: 36, attacks: marineArmour ? 36 : dermal ? 12 : 1, hit: 4, strength: 12,
        ap: marineArmour ? -2 : -6, damage: 1, count: 1, keywords: dermal || woundPenalty ? ['Torrent'] : [] };
      const warrior = { ...sporeMineProfile, name: 'Warrior', toughness: 4, wounds: 20, save: 6,
        keywords: [marineArmour || woundPenalty ? 'Adeptus Astartes' : 'Necrons', 'Infantry'], rules: [], weapons: [weapon] };
      const leader = { ...warrior, name: 'Overlord', oc: 1, keywords: [...warrior.keywords, 'Character', ...(gravis || fortitude ? ['Gravis'] : [])],
        weapons: dutiful ? [weapon, { ...weapon, name: 'Relic Blade', range: null, strength: 7, ap: -1 }] : [weapon] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
        ...(!dermal && !woundPenalty ? [{ name: 'Warriors', models: [warrior] }] : []),
        { name: 'Overlord', attachedTo: dermal || woundPenalty ? undefined : 0,
          enhancements: check === 'Command Protocols' ? [] : [aura ? 'Phasal Subjugator (Aura)' :
            dutiful ? 'Ancient Weapons' : gravis ? 'Immovable Conquerors (Upgrade)' : check], models: [leader] },
        { name: 'Immortals', models: [{ ...warrior, name: 'Immortal' }] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Guard', models: [{ ...warrior, name: 'Guard', keywords: ['Infantry'] }] },
      ] }).state;
      const bearer = roster.models!.find(model => model.name === 'Overlord')!;
      const attacker = roster.models!.find(model => model.name === (incoming ? 'Guard' : aura ? 'Immortal' : 'Warrior'))!;
      const target = roster.models!.find(model => model.name === (dermal || woundPenalty ? 'Overlord' : stealth ? 'Warrior' : 'Guard'))!;
      for (const [i, model] of roster.models!.entries()) model.position = { x: 12 + i * 2, y: 14 };
      const guard = incoming ? attacker : target;
      guard.position = { x: 23, y: 17 };
      const state: Snapshot = { ...roster, round: 2, active: incoming ? 2 : 1, firstPlayer: 1, phase: 2,
        layout: gravis ? layout.parse({ id: 'gravis', name: 'Gravis', objectives: [{ name: 'Relay', marker: target.position }], terrain: [] }) : undefined };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(incoming ? enemy.request : owner.request, baseURL!, code);
      const observer = await connect(incoming ? owner.request : enemy.request, baseURL!, code);
      try {
        if (dutiful || gravis) for (const page of [a, b]) {
          await page.locator('[data-board-model="' + bearer.id + '"]').click({ modifiers: ['Alt'] });
          const profile = page.getByRole('region', { name: 'Профиль модели' });
          if (gravis) await expect(profile.getByText('OC', { exact: true }).locator('xpath=following-sibling::dd')).toHaveText('2');
          else {
            const weapon = profile.locator('.datasheet-weapon').filter({ hasText: 'Relic Blade' });
            await expect(weapon.getByText('9', { exact: true })).toBeVisible();
            await expect(weapon.getByText('-2', { exact: true })).toBeVisible();
          }
        }
        if (stealth || dermal) for (const page of [a, b]) {
          await page.locator('[data-board-model="' + (dermal ? bearer.id : target.id) + '"]').click({ modifiers: ['Alt'] });
          const profile = page.getByRole('region', { name: 'Профиль модели' });
          await expect(profile.getByText(dermal ? `Feel No Pain ${threshold}+` : 'Stealth', { exact: true })).toBeVisible();
          if (marineArmour) await expect(profile.locator('.unit-stat-profile').getByText('2+', { exact: true })).toBeVisible();
        }
        await author.send({ type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }, author.current().version);
        await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
        await observer.send({ type: 'approve' }, observer.current().version);
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.length).toBe(1);
        const { snapshot, version } = observer.current();
        const attack = snapshot.lastShot!.dicePools![0];
        if (dermal) {
          expect(attack.feelNoPain.length).toBeGreaterThan(0);
          expect(attack.feelNoPain.every(die => die.threshold === threshold && die.id === bearer.id)).toBe(true);
        } else if (woundPenalty) expect(attack.wound.threshold).toBe(3);
        else expect(attack.hit.threshold).toBe(stealth ? 5 : 3);
        for (const page of [a, b]) {
          const report = page.getByRole('dialog', { name: 'Результат атаки' });
          await expect(report).toBeVisible();
          if (dermal) {
            await expect(report.getByText('Feel No Pain', { exact: true })).toBeVisible();
            await expect(report.getByText(new RegExp(`Overlord.*${threshold}\\+`)).first()).toBeVisible();
          } else if (woundPenalty) await expect(report.getByText(/Броски на пробитие.*3\+/)).toBeVisible();
          else await expect(report.getByText(new RegExp('Броски на попадание.*' + (stealth ? 5 : 3) + '\\+')))
            .toBeVisible();
        }
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(attack);
        await observer.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => author.current().snapshot.lastShot).toBeUndefined();
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const [detachment, enhancement] of [
  ['Vanguard Onslaught', 'Neuronode'], ['Subterranean Assault', 'Tremor Senses'], ['Invasion Fleet', 'Alien Cunning'],
  ['Tacticus Firestorm Force', 'Cyber-familiar'],
  ['Saga of the Beastslayer', "Hunter's Guile"],
  ['Saga of the Great Wolf', 'Chariots of the Storm'],
  ['Ceramite Sentinels', 'Defensive Mastery'],
] as const)
test(`${enhancement} opens a central prompt, moves to reserves and rolls back on both clients`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const firestorm = enhancement === 'Cyber-familiar';
    const ceramite = enhancement === 'Defensive Mastery';
    const wolves = detachment === 'Saga of the Beastslayer' || detachment === 'Saga of the Great Wolf';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: 'Bearer', enhancements: [enhancement], models: [{ ...sporeMineProfile,
        keywords: firestorm || ceramite ? ['Adeptus Astartes', 'Tacticus', 'Character'] :
          wolves ? ['Adeptus Astartes', 'Space Wolves', 'Character'] : ['Tyranids', 'Character'] }] },
      { name: firestorm || ceramite ? 'Intercessors' : wolves ? 'Blood Claws' : 'Raveners', models: [{
        ...sporeMineProfile, name: firestorm || ceramite ? 'Intercessor' : wolves ? 'Blood Claw' : 'Ravener',
        keywords: firestorm || ceramite || wolves ? ['Adeptus Astartes', 'Infantry'] : ['Tyranids', 'Vanguard Invader'],
      }] },
    ] }).state;
    const opponent = applyAction(roster, [], 2, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
      { name: 'Termagants', models: [{ ...sporeMineProfile, name: 'Termagant', keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    const state: Snapshot = { ...opponent,
      layout: layout.parse({ id: 'redeploy', name: 'Redeploy', objectives: [], terrain: [] }),
      setup: { sideWinner: 1, defender: 1, ready: [], formations: {
        1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
      }, redeployment: { next: 1, passes: 0 } } };
    const id = state.models![1].id;
    state.models![0].position = { x: 12, y: 12 };
    state.models![1].position = { x: 17, y: 12 };
    state.models![2].position = { x: 45, y: 12 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await a.getByRole('dialog').getByRole('button', { name: enhancement + ' · Bearer' }).click();
      const token = (page: typeof a) => page.locator('[data-board-model="' + id + '"]');
      await token(a).click();
      await a.getByRole('button', { name: enhancement + ' · в стратегический резерв' }).click();
      await expect.poll(() => observer.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([1]);
      await expect(token(b)).toHaveCount(0);
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(enhancement);
      expect(event?.after.setup?.formations?.[1]?.reserves).toEqual([1]);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(token(a)).toBeVisible();
      await expect(token(b)).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [detachment, label, unit, other, aircraft] of [
  ['Skyshroud Spearhead', 'Tomb Blades can enter Deep Strike in the formation chooser', 'Tomb Blades', 'Necron Warriors', false],
  ['Flyboyz', 'Skyborne Loons exempts Aircraft in the formation chooser', 'Dakkajet', 'Deffkoptas', true],
  ['Ambush Predators', 'Mindhunger gives Neurolictors Deep Strike in the formation chooser', 'Neurolictor', 'Termagants', false],
] as const) test(label, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const ambush = detachment === 'Ambush Predators';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: unit, points: aircraft ? 600 : 50, models: [
        { ...sporeMineProfile, rules: [], keywords: aircraft ? ['Orks', 'Aircraft'] : ambush ? ['Tyranids', 'Neurolictor'] : ['Necrons', 'Tomb Blades'] },
      ] },
      { name: other, points: aircraft ? 450 : 100, models: [
        { ...sporeMineProfile, rules: [], keywords: aircraft ? ['Orks', 'Deffkoptas'] : [ambush ? 'Tyranids' : 'Necrons', 'Infantry'] },
      ] },
    ] }).state;
    const opponent = applyAction(roster, [], 2, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
      { name: 'Termagants', points: 100, models: [{ ...sporeMineProfile, keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    const state: Snapshot = { ...opponent, setup: { sideWinner: 1, defender: 1, ready: [] },
      layout: layout.parse({ id: 'ingress', name: 'Ingress', objectives: [], terrain: [], zones: {
        defender: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 44 }, { x: 0, y: 44 }],
        attacker: [{ x: 40, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 44 }, { x: 40, y: 44 }],
      } }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const dialog = page.getByRole('dialog', { name: 'Подтвердите формирования' });
      const reserve = dialog.getByRole('group', { name: aircraft ? 'Резервы' : 'Deep Strike', exact: true });
      if (aircraft) await dialog.getByLabel('Формат партии').selectOption('1000');
      await dialog.getByRole('button', { name: new RegExp(other) }).click();
      if (aircraft) await reserve.getByRole('button', { name: 'Поместить сюда' }).click();
      else await expect(reserve.getByRole('button', { name: 'Поместить сюда' })).toBeDisabled();
      await dialog.getByRole('button', { name: new RegExp(unit) }).click();
      await reserve.getByRole('button', { name: 'Поместить сюда' }).click();
      await expect(reserve.getByRole('button', { name: new RegExp(unit) })).toBeVisible();
      await dialog.getByRole('button', { name: 'Подтвердить формирования' }).click();
      const continueUnchecked = page.getByRole('button', { name: 'Да, продолжить' });
      if (aircraft) await expect(continueUnchecked).toHaveCount(0);
      else if (await continueUnchecked.isVisible()) await continueUnchecked.click();
      await expect.poll(() => observer.current().snapshot.setup?.declared ?? []).toContain(1);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [detachment, enhancement, name, keywords] of [
  ['Kabalite Cartel', 'Webway Awl', 'Archon', ['Drukhari', 'Character', 'Archon']],
  ['Black Spear Task Force', 'Beacon Angelis', 'Watch Master', ['Adeptus Astartes', 'Deathwatch', 'Character', 'Kill Team']],
  ['Deathwatch Support', 'Beacon Angelis', 'Watch Master', ['Adeptus Astartes', 'Deathwatch', 'Character', 'Kill Team']],
  ['Wrath of the Rock', 'Deathwing Assault', 'Deathwing Captain', ['Adeptus Astartes', 'Deathwing', 'Character']],
  ['Terminator Storm Force', 'Corporeum Reliquary', 'Terminator Captain', ['Adeptus Astartes', 'Terminator', 'Character']],
  ['Spearpoint Task Force', 'Chogorian Huntmaster (Upgrade)', 'Storm Speeder', ['Adeptus Astartes', 'Speeder', 'Vehicle']],
  ['Darkflight Pursuit', 'Thundercowl Turbines (Upgrade)', 'Outrider Squad', ['Adeptus Astartes', 'Ravenwing', 'Mounted']],
  ['Shadowmark Talon', "Hunter's Instincts", 'Phobos Captain', ['Adeptus Astartes', 'Phobos', 'Infantry', 'Character']],
  ['Saga of the Great Wolf', "Grimnar's Mark", 'Terminator Captain', ['Adeptus Astartes', 'Terminator', 'Captain', 'Character']],
  ['Ordo Malleus, Daemon Hunters', 'Gift of the Prescient', 'Grey Knights Terminator Squad', ['Imperium', 'Grey Knights Terminator Squad']],
  ['Subterranean Assault', 'Synaptic Strategy', 'Tyranid Prime', ['Tyranids', 'Character']],
  ['Subterranean Assault', 'Vanguard Intellect', 'Winged Tyranid Prime', ['Tyranids', 'Character']],
  ['Lions of the Emperor', 'Lightning Descent', 'Shield‑Captain in Allarus Terminator Armour', ['Adeptus Custodes', 'Terminator', 'Character']],
  ['Lions of the Emperor', 'Leonine Ferocity', 'Shield‑Captain in Allarus Terminator Armour', ['Adeptus Custodes', 'Terminator', 'Character']],
] as const) test(enhancement + ' in ' + detachment + ' supports ingress and rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const lions = detachment === 'Lions of the Emperor';
    const reliquary = enhancement === 'Corporeum Reliquary';
    const grimnar = enhancement === "Grimnar's Mark";
    const fromEdge = enhancement === 'Chogorian Huntmaster (Upgrade)' || enhancement === 'Thundercowl Turbines (Upgrade)' ||
      detachment === 'Shadowmark Talon';
    const rapid = !reliquary && !fromEdge && enhancement !== 'Deathwing Assault' &&
      enhancement !== 'Vanguard Intellect' && enhancement !== 'Lightning Descent';
    const prescient = enhancement === 'Gift of the Prescient';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: prescient ? [] : [enhancement], models: [
        { ...sporeMineProfile, name, rules: !fromEdge && (!rapid || enhancement === 'Synaptic Strategy' || lions || grimnar) ?
          ['Deep Strike'] : [], keywords: [...keywords] },
      ] },
      ...(prescient ? [{ name: 'Inquisitor', enhancements: [enhancement], models: [
        { ...sporeMineProfile, name: 'Inquisitor', keywords: ['Imperium', 'Inquisitor', 'Character'] },
      ] }] : []),
    ] }).state;
    if (prescient) roster.models![1].position = { x: 12, y: 12 };
    const side = rapid ? 2 : 1;
    const state: Snapshot = { ...roster, round: rapid ? 2 : 1, firstPlayer: side, active: side, phase: 1,
      scores: { 1: { cp: 0, primary: 0, secondary: 0 } },
      rapidIngressUses: grimnar ? { '1:Rapid Ingress': '2:2:1' } : undefined,
      pending: rapid ? { type: 'transition', reaction: 1, approvals: [] } : null,
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [0], deepStrike: prescient || fromEdge ? [] : [0], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const otherPage = lions || reliquary || fromEdge ? await enemy.newPage() : undefined;
    if (otherPage) {
      await otherPage.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      await otherPage.goto('/');
    }
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await page.getByRole('button', { name: name + ' · ' + name + ' · 1-0-0-0', exact: true }).click();
      if (rapid) await expect(page.getByLabel('Rapid Ingress')).toContainText(
        prescient || enhancement === 'Synaptic Strategy' || lions ? enhancement + ' · 0 CP' : '0 CP · ' + enhancement);
      const field = page.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      await field.click({ position: { x: bounds.width * (fromEdge ? 3 / 60 : 0.5), y: bounds.height / 2 } });
      await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']?.method).toBe('reserve');
      const current = observer.current();
      expect(current.snapshot.scores?.[1]?.cp).toBe(0);
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const arrival = record.events.find(event => event.version === current.version);
      if (rapid || lions) expect(arrival?.label).toContain(enhancement);
      expect(arrival?.after.arrivals?.['1-0']?.round).toBe(state.round);
      if (otherPage) await expect(otherPage.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
      if (enhancement === 'Leonine Ferocity') {
        expect(arrival?.after.rapidIngressUses?.['1:Leonine Ferocity']).toBe(movementPhaseKey(state));
        expect(arrival?.after.rapidIngressUses?.['1:Rapid Ingress']).toBeUndefined();
      }
      if (enhancement === 'Synaptic Strategy') expect(arrival?.after.rapidIngressUses?.['1:Synaptic Strategy']).toBe('battle');
      if (grimnar) expect(arrival?.after.stratagemDiscountUses?.["1:Grimnar's Mark"]).toBe(2);
      await observer.send({ type: 'rollback', target: current.version }, current.version);
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']).toBeUndefined();
      if (otherPage) await expect(otherPage.locator('[data-board-model="1-0-0-0"]')).toHaveCount(0);
      if (enhancement === 'Leonine Ferocity') await expect.poll(() => observer.current().snapshot.rapidIngressUses?.['1:Leonine Ferocity']).toBeUndefined();
      if (enhancement === 'Synaptic Strategy') await expect.poll(() => observer.current().snapshot.rapidIngressUses?.['1:Synaptic Strategy']).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Surprise Assault places a Tunnel Marker and uses it for a second reserve arrival', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
      { name: 'Raveners', models: [{ ...sporeMineProfile, name: 'Ravener', keywords: ['Tyranids', 'Burrower'], rules: ['Deep Strike'] }] },
      { name: 'Termagants', models: [{ ...sporeMineProfile, name: 'Termagant', keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    const [ravener, termagant] = roster.models!;
    const state: Snapshot = { ...roster, firstPlayer: 1, round: 2, phase: 1,
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [0, 1], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(owner.request, baseURL!, code);
    try {
      const field = a.getByLabel('Игровое поле');
      await observer.send({ type: 'arriveUnit', id: ravener.id,
        placements: [{ id: ravener.id, position: { x: 28.5, y: 22 } }] }, observer.current().version);
      const prompt = a.getByRole('dialog', { name: 'Surprise Assault · Tunnel Marker' });
      await prompt.getByRole('button', { name: 'Выбрать место на карте' }).click();
      const bounds = (await field.boundingBox())!;
      await field.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
      await expect.poll(() => Object.keys(observer.current().snapshot.tunnelMarkers ?? {}).length).toBe(1);
      const marker = Object.keys(observer.current().snapshot.tunnelMarkers!)[0];
      const placed = observer.current().version;
      for (const page of [a, b]) await expect(page.getByTitle('Tunnel Marker', { exact: true })).toBeVisible();
      await a.getByRole('button', { name: 'Termagants · Termagant · ' + termagant.id, exact: true }).click();
      await a.getByRole('combobox', { name: 'Выход из резерва', exact: true }).selectOption(marker);
      await field.click({ position: { x: bounds.width * 0.6, y: bounds.height / 2 } });
      await a.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-1']?.method).toBe('reserve');
      const arrived = observer.current().version;
      await expect(b.locator('[data-board-model="' + termagant.id + '"]')).toBeVisible();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === placed)?.after.tunnelMarkers?.[marker]?.owner).toBe(1);
      expect(record.events.find(event => event.version === arrived)?.label).toContain('Tunnel Marker');
      await observer.send({ type: 'rollback', target: arrived }, arrived);
      await expect(b.locator('[data-board-model="' + termagant.id + '"]')).toHaveCount(0);
      await observer.send({ type: 'rollback', target: placed }, observer.current().version);
      await expect(prompt).toBeVisible();
      for (const page of [a, b]) await expect(page.getByTitle('Tunnel Marker', { exact: true })).toHaveCount(0);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [detachment, rule, unit] of [
  ['Subterranean Assault', 'Surprise Assault', 'Termagants'], ['Ambush Predators', 'Mindhunger', 'Lictor'],
  ['Unending Swarm', 'Piercing Talons', 'Tyranid Prime'],
] as const) test(`${rule} records its dice in the shared attack report and replay`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const piercing = rule === 'Piercing Talons';
    const volley = { name: 'Spinefists', range: 18, attacks: 100, hit: 3, strength: piercing ? 8 : 2, ap: 0, damage: 1, count: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: unit, enhancements: piercing ? [rule] : [], models: [{ ...sporeMineProfile, name: unit,
        keywords: piercing ? ['Tyranids', 'Character'] : ['Tyranids'], weapons: [volley] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Target', models: [{ ...sporeMineProfile, name: 'Target', toughness: 8, wounds: 50, keywords: ['Character'] }] },
    ] }).state;
    const [attacker, target] = roster.models!;
    attacker.position = { x: 12, y: 12 };
    target.position = { x: 20, y: 12 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...roster, firstPlayer: 1, phase: 2 }]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      if (piercing) {
        const prompt = a.getByRole('dialog', { name: 'Piercing Talons' });
        await prompt.getByRole('button', { name: /Сначала Critical Wounds/ }).click();
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.saves[0]?.ap).toBe(-1);
      } else {
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hitRerolls.length).toBeGreaterThan(0);
      }
      const { snapshot, version } = observer.current();
      const attack = snapshot.lastShot!.dicePools![0];
      if (piercing) {
        expect(attack.saves.some(save => save.ap === 0)).toBe(true);
        expect(attack.saves.filter(save => save.ap === -1)).toHaveLength(attack.resolvedWounds.filter(die => die === 6).length);
      } else {
        expect(attack.hitRerolls.map(die => die.index)).toEqual(attack.hit.rolls.flatMap((roll, index) => roll === 1 ? [index] : []));
        expect(attack.hitRerolls.every(die => die.source === rule)).toBe(true);
      }
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(attack);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
      if (piercing) await expect(a.getByRole('dialog', { name: 'Piercing Talons' })).toBeVisible();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Perfectly Adapted rerolls a hit from the central prompt and restores it on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Spinefists', range: 18, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
      { name: 'Tyranid Prime', enhancements: ['Perfectly Adapted'], models: [{ ...sporeMineProfile, name: 'Tyranid Prime',
        keywords: ['Tyranids', 'Character'], weapons: [rifle] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard', toughness: 4, save: 4, wounds: 20 }] },
    ] }).state;
    const [bearer, target] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    target.position = { x: 20, y: 12 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...roster, firstPlayer: 1, phase: 2,
      scores: { 1: { cp: 0, primary: 0, secondary: 0 } } }]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: bearer.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      const prompt = a.getByRole('dialog', { name: 'Perfectly Adapted' });
      await prompt.getByRole('button', { name: 'Perfectly Adapted', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source).toBe('Perfectly Adapted');
      const { snapshot, version } = observer.current();
      expect(snapshot.scores?.[1]?.cp).toBe(0);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.after.attackAbilityUses).toEqual(snapshot.attackAbilityUses);
      expect(event?.after.lastShot?.dicePools?.[0]?.hitRerolls).toEqual(snapshot.lastShot?.dicePools?.[0]?.hitRerolls);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      await expect.poll(() => observer.current().snapshot.attackAbilityUses?.[bearer.id + ':Perfectly Adapted']).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const roll of ['Advance', 'Charge'] as const)
test(`Perfectly Adapted rerolls ${roll} without CP and reopens after rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
      { name: 'Tyranid Prime', enhancements: ['Perfectly Adapted'], models: [{ ...sporeMineProfile, name: 'Tyranid Prime',
        movement: 6, keywords: ['Tyranids', 'Character'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard' }] },
    ] }).state;
    const [bearer, target] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    target.position = { x: 18, y: 12 };
    const isAdvance = roll === 'Advance';
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: isAdvance ? 1 : 3, scores: { 1: { cp: 0, primary: 0, secondary: 0 } },
      ...(isAdvance ? { advanceRerollWindow: '1-0', advances: { '1-0': { turn: 3, roll: 1 } } } : {
        chargeRerollWindow: '1-0', charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [1, 1], moved: true, failed: true } },
      }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const a = await owner.newPage();
    await a.goto('/');
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = a.locator('[data-board-model="' + bearer.id + '"]');
      await token.click();
      const action = a.getByRole('button', { name: 'Perfectly Adapted · ' + roll, exact: true });
      await action.click();
      await expect.poll(() => observer.current().snapshot.attackAbilityUses?.[bearer.id + ':Perfectly Adapted']).toBe('3');
      const { version, snapshot } = observer.current();
      expect(snapshot.scores?.[1]?.cp).toBe(0);
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.label).toContain('Perfectly Adapted');
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.attackAbilityUses?.[bearer.id + ':Perfectly Adapted']).toBeUndefined();
      if (!await action.isVisible()) await token.click();
      await expect(action).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const feature of ['Hyper-adaptations', 'Synaptic Linchpin', 'Adaptive Biology'] as const)
test(`Invasion Fleet verifies ${feature} in two clients and restores the prior state on rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const hyper = feature === 'Hyper-adaptations';
    const linchpin = feature === 'Synaptic Linchpin';
    const name = 'Tyranid Prime';
    const brood = { ...sporeMineProfile, name: 'Termagant', keywords: ['Tyranids', 'Infantry'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
      { name, enhancements: hyper ? [] : [feature], models: [{ ...brood, name, wounds: 5, keywords: ['Tyranids', 'Character'] }] },
      { name: 'Near brood', models: [brood] }, { name: 'Second brood', models: [brood] }, { name: 'Distant brood', models: [brood] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard' }] },
    ] }).state;
    const [bearer, near, secondBrood, distant, guard] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    near.position = { x: 20, y: 12 };
    secondBrood.position = { x: 20, y: 14 };
    distant.position = { x: 25, y: 12 };
    guard.position = { x: 28, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: hyper ? 0 : 4, scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
    if (hyper) {
      state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
    } else if (linchpin) {
      state.fighting = { phase: '1:1:4', eligible: ['1-0', '1-1', '1-2', '1-3'], used: [] };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    } else if (!hyper) {
      bearer.wounds = 4;
      state.pending = { type: 'transition', endTurn: true, approvals: [1], reaction: null };
      state.hyperAdaptations = { 1: 'Hyper-aggression' };
    }
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    const recorded = async () => {
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      return record.events.find(entry => entry.version === version);
    };
    try {
      if (hyper) {
        const prompt = a.getByRole('dialog', { name: 'Выберите Hyper-adaptation' });
        for (const mode of ['Swarming Instincts', 'Hyper-aggression', 'Hive Predators'] as const) {
          await prompt.getByRole('button', { name: new RegExp(mode) }).click();
          await expect.poll(() => observer.current().snapshot.hyperAdaptations?.[1]).toBe(mode);
          for (const page of [a, b]) await expect(page.locator('.faction-resources')).toContainText(mode);
          expect((await recorded())?.after.hyperAdaptations?.[1]).toBe(mode);
          const { version } = observer.current();
          await observer.send({ type: 'rollback', target: version }, version);
          await expect(prompt).toBeVisible();
          for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: mode })).toHaveCount(0);
        }
      } else if (linchpin) {
        await a.locator('[data-board-model="' + near.id + '"]').click();
        await a.getByRole('region', { name: 'Область стола' }).getByRole('button', { name: 'Adrenal Surge · 2 CP', exact: true }).click();
        const prompt = a.getByRole('dialog', { name: 'Adrenal Surge · 2 CP' });
        await expect(prompt.getByRole('button', { name: 'Near brood + Distant brood', exact: true })).toHaveCount(0);
        await prompt.getByRole('button', { name: 'Near brood + Second brood', exact: true }).click();
        await expect.poll(() => observer.current().snapshot.adrenalSurge).toEqual({ '1-1': '1:1:4', '1-2': '1:1:4' });
        expect((await recorded())?.after.adrenalSurge).toEqual(observer.current().snapshot.adrenalSurge);
        const { version } = observer.current();
        await observer.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => observer.current().snapshot.scores?.[1]?.cp).toBe(2);
        await expect.poll(() => observer.current().snapshot.adrenalSurge).toBeUndefined();
      } else {
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: feature })).toContainText('Feel No Pain 5+');
        await observer.send({ type: 'approve' }, observer.current().version);
        await expect.poll(() => observer.current().snapshot.adaptiveBiologyUpgrades).toEqual([bearer.id]);
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: feature })).toContainText('Feel No Pain 4+');
        expect((await recorded())?.after.adaptiveBiologyUpgrades).toEqual([bearer.id]);
        const { version } = observer.current();
        await observer.send({ type: 'rollback', target: version }, version);
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: feature })).toContainText('Feel No Pain 5+');
      }
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Cryptophotaic Camouflage denies shots against hidden Leapers at the reduced detection range', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const name = 'Von Ryan’s Leapers';
    const profile = { ...sporeMineProfile, name, keywords: ['Tyranids', 'Infantry'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ambush Predators'], roster: [
      { name, enhancements: ['Cryptophotaic Camouflage (Upgrade)'], models: [profile] }, { name, models: [profile] },
    ] }).state;
    const weapon = { name: 'Rifle', range: 18, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Shooter', models: [{ ...sporeMineProfile, name: 'Shooter', weapons: [weapon] }] },
    ] }).state;
    const [upgraded, ordinary, shooter] = roster.models!;
    upgraded.position = { x: 25, y: 11 };
    ordinary.position = { x: 25, y: 13 };
    shooter.position = { x: 10, y: 12 };
    const area = [{ x: 24, y: 9 }, { x: 29, y: 9 }, { x: 29, y: 15 }, { x: 24, y: 15 }];
    const state: Snapshot = { ...roster, firstPlayer: 2, active: 2, phase: 2,
      layout: layout.parse({ id: 'camouflage', name: 'Camouflage', objectives: [], terrainAreas: [area],
        terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 2 }] }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const attacker = await connect(enemy.request, baseURL!, code);
    const defender = await connect(owner.request, baseURL!, code);
    try {
      await expect(page.locator('[data-board-model="' + upgraded.id + '"]')).toBeVisible();
      const shot = { type: 'proposeShot', attacker: shooter.id, weapon: 0 } as const;
      const version = attacker.current().version;
      await attacker.send({ ...shot, target: upgraded.id }, version, /Hidden/);
      expect(attacker.current().version).toBe(version);
      await attacker.send({ ...shot, target: ordinary.id }, version);
      await expect.poll(() => defender.current().snapshot.pending?.type).toBe('shot');
      await expect(page.getByRole('dialog').filter({ hasText: 'Shooter' })).toBeVisible();
      await defender.send({ type: 'rollback', target: defender.current().version }, defender.current().version);
      await expect.poll(() => attacker.current().snapshot.pending).toBeNull();
    } finally {
      attacker.close();
      defender.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const enhancement of ['Ocular Adaptation', 'Elevated Might'] as const)
test(`Warrior Bioform Onslaught resolves ${enhancement} and replays the melee attack`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const ocular = enhancement === 'Ocular Adaptation';
    const melee = { name: 'Talons', range: null, attacks: ocular ? 1 : 50, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const warrior = { ...sporeMineProfile, name: 'Warrior', keywords: ['Tyranids', 'Infantry'], weapons: [melee] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warrior Bioform Onslaught'], roster: [
      { name: 'Tyranid Warriors with Melee Bio-weapons', models: [warrior] },
      { name: 'Winged Tyranid Prime', attachedTo: 0, enhancements: [enhancement], models: [
        { ...warrior, name: 'Winged Tyranid Prime', keywords: ['Tyranids', 'Character'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...sporeMineProfile, name: 'Guard', toughness: 4, save: 4, wounds: 50 }] },
    ] }).state;
    const [bodyguard, bearer, target] = roster.models!;
    bodyguard.position = { x: 12, y: 12 };
    bearer.position = { x: 12, y: 13 };
    target.position = { x: 13.5, y: 12.5 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    for (const page of [a, b]) {
      const sheet = page.getByRole('region', { name: 'Профиль модели' });
      for (const model of [bodyguard, bearer]) {
        await page.locator('[data-board-model="' + model.id + '"]').click({ modifiers: ['Alt'] });
        await expect(sheet.locator('dt').filter({ hasText: /^Inv$/ }).locator('+ dd')).toHaveText('5+');
        if (model === bodyguard) await expect(sheet.locator('.datasheet-keywords')).toContainText('Battleline');
        else {
          await expect(sheet).toContainText(enhancement);
          if (!ocular) await expect(sheet.locator('dt').filter({ hasText: /^AP$/ }).locator('+ dd')).toHaveText('-1');
        }
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
    }
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const attacker = ocular ? bodyguard : bearer;
      await author.send({ type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]).toBeDefined();
      const { snapshot, version } = observer.current();
      const attack = snapshot.lastShot!.dicePools![0];
      expect(attack.hit.threshold).toBe(ocular ? 3 : 4);
      if (!ocular) {
        expect(attack.woundRerolls.length).toBeGreaterThan(0);
        expect(attack.woundRerolls.every(die => die.source === enhancement)).toBe(true);
        expect(attack.saves.every(save => save.threshold === 5)).toBe(true);
      }
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(attack);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Unending Swarm selects Naturalised Camouflage and shows Relentless Hunger on both clients', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const brood = { ...sporeMineProfile, name: 'Termagant', movement: 6, keywords: ['Tyranids', 'Infantry', 'Endless Multitude'] };
    const prime = { ...brood, name: 'Tyranid Prime', keywords: ['Tyranids', 'Character'] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Unending Swarm'], roster: [
      { name: 'Termagants', models: [brood] },
      { name: 'Tyranid Prime', attachedTo: 0, enhancements: ['Relentless Hunger'], models: [prime] },
      { name: 'Camouflage bearer', enhancements: ['Naturalised Camouflage'], models: [prime] },
      { name: 'Distant brood', models: [brood] },
    ] }).state;
    const [member, leader, bearer, distant] = roster.models!;
    member.position = { x: 12, y: 12 };
    leader.position = { x: 12, y: 13 };
    bearer.position = { x: 16, y: 12 };
    distant.position = { x: 36, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phaseOpening: '1:1:0' };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Naturalised Camouflage · Tyranid Prime' });
      await expect(prompt.getByRole('checkbox', { name: /Distant brood/ })).toHaveCount(0);
      await prompt.getByRole('checkbox', { name: /Termagants/ }).check();
      await prompt.getByRole('button', { name: 'Confirm Camouflage' }).click();
      await expect.poll(() => observer.current().snapshot.naturalisedCamouflage?.[bearer.id]).toEqual(['1-0']);
      const { version } = observer.current();
      for (const page of [a, b]) {
        await expect(page.locator('.faction-resources').filter({ hasText: 'Naturalised Camouflage' })).toContainText('Termagants');
        await page.locator('[data-board-model="' + member.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.locator('dt').filter({ hasText: /^M$/ }).locator('+ dd')).toHaveText('8″');
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.naturalisedCamouflage?.[bearer.id]).toEqual(['1-0']);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Naturalised Camouflage' })).toHaveCount(0);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Monstrous Nemesis', 'Enraged Behemoths'] as const)
test(`Crusher Stampede applies ${rule} to the shared melee result`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const wounded = rule === 'Enraged Behemoths';
    const melee = { name: 'Claws', range: null, attacks: 20, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Crusher Stampede'], roster: [
      { name: 'Carnifex', enhancements: wounded ? [] : [rule], models: [{ ...sporeMineProfile, name: 'Carnifex', wounds: 5,
        keywords: ['Tyranids', 'Monster'], weapons: [melee] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Vehicle', models: [{ ...sporeMineProfile, name: 'Vehicle', wounds: 50, toughness: 4, keywords: ['Vehicle'] }] },
    ] }).state;
    const [attacker, target] = roster.models!;
    attacker.position = { x: 12, y: 12 };
    if (wounded) attacker.wounds = 2;
    target.position = { x: 13.5, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(3);
      const { version, snapshot } = observer.current();
      const attack = snapshot.lastShot!.dicePools![0];
      expect(attack.hit.threshold).toBe(wounded ? 3 : 4);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(attack);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Crusher Stampede opens the Null Nodules allocation prompt and replays its Psychic protection', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const monster = { ...sporeMineProfile, name: 'Carnifex', wounds: 50, toughness: 4, save: 5, oc: 3, keywords: ['Tyranids', 'Monster'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Crusher Stampede'], roster: [
      { name: 'Carnifex', models: [monster], enhancements: ['Null Nodules'] },
      { name: 'Carnifex', models: [monster], enhancements: ['Ominous Presence'] },
    ] }).state;
    const blast = { name: 'Psychic volley', range: 18, attacks: 20, hit: null, strength: 9, ap: -5, damage: 1, count: 1, keywords: ['Psychic', 'Torrent'] };
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Psyker', models: [{ ...sporeMineProfile, name: 'Psyker', weapons: [blast] }] },
    ] }).state;
    const [bearer, ominous, shooter] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    ominous.position = { x: 12, y: 16 };
    shooter.position = { x: 20, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 2, active: 2, phase: 2,
      layout: layout.parse({ id: 'crusher', name: 'Crusher', terrain: [], objectives: [{ name: 'Relay', marker: ominous.position }] }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    for (const page of [a, b]) {
      const sheet = page.getByRole('region', { name: 'Профиль модели' });
      await page.locator('[data-board-model="' + ominous.id + '"]').click({ modifiers: ['Alt'] });
      await expect(sheet.locator('dt').filter({ hasText: /^OC$/ }).locator('+ dd')).toHaveText('6');
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
    }
    const author = await connect(enemy.request, baseURL!, code);
    const defender = await connect(owner.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: shooter.id, target: bearer.id, weapon: 0 }, author.current().version);
      await expect.poll(() => defender.current().snapshot.pending?.type).toBe('shot');
      await defender.send({ type: 'approve' }, defender.current().version);
      const prompt = a.getByRole('dialog', { name: 'Null Nodules' });
      await prompt.getByRole('button', { name: 'Feel No Pain 5+' }).click();
      await expect.poll(() => author.current().snapshot.nullNodules?.[bearer.id]).toBe(movementPhaseKey(state));
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Null Nodules' })).toContainText('Feel No Pain 5+');
      const { snapshot, version } = author.current();
      const rolls = snapshot.lastShot?.dicePools?.[0]?.feelNoPain ?? [];
      expect(rolls.length).toBeGreaterThan(0);
      expect(rolls.every(roll => roll.threshold === 5)).toBe(true);
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]?.feelNoPain).toEqual(rolls);
      await author.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      await expect.poll(() => author.current().snapshot.nullNodules).toBeUndefined();
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Null Nodules' })).toHaveCount(0);
    } finally {
      author.close();
      defender.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Trygon Prime shows Synapse and the improved melee profile on both clients', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Talons', range: null, attacks: 1, hit: 3, strength: 8, ap: 0, damage: 1, count: 1, keywords: [] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
      { name: 'Trygon', enhancements: ['Trygon Prime'], models: [{ ...sporeMineProfile, name: 'Trygon',
        keywords: ['Tyranids', 'Trygon'], weapons: [weapon, { ...weapon, name: 'Spinefists', range: 18, strength: 4 }] }] },
    ] }).state;
    const [bearer] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...roster, firstPlayer: 1, phase: 1 }]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    for (const page of [a, b]) {
      await page.locator('[data-board-model="' + bearer.id + '"]').click({ modifiers: ['Alt'] });
      const sheet = page.getByRole('region', { name: 'Профиль модели' });
      await expect(sheet.locator('.datasheet-keywords')).toContainText('SYNAPSE');
      const melee = sheet.locator('.datasheet-weapon').filter({ hasText: 'Talons' });
      await expect(melee.locator('dt').filter({ hasText: /^WS$/ }).locator('+ dd')).toHaveText('2+');
      await expect(melee.locator('dt').filter({ hasText: /^S$/ }).locator('+ dd')).toHaveText('9');
      const ranged = sheet.locator('.datasheet-weapon').filter({ hasText: 'Spinefists' });
      await expect(ranged.locator('dt').filter({ hasText: /^BS$/ }).locator('+ dd')).toHaveText('3+');
      await expect(ranged.locator('dt').filter({ hasText: /^S$/ }).locator('+ dd')).toHaveText('4');
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [rule, detachment, name, keywords, enhancements] of [
  ['On Gilded Wings', 'Lions of the Emperor', 'Allarus Terminators', ['Adeptus Custodes', 'Terminator'], []],
  ['Enemy Within', 'Purestrain Broodswarm', 'Purestrain Genestealers', ['Genestealer Cults', 'Purestrain Genestealers'], []],
  ['Warprot Talisman', 'Death Lord’s Chosen', 'Lord of Contagion', ['Death Guard', 'Character', 'Terminator'], ['Warprot Talisman']],
  ['Veil of Darkness', 'Awakened Dynasty', 'Overlord', ['Necrons', 'Character'], ['Veil of Darkness']],
  ['Mysterious Guardian', 'Freeblade Company', 'Knight Paladin', ['Imperial Knights', 'Character'], ['Mysterious Guardian']],
  ['Umbralefic Crystal', 'Grand Coven', 'Sorcerer', ['Thousand Sons', 'Character'], ['Umbralefic Crystal']],
  ['Webway Pathstone', 'Corsair Coterie', 'Corsair Voidreavers', ['Aeldari', 'Anhrathe', 'Infantry'], ['Webway Pathstone']],
  ['Warp-borne Stalker', 'Lords of Dread', 'Knight Despoiler', ['Chaos Knights', 'Character'], ['Warp-borne Stalker']],
  ['Clarion of Urgency', 'Chorus of Condemnation', 'Canoness with Jump Pack', ['Adepta Sororitas', 'Infantry', 'Fly', 'Canoness', 'Jump Pack', 'Character'], ['Clarion of Urgency']],
] as const) test(rule + ' returns an unengaged unit to reserves from the radial menu', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: [...enhancements], models: [
        { ...sporeMineProfile, name, rules: [], keywords: [...keywords] },
      ] },
    ] }).state;
    const commandPhase = rule === 'Umbralefic Crystal';
    const temporaryDeepStrike = commandPhase || rule === 'Veil of Darkness' || rule === 'Mysterious Guardian';
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 2, active: commandPhase ? 1 : 2, phase: commandPhase ? 0 : 4,
      pending: commandPhase ? null : { type: 'transition', endTurn: true, reaction: null, approvals: [] },
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    const model = state.models![0];
    model.position = { x: 20, y: 20 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const otherPage = rule === 'On Gilded Wings' ? await enemy.newPage() : undefined;
    if (otherPage) {
      await otherPage.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      await otherPage.goto('/');
    }
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = page.locator('[data-board-model="' + model.id + '"]');
      const otherToken = otherPage?.locator('[data-board-model="' + model.id + '"]');
      if (otherToken) await expect(otherToken).toBeVisible();
      const collapse = page.getByRole('dialog').getByRole('button', { name: 'Свернуть' });
      if (!commandPhase) await collapse.click();
      await token.click();
      await page.getByRole('button', { name: rule + (temporaryDeepStrike ? ' · в резерв с Deep Strike'
        : ' · в стратегический резерв'), exact: true }).click();
      await expect.poll(() => observer.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([0]);
      if (otherToken) await expect(otherToken).toHaveCount(0);
      const current = observer.current();
      if (temporaryDeepStrike) {
        expect(current.snapshot.setup?.formations?.[1]?.deepStrike).toEqual([0]);
        expect(current.snapshot.requiredReserveIngress?.['1-0']).toBe(5);
        expect(current.snapshot.temporaryIngressDeepStrike?.['1-0']).toBe(5);
      }
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === current.version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: current.version }, current.version);
      await expect(token).toBeVisible();
      if (otherToken) await expect(otherToken).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [rule, detachment, keywords, names, overseer] of [
  ['Hyperphasing', 'Hypercrypt Legion', ['Necrons', 'Infantry'], ['Necron Warriors', 'Immortals', 'Lychguard'], false],
  ['Warp Portals', 'Warpstrike Champions', ['Heretic Astartes', 'Terminator'], ['Terminators A', 'Terminators B', 'Terminators C'], false],
  ['Hyperphasing', 'Hypercrypt Legion', ['Necrons', 'Infantry'], ['Unit A', 'Unit B', 'Unit C', 'Unit D', 'Unit E'], true],
] as const) test(rule + (overseer ? ' with Dimensional Overseer' : '') + ' commits and rolls back its units together', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
      roster: [...names.map(name => ({ name, models: [
        { ...sporeMineProfile, name, rules: [], keywords: [...keywords] },
      ] })), ...(overseer ? [{ name: 'Overlord', enhancements: ['Dimensional Overseer'], models: [
        { ...sporeMineProfile, name: 'Overlord', rules: [], keywords: ['Necrons', 'Character'] },
      ] }] : [])],
    }).state;
    const initialReserves = overseer ? [names.length] : [];
    const limit = overseer ? 4 : 2;
    const expected = [...initialReserves, ...names.slice(0, limit).map((_, index) => index)];
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 2, active: 2, phase: 4,
      pending: { type: 'transition', endTurn: true, reaction: null, approvals: [] },
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { pointLimit: overseer ? 3000 : 2000, reserves: initialReserves, passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    const models = state.models!;
    models.slice(0, names.length).forEach((model, index) => { model.position = { x: 20 + 6 * index, y: 20 }; });
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = (index: number) => page.locator('[data-board-model="' + models[index].id + '"]');
      await page.getByRole('dialog').getByRole('button', { name: 'Свернуть' }).click();
      await page.getByRole('button', { name: rule + ' · ' + limit, exact: true }).click();
      for (const index of names.keys()) await token(index).click();
      expect(observer.current().snapshot.setup?.formations?.[1]?.reserves).toEqual(initialReserves);
      await page.getByRole('button', { name: 'В стратегический резерв', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.setup?.formations?.[1]?.reserves).toEqual(expected);
      await expect(token(limit)).toBeVisible();
      const current = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === current.version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: current.version }, current.version);
      await expect(token(0)).toBeVisible();
      await expect(token(1)).toBeVisible();
      expect(record.events.find(event => event.version === current.version)?.after.setup?.formations?.[1]?.reserves).toEqual(expected);
      const restored = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(restored.events.find(event => event.version === current.version)?.voided).toBe(true);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const enhancement of ['Purity of Purpose', 'Lord of the Ravenwing', 'Preyslayer'] as const)
test(enhancement + ' rerolls the charge without CP and records the reroll for replay', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const ravenwing = enhancement === 'Lord of the Ravenwing';
    const fenris = enhancement === 'Preyslayer';
    const sword = { name: 'Sword', range: null, attacks: 1, hit: 3, strength: 5, ap: -1, damage: 1, count: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [fenris ? 'Champions of Fenris' :
      ravenwing ? 'Wrath of the Rock' : 'Brotherhood Strike'], roster: [
      { name: 'Brother-Captain', enhancements: [enhancement], models: [
        { ...sporeMineProfile, name: 'Brother-Captain', rules: ravenwing || fenris ? [] : ['Deep Strike'],
          keywords: ravenwing ? ['Adeptus Astartes', 'Ravenwing', 'Character'] :
            fenris ? ['Adeptus Astartes', 'Space Wolves', 'Infantry', 'Character'] : ['Grey Knights', 'Character'] },
      ] },
      ...(fenris ? [{ name: 'Giant', enhancements: ['A Giant Amongst Giants'], models: [{ ...sporeMineProfile, name: 'Giant',
        keywords: ['Adeptus Astartes', 'Space Wolves', 'Infantry', 'Character'], wounds: 4, weapons: [sword] }] }] : []),
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy' }] },
    ] }).state;
    const source = roster.models![0];
    const target = roster.models!.at(-1)!;
    source.position = { x: 14, y: 14 };
    target.position = { x: 23, y: 14 };
    if (fenris) roster.models![1].position = { x: 20, y: 22 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 3,
      arrivals: ravenwing || fenris ? undefined : { '1-0': { round: 2, active: 1, phase: 1, method: 'reserve', deepStrike: true } },
      scores: { 1: { primary: 0, secondary: 0, cp: 0 } } };
    const charge = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1,
      { type: 'rollCharge', id: source.id, targets: [target.id] })).state;
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, charge]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const otherPage = fenris ? await enemy.newPage() : undefined;
    if (otherPage) {
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      await otherPage.goto('/');
    }
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (otherPage) for (const client of [page, otherPage]) {
        await client.locator('[data-board-model="1-1-0-0"]').click({ modifiers: ['Alt'] });
        const profile = client.getByRole('region', { name: 'Профиль модели' });
        await expect(profile.getByText('6/6', { exact: true })).toBeVisible();
        await expect(profile.locator('.datasheet-weapon').getByText('6', { exact: true })).toBeVisible();
        await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      await page.getByRole('button', { name: 'Перебросить 2D6 · ' + enhancement, exact: true }).click();
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.rerolled).toBe(true);
      const current = observer.current();
      expect(current.snapshot.scores?.[1]?.cp).toBe(0);
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === current.version)?.label).toContain(enhancement);
      await observer.send({ type: 'rollback', target: current.version }, current.version);
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.rerolled).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [rule, detachment, anchorName, faction, keywords, enhancement] of [
  ['Warp Rifts', 'Daemonic Incursion', 'Bloodthirster', 'Legiones Daemonica', ['Legiones Daemonica', 'Khorne'], undefined],
  ['Beckoning Blight', 'Tallyband Summoners', 'Lord of Contagion', 'Death Guard', ['Death Guard', 'Plague Legions'], 'Beckoning Blight'],
] as const) test(rule + ' accepts a close arrival and restores the reserve unit on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: 'Reserve', models: [{ ...sporeMineProfile, name: 'Reserve', rules: ['Deep Strike'], keywords: [...keywords] }] },
      { name: anchorName, enhancements: enhancement ? [enhancement] : [], models: [
        { ...sporeMineProfile, name: anchorName, keywords: [faction, 'Character', 'Khorne'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy' }] },
    ] }).state;
    const [, anchor, rival] = roster.models!;
    anchor.position = { x: 16, y: 12 };
    rival.position = { x: 12, y: 21 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await page.getByRole('button', { name: 'Reserve · Reserve · 1-0-0-0', exact: true }).click();
      await page.getByLabel('Режим Deep Strike').selectOption(rule);
      const field = page.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      await field.click({ position: { x: bounds.width * 12 / 60, y: bounds.height * 12 / 44 } });
      await page.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']?.closeDeepStrike).toBe(rule);
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.arrivals?.['1-0']?.closeDeepStrike).toBe(rule);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [rule, detachment, name, keywords, enhancement] of [
  ['’Ard as Nails', 'Brute Bosses', 'Warboss', ['Orks', 'Warboss', 'Character'], undefined],
  ['High K\u00e2hl', 'Hearthguard Covenant', 'K\u00e2hl', ['Leagues of Votann', 'K\u00e2hl', 'Character'], 'High K\u00e2hl'],
  ['Enraged Reserves', 'Crusher Stampede', 'Carnifex', ['Tyranids', 'Monster'], 'Enraged Reserves'],
] as const) test(rule + ' shows the retained fighter on the board and rolls back its removal', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    await enemy.request.post('/api/join', { data: { code } });
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: enhancement ? [enhancement] : [], models: [{ ...sporeMineProfile, name, keywords: [...keywords] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', weapons: rule === 'Enraged Reserves' ? [
        { name: 'Blade', range: null, attacks: 1, hit: 3, strength: 12, ap: -5, damage: 10, count: 1, keywords: [] },
      ] : undefined }] },
    ] }).state;
    const [source, rival] = roster.models!;
    source.position = { x: 20, y: 21 };
    rival.position = { x: 22, y: 21 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 2, active: 2, phase: 4 };
    state.fighting = { phase: movementPhaseKey(state), used: rule === 'Enraged Reserves' ? [] : ['2-0'] };
    state.fightMovement = { phase: movementPhaseKey(state),
      pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const retained = rule === 'Enraged Reserves' ? withRecordedMatchRandom([6, 6, 1, 3], () => {
      const pending = applyAction(state, [], 2, { type: 'proposeShot', mode: 'melee', attacker: rival.id, target: source.id, weapon: 0 }).state;
      return applyAction(pending, [], 1, { type: 'approve' }).state;
    }) : withRecordedMatchRandom([6], () => applyAction(state, [], 1, { type: 'setWounds', id: source.id, wounds: 0 })).state;
    expect(rule === 'Enraged Reserves' ? retained.fightOnDeathRules?.[source.id] : retained.retainedFighters?.[source.id]).toBe(rule);
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, retained]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = page.locator('[data-board-model="' + source.id + '"]');
      await expect(token).toBeVisible();
      if (rule === 'Enraged Reserves') await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
      if (rule === 'Enraged Reserves') {
        await page.getByRole('button', { name: 'Пропустить · ' + name, exact: true }).click();
      } else {
        await page.locator('.strategy-options > summary').click();
        await page.getByText('Прочие настройки', { exact: true }).click();
        await page.getByRole('button', { name: rule + ' · пропустить атаку ' + name, exact: true }).click();
      }
      await expect.poll(() => observer.current().snapshot.models?.find(model => model.id === source.id)?.position).toBeNull();
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(token).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Vows of Atonement', 'Verse of Holy Piety']) {
  test('Penitent Host selects a vow for ' + rule + ' and restores the choice on rollback', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const verse = rule === 'Verse of Holy Piety';
      const seat = verse ? 2 : 1;
      const roster = applyAction(initial, [], seat, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
        { name: 'Repentia', enhancements: verse ? [rule] : [], models: [
          { ...sporeMineProfile, name: 'Repentia', keywords: ['Adepta Sororitas', 'Penitent', 'Character'] },
        ] },
      ] }).state;
      roster.models![0].position = { x: 12, y: 12 };
      const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 0 };
      state.phaseOpening = movementPhaseKey(state);
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        const choice = (verse ? b : a).getByRole('dialog', { name: verse ? rule + ' · Repentia' : rule, exact: true });
        const mode = 'The Path of the Penitent';
        const selected = (snapshot: Snapshot) => verse ? snapshot.holyPiety?.[seat]?.vow : snapshot.atonement?.[seat]?.vow;
        await choice.getByRole('button', { name: mode, exact: true }).click();
        await expect.poll(() => selected(observer.current().snapshot)).toBe(mode);
        await expect((verse ? a : b).getByText(mode, { exact: true })).toBeVisible();
        const current = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        expect(selected(record.events.find(event => event.version === current.version)!.after)).toBe(mode);
        await observer.send({ type: 'rollback', target: current.version }, current.version);
        await expect(choice.getByRole('button', { name: mode, exact: true })).toBeVisible();
      } finally {
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

test('Psalm of Righteous Judgement exchanges a Miracle Die on both clients and rolls back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rule = 'Psalm of Righteous Judgement';
    const melee = { name: 'Blade', range: null, attacks: 1, hit: 3, strength: 8, ap: 0, damage: 2, count: 1, keywords: [] };
    const profile = { ...sporeMineProfile, keywords: ['Adepta Sororitas', 'Penitent'], weapons: [melee] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
      { name: 'Repentia', models: [profile] },
      { name: 'Canoness', enhancements: [rule], models: [{ ...profile, keywords: ['Adepta Sororitas', 'Character'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, wounds: 1 }] },
    ] }).state;
    const [source, bearer, target] = roster.models!;
    source.position = { x: 12, y: 12 };
    target.position = { x: 13, y: 12 };
    bearer.position = { x: 20, y: 20 };
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 4,
      miracleDice: { 1: [{ id: 1, value: 3 }] }, miracleSerial: 1 };
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const proposed = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
    const killed = withRecordedMatchRandom([6, 6, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
    expect(killed.righteousJudgement?.[1]).toEqual(['2-0']);
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, killed]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const dialog = a.getByRole('dialog', { name: rule, exact: true });
      await Promise.all([a, b].map(page => page.getByRole('dialog', { name: 'Результат атаки' })
        .getByRole('button', { name: 'Закрыть', exact: true }).click()));
      await dialog.getByRole('button', { name: 'Miracle Die 3' }).click();
      await expect.poll(() => observer.current().snapshot.miracleDice?.[1]?.map(die => die.value)).toEqual([6]);
      await expect(b.getByText('Miracle Dice 6', { exact: true })).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(dialog.getByRole('button', { name: 'Miracle Die 3' })).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Penitent Host enhancement profiles update for both players when a leader falls and the loss is rolled back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const profile = { ...sporeMineProfile, keywords: ['ADEPTA SORORITAS', 'PENITENT', 'INFANTRY'] };
    const state: Snapshot = { ...applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
      { name: 'Repentia', models: [{ ...profile, name: 'Repentia' }] },
      { name: 'Ministorum Priest', attachedTo: 0, enhancements: ['Refrain of Enduring Faith'], models: [
        { ...profile, name: 'Ministorum Priest', keywords: [...profile.keywords, 'CHARACTER'], invulnerable: 4 },
      ] },
      { name: 'Canoness', enhancements: ['Catechism of Divine Penitence'], models: [
        { ...profile, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CHARACTER', 'CANONESS'] },
      ] },
    ] }).state, round: 1, active: 1, firstPlayer: 1, phase: 2 };
    const [repentia, priest, canoness] = state.models!;
    repentia.position = { x: 12, y: 12 };
    priest.position = { x: 14, y: 12 };
    canoness.position = { x: 17, y: 12 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const clients = [a, b];
    const sheets = clients.map(page => page.getByRole('region', { name: 'Профиль модели' }));
    const inspect = (id: string) => Promise.all(clients.map(page =>
      page.locator('[data-board-model="' + id + '"]').click({ modifiers: ['Alt'] })));
    const invulnerableSave = (sheet: typeof sheets[number]) => sheet.locator('dt').filter({ hasText: /^Inv$/ }).locator('+ dd');
    await inspect(canoness.id);
    for (const sheet of sheets) {
      await expect(sheet.locator('.datasheet-keywords')).toContainText('Penitent');
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
    }
    await inspect(priest.id);
    for (const sheet of sheets) {
      await expect(invulnerableSave(sheet)).toHaveText('4+');
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
    }
    await inspect(repentia.id);
    for (const sheet of sheets) await expect(invulnerableSave(sheet)).toHaveText('5+');
    const author = await connect(owner.request, baseURL!, code);
    try {
      await author.send({ type: 'setWounds', id: priest.id, wounds: 0 }, author.current().version);
      await expect.poll(() => author.current().snapshot.models?.find(model => model.id === priest.id)?.wounds).toBe(0);
      for (const sheet of sheets) await expect(invulnerableSave(sheet)).toHaveCount(0);
      const { version } = author.current();
      const match = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(match.events.find(event => event.version === version)?.after.models?.find(model => model.id === priest.id)?.wounds).toBe(0);
      await author.send({ type: 'rollback', target: version }, version);
      for (const sheet of sheets) await expect(invulnerableSave(sheet)).toHaveText('5+');
    } finally {
      author.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Chaplet of Sacrifice opens at Command end, updates the shared pool and rolls back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rule = 'Chaplet of Sacrifice';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'], roster: [
      { name: 'Canoness', enhancements: [rule], models: [{ ...sporeMineProfile, name: 'Canoness', wounds: 4,
        keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'] }] },
    ] }).state;
    roster.models![0].position = { x: 12, y: 12 };
    roster.models![0].wounds = 3;
    const dice = [{ id: 1, value: 1 }, { id: 2, value: 2 }, { id: 3, value: 3 }, { id: 4, value: 4 }];
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 0,
      miracleDice: { 1: dice }, miracleSerial: dice.length };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const choice = a.getByRole('dialog', { name: rule, exact: true });
      await expect(choice).toHaveCount(0);
      await a.getByRole('button', { name: 'Завершить фазу', exact: true }).click();
      for (const value of [1, 2, 3]) await choice.getByRole('button', { name: 'Miracle Die ' + value }).click();
      await expect(choice.getByRole('button', { name: 'Miracle Die 4' })).toBeDisabled();
      await choice.getByRole('button', { name: 'Reroll selected dice' }).click();
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('transition');
      const { snapshot, version } = observer.current();
      const updated = snapshot.miracleDice?.[1] ?? [];
      expect(updated.map(die => die.id)).toEqual(dice.map(die => die.id));
      expect(updated[3]).toEqual(dice[3]);
      await expect(b.locator('.faction-resources').filter({ hasText: 'Miracle Dice' }))
        .toContainText(updated.map(die => die.value).join(' · '));
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label.match(/→/g)).toHaveLength(3);
      expect(event?.after.miracleDice?.[1]).toEqual(updated);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(choice.getByRole('button', { name: 'Miracle Die 1' })).toBeVisible();
      await expect.poll(() => observer.current().snapshot.miracleDice?.[1]).toEqual(dice);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const mechanic of ['Through Suffering, Strength', 'Mantle of Ophelia', 'Saintly Example'] as const) {
  test('Hallowed Martyrs resolves ' + mechanic + ' on both clients and rolls back', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const defending = mechanic === 'Mantle of Ophelia';
      const ownWeapon = { name: 'Blade', range: null, attacks: 10, hit: 4, strength: 4, ap: -5, damage: 3, count: 1, keywords: [] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'], roster: [
        { name: 'Canoness', enhancements: [mechanic], models: [{ ...sporeMineProfile, name: 'Canoness', save: 7,
          toughness: 4, wounds: 4, keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], weapons: [ownWeapon] }] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', save: 7, toughness: 5, wounds: 30,
          weapons: [{ ...ownWeapon, name: 'Claw', attacks: 20, hit: 2, strength: 12 }] }] },
      ] }).state;
      const [bearer, rival] = roster.models!;
      bearer.position = { x: 12, y: 12 };
      rival.position = { x: 13, y: 12 };
      if (mechanic === 'Through Suffering, Strength') bearer.wounds = 1;
      const active = defending ? 2 : 1;
      const state: Snapshot = { ...roster, round: 1, active, firstPlayer: active, phase: 4 };
      state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const one = await connect(owner.request, baseURL!, code);
      const two = await connect(enemy.request, baseURL!, code);
      try {
        if (mechanic === 'Saintly Example') {
          await one.send({ type: 'setWounds', id: bearer.id, wounds: 0 }, one.current().version);
          await expect.poll(() => two.current().snapshot.miracleDice?.[1]?.length).toBeGreaterThanOrEqual(2);
          const dice = two.current().snapshot.miracleDice![1]!;
          expect(dice.length).toBeLessThanOrEqual(4);
          for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Miracle Dice' }))
            .toContainText(dice.map(die => die.value).join(' · '));
        } else {
          const striker = defending ? two : one;
          const target = defending ? one : two;
          await striker.send({ type: 'proposeShot', mode: 'melee', attacker: (defending ? rival : bearer).id,
            target: (defending ? bearer : rival).id, weapon: 0 }, striker.current().version);
          await expect.poll(() => target.current().snapshot.pending?.type).toBe('shot');
          await target.send({ type: 'approve' }, target.current().version);
          await expect.poll(() => one.current().snapshot.lastShot?.dicePools?.length).toBe(1);
          const result = one.current().snapshot.lastShot!.dicePools![0];
          if (defending) {
            expect(result.damage.length).toBeGreaterThan(0);
            expect([...new Set(result.damage.map(entry => entry.rolled))]).toEqual([1]);
          } else {
            expect(result.attackCounts).toEqual([12]);
            expect(result.hit.threshold).toBe(3);
            expect(result.wound.threshold).toBe(2);
          }
          for (const page of [a, b]) {
            const report = page.getByRole('dialog', { name: 'Результат атаки' });
            await expect(report).toBeVisible();
            if (defending) await expect(report.getByText(/урон 1 · потеряно ран/).first()).toBeVisible();
            else {
              await expect(report.getByText(/Число атак · 12/)).toBeVisible();
              await expect(report.getByText(/Броски на попадание · 3\+/)).toBeVisible();
              await expect(report.getByText(/Броски на пробитие · 2\+/)).toBeVisible();
            }
          }
        }
        const { version, snapshot } = one.current();
        const match = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const entry = match.events.find(event => event.version === version);
        if (mechanic === 'Saintly Example') {
          expect(entry?.label).toContain(mechanic);
          expect(entry?.after.miracleDice).toEqual(snapshot.miracleDice);
        } else expect(entry?.after.lastShot?.dicePools).toEqual(snapshot.lastShot?.dicePools);
        await one.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => two.current().snapshot.models?.find(model => model.id === bearer.id)?.wounds).toBe(bearer.wounds);
        await expect.poll(() => two.current().snapshot.lastShot).toBeUndefined();
        expect(two.current().snapshot.miracleDice?.[1]).toBeUndefined();
      } finally {
        one.close();
        two.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const rule of ['Manual of Saint Griselda', 'Righteous Rage'] as const) {
  test('Bringers of Flame spends Miracle Dice for ' + rule + ' and rolls back', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const rage = rule === 'Righteous Rage';
      const blade = { name: 'Blade', range: null, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Bringers of Flame'], roster: [
        { name: 'Canoness', enhancements: [rule], models: [{ ...sporeMineProfile, name: 'Canoness',
          keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], weapons: [blade] }] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy' }] },
      ] }).state;
      const [bearer, target] = roster.models!;
      bearer.position = { x: 12, y: 12 };
      target.position = { x: 13, y: 12 };
      const dice = [{ id: 1, value: 3 }, { id: 2, value: 5 }, { id: 3, value: 2 }];
      const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: rage ? 4 : 0,
        setup: { sideWinner: 1, defender: 2, ready: [1, 2] },
        miracleDice: { 1: dice }, miracleSerial: dice.length };
      if (rage) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      else state.phaseOpening = movementPhaseKey(state);
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        if (rage) {
          await a.getByText('Прочие настройки', { exact: true }).click();
          await a.getByText('Записать бой вручную', { exact: true }).click();
          const form = a.locator('details[open]').filter({ has: a.getByText('Записать бой вручную', { exact: true }) })
            .locator('form').filter({ has: a.getByRole('group', { name: rule, exact: true }) }).last();
          await form.getByLabel('Enemy · 2-0').selectOption('target');
          for (const value of [3, 5]) await form.getByRole('checkbox', { name: 'Miracle Die ' + value }).check();
          await form.getByRole('button', { name: 'Объявить цели до бросков' }).click();
          await expect.poll(() => observer.current().snapshot.manualAttack?.righteousRage).toEqual({ bearer: bearer.id, bonus: 2 });
        } else {
          const prompt = a.getByRole('dialog', { name: rule, exact: true });
          for (const value of [3, 5]) await prompt.getByRole('button', { name: 'Miracle Die ' + value }).click();
          await expect(prompt.getByRole('button', { name: 'Miracle Die 2' })).toBeDisabled();
          await prompt.getByRole('button', { name: 'Combine selected dice' }).click();
        }
        const remaining = rage ? [{ id: 3, value: 2 }] : [{ id: 3, value: 2 }, { id: 4, value: 6 }];
        await expect.poll(() => observer.current().snapshot.miracleDice?.[1]).toEqual(remaining);
        await expect(b.locator('.faction-resources').filter({ hasText: 'Miracle Dice' }))
          .toContainText(remaining.map(die => die.value).join(' · '));
        const { version } = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const event = record.events.find(entry => entry.version === version);
        expect(event?.label).toContain(rule);
        expect(event?.after.miracleDice?.[1]).toEqual(remaining);
        await observer.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => observer.current().snapshot.miracleDice?.[1]).toEqual(dice);
        if (!rage) await expect(a.getByRole('dialog', { name: rule, exact: true })).toBeVisible();
        else expect(observer.current().snapshot.manualAttack).toBeUndefined();
      } finally {
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

test('Bringers of Flame shows effective profiles and resolves enhanced shooting after advancing', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rifle = { name: 'Rifle', range: 24, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const flamer = { ...rifle, name: 'Flamer', hit: null, keywords: ['Torrent'] };
    const profile = { ...sporeMineProfile, name: 'Sister', keywords: ['ADEPTA SORORITAS', 'INFANTRY'], weapons: [rifle, flamer] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Bringers of Flame'], roster: [
      { name: 'Battle Sisters', models: [profile] },
      { name: 'Palatine', attachedTo: 0, enhancements: ['Fire and Fury'], models: [
        { ...profile, name: 'Palatine', keywords: [...profile.keywords, 'CHARACTER', 'PALATINE'] },
      ] },
      { name: 'Canoness', enhancements: ['Iron Surplice of Saint Istalela'], models: [
        { ...profile, name: 'Canoness', keywords: [...profile.keywords, 'CHARACTER', 'CANONESS'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', toughness: 5, wounds: 8 }] },
    ] }).state;
    const [sister, leader, canoness, target] = roster.models!;
    sister.position = { x: 12, y: 12 };
    leader.position = { x: 12, y: 14 };
    canoness.position = { x: 12, y: 17 };
    target.position = { x: 17, y: 12 };
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 2, advances: { '1-0': { turn: 3, roll: 3 } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    for (const page of [a, b]) {
      const sheet = page.getByRole('region', { name: 'Профиль модели' });
      const inspect = (id: string) => page.locator('[data-board-model="' + id + '"]').click({ modifiers: ['Alt'] });
      await inspect(canoness.id);
      await expect(sheet.locator('dt').filter({ hasText: /^Sv$/ }).locator('+ dd')).toHaveText('2+');
      await expect(sheet.getByText('Feel No Pain 5+', { exact: true })).toBeVisible();
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      await inspect(sister.id);
      await expect(sheet.getByText('Assault · Sustained Hits 1', { exact: true })).toBeVisible();
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
    }
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: sister.id, target: target.id, weapon: 1 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.attackCounts).toEqual([2]);
      expect(observer.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(4);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        await expect(report.getByText(/Число атак · 2/)).toBeVisible();
        await expect(report.getByText(/Броски на пробитие · 4\+/)).toBeVisible();
      }
      const { version, snapshot } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools).toEqual(snapshot.lastShot?.dicePools);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
      expect(observer.current().snapshot.models?.find(model => model.id === target.id)?.wounds).toBe(target.wounds);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Sacred Champions validates Reverend and shows Holy Quest and enhancement profiles on both clients', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Rifle', range: 24, attacks: 2, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const profile = { ...sporeMineProfile, name: 'Sacresant', movement: 6, oc: 1,
      keywords: ['ADEPTA SORORITAS', 'CELESTIAN', 'CELESTIAN SACRESANTS'], weapons: [weapon] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sacred Champions'], roster: [
      { name: 'Celestian Sacresants', enhancements: ['Writ of Compunction (Upgrade)'], models: [profile] },
      { name: 'Palatine', attachedTo: 0, enhancements: ['Perfervid Haste'], models: [
        { ...profile, name: 'Palatine', keywords: ['ADEPTA SORORITAS', 'CHARACTER', 'PALATINE'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', wounds: 8 }] },
    ] }).state;
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, roster]);
    const selection = await connect(owner.request, baseURL!, code);
    try {
      await selection.send({ type: 'setRosterDetachments', detachments: ['Sacred Champions', 'Champions of Faith'] },
        selection.current().version, /Reverend/);
    } finally {
      selection.close();
    }

    const [sacresant, leader, target] = roster.models!;
    sacresant.position = { x: 12, y: 12 };
    leader.position = { x: 12, y: 14 };
    target.position = { x: 17, y: 12 };
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    for (const page of [a, b]) {
      await page.locator('[data-board-model="' + sacresant.id + '"]').click({ modifiers: ['Alt'] });
      const sheet = page.getByRole('region', { name: 'Профиль модели' });
      await expect(sheet.locator('dt').filter({ hasText: /^M$/ }).locator('+ dd')).toHaveText('7″');
      await expect(sheet.locator('dt').filter({ hasText: /^OC$/ }).locator('+ dd')).toHaveText('2');
      await expect(sheet.locator('dt').filter({ hasText: /^BS$/ }).locator('+ dd')).toHaveText('3+');
      await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
    }
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: sacresant.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })
        .getByText(/Броски на попадание · 3\+/)).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]?.hit.threshold).toBe(3);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Righteous Purpose selects embarked units and shows effective profiles on both clients', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const profile = { ...sporeMineProfile, name: 'Sister', movement: 6, leadership: 7, keywords: ['ADEPTA SORORITAS', 'BATTLE SISTERS SQUAD'],
      weapons: [{ name: 'Rifle', range: 24, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Faith'], roster: [
      { name: 'Battle Sisters', models: [profile] },
      { name: 'Embarked Sisters', models: [profile] },
      { name: 'Rhino', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'TRANSPORT'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy' }] },
    ] }).state;
    const [sister, , rhino, target] = roster.models!;
    sister.position = { x: 12, y: 12 };
    rhino.position = { x: 14, y: 14 };
    target.position = { x: 17, y: 12 };
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 0,
      setup: { sideWinner: 1, defender: 2, ready: [1, 2], formations: {
        1: { reserves: [], deepStrike: [], passengers: [{ unit: 1, transport: rhino.id }] },
        2: { reserves: [], deepStrike: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Righteous Purpose', exact: true });
      await prompt.getByRole('checkbox', { name: 'Battle Sisters · 1-0', exact: true }).check();
      await prompt.getByRole('checkbox', { name: 'Embarked Sisters · 1-1', exact: true }).check();
      await prompt.getByRole('button', { name: 'Confirm Righteous units' }).click();
      await expect.poll(() => observer.current().snapshot.righteousPurpose?.[1]?.units).toEqual(['1-0', '1-1']);
      for (const page of [a, b]) {
        await expect(page.locator('.faction-resources').filter({ hasText: 'Righteous Purpose' })).toContainText('Battle Sisters, Embarked Sisters');
        await page.locator('[data-board-model="' + sister.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        for (const [stat, value] of [['M', '7″'], ['Ld', '6+'], ['BS', '3+']]) {
          await expect(sheet.locator('dt').filter({ hasText: new RegExp('^' + stat + '$') }).locator('+ dd')).toHaveText(value);
        }
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.righteousPurpose?.[1]?.units).toEqual(['1-0', '1-1']);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      await expect.poll(() => observer.current().snapshot.righteousPurpose?.[1]).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Mark of Devotion', 'Eyes of the Oracle', 'Triptych of Judgement'] as const) {
  test('Champions of Faith resolves ' + rule + ' and rolls it back', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const melee = rule === 'Mark of Devotion';
      const oracle = rule === 'Eyes of the Oracle';
      const triptych = rule === 'Triptych of Judgement';
      const weapon = { name: melee ? 'Blade' : 'Rifle', range: melee ? null : 24,
        attacks: 12, hit: triptych ? 4 : 2, strength: 12, ap: -5, damage: 1, count: 1, keywords: [] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Faith'], roster: [
        { name: 'Canoness', enhancements: [rule], models: [{ ...sporeMineProfile, name: 'Canoness',
          keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], weapons: [weapon] }] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', toughness: 4, wounds: oracle ? 1 : 30, save: 7,
          keywords: oracle ? ['CHARACTER'] : ['INFANTRY'], rules: triptych ? ['Stealth'] : [] }] },
      ] }).state;
      const [bearer, target] = roster.models!;
      bearer.position = { x: 12, y: 12 };
      target.position = { x: melee ? 13 : 18, y: 12 };
      const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: melee ? 4 : 2 };
      if (melee) {
        state.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
        state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      }
      if (triptych) state.repairBuffs = { [bearer.id]: { owner: 1, hit: 1 } };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        if (oracle) {
          for (const page of [a, b]) {
            await page.locator('[data-board-model="' + bearer.id + '"]').click({ modifiers: ['Alt'] });
            const profile = page.getByRole('region', { name: 'Профиль модели' });
            await expect(profile.getByText('Precision', { exact: true })).toBeVisible();
            await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
          }
        }
        if (triptych) {
          await a.getByText('Прочие настройки', { exact: true }).click();
          await a.getByText('Записать стрельбу по внешним кубам', { exact: true }).click();
          const form = a.locator('details[open]').filter({ has: a.getByText('Записать стрельбу по внешним кубам', { exact: true }) })
            .locator('form').filter({ has: a.getByText(rule, { exact: true }) }).last();
          await form.getByLabel('Enemy · 2-0').selectOption('target');
          await form.getByText(rule, { exact: true }).click();
          await form.getByRole('checkbox', { name: 'Stealth', exact: true }).check();
          await form.getByRole('button', { name: 'Объявить цели до бросков' }).click();
          await expect.poll(() => observer.current().snapshot.manualAttack?.triptych).toEqual(['Stealth']);
          await observer.send({ type: 'rollback', target: observer.current().version }, observer.current().version);
          await expect.poll(() => author.current().snapshot.manualAttack).toBeUndefined();
        }
        await author.send({ type: 'proposeShot', mode: melee ? 'melee' : undefined, attacker: bearer.id,
          target: target.id, weapon: 0, triptych: triptych ? ['Stealth'] : undefined }, author.current().version);
        await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
        await observer.send({ type: 'approve' }, observer.current().version);
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.length).toBe(1);
        const { version, snapshot } = observer.current();
        const result = snapshot.lastShot!.dicePools![0];
        if (melee) {
          expect(result.attackCounts).toEqual([14]);
          expect(result.damage[0]?.rolled).toBe(2);
        }
        if (oracle) expect(snapshot.scores?.[1]?.cp).toBe(1);
        if (triptych) expect(result.hit.threshold).toBe(3);
        for (const page of [a, b]) {
          const report = page.getByRole('dialog', { name: 'Результат атаки' });
          await expect(report.getByText(melee ? /Число атак · 14/ : triptych ? /Броски на попадание · 3\+/ : /Уничтожено моделей: 1/))
            .toBeVisible();
          if (oracle) await expect(page.locator('.score-cp').filter({ hasText: /^1 CP$/ })).toBeVisible();
        }
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const event = record.events.find(entry => entry.version === version);
        expect(event?.after.lastShot?.dicePools).toEqual(snapshot.lastShot?.dicePools);
        if (!melee) expect(event?.label).toContain(rule);
        await observer.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
        expect(observer.current().snapshot.models?.find(model => model.id === target.id)?.wounds).toBe(target.wounds);
        if (oracle) await expect(b.locator('.score-cp').filter({ hasText: /^1 CP$/ })).toHaveCount(0);
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

test('Arisen Tyrant lets the attacker reroll a successful hit and restores the same dice on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Gauss', range: 24, attacks: 12, hit: 2, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
    const profile = { ...sporeMineProfile, wounds: 20, toughness: 4, save: 4, rules: [], keywords: ['Necrons'], weapons: [weapon] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'], roster: [
      { name: 'Overlord', enhancements: ['Arisen Tyrant'], models: [{ ...profile, name: 'Overlord', keywords: ['Necrons', 'Character'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Guard', models: [{ ...profile, name: 'Guard', keywords: [] }] },
    ] }).state;
    const [attacker, defender] = roster.models!;
    defender.position = { x: 13, y: 12 };
    const ready: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [0], deepStrike: [], passengers: [] }, 2: { reserves: [], deepStrike: [], passengers: [] },
      } } };
    const arrived = applyAction(ready, [], 1, { type: 'arriveUnit', id: attacker.id,
      placements: [{ id: attacker.id, position: { x: 3, y: 12 } }] }).state;
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...arrived, phase: 2 }]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      const choice = a.getByRole('dialog', { name: 'Arisen Tyrant' });
      await expect(choice).toBeVisible();
      await expect(b.getByRole('complementary', { name: 'Arisen Tyrant' }).getByRole('status')).toBeVisible();
      await expect(b.getByRole('button', { name: 'Подтвердить выбор', exact: true })).toHaveCount(0);
      const dice = author.current().snapshot.attackRollWindow?.rerollDice ?? [];
      const success = dice.find(die => !die.failed)!;
      expect(success).toBeDefined();
      await choice.locator('input[value="' + success.index + '"]').check();
      await choice.getByRole('button', { name: 'Подтвердить выбор', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hitRerolls?.map(die => die.index))
        .toContain(success.index);
      for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' }).getByText(/Arisen Tyrant/).first()).toBeVisible();
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.after.lastShot?.dicePools?.[0]?.hitRerolls)
        .toContainEqual(expect.objectContaining({ index: success.index, source: 'Arisen Tyrant' }));
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(choice).toBeVisible();
      for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.attackRollWindow?.rerollDice).toEqual(dice);
      await expect(choice.locator('input[value="' + success.index + '"]')).not.toBeChecked();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const enhancement of ['Hyperspatial Transfer Node', 'Osteoclave Fulcrum', 'Supercharged Engines (Upgrade)', 'Honour of Vigilance',
  "Stormseer's Wisdom", 'Wrath of the Chapter', 'Righteous Fervour (Upgrade)'] as const) {
  const stormlance = enhancement === 'Supercharged Engines (Upgrade)';
  const devastator = enhancement === 'Honour of Vigilance';
  const spearpoint = enhancement === "Stormseer's Wisdom";
  const tacticus = enhancement === 'Wrath of the Chapter';
  const templars = enhancement === 'Righteous Fervour (Upgrade)';
  const rerollSource = stormlance ? 'Supercharged Engines' : templars ? 'Righteous Fervour' :
    devastator || spearpoint || tacticus ? enhancement : undefined;
  const detachment = stormlance ? 'Stormlance Task Force' : devastator ? 'Devastator Brethren' :
    spearpoint ? 'Spearpoint Task Force' : tacticus ? 'Tacticus Attack Force' :
    templars ? 'Fist of the God-Emperor' : 'Hypercrypt Legion';
  test(`${detachment} verifies ${enhancement} with replay and rollback`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const ingress = enhancement === 'Osteoclave Fulcrum';
      const name = stormlance ? 'Outrider' : devastator ? 'Vigilant Captain' : spearpoint ? 'Stormseer' :
        tacticus ? 'Captain' : templars ? 'Crusader Squad' : 'Overlord';
      const pistol = { name: 'Bolt Pistol', count: 1, range: 12, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] };
      const captain = { ...sporeMineProfile, name, keywords: ['Adeptus Astartes', 'Character', 'Infantry'],
        rules: ['Combat Doctrines'], weapons: [pistol] };
      const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
        { name, enhancements: tacticus ? [] : [enhancement], models: [
          tacticus || templars ? { ...captain, keywords: [...captain.keywords, tacticus ? 'Tacticus' : 'Crusader Squad'] } :
          devastator ? captain : spearpoint ? { ...captain, movement: 8, keywords: ['Adeptus Astartes', 'Mounted', 'Character'] } :
            { ...sporeMineProfile, name, movement: 8,
            keywords: stormlance ? ['Adeptus Astartes', 'Mounted'] : ['Necrons', 'Character'], rules: [] },
        ] },
        ...(devastator ? [{ name: 'Forgemaster', enhancements: ['Master-forged Firearms'],
          models: [{ ...captain, name: 'Forgemaster' }] }] : []),
        ...(spearpoint ? [
          { name: 'Hunter', enhancements: ["Hunter's Eye"], models: [{ ...captain, name: 'Hunter' }] },
          { name: 'Paragon', enhancements: ['Spearpoint Paragon'], models: [{ ...captain, name: 'Paragon',
            weapons: [{ ...pistol, name: 'Blade', range: null }] }] },
        ] : []),
      ] }).state;
      const [model, forgemaster, paragon] = roster.models!;
      if (!ingress) model.position = { x: 16, y: 16 };
      if (devastator || spearpoint) forgemaster.position = { x: 24, y: 16 };
      if (spearpoint) paragon.position = { x: 24, y: 24 };
      const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1,
        combatDoctrines: devastator ? { 1: { mode: 'devastator', turn: 5, used: ['devastator'] } } : undefined,
        setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
          1: { reserves: ingress ? [0] : [], deepStrike: ingress ? [0] : [], passengers: [] },
          2: { reserves: [], deepStrike: [], passengers: [] },
        } } };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      const token = (page: typeof a) => page.locator('[data-board-model="' + model.id + '"]');
      try {
        if (ingress) {
          await a.getByRole('button', { name: 'Overlord · Overlord · 1-0-0-0', exact: true }).click();
          const field = a.getByLabel('Игровое поле');
          const bounds = (await field.boundingBox())!;
          await field.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
          await a.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
          await expect.poll(() => observer.current().snapshot.arrivals?.['1-0']?.deepStrike).toBe(true);
          for (const page of [a, b]) {
            await token(page).click({ modifiers: ['Alt'] });
            const sheet = page.getByRole('region', { name: 'Профиль модели' });
            await expect(sheet.getByText('Deep Strike', { exact: true })).toBeVisible();
            await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
          }
        } else if (rerollSource) {
          for (const page of [a, b]) {
            await token(page).click({ modifiers: ['Alt'] });
            const sheet = page.getByRole('region', { name: 'Профиль модели' });
            if (stormlance) await expect(sheet.getByText('10″', { exact: true })).toBeVisible();
            else if (devastator) await expect(sheet.getByText('Lethal Hits', { exact: true })).toBeVisible();
            await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
            if (devastator) {
              await page.locator(`[data-board-model="${forgemaster.id}"]`).click({ modifiers: ['Alt'] });
              const weapon = sheet.locator('.datasheet-weapon').filter({ hasText: 'Bolt Pistol' });
              await expect(weapon.getByText('-1', { exact: true })).toBeVisible();
              await expect(weapon.getByText('2', { exact: true })).toHaveCount(2);
              await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
            }
            if (spearpoint) {
              await page.locator(`[data-board-model="${forgemaster.id}"]`).click({ modifiers: ['Alt'] });
              await expect(sheet.getByText('Ignores Cover · Sustained Hits 1', { exact: true })).toBeVisible();
              await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
              await page.locator(`[data-board-model="${paragon.id}"]`).click({ modifiers: ['Alt'] });
              const blade = sheet.locator('.datasheet-weapon').filter({ hasText: 'Blade' });
              await expect(blade.getByText('5', { exact: true })).toBeVisible();
              await expect(blade.getByText('-1', { exact: true })).toBeVisible();
              await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
            }
          }
          await author.send({ type: 'rollAdvance', id: model.id }, author.current().version);
          await expect.poll(() => observer.current().snapshot.leaderAdvanceWindow).toBe('1-0');
          if (spearpoint) expect(observer.current().snapshot.advances?.['1-0']?.bonus).toBe(1);
          await token(a).click();
          await a.getByRole('button', { name: rerollSource + ' · перебросить Advance', exact: true }).click();
          for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.leaderAdvanceWindow).toBeUndefined();
        } else {
          await token(a).click();
          await a.getByRole('button', { name: 'Advance · +6″ · Hyperspatial Transfer Node', exact: true }).click();
          for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.advances?.['1-0']?.roll).toBe(6);
          expect(observer.current().snapshot.diceStats?.[1]?.d6).toBeUndefined();
        }
        const { version } = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const event = record.events.find(entry => entry.version === version);
        if (ingress) expect(event?.after.arrivals?.['1-0']?.deepStrike).toBe(true);
        else expect(event?.label).toContain(rerollSource ?? 'Hyperspatial Transfer Node');
        await observer.send({ type: 'rollback', target: version }, version);
        if (ingress) for (const page of [a, b]) await expect(token(page)).toHaveCount(0);
        else if (rerollSource) {
          for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.leaderAdvanceWindow).toBe('1-0');
          await expect(a.getByRole('button', { name: rerollSource + ' · перебросить Advance', exact: true })).toBeVisible();
        } else {
          for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.advances?.['1-0']).toBeUndefined();
          await expect(a.getByRole('button', { name: 'Advance · +6″ · Hyperspatial Transfer Node', exact: true })).toBeVisible();
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const [detachment, enhancement] of [
  ["Marshal's Household", 'Fervent Exemplars (Upgrade)'], ["Marshal's Household", 'Inheritors of Sigismund (Upgrade)'],
  ['Terminator Storm Force', 'Champion of the First Company'],
] as const)
test(`${detachment} verifies ${enhancement} on both clients and in replay`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const fight = enhancement === 'Inheritors of Sigismund (Upgrade)';
    const champion = enhancement === 'Champion of the First Company';
    const sword = { name: 'Power Sword', count: 1, range: null, attacks: 1, hit: 3, strength: 5, ap: -1, damage: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: champion ? 'Terminator Captain' : 'Sword Brethren Squad', enhancements: [enhancement], models: [{
        ...sporeMineProfile, name: champion ? 'Terminator Captain' : 'Sword Brother',
        keywords: champion ? ['Adeptus Astartes', 'Terminator', 'Character'] : ['Adeptus Astartes', 'Black Templars', 'Infantry'],
        weapons: [sword],
      }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [sporeMineProfile] }] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 14, y: 14 };
    target.position = { x: fight ? 15 : 22, y: 14 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: fight ? 4 : 3,
      layout: layout.parse({ id: 'marshal', name: 'Marshal', objectives: [{ name: 'Relay', marker: source.position }], terrain: [] }) };
    if (fight) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] },
      consolidate: { passes: [], moved: [] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (fight || champion) {
        for (const page of [a, b]) {
          await page.locator(`[data-board-model="${source.id}"]`).click({ modifiers: ['Alt'] });
          const profile = page.getByRole('region', { name: 'Профиль модели' });
          if (champion) await expect(profile.getByText('Lethal Hits', { exact: true })).toBeVisible();
          else {
            await expect(profile.getByText('Fights First', { exact: true })).toBeVisible();
            await expect(profile.locator('.datasheet-weapon').getByText('2', { exact: true })).toBeVisible();
          }
        }
      }
      if (fight) {
        await author.send({ type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
        await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
        await observer.send({ type: 'approve' }, observer.current().version);
        for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })
          .getByText('Число атак · 2', { exact: true })).toBeVisible();
      } else {
        await author.send({ type: 'rollCharge', id: source.id, targets: [target.id] }, author.current().version);
        for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.charges?.['1-0']?.bonus).toBe(1);
      }
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const after = record.events.find(event => event.version === version)?.after;
      if (fight) expect(after?.lastShot?.dicePools?.[0]).toEqual(observer.current().snapshot.lastShot?.dicePools?.[0]);
      else expect(after?.charges?.['1-0']?.bonus).toBe(1);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => fight ?
        client.current().snapshot.lastShot : client.current().snapshot.charges?.['1-0']).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Codex Fire-patterns', 'Legendary Slayers', 'Osseus Key', 'Walking Fortress', "Vulkan's Quest"] as const)
test(`${rule} resolves ranged attacks on both clients with replay and rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const wolves = rule === 'Legendary Slayers';
    const osseus = rule === 'Osseus Key';
    const walking = rule === 'Walking Fortress';
    const forge = rule === "Vulkan's Quest";
    const bolter = { name: 'Bolter', count: 1, range: 24, attacks: wolves ? 48 : 2, hit: 3, strength: 5, ap: -1, damage: 1,
      keywords: walking ? ['Heavy'] : forge ? ['Torrent'] : wolves || osseus ? [] : ['Rapid Fire 2'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [osseus ? 'Ironclad Champions' :
      wolves ? 'Saga of the Beastslayer' : walking ? 'Gravis Linebreaker Force' : forge ? "Forgefather's Seekers" : 'Tacticus Firestorm Force'], roster: [
      { name: wolves ? 'Captain' : 'Intercessors', enhancements: wolves ? ['Wolf-Touched'] : forge ? ['Immolator'] : [],
        models: [{ ...sporeMineProfile, name: wolves ? 'Captain' : 'Intercessor', movement: 6,
          keywords: ['Adeptus Astartes', osseus ? 'Vehicle' : wolves || forge ? 'Character' : walking ? 'Gravis' : 'Tacticus'],
        weapons: [bolter] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: osseus ? ['Black Spear Task Force'] : undefined,
      roster: [{ name: osseus ? 'Watch Master' : 'Enemy', enhancements: osseus ? ['Osseus Key (Aura)'] : [], models: [osseus ?
        { ...sporeMineProfile, name: 'Watch Master', keywords: ['Adeptus Astartes', 'Deathwatch', 'Character', 'Watch Master'] } :
        wolves ? { ...sporeMineProfile, keywords: ['Monster'], wounds: 30 } : forge ?
          { ...sporeMineProfile, toughness: 5, wounds: 30 } : sporeMineProfile] }] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 14, y: 14 };
    target.position = { x: osseus ? 19 : forge ? 24 : 32, y: 14 };
    let state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 2 };
    if (walking) state = { ...applyAction({ ...state, phase: 1 }, [], 1,
      { type: 'reformUnit', id: source.id, moves: [{ id: source.id, position: { x: 16, y: 14 } }] }).state, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (wolves || walking) for (const page of [a, b]) {
        await page.locator(`[data-board-model="${source.id}"]`).click({ modifiers: ['Alt'] });
        const profile = page.getByRole('region', { name: 'Профиль модели' });
        if (wolves) {
          await expect(profile.locator('.datasheet-keywords')).toContainText('Wulfen');
          await expect(profile.locator('.unit-stat-profile').getByText('8″', { exact: true })).toBeVisible();
        } else await expect(profile.locator('.datasheet-weapon').getByText('Heavy', { exact: true })).toHaveCount(0);
      }
      await author.send({ type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        if (wolves) await expect(report.getByText(/Letheal · [1-9]/)).toBeVisible();
        else if (walking) await expect(report.getByText(/Броски на попадание.*2\+/)).toBeVisible();
        else if (forge) {
          await expect(report.getByText('Число атак · 3', { exact: true })).toBeVisible();
          await expect(report.getByText(/Броски на пробитие.*3\+/)).toBeVisible();
        }
        else await expect(report.getByText('Число атак · ' + (osseus ? 1 : 4), { exact: true })).toBeVisible();
      }
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const attack = record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0];
      if (wolves) expect(attack?.automaticWounds).toBeGreaterThan(0);
      else if (walking) expect(attack?.hit.threshold).toBe(2);
      else if (forge) expect(attack).toMatchObject({ attackCounts: [3], wound: { threshold: 3 } });
      else expect(attack?.attackCounts).toEqual([osseus ? 1 : 4]);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const [detachment, rule] of [
  ['Wrath of the Doomed', 'Instinctive Interception'], ['Champions of Fenris', 'Countercharge'],
] as const)
test(`${detachment} verifies ${rule} in replay and rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const opponent = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    expect((await opponent.request.post('/api/join', { data: { code } })).ok()).toBeTruthy();
    const fenris = rule === 'Countercharge';
    const name = fenris ? 'Wolf Guard Battle Leader' : 'Death Company Captain';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: fenris ? [] : [rule], models: [{
        ...sporeMineProfile, name, keywords: ['Adeptus Astartes', fenris ? 'Space Wolves' : 'Death Company', 'Character', 'Infantry'],
      }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['Infantry'] }] },
    ] }).state;
    const [source, enemy] = roster.models!;
    source.position = { x: 15, y: 15 };
    enemy.position = { x: 20, y: 15 };
    const state: Snapshot = { ...roster, firstPlayer: 2, active: 2, phase: 3,
      charges: { '2-0': { phase: '1:2:3', dice: [6, 6], moved: true, successful: true } },
      pending: { type: 'transition', reaction: 1, approvals: [2] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    const page = await owner.newPage();
    await page.goto('/');
    const observer = await connect(opponent.request, baseURL!, code);
    try {
      const open = async () => {
        await page.locator(`[data-board-model="${source.id}"]`).click();
        await page.getByRole('button', { name: 'Контрчардж', exact: true }).click();
      };
      const discount = page.getByRole('button', { name: 'Leap to Defend · 0 CP · ' + rule, exact: true });
      await open();
      await discount.click();
      await page.locator(`[data-board-model="${enemy.id}"]`).click();
      await page.getByRole('button', { name: 'Бросить 2D6 (1)', exact: true }).click();
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']?.countercharge).toBe('defend');
      const version = observer.current().version;
      const record = replay.parse(await (await opponent.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.charges?.['1-0']).toBeUndefined();
      await page.reload();
      await open();
      await expect(discount).toBeEnabled();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), opponent.close(), pool.end()]);
  }
});

for (const [detachment, enhancement, rule] of [
  ['Gladius Task Force', 'Standard of the Emperor Ascendant', 'Ancient Exhortation'],
  ['Encarmine Speartip', 'Shadow of Abomination', 'Shadow of Abomination'],
] as const)
test(`${detachment} verifies ${rule} in combat, replay and rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const shadow = rule === 'Shadow of Abomination';
    const name = shadow ? 'Jump Captain' : 'Ancient';
    const blade = { name: 'Sword', count: 1, range: null, attacks: shadow ? 12 : 1, hit: 3, strength: shadow ? 12 : 5,
      ap: shadow ? -6 : -1, damage: 1, keywords: [] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name, enhancements: [enhancement], models: [
        { ...sporeMineProfile, name, keywords: ['Adeptus Astartes', shadow ? 'Jump Pack' : 'Ancient', 'Character'], leadership: 8,
          oc: 1, weapons: [blade] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{
      name: 'Enemy', models: [{ ...sporeMineProfile, wounds: shadow ? 20 : sporeMineProfile.wounds }],
    }] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 14, y: 14 };
    target.position = { x: 15, y: 14 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 4,
      layout: layout.parse({ id: 'exhortation', name: 'Exhortation', objectives: [{ name: 'Relay', marker: source.position }], terrain: [] }) };
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const token = (page: typeof a) => page.locator(`[data-board-model="${source.id}"]`);
      if (!shadow) for (const page of [a, b]) {
        await token(page).click({ modifiers: ['Alt'] });
        const profile = page.getByRole('region', { name: 'Профиль модели' });
        await expect(profile.getByText('Feel No Pain 5+', { exact: true })).toBeVisible();
        const stat = (label: string) => profile.getByText(label, { exact: true }).locator('xpath=following-sibling::dd');
        await expect(stat('Ld')).toHaveText('7+');
        await expect(stat('OC')).toHaveText('2');
        await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      await token(a).click();
      const activate = a.getByRole('button', { name: rule, exact: true });
      await activate.click();
      await expect.poll(() => observer.current().snapshot.fightActivation?.unit).toBe('1-0');
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.label).toContain(rule);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.fightActivation).toBeUndefined();
      await activate.click();
      await expect.poll(() => observer.current().snapshot.fightActivation?.unit).toBe('1-0');
      await author.send({ type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        if (shadow) await expect(report.getByText(/урон 2/).first()).toBeVisible();
        else await expect(report.getByText('Число атак · 2', { exact: true })).toBeVisible();
      }
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const effect of ['Enduring Vengeance', 'Venerable Champion', 'Artificer Sarcophagus'] as const)
test(`Ironclad Champions verifies ${effect} in combat, replay and rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const defending = effect === 'Artificer Sarcophagus';
    const cannon = { name: 'Cannon', count: 1, range: 24, attacks: 48, hit: 3, strength: 12, ap: -6, damage: 3,
      keywords: defending ? ['Torrent'] : [] };
    const unit = (name: string, keywords: string[], enhancements?: string[]) => ({ name, enhancements, models: [
      { ...sporeMineProfile, name, keywords, toughness: 6, save: 3, wounds: 24, weapons: [cannon] },
    ] });
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ironclad Champions'], roster: [
      unit('Dreadnought', ['Adeptus Astartes', 'Dreadnought'], [defending ?
        'Artificer Sarcophagus (Upgrade)' : 'Venerable Champion (Aura) (Upgrade)']),
      unit('Infantry', ['Adeptus Astartes', 'Infantry']),
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [unit('Enemy', ['Infantry'])] }).state;
    const [dreadnought, infantry, rival] = roster.models!;
    dreadnought.position = { x: 14, y: 14 };
    infantry.position = { x: 17, y: 19 };
    rival.position = { x: 23, y: 14 };
    const source = defending ? rival : effect === 'Enduring Vengeance' ? dreadnought : infantry;
    const target = defending ? dreadnought : rival;
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: source.owner, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(defending ? enemy.request : owner.request, baseURL!, code);
    const observer = await connect(defending ? owner.request : enemy.request, baseURL!, code);
    try {
      await author.send({ type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.length).toBe(1);
      const result = observer.current().snapshot.lastShot!.dicePools![0];
      if (defending) {
        expect(result.damage.length).toBeGreaterThan(0);
        expect(result.damage.every(die => die.rolled === 2)).toBe(true);
      } else expect(result.hitRerolls.map(die => die.source)).toContain(effect);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        if (defending) await expect(report.getByText(/урон 2/).first()).toBeVisible();
        else await expect(report.getByText(effect, { exact: false }).first()).toBeVisible();
      }
      const version = observer.current().version;
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]).toEqual(result);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => author.current().snapshot.lastShot).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Adept of the Omnissiah', 'Master of the Machine War', 'Target Augury Web'] as const)
test("Medusa's Wrath resolves " + rule + ' for both clients with replay and rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const defence = rule === 'Adept of the Omnissiah';
    const augury = rule === 'Target Augury Web';
    const cannon = { name: 'Cannon', count: 1, range: 24, attacks: 16, hit: 2, strength: 12, ap: -4, damage: 1, keywords: [] };
    const profile = { ...sporeMineProfile, name: 'Techmarine', keywords: ['ADEPTUS ASTARTES', 'CHARACTER', 'TECHMARINE'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["Medusa's Wrath"], roster: [
      { name: 'Techmarine', enhancements: [rule], models: [profile] },
      { name: 'Predator', models: [{ ...sporeMineProfile, name: 'Predator', keywords: ['ADEPTUS ASTARTES', 'VEHICLE'],
        rules: ['Combat Doctrines'], wounds: 36 }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['INFANTRY'], weapons: [cannon] }] },
    ] }).state;
    const [source, tank, attacker] = roster.models!;
    source.position = { x: 18, y: 17 };
    tank.position = { x: 20, y: 18 };
    attacker.position = { x: 29, y: 18 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: defence ? 2 : 1, phase: defence ? 2 : 1 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const [a, b] = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (defence) {
        await observer.send({ type: 'proposeShot', attacker: attacker.id, target: tank.id, weapon: 0 }, observer.current().version);
        await expect.poll(() => author.current().snapshot.pending?.type).toBe('shot');
        await author.send({ type: 'approve' }, author.current().version);
        await a.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Feel No Pain 5+', exact: true }).click();
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.feelNoPain.length).toBeGreaterThan(0);
      } else {
        await a.locator('[data-board-model="1-0-0-0"]').click();
        if (augury) {
          await a.getByRole('button', { name: rule + ' · Predator', exact: true }).click();
          await expect.poll(() => author.current().snapshot.movementRepairPlan?.rule).toBe(rule);
          await author.send({ type: 'reformUnit', id: source.id, moves: [{ id: source.id, position: { x: 17, y: 17 } }] },
            author.current().version);
        }
        else {
          await a.getByRole('button', { name: /Master of the Machine War.*Tactical Doctrine/ }).click();
          await a.getByRole('region', { name: 'Цель Combat Doctrine' }).getByRole('button', { name: /Predator/ }).click();
        }
      }
      const value = (snapshot?: Snapshot) => defence ? snapshot?.attackAbilityUses?.['1:Adept of the Omnissiah'] :
        augury ? snapshot?.targetAuguryWeb?.[tank.id] : snapshot?.unitDoctrines?.['1-1']?.modes[0];
      for (const client of [author, observer]) await expect.poll(() => value(client.current().snapshot)).toBeDefined();
      const { version, snapshot } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      expect(value(event?.after)).toEqual(value(snapshot));
      if (defence) for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => value(client.current().snapshot)).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Shadowmark Talon spends Unparalleled Tactician on Into Darkness and restores the discount on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const profile = { ...sporeMineProfile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shadowmark Talon'], roster: [
      { name: 'Aethon Shaan', models: [{ ...profile, name: 'Aethon Shaan' }] },
      { name: 'Scout Squad', models: [{ ...profile, name: 'Scout', keywords: [...profile.keywords, 'SCOUT SQUAD'] }] },
    ] }).state;
    const [shaan, scout] = roster.models!;
    shaan.position = { x: 10, y: 14 };
    scout.position = { x: 18, y: 14 };
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 1, phase: 4,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
      pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true },
      scores: { 1: { cp: 0, primary: 0, secondary: 0 } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const page = await owner.newPage();
    await page.goto('/');
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await page.getByRole('dialog').getByRole('button', { name: 'Свернуть', exact: true }).click();
      await page.getByRole('button', { name: /^Into Darkness(?: · \d+ CP)?$/ }).click();
      await page.getByRole('button', { name: /^Scout 1-1-/ }).click();
      await page.getByRole('button', { name: 'В стратегический резерв · 0 CP · Unparalleled Tactician', exact: true }).click();
      for (const client of [author, observer]) await expect.poll(() =>
        client.current().snapshot.stratagemDiscountUses?.['1:Unparalleled Tactician']).toBe(1);
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain('0 CP · Unparalleled Tactician');
      expect(event?.after.setup?.formations?.[1]?.reserves).toEqual([1]);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() =>
        client.current().snapshot.stratagemDiscountUses?.['1:Unparalleled Tactician']).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Ceramite Sentinels shows Entrenched and restores it after a long move is rolled back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const gun = { name: 'Bolter', count: 1, range: 30, attacks: 1, hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ceramite Sentinels'], roster: [
      { name: 'Garrison', enhancements: ['Spy-skull Data Link'], models: [{
        ...sporeMineProfile, name: 'Captain', movement: 8, keywords: ['ADEPTUS ASTARTES', 'INFANTRY', 'CHARACTER'], weapons: [gun],
      }] },
    ] }).state;
    const [model] = roster.models!;
    model.position = { x: 17, y: 20 };
    const area = [{ x: 16, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 23 }, { x: 16, y: 23 }];
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1,
      layout: layout.parse({ id: 'ceramite', name: 'Ceramite', objectives: [], terrainAreas: [area],
        terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 1 }] }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const pages = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all(pages.map(page => page.goto('/')));
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const badges = pages.map(page => page.locator('.faction-resources').filter({ hasText: 'Entrenched' }));
      for (const [index, page] of pages.entries()) {
        await expect(badges[index]).toContainText('Garrison');
        await page.locator('[data-board-model="1-0-0-0"]').click({ modifiers: ['Alt'] });
        const profile = page.getByRole('region', { name: 'Профиль модели' });
        await expect(profile.getByText('Ignores Cover', { exact: true })).toBeVisible();
      }
      await author.send({ type: 'reformUnit', id: model.id, moves: [{ id: model.id, position: { x: 21, y: 20 } }] },
        author.current().version);
      for (const badge of badges) await expect(badge).toHaveCount(0);
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.after.ceramiteMovement?.[model.id]?.distance).toBe(4);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const badge of badges) await expect(badge).toContainText('Garrison');
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Templar Vows', 'Augury Servo-host'] as const)
test('Vow-sworn Crusaders resolves ' + rule + ' on the battlefield and supports rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const augury = rule === 'Augury Servo-host';
    const uphold = 'Uphold the Honour of the Emperor';
    const marine = { ...sporeMineProfile, name: 'Marshal', keywords: ['ADEPTUS ASTARTES', 'BLACK TEMPLARS', 'INFANTRY', 'CHARACTER'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vow-sworn Crusaders'], roster: [
      { name: 'Marshal', enhancements: augury ? [rule] : ['Consecrating Aura'], models: [marine] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['INFANTRY'] }] },
    ] }).state;
    const [model, target] = roster.models!;
    model.position = { x: 15, y: 20 };
    target.position = { x: 23, y: 20 };
    const state: Snapshot = { ...roster, round: 1, firstPlayer: 1, active: 1, phase: augury ? 2 : 0,
      phaseOpening: augury ? undefined : '1:1:0' };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const [a, b] = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (augury) {
        await a.locator('[data-board-model="1-0-0-0"]').click();
        await a.getByRole('button', { name: rule + ' · Enemy', exact: true }).click();
      } else {
        await a.getByRole('dialog', { name: rule, exact: true }).getByRole('button', { name: uphold }).click();
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: rule })).toContainText(uphold);
      }
      const selected = (snapshot?: Snapshot) => augury ?
        Object.values(snapshot?.timedEnemyMarks ?? {}).find(mark => mark.rule === rule)?.target : snapshot?.templarVows?.[1];
      for (const client of [author, observer]) await expect.poll(() => selected(client.current().snapshot)).toBe(augury ? '2-0' : uphold);
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      expect(selected(event?.after)).toBe(augury ? '2-0' : uphold);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => selected(client.current().snapshot)).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Damocles-class Uplink', 'Combined Deployment'] as const)
test('Gauntlet Task Force resolves ' + rule + ' from its transport workflow', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const uplink = rule === 'Damocles-class Uplink';
    const marine = { ...sporeMineProfile, keywords: ['ADEPTUS ASTARTES', 'INFANTRY'], rules: ['Combat Doctrines'] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Gauntlet Task Force'], roster: [
      { name: 'Rhino', models: [{ ...marine, name: 'Rhino', keywords: ['ADEPTUS ASTARTES', 'VEHICLE', 'TRANSPORT'] }] },
      { name: 'Captain', enhancements: ['Damocles-class Uplink'], models: [{
        ...marine, name: 'Captain', keywords: [...marine.keywords, 'CAPTAIN', 'CHARACTER'],
      }] },
      { name: 'Intercessors', models: [{ ...marine, name: 'Intercessor' }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['INFANTRY'] }] },
    ] }).state;
    const [transport, , troops, target] = roster.models!;
    transport.position = { x: 16, y: 16 };
    troops.position = { x: 21, y: 16 };
    target.position = { x: 27, y: 16 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: uplink ? 1 : 2,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], passengers: [{ unit: 1, transport: transport.id }] }, 2: { reserves: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const page = await owner.newPage();
    await page.goto('/');
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (uplink) {
        await page.getByRole('button', { name: /Damocles-class Uplink.*Devastator Doctrine/ }).click();
        await page.getByRole('region', { name: 'Цель Combat Doctrine' })
          .getByRole('button', { name: 'Intercessors · 1-2', exact: true }).click();
      } else {
        await author.send({ type: 'proposeManualShooting', attacker: transport.id, targets: [{ unit: '2-0', hit: true }],
          remaining: [] }, author.current().version);
        await expect.poll(() => observer.current().snapshot.pending?.type).toBe('manualShooting');
        await observer.send({ type: 'approve' }, observer.current().version);
        await page.locator('[data-board-model="1-0-0-0"]').click();
        await page.getByRole('button', { name: 'Combined Deployment · Enemy', exact: true }).click();
      }
      const active = (snapshot?: Snapshot) => uplink ? snapshot?.unitDoctrines?.['1-2']?.modes.includes('devastator') :
        snapshot?.postShotEffects?.['2-0']?.some(effect => effect.rule === rule);
      for (const client of [author, observer]) await expect.poll(() => active(client.current().snapshot)).toBe(true);
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      expect(active(event?.after)).toBe(true);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => active(client.current().snapshot)).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Vowed Target', 'Singular Will', 'Howling Onslaught', 'Unto Death'] as const)
test((rule === 'Howling Onslaught' ? 'Saga of the Great Wolf' : rule === 'Unto Death' ? 'Angelic Inheritors' : 'Inner Circle Task Force') +
  ' resolves ' + rule + ' for both clients with replay and rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const consolidation = rule === 'Singular Will';
    const howling = rule === 'Howling Onslaught';
    const angelic = rule === 'Unto Death';
    const name = howling ? 'Logan Grimnar' : angelic ? 'Captain' : 'Terminator Captain';
    const roster = applyAction(initial, [], 1, { type: 'setRoster',
      detachments: [howling ? 'Saga of the Great Wolf' : angelic ? 'Angelic Inheritors' : 'Inner Circle Task Force'], roster: [
      { name, enhancements: howling ? [] : [consolidation || angelic ? rule : 'Champion of the Deathwing'], models: [
        { ...sporeMineProfile, name, wounds: 12, keywords: ['ADEPTUS ASTARTES', 'INFANTRY', 'CHARACTER',
          ...(howling ? ['SPACE WOLVES'] : angelic ? ['BLOOD ANGELS'] : ['DARK ANGELS', 'DEATHWING'])] },
      ] },
    ] }).state;
    const [model] = roster.models!;
    model.position = { x: 18, y: 18 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: consolidation ? 4 : 0,
      layout: { id: 'vows', name: 'Vows', objectives: [{ name: 'Relay', marker: { x: 22, y: 18 } }], terrain: [] } };
    if (consolidation) {
      const phase = movementPhaseKey(state);
      state.fighting = { phase, eligible: ['1-0'], used: ['1-0'] };
      state.fightMovement = { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      const { singularWillOption } = await import('@techlab/protocol');
      expect(singularWillOption(state, 1, model.id)).toMatchObject({ unit: '1-0' });
    }
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const [a, b] = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (consolidation) {
        await a.locator('[data-board-model="1-0-0-0"]').click();
        await a.getByRole('button', { name: 'Singular Will · D3+3″', exact: true }).click();
        for (const client of [author, observer]) await expect.poll(() =>
          Number(client.current().snapshot.rosterStratagemEffects?.['Fight move inches:1-0'])).toBeGreaterThanOrEqual(4);
      } else if (howling || angelic) {
        await a.locator('[data-board-model="1-0-0-0"]').click();
        await a.getByRole('button', { name: rule, exact: true }).click();
        for (const client of [author, observer]) await expect.poll(() => howling ? client.current().snapshot.howlingOnslaught?.[1] :
          client.current().snapshot.untoDeath?.[1]).toBeDefined();
      } else {
        await a.getByRole('dialog', { name: rule }).getByRole('button', { name: 'Relay', exact: true }).click();
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: rule })).toContainText('Relay');
      }
      const marker = (snapshot?: Snapshot) => consolidation ? snapshot?.rosterStratagemEffects?.['Fight move inches:1-0'] :
        howling ? snapshot?.howlingOnslaught?.[1] : angelic ? snapshot?.untoDeath?.[1] : snapshot?.vowedObjectives?.[1]?.index;
      const { snapshot, version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain(rule);
      expect(marker(event?.after)).toEqual(marker(snapshot));
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => marker(client.current().snapshot)).toBeUndefined();
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Phobos Shock Force shows the hidden ambush after Movement end and restores it on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Phobos Shock Force'], roster: [
      { name: 'Infiltrators', enhancements: ['Seal of Shrouding'], models: [{
        ...sporeMineProfile, name: 'Phobos Captain', keywords: ['ADEPTUS ASTARTES', 'PHOBOS', 'INFANTRY', 'CHARACTER'],
      }] },
    ] }).state;
    const [model] = roster.models!;
    model.position = { x: 18, y: 18 };
    const area = [{ x: 16, y: 16 }, { x: 22, y: 16 }, { x: 22, y: 24 }, { x: 16, y: 24 }];
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1,
      layout: layout.parse({ id: 'ambush', name: 'Ambush', objectives: [], terrainAreas: [area],
        terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 1 }] }) };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const pages = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all(pages.map(page => page.goto('/')));
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of pages) {
        await page.locator('[data-board-model="1-0-0-0"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.getByText('Seal of Shrouding', { exact: true })).toBeVisible();
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      }
      await author.send({ type: 'request' }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('transition');
      await author.send({ type: 'approve' }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending).toMatchObject({ approvals: [1] });
      await observer.send({ type: 'approve' }, observer.current().version);
      const notice = pages.map(page => page.locator('.faction-resources').filter({ hasText: 'Vanguard Ambushers' }));
      for (const display of notice) await expect(display).toContainText('Infiltrators');
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain('Vanguard Ambushers');
      expect(event?.after.rosterStratagemEffects?.['Vanguard Ambushers:1-0']).toBe(String(cpTurn(state)));
      await observer.send({ type: 'rollback', target: version }, version);
      for (const display of notice) await expect(display).toHaveCount(0);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Ironstorm Spearhead heals Redoubtable Machine Spirit at Command end and restores wounds on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const name = 'Predator';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ironstorm Spearhead'], roster: [
      { name, enhancements: ['Redoubtable Machine Spirit (Upgrade)'], models: [
        { ...sporeMineProfile, name, wounds: 12, keywords: ['ADEPTUS ASTARTES', 'VEHICLE'] },
      ] },
    ] }).state;
    const [model] = roster.models!;
    model.position = { x: 18, y: 18 };
    model.wounds = 7;
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 0,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const pages = await Promise.all([owner.newPage(), enemy.newPage()]);
    await Promise.all(pages.map(page => page.goto('/')));
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of pages) {
        await page.locator('[data-board-model="1-0-0-0"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.getByText('Redoubtable Machine Spirit', { exact: true })).toBeVisible();
        await expect(sheet.getByText('5+', { exact: true }).first()).toBeVisible();
      }
      await author.send({ type: 'request' }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('transition');
      await author.send({ type: 'approve' }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending).toMatchObject({ approvals: [1] });
      await observer.send({ type: 'approve' }, observer.current().version);
      for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.models?.[0].wounds).toBe(8);
      const { version } = observer.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.label).toContain('Redoubtable Machine Spirit');
      expect(event?.after.models?.[0].wounds).toBe(8);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.models?.[0].wounds).toBe(7);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const enhancement of ['Recursive Reanimation (Upgrade)', 'Narthecis Gauntlet'] as const)
test(`${enhancement} heals on both clients with replay and rollback`, async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const gauntlet = enhancement === 'Narthecis Gauntlet';
    const name = gauntlet ? 'Apothecary Biologis' : 'Tomb Blades';
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [gauntlet ? 'Gravis Siege Force' : 'Skyshroud Spearhead'], roster: [
      { name, enhancements: [enhancement], models: [
        { ...sporeMineProfile, name: gauntlet ? name : 'Tomb Blade', wounds: 8,
          keywords: gauntlet ? ['Adeptus Astartes', 'Gravis', 'Character'] : ['Necrons', 'Tomb Blades'],
          rules: gauntlet ? [] : ['Reanimation Protocols'] },
      ] },
    ] }).state;
    const [model] = roster.models!;
    model.position = { x: 20, y: 20 };
    model.wounds = 1;
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: 0,
      pending: gauntlet ? null : { type: 'transition', approvals: [1], reaction: null } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      if (gauntlet) {
        await a.locator(`[data-board-model="${model.id}"]`).click();
        await a.getByRole('button', { name: /Narthecis Gauntlet/ }).click();
      } else await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.models?.[0].wounds).toBeGreaterThan(1);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      const rolled = gauntlet ? Number(event?.label.match(/ран к восстановлению: ([2-4])/)?.[1]) :
        Number(event?.label.match(/Tomb Blades · D3: ([1-3])/)?.[1]) + 1;
      expect(event?.label).toContain(gauntlet ? enhancement : 'Recursive Reanimation (Upgrade): +1');
      const wounds = 1 + rolled;
      expect(event?.after.models?.[0].wounds).toBe(wounds);
      for (const page of [a, b]) {
        await page.locator('[data-board-model="' + model.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        await expect(sheet.locator('dt').getByText('W', { exact: true }).locator('+ dd')).toHaveText(wounds + '/8');
      }
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.models?.[0].wounds).toBe(1);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Transdimensional Deployment', 'Deepening Madness'] as const) {
  test(`Skyshroud Spearhead verifies ${rule} in both clients with attack replay and rollback`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const assault = rule === 'Deepening Madness';
      const weapon = { name: 'Gauss', range: 24, attacks: 8, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
      const profile = { ...sporeMineProfile, name: assault ? 'Lokhust Destroyer' : 'Tomb Blade', rules: [], wounds: 20, toughness: 4, save: 4,
        keywords: assault ? ['Necrons', 'Destroyer Cult', 'Mounted'] : ['Necrons', 'Tomb Blades'], weapons: [weapon] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skyshroud Spearhead'], roster: [
        { name: assault ? 'Lokhust Destroyers' : 'Tomb Blades', enhancements: assault ? ['Deepening Madness (Upgrade)'] : [], models: [profile] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...profile, name: 'Enemy model', keywords: [] }] },
      ] }).state;
      const [source, target] = roster.models!;
      target.position = { x: 23, y: 12 };
      const setup = { sideWinner: 1 as const, defender: 1 as const, ready: [1, 2] as (1 | 2)[], formations: {
        1: { reserves: assault ? [] : [0], deepStrike: assault ? [] : [0], passengers: [] },
        2: { reserves: [], deepStrike: [], passengers: [] },
      } };
      const ready: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1, setup };
      if (assault) source.position = { x: 12, y: 12 };
      const moved = assault ? { ...ready, advances: { '1-0': { turn: 5, roll: 3 } } } : applyAction(ready, [], 1,
        { type: 'arriveUnit', id: source.id, placements: [{ id: source.id, position: { x: 12, y: 12 } }] }).state;
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, { ...moved, phase: 2 }]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        for (const page of [a, b]) {
          await page.locator('[data-board-model="' + source.id + '"]').click({ modifiers: ['Alt'] });
          const sheet = page.getByRole('region', { name: 'Профиль модели' });
          await expect(sheet.getByText(assault ? 'Assault' : 'Deep Strike', { exact: true })).toBeVisible();
          await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
        }
        await author.send({ type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }, author.current().version);
        await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
        await observer.send({ type: 'approve' }, observer.current().version);
        const threshold = assault ? 3 : 2;
        await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
        for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })
          .getByText(new RegExp('Броски на попадание · ' + threshold + '\\+'))).toBeVisible();
        const { version } = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
        await observer.send({ type: 'rollback', target: version }, version);
        for (const client of [author, observer]) {
          await expect.poll(() => client.current().snapshot.lastShot).toBeUndefined();
          await expect.poll(() => client.current().snapshot.models?.[1].wounds).toBe(20);
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const rule of ['Vanguard Prime', 'Questing Tendrils'] as const) {
  test(`Vanguard Onslaught verifies ${rule} in two clients with replay and rollback`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const prime = rule === 'Vanguard Prime';
      const profile = { ...sporeMineProfile, rules: [], keywords: ['Tyranids', 'Vanguard Invader'] };
      const primary = prime ? { name: 'Deathleaper', models: [{ ...profile, name: 'Deathleaper',
        keywords: [...profile.keywords, 'Character'], rules: ['Hunter Organism'] }] } :
        { name: 'Vanguard', models: [{ ...profile, name: 'Vanguard model' }] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vanguard Onslaught'], roster: [
        primary, { name: 'Brood', models: [{ ...profile, name: 'Brood model', keywords: ['Tyranids'] }] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
        { name: 'Enemy', models: [{ ...profile, name: 'Enemy model' }] },
      ] }).state;
      const [firstUnit, brood, foe] = roster.models!;
      firstUnit.position = { x: 10, y: 10 };
      brood.position = { x: 10, y: 13 };
      foe.position = { x: 15, y: 12 };
      const state: Snapshot = { ...roster, setup: { sideWinner: 1, defender: 1, ready: [], formations: {
        1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [], deepStrike: [], passengers: [] },
      } } };
      if (!prime) Object.assign(state, { round: 1, firstPlayer: 1, active: 1, phase: 3,
        advances: { '1-0': { turn: 3, roll: 2 } }, fallBacks: { '1-1': { turn: 3, mode: 'ordered', moved: true } } });
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      const record = async (version: number) => {
        const result = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        return result.events.find(event => event.version === version);
      };
      try {
        if (prime) {
          const prompt = a.getByRole('dialog', { name: 'Выберите Warlord' });
          await prompt.getByRole('button', { name: /Deathleaper/ }).click();
          await expect.poll(() => observer.current().snapshot.models?.[0].keywords).toContain('WARLORD');
          for (const page of [a, b]) {
            const ready = page.getByRole('dialog', { name: 'Подтвердите расстановку' });
            if (await ready.isVisible()) await ready.getByRole('button', { name: 'Свернуть' }).click();
            await page.locator('[data-board-model="' + firstUnit.id + '"]').click({ modifiers: ['Alt'] });
            const sheet = page.getByRole('region', { name: 'Профиль модели' });
            await expect(sheet.locator('.datasheet-keywords')).toContainText('WARLORD');
            await expect(sheet.getByText('Hunter Organism', { exact: true })).toHaveCount(0);
            await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
          }
          const { version } = observer.current();
          expect((await record(version))?.after.models?.[0].keywords).toContain('WARLORD');
          await observer.send({ type: 'rollback', target: version }, version);
          await expect(prompt).toBeVisible();
          await expect.poll(() => observer.current().snapshot.models?.[0].keywords).not.toContain('WARLORD');
        } else {
          for (const [index, model] of [firstUnit, brood].entries()) {
            const unit = '1-' + index;
            await a.locator('[data-board-model="' + model.id + '"]').click();
            await a.getByRole('region', { name: 'Область стола' }).getByRole('button', { name: 'Чардж', exact: true }).click();
            await a.getByRole('button', { name: 'Бросить 2D6', exact: true }).click();
            await expect.poll(() => observer.current().snapshot.charges?.[unit]?.dice.length).toBe(2);
            const { version, snapshot } = observer.current();
            expect((await record(version))?.after.charges?.[unit]?.dice).toEqual(snapshot.charges?.[unit]?.dice);
            await observer.send({ type: 'rollback', target: version }, version);
            for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.charges?.[unit]).toBeUndefined();
          }
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const enhancement of ['Stalker', 'Chameleonic', 'Hunting Grounds'] as const) {
  test(`Vanguard Onslaught verifies ${enhancement} in two clients with replay and rollback`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const stalker = enhancement === 'Stalker';
      const hunting = enhancement === 'Hunting Grounds';
      const weapon = { name: 'Spines', range: 24, attacks: 16, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
      const profile = { ...sporeMineProfile, name: 'Brood', rules: [], wounds: 20, toughness: 4, save: 4, leadership: 7,
        weapons: [weapon], keywords: ['Tyranids', 'Vanguard Invader'] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vanguard Onslaught'], roster: [
        { name: 'Brood', models: [profile] },
        { name: 'Leader', attachedTo: 0, enhancements: [enhancement], models: [
          { ...profile, name: 'Leader', keywords: [...profile.keywords, 'Character'] },
        ] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy squad', models: [{ ...profile, name: 'Enemy', keywords: [] }] },
      ] }).state;
      const [brood, bearer, foe] = roster.models!;
      brood.position = { x: 18, y: 22 };
      bearer.position = { x: 18, y: 24 };
      foe.position = hunting ? null : { x: 23, y: 22 };
      const state: Snapshot = { ...roster, round: hunting ? 2 : 1, firstPlayer: 1,
        phase: stalker ? 0 : hunting ? 1 : 2, active: stalker ? 1 : 2 };
      if (stalker) {
        state.phaseOpening = movementPhaseKey(state);
        state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
      }
      if (hunting) state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [], passengers: [] },
      } };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      const recorded = async (version: number) => {
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        return record.events.find(event => event.version === version);
      };
      try {
        if (stalker) {
          const prompt = a.getByRole('dialog', { name: 'Stalker · Leader' });
          await prompt.getByRole('button', { name: 'Enemy squad', exact: true }).click();
          await expect.poll(() => observer.current().snapshot.huntedUnits?.[bearer.id]?.target).toBe('2-0');
          for (const page of [a, b]) await expect(page.locator('.faction-resources')).toContainText('Stalker · Leader → Enemy squad');
          const { version } = observer.current();
          expect((await recorded(version))?.after.huntedUnits?.[bearer.id]?.target).toBe('2-0');
          await observer.send({ type: 'rollback', target: version }, version);
          await expect(prompt).toBeVisible();
          for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Stalker' })).toHaveCount(0);
        } else if (hunting) {
          for (let attempt = 0; attempt < 8; attempt++) {
            await observer.send({ type: 'arriveUnit', id: foe.id, placements: [
              { id: foe.id, position: { x: 3, y: 24 }, angle: 0 },
            ] }, observer.current().version);
            for (const page of [a, b]) await expect(page.locator('[data-board-model="' + foe.id + '"]')).toBeVisible();
            const { version, snapshot } = observer.current();
            const event = await recorded(version);
            const die = Number(event?.label.match(/Hunting Grounds .* D6: ([1-6])/)?.[1]);
            expect(die).toBeGreaterThanOrEqual(1);
            const result = snapshot.battleShockResults?.at(-1);
            expect(result?.unit).toBe(die >= 2 ? '2-0' : undefined);
            expect(event?.after.battleShockResults?.at(-1)).toEqual(result);
            await observer.send({ type: 'rollback', target: version }, version);
            await expect.poll(() => author.current().snapshot.battleShockResults?.length ?? 0).toBe(0);
            for (const page of [a, b]) await expect(page.locator('[data-board-model="' + foe.id + '"]')).toHaveCount(0);
            if (result) return;
          }
          throw new Error('Hunting Grounds did not trigger in eight reserve arrivals');
        } else {
          for (const page of [a, b]) {
            await page.locator('[data-board-model="' + brood.id + '"]').click({ modifiers: ['Alt'] });
            const sheet = page.getByRole('region', { name: 'Профиль модели' });
            await expect(sheet.getByText('Stealth', { exact: true })).toBeVisible();
            await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
          }
          await observer.send({ type: 'proposeShot', attacker: foe.id, target: brood.id, weapon: 0 }, observer.current().version);
          await expect.poll(() => author.current().snapshot.pending?.type).toBe('shot');
          await author.send({ type: 'approve' }, author.current().version);
          await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(5);
          for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })
            .getByText(/Броски на попадание · 5\+/)).toBeVisible();
          const { version } = observer.current();
          expect((await recorded(version))?.after.lastShot?.dicePools?.[0]?.hit.threshold).toBe(5);
          await observer.send({ type: 'rollback', target: version }, version);
          for (const client of [author, observer]) await expect.poll(() => client.current().snapshot.lastShot).toBeUndefined();
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const enhancement of ['Instinctive Defence', 'Parasitic Biomorphology'] as const) {
  test(`Assimilation Swarm verifies ${enhancement} in two clients with replay and rollback`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const defensive = enhancement === 'Instinctive Defence';
      const weapon = { name: 'Claws', range: null, attacks: 24, hit: 2, strength: 3, ap: -5, damage: 3, count: 1, keywords: [] };
      const profile = { ...sporeMineProfile, name: 'Tyranid', rules: [], wounds: 5, toughness: 4, save: 7,
        weapons: [weapon], keywords: ['Tyranids'] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Assimilation Swarm'], roster: [
        { name: 'Brood', models: [profile] },
        { name: 'Leader', attachedTo: 0, enhancements: [enhancement], models: [{ ...profile, name: 'Leader', keywords: ['Tyranids', 'Character'] }] },
        { name: 'Harvester', models: [{ ...profile, keywords: ['Tyranids', 'Harvester'] }] },
      ] }).state;
      const state = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...profile, keywords: [], wounds: 1 }] },
      ] }).state;
      const [brood, bearer, harvester, target] = state.models!;
      brood.position = { x: 12, y: 12 };
      bearer.position = { x: 12, y: 14 };
      harvester.position = { x: 12, y: 20 };
      target.position = { x: defensive ? 16 : 13.5, y: 12 };
      Object.assign(state, { firstPlayer: 1, active: defensive ? 2 : 1, phase: defensive ? 3 : 4 });
      if (defensive) {
        state.pending = { type: 'transition', reaction: 1, approvals: [] };
        state.scores = { 1: { cp: 1, primary: 0, secondary: 0 } };
      } else {
        state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      }
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      const inspect = async (page: typeof a, attacks: string) => {
        await page.locator('[data-board-model="' + brood.id + '"]').click({ modifiers: ['Alt'] });
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        if (defensive) await expect(sheet.getByText('Fights First', { exact: true })).toBeVisible();
        else {
          const claws = sheet.locator('.datasheet-weapon').filter({ hasText: 'Claws' });
          await expect(claws.locator('dt').getByText('S', { exact: true }).locator('+ dd')).toHaveText('4');
          await expect(claws.locator('dt').getByText('A', { exact: true }).locator('+ dd')).toHaveText(attacks);
        }
        await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
      };
      try {
        for (const page of [a, b]) await inspect(page, '24');
        if (defensive) {
          await a.locator('[data-board-model="' + brood.id + '"]').click();
          await a.getByRole('region', { name: 'Область стола' }).getByRole('button', { name: 'Контрчардж', exact: true }).click();
          await expect(a.getByRole('button', { name: 'Into the Fray · 1 CP', exact: true })).toBeEnabled();
          await author.send({ type: 'rollCountercharge', id: brood.id, mode: 'fray', targets: ['2-0'] }, author.current().version);
          await expect.poll(() => observer.current().snapshot.scores?.[1]?.cp).toBe(0);
        } else {
          await author.send({ type: 'proposeShot', mode: 'melee', attacker: brood.id, target: target.id, weapon: 0 }, author.current().version);
          await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
          await observer.send({ type: 'approve' }, observer.current().version);
          await expect.poll(() => observer.current().snapshot.parasiticBiomorphologyUnits).toEqual(['1-0']);
          for (const page of [a, b]) {
            await page.getByRole('dialog', { name: 'Результат атаки' }).getByRole('button', { name: 'Закрыть', exact: true }).click();
            await inspect(page, '25');
          }
        }
        const { version } = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const event = record.events.find(event => event.version === version);
        if (defensive) expect(event?.after.scores?.[1]?.cp).toBe(0);
        else expect(event?.after.parasiticBiomorphologyUnits).toEqual(['1-0']);
        await observer.send({ type: 'rollback', target: version }, version);
        for (const client of [author, observer]) {
          if (defensive) await expect.poll(() => client.current().snapshot.scores?.[1]?.cp).toBe(1);
          else await expect.poll(() => client.current().snapshot.parasiticBiomorphologyUnits).toBeUndefined();
        }
        if (!defensive) {
          await author.send({ type: 'cancel' }, author.current().version);
          for (const page of [a, b]) await inspect(page, '24');
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

test('Feed the Swarm uses the Biophagic Flow range and restores the second regeneration on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const bearer = { ...sporeMineProfile, name: 'Bearer', rules: [], wounds: 15, keywords: ['Tyranids', 'Character'] };
    const harvester = { ...bearer, name: 'Harvester', keywords: ['Tyranids', 'Harvester'] };
    const infantry = { ...bearer, name: 'Brood model', wounds: 2, keywords: ['Tyranids', 'Infantry'] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Assimilation Swarm'], roster: [
      { name: 'Harvester one', models: [harvester] }, { name: 'Harvester two', models: [harvester] },
      { name: 'Harvester three', models: [harvester] },
      { name: 'Flow bearer', models: [bearer], enhancements: ['Biophagic Flow (Aura)'] },
      { name: 'Regenerating bearer', models: [bearer], enhancements: ['Regenerating Monstrosity'] },
      { name: 'Brood', models: [infantry, infantry] },
    ] }).state;
    const [one, two, three, flow, target, survivor, casualty] = roster.models!;
    one.position = { x: 12, y: 25 };
    two.position = { x: 13, y: 26 };
    three.position = { x: 17, y: 24 };
    flow.position = { x: 12, y: 34 };
    target.position = { x: 20, y: 25 };
    target.wounds = 2;
    survivor.position = { x: 19, y: 21 };
    casualty.wounds = 0;
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0,
      scores: { 1: { cp: 0, primary: 0, secondary: 0 } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Feed the Swarm' });
      const heal = (source: string) => prompt.getByText(source + ' → Regenerating bearer', { exact: true })
        .locator('..').getByRole('button', { name: 'Восстановить раны · Bearer', exact: true });
      await prompt.getByRole('button', { name: 'Свернуть' }).click();
      await a.locator('[data-board-model="' + one.id + '"]').click();
      const radial = a.getByRole('region', { name: 'Область стола' });
      await expect(radial.getByRole('button', { name: 'Feed the Swarm · 1 CP', exact: true })).toHaveCount(0);
      await radial.getByRole('button', { name: 'Feed the Swarm', exact: true }).click();
      await a.getByRole('region', { name: 'Feed the Swarm', exact: true })
        .getByRole('button', { name: 'Открыть окно выбора' }).click();
      await heal('Harvester one').click();
      const wounds = (client: typeof observer) => client.current().snapshot.models?.find(model => model.id === target.id)?.wounds ?? 0;
      await expect.poll(() => wounds(observer)).toBeGreaterThan(2);
      const firstHeal = wounds(observer);
      await heal('Harvester two').click();
      await expect.poll(() => wounds(observer)).toBeGreaterThan(firstHeal);
      const secondHeal = wounds(observer);
      await expect.poll(() => wounds(author)).toBe(secondHeal);
      await expect(prompt.getByText(/→ Regenerating bearer$/)).toHaveCount(0);
      expect(observer.current().snapshot.scores?.[1]?.cp).toBe(0);
      const { version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.assimilationRegenerated?.['1-4']).toEqual({ phase: '1:1:0', count: 2 });
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => wounds(observer)).toBe(firstHeal);
      await expect.poll(() => wounds(author)).toBe(firstHeal);
      await expect(heal('Harvester two')).toBeVisible();
      await expect(heal('Harvester one')).toHaveCount(0);
      await prompt.getByText('Harvester three → Brood', { exact: true }).locator('..')
        .getByRole('button', { name: 'Вернуть до 1' }).click();
      await expect(a.getByRole('dialog', { name: 'Reanimation Protocols' }).getByText(/Feed the Swarm/)).toBeVisible();
      await expect.poll(() => observer.current().snapshot.reanimation?.queue[0]?.eligibleModels).toEqual([casualty.id]);
      await author.send({ type: 'resolveReanimation', unit: '1-5', target: casualty.id, position: { x: 21, y: 21 } },
        author.current().version);
      for (const page of [a, b]) await expect(page.locator('[data-board-model="' + casualty.id + '"]')).toBeVisible();
      const restoredVersion = observer.current().version;
      const restoredReplay = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(restoredReplay.events.find(event => event.version === restoredVersion)?.after.models
        ?.find(model => model.id === casualty.id)?.wounds).toBe(2);
      await observer.send({ type: 'rollback', target: restoredVersion }, restoredVersion);
      await expect.poll(() => observer.current().snapshot.reanimation?.queue[0]?.eligibleModels).toEqual([casualty.id]);
      for (const page of [a, b]) await expect(page.locator('[data-board-model="' + casualty.id + '"]')).toHaveCount(0);
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Synaptic Nexus enhancement modifiers agree on both clients and in attack replay', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const weapon = { name: 'Neural Blast', range: 24, attacks: 18, hit: null, strength: 4, ap: -4, damage: 3,
      count: 1, keywords: ['Psychic', 'Torrent'] };
    const profile = { ...sporeMineProfile, name: 'Synaptic Leader', rules: [], keywords: ['Tyranids', 'Character', 'Synapse'],
      toughness: 5, wounds: 40, save: 7, leadership: 7 };
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [
      { name: 'Psychic bearer', enhancements: ['Power of the Hive Mind'], models: [
        { ...profile, keywords: [...profile.keywords, 'Psyker'], weapons: [weapon, { ...weapon, name: 'Spines', keywords: ['Torrent'] }] },
      ] },
      { name: 'Distant brood', models: [{ ...profile, keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [
      { name: 'Control bearer', enhancements: ['Synaptic Control'], models: [profile] },
      { name: 'Dirgeheart bearer', enhancements: ['The Dirgeheart of Kharis (Aura)'], models: [profile] },
    ] }).state;
    const [attacker, distant, defender, dirge] = roster.models!;
    attacker.position = { x: 12, y: 12 };
    distant.position = { x: 8, y: 30 };
    defender.position = { x: 17, y: 12 };
    dirge.position = { x: 16, y: 16 };
    const state: Snapshot = { ...roster, round: 1, firstPlayer: 1, active: 1, phase: 2 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const author = await connect(owner.request, baseURL!, code);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      for (const page of [a, b]) {
        const sheet = page.getByRole('region', { name: 'Профиль модели' });
        const open = (id: string) => page.locator('[data-board-model="' + id + '"]').click({ modifiers: ['Alt'] });
        const close = () => sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
        const stat = (label: string) => sheet.locator('dt').getByText(label, { exact: true }).locator('+ dd');
        await open(attacker.id);
        for (const [name, strength, ap] of [['Neural Blast', '5', '-5'], ['Spines', '4', '-4']]) {
          const weapon = sheet.locator('.datasheet-weapon').filter({ hasText: name });
          await expect(weapon.locator('dt').getByText('S', { exact: true }).locator('+ dd')).toHaveText(strength);
          await expect(weapon.locator('dt').getByText('AP', { exact: true }).locator('+ dd')).toHaveText(ap);
        }
        await expect(stat('Ld')).toHaveText('8+');
        await close();
        await open(distant.id);
        await expect(stat('Ld')).toHaveText('7+');
        await close();
      }
      await author.send({ type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }, author.current().version);
      await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
      await observer.send({ type: 'approve' }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.length).toBe(1);
      const { version, snapshot } = observer.current();
      const result = snapshot.lastShot!.dicePools![0];
      expect(result.wound.threshold).toBe(4);
      expect(result.damage.length).toBeGreaterThan(0);
      expect(result.damage.every(damage => damage.rolled === 2)).toBe(true);
      for (const page of [a, b]) {
        const report = page.getByRole('dialog', { name: 'Результат атаки' });
        await expect(report.getByText(/Броски на пробитие · 4\+/)).toBeVisible();
        await expect(report.getByText(/урон 2 · потеряно ран 2/).first()).toBeVisible();
      }
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.lastShot?.dicePools).toEqual(snapshot.lastShot?.dicePools);
      await observer.send({ type: 'rollback', target: version }, version);
      for (const client of [author, observer]) {
        await expect.poll(() => client.current().snapshot.models?.find(model => model.id === defender.id)?.wounds).toBe(40);
        await expect.poll(() => client.current().snapshot.lastShot).toBeUndefined();
      }
    } finally {
      author.close();
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Synaptic Imperatives lets both seats choose at the same round opening and restores the prompt on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const models = [{ ...sporeMineProfile, name: 'Neurotyrant', keywords: ['Tyranids', 'Character', 'Synapse'] }];
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [
      { name: 'Neurotyrant', models },
      { name: 'Termagants', models: [{ ...sporeMineProfile, name: 'Termagant', keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [{ name: 'Neurotyrant', models }] }).state;
    roster.models![0].position = { x: 12, y: 12 };
    roster.models![1].position = { x: 16, y: 12 };
    roster.models![2].position = { x: 24, y: 12 };
    const state: Snapshot = { ...roster, round: 1, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
      setup: { sideWinner: 1, defender: 1, ready: [1, 2] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = (page: typeof a) => page.getByRole('dialog', { name: 'Synaptic Imperatives' });
      await prompt(a).getByRole('button', { name: 'Synaptic Augmentation' }).click();
      await expect.poll(() => observer.current().snapshot.nexusImperatives?.[1]?.active).toBe('Synaptic Augmentation');
      for (const mode of ['Surging Vitality', 'Goaded to Slaughter'] as const) {
        await prompt(b).getByRole('button', { name: mode }).click();
        for (const page of [a, b]) {
          await expect(page.locator('.faction-resources').filter({ hasText: mode })).toBeVisible();
          await expect(page.locator('.faction-resources').filter({ hasText: 'Synaptic Augmentation' })).toBeVisible();
          await page.locator('[data-board-model="1-1-0-0"]').click({ modifiers: ['Alt'] });
          const sheet = page.getByRole('region', { name: 'Профиль модели' });
          await expect(sheet.locator('dt').filter({ hasText: /^Inv$/ }).locator('+ dd')).toHaveText('5+');
          await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
        }
        const { version } = observer.current();
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        expect(record.events.find(event => event.version === version)?.after.nexusImperatives?.[2]?.used).toEqual([mode]);
        await observer.send({ type: 'rollback', target: version }, version);
        await expect(prompt(b)).toBeVisible();
        await expect.poll(() => observer.current().snapshot.nexusImperatives?.[2]).toBeUndefined();
      }
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Psychostatic Disruption interrupts Strategic Reserves on both clients and restores the prompt on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [
      { name: 'Neurotyrant', enhancements: ['Psychostatic Disruption'], models: [
        { ...sporeMineProfile, name: 'Neurotyrant', keywords: ['Tyranids', 'Character', 'Synapse'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Reserves', models: [{ ...sporeMineProfile, name: 'Reserves' }] },
    ] }).state;
    const [bearer, reserve] = roster.models!;
    bearer.position = { x: 24, y: 12 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 2, phase: 1,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const defender = await connect(owner.request, baseURL!, code);
    const attacker = await connect(enemy.request, baseURL!, code);
    try {
      const land = (x: number) => ({ type: 'arriveUnit' as const, id: reserve.id,
        placements: [{ id: reserve.id, position: { x, y: 12 }, angle: 0 }] });
      await attacker.send(land(13), attacker.current().version, /Psychostatic Disruption/);
      await b.getByRole('button', { name: 'Reserves · Reserves · 2-0-0-0', exact: true }).click();
      const field = b.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      await field.click({ position: { x: bounds.width * 13 / 60, y: bounds.height * 12 / 44 } });
      await expect(b.getByText(/Psychostatic Disruption · нельзя выставить подкрепление/).first()).toBeVisible();
      await attacker.send(land(3), attacker.current().version);
      const skip = a.getByRole('button', { name: 'Пропустить', exact: true });
      await expect(a.getByRole('button', { name: /D6 · Neurotyrant/ })).toBeVisible();
      await expect(b.getByText('Ожидается решение противника', { exact: true })).toBeVisible();
      await expect(a.locator('[data-board-model="' + reserve.id + '"]')).toHaveCount(0);
      await skip.click();
      await expect(a.locator('[data-board-model="' + reserve.id + '"]')).toBeVisible();
      await expect(b.locator('[data-board-model="' + reserve.id + '"]')).toBeVisible();
      await expect.poll(() => defender.current().snapshot.arrivals?.['2-0']?.method).toBe('reserve');
      const { version } = defender.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.arrivals?.['2-0']?.method).toBe('reserve');
      expect(record.events.find(event => event.version === version - 1)?.after.psychostaticDisruption?.bearers).toEqual([bearer.id]);
      await defender.send({ type: 'rollback', target: version }, version);
      await expect(skip).toBeVisible();
      await expect(b.getByText('Ожидается решение противника', { exact: true })).toBeVisible();
      await expect.poll(() => attacker.current().snapshot.arrivals?.['2-0']).toBeUndefined();
      await a.getByRole('button', { name: /D6 · Neurotyrant/ }).click();
      await expect.poll(() => attacker.current().snapshot.psychostaticDisruptionUses?.[bearer.id]).toBe(true);
      const rolledReplay = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const resolution = rolledReplay.events.find(event => event.version === attacker.current().version)!;
      expect(resolution.label).toMatch(/Psychostatic Disruption .* D6: [1-6]/);
      if (resolution.label.includes('Arrival blocked this turn')) {
        await expect(b.locator('[data-board-model="' + reserve.id + '"]')).toHaveCount(0);
        await attacker.send(land(3), attacker.current().version, /Arrival blocked this turn/);
      } else {
        await expect(b.locator('[data-board-model="' + reserve.id + '"]')).toBeVisible();
      }
    } finally {
      defender.close();
      attacker.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Sanctified Amulet denies a reserve landing and a legal arrival replays and rolls back', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Faith'], roster: [
      { name: 'Canoness', enhancements: ['Sanctified Amulet'], models: [
        { ...sporeMineProfile, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CHARACTER'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Reserve', models: [{ ...sporeMineProfile, name: 'Reserve', rules: ['Deep Strike'] }] },
    ] }).state;
    const [bearer, reserve] = roster.models!;
    bearer.position = { x: 24, y: 12 };
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 2, phase: 1,
      setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [0], passengers: [] },
      } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const defender = await connect(owner.request, baseURL!, code);
    const attacker = await connect(enemy.request, baseURL!, code);
    try {
      await attacker.send({ type: 'arriveUnit', id: reserve.id, placements: [
        { id: reserve.id, position: { x: 13, y: 12 }, angle: 0 },
      ] }, attacker.current().version, /Sanctified Amulet/);
      await b.getByRole('button', { name: 'Reserve · Reserve · 2-0-0-0', exact: true }).click();
      const field = b.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      const point = (x: number) => ({ x: bounds.width * x / 60, y: bounds.height * 12 / 44 });
      await field.click({ position: point(13) });
      await expect(b.getByText(/Sanctified Amulet · нельзя выставить подкрепление/).first()).toBeVisible();
      await field.click({ position: point(7) });
      await b.getByRole('button', { name: 'Подтвердить выход из резерва', exact: true }).click();
      await expect.poll(() => defender.current().snapshot.arrivals?.['2-0']?.method).toBe('reserve');
      await expect(a.locator('[data-board-model="' + reserve.id + '"]')).toBeVisible();
      const { version } = defender.current();
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(event => event.version === version)?.after.arrivals?.['2-0']?.method).toBe('reserve');
      await defender.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => attacker.current().snapshot.arrivals?.['2-0']).toBeUndefined();
    } finally {
      defender.close();
      attacker.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Divine Aspect uses the radial menu, resolves external Battle-shock and restores the prompt on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'], roster: [
      { name: 'Canoness', enhancements: ['Divine Aspect'], models: [
        { ...sporeMineProfile, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', leadership: 7 }] },
    ] }).state;
    const [bearer, target] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    target.position = { x: 18, y: 12 };
    const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 1, phase: 1 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(owner.request, baseURL!, code);
    try {
      await a.locator('[data-board-model="' + bearer.id + '"]').click();
      const radial = a.getByRole('group', { name: 'Действия · Canoness', exact: true });
      await radial.getByRole('button', { name: 'Divine Aspect · Enemy · внешние кубы', exact: true }).click();
      const prompt = b.getByRole('dialog', { name: 'Divine Aspect · Battle-shock', exact: true });
      await prompt.getByRole('button', { name: 'Внешние кубы', exact: true }).click();
      for (const index of [1, 2]) await prompt.getByLabel('Внешний D6 ' + index).selectOption('1');
      await prompt.getByRole('button', { name: 'Записать бросок' }).click();
      await expect.poll(() => observer.current().snapshot.miracleDice?.[1]?.length).toBe(1);
      const { snapshot, version } = observer.current();
      const value = snapshot.miracleDice![1]![0].value;
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Miracle Dice' }))
        .toContainText('Miracle Dice ' + value);
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      const event = record.events.find(entry => entry.version === version);
      expect(event?.after.miracleDice?.[1]).toEqual(snapshot.miracleDice?.[1]);
      expect(event?.after.models?.find(model => model.id === target.id)?.battleShocked).toBe(true);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      await expect.poll(() => observer.current().snapshot.miracleDice?.[1]).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Hymns of Battle displays the exempt enhancement count and replays the improved Battle-shock result', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctified Orators'], roster: [
      { name: 'Canoness', enhancements: ['Hagiomnifex (Upgrade)'], models: [{ ...sporeMineProfile, name: 'Canoness',
        leadership: 7, wounds: 4, keywords: ['ADEPTA SORORITAS', 'CHARACTER'] }] },
    ] }).state;
    const [bearer] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    bearer.wounds = 1;
    const state: Snapshot = { ...roster, firstPlayer: 1, miracleDice: { 1: [{ id: 1, value: 3 }] }, miracleSerial: 1 };
    state.commandBattleShockStep = movementPhaseKey(state);
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(owner.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Проверка Battle-shock', exact: true });
      await expect(prompt).toContainText('Ld 6+');
      await expect(b.getByRole('button', { name: 'Оппонент', exact: true })).toBeVisible();
      await observer.send({ type: 'rollBattleShock', id: bearer.id, dice: [3, 3] }, observer.current().version);
      await expect.poll(() => observer.current().snapshot.battleShockResults?.at(-1)?.passed).toBe(true);
      const { version } = observer.current();
      for (const [page, label] of [[a, 'Я'], [b, 'Оппонент']] as const) {
        const result = page.getByRole('dialog', { name: 'Результат Battle-shock' });
        await expect(result).toContainText('Ld 6+');
        await result.getByRole('button', { name: 'Продолжить' }).click();
        const trigger = page.getByRole('button', { name: label, exact: true });
        await trigger.click();
        const panel = page.getByRole('complementary', { name: 'Ростер · ' + label });
        await expect(panel).toContainText('Улучшения в лимите армии · 0');
        await expect(panel).toContainText('Hagiomnifex');
        await trigger.click();
      }
      const record = replay.parse(await (await owner.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.after.battleShockResults?.at(-1))
        .toMatchObject({ leadership: 6, passed: true, dice: [3, 3] });
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      await expect.poll(() => observer.current().snapshot.battleShockResults).toBeUndefined();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Hagiomnifex opens a choice and replays the selected hymn on both clients', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctified Orators'], roster: [
      { name: 'Canoness', enhancements: ['Hagiomnifex (Upgrade)'], models: [{ ...sporeMineProfile, name: 'Canoness',
        keywords: ['ADEPTA SORORITAS', 'CHARACTER'] }] },
    ] }).state;
    roster.models![0].position = { x: 12, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: 1 };
    state.phaseOpening = movementPhaseKey(state);
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      const prompt = a.getByRole('dialog', { name: 'Hagiomnifex · Canoness' });
      await expect(prompt.getByRole('button', { name: 'Rite of Revelation' })).toBeVisible();
      await expect(prompt.getByRole('button', { name: 'Sermon of Intolerance' })).toBeVisible();
      await expect(prompt.getByRole('button', { name: 'Psalm of Righteous Smiting' })).toBeVisible();
      await expect(prompt.getByRole('button', { name: 'Chorus of Repudiation' })).toBeVisible();
      const mode = 'Catechism of Raging Fervour';
      await prompt.getByRole('button', { name: mode }).click();
      await expect.poll(() => observer.current().snapshot.hagiomnifex?.['1-0']?.mode).toBe(mode);
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Hagiomnifex' })).toContainText(mode);
      const { snapshot, version } = observer.current();
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.after.hagiomnifex).toEqual(snapshot.hagiomnifex);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect(prompt).toBeVisible();
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Hagiomnifex' })).toHaveCount(0);
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

test('Sacred Rites lets the Triptych bearer substitute two saves and restores the second die on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
  const owner = await browser.newContext({ baseURL });
  const enemy = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const first = await (await owner.request.post('/api/create')).json();
    const { code } = first;
    const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
    const rule = 'Triptych of the Macharian Crusade';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'], roster: [
      { name: 'Canoness', enhancements: [rule], models: [
        { ...sporeMineProfile, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], rules: ['Acts of Faith'] },
      ] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy' }] },
    ] }).state;
    const [bearer, target] = roster.models!;
    bearer.position = { x: 12, y: 12 };
    target.position = { x: 18, y: 12 };
    const state: Snapshot = { ...roster, round: 1, active: 2, firstPlayer: 2, phase: 2,
      miracleDice: { 1: [{ id: 1, value: 1 }, { id: 2, value: 2 }, { id: 3, value: 3 }] }, miracleSerial: 3 };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
    await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
    await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
    const a = await owner.newPage();
    const b = await enemy.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const observer = await connect(enemy.request, baseURL!, code);
    try {
      await observer.send({ type: 'declareManualAttack', id: target.id, targets: ['1-0'] }, observer.current().version);
      await a.getByText('Прочие настройки', { exact: true }).click();
      for (const value of [1, 2]) {
        await a.getByRole('button', { name: 'Canoness · ' + rule + ' · Miracle Die ' + value, exact: true }).click();
        await expect.poll(() => observer.current().snapshot.manualAttack?.miracles?.length).toBe(value);
      }
      const { version, snapshot } = observer.current();
      expect(snapshot.manualAttack?.miracles?.map(entry => entry.automaticSave)).toEqual([true, true]);
      await expect(a.getByRole('button', { name: 'Canoness · ' + rule + ' · Miracle Die 3', exact: true })).toHaveCount(0);
      for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Miracle Dice' })).toContainText('Miracle Dice 3');
      const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
      expect(record.events.find(entry => entry.version === version)?.after.manualAttack?.miracles).toEqual(snapshot.manualAttack?.miracles);
      await observer.send({ type: 'rollback', target: version }, version);
      await expect.poll(() => observer.current().snapshot.miracleDice?.[1]?.map(die => die.value)).toEqual([2, 3]);
      await expect(a.getByRole('button', { name: 'Canoness · ' + rule + ' · Miracle Die 2', exact: true })).toBeVisible();
    } finally {
      observer.close();
    }
  } finally {
    await Promise.all([owner.close(), enemy.close(), pool.end()]);
  }
});

for (const rule of ['Litanies of Faith', 'Blade of Saint Ellynor'] as const) {
  test('Army of Faith resolves ' + rule + ' on both clients and rolls back', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const enemy = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const blade = rule === 'Blade of Saint Ellynor';
      const weapon = { name: 'Sword', range: null, attacks: 12, hit: 2, strength: 7, ap: -2, damage: 1, count: 1, keywords: [] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'], roster: [
        { name: 'Canoness', enhancements: [rule], models: [
          { ...sporeMineProfile, name: 'Canoness', leadership: 7,
            keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], rules: ['Acts of Faith'], weapons: [weapon] },
        ] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...sporeMineProfile, count: 2, name: 'Enemy', save: 7, toughness: 4, wounds: 1 }] },
      ] }).state;
      const [bearer, target, secondTarget] = roster.models!;
      bearer.position = { x: 12, y: 12 };
      target.position = { x: blade ? 13 : 20, y: 12 };
      secondTarget.position = { x: blade ? 13 : 20, y: 13 };
      const active = blade ? 1 : 2;
      const state: Snapshot = { ...roster, round: 1, active, firstPlayer: active, phase: 4,
        setup: { sideWinner: 1, defender: 2, ready: [1, 2] } };
      if (blade) state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      else state.pending = { type: 'transition', approvals: [2], reaction: null };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        if (blade) {
          for (const page of [a, b]) {
            await page.locator('[data-board-model="' + bearer.id + '"]').click({ modifiers: ['Alt'] });
            const sheet = page.getByRole('region', { name: 'Профиль модели' });
            await expect(sheet.getByText('Precision', { exact: true })).toBeVisible();
            await expect(sheet.locator('dt').filter({ hasText: /^S$/ }).locator('+ dd')).toHaveText('8');
            await expect(sheet.locator('dt').filter({ hasText: /^AP$/ }).locator('+ dd')).toHaveText('-3');
            await sheet.getByRole('button', { name: 'Закрыть профиль' }).click();
          }
          await author.send({ type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: target.id, weapon: 0 }, author.current().version);
          await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
          await observer.send({ type: 'approve' }, observer.current().version);
          await expect.poll(() => observer.current().snapshot.attackRollWindow?.casualtyTargets?.[0]).toBe(target.id);
          await observer.send({ type: 'resolveAttackRoll', choice: { casualtyTarget: target.id } }, observer.current().version);
          await expect.poll(() => observer.current().snapshot.lastShot?.destroyed?.length).toBe(2);
        } else {
          await author.send({ type: 'approve' }, author.current().version);
          await expect.poll(() => observer.current().snapshot.phase).toBe(0);
        }
        const { snapshot, version } = observer.current();
        const dice = snapshot.miracleDice?.[1] ?? [];
        const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
        const event = record.events.find(entry => entry.version === version);
        expect(event?.label).toContain(rule);
        expect(event?.after.miracleDice?.[1]).toEqual(dice);
        if (blade) expect(dice).toHaveLength(1);
        else {
          const result = /Litanies of Faith · Canoness · (\d+)\/7\+/.exec(event?.label ?? '');
          expect(result).not.toBeNull();
          expect(dice).toHaveLength(Number(result![1]) >= 7 ? 2 : 1);
        }
        for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: 'Miracle Dice' }))
          .toContainText(dice.map(die => die.value).join(' · '));
        await observer.send({ type: 'rollback', target: version }, version);
        await expect.poll(() => author.current().snapshot.miracleDice?.[1]).toBeUndefined();
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}

for (const rule of ['Condemnatory Psalms', 'Symphonic Payload', 'Auspex Triangulation Shrines', 'Nightforged Battery'] as const) {
  const auspex = rule === 'Auspex Triangulation Shrines';
  const nightforged = rule === 'Nightforged Battery';
  const detachment = auspex ? 'Stormlance Task Force' : nightforged ? 'Darkflight Pursuit' : 'Chorus of Condemnation';
  test(detachment + ' resolves ' + rule + ' and rolls back', async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_REDEPLOY_TEST !== '1' || !process.env.DATABASE_URL, 'Requires an isolated test database and server');
    const owner = await browser.newContext({ baseURL });
    const enemy = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const first = await (await owner.request.post('/api/create')).json();
      const { code } = first;
      const second = await (await enemy.request.post('/api/join', { data: { code } })).json();
      const psalms = rule === 'Condemnatory Psalms';
      const detects = psalms || auspex;
      const name = psalms ? 'Seraphim' : auspex ? 'Storm Speeder' : nightforged ? 'Landspeeder Vengeance' : 'Exorcist';
      const weapon = { name: 'Launcher', range: 36, attacks: detects ? '2D6' as const : '7D6' as const, hit: 3,
        strength: 9, ap: -1, damage: 1, count: 1, keywords: nightforged ? ['Hazardous'] : [] };
      const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
        { name, enhancements: psalms ? [] : [rule + ' (Upgrade)'], models: [
          { ...sporeMineProfile, name, keywords: psalms ? ['ADEPTA SORORITAS', 'INFANTRY', 'FLY'] :
            auspex ? ['ADEPTUS ASTARTES', 'VEHICLE', 'SPEEDER'] : nightforged ?
              ['ADEPTUS ASTARTES', 'DARK ANGELS', 'VEHICLE', 'RAVENWING', 'FLY'] :
              ['ADEPTA SORORITAS', 'VEHICLE', 'EXORCIST'], weapons: [weapon] },
        ] },
        { name: 'Distant shooter', models: [
          { ...sporeMineProfile, name: 'Distant shooter', keywords: ['ADEPTA SORORITAS', 'INFANTRY'], weapons: [weapon] },
        ] },
      ] }).state;
      const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
        { name: 'Enemy', models: [{ ...sporeMineProfile, name: 'Enemy', keywords: ['INFANTRY'], toughness: 5, wounds: 50 }] },
      ] }).state;
      const [bearer, shooter, target] = roster.models!;
      bearer.position = { x: 13, y: 25 };
      shooter.position = { x: 6, y: 23 };
      target.position = { x: 23, y: 25 };
      const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 2, phaseOpening: auspex ? '2:1:2' : undefined };
      if (detects) {
        const area = [{ x: 22, y: 22 }, { x: 28, y: 22 }, { x: 28, y: 29 }, { x: 22, y: 29 }];
        state.layout = layout.parse({ id: 'condemned', name: 'Detection test', objectives: [],
          terrainAreas: [area], terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 2 }] });
      }
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      await owner.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), first);
      await enemy.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), second);
      const a = await owner.newPage();
      const b = await enemy.newPage();
      await Promise.all([a.goto('/'), b.goto('/')]);
      const author = await connect(owner.request, baseURL!, code);
      const observer = await connect(enemy.request, baseURL!, code);
      try {
        const shot = { type: 'proposeShot', attacker: detects ? shooter.id : bearer.id, target: target.id, weapon: 0 } as const;
        if (detects) {
          if (psalms) await author.send(shot, author.current().version, /Hidden/);
          const marked = (snapshot: Snapshot | undefined) => auspex ? Object.values(snapshot?.timedEnemyMarks ?? {})
            .find(mark => mark.rule === rule)?.target : snapshot?.condemnedUnits?.[0];
          const display = auspex ? 'Spotted' : 'Condemned';
          await a.locator('[data-board-model="' + bearer.id + '"]').click();
          await a.getByRole('button', { name: rule + ' · Enemy', exact: true }).click();
          await expect.poll(() => marked(observer.current().snapshot)).toBe('2-0');
          for (const page of [a, b]) await expect(page.locator('.faction-resources').filter({ hasText: display })).toContainText('Enemy');
          const { version } = observer.current();
          const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
          expect(marked(record.events.find(entry => entry.version === version)?.after)).toBe('2-0');
          await author.send(shot, version);
          await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
          await observer.send({ type: 'rollback', target: version }, observer.current().version);
          await expect.poll(() => marked(observer.current().snapshot)).toBeUndefined();
          await expect(b.locator('.faction-resources').filter({ hasText: display })).toHaveCount(0);
        } else {
          await author.send(shot, author.current().version);
          await expect.poll(() => observer.current().snapshot.pending?.type).toBe('shot');
          await observer.send({ type: 'approve' }, observer.current().version);
          const prompt = a.getByRole('dialog', { name: rule, exact: true });
          await prompt.getByRole('button', { name: 'Перебросить Attacks' }).click();
          if (nightforged) {
            await a.getByRole('dialog', { name: 'Hazardous', exact: true }).getByRole('button', { name: /Nightforged Battery/ }).click();
          }
          await expect.poll(() => observer.current().snapshot.lastShot?.dicePools?.[0]?.attackDice?.[0]?.rerolls.length).toBe(7);
          const { snapshot, version } = observer.current();
          const attack = snapshot.lastShot!.dicePools![0];
          expect(attack.attackDice?.[0]?.rerolls.map(die => die.source)).toEqual(Array(7).fill(rule));
          for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Результат атаки' })).toBeVisible();
          const record = replay.parse(await (await enemy.request.get('/api/rooms/' + code + '/replay')).json());
          expect(record.events.find(entry => entry.version === version)?.after.lastShot?.dicePools?.[0]?.attackDice).toEqual(attack.attackDice);
          await observer.send({ type: 'rollback', target: version }, version);
          await expect(nightforged ? a.getByRole('dialog', { name: 'Hazardous', exact: true }) : prompt).toBeVisible();
          await expect.poll(() => observer.current().snapshot.lastShot).toBeUndefined();
        }
      } finally {
        author.close();
        observer.close();
      }
    } finally {
      await Promise.all([owner.close(), enemy.close(), pool.end()]);
    }
  });
}
