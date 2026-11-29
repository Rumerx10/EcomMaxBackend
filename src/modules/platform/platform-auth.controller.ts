import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator.js';
import { NoTenant } from '../../tenant/tenant.decorators.js';
import { ChangePasswordDto } from '../users/dto/change-password.dto.js';
import {
  PlatformAdminDto,
  PlatformAuthResponseDto,
  PlatformLoginDto,
} from './dto/platform-auth.dto.js';
import { PlatformAuthService } from './platform-auth.service.js';
import { CurrentPlatformAdmin, PlatformGuard } from './platform.guard.js';

// These routes are about an account, which a script holding the platform key doesn't have.
const requireAdmin = (admin: PlatformAdminDto | null): PlatformAdminDto => {
  if (!admin)
    throw new ForbiddenException('Sign in as a superadmin to use this');
  return admin;
};

// Superadmin sign-in. Not tied to any store and outside the store sign-in (JwtAuthGuard),
// hence @Public(): PlatformGuard does the checking.
@ApiTags('Platform')
@NoTenant()
@Public()
@Controller('platform/auth')
export class PlatformAuthController {
  constructor(private readonly auth: PlatformAuthService) {}

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in to the superadmin panel' })
  @ApiOkResponse({ type: PlatformAuthResponseDto })
  @ApiUnauthorizedResponse({ description: 'Wrong username or password' })
  @ApiTooManyRequestsResponse({
    description: 'Too many attempts; wait a minute',
  })
  login(@Body() dto: PlatformLoginDto): Promise<PlatformAuthResponseDto> {
    return this.auth.login(dto);
  }

  @Get('me')
  @UseGuards(PlatformGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'The signed-in superadmin' })
  @ApiOkResponse({ type: PlatformAdminDto })
  me(@CurrentPlatformAdmin() admin: PlatformAdminDto | null): PlatformAdminDto {
    return requireAdmin(admin);
  }

  @Post('password')
  @UseGuards(PlatformGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change your password',
    description: 'Signs out every other device and returns a new token.',
  })
  @ApiOkResponse({ type: PlatformAuthResponseDto })
  changePassword(
    @CurrentPlatformAdmin() admin: PlatformAdminDto | null,
    @Body() dto: ChangePasswordDto,
  ): Promise<PlatformAuthResponseDto> {
    return this.auth.changePassword(requireAdmin(admin).id, dto);
  }

  @Post('logout-all')
  @UseGuards(PlatformGuard)
  @ApiBearerAuth('JWT-auth')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out every device, this one included' })
  @ApiNoContentResponse()
  async logoutAll(
    @CurrentPlatformAdmin() admin: PlatformAdminDto | null,
  ): Promise<void> {
    await this.auth.logoutEverywhere(requireAdmin(admin).id);
  }
}
