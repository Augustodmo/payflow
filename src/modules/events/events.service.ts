import { Inject, Injectable } from '@nestjs/common';
import { and, arrayOverlaps, desc, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { type ListQuery, olderThan, toPage } from '../../common/http/pagination.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { type Event, events, webhookDeliveries, webhookEndpoints } from '../../database/schema.js';
import type { EventType } from './event-types.js';

export function presentEvent(event: Event) {
  return {
    object: 'event' as const,
    id: event.id,
    type: event.type,
    data: event.data,
    createdAt: event.createdAt,
  };
}

@Injectable()
export class EventsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Stores the event and one pending delivery per subscribed endpoint, inside
   * the caller's transaction. The state change and the "I must notify" record
   * commit together or not at all (transactional outbox).
   *
   * @returns ids of the deliveries to enqueue after commit
   */
  async record(tx: Executor, merchantId: string, type: EventType, data: object): Promise<string[]> {
    const eventId = newId('evt');

    await tx.insert(events).values({
      id: eventId,
      merchantId,
      type,
      data: JSON.parse(JSON.stringify(data)),
    });

    const endpoints = await tx
      .select({ id: webhookEndpoints.id })
      .from(webhookEndpoints)
      .where(
        and(
          eq(webhookEndpoints.merchantId, merchantId),
          eq(webhookEndpoints.active, true),
          arrayOverlaps(webhookEndpoints.events, [type, '*']),
        ),
      );

    if (endpoints.length === 0) return [];

    const deliveries = endpoints.map((endpoint) => ({
      id: newId('whd'),
      eventId,
      endpointId: endpoint.id,
    }));
    await tx.insert(webhookDeliveries).values(deliveries);

    return deliveries.map((delivery) => delivery.id);
  }

  async list(merchantId: string, query: ListQuery & { type?: string }) {
    const rows = await this.db
      .select()
      .from(events)
      .where(
        and(
          eq(events.merchantId, merchantId),
          query.type ? eq(events.type, query.type) : undefined,
          olderThan(events, query.startingAfter),
        ),
      )
      .orderBy(desc(events.createdAt), desc(events.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit, presentEvent);
  }

  async get(merchantId: string, id: string) {
    const [event] = await this.db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.merchantId, merchantId)));

    if (!event) throw ApiError.notFound('event', id);
    return presentEvent(event);
  }
}
