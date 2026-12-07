import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length } from 'class-validator';
import { IsMetadata } from '../../common/http/metadata.validator.js';
import type { Metadata } from '../../database/schema.js';

export class CreateCustomerDto {
  @ApiProperty({ example: 'Maria Oliveira' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiProperty({ example: 'maria@exemplo.com.br' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @ApiProperty({
    example: '529.982.247-25',
    description: 'CPF or CNPJ, with or without punctuation. Alphanumeric CNPJs are accepted.',
  })
  @IsString()
  document: string;

  @ApiPropertyOptional({ example: '(44) 99876-5432' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: { crmId: '8812' } })
  @IsOptional()
  @IsMetadata()
  metadata?: Metadata;
}

export class CustomerResponse {
  @ApiProperty({ example: 'customer' }) object: 'customer';
  @ApiProperty({ example: 'cus_4kP9sQ2mXvT7bN1cR8dE' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ example: '52998224725' }) document: string;
  @ApiProperty({ enum: ['cpf', 'cnpj'] }) documentType: 'cpf' | 'cnpj';
  @ApiProperty({ example: '+5544998765432', nullable: true }) phone: string | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) metadata: Metadata;
  @ApiProperty() createdAt: Date;
}
