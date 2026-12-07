import type { INestApplication } from '@nestjs/common';
import { type Client, createTestApp, signup } from './helpers.js';

describe('Idempotency', () => {
  let app: INestApplication;
  let client: Client;

  beforeAll(async () => {
    app = await createTestApp();
    client = await signup(app);
  });

  afterAll(() => app.close());

  const body = { amount: 4990, method: 'pix', description: 'Pedido #7' };

  it('returns the original response when a request is retried', async () => {
    const first = await client
      .post('/v1/payments', body)
      .set('Idempotency-Key', 'order-7')
      .expect(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();

    const retry = await client
      .post('/v1/payments', body)
      .set('Idempotency-Key', 'order-7')
      .expect(201);

    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body).toEqual(first.body);

    const list = await client.get('/v1/payments').expect(200);
    expect(list.body.data.filter((p: { id: string }) => p.id === first.body.id)).toHaveLength(1);
    expect(list.body.data).toHaveLength(1);
  });

  it('treats a body with the same fields in another order as the same request', async () => {
    await client
      .post('/v1/payments', { amount: 100, method: 'pix' })
      .set('Idempotency-Key', 'order-order')
      .expect(201);
    const retry = await client
      .post('/v1/payments', { method: 'pix', amount: 100 })
      .set('Idempotency-Key', 'order-order')
      .expect(201);
    expect(retry.headers['idempotent-replayed']).toBe('true');
  });

  it('refuses to reuse a key for a different request', async () => {
    await client.post('/v1/payments', body).set('Idempotency-Key', 'order-8').expect(201);

    const res = await client
      .post('/v1/payments', { ...body, amount: 5000 })
      .set('Idempotency-Key', 'order-8')
      .expect(422);
    expect(res.body.error).toMatchObject({
      type: 'idempotency_error',
      code: 'idempotency_key_reused',
    });
  });

  it('scopes keys per merchant', async () => {
    const other = await signup(app);
    await client.post('/v1/payments', body).set('Idempotency-Key', 'shared-key').expect(201);
    const res = await other
      .post('/v1/payments', body)
      .set('Idempotency-Key', 'shared-key')
      .expect(201);
    expect(res.headers['idempotent-replayed']).toBeUndefined();
  });

  it('replays client errors too, so a retry gets the same answer', async () => {
    const first = await client
      .post('/v1/payments', { amount: 1000, method: 'card', paymentMethodId: 'pm_missing' })
      .set('Idempotency-Key', 'bad-card')
      .expect(404);

    const retry = await client
      .post('/v1/payments', { amount: 1000, method: 'card', paymentMethodId: 'pm_missing' })
      .set('Idempotency-Key', 'bad-card')
      .expect(404);

    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body).toEqual(first.body);
  });

  it('creates exactly one payment when the same request arrives at the same time', async () => {
    const merchant = await signup(app);

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        merchant.post('/v1/payments', body).set('Idempotency-Key', 'double-click'),
      ),
    );

    const created = results.filter((r) => r.status === 201);
    const inProgress = results.filter((r) => r.status === 409);
    expect(created.length + inProgress.length).toBe(8);
    expect(new Set(created.map((r) => r.body.id)).size).toBe(1);
    for (const res of inProgress) {
      expect(res.body.error.code).toBe('idempotency_request_in_progress');
    }

    const list = await merchant.get('/v1/payments').expect(200);
    expect(list.body.data).toHaveLength(1);
  });

  it('does nothing special without the header', async () => {
    const merchant = await signup(app);
    await merchant.post('/v1/payments', body).expect(201);
    await merchant.post('/v1/payments', body).expect(201);

    const list = await merchant.get('/v1/payments').expect(200);
    expect(list.body.data).toHaveLength(2);
  });

  it('validates the key length', async () => {
    const res = await client
      .post('/v1/payments', body)
      .set('Idempotency-Key', 'x'.repeat(256))
      .expect(400);
    expect(res.body.error.code).toBe('invalid_idempotency_key');
  });
});
