import type { SandboxOutcome } from '../../database/schema.js';

export type AuthorizationResult =
  | { approved: true }
  | { approved: false; code: string; message: string };

export interface AuthorizationContext {
  /** True for subscription renewals, where the customer is not present. */
  recurring: boolean;
}

/**
 * Stands in for the acquirer (Cielo, Stone, Rede...). The answer depends on
 * the outcome recorded when the card was tokenized; see TEST_CARDS.
 */
export function authorize(
  outcome: SandboxOutcome,
  context: AuthorizationContext,
): AuthorizationResult {
  switch (outcome) {
    case 'approve':
      return { approved: true };
    case 'decline_generic':
      return { approved: false, code: 'card_declined', message: 'The card was declined.' };
    case 'decline_insufficient_funds':
      return {
        approved: false,
        code: 'insufficient_funds',
        message: 'The card has insufficient funds.',
      };
    case 'decline_recurring':
      return context.recurring
        ? { approved: false, code: 'card_declined', message: 'The card was declined.' }
        : { approved: true };
  }
}
