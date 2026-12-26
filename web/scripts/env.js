// Loads .env. With --live, loads .env.live instead, so the real database is only used on purpose.
import { existsSync } from 'node:fs';
const live = process.argv.includes('--live');
const f = new URL(live ? '../.env.live' : '../.env', import.meta.url).pathname;
if (existsSync(f)) process.loadEnvFile(f);
else if (live) throw new Error('.env.live not found');
if (live) console.log('Using the LIVE database');
