import { test, expect } from '@playwright/test';

interface CarItem {
  id: number;
  vin: string;
  production_year: number;
  mileage_km: number;
  price_pln: string | number;
  status: string;
  image_object_key: string | null;
  image_url: string | null;
}

interface CarsResponse {
  count: number;
  data: CarItem[];
}

test.describe('Kontrakt REST API Komisu', () => {
  test('GET /api/cars zwraca listę samochodów zgodną z kontraktem', async ({ request }) => {
    const response = await request.get('/api/cars');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');

    const body = (await response.json()) as CarsResponse;
    expect(typeof body.count).toBe('number');
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.count).toBe(body.data.length);

    if (body.data.length > 0) {
      const car = body.data[0];
      expect(typeof car.id).toBe('number');
      expect(typeof car.vin).toBe('string');
      expect(typeof car.production_year).toBe('number');
      expect(typeof car.mileage_km).toBe('number');
      expect(['string', 'number']).toContain(typeof car.price_pln);
      expect(typeof car.status).toBe('string');

      if (car.image_object_key === null) {
        expect(car.image_url).toBeNull();
      } else if (car.image_url !== null) {
        expect(car.image_url.startsWith('https://')).toBe(true);
      }
    }
  });

  test('/api/db-check potwierdza połączenie z Neonem', async ({ request }) => {
    const response = await request.get('/api/db-check');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ connected: true });
    expect(typeof body.database).toBe('string');
  });

  test('/api/nie-istnieje zwracamy 404 i JSON', async ({ request }) => {
    const response = await request.get('/api/nie-istnieje');
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('application/json');
    const body: unknown = await response.json();
    expect(body).toEqual({ error: 'Nie znaleziono zasobu.' });
  });

  test('/api/cars zwraca 405 Method Not Allowed', async ({ request }) => {
    const response = await request.post('/api/cars');
    expect(response.status()).toBe(405);
    expect(response.headers()['content-type']).toContain('application/json');
    const body: unknown = await response.json();
    expect(body).toEqual({ error: 'Użyj GET /api/cars.' });
  });
});
