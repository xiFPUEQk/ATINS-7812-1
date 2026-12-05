import { test, expect } from '@playwright/test';

test('Komis: backend jest dostępny', async ({ request }) => {
  const response = await request.get('/health');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/json');

  const body: unknown = await response.json();
  expect(body).toMatchObject({ status: 'ok' });
});
