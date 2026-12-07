import {
  BadRequestException,
  HttpException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiError } from '../errors.js';
import { toErrorResponse } from './exception.filter.js';

describe('toErrorResponse', () => {
  it('renders ApiError as is', () => {
    const { status, body } = toErrorResponse(
      ApiError.invalid('invalid_document', 'Bad CPF', 'document'),
      'req_1',
    );
    expect(status).toBe(400);
    expect(body).toEqual({
      error: {
        type: 'invalid_request_error',
        code: 'invalid_document',
        message: 'Bad CPF',
        param: 'document',
        requestId: 'req_1',
      },
    });
  });

  it('turns class-validator messages into details', () => {
    const { status, body } = toErrorResponse(new BadRequestException(['a is bad', 'b is bad']));
    expect(status).toBe(400);
    expect(body.error).toMatchObject({
      code: 'validation_failed',
      details: ['a is bad', 'b is bad'],
    });
  });

  it('recognizes malformed JSON', () => {
    const { body } = toErrorResponse(new BadRequestException('Unexpected token } in JSON'));
    expect(body.error.code).toBe('invalid_json');
  });

  it.each([
    [new NotFoundException('Cannot GET /x'), 404, 'not_found_error', 'route_not_found'],
    [new ThrottlerException(), 429, 'rate_limit_error', 'rate_limited'],
    [new PayloadTooLargeException(), 413, 'invalid_request_error', 'payload_too_large'],
    [new HttpException('Forbidden', 403), 403, 'authentication_error', 'unauthorized'],
    [new HttpException('Teapot', 418), 418, 'invalid_request_error', 'bad_request'],
    [new HttpException('Bad gateway', 502), 502, 'api_error', 'internal_error'],
  ])('maps %s', (exception, status, type, code) => {
    const result = toErrorResponse(exception);
    expect(result.status).toBe(status);
    expect(result.body.error).toMatchObject({ type, code });
  });

  it('hides unexpected errors behind a generic 500', () => {
    const { status, body } = toErrorResponse(new Error('connection refused at 10.0.0.3'));
    expect(status).toBe(500);
    expect(body.error.message).not.toContain('10.0.0.3');
  });
});
