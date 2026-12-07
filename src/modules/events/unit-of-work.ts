import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database, type Transaction } from '../../database/database.module.js';
import { WebhookDispatcher } from '../webhooks/webhook.dispatcher.js';
import type { EventSink } from './event-types.js';
import { EventsService } from './events.service.js';

/**
 * Runs a database transaction that may emit events. Webhook deliveries are
 * written in the same transaction and only enqueued after it commits, so a
 * rolled-back payment never notifies anyone.
 */
@Injectable()
export class UnitOfWork {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly events: EventsService,
    private readonly dispatcher: WebhookDispatcher,
  ) {}

  async run<T>(work: (tx: Transaction, events: EventSink) => Promise<T>): Promise<T> {
    const deliveries: string[] = [];

    const result = await this.db.transaction((tx) =>
      work(tx, {
        emit: async (merchantId, type, data) => {
          deliveries.push(...(await this.events.record(tx, merchantId, type, data)));
        },
      }),
    );

    await this.dispatcher.dispatch(deliveries);
    return result;
  }
}
