import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPaymentRequiredResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import {
  CancelSubscriptionDto,
  CreateSubscriptionDto,
  ListSubscriptionsQuery,
  SubscriptionResponse,
} from './subscriptions.dto.js';
import { SubscriptionsService } from './subscriptions.service.js';

@ApiTags('Subscriptions')
@ApiBearerAuth()
@Controller('v1/subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Post()
  @ApiOperation({
    summary: 'Subscribe a customer to a plan',
    description:
      'Charges the first period immediately unless the plan has a trial. Renewal failures are retried after 1, 3 and 5 days before the subscription is canceled.',
  })
  @ApiCreatedResponse({ type: SubscriptionResponse })
  @ApiPaymentRequiredResponse({ description: 'The first charge was declined.' })
  create(@CurrentMerchant() merchant: AuthenticatedMerchant, @Body() dto: CreateSubscriptionDto) {
    return this.subscriptions.create(merchant.id, dto);
  }

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant, @Query() query: ListSubscriptionsQuery) {
    return this.subscriptions.list(merchant.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: SubscriptionResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.subscriptions.get(merchant.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOkResponse({ type: SubscriptionResponse })
  cancel(
    @CurrentMerchant() merchant: AuthenticatedMerchant,
    @Param('id') id: string,
    @Body() dto: CancelSubscriptionDto,
  ) {
    return this.subscriptions.cancel(merchant.id, id, dto);
  }
}
