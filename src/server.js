import 'dotenv/config';
import http from 'node:http';
import carsHandler from './cars-handler.js';

const PORT = Number(process.env.PORT) || 3000;

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  // dorabiamy res.status().json(), którego używa handler
  res.status = (code) => ({ json: (body) => json(res, code, body) });

  const { pathname } = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (pathname === '/health') {
      return json(res, 200, { ok: true });
    }
    if (pathname === '/api/cars') {
      return await carsHandler(req, res);
    }
    return json(res, 404, { error: 'NOT_FOUND' });
  } catch (err) {
    console.error('Nieobsłużony błąd:', err);
    return json(res, 500, { error: 'INTERNAL_ERROR' });
  }
});

server.listen(PORT, () => {
  console.log(`Serwer działa: http://localhost:${PORT}`);
});