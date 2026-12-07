import '../load-env.js';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString, max: 1 });

try {
  await migrate(drizzle({ client: pool }), {
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  console.log('Migrations applied');
} finally {
  await pool.end();
}
