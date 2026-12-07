import type { Subscription } from '../../database/schema.js';
import type { SubscriptionResponse } from './subscriptions.dto.js';

export function presentSubscription(subscription: Subscription): SubscriptionResponse {
  return {
    object: 'subscription',
    id: subscription.id,
    status: subscription.status,
    customerId: subscription.customerId,
    planId: subscription.planId,
    paymentMethodId: subscription.paymentMethodId,
    currentPeriodStart: subscription.currentPeriodStart,
    currentPeriodEnd: subscription.currentPeriodEnd,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    canceledAt: subscription.canceledAt,
    cancellationReason: subscription.cancellationReason,
    failedAttempts: subscription.failedAttempts,
    nextRetryAt: subscription.nextRetryAt,
    createdAt: subscription.createdAt,
  };
}
