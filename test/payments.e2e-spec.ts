import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PaymentsService } from '../src/modules/payments/payments.service.js';
import { isValidBrCode, parseBrCode } from '../src/modules/payments/pix/br-code.js';
import {
  CARDS,
  type Client,
  createCard,
  createCustomer,
  createTestApp,
  signup,
} from './helpers.js';

describe('Payments', () => {
  let app: INestApplication;
  let client: Client;

  beforeAll(async () => {
    app = await createTestApp();
    client = await signup(app, 'Padaria São José');
  });

  afterAll(() => app.close());

  describe('authentication', () => {
    it('rejects requests without an API key', async () => {
      const res = await request(app.getHttpServer()).get('/v1/payments').expect(401);
      expect(res.body.error.type).toBe('authentication_error');
    });

    it('rejects an invalid key', async () => {
      await request(app.getHttpServer())
        .get('/v1/payments')
        .set('Authorization', 'Bearer sk_test_nope')
        .expect(401);
    });

    it('does not reveal other merchants’ data', async () => {
      const other = await signup(app);
      const { body: payment } = await other
        .post('/v1/payments', { amount: 1000, method: 'pix' })
        .expect(201);

      const res = await client.get(`/v1/payments/${payment.id}`).expect(404);
      expect(res.body.error.code).toBe('resource_missing');
    });
  });

  describe('Pix', () => {
    it('creates a pending charge with a valid BR Code', async () => {
      const customer = await createCustomer(client);
      const res = await client
        .post('/v1/payments', {
          amount: 4990,
          method: 'pix',
          customerId: customer.id,
          description: 'Pedido #1042',
          metadata: { orderId: '1042' },
        })
        .expect(201);

      expect(res.body).toMatchObject({
        object: 'payment',
        status: 'pending',
        method: 'pix',
        amount: 4990,
        currency: 'BRL',
        customerId: customer.id,
        metadata: { orderId: '1042' },
        card: null,
      });

      const { copyPaste, expiresAt } = res.body.pix;
      expect(isValidBrCode(copyPaste)).toBe(true);
      expect(parseBrCode(copyPaste).get('54')).toBe('49.90');
      expect(parseBrCode(copyPaste).get('59')).toBe('PADARIA SAO JOSE');

      const minutes = (new Date(expiresAt).getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(29);
      expect(minutes).toBeLessThanOrEqual(30);
    });

    it('becomes paid when the payer pays', async () => {
      const { body: payment } = await client
        .post('/v1/payments', { amount: 2500, method: 'pix' })
        .expect(201);

      const res = await client.post(`/v1/sandbox/payments/${payment.id}/pay-pix`).expect(200);
      expect(res.body.status).toBe('paid');
      expect(res.body.paidAt).not.toBeNull();

      const again = await client.post(`/v1/sandbox/payments/${payment.id}/pay-pix`).expect(409);
      expect(again.body.error.code).toBe('payment_invalid_state');
    });

    it('can be canceled while pending, but not after being paid', async () => {
      const { body: pending } = await client
        .post('/v1/payments', { amount: 1000, method: 'pix' })
        .expect(201);
      const canceled = await client.post(`/v1/payments/${pending.id}/cancel`).expect(200);
      expect(canceled.body.status).toBe('canceled');

      await client.post(`/v1/sandbox/payments/${pending.id}/pay-pix`).expect(409);
    });

    it('expires after the deadline and can no longer be paid', async () => {
      const { body: payment } = await client
        .post('/v1/payments', { amount: 1000, method: 'pix', expiresIn: 60 })
        .expect(201);

      const payments = app.get(PaymentsService);
      const future = new Date(Date.now() + 61_000);
      await payments.expireStale(future);

      const res = await client.get(`/v1/payments/${payment.id}`).expect(200);
      expect(res.body.status).toBe('expired');

      const events = await client.get('/v1/events?type=payment.expired').expect(200);
      expect(events.body.data.some((e: { data: { id: string } }) => e.data.id === payment.id)).toBe(
        true,
      );
    });

    it('does not accept card-only fields', async () => {
      const res = await client
        .post('/v1/payments', { amount: 1000, method: 'pix', installments: 2 })
        .expect(400);
      expect(res.body.error.code).toBe('parameter_not_allowed');
    });
  });

  describe('card', () => {
    it('is approved and stores only brand and last 4 digits', async () => {
      const card = await createCard(client, CARDS.approved);
      const res = await client
        .post('/v1/payments', {
          amount: 15000,
          method: 'card',
          paymentMethodId: card.id,
          installments: 3,
        })
        .expect(201);

      expect(res.body).toMatchObject({
        status: 'paid',
        card: { brand: 'visa', last4: '4242', installments: 3 },
        failure: null,
        pix: null,
      });
      expect(JSON.stringify(res.body)).not.toContain(CARDS.approved);
    });

    it('records a declined card as a failed payment, not an HTTP error', async () => {
      const card = await createCard(client, CARDS.insufficientFunds);
      const res = await client
        .post('/v1/payments', { amount: 5000, method: 'card', paymentMethodId: card.id })
        .expect(201);

      expect(res.body.status).toBe('failed');
      expect(res.body.failure.code).toBe('insufficient_funds');
    });

    it('rejects installments below R$ 5,00', async () => {
      const card = await createCard(client, CARDS.approved);
      const res = await client
        .post('/v1/payments', {
          amount: 1000,
          method: 'card',
          paymentMethodId: card.id,
          installments: 3,
        })
        .expect(400);
      expect(res.body.error.code).toBe('installment_too_small');
    });

    it('requires a payment method', async () => {
      const res = await client.post('/v1/payments', { amount: 1000, method: 'card' }).expect(400);
      expect(res.body.error.code).toBe('validation_failed');
    });

    it('rejects an invalid card number', async () => {
      const res = await client
        .post('/v1/payment-methods', {
          card: {
            number: '4242424242424241',
            expMonth: 12,
            expYear: 2035,
            cvc: '123',
            holderName: 'X Y',
          },
        })
        .expect(400);
      expect(res.body.error.code).toBe('invalid_card_number');
    });
  });

  describe('refunds', () => {
    async function paidPayment(amount: number) {
      const card = await createCard(client, CARDS.approved);
      const { body } = await client
        .post('/v1/payments', { amount, method: 'card', paymentMethodId: card.id })
        .expect(201);
      return body as { id: string };
    }

    it('supports partial refunds until the payment is fully refunded', async () => {
      const payment = await paidPayment(10000);

      const first = await client
        .post(`/v1/payments/${payment.id}/refunds`, { amount: 3000, reason: 'Item faltando' })
        .expect(201);
      expect(first.body).toMatchObject({ object: 'refund', amount: 3000, paymentId: payment.id });

      const partial = await client.get(`/v1/payments/${payment.id}`).expect(200);
      expect(partial.body).toMatchObject({ status: 'paid', amountRefunded: 3000 });

      // No amount: refunds whatever is left.
      await client.post(`/v1/payments/${payment.id}/refunds`).expect(201);

      const full = await client.get(`/v1/payments/${payment.id}`).expect(200);
      expect(full.body).toMatchObject({ status: 'refunded', amountRefunded: 10000 });

      const list = await client.get(`/v1/payments/${payment.id}/refunds`).expect(200);
      expect(list.body.data.map((r: { amount: number }) => r.amount)).toEqual([7000, 3000]);
    });

    it('never refunds more than was paid', async () => {
      const payment = await paidPayment(5000);
      const res = await client
        .post(`/v1/payments/${payment.id}/refunds`, { amount: 5001 })
        .expect(400);
      expect(res.body.error).toMatchObject({ code: 'refund_exceeds_remaining', param: 'amount' });
    });

    it('stays consistent under concurrent refunds', async () => {
      const payment = await paidPayment(10000);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          client.post(`/v1/payments/${payment.id}/refunds`, { amount: 3000 }),
        ),
      );

      // 3 x 3000 fit in 10000; the other two must be refused, never overdrawn.
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect(results.filter((r) => r.status === 400)).toHaveLength(2);

      const res = await client.get(`/v1/payments/${payment.id}`).expect(200);
      expect(res.body.amountRefunded).toBe(9000);
    });

    it('refuses to refund a payment that is not paid', async () => {
      const { body: pending } = await client
        .post('/v1/payments', { amount: 1000, method: 'pix' })
        .expect(201);
      const res = await client.post(`/v1/payments/${pending.id}/refunds`).expect(409);
      expect(res.body.error.code).toBe('payment_not_refundable');
    });
  });

  describe('listing', () => {
    it('paginates with a cursor and filters by status', async () => {
      const merchant = await signup(app);
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const { body } = await merchant
          .post('/v1/payments', { amount: 1000 + i, method: 'pix' })
          .expect(201);
        ids.push(body.id);
      }

      const first = await merchant.get('/v1/payments?limit=2').expect(200);
      expect(first.body.hasMore).toBe(true);
      expect(first.body.data.map((p: { id: string }) => p.id)).toEqual([ids[4], ids[3]]);

      const second = await merchant.get(`/v1/payments?limit=2&startingAfter=${ids[3]}`).expect(200);
      expect(second.body.data.map((p: { id: string }) => p.id)).toEqual([ids[2], ids[1]]);

      const last = await merchant.get(`/v1/payments?limit=2&startingAfter=${ids[1]}`).expect(200);
      expect(last.body).toMatchObject({ hasMore: false });
      expect(last.body.data).toHaveLength(1);

      await merchant.post(`/v1/sandbox/payments/${ids[0]}/pay-pix`).expect(200);
      const paid = await merchant.get('/v1/payments?status=paid').expect(200);
      expect(paid.body.data.map((p: { id: string }) => p.id)).toEqual([ids[0]]);
    });
  });
});
