export type ErrorType =
  | 'invalid_request_error'
  | 'authentication_error'
  | 'not_found_error'
  | 'idempotency_error'
  | 'card_error'
  | 'rate_limit_error'
  | 'api_error';

export interface ErrorBody {
  error: {
    type: ErrorType;
    code: string;
    message: string;
    param?: string;
    details?: string[];
    requestId?: string;
  };
}

/**
 * Every error the API returns on purpose. Anything else that reaches the
 * exception filter is a bug and becomes a generic 500.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly type: ErrorType,
    readonly code: string,
    message: string,
    readonly param?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static invalid(code: string, message: string, param?: string) {
    return new ApiError(400, 'invalid_request_error', code, message, param);
  }

  static notFound(resource: string, id: string) {
    return new ApiError(404, 'not_found_error', 'resource_missing', `No such ${resource}: '${id}'`);
  }

  static conflict(code: string, message: string) {
    return new ApiError(409, 'invalid_request_error', code, message);
  }

  static unauthenticated(message: string) {
    return new ApiError(401, 'authentication_error', 'invalid_api_key', message);
  }
}

/** A stored idempotent response that was an error the first time. Rendered verbatim. */
export class ReplayedError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super('Replayed idempotent error response');
  }
}
