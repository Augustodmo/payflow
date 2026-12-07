import type { CardBrand, SandboxOutcome } from '../../database/schema.js';

export function passesLuhn(number: string): boolean {
  if (!/^\d{12,19}$/.test(number)) return false;

  let sum = 0;
  let double = false;

  for (let i = number.length - 1; i >= 0; i--) {
    let digit = Number(number[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }

  return sum % 10 === 0;
}

// Elo and Hipercard BINs overlap with Visa/Mastercard ranges, so they are checked first.
const BRAND_PATTERNS: [CardBrand, RegExp][] = [
  [
    'elo',
    /^(401178|401179|431274|438935|451416|457393|457631|457632|504175|506699|5067[0-7]\d|509\d{3}|627780|636297|636368|650\d{3}|6516\d{2}|6550\d{2})/,
  ],
  ['hipercard', /^(606282|3841)/],
  ['amex', /^3[47]/],
  ['visa', /^4/],
  ['mastercard', /^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/],
];

export function detectBrand(number: string): CardBrand {
  for (const [brand, pattern] of BRAND_PATTERNS) {
    if (pattern.test(number)) return brand;
  }
  return 'unknown';
}

/**
 * Test cards understood by the simulated acquirer. Any other number that
 * passes Luhn is approved.
 */
export const TEST_CARDS: Record<string, SandboxOutcome> = {
  '4000000000000002': 'decline_generic',
  '4000000000009995': 'decline_insufficient_funds',
  '4000000000000341': 'decline_recurring',
};

export function sandboxOutcomeFor(number: string): SandboxOutcome {
  return TEST_CARDS[number] ?? 'approve';
}

/** A card is valid through the last day of its expiration month. */
export function isExpired(expMonth: number, expYear: number, now = new Date()): boolean {
  const firstDayAfterExpiration = Date.UTC(expYear, expMonth, 1);
  return now.getTime() >= firstDayAfterExpiration;
}
