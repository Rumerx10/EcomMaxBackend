import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { PlatformAdminDto } from './dto/platform-auth.dto.js';
import { PlatformAuthService } from './platform-auth.service.js';

export const PLATFORM_KEY_HEADER = 'x-platform-key';

export interface PlatformRequest extends Request {
  // The signed-in superadmin; null when a script came in with X-Platform-Key.
  platformAdmin?: PlatformAdminDto | null;
}

// Protects every /platform route except sign-in. People sign in as a superadmin and send
// the token as a Bearer; scripts may send X-Platform-Key (PLATFORM_API_KEY) instead.
@Injectable()
export class PlatformGuard implements CanActivate {
  private readonly key?: Buffer;

  constructor(
    private readonly auth: PlatformAuthService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    const key = config.get('PLATFORM_API_KEY', { infer: true });
    this.key = key ? Buffer.from(key) : undefined;
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<PlatformRequest>();
    const [scheme, token] = req.header('authorization')?.split(' ') ?? [];
    if (scheme?.toLowerCase() === 'bearer' && token) {
      req.platformAdmin = await this.auth.authenticate(token);
      return true;
    }

    const key = req.header(PLATFORM_KEY_HEADER);
    if (key === undefined) {
      throw new UnauthorizedException('Sign in to the superadmin panel');
    }
    const given = Buffer.from(key);
    // Constant-time comparison, so response times don't reveal how much of a guess was right.
    if (
      !this.key ||
      given.length !== this.key.length ||
      !timingSafeEqual(given, this.key)
    ) {
      throw new ForbiddenException('A valid X-Platform-Key header is required');
    }
    req.platformAdmin = null;
    return true;
  }
}

// The signed-in superadmin (null for X-Platform-Key callers).
export const CurrentPlatformAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): PlatformAdminDto | null =>
    ctx.switchToHttp().getRequest<PlatformRequest>().platformAdmin ?? null,
);
