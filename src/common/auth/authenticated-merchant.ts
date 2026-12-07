import type { Merchant } from '../../database/schema.js';

export type AuthenticatedMerchant = Pick<Merchant, 'id' | 'name' | 'city'>;
