import type { AuthenticatedMerchant } from '../auth/authenticated-merchant.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by ApiKeyGuard on authenticated routes. */
      merchant?: AuthenticatedMerchant;
    }
  }
}
