import type { INestApplication } from '@nestjs/common';
import { SubscriptionBillingService } from '../src/modules/subscriptions/subscription-billing.service.js';
import {
  CARDS,
  type Client,
  createCard,
  createCustomer,
  createTestApp,
  signup,
} from './helpers.js';

describe('Subscriptions', () => {
  let app: INestApplication;
  let client: Client;
  let billing: SubscriptionBillingService;

  beforeAll(async () => {
    app = await createTestApp();
    client = await signup(app);
    billing = app.get(SubscriptionBillingService);
  });

  afterAll(() => app.close());

  async function setup(card: string, plan: object = {}) {
    const customer = await createCustomer(client);
    const paymentMethod = await createCard(client, card, customer.id);
    const { body: created } = await client
      .post('/v1/plans', { name: 'Pro', amount: 2990, interval: 'month', ...plan })
      .expect(201);
    return { customer, paymentMethod, plan: created as { id: string } };
  }

  async function subscribe(card = CARDS.approved, plan: object = {}) {
    const { customer, paymentMethod, plan: created } = await setup(card, plan);
    const res = await client
      .post('/v1/subscriptions', {
        customerId: customer.id,
        planId: created.id,
        paymentMethodId: paymentMethod.id,
      })
      .expect(201);
    return res.body;
  }

  it('charges the first month right away', async () => {
    const subscription = await subscribe();

    expect(subscription).toMatchObject({
      object: 'subscription',
      status: 'active',
      failedAttempts: 0,
    });
    const start = new Date(subscription.currentPeriodStart);
    const end = new Date(subscription.currentPeriodEnd);
    expect(end.getUTCMonth()).toBe((start.getUTCMonth() + 1) % 12);

    const payments = await client.get(`/v1/payments?subscriptionId=${subscription.id}`).expect(200);
    expect(payments.body.data).toHaveLength(1);
    expect(payments.body.data[0]).toMatchObject({ status: 'paid', amount: 2990 });
  });

  it('starts a trial without charging, then charges when it ends', async () => {
    const subscription = await subscribe(CARDS.approved, { trialDays: 7 });
    expect(subscription.status).toBe('trialing');

    const before = await client.get(`/v1/payments?subscriptionId=${subscription.id}`).expect(200);
    expect(before.body.data).toHaveLength(0);

    const trialEnd = new Date(subscription.currentPeriodEnd);
    await billing.processDue(new Date(trialEnd.getTime() + 1000));

    const after = await client.get(`/v1/subscriptions/${subscription.id}`).expect(200);
    expect(after.body.status).toBe('active');
    expect(after.body.currentPeriodStart).toBe(subscription.currentPeriodEnd);

    const payments = await client.get(`/v1/payments?subscriptionId=${subscription.id}`).expect(200);
    expect(payments.body.data).toHaveLength(1);
  });

  it('answers 402 when the first charge is declined, keeping the failed payment', async () => {
    const { customer, paymentMethod, plan } = await setup(CARDS.declined);

    const res = await client
      .post('/v1/subscriptions', {
        customerId: customer.id,
        planId: plan.id,
        paymentMethodId: paymentMethod.id,
      })
      .expect(402);
    expect(res.body.error).toMatchObject({ type: 'card_error', code: 'card_declined' });

    const subscriptions = await client
      .get(`/v1/subscriptions?customerId=${customer.id}`)
      .expect(200);
    expect(subscriptions.body.data).toHaveLength(0);

    const payments = await client.get(`/v1/payments?customerId=${customer.id}`).expect(200);
    expect(payments.body.data[0]).toMatchObject({ status: 'failed', subscriptionId: null });
  });

  it('retries a failed renewal after 1, 3 and 5 days, then cancels', async () => {
    const subscription = await subscribe(CARDS.declinesRenewals);
    expect(subscription.status).toBe('active');

    const expected = [
      { status: 'past_due', failedAttempts: 1 },
      { status: 'past_due', failedAttempts: 2 },
      { status: 'past_due', failedAttempts: 3 },
      { status: 'canceled', failedAttempts: 4, cancellationReason: 'payment_failed' },
    ];

    const retryGaps: number[] = [];
    for (const state of expected) {
      const before = Date.now();
      const res = await client
        .post(`/v1/sandbox/subscriptions/${subscription.id}/renew`)
        .expect(200);
      expect(res.body).toMatchObject(state);
      if (res.body.nextRetryAt) {
        retryGaps.push(
          Math.round((new Date(res.body.nextRetryAt).getTime() - before) / 86_400_000),
        );
      }
    }
    expect(retryGaps).toEqual([1, 3, 5]);

    const types = await client.get('/v1/events?limit=100').expect(200);
    const forSubscription = types.body.data
      .filter((e: { data: { id: string } }) => e.data.id === subscription.id)
      .map((e: { type: string }) => e.type)
      .reverse();
    expect(forSubscription).toEqual([
      'subscription.created',
      'subscription.past_due',
      'subscription.past_due',
      'subscription.past_due',
      'subscription.canceled',
    ]);
  });

  it('recovers from past_due when a retry succeeds', async () => {
    const subscription = await subscribe(CARDS.approved);
    const periodEnd = new Date(subscription.currentPeriodEnd);

    await billing.processDue(new Date(periodEnd.getTime() + 1000));

    const renewed = await client.get(`/v1/subscriptions/${subscription.id}`).expect(200);
    expect(renewed.body).toMatchObject({ status: 'active', failedAttempts: 0, nextRetryAt: null });
    expect(new Date(renewed.body.currentPeriodStart)).toEqual(periodEnd);
  });

  it('cancels at the end of the period when asked to', async () => {
    const subscription = await subscribe();

    const updated = await client
      .post(`/v1/subscriptions/${subscription.id}/cancel`, { atPeriodEnd: true })
      .expect(200);
    expect(updated.body).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });

    await billing.processDue(new Date(new Date(subscription.currentPeriodEnd).getTime() + 1000));

    const res = await client.get(`/v1/subscriptions/${subscription.id}`).expect(200);
    expect(res.body).toMatchObject({
      status: 'canceled',
      cancellationReason: 'canceled_at_period_end',
    });

    const payments = await client.get(`/v1/payments?subscriptionId=${subscription.id}`).expect(200);
    expect(payments.body.data).toHaveLength(1);
  });

  it('cancels immediately when asked to', async () => {
    const subscription = await subscribe();
    const res = await client
      .post(`/v1/subscriptions/${subscription.id}/cancel`, { atPeriodEnd: false })
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'canceled',
      cancellationReason: 'requested_by_merchant',
    });

    await client.post(`/v1/subscriptions/${subscription.id}/cancel`).expect(409);
  });

  it('requires the card to belong to the customer', async () => {
    const { plan } = await setup(CARDS.approved);
    const customer = await createCustomer(client);
    const strangerCard = await createCard(client, CARDS.approved);

    const res = await client
      .post('/v1/subscriptions', {
        customerId: customer.id,
        planId: plan.id,
        paymentMethodId: strangerCard.id,
      })
      .expect(400);
    expect(res.body.error.code).toBe('payment_method_customer_mismatch');
  });

  it('does not accept new subscriptions on an archived plan', async () => {
    const { customer, paymentMethod, plan } = await setup(CARDS.approved);
    await client.post(`/v1/plans/${plan.id}/archive`).expect(200);

    const res = await client
      .post('/v1/subscriptions', {
        customerId: customer.id,
        planId: plan.id,
        paymentMethodId: paymentMethod.id,
      })
      .expect(400);
    expect(res.body.error.code).toBe('plan_inactive');
  });
});
