// Creates db/.generated.sql (schema + role with a random password + seed) and writes the live connection to .env.live.
// Usage: npm run db:sql -- <project-ref> <pooler-host>
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const [ref, host] = process.argv.slice(2);
if (!ref || !host) { console.error('Usage: npm run db:sql -- <project-ref> <pooler-host>'); process.exit(1); }
const at = (f) => new URL(`../${f}`, import.meta.url);
if (existsSync(at('.env.live')) && /^DATABASE_URL=/m.test(readFileSync(at('.env.live'), 'utf8'))) {
  console.error('.env.live already has DATABASE_URL. Remove that line first if you really want a new password.'); process.exit(1);
}
const password = randomBytes(24).toString('hex');
// Only the SCRAM hash goes into the SQL, so the real password never shows up in database logs.
const salt = randomBytes(16);
const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
const hmac = (key, text) => createHmac('sha256', key).update(text).digest();
const stored = createHash('sha256').update(hmac(salted, 'Client Key')).digest('base64');
const verifier = `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${hmac(salted, 'Server Key').toString('base64')}`;
const sql = ['schema', 'role', 'seed'].map((f) => readFileSync(at(`db/${f}.sql`), 'utf8')).join('\n').replace("password '__APP_PASSWORD__'", () => `password '${verifier}'`);
writeFileSync(at('db/.generated.sql'), sql, { mode: 0o600 });
writeFileSync(at('.env.live'), `DATABASE_URL=postgresql://duoshop_app.${ref}:${password}@${host}:6543/postgres\nCRON_SECRET=${randomBytes(24).toString('hex')}\n`, { mode: 0o600, flag: 'a' });
console.log('Created db/.generated.sql and .env.live (both are ignored by git).');
