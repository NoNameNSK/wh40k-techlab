import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { ArmyReference } from '@techlab/protocol';

export async function mockRoomSettings(page: Page, code: string) {
  const reference: ArmyReference = {
    core: [], profiles: [], factions: [], unmatchedDetachments: [], coreUnavailable: false, factionUnavailable: false,
  };
  await page.route('**/api/rooms/' + code + '/**', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/layouts')) return route.fulfill({ path: 'tests/fixtures/layouts.json' });
    if (pathname.endsWith('/mission-pack')) {
      return route.fulfill({ json: { pack: JSON.parse(readFileSync('tests/fixtures/missions.json', 'utf8')) } });
    }
    if (pathname.includes('/army-reference/')) return route.fulfill({ json: reference });
    return route.fulfill({ status: 404, json: {} });
  });
}
