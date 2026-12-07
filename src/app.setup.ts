import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

const DESCRIPTION = `
Pagamentos via **Pix** e **cartão**, assinaturas recorrentes e webhooks assinados.

**Autenticação**: crie uma conta em \`POST /v1/merchants\` e use a chave retornada no header
\`Authorization: Bearer sk_test_...\`.

**Valores** são sempre inteiros em centavos (R$ 49,90 = \`4990\`).

**Idempotência**: envie \`Idempotency-Key\` em qualquer POST para poder repetir a requisição com segurança.

**Cartões de teste**: \`4242 4242 4242 4242\` aprova, \`4000 0000 0000 0002\` recusa,
\`4000 0000 0000 9995\` recusa por saldo, \`4000 0000 0000 0341\` aprova a primeira cobrança e recusa as renovações.
`;

export function configureApp(app: INestApplication) {
  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableShutdownHooks();
}

export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Payflow API')
    .setDescription(DESCRIPTION)
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'sk_test_...' })
    .addTag('Merchants', 'Account signup and API key')
    .addTag('Payments', 'Pix and card charges, cancellations and refunds')
    .addTag('Customers')
    .addTag('Payment methods', 'Card tokenization')
    .addTag('Plans')
    .addTag('Subscriptions', 'Recurring billing with automatic retries')
    .addTag('Webhooks', 'Signed event notifications')
    .addTag('Events')
    .addTag('Sandbox', 'Simulates the bank side so the whole flow can be tested')
    .addTag('Health')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    customSiteTitle: 'Payflow API',
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
  });
}
