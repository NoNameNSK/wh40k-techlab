import { expect, test } from '@playwright/test';
import { replay } from '@techlab/protocol';
import { readFile } from 'node:fs/promises';
import { connect } from './room-client';

test('оба подтверждения фазы принимаются с одной версии комнаты', async ({ playwright, baseURL }) => {
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  const { code } = await (await first.post('/api/create')).json();
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const a = await connect(first, baseURL!, code);
  const b = await connect(second, baseURL!, code);
  try {
    const version = a.current().version;
    await a.send({ type: 'request' }, version);
    await expect.poll(() => b.current().version).toBe(version + 1);
    await Promise.all([a.send({ type: 'approve' }, version + 1), b.send({ type: 'approve' }, version + 1)]);
    await expect.poll(() => a.current().version).toBe(version + 3);
    await expect.poll(() => b.current().version).toBe(version + 3);
    expect(a.current().snapshot.pending).toBeNull();
    expect(a.current().events.filter(event => event.label.startsWith('Переход подтверждён обоими'))).toHaveLength(1);
  } finally {
    a.close();
    b.close();
    await Promise.all([first.dispose(), second.dispose()]);
  }
});

test('отставшая команда подготовки принимается только для того же шага второго игрока', async ({ playwright, baseURL }) => {
  test.skip(process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужен пак Armageddon со скрытым выбором');
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  const { code } = await (await first.post('/api/create')).json();
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const a = await connect(first, baseURL!, code);
  const b = await connect(second, baseURL!, code);
  try {
    const revision = a.current().version;
    const choice = { type: 'chooseDisposition' as const, disposition: 'Take and Hold' };
    await a.send(choice, revision);
    await expect.poll(() => b.current().version).toBe(revision + 1);
    expect(b.current().snapshot.missions?.dispositions).toBeUndefined();
    expect(b.current().snapshot.missions?.privateDispositions).toBeUndefined();
    await a.send(choice, revision, /Состояние изменилось/);
    await b.send({ type: 'chooseMissions', choice: {
      disposition: 'Take and Hold', mode: 'tactical', fixed: [],
    } }, revision, /Состояние изменилось/);
    await b.send({ ...choice, disposition: 'Reconnaissance' }, revision);
    await expect.poll(() => a.current().snapshot.missions?.dispositions)
      .toEqual({ 1: 'Take and Hold', 2: 'Reconnaissance' });
  } finally {
    a.close();
    b.close();
    await Promise.all([first.dispose(), second.dispose()]);
  }
});

test('реакция, переподключение, повтор команды и самостоятельный откат', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const a = await first.newPage();
  const b = await second.newPage();
  await a.goto('/');
  await a.getByRole('button', { name: 'Играть против человека' }).click();
  const heading = a.getByRole('heading', { name: /^Комната [A-F0-9]{10}$/ });
  await expect(heading).toBeVisible();
  const code = (await heading.innerText()).split(' ')[1];
  const invitation = await a.getByLabel('Ссылка для второго игрока').inputValue();
  await b.goto(invitation);
  await expect(b.getByLabel('Код комнаты')).toHaveValue(code);
  await b.getByRole('button', { name: 'Присоединиться' }).click();
  await expect(b.locator('.room-connection')).toHaveText('На связи');
  expect(await b.evaluate(()=>JSON.parse(localStorage.getItem('techlab-session')!).seat)).toBe(2);

  const starter = await connect(first.request, baseURL!, code);
  await starter.send({ type: 'request' }, starter.current().version);
  starter.close();
  const phaseDialog = a.getByRole('dialog', { name: 'Завершение фазы' });
  await expect(phaseDialog).toBeVisible();
  await expect(b.getByRole('dialog', { name: 'Завершение фазы' })).toBeVisible();
  await phaseDialog.getByRole('button', { name: 'Свернуть' }).click();
  await expect(phaseDialog).toHaveCount(0);
  await a.getByRole('button', { name: 'Открыть подтверждение' }).click();
  await expect(phaseDialog).toBeVisible();
  await a.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await b.getByRole('button', { name: 'У меня реакция' }).click();
  await expect(a.getByText('Реакция · Оппонент')).toBeVisible();
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await b.reload();
  await expect(b.getByText('Реакция · Я')).toBeVisible();
  await expect(b.getByText('Подтверждения 0/2')).toBeVisible();
  await b.getByText('Личная ссылка восстановления').click();
  const recoveryLink = await b.getByLabel('Личная ссылка', { exact: true }).inputValue();
  await second.clearCookies();
  await b.goto(recoveryLink);
  await b.getByRole('button', { name: 'Восстановить место' }).click();
  await expect(b.locator('.room-connection')).toHaveText('На связи');
  expect(await b.evaluate(()=>JSON.parse(localStorage.getItem('techlab-session')!).seat)).toBe(2);
  await expect(b.getByText('Реакция · Я')).toBeVisible();
  await b.getByRole('button', { name: 'Завершить реакцию' }).click();
  await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await expect(a.getByText('Подтверждения 1/2')).toBeVisible();

  const acknowledgements = await a.evaluate(async roomCode => {
    const socket = new WebSocket('ws://' + location.host + '/api/rooms/' + roomCode + '/live');
    return new Promise<boolean[]>((resolve, reject) => {
      const replies: boolean[] = [];
      let sent = false;
      socket.onerror = reject;
      socket.onmessage = entry => {
        const message = JSON.parse(entry.data);
        if (message.type === 'error') { socket.close(); reject(new Error(message.error)); }
        if (message.type === 'state' && !sent) {
          sent = true;
          const action = JSON.stringify({ id: crypto.randomUUID(), version: message.room.version, action: { type: 'approve' } });
          socket.send(action);
          socket.send(action);
        }
        if (message.type === 'ack') {
          replies.push(message.duplicate);
          if (replies.length === 2) { socket.close(); resolve(replies); }
        }
      };
    });
  }, code);
  expect(acknowledgements.sort()).toEqual([false, true]);
  await expect(b.getByText(/Переход подтверждён обоими/)).toHaveCount(1);
  await expect(a.getByText(/Переход подтверждён обоими/)).toHaveCount(1);

  for (const page of [a,b]) {
    const setup = page.getByRole('dialog',{name:'Загрузите свой ростер'});
    if(await setup.isVisible()) await setup.getByRole('button',{name:'Свернуть'}).click();
  }
  await expect(a.getByLabel('События партии')).toBeHidden();
  await a.getByText('Журнал партии', { exact: true }).click();
  await b.getByText('Журнал партии', { exact: true }).click();
  await a.getByRole('button', { name: 'Откатить до №2', exact: true }).click();
  await expect(b.getByText(/Игрок 1 · откат к событию 2/)).toBeVisible();

  const downloaded = a.waitForEvent('download');
  await a.getByRole('link', { name: 'Скачать повтор' }).click();
  const file = await (await downloaded).path();
  expect(file).toBeTruthy();
  const data = replay.parse(JSON.parse(await readFile(file!, 'utf8')));
  expect(data.events.at(-1)?.label).toContain('Игрок 1 · откат');
  expect(data.events.filter(event => event.voided).length).toBeGreaterThan(1);
  await b.getByLabel('Открыть файл повтора').setInputFiles({
    name: 'replay.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  for (const _event of data.events) await b.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect(b.locator('.replay-event')).toContainText('Игрок 1 · откат к событию 2');
  await expect(b.locator('.replay-controls')).toContainText('Раунд 1 · Подготовка');
  await Promise.all([first.close(), second.close()]);
});
