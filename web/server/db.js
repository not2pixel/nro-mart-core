import pg from 'pg';
import ca from './supabase-ca.js';

// Money is whole VND, always below 2^53, so reading bigint as a number is safe.
pg.types.setTypeParser(20, Number);

let pool;
export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
    pool = new pg.Pool({
      connectionString,
      ssl: local ? false : { ca },
      max: local ? 10 : 2, // serverless: each instance keeps very few connections
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 8000,
    });
    pool.on('error', (e) => console.error('pg pool', e.message));
  }
  return pool;
}

export const query = async (text, params) => (await getPool().query(text, params)).rows;
export const one = async (text, params) => (await query(text, params))[0];

/** Runs fn in a transaction. fn receives q(text, params) => rows. */
export async function tx(fn) {
  const client = await getPool().connect();
  let broken;
  try {
    await client.query('begin');
    const q = async (text, params) => (await client.query(text, params)).rows;
    const result = await fn(q);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch((err) => { broken = err; });
    throw e;
  } finally {
    client.release(broken);
  }
}
