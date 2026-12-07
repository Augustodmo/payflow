import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { CreatePaymentMethodDto, PaymentMethodResponse } from './payment-methods.dto.js';
import { PaymentMethodsService } from './payment-methods.service.js';

@ApiTags('Payment methods')
@ApiBearerAuth()
@Controller('v1/payment-methods')
export class PaymentMethodsController {
  constructor(private readonly paymentMethods: PaymentMethodsService) {}

  @Post()
  @ApiCreatedResponse({ type: PaymentMethodResponse })
  create(@CurrentMerchant() merchant: AuthenticatedMerchant, @Body() dto: CreatePaymentMethodDto) {
    return this.paymentMethods.create(merchant.id, dto);
  }

  @Get(':id')
  @ApiOkResponse({ type: PaymentMethodResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.paymentMethods.get(merchant.id, id);
  }
}
