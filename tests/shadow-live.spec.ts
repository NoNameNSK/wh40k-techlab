import { expect, test } from '@playwright/test';
import { fitsZone, matchesMissionPair, primaryPair, replay, validateTerrain, type Command, type Roster, type Seat } from '@techlab/protocol';
import { connect } from './room-client';

test('Shadow in the Warp works in a new match and can be replayed after rollback', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_SHADOW_LIVE_TEST !== '1', 'Requires a running test instance');
  const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
  const [first, second] = contexts;
  try {
    const session = await (await first.request.post('/api/create')).json();
    const { code } = session;
    const join = await second.request.post('/api/join', { data: { code } });
    expect(join.ok()).toBeTruthy();
    const otherSession = await join.json();
    const clients = await Promise.all(contexts.map(context => connect(context.request, baseURL!, code)));
    const state = () => clients[0].current().snapshot;
    async function send(seat: Seat, action: Command['action'], error?: RegExp) {
      const version = clients[seat - 1].current().version;
      await clients[seat - 1].send(action, version, error);
      if (!error) await expect.poll(() => Math.min(...clients.map(client => client.current().version))).toBe(version + 1);
    }
    try {
      const roster: Roster = [{ name: 'Neurotyrant', models: [{ name: 'Neurotyrant', count: 1, movement: 6, wounds: 9,
        oc: 3, toughness: 8, save: 4, leadership: 8, footprint: { shape: 'round', diameter: 50 },
        keywords: ['TYRANIDS', 'SYNAPSE'], rules: ['Shadow in the Warp', 'Psychic Terror'] }] }];
      const defender: Roster = [{ name: 'Test Infantry', models: [{ ...roster[0].models[0], name: 'Test Infantry',
        keywords: ['INFANTRY', 'TYRANIDS'], rules: [] }] }];
      await send(1, { type: 'setRoster', roster, detachments: ['Talons of the Norn Queen'] });
      await send(2, { type: 'setRoster', roster: defender, detachments: ['Talons of the Norn Queen'] });
      const { pack } = await (await first.request.get(`/api/rooms/${code}/mission-pack`)).json();
      const choice = { disposition: 'Take and Hold' as const, mode: 'tactical' as const, fixed: [] };
      if (pack?.stagedSelection) {
        for (const seat of [1, 2] as const) await send(seat, { type: 'chooseDisposition', disposition: choice.disposition });
      } else if (pack) {
        for (const seat of [1, 2] as const) await send(seat, { type: 'chooseMissions', choice });
      }
      const layouts = await (await first.request.get(`/api/rooms/${code}/layouts`)).json();
      const layout = layouts.find((entry: { missionPair?: [string, string] }) => matchesMissionPair(entry.missionPair, primaryPair(state().missions)));
      if (layout) await send(1, { type: 'chooseLayout', id: layout.id });
      await send(1, { type: 'rollSides' });
      const winner = state().setup!.sideWinner;
      await send(winner, { type: 'chooseRole', role: 'defender' });
      if (pack?.stagedSelection) for (const seat of [1, 2] as const) await send(seat, { type: 'chooseMissions', choice });
      for (const seat of [1, 2] as const) await send(seat, { type: 'declareFormation', formation: { reserves: [], passengers: [] } });
      for (const seat of [state().setup?.deployment?.next ?? 1, (state().setup?.deployment?.next ?? 1) === 1 ? 2 : 1] as Seat[]) {
        const model = state().models!.find(model => model.owner === seat)!;
        const currentLayout = state().layout;
        const zone = seat === state().setup?.defender ? currentLayout?.zones?.defender : currentLayout?.zones?.attacker;
        const candidates = Array.from({ length: 825 }, (_, index) => ({ x: 2 + 2 * (index % 29), y: 2 + 2 * Math.floor(index / 29) }))
          .filter(point => point.y <= 42);
        const position = zone ? candidates.find(point => fitsZone(model, point, 0, zone) &&
          !validateTerrain(currentLayout!, model, point, 0, []).length) : { x: seat === 1 ? 8 : 20, y: 8 };
        expect(position).toBeDefined();
        await send(seat, { type: 'placeModel', id: model.id, position: position! });
        await send(seat, { type: 'completeDeployment', id: model.id });
      }
      while (state().setup?.redeployment?.next) await send(state().setup!.redeployment!.next!, { type: 'passRedeploy' });
      for (const seat of [1, 2] as const) await send(seat, { type: 'readyForFirstTurn' });
      while (state().preBattle) await send(state().preBattle!.next, { type: 'passPreBattle' });

      await first.addInitScript(value => localStorage.setItem('techlab-session', JSON.stringify(value)), session);
      await second.addInitScript(value => localStorage.setItem('techlab-session', JSON.stringify(value)), otherSession);
      const pages = await Promise.all(contexts.map(context => context.newPage()));
      await Promise.all(pages.map(page => page.goto('/')));
      const shadow = { type: 'unleashShadowInTheWarp' as const };
      await send(2, shadow, /недоступна/);
      const use = pages[0].getByRole('button', { name: 'Shadow in the Warp' });
      await use.click();
      await expect.poll(() => clients[1].current().snapshot.shadowInTheWarpUsed).toEqual([1]);
      const version = clients[1].current().version;
      const logged = replay.parse(await (await second.request.get(`/api/rooms/${code}/replay`)).json());
      expect(logged.events.find(event => event.version === version)?.label).toContain('Shadow in the Warp');
      await send(2, { type: 'rollback', target: version });
      await use.click();
      await expect.poll(() => clients[1].current().snapshot.shadowInTheWarpUsed).toEqual([1]);
    } finally {
      clients.forEach(client => client.close());
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
