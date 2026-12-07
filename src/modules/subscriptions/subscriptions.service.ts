import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { olderThan, toPage } from '../../common/http/pagination.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { type Payment, payments, type Subscription, subscriptions } from '../../database/schema.js';
import { CustomersService } from '../customers/customers.service.js';
import { UnitOfWork } from '../events/unit-of-work.js';
import { PaymentMethodsService } from '../payment-methods/payment-methods.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PlansService } from '../plans/plans.service.js';
import { addDays, nextPeriodEnd } from './billing-cycle.js';
import type {
  CancelSubscriptionDto,
  CreateSubscriptionDto,
  ListSubscriptionsQuery,
} from './subscriptions.dto.js';
import { presentSubscription } from './subscriptions.presenter.js';

type CreateOutcome = { subscription: Subscription } | { declined: Payment };

@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly uow: UnitOfWork,
    private readonly customers: CustomersService,
    private readonly plans: PlansService,
    private readonly paymentMethods: PaymentMethodsService,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Without a trial the first period is charged immediately. If that charge is
   * declined the failed payment is kept on record, no subscription is created,
   * and the API answers 402 (which the idempotency layer stores, so a retry
   * with the same key does not charge the card again).
   */
  async create(merchantId: string, dto: CreateSubscriptionDto) {
    const now = new Date();

    const outcome = await this.uow.run<CreateOutcome>(async (tx, events) => {
      const customer = await this.customers.find(tx, merchantId, dto.customerId);
      const plan = await this.plans.find(tx, merchantId, dto.planId);
      const paymentMethod = await this.paymentMethods.find(tx, merchantId, dto.paymentMethodId);

      if (!plan.active) {
        throw ApiError.invalid('plan_inactive', 'This plan is archived.', 'planId');
      }
      if (paymentMethod.customerId !== customer.id) {
        throw ApiError.invalid(
          'payment_method_customer_mismatch',
          'The payment method must be attached to the subscription customer.',
          'paymentMethodId',
        );
      }

      const id = newId('sub');
      let firstPayment: Payment | undefined;
      let period: { anchor: Date; start: Date; end: Date; status: 'trialing' | 'active' };

      if (plan.trialDays > 0) {
        const trialEnd = addDays(now, plan.trialDays);
        period = { anchor: trialEnd, start: now, end: trialEnd, status: 'trialing' };
      } else {
        firstPayment = await this.payments.chargeCard(tx, events, {
          merchantId,
          amount: plan.amount,
          paymentMethod,
          customerId: customer.id,
          description: `Assinatura ${plan.name}`,
          recurring: false,
        });

        if (firstPayment.status === 'failed') return { declined: firstPayment };

        period = {
          anchor: now,
          start: now,
          end: nextPeriodEnd(now, now, plan.interval, plan.intervalCount),
          status: 'active',
        };
      }

      const [created] = await tx
        .insert(subscriptions)
        .values({
          id,
          merchantId,
          customerId: customer.id,
          planId: plan.id,
          paymentMethodId: paymentMethod.id,
          status: period.status,
          billingAnchor: period.anchor,
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
        })
        .returning();

      if (firstPayment) {
        await tx
          .update(payments)
          .set({ subscriptionId: id })
          .where(eq(payments.id, firstPayment.id));
      }

      const subscription = created as Subscription;
      await events.emit(merchantId, 'subscription.created', presentSubscription(subscription));
      return { subscription };
    });

    if ('declined' in outcome) {
      const { declined } = outcome;
      throw new ApiError(
        402,
        'card_error',
        declined.failureCode ?? 'card_declined',
        `The first charge was declined (${declined.id}): ${declined.failureMessage}`,
        'paymentMethodId',
      );
    }

    return presentSubscription(outcome.subscription);
  }

  async list(merchantId: string, query: ListSubscriptionsQuery) {
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.merchantId, merchantId),
          query.status ? eq(subscriptions.status, query.status) : undefined,
          query.customerId ? eq(subscriptions.customerId, query.customerId) : undefined,
          olderThan(subscriptions, query.startingAfter),
        ),
      )
      .orderBy(desc(subscriptions.createdAt), desc(subscriptions.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit, presentSubscription);
  }

  async get(merchantId: string, id: string) {
    const [subscription] = await this.db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.merchantId, merchantId)));

    if (!subscription) throw ApiError.notFound('subscription', id);
    return presentSubscription(subscription);
  }

  async lock(executor: Executor, merchantId: string, id: string): Promise<Subscription> {
    const [subscription] = await executor
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.merchantId, merchantId)))
      .for('update');

    if (!subscription) throw ApiError.notFound('subscription', id);
    return subscription;
  }

  async cancel(merchantId: string, id: string, dto: CancelSubscriptionDto) {
    const atPeriodEnd = dto.atPeriodEnd ?? true;

    const subscription = await this.uow.run(async (tx, events) => {
      const current = await this.lock(tx, merchantId, id);
      if (current.status === 'canceled') {
        throw ApiError.conflict('subscription_canceled', 'This subscription is already canceled.');
      }

      const [updated] = await tx
        .update(subscriptions)
        .set(
          atPeriodEnd
            ? { cancelAtPeriodEnd: true }
            : {
                status: 'canceled',
                canceledAt: new Date(),
                cancellationReason: 'requested_by_merchant',
                nextRetryAt: null,
              },
        )
        .where(eq(subscriptions.id, id))
        .returning();

      const row = updated as Subscription;
      await events.emit(
        merchantId,
        atPeriodEnd ? 'subscription.updated' : 'subscription.canceled',
        presentSubscription(row),
      );
      return row;
    });

    return presentSubscription(subscription);
  }
}
