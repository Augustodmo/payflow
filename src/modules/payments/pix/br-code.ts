/**
 * Builds the "Pix copia e cola" payload: an EMV QR Code (BR Code) as defined
 * in the Banco Central's BR Code manual. Each field is ID (2 digits) +
 * length (2 digits) + value, and the last field is a CRC16 of everything
 * before it.
 */

const GUI = 'br.gov.bcb.pix';
const MCC_NOT_INFORMED = '0000';
const CURRENCY_BRL = '986';
const COUNTRY_BR = 'BR';
const NAME_MAX = 25;
const CITY_MAX = 15;

function field(id: string, value: string): string {
  if (value.length > 99) {
    throw new Error(`BR Code field ${id} is longer than 99 characters`);
  }
  return `${id}${value.length.toString().padStart(2, '0')}${value}`;
}

/** BR Code only allows plain ASCII in name and city: no accents, uppercase. */
export function sanitize(value: string, maxLength: number): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/** CRC16/CCITT-FALSE: polynomial 0x1021, initial value 0xFFFF. */
export function crc16(payload: string): string {
  let crc = 0xffff;

  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function withCrc(payload: string): string {
  const unsigned = `${payload}6304`;
  return `${unsigned}${crc16(unsigned)}`;
}

function formatAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}

export interface DynamicPixInput {
  merchantName: string;
  merchantCity: string;
  /** In cents. */
  amount: number;
  /** URL (without scheme) where the payer's bank fetches the charge details. */
  location: string;
}

/**
 * Dynamic BR Code, the kind used for one-off charges: the payer's bank reads
 * the charge from `location`, so the payload carries a URL instead of a key
 * and the txid field is "***".
 */
export function buildDynamicPixPayload(input: DynamicPixInput): string {
  const payload = [
    field('00', '01'),
    field('01', '12'),
    field('26', field('00', GUI) + field('25', input.location)),
    field('52', MCC_NOT_INFORMED),
    field('53', CURRENCY_BRL),
    field('54', formatAmount(input.amount)),
    field('58', COUNTRY_BR),
    field('59', sanitize(input.merchantName, NAME_MAX)),
    field('60', sanitize(input.merchantCity, CITY_MAX)),
    field('62', field('05', '***')),
  ].join('');

  return withCrc(payload);
}

/** Splits a BR Code back into its top-level fields. Used to validate payloads in tests. */
export function parseBrCode(payload: string): Map<string, string> {
  const fields = new Map<string, string>();
  let cursor = 0;

  while (cursor < payload.length) {
    const id = payload.slice(cursor, cursor + 2);
    const length = Number(payload.slice(cursor + 2, cursor + 4));
    if (!/^\d{2}$/.test(id) || Number.isNaN(length)) {
      throw new Error(`Malformed BR Code at position ${cursor}`);
    }
    fields.set(id, payload.slice(cursor + 4, cursor + 4 + length));
    cursor += 4 + length;
  }

  return fields;
}

export function isValidBrCode(payload: string): boolean {
  if (payload.length < 8 || payload.slice(-8, -4) !== '6304') return false;
  return crc16(payload.slice(0, -4)) === payload.slice(-4);
}
