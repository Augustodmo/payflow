import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { ApiError } from '../../common/errors.js';
import { type ListQuery, olderThan, toPage } from '../../common/http/pagination.js';
import { newId } from '../../common/ids.js';
import { DATABASE, type Database, type Executor } from '../../database/database.module.js';
import { type Plan, plans } from '../../database/schema.js';
import type { CreatePlanDto, PlanResponse } from './plans.dto.js';

export function presentPlan(plan: Plan): PlanResponse {
  return {
    object: 'plan',
    id: plan.id,
    name: plan.name,
    amount: plan.amount,
    currency: 'BRL',
    interval: plan.interval,
    intervalCount: plan.intervalCount,
    trialDays: plan.trialDays,
    active: plan.active,
    createdAt: plan.createdAt,
  };
}

@Injectable()
export class PlansService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(merchantId: string, dto: CreatePlanDto): Promise<PlanResponse> {
    const [plan] = await this.db
      .insert(plans)
      .values({
        id: newId('plan'),
        merchantId,
        name: dto.name,
        amount: dto.amount,
        interval: dto.interval,
        intervalCount: dto.intervalCount ?? 1,
        trialDays: dto.trialDays ?? 0,
      })
      .returning();

    return presentPlan(plan as Plan);
  }

  async list(merchantId: string, query: ListQuery) {
    const rows = await this.db
      .select()
      .from(plans)
      .where(and(eq(plans.merchantId, merchantId), olderThan(plans, query.startingAfter)))
      .orderBy(desc(plans.createdAt), desc(plans.id))
      .limit(query.limit + 1);

    return toPage(rows, query.limit, presentPlan);
  }

  async get(merchantId: string, id: string): Promise<PlanResponse> {
    return presentPlan(await this.find(this.db, merchantId, id));
  }

  /** Archived plans keep billing existing subscriptions but cannot take new ones. */
  async archive(merchantId: string, id: string): Promise<PlanResponse> {
    const [plan] = await this.db
      .update(plans)
      .set({ active: false })
      .where(and(eq(plans.id, id), eq(plans.merchantId, merchantId)))
      .returning();

    if (!plan) throw ApiError.notFound('plan', id);
    return presentPlan(plan);
  }

  async find(executor: Executor, merchantId: string, id: string): Promise<Plan> {
    const [plan] = await executor
      .select()
      .from(plans)
      .where(and(eq(plans.id, id), eq(plans.merchantId, merchantId)));

    if (!plan) throw ApiError.notFound('plan', id);
    return plan;
  }
}
