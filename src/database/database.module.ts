import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { ENV, type Env } from '../config/env.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Anything that can run a query: the pool or an open transaction. */
export type Executor = Database | Transaction;

export const DATABASE = Symbol('DATABASE');
const POOL = Symbol('POOL');

// node-postgres returns BIGINT/NUMERIC as strings; COUNT(*) is the only bigint we read.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number.parseInt(value, 10));

@Injectable()
class PoolShutdown implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: POOL,
      inject: [ENV],
      useFactory: (env: Env) =>
        new pg.Pool({ connectionString: env.DATABASE_URL, max: env.DATABASE_POOL_SIZE }),
    },
    {
      provide: DATABASE,
      inject: [POOL],
      useFactory: (pool: pg.Pool): Database =>
        drizzle({ client: pool, schema, casing: 'snake_case' }),
    },
    PoolShutdown,
  ],
  exports: [DATABASE],
})
export class DatabaseModule {}
