import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { NoTenant } from '../../tenant/tenant.decorators.js';
import type { PlatformAdminDto } from './dto/platform-auth.dto.js';
import {
  CreateLedgerEntryDto,
  CreatePlatformMemberDto,
  LedgerEntryDto,
  LedgerListDto,
  LedgerQueryDto,
  LedgerSummaryDto,
  PlatformMemberDto,
  UpdateLedgerEntryDto,
  UpdatePlatformMemberDto,
} from './dto/platform-ledger.dto.js';
import { PlatformLedgerService } from './platform-ledger.service.js';
import { PlatformMembersService } from './platform-members.service.js';
import { CurrentPlatformAdmin, PlatformGuard } from './platform.guard.js';

// The platform's own books: its costs (server, domains, car rent...), the members who paid
// them, and the money returned to those members.
@ApiTags('Platform')
@ApiBearerAuth('JWT-auth')
@NoTenant()
@Public()
@UseGuards(PlatformGuard)
@Controller('platform')
export class PlatformLedgerController {
  constructor(
    private readonly ledger: PlatformLedgerService,
    private readonly members: PlatformMembersService,
  ) {}

  @Get('ledger/summary')
  @ApiOperation({
    summary: 'Total cost and returns, costs by category, the last 12 months',
  })
  @ApiOkResponse({ type: LedgerSummaryDto })
  summary(): Promise<LedgerSummaryDto> {
    return this.ledger.summary();
  }

  @Get('ledger')
  @ApiOperation({
    summary: 'Costs and returns, newest first, with the totals of the filter',
  })
  @ApiOkResponse({ type: LedgerListDto })
  list(@Query() query: LedgerQueryDto): Promise<LedgerListDto> {
    return this.ledger.list(query);
  }

  @Post('ledger')
  @ApiOperation({ summary: 'Write down a cost or a return' })
  @ApiCreatedResponse({ type: LedgerEntryDto })
  @ApiConflictResponse({ description: 'The member is archived' })
  create(
    @Body() dto: CreateLedgerEntryDto,
    @CurrentPlatformAdmin() admin: PlatformAdminDto | null,
  ): Promise<LedgerEntryDto> {
    return this.ledger.create(dto, admin?.id ?? null);
  }

  @Patch('ledger/:id')
  @ApiOperation({ summary: 'Correct an entry' })
  @ApiOkResponse({ type: LedgerEntryDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLedgerEntryDto,
  ): Promise<LedgerEntryDto> {
    return this.ledger.update(id, dto);
  }

  @Delete('ledger/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an entry' })
  @ApiNoContentResponse()
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.ledger.remove(id);
  }

  @Get('members')
  @ApiOperation({
    summary: 'Members with what each paid and got back',
    description: 'Active members first, then archived ones.',
  })
  @ApiOkResponse({ type: [PlatformMemberDto] })
  listMembers(): Promise<PlatformMemberDto[]> {
    return this.members.list();
  }

  @Post('members')
  @ApiOperation({ summary: 'Add a member (a founder or partner)' })
  @ApiCreatedResponse({ type: PlatformMemberDto })
  @ApiConflictResponse({ description: 'A member has this name already' })
  createMember(
    @Body() dto: CreatePlatformMemberDto,
  ): Promise<PlatformMemberDto> {
    return this.members.create(dto);
  }

  @Patch('members/:id')
  @ApiOperation({ summary: 'Rename a member, or archive or bring them back' })
  @ApiOkResponse({ type: PlatformMemberDto })
  @ApiConflictResponse({ description: 'A member has this name already' })
  updateMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformMemberDto,
  ): Promise<PlatformMemberDto> {
    return this.members.update(id, dto);
  }

  @Delete('members/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a member who has no entries',
    description: 'A member with entries is archived instead (409).',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'The member has entries' })
  async removeMember(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.members.remove(id);
  }
}
