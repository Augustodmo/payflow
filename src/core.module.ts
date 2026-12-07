import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ENV, type Env, loadEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { EventsModule } from './modules/events/events.module.js';
import { QueuesModule } from './queues/queues.module.js';

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadEnv() }],
  exports: [ENV],
})
class ConfigModule {}

/** Infrastructure shared by the HTTP API and the worker. */
@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          transport:
            env.NODE_ENV === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
          redact: ['req.headers.authorization', 'req.headers.cookie'],
          genReqId: (req, res) => {
            const id = req.headers['x-request-id'] ?? `req_${crypto.randomUUID()}`;
            res.setHeader('X-Request-Id', id);
            return id;
          },
          autoLogging: { ignore: (req) => req.url === '/health' },
        },
      }),
    }),
    DatabaseModule,
    QueuesModule,
    EventsModule,
  ],
})
export class CoreModule {}
