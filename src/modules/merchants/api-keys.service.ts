import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { AuthenticatedMerchant } from '../../common/auth/authenticated-merchant.js';
import { newId, randomString } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { apiKeys, merchants } from '../../database/schema.js';

const KEY_PREFIX = 'sk_test_';

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

@Injectable()
export class ApiKeysService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Creates a key and returns it in clear text. This is the only time it can be seen. */
  async issue(executor: Executor, merchantId: string): Promise<string> {
    const key = `${KEY_PREFIX}${randomString(32)}`;

    await executor.insert(apiKeys).values({
      id: newId('key'),
      merchantId,
      prefix: key.slice(0, KEY_PREFIX.length + 4),
      hash: hashKey(key),
    });

    return key;
  }

  async authenticate(key: string): Promise<AuthenticatedMerchant | null> {
    if (!key.startsWith(KEY_PREFIX)) return null;

    const [row] = await this.db
      .select({ id: merchants.id, name: merchants.name, city: merchants.city })
      .from(apiKeys)
      .innerJoin(merchants, eq(merchants.id, apiKeys.merchantId))
      .where(and(eq(apiKeys.hash, hashKey(key)), isNull(apiKeys.revokedAt)))
      .limit(1);

    return row ?? null;
  }
}
