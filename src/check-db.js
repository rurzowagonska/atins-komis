import 'dotenv/config';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Brak DATABASE_URL w zmiennych środowiskowych.');
}

const config = {
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: true
  }
};

const pool = new pg.Pool(config);

try {
  const result = await pool.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      NOW() AS server_time;
  `);

  console.log('Połączenie z PostgreSQL działa.');
  console.table(result.rows);
} catch (error) {
  console.error('Błąd połączenia z bazą:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}