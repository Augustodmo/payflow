import { ApiError } from '../../common/errors.js';
import type { PaymentStatus } from '../../database/schema.js';

const TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: ['paid', 'expired', 'canceled'],
  paid: ['refunded'],
  failed: [],
  expired: [],
  canceled: [],
  refunded: [],
};

export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: PaymentStatus, to: PaymentStatus): void {
  if (!canTransition(from, to)) {
    throw ApiError.conflict(
      'payment_invalid_state',
      `A payment with status '${from}' cannot become '${to}'.`,
    );
  }
}
