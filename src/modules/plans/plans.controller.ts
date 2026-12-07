import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { ListQuery } from '../../common/http/pagination.js';
import { CreatePlanDto, PlanResponse } from './plans.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('Plans')
@ApiBearerAuth()
@Controller('v1/plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Post()
  @ApiCreatedResponse({ type: PlanResponse })
  create(@CurrentMerchant() merchant: AuthenticatedMerchant, @Body() dto: CreatePlanDto) {
    return this.plans.create(merchant.id, dto);
  }

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant, @Query() query: ListQuery) {
    return this.plans.list(merchant.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: PlanResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.plans.get(merchant.id, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @ApiOkResponse({ type: PlanResponse })
  archive(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.plans.archive(merchant.id, id);
  }
}
