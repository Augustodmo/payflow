import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiKeysService } from '../../modules/merchants/api-keys.service.js';
import { ApiError } from '../errors.js';
import { IS_PUBLIC } from './decorators.js';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const [scheme, token] = (req.header('authorization') ?? '').split(' ');

    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw ApiError.unauthenticated(
        'Provide your API key in the Authorization header: "Bearer sk_test_..."',
      );
    }

    const merchant = await this.apiKeys.authenticate(token);
    if (!merchant) {
      throw ApiError.unauthenticated('Invalid or revoked API key.');
    }

    req.merchant = merchant;
    return true;
  }
}
