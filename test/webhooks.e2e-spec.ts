import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { verify } from '../src/modules/webhooks/signature.js';
import { type Client, createTestApp, eventually, signup, webhookReceiver } from './helpers.js';

describe('Webhooks', () => {
  let app: INestApplication;
  let client: Client;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    client = await signup(app);
  });

  afterAll(() => app.close());

  it('delivers subscribed events with a verifiable signature', async () => {
    const receiver = await webhookReceiver();
    try {
      const { body: endpoint } = await client
        .post('/v1/webhook-endpoints', { url: receiver.url, events: ['payment.paid'] })
        .expect(201);
      expect(endpoint.secret).toMatch(/^whsec_/);

      const { body: payment } = await client
        .post('/v1/payments', { amount: 1990, method: 'pix' })
        .expect(201);
      await client.post(`/v1/sandbox/payments/${payment.id}/pay-pix`).expect(200);

      const [hook] = await eventually(async () => {
        expect(receiver.received).toHaveLength(1);
        return receiver.received;
      });

      // payment.created was not subscribed, so only payment.paid arrives.
      expect(hook?.body).toMatchObject({
        object: 'event',
        type: 'payment.paid',
        data: { id: payment.id, status: 'paid' },
      });
      expect(
        verify(endpoint.secret, hook?.raw as string, hook?.headers['payflow-signature'] as string),
      ).toBe(true);
      expect(
        verify('whsec_wrong', hook?.raw as string, hook?.headers['payflow-signature'] as string),
      ).toBe(false);

      const deliveries = await eventually(async () => {
        const res = await client.get(`/v1/webhook-endpoints/${endpoint.id}/deliveries`).expect(200);
        expect(res.body.data[0]?.status).toBe('succeeded');
        return res.body.data;
      });
      expect(deliveries[0]).toMatchObject({
        eventType: 'payment.paid',
        attempts: 1,
        lastResponseStatus: 200,
      });
    } finally {
      await receiver.close();
    }
  });

  it('records failed attempts and keeps the delivery pending for retry', async () => {
    const receiver = await webhookReceiver(500);
    try {
      const { body: endpoint } = await client
        .post('/v1/webhook-endpoints', { url: receiver.url })
        .expect(201);
      await client.post('/v1/payments', { amount: 1000, method: 'pix' }).expect(201);

      const [delivery] = await eventually(async () => {
        const res = await client.get(`/v1/webhook-endpoints/${endpoint.id}/deliveries`).expect(200);
        expect(res.body.data[0]?.attempts).toBe(1);
        return res.body.data;
      });

      expect(delivery).toMatchObject({
        status: 'pending',
        lastResponseStatus: 500,
        lastError: 'Endpoint answered HTTP 500',
      });
    } finally {
      await receiver.close();
    }
  });

  it('stops delivering to a disabled endpoint', async () => {
    const receiver = await webhookReceiver();
    try {
      const { body: endpoint } = await client
        .post('/v1/webhook-endpoints', { url: receiver.url })
        .expect(201);
      const disabled = await client.del(`/v1/webhook-endpoints/${endpoint.id}`).expect(200);
      expect(disabled.body).toMatchObject({ active: false });
      expect(disabled.body.secret).toBeUndefined();

      await client.post('/v1/payments', { amount: 1000, method: 'pix' }).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(receiver.received).toHaveLength(0);
    } finally {
      await receiver.close();
    }
  });

  it('validates the endpoint', async () => {
    const res = await client
      .post('/v1/webhook-endpoints', { url: 'not a url', events: ['payment.teleported'] })
      .expect(400);
    expect(res.body.error.details).toHaveLength(2);
  });

  it('exposes a health check without authentication', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', checks: { database: 'up', redis: 'up' } });
  });
});
