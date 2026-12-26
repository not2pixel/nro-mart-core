// npm run dev: site + API on http://localhost:5180
// Uses DATABASE_URL from .env when set, otherwise starts a local Postgres.
import './env.js';
import http from 'node:http';
import { createServer } from 'vite';
import handler from '../server/app.js';

const port = Number(process.env.PORT) || 5180;
let db;
if (!process.env.DATABASE_URL) {
  const { startLocalDb } = await import('./local-db.js');
  db = await startLocalDb({ dir: new URL('../.localdb', import.meta.url).pathname, port: 54399, persistent: true });
  process.env.DATABASE_URL = db.url;
  console.log('Using local Postgres (.localdb), not Supabase');
}
const server = http.createServer();
const vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
server.on('request', (req, res) => (req.url.startsWith('/api/') ? handler(req, res) : vite.middlewares(req, res)));
server.listen(port, () => console.log(`http://localhost:${port}`));
const stop = async () => { await db?.stop(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
