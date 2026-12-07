import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError, type ErrorBody, type ErrorType, ReplayedError } from '../errors.js';

interface ErrorResponse {
  status: number;
  body: ErrorBody;
}

function body(
  type: ErrorType,
  code: string,
  message: string,
  extra: Partial<ErrorBody['error']> = {},
): ErrorBody {
  return { error: { type, code, message, ...extra } };
}

function fromHttpException(exception: HttpException): ErrorResponse {
  const status = exception.getStatus();
  const response = exception.getResponse();
  const message =
    typeof response === 'object' && response !== null && 'message' in response
      ? (response as { message: unknown }).message
      : exception.message;

  if (status === HttpStatus.BAD_REQUEST && Array.isArray(message)) {
    return {
      status,
      body: body('invalid_request_error', 'validation_failed', 'The request has invalid fields.', {
        details: message.map(String),
      }),
    };
  }

  const text = String(message);

  // Nest turns body-parser's SyntaxError into a plain BadRequestException carrying the parser message.
  if (status === HttpStatus.BAD_REQUEST && /JSON/.test(text)) {
    return {
      status,
      body: body('invalid_request_error', 'invalid_json', 'The request body is not valid JSON.'),
    };
  }

  switch (status) {
    case HttpStatus.NOT_FOUND:
      return { status, body: body('not_found_error', 'route_not_found', text) };
    case HttpStatus.UNAUTHORIZED:
    case HttpStatus.FORBIDDEN:
      return { status, body: body('authentication_error', 'unauthorized', text) };
    case HttpStatus.TOO_MANY_REQUESTS:
      return {
        status,
        body: body('rate_limit_error', 'rate_limited', 'Too many requests. Try again shortly.'),
      };
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return { status, body: body('invalid_request_error', 'payload_too_large', text) };
    default:
      return status >= 500
        ? { status, body: body('api_error', 'internal_error', 'Something went wrong on our side.') }
        : { status, body: body('invalid_request_error', 'bad_request', text) };
  }
}

/** Shared by the filter and the idempotency layer, so a replayed error looks exactly like the original. */
export function toErrorResponse(exception: unknown, requestId?: string): ErrorResponse {
  let response: ErrorResponse;

  if (exception instanceof ApiError) {
    const { type, code, message, param } = exception;
    response = {
      status: exception.status,
      body: body(type, code, message, param ? { param } : {}),
    };
  } else if (exception instanceof HttpException) {
    response = fromHttpException(exception);
  } else {
    response = {
      status: 500,
      body: body('api_error', 'internal_error', 'Something went wrong on our side.'),
    };
  }

  if (requestId) response.body.error.requestId = requestId;
  return response;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    if (exception instanceof ReplayedError) {
      res.status(exception.status).json(exception.body);
      return;
    }

    const requestId = req.id ?? res.getHeader('X-Request-Id');
    const { status, body } = toErrorResponse(exception, requestId ? String(requestId) : undefined);
    if (status >= 500) {
      this.logger.error({ err: exception, path: req.path }, 'Unhandled error');
    }

    res.status(status).json(body);
  }
}
