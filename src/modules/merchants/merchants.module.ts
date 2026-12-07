import { Module } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service.js';
import { MerchantsController } from './merchants.controller.js';
import { MerchantsService } from './merchants.service.js';

@Module({
  controllers: [MerchantsController],
  providers: [MerchantsService, ApiKeysService],
  exports: [ApiKeysService],
})
export class MerchantsModule {}
