import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant, Public } from '../../common/auth/decorators.js';
import { CreateMerchantDto, MerchantResponse, MerchantSignupResponse } from './merchants.dto.js';
import { MerchantsService } from './merchants.service.js';

@ApiTags('Merchants')
@Controller('v1/merchants')
export class MerchantsController {
  constructor(private readonly merchants: MerchantsService) {}

  @Post()
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiCreatedResponse({ type: MerchantSignupResponse })
  signup(@Body() dto: CreateMerchantDto) {
    return this.merchants.signup(dto);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ type: MerchantResponse })
  me(@CurrentMerchant() merchant: AuthenticatedMerchant) {
    return this.merchants.get(merchant.id);
  }
}
