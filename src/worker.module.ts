import { Module } from '@nestjs/common';
import { CoreModule } from './core.module.js';
import { JobsModule } from './jobs/jobs.module.js';

@Module({
  imports: [CoreModule, JobsModule],
})
export class WorkerModule {}
