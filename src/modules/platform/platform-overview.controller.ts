import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { NoTenant } from '../../tenant/tenant.decorators.js';
import { PlatformOverviewDto } from './dto/platform-overview.dto.js';
import {
  PlatformUserDto,
  PlatformUserListDto,
  PlatformUserQueryDto,
  UpdatePlatformUserDto,
} from './dto/platform-users.dto.js';
import { PlatformOverviewService } from './platform-overview.service.js';
import { PlatformUsersService } from './platform-users.service.js';
import { PlatformGuard } from './platform.guard.js';

// The superadmin dashboard and the accounts of every store.
@ApiTags('Platform')
@ApiBearerAuth('JWT-auth')
@NoTenant()
@Public()
@UseGuards(PlatformGuard)
@Controller('platform')
export class PlatformOverviewController {
  constructor(
    private readonly overviewService: PlatformOverviewService,
    private readonly users: PlatformUsersService,
  ) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Stores, users, orders and revenue across the platform',
  })
  @ApiOkResponse({ type: PlatformOverviewDto })
  overview(): Promise<PlatformOverviewDto> {
    return this.overviewService.overview();
  }

  @Get('users')
  @ApiOperation({ summary: 'Every account at every store, newest first' })
  @ApiOkResponse({ type: PlatformUserListDto })
  listUsers(
    @Query() query: PlatformUserQueryDto,
  ): Promise<PlatformUserListDto> {
    return this.users.list(query);
  }

  @Patch('users/:id')
  @ApiOperation({
    summary: 'Block or unblock an account',
    description: 'Blocking signs the account out everywhere.',
  })
  @ApiOkResponse({ type: PlatformUserDto })
  updateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformUserDto,
  ): Promise<PlatformUserDto> {
    return this.users.update(id, dto);
  }
}
