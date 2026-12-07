export const EVENT_TYPES = [
  'payment.created',
  'payment.paid',
  'payment.failed',
  'payment.expired',
  'payment.canceled',
  'payment.refunded',
  'refund.created',
  'subscription.created',
  'subscription.updated',
  'subscription.renewed',
  'subscription.past_due',
  'subscription.canceled',
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export interface EventSink {
  emit(merchantId: string, type: EventType, data: object): Promise<void>;
}
