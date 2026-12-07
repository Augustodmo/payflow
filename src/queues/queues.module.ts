import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { BILLING_QUEUE, WEBHOOKS_QUEUE } from './queues.js';
import { REDIS, RedisModule } from './redis.module.js';

@Global()
@Module({
  imports: [
    RedisModule,
    BullModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS],
      useFactory: (redis: Redis) => ({ connection: redis, prefix: 'payflow' }),
    }),
    BullModule.registerQueue({ name: WEBHOOKS_QUEUE }, { name: BILLING_QUEUE }),
  ],
  exports: [BullModule],
})
export class QueuesModule {}
