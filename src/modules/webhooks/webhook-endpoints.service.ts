import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { type ListQuery, olderThan } from '../../common/http/pagination.js';
import { newId, randomString } from '../../common/ids.js';
import { ENV, type Env } from '../../config/env.js';
import { DATABASE, type Database } from '../../database/database.module.js';
import {
  events,
  type WebhookEndpoint,
  webhookDeliveries,
  webhookEndpoints,
} from '../../database/schema.js';
import type {
  CreateWebhookEndpointDto,
  WebhookDeliveryResponse,
  WebhookEndpointResponse,
} from './webhooks.dto.js';

const PRIVATE_HOSTS =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[::1\])/i;

function presentEndpoint(endpoint: WebhookEndpoint, withSecret = false): WebhookEndpointResponse {
  return {
    object: 'webhook_endpoint',
    id: endpoint.id,
    url: endpoint.url,
    events: endpoint.events,
    active: endpoint.active,
    ...(withSecret ? { secret: endpoint.secret } : {}),
    createdAt: endpoint.createdAt,
  };
}

@Injectable()
export class WebhookEndpointsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * In production only public HTTPS URLs are accepted, so a merchant cannot
   * point webhooks at our internal network (SSRF). A complete defense would
   * also resolve DNS at delivery time; see the README.
   */
  private assertAllowedUrl(raw: string) {
    if (this.env.NODE_ENV !== 'production') return;

    const url = new URL(raw);
    if (url.protocol !== 'https:' || PRIVATE_HOSTS.test(url.hostname)) {
      throw ApiError.invalid(
        'invalid_webhook_url',
        'Webhook URLs must be public HTTPS addresses.',
        'url',
      );
    }
  }

  async create(merchantId: string, dto: CreateWebhookEndpointDto) {
    this.assertAllowedUrl(dto.url);
    const subscribed = dto.events?.includes('*') ? ['*'] : (dto.events ?? ['*']);

    const [endpoint] = await this.db
      .insert(webhookEndpoints)
      .values({
        id: newId('we'),
        merchantId,
        url: dto.url,
        secret: `whsec_${randomString(32)}`,
        events: [...new Set(subscribed)],
      })
      .returning();

    return presentEndpoint(endpoint as WebhookEndpoint, true);
  }

  async list(merchantId: string) {
    const rows = await this.db
      .select()
      .from(webhookEndpoints)
      .where(eq(webhookEndpoints.merchantId, merchantId))
      .orderBy(desc(webhookEndpoints.createdAt));

    return {
      object: 'list' as const,
      data: rows.map((row) => presentEndpoint(row)),
      hasMore: false,
    };
  }

  private async find(merchantId: string, id: string) {
    const [endpoint] = await this.db
      .select()
      .from(webhookEndpoints)
      .where(and(eq(webhookEndpoints.id, id), eq(webhookEndpoints.merchantId, merchantId)));

    if (!endpoint) throw ApiError.notFound('webhook_endpoint', id);
    return endpoint;
  }

  async get(merchantId: string, id: string) {
    return presentEndpoint(await this.find(merchantId, id));
  }

  /** Disables instead of deleting, so the delivery history stays available. */
  async disable(merchantId: string, id: string) {
    await this.find(merchantId, id);
    const [endpoint] = await this.db
      .update(webhookEndpoints)
      .set({ active: false })
      .where(eq(webhookEndpoints.id, id))
      .returning();

    return presentEndpoint(endpoint as WebhookEndpoint);
  }

  async listDeliveries(merchantId: string, endpointId: string, query: ListQuery) {
    await this.find(merchantId, endpointId);

    const rows = await this.db
      .select({ delivery: webhookDeliveries, eventType: events.type })
      .from(webhookDeliveries)
      .innerJoin(events, eq(events.id, webhookDeliveries.eventId))
      .where(
        and(
          eq(webhookDeliveries.endpointId, endpointId),
          olderThan(webhookDeliveries, query.startingAfter),
        ),
      )
      .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
      .limit(query.limit + 1);

    const data: WebhookDeliveryResponse[] = rows
      .slice(0, query.limit)
      .map(({ delivery, eventType }) => ({
        object: 'webhook_delivery',
        id: delivery.id,
        eventId: delivery.eventId,
        eventType,
        status: delivery.status,
        attempts: delivery.attempts,
        lastResponseStatus: delivery.lastResponseStatus,
        lastError: delivery.lastError,
        lastAttemptAt: delivery.lastAttemptAt,
        deliveredAt: delivery.deliveredAt,
        createdAt: delivery.createdAt,
      }));

    return { object: 'list' as const, data, hasMore: rows.length > query.limit };
  }
}
