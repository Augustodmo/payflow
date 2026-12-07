import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, lt } from 'drizzle-orm';
import { ENV, type Env } from '../../config/env.js';
import { DATABASE, type Database } from '../../database/database.module.js';
import { events, webhookDeliveries, webhookEndpoints } from '../../database/schema.js';
import { presentEvent } from '../events/events.service.js';
import { SIGNATURE_HEADER, sign } from './signature.js';
import { WebhookDispatcher } from './webhook.dispatcher.js';

export class DeliveryFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeliveryFailedError';
  }
}

export type DeliveryResult = 'delivered' | 'skipped';

const MAX_ERROR_LENGTH = 500;

@Injectable()
export class WebhookSender {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly dispatcher: WebhookDispatcher,
  ) {}

  /**
   * Sends one delivery. Throws DeliveryFailedError on a non-2xx answer or a
   * network error, which makes BullMQ retry it with exponential backoff.
   */
  async deliver(deliveryId: string): Promise<DeliveryResult> {
    const [row] = await this.db
      .select({ delivery: webhookDeliveries, event: events, endpoint: webhookEndpoints })
      .from(webhookDeliveries)
      .innerJoin(events, eq(events.id, webhookDeliveries.eventId))
      .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
      .where(eq(webhookDeliveries.id, deliveryId));

    if (row?.delivery.status !== 'pending') return 'skipped';

    if (!row.endpoint.active) {
      await this.db
        .update(webhookDeliveries)
        .set({ status: 'failed', lastError: 'Endpoint disabled' })
        .where(eq(webhookDeliveries.id, deliveryId));
      return 'skipped';
    }

    const payload = JSON.stringify(presentEvent(row.event));
    let responseStatus: number | null = null;
    let error: string | null = null;

    try {
      const response = await fetch(row.endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Payflow-Webhooks/1.0',
          [SIGNATURE_HEADER]: sign(row.endpoint.secret, payload),
          'Payflow-Event-Id': row.event.id,
          'Payflow-Delivery-Id': deliveryId,
        },
        body: payload,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.env.WEBHOOK_TIMEOUT_MS),
      });
      responseStatus = response.status;
      await response.body?.cancel();
      if (!response.ok) error = `Endpoint answered HTTP ${response.status}`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }

    const now = new Date();
    await this.db
      .update(webhookDeliveries)
      .set({
        attempts: row.delivery.attempts + 1,
        lastAttemptAt: now,
        lastResponseStatus: responseStatus,
        lastError: error?.slice(0, MAX_ERROR_LENGTH) ?? null,
        ...(error ? {} : { status: 'succeeded' as const, deliveredAt: now }),
      })
      .where(eq(webhookDeliveries.id, deliveryId));

    if (error) throw new DeliveryFailedError(error);
    return 'delivered';
  }

  /** Called when BullMQ gives up after the last attempt. */
  async markFailed(deliveryId: string): Promise<void> {
    await this.db
      .update(webhookDeliveries)
      .set({ status: 'failed' })
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.status, 'pending')));
  }

  /**
   * Outbox relay: finds deliveries that were committed but never reached the
   * queue (Redis down, process killed right after the commit) and enqueues
   * them again. Deliveries already queued are not duplicated because the
   * delivery id is the job id.
   */
  async redeliverPending(olderThanMs = 60_000, limit = 500): Promise<number> {
    const pending = await this.db
      .select({ id: webhookDeliveries.id })
      .from(webhookDeliveries)
      .where(
        and(
          eq(webhookDeliveries.status, 'pending'),
          lt(webhookDeliveries.createdAt, new Date(Date.now() - olderThanMs)),
        ),
      )
      .orderBy(asc(webhookDeliveries.createdAt))
      .limit(limit);

    await this.dispatcher.dispatch(pending.map(({ id }) => id));
    return pending.length;
  }
}
