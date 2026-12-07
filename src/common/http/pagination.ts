import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { type SQL, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';

export class ListQuery {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    description: 'Returns objects created before this id (cursor pagination).',
  })
  @IsOptional()
  @IsString()
  startingAfter?: string;
}

export interface Page<T> {
  object: 'list';
  data: T[];
  hasMore: boolean;
}

type Paginated = PgTable & { createdAt: PgColumn; id: PgColumn };

/**
 * Keyset pagination over (created_at, id), newest first. The cursor row is
 * looked up in a subquery instead of round-tripping its timestamp through JS,
 * which would lose Postgres' microsecond precision.
 */
export function olderThan(table: Paginated, cursorId: string | undefined): SQL | undefined {
  if (!cursorId) return undefined;
  return sql`(${table.createdAt}, ${table.id}) < (select ${table.createdAt}, ${table.id} from ${table} where ${table.id} = ${cursorId})`;
}

/** Callers fetch `limit + 1` rows; the extra one only tells whether another page exists. */
export function toPage<Row, Out>(
  rows: Row[],
  limit: number,
  present: (row: Row) => Out,
): Page<Out> {
  return {
    object: 'list',
    data: rows.slice(0, limit).map(present),
    hasMore: rows.length > limit,
  };
}
