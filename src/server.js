import http from 'node:http';
import dotenv from 'dotenv';
import pg from 'pg';
import { S3Client, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

dotenv.config({ path: '.env.local' });
dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

const storage = new S3Client({
  region: process.env.AWS_REGION || '',
  endpoint: process.env.AWS_ENDPOINT_URL_S3 || '',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
  }
});

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

/**
 * @param {http.ServerResponse} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  res.end(JSON.stringify(payload, null, 2));
}
/**
 *
 * @param {unknown} err
 * @returns {'NOT_FOUND' | 'AUTH_ERROR' | 'OTHER_ERROR'}
 */
function classifyStorageError(err) {
  const name = err instanceof Error ? err.name : '';
  const statusCode =
    typeof err === 'object' &&
    err !== null &&
    '$metadata' in err &&
    typeof err.$metadata === 'object' &&
    err.$metadata !== null &&
    'httpStatusCode' in err.$metadata &&
    typeof err.$metadata.httpStatusCode === 'number'
      ? err.$metadata.httpStatusCode
      : undefined;

  if (statusCode === 404 || name === 'NotFound' || name === 'NoSuchKey') {
    return 'NOT_FOUND';
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    name === 'AccessDenied' ||
    name === 'InvalidAccessKeyId' ||
    name === 'SignatureDoesNotMatch' ||
    name === 'Forbidden'
  ) {
    return 'AUTH_ERROR';
  }
  return 'OTHER_ERROR';
}

async function getCarsWithImages() {
  const result = await pool.query(`
    SELECT id, vin, production_year, mileage_km, price_pln, status, image_object_key
    FROM cars
    ORDER BY id
  `);
  const bucket = process.env.STORAGE_BUCKET || '';

  return Promise.all(
    result.rows.map(async (car) => {
      /** @type {string | null} */
      let imageUrl = null;

      if (car.image_object_key) {
        try {
          await storage.send(
            new HeadObjectCommand({
              Bucket: bucket,
              Key: car.image_object_key
            })
          );

          const command = new GetObjectCommand({
            Bucket: bucket,
            Key: car.image_object_key
          });
          imageUrl = await getSignedUrl(storage, command, { expiresIn: 300 });
        } catch (err) {
          const errorType = classifyStorageError(err);
          const message = err instanceof Error ? err.message : String(err);

          if (errorType === 'NOT_FOUND') {
            console.warn(
              `Brak obiektu w Object Storage dla auta ID=${car.id} (key: ${car.image_object_key})`
            );
          } else if (errorType === 'AUTH_ERROR') {
            console.error(
              `Błąd autoryzacji Object Storage dla auta ID=${car.id}: ${message}`
            );
          } else {
            console.error(
              `Błąd Object Storage dla auta ID=${car.id}: ${message}`
            );
          }
          imageUrl = null;
        }
      }

      return { ...car, image_url: imageUrl };
    })
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const method = req.method || 'GET';

  if (url.pathname === '/health' && method === 'GET') {
    return sendJson(res, 200, { status: 'ok' });
  }

  if (url.pathname === '/api/cars') {
    if (method !== 'GET') {
      return sendJson(res, 405, {
        error: 'Użyj GET /api/cars.'
      });
    }

    try {
      const cars = await getCarsWithImages();
      return sendJson(res, 200, {
        count: cars.length,
        data: cars
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Nieznany błąd';
      console.error('Błąd API podczas pobierania samochodów:', message);
      return sendJson(res, 500, {
        error: 'Błąd wewnętrzny serwera'
      });
    }
  } else if (url.pathname === '/api/db-check' && method === 'GET') {
    try {
      const result = await pool.query(
        'SELECT current_database() AS database, current_user AS "user", NOW() AS now;'
      );
      return sendJson(res, 200, {
        connected: true,
        ...result.rows[0]
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Nieznany błąd';
      console.error('Błąd połączenia z Neon:', message);
      return sendJson(res, 500, {
        connected: false,
        error: 'Błąd połączenia z bazą danych'
      });
    }
  }

  return sendJson(res, 404, {
    error: 'Nie znaleziono zasobu.'
  });
});

server.listen(PORT, () => {
  console.log(`REST API działa pod adresem http://localhost:${PORT}/api/cars`);
});

process.on('SIGINT', async () => {
  await pool.end();
  server.close(() => process.exit(0));
});