import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import { ListQuery } from '../../common/http/pagination.js';
import { type SubscriptionStatus, subscriptionStatus } from '../../database/schema.js';

export class CreateSubscriptionDto {
  @ApiProperty()
  @IsString()
  customerId: string;

  @ApiProperty()
  @IsString()
  planId: string;

  @ApiProperty({ description: 'A card attached to the same customer.' })
  @IsString()
  paymentMethodId: string;
}

export class CancelSubscriptionDto {
  @ApiPropertyOptional({
    default: true,
    description: 'Keep access until the end of the paid period instead of canceling now.',
  })
  @IsOptional()
  @IsBoolean()
  atPeriodEnd?: boolean;
}

export class ListSubscriptionsQuery extends ListQuery {
  @ApiPropertyOptional({ enum: subscriptionStatus.enumValues })
  @IsOptional()
  @IsIn(subscriptionStatus.enumValues)
  status?: SubscriptionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;
}

export class SubscriptionResponse {
  @ApiProperty({ example: 'subscription' }) object: 'subscription';
  @ApiProperty({ example: 'sub_6tY1uI8oP3aS5dF0gH2j' }) id: string;
  @ApiProperty({ enum: subscriptionStatus.enumValues }) status: SubscriptionStatus;
  @ApiProperty() customerId: string;
  @ApiProperty() planId: string;
  @ApiProperty() paymentMethodId: string;
  @ApiProperty() currentPeriodStart: Date;
  @ApiProperty() currentPeriodEnd: Date;
  @ApiProperty() cancelAtPeriodEnd: boolean;
  @ApiProperty({ nullable: true }) canceledAt: Date | null;
  @ApiProperty({
    nullable: true,
    enum: ['requested_by_merchant', 'canceled_at_period_end', 'payment_failed'],
  })
  cancellationReason: string | null;
  @ApiProperty({ description: 'Consecutive failed renewal charges.' }) failedAttempts: number;
  @ApiProperty({ nullable: true }) nextRetryAt: Date | null;
  @ApiProperty() createdAt: Date;
}
