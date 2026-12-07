import { buildDynamicPixPayload, crc16, isValidBrCode, parseBrCode, sanitize } from './br-code.js';

describe('crc16', () => {
  it('matches the example from the Banco Central BR Code manual', () => {
    const unsigned =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(unsigned)).toBe('1D3D');
  });

  it('pads to four hex characters', () => {
    expect(crc16('')).toBe('FFFF');
  });
});

describe('sanitize', () => {
  it('removes accents, punctuation and uppercases', () => {
    expect(sanitize('Café do Augusto & Cia.', 25)).toBe('CAFE DO AUGUSTO CIA');
    expect(sanitize('  Maringá  ', 15)).toBe('MARINGA');
  });

  it('truncates to the BR Code limit', () => {
    expect(sanitize('São José dos Campos do Norte', 15)).toBe('SAO JOSE DOS CA');
  });
});

describe('buildDynamicPixPayload', () => {
  const payload = buildDynamicPixPayload({
    merchantName: 'Café do Augusto',
    merchantCity: 'Maringá',
    amount: 4990,
    location: 'pix.payflow.dev/qr/v2/abc123',
  });
  const fields = parseBrCode(payload);

  it('ends with a valid CRC', () => {
    expect(isValidBrCode(payload)).toBe(true);
  });

  it('is a dynamic, single-use code', () => {
    expect(fields.get('00')).toBe('01');
    expect(fields.get('01')).toBe('12');
  });

  it('points to the charge location under the Pix GUI', () => {
    const account = parseBrCode(fields.get('26') as string);
    expect(account.get('00')).toBe('br.gov.bcb.pix');
    expect(account.get('25')).toBe('pix.payflow.dev/qr/v2/abc123');
  });

  it('carries amount, currency, country, merchant and the *** txid', () => {
    expect(fields.get('53')).toBe('986');
    expect(fields.get('54')).toBe('49.90');
    expect(fields.get('58')).toBe('BR');
    expect(fields.get('59')).toBe('CAFE DO AUGUSTO');
    expect(fields.get('60')).toBe('MARINGA');
    expect(parseBrCode(fields.get('62') as string).get('05')).toBe('***');
  });

  it('formats cents with two decimals', () => {
    const tiny = buildDynamicPixPayload({
      merchantName: 'A',
      merchantCity: 'B',
      amount: 5,
      location: 'x',
    });
    expect(parseBrCode(tiny).get('54')).toBe('0.05');
  });

  it('refuses a field longer than 99 characters', () => {
    expect(() =>
      buildDynamicPixPayload({
        merchantName: 'A',
        merchantCity: 'B',
        amount: 100,
        location: 'x'.repeat(100),
      }),
    ).toThrow(/longer than 99/);
  });
});

describe('isValidBrCode', () => {
  it('rejects a tampered payload', () => {
    const payload = buildDynamicPixPayload({
      merchantName: 'Loja',
      merchantCity: 'Curitiba',
      amount: 1000,
      location: 'pix.example/1',
    });
    expect(isValidBrCode(payload.replace('10.00', '99.00'))).toBe(false);
    expect(isValidBrCode('abc')).toBe(false);
  });
});

describe('parseBrCode', () => {
  it('throws on malformed input', () => {
    expect(() => parseBrCode('XX02ab')).toThrow(/Malformed/);
  });
});
