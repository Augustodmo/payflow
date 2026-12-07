import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { type PaymentMethod, paymentMethods } from '../../database/schema.js';
import { CustomersService } from '../customers/customers.service.js';
import { detectBrand, isExpired, passesLuhn, sandboxOutcomeFor } from './card.js';
import type { CreatePaymentMethodDto, PaymentMethodResponse } from './payment-methods.dto.js';

export function presentPaymentMethod(method: PaymentMethod): PaymentMethodResponse {
  return {
    object: 'payment_method',
    id: method.id,
    customerId: method.customerId,
    type: 'card',
    card: {
      brand: method.brand,
      last4: method.last4,
      expMonth: method.expMonth,
      expYear: method.expYear,
      holderName: method.holderName,
    },
    createdAt: method.createdAt,
  };
}

@Injectable()
export class PaymentMethodsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly customers: CustomersService,
  ) {}

  /**
   * Tokenizes a card. The number and CVC are used for validation and then
   * dropped; only brand, last 4 digits and a fingerprint are persisted.
   */
  async create(merchantId: string, dto: CreatePaymentMethodDto): Promise<PaymentMethodResponse> {
    const { card } = dto;

    if (!passesLuhn(card.number)) {
      throw ApiError.invalid('invalid_card_number', 'The card number is invalid.', 'card.number');
    }
    if (isExpired(card.expMonth, card.expYear)) {
      throw ApiError.invalid('expired_card', 'The card has expired.', 'card.expYear');
    }
    if (dto.customerId) {
      await this.customers.find(this.db, merchantId, dto.customerId);
    }

    const [method] = await this.db
      .insert(paymentMethods)
      .values({
        id: newId('pm'),
        merchantId,
        customerId: dto.customerId ?? null,
        brand: detectBrand(card.number),
        last4: card.number.slice(-4),
        expMonth: card.expMonth,
        expYear: card.expYear,
        holderName: card.holderName.trim().toUpperCase(),
        fingerprint: createHash('sha256').update(card.number).digest('hex'),
        sandboxOutcome: sandboxOutcomeFor(card.number),
      })
      .returning();

    return presentPaymentMethod(method as PaymentMethod);
  }

  async get(merchantId: string, id: string): Promise<PaymentMethodResponse> {
    return presentPaymentMethod(await this.find(this.db, merchantId, id));
  }

  async find(executor: Executor, merchantId: string, id: string): Promise<PaymentMethod> {
    const [method] = await executor
      .select()
      .from(paymentMethods)
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.merchantId, merchantId)));

    if (!method) throw ApiError.notFound('payment_method', id);
    return method;
  }
}
