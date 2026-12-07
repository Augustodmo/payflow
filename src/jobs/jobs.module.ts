import { Module } from '@nestjs/common';
import { IdempotencyModule } from '../common/idempotency/idempotency.module.js';
import { PaymentsModule } from '../modules/payments/payments.module.js';
import { SubscriptionsModule } from '../modules/subscriptions/subscriptions.module.js';
import { WebhooksModule } from '../modules/webhooks/webhooks.module.js';
import { BillingProcessor } from './billing.processor.js';
import { JobSchedulers } from './job-schedulers.js';
import { WebhooksProcessor } from './webhooks.processor.js';

@Module({
  imports: [PaymentsModule, SubscriptionsModule, WebhooksModule, IdempotencyModule],
  providers: [WebhooksProcessor, BillingProcessor, JobSchedulers],
})
export class JobsModule {}
