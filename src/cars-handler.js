import 'dotenv/config'; // musi być pierwszy, bo storage.js czyta process.env przy imporcie
import pg from 'pg';
import { HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { storage } from "./storage.js";

if (!process.env.DATABASE_URL) {
  throw new Error('Brak DATABASE_URL w zmiennych środowiskowych.');
}

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true }
});

const BUCKET = process.env.S3_BUCKET;

async function resolveImageUrl(car) {
  if (!car.image_object_key) return null;            // stan C: brak klucza
  try {
    await storage.send(new HeadObjectCommand({
      Bucket: BUCKET, Key: car.image_object_key
    }));
    return await getSignedUrl(                        // stan A: obiekt istnieje
      storage,
      new GetObjectCommand({ Bucket: BUCKET, Key: car.image_object_key }),
      { expiresIn: 300 }
    );
  } catch (err) {
    const notFound =
      err.name === "NotFound" || err.$metadata?.httpStatusCode === 404;
    console.error(                                    // stan B lub awaria Storage
      notFound ? "Brak obiektu w Storage:" : "Błąd Storage:",
      { carId: car.id, key: car.image_object_key, error: err.name }
    );
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  let rows;
  try {
    const result = await db.query(`
      SELECT c.id, c.vin,
             b.name AS brand, m.name AS model,
             c.production_year, c.mileage_km,
             c.price_pln, c.status, c.image_object_key
      FROM cars c
      JOIN car_models m ON m.id = c.model_id
      JOIN brands b ON b.id = m.brand_id
      ORDER BY c.id
    `);
    rows = result.rows;
  } catch (err) {
    console.error("Błąd PostgreSQL:", err.message);
    return res.status(500).json({ error: "DATABASE_ERROR" });
  }

  const cars = await Promise.all(
    rows.map(async (car) => ({
      ...car,
      price_pln: Number(car.price_pln), // pg zwraca numeric jako tekst
      image_url: await resolveImageUrl(car)
    }))
  );

  return res.status(200).json(cars);
}