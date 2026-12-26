// Postgres on this machine for development and tests; Supabase is never touched.
import { existsSync, readFileSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const sql = (f) => readFileSync(new URL(`../db/${f}`, import.meta.url), 'utf8');
export async function startLocalDb({ dir, port, persistent }) {
  const server = new EmbeddedPostgres({ databaseDir: dir, port, user: 'postgres', password: 'local', persistent, onLog() {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  if (!existsSync(`${dir}/PG_VERSION`)) await server.initialise();
  await server.start();
  const admin = new pg.Client({ connectionString: `postgresql://postgres:local@localhost:${port}/postgres` });
  await admin.connect();
  await admin.query(sql('schema.sql'));
  await admin.query(sql('role.sql').replace('__APP_PASSWORD__', 'local'));
  await admin.query(sql('seed.sql'));
  return { url: `postgresql://duoshop_app:local@localhost:${port}/postgres`, admin, stop: async () => { await admin.end(); await server.stop(); } };
}
