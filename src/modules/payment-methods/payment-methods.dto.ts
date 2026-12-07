import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { CardBrand } from '../../database/schema.js';

export class CardDto {
  @ApiProperty({ example: '4242 4242 4242 4242' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
  @Matches(/^\d{12,19}$/, { message: 'card.number must have 12 to 19 digits' })
  number: string;

  @ApiProperty({ example: 12, minimum: 1, maximum: 12 })
  @IsInt()
  @Min(1)
  @Max(12)
  expMonth: number;

  @ApiProperty({ example: 2030 })
  @IsInt()
  @Min(2000)
  @Max(2100)
  expYear: number;

  @ApiProperty({ example: '123', writeOnly: true })
  @Matches(/^\d{3,4}$/, { message: 'card.cvc must have 3 or 4 digits' })
  cvc: string;

  @ApiProperty({ example: 'MARIA OLIVEIRA' })
  @IsString()
  @Length(2, 60)
  holderName: string;
}

export class CreatePaymentMethodDto {
  @ApiPropertyOptional({
    description: 'Attach the card to a customer (required for subscriptions).',
  })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiProperty({ type: CardDto })
  @ValidateNested()
  @Type(() => CardDto)
  card: CardDto;
}

export class PaymentMethodResponse {
  @ApiProperty({ example: 'payment_method' }) object: 'payment_method';
  @ApiProperty({ example: 'pm_7hQ2wE9rT4yU1iO6pA3s' }) id: string;
  @ApiProperty({ nullable: true }) customerId: string | null;
  @ApiProperty({ example: 'card' }) type: 'card';
  @ApiProperty({
    example: { brand: 'visa', last4: '4242', expMonth: 12, expYear: 2030, holderName: 'MARIA' },
  })
  card: {
    brand: CardBrand;
    last4: string;
    expMonth: number;
    expYear: number;
    holderName: string;
  };
  @ApiProperty() createdAt: Date;
}
