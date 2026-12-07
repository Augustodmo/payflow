import { Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, inArray, lte, or } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import type { Transaction } from '../../database/database.module.js';
import { paymentMethods, plans, type Subscription, subscriptions } from '../../database/schema.js';
import type { EventSink } from '../events/event-types.js';
import { UnitOfWork } from '../events/unit-of-work.js';
import { PaymentsService } from '../payments/payments.service.js';
import { nextPeriodEnd, nextRetryAt } from './billing-cycle.js';
import { presentSubscription } from './subscriptions.presenter.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Injectable()
export class SubscriptionBillingService {
  private readonly logger = new Logger(SubscriptionBillingService.name);

  constructor(
    private readonly uow: UnitOfWork,
    private readonly payments: PaymentsService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  /**
   * Renews every subscription whose period ended (or whose retry is due).
   *
   * Each subscription is handled in its own short transaction, picked with
   * FOR UPDATE SKIP LOCKED: several workers can run this at the same time and
   * each one takes different rows, and a failure on one subscription does not
   * roll back the others.
   */
  async processDue(now = new Date(), limit = 100): Promise<number> {
    let processed = 0;

    while (processed < limit) {
      const handled = await this.uow.run(async (tx, events) => {
        const [due] = await tx
          .select()
          .from(subscriptions)
          .where(
            or(
              and(
                inArray(subscriptions.status, ['trialing', 'active']),
                lte(subscriptions.currentPeriodEnd, now),
              ),
              and(eq(subscriptions.status, 'past_due'), lte(subscriptions.nextRetryAt, now)),
            ),
          )
          .orderBy(asc(subscriptions.currentPeriodEnd))
          .limit(1)
          .for('update', { skipLocked: true });

        if (!due) return false;
        await this.renew(tx, events, due, now);
        return true;
      });

      if (!handled) break;
      processed++;
    }

    if (processed > 0) this.logger.log(`Processed ${processed} due subscription(s)`);
    return processed;
  }

  /** Sandbox only: renews right away instead of waiting for the period to end. */
  async renewNow(merchantId: string, id: string, now = new Date()) {
    const subscription = await this.uow.run(async (tx, events) => {
      const current = await this.subscriptions.lock(tx, merchantId, id);
      if (current.status === 'canceled') {
        throw ApiError.conflict('subscription_canceled', 'This subscription is canceled.');
      }
      return this.renew(tx, events, current, now);
    });

    return presentSubscription(subscription);
  }

  private async renew(
    tx: Transaction,
    events: EventSink,
    subscription: Subscription,
    now: Date,
  ): Promise<Subscription> {
    const { merchantId } = subscription;

    if (subscription.cancelAtPeriodEnd) {
      return this.update(tx, events, subscription.id, 'subscription.canceled', {
        status: 'canceled',
        canceledAt: now,
        cancellationReason: 'canceled_at_period_end',
        nextRetryAt: null,
      });
    }

    const [plan] = await tx.select().from(plans).where(eq(plans.id, subscription.planId));
    const [paymentMethod] = await tx
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, subscription.paymentMethodId));

    if (!plan || !paymentMethod) {
      throw new Error(`Subscription ${subscription.id} references a missing plan or card`);
    }

    const payment = await this.payments.chargeCard(tx, events, {
      merchantId,
      amount: plan.amount,
      paymentMethod,
      customerId: subscription.customerId,
      subscriptionId: subscription.id,
      description: `Assinatura ${plan.name}`,
      recurring: true,
    });

    if (payment.status === 'paid') {
      const start = subscription.currentPeriodEnd;
      return this.update(tx, events, subscription.id, 'subscription.renewed', {
        status: 'active',
        currentPeriodStart: start,
        currentPeriodEnd: nextPeriodEnd(
          subscription.billingAnchor,
          start,
          plan.interval,
          plan.intervalCount,
        ),
        failedAttempts: 0,
        nextRetryAt: null,
      });
    }

    const failedAttempts = subscription.failedAttempts + 1;
    const retryAt = nextRetryAt(failedAttempts, now);

    if (retryAt) {
      return this.update(tx, events, subscription.id, 'subscription.past_due', {
        status: 'past_due',
        failedAttempts,
        nextRetryAt: retryAt,
      });
    }

    return this.update(tx, events, subscription.id, 'subscription.canceled', {
      status: 'canceled',
      failedAttempts,
      canceledAt: now,
      cancellationReason: 'payment_failed',
      nextRetryAt: null,
    });
  }

  private async update(
    tx: Transaction,
    events: EventSink,
    id: string,
    event: 'subscription.renewed' | 'subscription.past_due' | 'subscription.canceled',
    changes: Partial<typeof subscriptions.$inferInsert>,
  ): Promise<Subscription> {
    const [updated] = await tx
      .update(subscriptions)
      .set(changes)
      .where(eq(subscriptions.id, id))
      .returning();

    const row = updated as Subscription;
    await events.emit(row.merchantId, event, presentSubscription(row));
    return row;
  }
}
