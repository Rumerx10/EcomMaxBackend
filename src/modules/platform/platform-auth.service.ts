import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  hashPassword,
  verifyAgainstDummy,
  verifyPassword,
} from '../../common/utils/password.js';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import type { PlatformAdmin } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ChangePasswordDto } from '../users/dto/change-password.dto.js';
import type {
  PlatformAdminDto,
  PlatformAuthResponseDto,
  PlatformLoginDto,
} from './dto/platform-auth.dto.js';

// Superadmin tokens are signed with the same key as store tokens but carry this audience,
// and store tokens carry none: neither works in the other's place. A store route also
// refuses them because they name no seller.
export const PLATFORM_AUDIENCE = 'platform';

interface PlatformTokenPayload {
  sub: string;
  iat: number;
}

const SIGN_IN_AGAIN = 'Your superadmin session has ended. Sign in again.';

const toDto = (admin: PlatformAdmin): PlatformAdminDto => ({
  id: admin.id,
  name: admin.name,
  username: admin.username,
  lastLoginAt: admin.lastLoginAt,
  createdAt: admin.createdAt,
});

// Accounts of the platform's own staff. A sign-in is one access token, checked against the
// account on every request, so blocking an admin or changing the password takes effect at
// once (tokens issued before tokensValidAfter are refused).
@Injectable()
export class PlatformAuthService {
  private readonly ttlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.ttlSeconds = config.get('PLATFORM_JWT_TTL_SECONDS', { infer: true });
  }

  async login(dto: PlatformLoginDto): Promise<PlatformAuthResponseDto> {
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { username: dto.username },
    });
    const valid = admin
      ? await verifyPassword(admin.passwordHash, dto.password)
      : await verifyAgainstDummy(dto.password);
    if (!admin || !valid)
      throw new UnauthorizedException('Wrong username or password');
    if (!admin.isActive)
      throw new UnauthorizedException('This account has been deactivated');

    const signedIn = await this.prisma.platformAdmin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issue(signedIn);
  }

  // The admin a bearer token belongs to; 401 for anything else, store tokens included.
  async authenticate(token: string): Promise<PlatformAdminDto> {
    let payload: PlatformTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<PlatformTokenPayload>(token, {
        audience: PLATFORM_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedException(SIGN_IN_AGAIN);
    }
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: payload.sub },
    });
    // iat has whole seconds; a token from the second the password changed still counts.
    if (
      !admin?.isActive ||
      payload.iat < Math.floor(admin.tokensValidAfter.getTime() / 1000)
    ) {
      throw new UnauthorizedException(SIGN_IN_AGAIN);
    }
    return toDto(admin);
  }

  // Signs out every device and hands this one a new token.
  async changePassword(
    adminId: string,
    dto: ChangePasswordDto,
  ): Promise<PlatformAuthResponseDto> {
    const admin = await this.prisma.platformAdmin.findUniqueOrThrow({
      where: { id: adminId },
    });
    if (!(await verifyPassword(admin.passwordHash, dto.currentPassword))) {
      throw new BadRequestException('Your current password is not correct');
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException(
        'The new password must be different from the current one',
      );
    }
    const updated = await this.prisma.platformAdmin.update({
      where: { id: adminId },
      data: {
        passwordHash: await hashPassword(dto.newPassword),
        tokensValidAfter: new Date(),
      },
    });
    return this.issue(updated);
  }

  // Every token issued so far stops working, this device's included.
  async logoutEverywhere(adminId: string): Promise<void> {
    await this.prisma.platformAdmin.update({
      where: { id: adminId },
      data: { tokensValidAfter: new Date(Date.now() + 1000) },
    });
  }

  private async issue(admin: PlatformAdmin): Promise<PlatformAuthResponseDto> {
    const accessToken = await this.jwt.signAsync(
      { sub: admin.id },
      { audience: PLATFORM_AUDIENCE, expiresIn: this.ttlSeconds },
    );
    return { accessToken, expiresIn: this.ttlSeconds, admin: toDto(admin) };
  }
}
