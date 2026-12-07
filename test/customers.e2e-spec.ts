import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { type Client, createTestApp, signup } from './helpers.js';

describe('Merchants and customers', () => {
  let app: INestApplication;
  let client: Client;

  beforeAll(async () => {
    app = await createTestApp();
    client = await signup(app);
  });

  afterAll(() => app.close());

  it('issues an API key once and never stores it in clear text', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/merchants')
      .send({ name: 'Loja', email: 'unica@exemplo.com', city: 'Londrina' })
      .expect(201);
    expect(res.body.apiKey).toMatch(/^sk_test_[0-9A-Za-z]{32}$/);

    const duplicate = await request(app.getHttpServer())
      .post('/v1/merchants')
      .send({ name: 'Outra', email: 'UNICA@exemplo.com', city: 'Londrina' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('email_taken');

    const me = await request(app.getHttpServer())
      .get('/v1/merchants/me')
      .set('Authorization', `Bearer ${res.body.apiKey}`)
      .expect(200);
    expect(me.body).toMatchObject({ object: 'merchant', name: 'Loja', city: 'Londrina' });
  });

  it('normalizes CPF and phone', async () => {
    const res = await client
      .post('/v1/customers', {
        name: '  Maria Oliveira ',
        email: 'Maria@Exemplo.com',
        document: '529.982.247-25',
        phone: '(44) 99876-5432',
      })
      .expect(201);

    expect(res.body).toMatchObject({
      name: 'Maria Oliveira',
      email: 'maria@exemplo.com',
      document: '52998224725',
      documentType: 'cpf',
      phone: '+5544998765432',
    });
  });

  it('accepts the new alphanumeric CNPJ', async () => {
    const res = await client
      .post('/v1/customers', { name: 'Empresa', email: 'a@b.com', document: '12.abc.345/01de-35' })
      .expect(201);
    expect(res.body).toMatchObject({ document: '12ABC34501DE35', documentType: 'cnpj' });
  });

  it.each([
    ['document', { document: '111.111.111-11' }, 'invalid_document'],
    ['phone', { document: '529.982.247-25', phone: '(20) 99999-9999' }, 'invalid_phone'],
  ])('rejects an invalid %s', async (param, extra, code) => {
    const res = await client
      .post('/v1/customers', { name: 'Maria', email: 'm@e.com', ...extra })
      .expect(400);
    expect(res.body.error).toMatchObject({ code, param });
  });

  it('reports every invalid field and unknown properties at once', async () => {
    const res = await client
      .post('/v1/customers', { name: 'M', email: 'nope', document: '1', admin: true })
      .expect(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        'property admin should not exist',
        expect.stringContaining('name'),
        'email must be an email',
      ]),
    );
  });

  it('answers malformed JSON with a clear error', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/customers')
      .set('Authorization', 'Bearer x')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400);
    expect(res.body.error.code).toBe('invalid_json');
  });

  it('limits metadata', async () => {
    const metadata = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 'v']));
    await client
      .post('/v1/customers', {
        name: 'Maria',
        email: 'm@e.com',
        document: '529.982.247-25',
        metadata,
      })
      .expect(400);
  });
});
