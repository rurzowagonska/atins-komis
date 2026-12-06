import 'dotenv/config';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Brak DATABASE_URL w zmiennych środowiskowych.');
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true }
});

try {
  const result = await pool.query(`
    SELECT
      b.name            AS marka,
      m.name            AS model,
      c.production_year AS rok,
      c.mileage_km      AS przebieg,
      c.price_pln       AS cena,
      c.status          AS status
    FROM cars c
    JOIN car_models m ON m.id = c.model_id
    JOIN brands b     ON b.id = m.brand_id
    ORDER BY b.name, m.name
  `);

  if (result.rows.length === 0) {
    console.log('Brak samochodów w bazie. Uruchom inicjalizację (init-db.js).');
  } else {
    console.table(
      result.rows.map((row) => ({
        Marka: row.marka,
        Model: row.model,
        Rok: row.rok,
        'Przebieg (km)': row.przebieg.toLocaleString('pl-PL'),
        Cena: `${Number(row.cena).toLocaleString('pl-PL')} zł`,
        Status: row.status
      }))
    );
  }
} catch (error) {
  console.error('Błąd odczytu samochodów:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}