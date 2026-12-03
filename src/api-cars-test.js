const BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000';

/**
 * @param {string | null} rawUrl
 */
function redactPresignedUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}?X-Amz-Signature=[REDACTED]`;
  } catch {
    return '[REDACTED_URL]';
  }
}

async function runTests() {
  console.log(`[Start] Test REST API: ${BASE_URL}\n`);
  const healthRes = await fetch(`${BASE_URL}/health`);
  if (healthRes.status !== 200) {
    throw new Error(`GET /health: oczekiwano 200, otrzymano ${healthRes.status}`);
  }
  const healthBody = await healthRes.json();
  if (!healthBody || healthBody.status !== 'ok') {
    throw new Error('GET /health: niepoprawna odpowiedź JSON (brak status: "ok")');
  }
  console.log(`[Sukces] GET /health HTTP ${healthRes.status} (${JSON.stringify(healthBody)})`);

  const res = await fetch(`${BASE_URL}/api/cars`);
  const contentType = res.headers.get('content-type') || '';

  if (res.status !== 200) {
    throw new Error(`Oczekiwano status 200, otrzymano: ${res.status}`);
  }
  if (!contentType.includes('application/json')) {
    throw new Error(`Zły Content-Type: ${contentType}`);
  }

  /**
   * @type {{
   *   count: number,
   *   data: Array<{
   *     id: number,
   *     vin: string,
   *     production_year: number,
   *     mileage_km: number,
   *     price_pln: string | number,
   *     status: string,
   *     image_object_key: string | null,
   *     image_url: string | null
   *   }>
   * }}
   */
  const body = await res.json();

  if (!body || !Array.isArray(body.data)) {
    throw new Error('Odpowiedź JSON nie zawiera tablicy data');
  }

  for (const car of body.data) {
    if (!car.image_object_key && car.image_url !== null) {
      throw new Error(`Auto ID=${car.id} bez image_object_key powinno mieć image_url: null`);
    }
    if (car.image_url !== null && !car.image_url.startsWith('https://')) {
      throw new Error(`Auto ID=${car.id} ma niepoprawny format image_url`);
    }
  }

  console.log(`[Sukces] GET /api/cars HTTP ${res.status} (rekordów: ${body.count})`);

  const res404 = await fetch(`${BASE_URL}/api/nie-istnieje`);
  if (res404.status !== 404) {
    throw new Error(`Oczekiwano 404, otrzymano: ${res404.status}`);
  }
  console.log(`[Sukces] GET /api/nie-istnieje HTTP ${res404.status}`);

  const res405 = await fetch(`${BASE_URL}/api/cars`, { method: 'POST' });
  if (res405.status !== 405) {
    throw new Error(`Oczekiwano 405 dla POST, otrzymano: ${res405.status}`);
  }
  console.log(`[Sukces] POST /api/cars HTTP ${res405.status}\n`);

  const sanitizedSample = {
    count: body.count,
    data: body.data.map((car) => ({
      ...car,
      image_url: redactPresignedUrl(car.image_url)
    }))
  };

  console.log('Odpowiedź JSON (wszystkie rekordy, URL zamaskowane):');
  console.log(JSON.stringify(sanitizedSample, null, 2));
}

runTests().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[FAIL] Test REST API nie powiódł się:', message);
  process.exit(1);
});