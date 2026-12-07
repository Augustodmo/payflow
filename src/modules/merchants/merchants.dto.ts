import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateMerchantDto {
  @ApiProperty({ example: 'Café do Augusto' })
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiProperty({ example: 'financeiro@cafedoaugusto.com.br' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Maringá', description: 'Printed on Pix QR codes.' })
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  city: string;
}

export class MerchantResponse {
  @ApiProperty({ example: 'merchant' }) object: 'merchant';
  @ApiProperty({ example: 'mer_8fJ2kLmN0pQrStUvWxYz' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty() city: string;
  @ApiProperty() createdAt: Date;
}

export class MerchantSignupResponse {
  @ApiProperty({ type: MerchantResponse }) merchant: MerchantResponse;

  @ApiProperty({
    example: 'sk_test_3hT9...',
    description: 'Shown only once. Store it somewhere safe.',
  })
  apiKey: string;
}
