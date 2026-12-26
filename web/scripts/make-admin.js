// npm run make-admin -- <username>   (sign up on the site first; add --live for the real database)
import './env.js';
import { query, getPool } from '../server/db.js';
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'postgresql://duoshop_app:local@localhost:54399/postgres';
const [u] = await query("update duoshop.users set role = 'admin' where lower(username) = lower($1) returning id, username", [process.argv.slice(2).find((a) => !a.startsWith('--')) || '']);
console.log(u ? `${u.username} (#${u.id}) is now an admin` : 'Account not found');
await getPool().end();
