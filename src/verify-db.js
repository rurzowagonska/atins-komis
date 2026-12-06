import 'dotenv/config';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Brak DATABASE_URL w zmiennych środowiskowych.');
}

const REQUIRED_TABLES = ['brands', 'car_models', 'cars', 'customers', 'sales'];

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true }
});

try {
  const result = await pool.query(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1)`,
    [REQUIRED_TABLES]
  );

  const existing = new Set(result.rows.map((row) => row.table_name));
  const missing = REQUIRED_TABLES.filter((name) => !existing.has(name));

  for (const name of REQUIRED_TABLES) {
    if (existing.has(name)) {
      const count = await pool.query(`SELECT COUNT(*) AS n FROM ${name}`);
      console.log(`OK      ${name} (rekordów: ${count.rows[0].n})`);
    } else {
      console.log(`BRAK    ${name}`);
    }
  }

  if (missing.length === 0) {
    console.log('Wszystkie wymagane tabele komisu istnieją.');
  } else {
    console.log(`Brakuje tabel: ${missing.join(', ')}. Baza wymaga inicjalizacji.`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error('Błąd weryfikacji bazy:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}