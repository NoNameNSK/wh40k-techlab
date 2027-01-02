import { test,expect } from '@playwright/test';

test('ordinary two-player service does not expose the separate practice listener',async({page,request})=>{
  test.skip(process.env.TECHLAB_PRACTICE_NETWORK_BROWSER!=='1','Requires isolated ordinary Fastify and PostgreSQL listener');
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Играть против человека'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Сетевая партия'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Тренировка против ИИ'})).toHaveCount(0);
  expect((await request.get('/api/practice/config')).status()).toBe(404);
  expect((await request.post('/api/practice/create',{data:{}})).status()).toBe(404);
  expect((await request.post('/api/practice/models/active',{data:{version:'baseline-v1'}})).status()).toBe(404);
  const ordinary=await request.post('/api/create',{data:{}});
  expect(ordinary.ok()).toBeTruthy();
  const session=await ordinary.json();expect(session.seat).toBe(1);
  expect(ordinary.headers()['set-cookie']).toContain('techlab_'+session.code+'=');
  expect(ordinary.headers()['set-cookie']).not.toContain('techlab_practice_');
});
