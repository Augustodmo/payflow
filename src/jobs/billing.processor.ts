import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IdempotencyService } from '../common/idempotency/idempotency.service.js';
import { PaymentsService } from '../modules/payments/payments.service.js';
import { SubscriptionBillingService } from '../modules/subscriptions/subscription-billing.service.js';
import { WebhookSender } from '../modules/webhooks/webhook.sender.js';
import { BILLING_QUEUE, BillingJob, type ExpirePixData } from '../queues/queues.js';

@Processor(BILLING_QUEUE, { concurrency: 4 })
export class BillingProcessor extends WorkerHost {
  constructor(
    private readonly payments: PaymentsService,
    private readonly billing: SubscriptionBillingService,
    private readonly webhooks: WebhookSender,
    private readonly idempotency: IdempotencyService,
  ) {
    super();
  }

  async process(job: Job) {
    switch (job.name) {
      case BillingJob.ExpirePix:
        return { expired: await this.payments.expire((job.data as ExpirePixData).paymentId) };
      case BillingJob.ExpireStalePix:
        return { expired: await this.payments.expireStale() };
      case BillingJob.RenewSubscriptions:
        return { processed: await this.billing.processDue() };
      case BillingJob.RedeliverWebhooks:
        return { enqueued: await this.webhooks.redeliverPending() };
      case BillingJob.PurgeIdempotencyKeys:
        return { purged: await this.idempotency.purgeExpired() };
      default:
        throw new Error(`Unknown billing job: ${job.name}`);
    }
  }
}
