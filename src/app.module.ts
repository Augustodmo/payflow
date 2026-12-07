import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiKeyGuard } from './common/auth/api-key.guard.js';
import { ApiExceptionFilter } from './common/http/exception.filter.js';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor.js';
import { IdempotencyModule } from './common/idempotency/idempotency.module.js';
import { ENV, type Env } from './config/env.js';
import { CoreModule } from './core.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { HealthController } from './modules/health/health.controller.js';
import { MerchantsModule } from './modules/merchants/merchants.module.js';
import { PaymentMethodsModule } from './modules/payment-methods/payment-methods.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { PlansModule } from './modules/plans/plans.module.js';
import { SandboxModule } from './modules/sandbox/sandbox.module.js';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module.js';
import { WebhooksModule } from './modules/webhooks/webhooks.module.js';

@Module({
  imports: [
    CoreModule,
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        throttlers: [{ ttl: 60_000, limit: 300 }],
        skipIf: () => env.NODE_ENV === 'test',
      }),
    }),
    IdempotencyModule,
    MerchantsModule,
    CustomersModule,
    PaymentMethodsModule,
    PaymentsModule,
    PlansModule,
    SubscriptionsModule,
    WebhooksModule,
    SandboxModule,
  ],
  controllers: [HealthController],
  providers: [
    // Guards run in this order: rate limit first, then authentication.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
