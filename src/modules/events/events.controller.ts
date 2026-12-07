import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { CurrentMerchant } from '../../common/auth/decorators.js';
import { ListQuery } from '../../common/http/pagination.js';
import { EVENT_TYPES } from './event-types.js';
import { EventsService } from './events.service.js';

class ListEventsQuery extends ListQuery {
  @ApiPropertyOptional({ enum: EVENT_TYPES })
  @IsOptional()
  @IsIn(EVENT_TYPES)
  type?: string;
}

@ApiTags('Events')
@ApiBearerAuth()
@Controller('v1/events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(@CurrentMerchant() merchant: AuthenticatedMerchant, @Query() query: ListEventsQuery) {
    return this.events.list(merchant.id, query);
  }

  @Get(':id')
  get(@CurrentMerchant() merchant: AuthenticatedMerchant, @Param('id') id: string) {
    return this.events.get(merchant.id, id);
  }
}
