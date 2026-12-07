import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { ListQuery } from '../../common/http/pagination.js';
import { WebhookEndpointsService } from './webhook-endpoints.service.js';
import { CreateWebhookEndpointDto, WebhookEndpointResponse } from './webhooks.dto.js';

@ApiTags('Webhooks')
@ApiBearerAuth()
@Controller('v1/webhook-endpoints')
export class WebhooksController {
  constructor(private readonly endpoints: WebhookEndpointsService) {}

  @Post()
  @ApiOperation({
    summary: 'Register a URL to receive events',
    description:
      'Every request carries a Payflow-Signature header (HMAC-SHA256 with the endpoint secret). Verify it before trusting the payload.',
  })
  @ApiCreatedResponse({ type: WebhookEndpointResponse })
  create(
    @CurrentMerchant() merchant: AuthenticatedMerchant,
    @Body() dto: CreateWebhookEndpointDto,
  ) {
    return this.endpoints.create(merchant.id, dto);
  }

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant) {
    return this.endpoints.list(merchant.id);
  }

  @Get(':id')
  @ApiOkResponse({ type: WebhookEndpointResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.endpoints.get(merchant.id, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Disable an endpoint (its delivery history is kept)' })
  @ApiOkResponse({ type: WebhookEndpointResponse })
  disable(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.endpoints.disable(merchant.id, id);
  }

  @Get(':id/deliveries')
  @ApiOperation({ summary: 'Delivery attempts for an endpoint, newest first' })
  deliveries(
    @CurrentMerchant() merchant: AuthenticatedMerchant,
    @Param('id') id: string,
    @Query() query: ListQuery,
  ) {
    return this.endpoints.listDeliveries(merchant.id, id, query);
  }
}
