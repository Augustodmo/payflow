import { addDays, nextPeriodEnd, nextRetryAt, RETRY_SCHEDULE_DAYS } from './billing-cycle.js';

const utc = (iso: string) => new Date(`${iso}T10:30:00.000Z`);

describe('nextPeriodEnd', () => {
  it('adds one month keeping day and time', () => {
    const anchor = utc('2026-03-15');
    expect(nextPeriodEnd(anchor, anchor, 'month', 1)).toEqual(utc('2026-04-15'));
  });

  it('clamps to the last day of shorter months and returns to the anchor day', () => {
    const anchor = utc('2026-01-31');
    const feb = nextPeriodEnd(anchor, anchor, 'month', 1);
    const mar = nextPeriodEnd(anchor, feb, 'month', 1);
    const apr = nextPeriodEnd(anchor, mar, 'month', 1);

    expect(feb).toEqual(utc('2026-02-28'));
    expect(mar).toEqual(utc('2026-03-31'));
    expect(apr).toEqual(utc('2026-04-30'));
  });

  it('handles leap years', () => {
    const anchor = utc('2028-01-31');
    expect(nextPeriodEnd(anchor, anchor, 'month', 1)).toEqual(utc('2028-02-29'));
  });

  it('crosses the year boundary', () => {
    const anchor = utc('2026-12-10');
    expect(nextPeriodEnd(anchor, anchor, 'month', 1)).toEqual(utc('2027-01-10'));
  });

  it('supports quarterly and yearly plans', () => {
    const anchor = utc('2026-11-30');
    expect(nextPeriodEnd(anchor, anchor, 'month', 3)).toEqual(utc('2027-02-28'));
    expect(nextPeriodEnd(anchor, anchor, 'year', 1)).toEqual(utc('2027-11-30'));

    const leap = utc('2028-02-29');
    expect(nextPeriodEnd(leap, leap, 'year', 1)).toEqual(utc('2029-02-28'));
  });
});

describe('nextRetryAt', () => {
  const now = utc('2026-10-01');

  it('follows the 1, 3, 5 days schedule', () => {
    expect(RETRY_SCHEDULE_DAYS).toEqual([1, 3, 5]);
    expect(nextRetryAt(1, now)).toEqual(addDays(now, 1));
    expect(nextRetryAt(2, now)).toEqual(addDays(now, 3));
    expect(nextRetryAt(3, now)).toEqual(addDays(now, 5));
  });

  it('gives up after the last retry', () => {
    expect(nextRetryAt(4, now)).toBeNull();
  });
});
