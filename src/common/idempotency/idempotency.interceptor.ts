import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { catchError, from, mergeMap, type Observable, of } from 'rxjs';
import { ApiError, ReplayedError } from '../errors.js';
import { toErrorResponse } from '../http/exception.filter.js';
import { requestFingerprint } from './fingerprint.js';
import { IdempotencyService } from './idempotency.service.js';

export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const REPLAYED_HEADER = 'Idempotent-Replayed';
const MAX_KEY_LENGTH = 255;

/**
 * Makes authenticated POST requests safe to retry when they carry an
 * Idempotency-Key header.
 *
 * - First request: runs normally and stores the response (2xx and 4xx).
 * - Retry with the same key and body: returns the stored response untouched.
 * - Same key, different body: 422.
 * - Same key while the first is still running: 409.
 * - 5xx: the key is released, since the outcome is unknown and a retry must be allowed.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly idempotency: IdempotencyService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const key = req.header(IDEMPOTENCY_HEADER);

    if (req.method !== 'POST' || key === undefined || !req.merchant) {
      return next.handle();
    }

    if (key.length === 0 || key.length > MAX_KEY_LENGTH) {
      throw ApiError.invalid(
        'invalid_idempotency_key',
        `Idempotency-Key must have between 1 and ${MAX_KEY_LENGTH} characters.`,
      );
    }

    const merchantId = req.merchant.id;
    const fingerprint = requestFingerprint(req.method, req.path, req.body);
    const successStatus =
      this.reflector.get<number>(HTTP_CODE_METADATA, context.getHandler()) ?? HttpStatus.CREATED;

    return from(this.idempotency.begin(merchantId, key, fingerprint)).pipe(
      mergeMap((result) => {
        if (result.kind === 'replay') {
          res.setHeader(REPLAYED_HEADER, 'true');
          if (result.status >= 400) throw new ReplayedError(result.status, result.body);
          return of(result.body);
        }

        return next.handle().pipe(
          mergeMap(async (body) => {
            await this.idempotency.complete(merchantId, key, successStatus, toJson(body));
            return body;
          }),
          catchError(async (error: unknown) => {
            const { status, body } = toErrorResponse(error, String(req.id ?? ''));
            if (status < 500) {
              await this.idempotency.complete(merchantId, key, status, body);
            } else {
              await this.idempotency.release(merchantId, key);
            }
            throw error;
          }),
        );
      }),
    );
  }
}

/** Stores exactly what Express would send, so a replay is byte-for-byte the original body. */
function toJson(body: unknown): unknown {
  return body === undefined ? null : JSON.parse(JSON.stringify(body));
}
