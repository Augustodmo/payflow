import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { ApiError } from '../../common/errors.js';
import { olderThan, toPage } from '../../common/http/pagination.js';
import { newId, randomString } from '../../common/ids.js';
import { ENV, type Env } from '../../config/env.js';
import {
  DATABASE,
  type Database,
  type Executor,
  type Transaction,
} from '../../database/database.module.js';
import {
  type Metadata,
  type Payment,
  type PaymentMethod,
  payments,
  refunds,
} from '../../database/schema.js';
import { BILLING_QUEUE, BillingJob, type ExpirePixData } from '../../queues/queues.js';
import { CustomersService } from '../customers/customers.service.js';
import type { EventSink } from '../events/event-types.js';
import { UnitOfWork } from '../events/unit-of-work.js';
import { PaymentMethodsService } from '../payment-methods/payment-methods.service.js';
import { authorize } from './acquirer.simulator.js';
import { assertTransition } from './payment-status.js';
import type { CreatePaymentDto, CreateRefundDto, ListPaymentsQuery } from './payments.dto.js';
import { presentPayment, presentRefund } from './payments.presenter.js';
import { buildDynamicPixPayload } from './pix/br-code.js';

/** Brazilian acquirers usually refuse installments below R$ 5,00. */
const MIN_INSTALLMENT_AMOUNT = 500;
const TXID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export interface ChargeCardParams {
  merchantId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  customerId: string | null;
  subscriptionId?: string;
  description?: string;
  metadata?: Metadata;
  installments?: number;
  recurring: boolean;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @InjectQueue(BILLING_QUEUE) private readonly billingQueue: Queue,
    private readonly uow: UnitOfWork,
    private readonly customers: CustomersService,
    private readonly paymentMethods: PaymentMethodsService,
  ) {}

  create(merchant: AuthenticatedMerchant, dto: CreatePaymentDto) {
    return dto.method === 'pix' ? this.createPix(merchant, dto) : this.createCard(merchant.id, dto);
  }

  private async createPix(merchant: AuthenticatedMerchant, dto: CreatePaymentDto) {
    if (dto.paymentMethodId !== undefined || dto.installments !== undefined) {
      throw ApiError.invalid(
        'parameter_not_allowed',
        'paymentMethodId and installments are only accepted for card payments.',
      );
    }

    const txid = randomString(32, TXID_ALPHABET);
    const expiresIn = dto.expiresIn ?? this.env.PIX_DEFAULT_EXPIRATION_SECONDS;

    const payment = await this.uow.run(async (tx, events) => {
      if (dto.customerId) await this.customers.find(tx, merchant.id, dto.customerId);

      const [created] = await tx
        .insert(payments)
        .values({
          id: newId('pay'),
          merchantId: merchant.id,
          customerId: dto.customerId ?? null,
          method: 'pix',
          status: 'pending',
          amount: dto.amount,
          description: dto.description ?? null,
          metadata: dto.metadata ?? {},
          pixTxid: txid,
          pixCopyPaste: buildDynamicPixPayload({
            merchantName: merchant.name,
            merchantCity: merchant.city,
            amount: dto.amount,
            location: `${this.env.PIX_LOCATION_BASE}/${txid}`,
          }),
          pixExpiresAt: new Date(Date.now() + expiresIn * 1000),
        })
        .returning();

      const row = created as Payment;
      await events.emit(merchant.id, 'payment.created', presentPayment(row));
      return row;
    });

    await this.scheduleExpiration(payment);
    return presentPayment(payment);
  }

  private async createCard(merchantId: string, dto: CreatePaymentDto) {
    if (dto.expiresIn !== undefined) {
      throw ApiError.invalid(
        'parameter_not_allowed',
        'expiresIn is only accepted for Pix payments.',
      );
    }

    const installments = dto.installments ?? 1;
    if (dto.amount / installments < MIN_INSTALLMENT_AMOUNT) {
      throw ApiError.invalid(
        'installment_too_small',
        'Each installment must be at least R$ 5,00.',
        'installments',
      );
    }

    const payment = await this.uow.run(async (tx, events) => {
      const paymentMethod = await this.paymentMethods.find(
        tx,
        merchantId,
        dto.paymentMethodId as string,
      );

      if (dto.customerId) {
        await this.customers.find(tx, merchantId, dto.customerId);
        if (paymentMethod.customerId && paymentMethod.customerId !== dto.customerId) {
          throw ApiError.invalid(
            'payment_method_customer_mismatch',
            'The payment method belongs to another customer.',
            'paymentMethodId',
          );
        }
      }

      return this.chargeCard(tx, events, {
        merchantId,
        amount: dto.amount,
        paymentMethod,
        customerId: dto.customerId ?? paymentMethod.customerId,
        description: dto.description,
        metadata: dto.metadata,
        installments,
        recurring: false,
      });
    });

    return presentPayment(payment);
  }

  /**
   * Authorizes and captures in one step. A declined card is not an HTTP error:
   * it produces a payment with status "failed", so the attempt is on record.
   */
  async chargeCard(tx: Transaction, events: EventSink, params: ChargeCardParams): Promise<Payment> {
    const { paymentMethod } = params;
    const result = authorize(paymentMethod.sandboxOutcome, { recurring: params.recurring });
    const now = new Date();

    const [created] = await tx
      .insert(payments)
      .values({
        id: newId('pay'),
        merchantId: params.merchantId,
        customerId: params.customerId,
        subscriptionId: params.subscriptionId ?? null,
        method: 'card',
        status: result.approved ? 'paid' : 'failed',
        amount: params.amount,
        description: params.description ?? null,
        metadata: params.metadata ?? {},
        paymentMethodId: paymentMethod.id,
        installments: params.installments ?? 1,
        cardBrand: paymentMethod.brand,
        cardLast4: paymentMethod.last4,
        failureCode: result.approved ? null : result.code,
        failureMessage: result.approved ? null : result.message,
        paidAt: result.approved ? now : null,
      })
      .returning();

    const payment = created as Payment;
    await events.emit(
      params.merchantId,
      result.approved ? 'payment.paid' : 'payment.failed',
      presentPayment(payment),
    );
    return payment;
  }

  async list(merchantId: string, query: ListPaymentsQuery) {
    const rows = await this.db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.merchantId, merchantId),
          query.status ? eq(payments.status, query.status) : undefined,
          query.customerId ? eq(payments.customerId, query.customerId) : undefined,
          query.subscriptionId ? eq(payments.subscriptionId, query.subscriptionId) : undefined,
          olderThan(payments, query.startingAfter),
        ),
      )
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit, presentPayment);
  }

  async get(merchantId: string, id: string) {
    const [payment] = await this.db
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.merchantId, merchantId)));

    if (!payment) throw ApiError.notFound('payment', id);
    return presentPayment(payment);
  }

  /** Row lock: concurrent refunds/confirmations of the same payment run one after the other. */
  private async lock(executor: Executor, merchantId: string, id: string): Promise<Payment> {
    const [payment] = await executor
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.merchantId, merchantId)))
      .for('update');

    if (!payment) throw ApiError.notFound('payment', id);
    return payment;
  }

  async cancel(merchantId: string, id: string) {
    const payment = await this.uow.run(async (tx, events) => {
      const current = await this.lock(tx, merchantId, id);
      assertTransition(current.status, 'canceled');

      const [updated] = await tx
        .update(payments)
        .set({ status: 'canceled' })
        .where(eq(payments.id, id))
        .returning();

      const row = updated as Payment;
      await events.emit(merchantId, 'payment.canceled', presentPayment(row));
      return row;
    });

    return presentPayment(payment);
  }

  /** Sandbox only: plays the role of the bank notifying that the Pix was paid. */
  async confirmPix(merchantId: string, id: string, now = new Date()) {
    const payment = await this.uow.run(async (tx, events) => {
      const current = await this.lock(tx, merchantId, id);

      if (current.method !== 'pix') {
        throw ApiError.invalid('not_a_pix_payment', 'Only Pix payments can be confirmed.');
      }
      if (current.status === 'pending' && (current.pixExpiresAt as Date) <= now) {
        throw ApiError.conflict('pix_expired', 'This Pix charge has already expired.');
      }
      assertTransition(current.status, 'paid');

      const [updated] = await tx
        .update(payments)
        .set({ status: 'paid', paidAt: now })
        .where(eq(payments.id, id))
        .returning();

      const row = updated as Payment;
      await events.emit(merchantId, 'payment.paid', presentPayment(row));
      return row;
    });

    return presentPayment(payment);
  }

  /** @returns whether the payment was expired by this call */
  async expire(paymentId: string, now = new Date()): Promise<boolean> {
    return this.uow.run(async (tx, events) => {
      const [current] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for('update');

      if (current?.status !== 'pending' || (current.pixExpiresAt as Date) > now) {
        return false;
      }

      const [updated] = await tx
        .update(payments)
        .set({ status: 'expired' })
        .where(eq(payments.id, paymentId))
        .returning();

      const row = updated as Payment;
      await events.emit(row.merchantId, 'payment.expired', presentPayment(row));
      return true;
    });
  }

  /** Safety net for expirations whose delayed job never ran. */
  async expireStale(now = new Date(), limit = 200): Promise<number> {
    const stale = await this.db
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.status, 'pending'),
          eq(payments.method, 'pix'),
          lte(payments.pixExpiresAt, now),
        ),
      )
      .orderBy(asc(payments.pixExpiresAt))
      .limit(limit);

    let expired = 0;
    for (const { id } of stale) {
      if (await this.expire(id, now)) expired++;
    }
    return expired;
  }

  private async scheduleExpiration(payment: Payment) {
    const delay = Math.max(0, (payment.pixExpiresAt as Date).getTime() - Date.now());

    try {
      await this.billingQueue.add(
        BillingJob.ExpirePix,
        { paymentId: payment.id } satisfies ExpirePixData,
        { jobId: `expire-pix-${payment.id}`, delay, removeOnComplete: true, removeOnFail: 1000 },
      );
    } catch (error) {
      // Not fatal: expireStale() catches it within a minute.
      this.logger.warn({ err: error, paymentId: payment.id }, 'Could not schedule Pix expiration');
    }
  }

  async refund(merchantId: string, paymentId: string, dto: CreateRefundDto) {
    const refund = await this.uow.run(async (tx, events) => {
      const payment = await this.lock(tx, merchantId, paymentId);

      if (payment.status !== 'paid') {
        throw ApiError.conflict(
          'payment_not_refundable',
          `Only paid payments can be refunded. This one is '${payment.status}'.`,
        );
      }

      const remaining = payment.amount - payment.amountRefunded;
      const amount = dto.amount ?? remaining;
      if (amount > remaining) {
        throw ApiError.invalid(
          'refund_exceeds_remaining',
          `Refund amount (${amount}) is greater than the refundable amount (${remaining}).`,
          'amount',
        );
      }

      const [created] = await tx
        .insert(refunds)
        .values({
          id: newId('re'),
          merchantId,
          paymentId,
          amount,
          reason: dto.reason ?? null,
        })
        .returning();

      const fullyRefunded = amount === remaining;
      const [updated] = await tx
        .update(payments)
        .set({
          amountRefunded: payment.amountRefunded + amount,
          status: fullyRefunded ? 'refunded' : 'paid',
        })
        .where(eq(payments.id, paymentId))
        .returning();

      const presented = presentRefund(created as NonNullable<typeof created>);
      await events.emit(merchantId, 'refund.created', presented);
      if (fullyRefunded) {
        await events.emit(merchantId, 'payment.refunded', presentPayment(updated as Payment));
      }
      return presented;
    });

    return refund;
  }

  async listRefunds(merchantId: string, paymentId: string) {
    await this.get(merchantId, paymentId);

    const rows = await this.db
      .select()
      .from(refunds)
      .where(and(eq(refunds.paymentId, paymentId), eq(refunds.merchantId, merchantId)))
      .orderBy(desc(refunds.createdAt));

    return { object: 'list' as const, data: rows.map(presentRefund), hasMore: false };
  }
}
