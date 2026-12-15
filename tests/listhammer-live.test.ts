import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listhammerRows, randomRecentListhammerRoster } from '../apps/server/listhammer.ts';

const entry = {
  listUid: 'sample', eventUid: 'event', faction: "T'au Empire", detachment: 'Kroot Hunting Pack',
  disposition: 'Take and Hold', startDate: '2026-12-10', listText: 'sample export',
};

test('live lists use the 40k JSON endpoint and skip partial exports', async t => {
  const urls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    urls.push(url);
    return Response.json({ result: [null, { ...entry, listText: null }, { ...entry, playerName: 'unused' }] });
  });
  assert.deepEqual(await listhammerRows(entry.faction, true), [entry]);
  assert.equal(urls[0].origin + urls[0].pathname, 'https://listhammer.info/api/recentLists');
  assert.deepEqual(Object.fromEntries(urls[0].searchParams), {
    page: '0', gameType: '40k', faction: entry.faction, includeRtt: 'true',
  });
  await listhammerRows();
  assert.deepEqual(Object.fromEntries(urls[1].searchParams), { page: '0', gameType: '40k' });
});

test('each matchup contacts Listhammer again and never reuses previous pages on outage', async t => {
  let online = true;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    calls++;
    assert.ok(options.signal);
    return online ? Response.json({ result: [] }) : new Response(null, { status: 503 });
  });
  const excluded = ['Tyranids', 'Necrons'];
  const search = () => randomRecentListhammerRoster(new Date('2026-12-15'), [], undefined, excluded);
  assert.equal(await search(), undefined);
  online = false;
  calls = 0;
  await assert.rejects(search(), /Listhammer HTTP 503/);
  assert.equal(calls, 8);
});

test('a malformed response is not treated as an empty catalogue', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'unavailable' }));
  await assert.rejects(listhammerRows());
});
