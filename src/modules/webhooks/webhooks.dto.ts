import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsOptional, IsUrl, MaxLength } from 'class-validator';
import { EVENT_TYPES } from '../events/event-types.js';

const SUBSCRIBABLE = ['*', ...EVENT_TYPES];

export class CreateWebhookEndpointDto {
  @ApiProperty({ example: 'https://minhaloja.com.br/webhooks/payflow' })
  @MaxLength(2048)
  @IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] })
  url: string;

  @ApiPropertyOptional({
    example: ['payment.paid', 'payment.failed'],
    default: ['*'],
    description: 'Event types to receive. "*" means all.',
    enum: SUBSCRIBABLE,
    isArray: true,
  })
  @IsOptional()
  @ArrayMinSize(1)
  @ArrayMaxSize(SUBSCRIBABLE.length)
  @IsIn(SUBSCRIBABLE, { each: true })
  events?: string[];
}

export class WebhookEndpointResponse {
  @ApiProperty({ example: 'webhook_endpoint' }) object: 'webhook_endpoint';
  @ApiProperty({ example: 'we_1aS2dF3gH4jK5lZ6xC7v' }) id: string;
  @ApiProperty() url: string;
  @ApiProperty({ example: ['*'] }) events: string[];
  @ApiProperty() active: boolean;
  @ApiPropertyOptional({
    example: 'whsec_...',
    description: 'Only returned when the endpoint is created. Used to verify signatures.',
  })
  secret?: string;
  @ApiProperty() createdAt: Date;
}

export class WebhookDeliveryResponse {
  @ApiProperty({ example: 'webhook_delivery' }) object: 'webhook_delivery';
  @ApiProperty() id: string;
  @ApiProperty() eventId: string;
  @ApiProperty() eventType: string;
  @ApiProperty({ enum: ['pending', 'succeeded', 'failed'] }) status: string;
  @ApiProperty() attempts: number;
  @ApiProperty({ nullable: true }) lastResponseStatus: number | null;
  @ApiProperty({ nullable: true }) lastError: string | null;
  @ApiProperty({ nullable: true }) lastAttemptAt: Date | null;
  @ApiProperty({ nullable: true }) deliveredAt: Date | null;
  @ApiProperty() createdAt: Date;
}
