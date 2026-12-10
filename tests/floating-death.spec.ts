import { expect, test } from '@playwright/test';
import pg from 'pg';
import { initial, replay, sporeMineProfile, sporeMineTokens, type Snapshot } from '@techlab/protocol';
import { connect } from './room-client';

for (const unit of ['Spore Mines', 'Mucolid Spores']) {
  test(`${unit} Floating Death synchronizes both players, appears in replay and can be undone`, async ({ browser, baseURL }) => {
    test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
    const first = await browser.newContext({ baseURL });
    const second = await browser.newContext({ baseURL });
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const firstSeat = await (await first.request.post('/api/create')).json();
      const { code } = firstSeat;
      const join = await second.request.post('/api/join', { data: { code } });
      expect(join.ok()).toBeTruthy();
      const secondSeat = await join.json();
      const mineWounds = unit === 'Spore Mines' ? 1 : 3;
      const [mine, enemy] = [{ ...sporeMineTokens(initial, 1, [{ x: 8, y: 8 }])[0], unit, wounds: mineWounds, maxWounds: mineWounds },
        { ...sporeMineTokens(initial, 2, [{ x: 14, y: 8 }])[0], id: '2-0-0-0', unit: 'Test target', movement: 6, wounds: 5, maxWounds: 5 }];
      const seeded: Snapshot = { ...initial, phase: 1, firstPlayer: 2, active: 2, models: [mine, enemy],
        spawnedProfiles: { [mine.id.split('-').slice(0, 2).join('-')]: sporeMineProfile } };
      await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);

      const a = await first.newPage();
      const b = await second.newPage();
      await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
      await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
      await Promise.all([a.goto('/'), b.goto('/')]);
      await expect(a.getByRole('heading', { name: 'Комната ' + code })).toBeVisible();
      await expect(b.getByRole('heading', { name: 'Комната ' + code })).toBeVisible();
      const live = await connect(second.request, baseURL!, code);
      try {
        await live.send({ type: 'placeModel', id: enemy.id, position: { x: 11.5, y: 8 } }, live.current().version);
        await expect(b.getByText('Владелец мины выбирает цель')).toBeVisible();
        await live.send({ type: 'resolveFloatingDeath', mine: mine.id, target: '2-0' }, live.current().version, /владелец/);
        await a.getByRole('button', { name: 'Test target · 2-0' }).click();
        await expect.poll(() => live.current().snapshot.models?.find(model => model.id === mine.id)?.wounds).toBe(0);
        await expect.poll(() => live.current().events.at(-1)?.label).toContain('Floating Death');
        const detonation = live.current().version;
        const recorded = replay.parse(await (await first.request.get(`/api/rooms/${code}/replay`)).json());
        expect(recorded.events.find(event => event.version === detonation)?.after.models?.[0].wounds).toBe(0);
        await live.send({ type: 'rollback', target: detonation }, detonation);
        await expect.poll(() => live.current().snapshot.models?.[0].wounds).toBe(mineWounds);
        await expect.poll(() => live.current().snapshot.models?.[1].wounds).toBe(5);
        await a.getByRole('button', { name: 'Test target · 2-0' }).click();
        await expect.poll(() => live.current().snapshot.models?.[0].wounds).toBe(0);
      } finally {
        live.close();
      }
    } finally {
      await Promise.all([first.close(), second.close(), pool.end()]);
    }
  });
}

test('Deadly Demise blocks the other player and restores the pending roll on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const firstSeat = await (await first.request.post('/api/create')).json();
    const { code } = firstSeat;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const secondSeat = await join.json();
    const source = { ...sporeMineTokens(initial, 1, [{ x: 8, y: 8 }])[0], unit: 'Biovores', name: 'Biovore' };
    const enemy = { ...sporeMineTokens(initial, 2, [{ x: 11, y: 8 }])[0], id: '2-0-0-0', unit: 'Test target' };
    const seeded: Snapshot = { ...initial, firstPlayer: 1, models: [source, enemy],
      spawnedProfiles: { [source.id.split('-').slice(0, 2).join('-')]: { ...sporeMineProfile, rules: ['Deadly Demise 1'] } } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
    await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const owner = await connect(first.request, baseURL!, code);
    const rival = await connect(second.request, baseURL!, code);
    try {
      await owner.send({ type: 'destroyModels', ids: [source.id] }, owner.current().version);
      await expect(b.getByText('Владелец модели бросает D6')).toBeVisible();
      await expect.poll(() => rival.current().snapshot.deadlyDemise?.[0]).toBe(source.id);
      await rival.send({ type: 'resolveDeadlyDemise', id: source.id }, rival.current().version, /владелец/);
      const roll = a.getByRole('button', { name: 'Бросить D6' });
      await roll.click();
      await expect.poll(() => rival.current().events.at(-1)?.label).toMatch(/^Deadly Demise.*D6: [1-6]/);
      const detonation = rival.current().version;
      const recorded = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(recorded.events.find(event => event.version === detonation)?.after.deadlyDemise).toBeUndefined();
      await rival.send({ type: 'rollback', target: detonation }, detonation);
      await expect(roll).toBeVisible();
      await roll.click();
      await expect.poll(() => rival.current().events.at(-1)?.label).toMatch(/^Deadly Demise.*D6: [1-6]/);
    } finally {
      owner.close();
      rival.close();
    }
  } finally {
    await Promise.all([first.close(), second.close(), pool.end()]);
  }
});

test('Indirect Fire shows the spotter in the opponent approval and records the shot', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const firstSeat = await (await first.request.post('/api/create')).json();
    const { code } = firstSeat;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const secondSeat = await join.json();
    const attacker = { ...sporeMineTokens(initial, 1, [{ x: 8, y: 8 }])[0], id: '1-0-0-0', unit: 'Biovores', name: 'Biovore' };
    const target = { ...sporeMineTokens(initial, 2, [{ x: 18, y: 8 }])[0], id: '2-0-0-0', unit: 'Test target' };
    const seeded: Snapshot = { ...initial, firstPlayer: 1, phase: 2, models: [attacker, target], armies: {
      1: [{ name: 'Biovores', models: [{ ...sporeMineProfile, name: 'Biovore', weapons: [{ name: 'Spore Mine launcher',
        count: 1, range: 48, attacks: 'D3', hit: 4, strength: 6, ap: -1, damage: 2,
        keywords: ['Indirect Fire', 'Heavy', 'Blast', 'Devastating Wounds'] }] }] }],
      2: [{ name: 'Test target', models: [sporeMineProfile] }],
    } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
    await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    await a.getByLabel('Оружие модели').selectOption(attacker.id + ':0');
    await a.getByLabel('Непрямая стрельба').check();
    await a.getByLabel('Целевой отряд').selectOption(target.id);
    await a.getByLabel(/Наблюдатель для/).selectOption(attacker.id);
    await a.getByRole('button', { name: 'Предложить стрельбу' }).click();
    const approval = b.getByRole('dialog', { name: 'Непрямая стрельба' });
    await expect(approval.getByText(/наблюдатель 1-0-0-0/)).toBeVisible();
    await approval.getByRole('button', { name: 'Подтвердить', exact: true }).click();
    const live = await connect(second.request, baseURL!, code);
    try {
      await expect.poll(() => live.current().events.at(-1)?.label).toMatch(/^Непрямая стрельба/);
      const event = live.current().version;
      const recorded = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(recorded.events.find(entry => entry.version === event)?.after.lastShot?.weapon).toBe('Spore Mine launcher');
      await live.send({ type: 'rollback', target: event }, event);
      await expect(approval).toBeVisible();
      await approval.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect.poll(() => live.current().events.at(-1)?.label).toMatch(/^Непрямая стрельба/);
    } finally {
      live.close();
    }
  } finally {
    await Promise.all([first.close(), second.close(), pool.end()]);
  }
});

test('Burning Spray synchronizes the chooser, suppression, replay and rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const firstSeat = await (await first.request.post('/api/create')).json();
    const { code } = firstSeat;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const secondSeat = await join.json();
    const target = { ...sporeMineTokens(initial, 2, [{ x: 18, y: 8 }])[0], id: '2-0-0-0', unit: 'Test target' };
    const seeded: Snapshot = { ...initial, firstPlayer: 1, phase: 2, models: [target],
      burningSpray: { player: 1, targets: ['2-0'] } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
    await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    await expect(b.getByText('Владелец Pyrovores выбирает цель')).toBeVisible();
    const live = await connect(second.request, baseURL!, code);
    try {
      await live.send({ type: 'resolveBurningSpray', target: '2-0' }, live.current().version, /Burning Spray/);
      const choose = a.getByRole('button', { name: 'Test target · 2-0' });
      await choose.click();
      await expect.poll(() => live.current().snapshot.coverSuppressed?.['2-0']).toBe(3);
      const event = live.current().version;
      const recorded = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(recorded.events.find(entry => entry.version === event)?.after.coverSuppressed?.['2-0']).toBe(3);
      await live.send({ type: 'rollback', target: event }, event);
      await expect(choose).toBeVisible();
      await choose.click();
      await expect.poll(() => live.current().snapshot.coverSuppressed?.['2-0']).toBe(3);
    } finally {
      live.close();
    }
  } finally {
    await Promise.all([first.close(), second.close(), pool.end()]);
  }
});

test('Fire Overwatch resumes the phase reaction after approval and restores CP on rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const firstSeat = await (await first.request.post('/api/create')).json();
    const { code } = firstSeat;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const secondSeat = await join.json();
    const attacker = { ...sporeMineTokens(initial, 1, [{ x: 8, y: 8 }])[0], id: '1-0-0-0', unit: 'Hive Guard', name: 'Hive Guard' };
    const target = { ...sporeMineTokens(initial, 2, [{ x: 18, y: 8 }])[0], id: '2-0-0-0', unit: 'Test target' };
    const seeded: Snapshot = { ...initial, firstPlayer: 1, phase: 1, active: 2, models: [attacker, target], armies: {
      1: [{ name: 'Hive Guard', models: [{ ...sporeMineProfile, name: 'Hive Guard', rules: ['Defensive Stance'], weapons: [{
        name: 'Impaler cannon', count: 1, range: 36, attacks: 4, hit: 4, strength: 5, ap: -1, damage: 1,
        keywords: ['Indirect Fire', 'Heavy'] }] }] }],
      2: [{ name: 'Test target', models: [sporeMineProfile] }],
    }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, pending: { type: 'transition', approvals: [], reaction: 1 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
    await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    await a.getByLabel('Оружие модели').selectOption(attacker.id + ':0');
    await a.getByLabel('Целевой отряд').selectOption(target.id);
    await a.getByRole('button', { name: 'Предложить Fire Overwatch' }).click();
    const approve = b.getByRole('dialog', { name: 'Fire Overwatch' }).getByRole('button', { name: 'Подтвердить', exact: true });
    await approve.click();
    const live = await connect(second.request, baseURL!, code);
    try {
      await expect.poll(() => live.current().snapshot.scores?.[1]?.cp).toBe(0);
      expect(live.current().snapshot.pending).toMatchObject({ type: 'transition', reaction: 1 });
      const event = live.current().version;
      const recorded = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(recorded.events.find(entry => entry.version === event)?.label).toMatch(/^Fire Overwatch/);
      await live.send({ type: 'rollback', target: event }, event);
      await expect.poll(() => live.current().snapshot.scores?.[1]?.cp).toBe(1);
      await approve.click();
      await expect.poll(() => live.current().snapshot.scores?.[1]?.cp).toBe(0);
    } finally {
      live.close();
    }
  } finally {
    await Promise.all([first.close(), second.close(), pool.end()]);
  }
});

test('Harpy rolls and places Cyst mines on the shared map', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FLOATING_DEATH_TEST !== '1', 'Requires an isolated test database and server');
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const firstSeat = await (await first.request.post('/api/create')).json();
    const { code } = firstSeat;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const secondSeat = await join.json();
    const harpy = { ...sporeMineTokens(initial, 1, [{ x: 14, y: 11 }])[0], id: '1-0-0-0',
      unit: 'Harpy', name: 'Harpy', keywords: ['AIRCRAFT', 'FLY'] };
    const target = { ...sporeMineTokens(initial, 2, [{ x: 30, y: 11 }])[0], id: '2-0-0-0', unit: 'Test target' };
    const seeded: Snapshot = { ...initial, firstPlayer: 1, phase: 4, active: 2, models: [harpy, target], armies: {
      1: [{ name: 'Harpy', models: [{ ...sporeMineProfile, name: 'Harpy', rules: ['Spore Mine Cysts'] }] }],
      2: [{ name: 'Test target', models: [sporeMineProfile] }],
    }, pending: { type: 'transition', approvals: [], reaction: 1 } };
    await pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, seeded]);
    await first.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), firstSeat);
    await second.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), secondSeat);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto('/'), b.goto('/')]);
    const live = await connect(second.request, baseURL!, code);
    try {
      await a.getByRole('button', { name: 'Бросить D3 мин' }).click();
      await expect.poll(() => live.current().snapshot.cystMines?.count).toBeGreaterThan(0);
      const count = live.current().snapshot.cystMines!.count;
      const board = a.getByLabel('Игровое поле');
      const bounds = (await board.boundingBox())!;
      await board.click({ position: { x: bounds.width * 10 / 60, y: bounds.height * 11 / 44 } });
      const place = a.getByRole('button', { name: 'Выставить мины' });
      await place.click();
      await expect.poll(() => live.current().snapshot.models?.filter(model => model.unit === 'Spore Mines').length).toBe(count);
      const event = live.current().version;
      const recorded = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(recorded.events.find(entry => entry.version === event)?.label).toBe(`Spore Mine Cysts · выставлено мин: ${count}`);
      await live.send({ type: 'rollback', target: event }, event);
      await expect(place).toBeVisible();
      await expect.poll(() => live.current().snapshot.cystMines?.count).toBe(count);
      await board.click({ position: { x: bounds.width * 10 / 60, y: bounds.height * 11 / 44 } });
      await place.click();
      await expect.poll(() => live.current().snapshot.models?.filter(model => model.unit === 'Spore Mines').length).toBe(count);
    } finally {
      live.close();
    }
  } finally {
    await Promise.all([first.close(), second.close(), pool.end()]);
  }
});
