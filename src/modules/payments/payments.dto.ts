import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import { IsMetadata } from '../../common/http/metadata.validator.js';
import { ListQuery } from '../../common/http/pagination.js';
import {
  type CardBrand,
  type Metadata,
  type PaymentStatus,
  paymentStatus,
} from '../../database/schema.js';

export const MAX_AMOUNT = 99_999_999;

export class CreatePaymentDto {
  @ApiProperty({ example: 4990, description: 'Amount in cents. R$ 49,90 is 4990.' })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount: number;

  @ApiProperty({ enum: ['pix', 'card'] })
  @IsIn(['pix', 'card'])
  method: 'pix' | 'card';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional({ example: 'Pedido #1042' })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  description?: string;

  @ApiPropertyOptional({ example: { orderId: '1042' } })
  @IsOptional()
  @IsMetadata()
  metadata?: Metadata;

  @ApiPropertyOptional({ description: 'Required when method is "card".' })
  @ValidateIf((dto: CreatePaymentDto) => dto.method === 'card')
  @IsString()
  paymentMethodId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 12, default: 1, description: 'Card only.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  installments?: number;

  @ApiPropertyOptional({
    minimum: 60,
    maximum: 604_800,
    description: 'Pix only. Seconds until the QR code expires. Defaults to 30 minutes.',
  })
  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(604_800)
  expiresIn?: number;
}

export class ListPaymentsQuery extends ListQuery {
  @ApiPropertyOptional({ enum: paymentStatus.enumValues })
  @IsOptional()
  @IsIn(paymentStatus.enumValues)
  status?: PaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subscriptionId?: string;
}

export class CreateRefundDto {
  @ApiPropertyOptional({ description: 'In cents. Defaults to the whole remaining amount.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount?: number;

  @ApiPropertyOptional({ example: 'Produto devolvido' })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  reason?: string;
}

class PixDetails {
  @ApiProperty({ description: 'Pix "copia e cola" (BR Code). Render it as a QR code.' })
  copyPaste: string;
  @ApiProperty() txid: string;
  @ApiProperty() expiresAt: Date;
}

class CardDetails {
  @ApiProperty({ example: 'visa' }) brand: CardBrand;
  @ApiProperty({ example: '4242' }) last4: string;
  @ApiProperty({ example: 1 }) installments: number;
}

class Failure {
  @ApiProperty({ example: 'insufficient_funds' }) code: string;
  @ApiProperty() message: string;
}

export class PaymentResponse {
  @ApiProperty({ example: 'payment' }) object: 'payment';
  @ApiProperty({ example: 'pay_2nB7xK4mQ9wE1rT6yU3i' }) id: string;
  @ApiProperty({ enum: paymentStatus.enumValues }) status: PaymentStatus;
  @ApiProperty({ enum: ['pix', 'card'] }) method: 'pix' | 'card';
  @ApiProperty({ example: 4990 }) amount: number;
  @ApiProperty({ example: 0 }) amountRefunded: number;
  @ApiProperty({ example: 'BRL' }) currency: string;
  @ApiProperty({ nullable: true }) description: string | null;
  @ApiProperty({ nullable: true }) customerId: string | null;
  @ApiProperty({ nullable: true }) subscriptionId: string | null;
  @ApiProperty({ type: PixDetails, nullable: true }) pix: PixDetails | null;
  @ApiProperty({ type: CardDetails, nullable: true }) card: CardDetails | null;
  @ApiProperty({ type: Failure, nullable: true }) failure: Failure | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) metadata: Metadata;
  @ApiProperty({ nullable: true }) paidAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class RefundResponse {
  @ApiProperty({ example: 'refund' }) object: 'refund';
  @ApiProperty({ example: 're_9kL2mN5bV8cX1zQ4wE7r' }) id: string;
  @ApiProperty() paymentId: string;
  @ApiProperty({ example: 1500 }) amount: number;
  @ApiProperty({ nullable: true }) reason: string | null;
  @ApiProperty() createdAt: Date;
}
