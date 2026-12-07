import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { ListQuery } from '../../common/http/pagination.js';
import { CreateCustomerDto, CustomerResponse } from './customers.dto.js';
import { CustomersService } from './customers.service.js';

@ApiTags('Customers')
@ApiBearerAuth()
@Controller('v1/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @ApiCreatedResponse({ type: CustomerResponse })
  create(@CurrentMerchant() merchant: AuthenticatedMerchant, @Body() dto: CreateCustomerDto) {
    return this.customers.create(merchant.id, dto);
  }

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant, @Query() query: ListQuery) {
    return this.customers.list(merchant.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: CustomerResponse })
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.customers.get(merchant.id, id);
  }
}
