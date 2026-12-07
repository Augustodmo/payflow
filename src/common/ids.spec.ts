import { newId, randomString } from './ids.js';

describe('ids', () => {
  it('prefixes ids with the resource type', () => {
    expect(newId('pay')).toMatch(/^pay_[0-9A-Za-z]{20}$/);
    expect(newId('cus')).toMatch(/^cus_/);
  });

  it('does not repeat', () => {
    const ids = new Set(Array.from({ length: 10_000 }, () => newId('evt')));
    expect(ids.size).toBe(10_000);
  });

  it('respects a custom alphabet and length', () => {
    expect(randomString(35, 'AB')).toMatch(/^[AB]{35}$/);
  });
});
