import { authorize } from '../payments/acquirer.simulator.js';
import { detectBrand, isExpired, passesLuhn, sandboxOutcomeFor } from './card.js';

describe('passesLuhn', () => {
  it.each(['4242424242424242', '5555555555554444', '378282246310005', '6362970000457013'])(
    'accepts %s',
    (number) => {
      expect(passesLuhn(number)).toBe(true);
    },
  );

  it.each(['4242424242424241', '1234', 'abcdabcdabcdabcd', ''])('rejects %s', (number) => {
    expect(passesLuhn(number)).toBe(false);
  });
});

describe('detectBrand', () => {
  it.each([
    ['4242424242424242', 'visa'],
    ['5555555555554444', 'mastercard'],
    ['2223003122003222', 'mastercard'],
    ['378282246310005', 'amex'],
    ['6362970000457013', 'elo'],
    ['4389350000000000', 'elo'],
    ['6062825624254001', 'hipercard'],
    ['9999999999999995', 'unknown'],
  ])('%s is %s', (number, brand) => {
    expect(detectBrand(number)).toBe(brand);
  });
});

describe('isExpired', () => {
  const now = new Date('2026-10-23T12:00:00Z');

  it('is valid through the last day of the expiration month', () => {
    expect(isExpired(10, 2026, now)).toBe(false);
    expect(isExpired(10, 2026, new Date('2026-10-31T23:59:59Z'))).toBe(false);
  });

  it('expires on the first day of the next month', () => {
    expect(isExpired(10, 2026, new Date('2026-11-01T00:00:00Z'))).toBe(true);
    expect(isExpired(9, 2026, now)).toBe(true);
  });
});

describe('simulated acquirer', () => {
  it('maps test cards to outcomes', () => {
    expect(sandboxOutcomeFor('4242424242424242')).toBe('approve');
    expect(sandboxOutcomeFor('4000000000000002')).toBe('decline_generic');
    expect(sandboxOutcomeFor('4000000000009995')).toBe('decline_insufficient_funds');
    expect(sandboxOutcomeFor('4000000000000341')).toBe('decline_recurring');
  });

  it('approves or declines according to the outcome', () => {
    expect(authorize('approve', { recurring: true })).toEqual({ approved: true });
    expect(authorize('decline_generic', { recurring: false })).toMatchObject({
      approved: false,
      code: 'card_declined',
    });
    expect(authorize('decline_insufficient_funds', { recurring: false })).toMatchObject({
      approved: false,
      code: 'insufficient_funds',
    });
  });

  it('declines only recurring charges for the 0341 card', () => {
    expect(authorize('decline_recurring', { recurring: false })).toEqual({ approved: true });
    expect(authorize('decline_recurring', { recurring: true })).toMatchObject({ approved: false });
  });
});
