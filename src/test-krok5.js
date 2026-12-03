import dotenv from 'dotenv';
import pg from 'pg';
import { S3Client, HeadObjectCommand } from '@aws-sdk/client-s3';

dotenv.config({ path: '.env.local' });

const storage = new S3Client({
  region: process.env.AWS_REGION || '',
  endpoint: process.env.AWS_ENDPOINT_URL_S3 || '',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || ''
  }
});

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });

/**
 *
 * @param {unknown} err
 * @returns {'NOT_FOUND' | 'AUTH_ERROR' | 'CONFIG_OR_NETWORK_ERROR'}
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
  return 'CONFIG_OR_NETWORK_ERROR';
}

async function runTest() {
  try {
    await db.connect();

    try {
      const badCommand = new HeadObjectCommand({
        Bucket: process.env.STORAGE_BUCKET,
        Key: 'cars/999/main.jpg'
      });
      await storage.send(badCommand);
      throw new Error('Test negatywny nie powiódł się: obiekt cars/999/main.jpg nie powinien istnieć.');
    } catch (err) {
      const errorType = classifyStorageError(err);
      const errName = err instanceof Error ? err.name : 'Error';
      const errMessage = err instanceof Error ? err.message : String(err);

      if (errorType === 'NOT_FOUND') {
        console.log(`404 NotFound: ${errName}`);
      } else if (errorType === 'AUTH_ERROR') {
        throw new Error(`Błąd uwierzytelnienia Object Storage (${errName}): ${errMessage}`);
      } else {
        throw new Error(`Błąd konfiguracji lub komunikacji sieciowej Storage (${errName}): ${errMessage}`);
      }
    }

    const updateRes = await db.query(
      `UPDATE cars SET image_object_key = 'cars/123/main.jpg' WHERE id = 1 RETURNING id`
    );
    if (updateRes.rowCount === 0) {
      throw new Error('Nie znaleziono rekordu o id = 1 w tabeli cars.');
    }

    console.log('\nTEST DB + STORAGE');
    const result = await db.query(
      `SELECT id, vin, image_object_key FROM cars WHERE id = 1 AND image_object_key IS NOT NULL`
    );
    const car = result.rows[0];
    if (!car) {
      throw new Error('Brak rekordu z ustawionym image_object_key dla id = 1.');
    }
    console.log(`Pobrano z DB -> ID: ${car.id}, VIN: ${car.vin}, KLUCZ: ${car.image_object_key}`);

    const goodCommand = new HeadObjectCommand({
      Bucket: process.env.STORAGE_BUCKET,
      Key: car.image_object_key
    });
    const response = await storage.send(goodCommand);
    console.log(`[SUKCES] Obiekt z DB istnieje! Rozmiar: ${response.ContentLength} bajtów.`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Błąd skryptu:', message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

runTest();