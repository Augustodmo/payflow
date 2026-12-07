import { randomUUID } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { TEST_ENV } from './env.js';

Object.assign(process.env, TEST_ENV);

/** The HTTP API plus the queue workers, wired exactly as in production. */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, JobsModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

/** A supertest client already authenticated as a brand-new merchant. */
export async function signup(app: INestApplication, name = 'Loja Teste') {
  const res = await request(app.getHttpServer())
    .post('/v1/merchants')
    .send({ name, email: `${randomUUID()}@exemplo.com`, city: 'Maringá' })
    .expect(201);

  const auth = `Bearer ${res.body.apiKey}`;
  const http = app.getHttpServer();

  return {
    merchant: res.body.merchant as { id: string },
    get: (url: string) => request(http).get(url).set('Authorization', auth),
    post: (url: string, body: object = {}) =>
      request(http).post(url).set('Authorization', auth).send(body),
    del: (url: string) => request(http).delete(url).set('Authorization', auth),
  };
}

export type Client = Awaited<ReturnType<typeof signup>>;

export const CARDS = {
  approved: '4242424242424242',
  declined: '4000000000000002',
  insufficientFunds: '4000000000009995',
  declinesRenewals: '4000000000000341',
};

export async function createCustomer(client: Client) {
  const res = await client
    .post('/v1/customers', {
      name: 'Maria Oliveira',
      email: 'maria@exemplo.com',
      document: '529.982.247-25',
    })
    .expect(201);
  return res.body as { id: string };
}

export async function createCard(client: Client, number: string, customerId?: string) {
  const res = await client
    .post('/v1/payment-methods', {
      customerId,
      card: { number, expMonth: 12, expYear: 2035, cvc: '123', holderName: 'Maria Oliveira' },
    })
    .expect(201);
  return res.body as { id: string };
}

/** Polls until the assertion passes; used for work done asynchronously by the workers. */
export async function eventually<T>(fn: () => Promise<T>, timeoutMs = 8000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw lastError;
}

export interface ReceivedWebhook {
  headers: IncomingHttpHeaders;
  raw: string;
  body: { id: string; type: string; data: Record<string, unknown> };
}

/** A local HTTP server standing in for the merchant's webhook endpoint. */
export async function webhookReceiver(status = 200) {
  const received: ReceivedWebhook[] = [];

  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      received.push({ headers: req.headers, raw, body: JSON.parse(raw) });
      res.writeHead(status).end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/webhooks`,
    received,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
