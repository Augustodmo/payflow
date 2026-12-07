import { Global, Module } from '@nestjs/common';
import { WebhookDispatcher } from '../webhooks/webhook.dispatcher.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import { UnitOfWork } from './unit-of-work.js';

@Global()
@Module({
  controllers: [EventsController],
  providers: [EventsService, UnitOfWork, WebhookDispatcher],
  exports: [EventsService, UnitOfWork, WebhookDispatcher],
})
export class EventsModule {}
