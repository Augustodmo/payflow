export const WEBHOOKS_QUEUE = 'webhooks';
export const BILLING_QUEUE = 'billing';

export const WebhookJob = {
  Deliver: 'deliver',
} as const;

export const BillingJob = {
  /** Delayed job scheduled for the exact moment a Pix charge expires. */
  ExpirePix: 'expire-pix',
  /** Safety net for expirations whose delayed job was lost. */
  ExpireStalePix: 'expire-stale-pix',
  RenewSubscriptions: 'renew-subscriptions',
  /** Re-enqueues deliveries committed to the database but never enqueued (crash between the two). */
  RedeliverWebhooks: 'redeliver-webhooks',
  PurgeIdempotencyKeys: 'purge-idempotency-keys',
} as const;

export interface DeliverWebhookData {
  deliveryId: string;
}

export interface ExpirePixData {
  paymentId: string;
}
