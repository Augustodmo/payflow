import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { type PlanInterval, planInterval } from '../../database/schema.js';
import { MAX_AMOUNT } from '../payments/payments.dto.js';

export class CreatePlanDto {
  @ApiProperty({ example: 'Pro mensal' })
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiProperty({ example: 2990, description: 'In cents.' })
  @IsInt()
  @Min(100)
  @Max(MAX_AMOUNT)
  amount: number;

  @ApiProperty({ enum: planInterval.enumValues })
  @IsIn(planInterval.enumValues)
  interval: PlanInterval;

  @ApiPropertyOptional({ minimum: 1, maximum: 12, default: 1, example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  intervalCount?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 365, default: 0, example: 7 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  trialDays?: number;
}

export class PlanResponse {
  @ApiProperty({ example: 'plan' }) object: 'plan';
  @ApiProperty({ example: 'plan_3vB8nM1kL6jH9gF2dS5a' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ example: 2990 }) amount: number;
  @ApiProperty({ example: 'BRL' }) currency: string;
  @ApiProperty({ enum: planInterval.enumValues }) interval: PlanInterval;
  @ApiProperty() intervalCount: number;
  @ApiProperty() trialDays: number;
  @ApiProperty() active: boolean;
  @ApiProperty() createdAt: Date;
}
