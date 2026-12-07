import { canonicalJson, requestFingerprint } from './fingerprint.js';

describe('canonicalJson', () => {
  it('sorts keys at every level', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it('drops undefined values like JSON.stringify does', () => {
    expect(canonicalJson({ a: undefined, b: 'x' })).toBe('{"b":"x"}');
  });

  it('handles primitives', () => {
    expect(canonicalJson('x')).toBe('"x"');
    expect(canonicalJson(undefined)).toBe('null');
  });
});

describe('requestFingerprint', () => {
  it('ignores key order', () => {
    expect(requestFingerprint('POST', '/v1/payments', { amount: 100, method: 'pix' })).toBe(
      requestFingerprint('post', '/v1/payments', { method: 'pix', amount: 100 }),
    );
  });

  it('changes with the body or the path', () => {
    const base = requestFingerprint('POST', '/v1/payments', { amount: 100 });
    expect(requestFingerprint('POST', '/v1/payments', { amount: 101 })).not.toBe(base);
    expect(requestFingerprint('POST', '/v1/customers', { amount: 100 })).not.toBe(base);
  });

  it('treats a missing body as empty', () => {
    expect(requestFingerprint('POST', '/x', undefined)).toBe(requestFingerprint('POST', '/x', {}));
  });
});
