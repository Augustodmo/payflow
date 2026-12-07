import './load-env.js';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp, setupSwagger } from './app.setup.js';
import { ENV, type Env } from './config/env.js';

const app = await NestFactory.create(AppModule, { bufferLogs: true });
app.useLogger(app.get(Logger));

configureApp(app);
setupSwagger(app);

const env = app.get<Env>(ENV);
await app.listen(env.PORT, '0.0.0.0');
app.get(Logger).log(`API listening on :${env.PORT} (docs at /docs)`);
