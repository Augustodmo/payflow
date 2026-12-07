import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { WebhookSender } from '../modules/webhooks/webhook.sender.js';
import { type DeliverWebhookData, WEBHOOKS_QUEUE } from '../queues/queues.js';

@Processor(WEBHOOKS_QUEUE, { concurrency: 20 })
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksProcessor.name);

  constructor(private readonly sender: WebhookSender) {
    super();
  }

  async process(job: Job<DeliverWebhookData>) {
    return this.sender.deliver(job.data.deliveryId);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<DeliverWebhookData> | undefined, error: Error) {
    if (!job) return;

    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade < maxAttempts) {
      this.logger.debug(
        `Delivery ${job.data.deliveryId} failed (attempt ${job.attemptsMade}/${maxAttempts}): ${error.message}`,
      );
      return;
    }

    this.logger.warn(`Delivery ${job.data.deliveryId} failed permanently: ${error.message}`);
    await this.sender.markFailed(job.data.deliveryId);
  }
}
