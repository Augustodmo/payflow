import { Module } from '@nestjs/common';
import { WebhookSender } from './webhook.sender.js';
import { WebhookEndpointsService } from './webhook-endpoints.service.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({
  controllers: [WebhooksController],
  providers: [WebhookEndpointsService, WebhookSender],
  exports: [WebhookSender],
})
export class WebhooksModule {}
