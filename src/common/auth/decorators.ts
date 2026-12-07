import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedMerchant } from './authenticated-merchant.js';

export const IS_PUBLIC = Symbol('isPublic');

/** Skips API key authentication for a route or controller. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const CurrentMerchant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedMerchant => {
    const merchant = ctx.switchToHttp().getRequest<Request>().merchant;
    if (!merchant) {
      throw new Error('CurrentMerchant used on a route without authentication');
    }
    return merchant;
  },
);
