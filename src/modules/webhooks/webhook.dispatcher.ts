import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { ENV, type Env } from '../../config/env.js';
import { type DeliverWebhookData, WEBHOOKS_QUEUE, WebhookJob } from '../../queues/queues.js';

@Injectable()
export class WebhookDispatcher {
  private readonly logger = new Logger(WebhookDispatcher.name);

  constructor(
    @InjectQueue(WEBHOOKS_QUEUE) private readonly queue: Queue<DeliverWebhookData>,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private jobOptions(deliveryId: string): JobsOptions {
    return {
      // The delivery id doubles as job id, so enqueuing the same delivery twice is a no-op.
      jobId: deliveryId,
      attempts: this.env.WEBHOOK_MAX_ATTEMPTS,
      // 30s, 1m, 2m, 4m... about an hour in total with the default 8 attempts.
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    };
  }

  /**
   * Never throws: the deliveries are already safe in Postgres, and the
   * redeliver job picks up anything that failed to reach Redis here.
   */
  async dispatch(deliveryIds: string[]): Promise<void> {
    if (deliveryIds.length === 0) return;

    try {
      await this.queue.addBulk(
        deliveryIds.map((deliveryId) => ({
          name: WebhookJob.Deliver,
          data: { deliveryId },
          opts: this.jobOptions(deliveryId),
        })),
      );
    } catch (error) {
      this.logger.warn(
        { err: error, deliveryIds },
        'Could not enqueue webhook deliveries; they will be retried by the redeliver job',
      );
    }
  }
}
