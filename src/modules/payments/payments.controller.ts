import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import {
  CreatePaymentDto,
  CreateRefundDto,
  ListPaymentsQuery,
  PaymentResponse,
  RefundResponse,
} from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

const IdempotencyHeader = ApiHeader({
  name: 'Idempotency-Key',
  required: false,
  description:
    'Retrying with the same key returns the original response instead of charging twice.',
});

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('v1/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @IdempotencyHeader
  @ApiOperation({
    summary: 'Create a Pix or card payment',
    description:
      'Pix payments start as "pending" and carry a BR Code. Card payments are authorized and captured right away, ending as "paid" or "failed".',
  })
  @ApiCreatedResponse({ type: PaymentResponse })
  create(@CurrentMerchant() merchant: AuthenticatedMerchant, @Body() dto: CreatePaymentDto) {
    return this.payments.create(merchant, dto);
  }

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant, @Query() query: ListPaymentsQuery) {
    return this.payments.list(merchant.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: PaymentResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.payments.get(merchant.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @IdempotencyHeader
  @ApiOperation({ summary: 'Cancel a pending Pix payment' })
  @ApiOkResponse({ type: PaymentResponse })
  cancel(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.payments.cancel(merchant.id, id);
  }

  @Post(':id/refunds')
  @IdempotencyHeader
  @ApiOperation({ summary: 'Refund a payment, fully or partially' })
  @ApiCreatedResponse({ type: RefundResponse })
  refund(
    @CurrentMerchant() merchant: AuthenticatedMerchant,
    @Param('id') id: string,
    @Body() dto: CreateRefundDto,
  ) {
    return this.payments.refund(merchant.id, id, dto);
  }

  @Get(':id/refunds')
  listRefunds(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.payments.listRefunds(merchant.id, id);
  }
}
