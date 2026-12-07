import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import { sql } from 'drizzle-orm';
import type { Response } from 'express';
import { Public } from '../../common/auth/decorators.js';
import { DATABASE, type Database } from '../../database/database.module.js';
import { WEBHOOKS_QUEUE } from '../../queues/queues.js';

type Status = 'up' | 'down';

const TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
  ]);
}

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @InjectQueue(WEBHOOKS_QUEUE) private readonly queue: Queue,
  ) {}

  private async check(probe: () => Promise<unknown>): Promise<Status> {
    try {
      await withTimeout(probe());
      return 'up';
    } catch {
      return 'down';
    }
  }

  @Get()
  @ApiOperation({ summary: 'Liveness and dependency check, used by Docker and the load balancer' })
  async health(@Res({ passthrough: true }) res: Response) {
    const [database, redis] = await Promise.all([
      this.check(() => this.db.execute(sql`select 1`)),
      this.check(() => this.queue.getJobCounts('waiting')),
    ]);

    const ok = database === 'up' && redis === 'up';
    res.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'degraded', checks: { database, redis } };
  }
}
