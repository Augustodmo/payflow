import {
  type CanActivate,
  Controller,
  HttpCode,
  Inject,
  Injectable,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { ApiError } from '../../common/errors.js';
import { ENV, type Env } from '../../config/env.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SubscriptionBillingService } from '../subscriptions/subscription-billing.service.js';

@Injectable()
class SandboxEnabledGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(): boolean {
    if (!this.env.SANDBOX_ENABLED) {
      throw new ApiError(404, 'not_found_error', 'route_not_found', 'Sandbox is disabled.');
    }
    return true;
  }
}

/**
 * Routes that play the part of the outside world (the payer's bank, the
 * passage of time), so the whole flow can be tried without real money.
 */
@ApiTags('Sandbox')
@ApiBearerAuth()
@UseGuards(SandboxEnabledGuard)
@Controller('v1/sandbox')
export class SandboxController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly billing: SubscriptionBillingService,
  ) {}

  @Post('payments/:id/pay-pix')
  @HttpCode(200)
  @ApiOperation({ summary: 'Simulate the customer paying a pending Pix charge' })
  payPix(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.payments.confirmPix(merchant.id, id);
  }

  @Post('subscriptions/:id/renew')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Run the renewal of a subscription now',
    description:
      'Charges the next period immediately. With the 4000 0000 0000 0341 card, each call is one failed attempt of the retry schedule.',
  })
  renew(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.billing.renewNow(merchant.id, id);
  }
}
