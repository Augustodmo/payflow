import { sign, verify } from './signature.js';

const SECRET = 'whsec_test';
const PAYLOAD = JSON.stringify({ id: 'evt_1', type: 'payment.paid' });
const NOW = 1_790_000_000_000;
const TIMESTAMP = NOW / 1000;

describe('webhook signatures', () => {
  it('has the t=...,v1=... format', () => {
    expect(sign(SECRET, PAYLOAD, TIMESTAMP)).toMatch(/^t=1790000000,v1=[0-9a-f]{64}$/);
  });

  it('verifies its own signature', () => {
    const header = sign(SECRET, PAYLOAD, TIMESTAMP);
    expect(verify(SECRET, PAYLOAD, header, { now: NOW })).toBe(true);
  });

  it('rejects a modified payload', () => {
    const header = sign(SECRET, PAYLOAD, TIMESTAMP);
    expect(verify(SECRET, PAYLOAD.replace('paid', 'refunded'), header, { now: NOW })).toBe(false);
  });

  it('rejects another secret', () => {
    const header = sign('whsec_other', PAYLOAD, TIMESTAMP);
    expect(verify(SECRET, PAYLOAD, header, { now: NOW })).toBe(false);
  });

  it('rejects an old timestamp (replay attack)', () => {
    const header = sign(SECRET, PAYLOAD, TIMESTAMP - 301);
    expect(verify(SECRET, PAYLOAD, header, { now: NOW })).toBe(false);
    expect(verify(SECRET, PAYLOAD, header, { now: NOW, toleranceSeconds: 600 })).toBe(true);
  });

  it('rejects a swapped timestamp, since it is part of the signed content', () => {
    const header = sign(SECRET, PAYLOAD, TIMESTAMP).replace(`t=${TIMESTAMP}`, `t=${TIMESTAMP + 1}`);
    expect(verify(SECRET, PAYLOAD, header, { now: NOW })).toBe(false);
  });

  it.each(['', 'garbage', 't=abc,v1=00', `t=${TIMESTAMP}`, `t=${TIMESTAMP},v1=zz`])(
    'rejects malformed header %j',
    (header) => {
      expect(verify(SECRET, PAYLOAD, header, { now: NOW })).toBe(false);
    },
  );
});
