import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database } from '../../database/database.module.js';
import { type Merchant, merchants } from '../../database/schema.js';
import { ApiKeysService } from './api-keys.service.js';
import type {
  CreateMerchantDto,
  MerchantResponse,
  MerchantSignupResponse,
} from './merchants.dto.js';

export function presentMerchant(merchant: Merchant): MerchantResponse {
  return {
    object: 'merchant',
    id: merchant.id,
    name: merchant.name,
    email: merchant.email,
    city: merchant.city,
    createdAt: merchant.createdAt,
  };
}

@Injectable()
export class MerchantsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async signup(dto: CreateMerchantDto): Promise<MerchantSignupResponse> {
    return this.db.transaction(async (tx) => {
      const [merchant] = await tx
        .insert(merchants)
        .values({ id: newId('mer'), ...dto })
        .onConflictDoNothing({ target: merchants.email })
        .returning();

      if (!merchant) {
        throw ApiError.conflict('email_taken', 'A merchant with this e-mail already exists.');
      }

      const apiKey = await this.apiKeys.issue(tx, merchant.id);
      return { merchant: presentMerchant(merchant), apiKey };
    });
  }

  async get(id: string): Promise<MerchantResponse> {
    const [merchant] = await this.db.select().from(merchants).where(eq(merchants.id, id));
    if (!merchant) throw ApiError.notFound('merchant', id);
    return presentMerchant(merchant);
  }
}
