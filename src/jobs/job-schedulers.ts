import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { BILLING_QUEUE, BillingJob } from '../queues/queues.js';

const MINUTE = 60_000;

/**
 * Recurring jobs. upsertJobScheduler is idempotent, so starting several
 * workers does not create duplicate schedules.
 */
@Injectable()
export class JobSchedulers implements OnApplicationBootstrap {
  constructor(@InjectQueue(BILLING_QUEUE) private readonly queue: Queue) {}

  async onApplicationBootstrap() {
    const schedules: [string, number][] = [
      [BillingJob.RenewSubscriptions, MINUTE],
      [BillingJob.ExpireStalePix, MINUTE],
      [BillingJob.RedeliverWebhooks, MINUTE],
      [BillingJob.PurgeIdempotencyKeys, 60 * MINUTE],
    ];

    await Promise.all(
      schedules.map(([name, every]) =>
        this.queue.upsertJobScheduler(
          name,
          { every },
          { name, opts: { removeOnComplete: 100, removeOnFail: 500 } },
        ),
      ),
    );
  }
}
