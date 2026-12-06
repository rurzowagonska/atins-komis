import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Brak DATABASE_URL w zmiennych środowiskowych.');
}

if (process.env.CONFIRM_DB_INIT !== 'YES') {
  console.log('Inicjalizacja zablokowana. Ustaw CONFIRM_DB_INIT=YES.');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true }
});

const client = await pool.connect();

try {
  const sql = await readFile(
    new URL('../database/komis.sql', import.meta.url),
    'utf8'
  );

  await client.query(sql);
  console.log('Schemat komisu został zainicjalizowany.');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('Błąd inicjalizacji bazy:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}