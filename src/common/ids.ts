import { randomBytes } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
// Largest multiple of 62 that fits in a byte; anything above is discarded to avoid modulo bias.
const LIMIT = 248;

export function randomString(length: number, alphabet = ALPHABET): string {
  let out = '';

  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte >= LIMIT) continue;
      out += alphabet[byte % alphabet.length];
      if (out.length === length) break;
    }
  }

  return out;
}

export type IdPrefix =
  | 'mer'
  | 'key'
  | 'cus'
  | 'pm'
  | 'pay'
  | 're'
  | 'plan'
  | 'sub'
  | 'evt'
  | 'we'
  | 'whd';

/** Stripe-style ids: the prefix tells you what an id refers to when you find it in a log. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${randomString(20)}`;
}
