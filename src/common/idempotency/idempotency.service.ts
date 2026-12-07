import { Inject, Injectable } from '@nestjs/common';
import { and, eq, lt } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module.js';
import { idempotencyKeys } from '../../database/schema.js';
import { ApiError } from '../errors.js';

const TTL_MS = 24 * 60 * 60 * 1000;
/** A request holding a key for longer than this is assumed to have crashed. */
const STALE_LOCK_MS = 60 * 1000;

export type BeginResult = { kind: 'execute' } | { kind: 'replay'; status: number; body: unknown };

@Injectable()
export class IdempotencyService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Claims the key for this request, or tells the caller to replay a stored
   * response. The INSERT ... ON CONFLICT DO NOTHING is what makes two
   * simultaneous requests with the same key safe: only one insert wins.
   */
  async begin(merchantId: string, key: string, fingerprint: string): Promise<BeginResult> {
    const now = new Date();

    const claimed = await this.db
      .insert(idempotencyKeys)
      .values({
        merchantId,
        key,
        fingerprint,
        lockedAt: now,
        expiresAt: new Date(now.getTime() + TTL_MS),
      })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });

    if (claimed.length > 0) return { kind: 'execute' };

    const [existing] = await this.db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.merchantId, merchantId), eq(idempotencyKeys.key, key)));

    // Deleted between our insert and select (expired and purged). Rare enough to just ask for a retry.
    if (!existing) {
      throw ApiError.conflict('idempotency_retry', 'Please retry this request.');
    }

    if (existing.expiresAt <= now) {
      return (await this.takeOver(merchantId, key, fingerprint, lt(idempotencyKeys.expiresAt, now)))
        ? { kind: 'execute' }
        : this.inProgress();
    }

    if (existing.fingerprint !== fingerprint) {
      throw new ApiError(
        422,
        'idempotency_error',
        'idempotency_key_reused',
        'This Idempotency-Key was already used with a different request. Use a new key for a new request.',
      );
    }

    if (existing.responseStatus === null) {
      const lockedAt = existing.lockedAt as Date;
      if (now.getTime() - lockedAt.getTime() < STALE_LOCK_MS) return this.inProgress();

      return (await this.takeOver(
        merchantId,
        key,
        fingerprint,
        eq(idempotencyKeys.lockedAt, lockedAt),
      ))
        ? { kind: 'execute' }
        : this.inProgress();
    }

    return { kind: 'replay', status: existing.responseStatus, body: existing.responseBody };
  }

  private async takeOver(
    merchantId: string,
    key: string,
    fingerprint: string,
    condition: ReturnType<typeof eq>,
  ): Promise<boolean> {
    const now = new Date();
    const updated = await this.db
      .update(idempotencyKeys)
      .set({
        fingerprint,
        lockedAt: now,
        responseStatus: null,
        responseBody: null,
        expiresAt: new Date(now.getTime() + TTL_MS),
      })
      .where(
        and(eq(idempotencyKeys.merchantId, merchantId), eq(idempotencyKeys.key, key), condition),
      )
      .returning({ key: idempotencyKeys.key });

    return updated.length > 0;
  }

  private inProgress(): never {
    throw ApiError.conflict(
      'idempotency_request_in_progress',
      'A request with this Idempotency-Key is still being processed. Retry in a moment.',
    );
  }

  async complete(merchantId: string, key: string, status: number, body: unknown): Promise<void> {
    await this.db
      .update(idempotencyKeys)
      .set({ responseStatus: status, responseBody: body ?? null, lockedAt: null })
      .where(and(eq(idempotencyKeys.merchantId, merchantId), eq(idempotencyKeys.key, key)));
  }

  /** Frees the key after an unexpected failure, so the client can retry safely. */
  async release(merchantId: string, key: string): Promise<void> {
    await this.db
      .delete(idempotencyKeys)
      .where(and(eq(idempotencyKeys.merchantId, merchantId), eq(idempotencyKeys.key, key)));
  }

  async purgeExpired(now = new Date()): Promise<number> {
    const deleted = await this.db
      .delete(idempotencyKeys)
      .where(lt(idempotencyKeys.expiresAt, now))
      .returning({ key: idempotencyKeys.key });
    return deleted.length;
  }
}
