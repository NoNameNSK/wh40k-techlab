import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import type { MatchEvent } from '@techlab/protocol';
import { test, expect } from '@playwright/test';
import { connect } from './room-client';

test('Зритель без сессии читает запись, сохраняя место и команды за игроком', async ({
  request,
  playwright,
  baseURL,
}) => {
  const { code, recovery } = await (await request.post('/api/create')).json();
  const guest = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const participant = await connect(request, baseURL!, code);
  try {
    await participant.send(
      {
        type: 'setRoster',
        armyFaction: 'Death Guard',
        roster: [
          {
            name: 'Test',
            models: [
              {
                name: 'Model',
                count: 1,
                movement: 5,
                wounds: 1,
                oc: 1,
                keywords: ['Death Guard'],
                footprint: { shape: 'round', diameter: 32 },
              },
            ],
          },
        ],
      },
      participant.current().version
    );
    const list = await guest.get('/api/replays?faction=Death%20Guard');
    const id = (await list.json()).items[0].id;
    const meta = await guest.get('/api/replays/' + id);
    const frames = await guest.get(
      '/api/replays/' + id + '/frames?start=1&revision=' + (await meta.json()).card.revision
    );
    for (const res of [list, meta, frames]) {
      expect(res.ok()).toBeTruthy();
      const data = await res.text();
      expect(data).not.toContain(code);
      expect(data).not.toContain(recovery);
    }
    expect((await guest.get('/api/rooms/' + code + '/replay')).status()).toBe(401);
    expect((await guest.post('/api/join', { data: { code: id } })).ok()).toBeFalsy();
    expect((await guest.post('/api/replays/' + id, { data: { type: 'request' } })).ok()).toBeFalsy();
    expect(participant.current().seats).toBe(2);
    expect((await guest.storageState()).cookies).toEqual([]);
    expect((await request.get('/api/rooms/' + code + '/replay')).ok()).toBeTruthy();
  } finally {
    participant.close();
    await second.dispose();
    await guest.dispose();
  }
});

import { randomUUID } from 'node:crypto';
import { initial, type ReplayCard } from '@techlab/protocol';
const card: ReplayCard = {
  id: randomUUID(),
  revision: randomUUID(),
  status: 'finished',
  kind: 'human',
  count: 12,
  date: null,
  round: 5,
  active: 2,
  phase: 'Фаза движения',
  mission: 'Supply Drop',
  sides: [
    { faction: 'World Eaters', detachments: ['Berzerker Warband', 'Butchers of Khorne'], vp: 72 },
    { faction: 'Death Guard', detachments: ['Paragons of Putrescence', 'Shamblerot Vectorium'], vp: 58 },
  ],
};
const events = Array.from({ length: 12 }, (_, i) => ({
  version: i + 2,
  label: 'Шаг ' + (i + 1),
  actor: 1,
  voided: i === 2,
  after: { ...initial, firstPlayer: 1, round: i < 4 ? 1 : 2 },
}));

test('Каталог, фильтры, возврат к строке, недоступная запись и инструкция', async ({ page }, info) => {
  let unavailable = true,
    failed = true;
  const rows = Array.from({ length: 12 }, () => ({ ...card, id: randomUUID() }));
  await page.route('**/api/replays**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/api/replays') {
      if (failed) {
        failed = false;
        return route.fulfill({ status: 503 });
      }
      const selected = u.searchParams.get('status');
      return route.fulfill({
        json: {
          items: selected === 'live' ? [] : u.searchParams.has('cursor') ? [card] : rows,
          next: u.searchParams.has('cursor') ? null : 20,
          factions: ['World Eaters', 'Death Guard'],
        },
      });
    }
    if (unavailable) return route.fulfill({ status: 404, json: { error: 'Запись больше недоступна' } });
    return route.fulfill({ json: { initial, card, events } });
  });
  await page.goto('/');
  await expect(page.getByText(/Записи партий открыты/)).toBeVisible();
  await page.getByRole('button', { name: 'Повторы сражений' }).click();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.locator('.archive-card')).toHaveCount(12);
  await page.getByRole('button', { name: 'Инструкция' }).click();
  await expect(page.getByRole('dialog')).toContainText('Повторы сражений');
  await page.keyboard.press('Escape');
  await page.getByLabel('Статус').selectOption('live');
  await expect(page.getByText(/Нет записей по/)).toBeVisible();
  await page.getByText('Сбросить').click();
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('.archive-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Предыдущая страница' }).click();
  await page.getByLabel('Фракция').selectOption('Death Guard');
  await page.getByLabel('Статус').selectOption('finished');
  await page.getByLabel('Дата').selectOption('asc');
  await expect(page.locator('.archive-card').first()).toContainText('Shamblerot Vectorium');
  await page.screenshot({ path: info.outputPath('catalog.png') });
  await page.setViewportSize({ width: 390, height: 840 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('mobile.png') });
  await page.getByRole('link', { name: 'Смотреть' }).last().click();
  await expect(page.getByRole('alert')).toContainText('Запись больше недоступна');
  await page.getByText('К списку').click();
  await expect(page.getByLabel('Фракция')).toHaveValue('Death Guard');
  await expect(page.getByLabel('Дата')).toHaveValue('asc');
  await expect(page.getByRole('link', { name: 'Смотреть' }).last()).toBeInViewport();
  unavailable = false;
  await page.getByRole('link', { name: 'Смотреть' }).last().click();
  await expect(page.getByRole('slider')).toHaveValue('0');
  await page.goBack();
  await expect(page.getByLabel('Статус')).toHaveValue('finished');
});

test('Локальный повтор, скорости, пауза, раунды, клавиши и конец записи', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page
    .getByLabel('Открыть файл повтора')
    .setInputFiles({
      name: 'example.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 1, initial, events })),
    });
  const slider = page.getByRole('slider');
  await expect(slider).toHaveValue('0');
  await page.clock.pauseAt(new Date(Date.now() + 10000));
  for (const n of [1, 2, 5, 10]) {
    await page.getByLabel('Скорость').selectOption(String(n));
    await page.getByRole('button', { name: 'Воспроизвести' }).click();
    await page.clock.runFor(1000 / n - 1);
    await expect(slider).toHaveValue('0');
    await page.clock.runFor(1);
    await expect(slider).toHaveValue('1');
    await page.getByRole('button', { name: 'Пауза' }).click();
    await page.getByRole('button', { name: 'Назад', exact: true }).click();
  }
  await page.getByLabel('Перейти к раунду').selectOption({ label: 'Раунд 2' });
  await expect(slider).toHaveValue('5');
  await page.locator('h1').click();
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveValue('4');
  await page.keyboard.press('Space');
  await page.clock.runFor(100);
  await expect(slider).toHaveValue('5');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Инструкция' }).click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await expect(slider).toHaveValue('5');
  await page.getByText('Журнал событий (12)').click();
  await page.getByText('3. Шаг 3 · отменено').click();
  await expect(slider).toHaveValue('3');
  await slider.press('End');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('11');
  await page.getByRole('button', { name: 'Воспроизвести' }).click();
  await page.clock.runFor(300);
  await expect(slider).toHaveValue('12');
  await expect(page.getByRole('button', { name: 'Воспроизвести' })).toBeVisible();
  await page.getByText('Закрыть повтор').click();
  await expect(page.getByText('Комната партии')).toBeVisible();
});

test('Два игрока, зритель, пересоединение, откат и завершение', async ({ page, request, playwright, baseURL }) => {
  const other = await playwright.request.newContext({ baseURL });
  const { code } = await (await request.post('/api/create')).json();
  await other.post('/api/join', { data: { code } });
  const first = await connect(request, baseURL!, code);
  const second = await connect(other, baseURL!, code);
  const viewers: string[] = [];
  let disconnected = false;
  await page.route('**/api/replays/**', (route) => (disconnected ? route.abort('failed') : route.continue()));
  page.on('request', (r) => {
    if (r.url().includes('/api/rooms/')) viewers.push(r.url());
  });
  try {
    await first.send({ type: 'request' }, 1);
    await page.goto('/#replays');
    const rows = await (await request.get('/api/replays?status=live')).json();
    const id = rows.items.find((c: ReplayCard) => c.kind === 'human' && c.count === 1).id;
    const link = page.locator('a[href*="' + id + '"]');
    await link.click();
    const slider = page.getByRole('slider');
    await expect(slider).toHaveValue('1');
    await first.send({ type: 'approve' }, 2);
    await expect(slider).toHaveValue('2');
    await page.getByRole('button', { name: 'Назад', exact: true }).click();
    await second.send({ type: 'approve' }, 3);
    await expect(slider).toHaveAttribute('max', '3');
    await expect(slider).toHaveValue('1');
    await page.getByText('К текущему ходу').click();
    await expect(slider).toHaveValue('3');
    disconnected = true;
    await expect(page.getByRole('alert')).toContainText('Повторяем');
    await expect(slider).toHaveValue('3');
    await first.send({ type: 'rollback', target: 2 }, 4);
    await first.send({ type: 'endMatch', reason: 'Конец' }, 5);
    await second.send({ type: 'approve' }, 6);
    disconnected = false;
    await page.getByRole('button', { name: 'Повторить' }).click();
    await expect(slider).toHaveValue('6');
    await expect(page.getByRole('heading', { name: 'Матч завершён' })).toBeVisible();
    await expect(page.locator('.replay-log button')).toHaveCount(6);
    await expect(page.locator('.replay-log button').first()).toContainText('отменено');
    expect(viewers).toEqual([]);
    await page.evaluate(() => localStorage.setItem('techlab-session', JSON.stringify({ code: 'A123456789', seat: 1 })));
    await page.reload();
    await expect(slider).toHaveValue('6');
    await slider.press('Home');
    await expect(slider).toHaveValue('0');
    expect(await page.evaluate(() => localStorage.getItem('techlab-session'))).toContain('A123456789');
    expect(viewers).toEqual([]);
  } finally {
    first.close();
    second.close();
    await other.dispose();
  }
});

test('Перемотка не принимает устаревший ответ, остановка завершает опрос', async ({ page }) => {
  let polls = 0,
    slow = false,
    finish!: () => void;
  const delayed = new Promise<void>((resolve) => (finish = resolve));
  await page.route('**/api/replays/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/frames')) {
      const start = Number(u.searchParams.get('start'));
      if (start === 1) {
        slow = true;
        await delayed;
      }
      return route.fulfill({
        json: { revision: card.revision, start, frames: events.slice(start - 1, start + 7).map((e) => e.after) },
      });
    }
    polls++;
    return route.fulfill({ json: { initial, card: { ...card, status: polls > 1 ? 'stopped' : 'live' }, events } });
  });
  await page.goto('/#replay=' + card.id);
  const slider = page.getByRole('slider');
  await expect(slider).toHaveValue('0');
  await page.getByRole('button', { name: 'Далее' }).click();
  await expect.poll(() => slow).toBeTruthy();
  await slider.press('End');
  await expect(slider).toHaveValue('12');
  finish();
  await expect(page.getByRole('heading', { name: 'Матч прерван' })).toBeVisible();
  await expect(slider).toHaveValue('12');
  await page.getByText('К списку').click();
  await expect(page.getByRole('heading', { name: 'Повторы сражений' })).toBeVisible();
  await page.waitForTimeout(2150);
  expect(polls).toBe(2);
});

test('Архив на диске и серверные диапазоны дают одинаковый финал', async ({ page }, info) => {
  const path = process.env.REPLAY_TEST_ARCHIVE;
  test.skip(!path || !process.env.REPLAY_TEST_ID, 'Для проверки нужен индексированный архив');
  test.setTimeout(80000);
  const sizes: number[] = [];
  const pending: Promise<void>[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/frames?'))
      pending.push(
        r.json().then((batch) => {
          sizes.push(batch.frames.length);
        })
      );
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Повторы сражений' }).click();
  const link = page.locator('a[href*="' + process.env.REPLAY_TEST_ID + '"]');
  const more = page.getByRole('button', { name: 'Следующая страница' });
  await expect(page.locator('.archive-card').first()).toBeVisible();
  while (!(await link.count()) && (await more.isVisible())) {
    const previous = await page.locator('.archive-card').first().elementHandle();
    await more.click();
    await previous.waitForElementState('hidden');
    await expect(page.locator('.archive-card').first()).toBeVisible();
  }
  await expect(link).toBeVisible();
  await link.click();
  const slider = page.getByRole('slider');
  await expect(slider).toHaveValue('0');
  expect(sizes.length).toBe(0);
  await slider.press('End');
  await expect.poll(async () => await slider.inputValue()).toBe(await slider.getAttribute('max'));
  await expect(page.locator('.replay-result')).toBeVisible();
  await expect(page.locator('.replay-scoring .score-card').first()).toHaveClass(/side-1/);
  await expect(page.locator('.replay-scoring .score-card').last()).toHaveClass(/side-2/);
  await Promise.all(pending);
  expect(sizes.length).toBe(1);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(8);
  // The local viewer keeps private setup labels and AI annotations. Check both versions explicitly.
  const bytes = await readFile(path!);
  const { events }: { events: MatchEvent[] } = JSON.parse(
    (path!.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8')
  );
  const publicLabels = events.map(({ after, actor, label }) =>
    after.missions?.privateChoices || after.missions?.privateDispositions ||
    after.setup?.privateFormations || after.privateFormationSplits
      ? 'Игрок ' + actor + ' · подготовка к матчу'
      : label.split(' · ИИ: ')[0]
  );
  const compare = async (local: boolean) => {
    const labels = events.map(({ label, voided }, i) =>
      (i + 1) + '. ' + (local ? label : publicLabels[i]) + (voided ? ' · отменено' : '')
    );
    expect(await page.locator('.replay-log button').allTextContents()).toEqual(labels);
    const panels = await Promise.all(
      ['.replay-event', '.replay-scoring', '.replay-formations', '.replay-board-details summary'].map((s) =>
        page.locator(s).allTextContents()
      )
    );
    if (local) {
      events.forEach(({ label }, i) => {
        if (label !== publicLabels[i]) {
          for (const panel of panels.slice(0, 2))
            panel.forEach((text, j) => { panel[j] = text.replaceAll(label, () => publicLabels[i]); });
        }
      });
    }
    return panels;
  };
  const expected = await compare(false);
  await expect(page.locator('.replay-log')).not.toContainText(' · ИИ: ');
  await page.screenshot({ path: info.outputPath('final.png') });
  await page.goto('/');
  await page.getByLabel('Открыть файл повтора').setInputFiles(path!);
  await slider.press('End');
  await expect(page.locator('.replay-result')).toBeVisible();
  expect(await compare(true)).toEqual(expected);
});

test('Прямая ссылка на симулятор сохраняет локальный расчёт', async ({ page }) => {
  const commands: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/rooms/') || req.url().includes('/api/replays')) commands.push(req.url());
  });
  await page.goto('/#simulate');
  await page.getByRole('button', { name: 'Загрузить пример' }).click();
  await page.getByRole('button', { name: 'Запустить' }).click();
  await expect(page.getByText('Средние VP по раундам')).toBeVisible();
  expect(commands).toEqual([]);
});
