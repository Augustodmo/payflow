import type { PlanInterval } from '../../database/schema.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days to wait before each retry of a failed renewal. After the last one, the subscription is canceled. */
export const RETRY_SCHEDULE_DAYS = [1, 3, 5] as const;

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * End of the period that starts at `periodStart`. The day of the month comes
 * from the anchor, clamped to the length of the target month, so a
 * subscription created on Jan 31 renews on Feb 28 (or 29) and then on Mar 31,
 * instead of drifting to the 28th forever.
 */
export function nextPeriodEnd(
  anchor: Date,
  periodStart: Date,
  interval: PlanInterval,
  intervalCount: number,
): Date {
  const months = (interval === 'year' ? 12 : 1) * intervalCount;
  const target = periodStart.getUTCMonth() + months;
  const year = periodStart.getUTCFullYear() + Math.floor(target / 12);
  const month = ((target % 12) + 12) % 12;
  const day = Math.min(anchor.getUTCDate(), daysInMonth(year, month));

  return new Date(
    Date.UTC(
      year,
      month,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/**
 * @param failedAttempts total failures so far, including the one that just happened
 * @returns when to retry, or null when the subscription should be canceled
 */
export function nextRetryAt(failedAttempts: number, now: Date): Date | null {
  const days = RETRY_SCHEDULE_DAYS[failedAttempts - 1];
  return days === undefined ? null : addDays(now, days);
}
