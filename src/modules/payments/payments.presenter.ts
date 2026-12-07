import type { Payment, Refund } from '../../database/schema.js';
import type { PaymentResponse, RefundResponse } from './payments.dto.js';

export function presentPayment(payment: Payment): PaymentResponse {
  return {
    object: 'payment',
    id: payment.id,
    status: payment.status,
    method: payment.method,
    amount: payment.amount,
    amountRefunded: payment.amountRefunded,
    currency: payment.currency,
    description: payment.description,
    customerId: payment.customerId,
    subscriptionId: payment.subscriptionId,
    pix:
      payment.method === 'pix'
        ? {
            copyPaste: payment.pixCopyPaste as string,
            txid: payment.pixTxid as string,
            expiresAt: payment.pixExpiresAt as Date,
          }
        : null,
    card:
      payment.method === 'card'
        ? {
            brand: payment.cardBrand ?? 'unknown',
            last4: payment.cardLast4 as string,
            installments: payment.installments,
          }
        : null,
    failure: payment.failureCode
      ? { code: payment.failureCode, message: payment.failureMessage ?? '' }
      : null,
    metadata: payment.metadata,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

export function presentRefund(refund: Refund): RefundResponse {
  return {
    object: 'refund',
    id: refund.id,
    paymentId: refund.paymentId,
    amount: refund.amount,
    reason: refund.reason,
    createdAt: refund.createdAt,
  };
}
