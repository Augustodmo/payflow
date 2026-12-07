import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Redis } from 'ioredis';
import pg from 'pg';
import { TEST_ENV } from './env.js';

/** Starts every run from an empty, fully migrated database and an empty Redis. */
export default async function setup() {
  const pool = new pg.Pool({ connectionString: TEST_ENV.DATABASE_URL, max: 1 });
  try {
    await pool.query(
      'drop schema if exists public cascade; drop schema if exists drizzle cascade;',
    );
    await pool.query('create schema public;');
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: resolve(import.meta.dirname, '../drizzle'),
    });
  } finally {
    await pool.end();
  }

  const redis = new Redis(TEST_ENV.REDIS_URL);
  await redis.flushdb();
  await redis.quit();
}
