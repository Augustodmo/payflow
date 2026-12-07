import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export type Metadata = Record<string, string>;

// ---------------------------------------------------------------------------
// Merchants and authentication
// ---------------------------------------------------------------------------

export const merchants = pgTable('merchants', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  /** Printed on Pix QR codes, so it follows the BR Code limits. */
  city: text().notNull(),
  createdAt: createdAt(),
});

export const apiKeys = pgTable(
  'api_keys',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    /** First characters of the key, safe to show in dashboards and logs. */
    prefix: text().notNull(),
    /** SHA-256 of the full key. The key itself is never stored. */
    hash: text().notNull().unique(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.merchantId)],
);

// ---------------------------------------------------------------------------
// Customers and saved cards
// ---------------------------------------------------------------------------

export const customers = pgTable(
  'customers',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    name: text().notNull(),
    email: text().notNull(),
    /** CPF or CNPJ, digits only (CNPJ may contain letters since 2026). */
    document: text().notNull(),
    /** E.164 */
    phone: text(),
    metadata: jsonb().$type<Metadata>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.merchantId, t.createdAt.desc(), t.id.desc())],
);

export const cardBrand = pgEnum('card_brand', [
  'visa',
  'mastercard',
  'amex',
  'elo',
  'hipercard',
  'unknown',
]);

/**
 * In production the PAN would live in a PCI-compliant vault and charges would
 * go to an acquirer. Here the vault is simulated: tokenizing a test card
 * records how the simulated acquirer should answer future charges.
 */
export const sandboxOutcome = pgEnum('sandbox_outcome', [
  'approve',
  'decline_generic',
  'decline_insufficient_funds',
  'decline_recurring',
]);

export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    customerId: text().references(() => customers.id),
    brand: cardBrand().notNull(),
    last4: text().notNull(),
    expMonth: smallint().notNull(),
    expYear: smallint().notNull(),
    holderName: text().notNull(),
    /** SHA-256 of the card number, to detect the same card across customers. */
    fingerprint: text().notNull(),
    sandboxOutcome: sandboxOutcome().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.merchantId), index().on(t.customerId)],
);

// ---------------------------------------------------------------------------
// Payments and refunds
// ---------------------------------------------------------------------------

export const paymentMethodType = pgEnum('payment_method_type', ['pix', 'card']);

export const paymentStatus = pgEnum('payment_status', [
  'pending',
  'paid',
  'failed',
  'expired',
  'canceled',
  'refunded',
]);

export const payments = pgTable(
  'payments',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    customerId: text().references(() => customers.id),
    subscriptionId: text().references(() => subscriptions.id),
    method: paymentMethodType().notNull(),
    status: paymentStatus().notNull(),
    /** Always in cents. */
    amount: integer().notNull(),
    amountRefunded: integer().notNull().default(0),
    currency: text().notNull().default('BRL'),
    description: text(),
    metadata: jsonb().$type<Metadata>().notNull().default({}),

    paymentMethodId: text().references(() => paymentMethods.id),
    installments: smallint().notNull().default(1),
    cardBrand: cardBrand(),
    cardLast4: text(),

    pixTxid: text().unique(),
    pixCopyPaste: text(),
    pixExpiresAt: timestamp({ withTimezone: true }),

    failureCode: text(),
    failureMessage: text(),

    paidAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.merchantId, t.createdAt.desc(), t.id.desc()),
    index().on(t.customerId),
    index().on(t.subscriptionId),
    index('payments_pending_pix_idx')
      .on(t.pixExpiresAt)
      .where(sql`${t.status} = 'pending' and ${t.method} = 'pix'`),
    check('payments_amount_positive', sql`${t.amount} > 0`),
    check(
      'payments_refund_within_amount',
      sql`${t.amountRefunded} >= 0 and ${t.amountRefunded} <= ${t.amount}`,
    ),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    paymentId: text()
      .notNull()
      .references(() => payments.id),
    amount: integer().notNull(),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.paymentId), check('refunds_amount_positive', sql`${t.amount} > 0`)],
);

// ---------------------------------------------------------------------------
// Plans and subscriptions
// ---------------------------------------------------------------------------

export const planInterval = pgEnum('plan_interval', ['month', 'year']);

export const plans = pgTable(
  'plans',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    name: text().notNull(),
    amount: integer().notNull(),
    interval: planInterval().notNull(),
    intervalCount: smallint().notNull().default(1),
    trialDays: smallint().notNull().default(0),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.merchantId, t.createdAt.desc(), t.id.desc()),
    check('plans_amount_positive', sql`${t.amount} > 0`),
  ],
);

export const subscriptionStatus = pgEnum('subscription_status', [
  'trialing',
  'active',
  'past_due',
  'canceled',
]);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    customerId: text()
      .notNull()
      .references(() => customers.id),
    planId: text()
      .notNull()
      .references(() => plans.id),
    paymentMethodId: text()
      .notNull()
      .references(() => paymentMethods.id),
    status: subscriptionStatus().notNull(),
    /** Day/time every period end is derived from, so Jan 31 renews on Feb 28 and then Mar 31. */
    billingAnchor: timestamp({ withTimezone: true }).notNull(),
    currentPeriodStart: timestamp({ withTimezone: true }).notNull(),
    currentPeriodEnd: timestamp({ withTimezone: true }).notNull(),
    cancelAtPeriodEnd: boolean().notNull().default(false),
    canceledAt: timestamp({ withTimezone: true }),
    cancellationReason: text(),
    failedAttempts: smallint().notNull().default(0),
    nextRetryAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.merchantId, t.createdAt.desc(), t.id.desc()),
    index('subscriptions_due_idx')
      .on(t.currentPeriodEnd)
      .where(sql`${t.status} in ('trialing', 'active')`),
    index('subscriptions_retry_idx').on(t.nextRetryAt).where(sql`${t.status} = 'past_due'`),
  ],
);

// ---------------------------------------------------------------------------
// Events and webhooks
// ---------------------------------------------------------------------------

export const events = pgTable(
  'events',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    type: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    // now() is frozen for the whole transaction; clock_timestamp() keeps events
    // emitted in the same transaction (payment.failed, then subscription.past_due) in order.
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  },
  (t) => [index().on(t.merchantId, t.createdAt.desc(), t.id.desc())],
);

export const webhookEndpoints = pgTable(
  'webhook_endpoints',
  {
    id: text().primaryKey(),
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    url: text().notNull(),
    /** Needed in clear text to sign payloads. In production this would be encrypted at rest. */
    secret: text().notNull(),
    /** Event types to deliver; ["*"] means all. */
    events: text().array().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.merchantId)],
);

export const deliveryStatus = pgEnum('delivery_status', ['pending', 'succeeded', 'failed']);

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: text().primaryKey(),
    eventId: text()
      .notNull()
      .references(() => events.id),
    endpointId: text()
      .notNull()
      .references(() => webhookEndpoints.id),
    status: deliveryStatus().notNull().default('pending'),
    attempts: smallint().notNull().default(0),
    lastResponseStatus: smallint(),
    lastError: text(),
    lastAttemptAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.endpointId, t.createdAt.desc()),
    index('webhook_deliveries_pending_idx').on(t.createdAt).where(sql`${t.status} = 'pending'`),
  ],
);

// ---------------------------------------------------------------------------
// Idempotency
// ---------------------------------------------------------------------------

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    merchantId: text()
      .notNull()
      .references(() => merchants.id),
    key: text().notNull(),
    /** Hash of method + path + body. Reusing a key with a different request is an error. */
    fingerprint: text().notNull(),
    responseStatus: smallint(),
    responseBody: jsonb(),
    /** Set while the original request is running. */
    lockedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.merchantId, t.key] }), index().on(t.expiresAt)],
);

export type Merchant = typeof merchants.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type PaymentMethod = typeof paymentMethods.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type PaymentStatus = (typeof paymentStatus.enumValues)[number];
export type Refund = typeof refunds.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type PlanInterval = (typeof planInterval.enumValues)[number];
export type Subscription = typeof subscriptions.$inferSelect;
export type SubscriptionStatus = (typeof subscriptionStatus.enumValues)[number];
export type Event = typeof events.$inferSelect;
export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
export type CardBrand = (typeof cardBrand.enumValues)[number];
export type SandboxOutcome = (typeof sandboxOutcome.enumValues)[number];
