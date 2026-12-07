import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module.js';
import { SandboxController } from './sandbox.controller.js';

@Module({
  imports: [PaymentsModule, SubscriptionsModule],
  controllers: [SandboxController],
})
export class SandboxModule {}
