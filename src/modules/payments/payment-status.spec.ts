import { ApiError } from '../../common/errors.js';
import { assertTransition, canTransition } from './payment-status.js';

describe('payment status transitions', () => {
  it.each([
    ['pending', 'paid'],
    ['pending', 'expired'],
    ['pending', 'canceled'],
    ['paid', 'refunded'],
  ] as const)('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each([
    ['paid', 'canceled'],
    ['paid', 'pending'],
    ['expired', 'paid'],
    ['canceled', 'paid'],
    ['refunded', 'paid'],
    ['failed', 'paid'],
  ] as const)('forbids %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it('throws a 409 with a clear code', () => {
    expect(() => assertTransition('expired', 'paid')).toThrow(ApiError);

    try {
      assertTransition('expired', 'paid');
    } catch (error) {
      expect(error).toMatchObject({ status: 409, code: 'payment_invalid_state' });
    }
  });
});
