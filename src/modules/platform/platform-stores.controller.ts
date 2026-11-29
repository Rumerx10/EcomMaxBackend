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
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { NoTenant } from '../../tenant/tenant.decorators.js';
import {
  CreateSellerDto,
  UpdateSellerStatusDto,
} from '../seller/dto/create-seller.dto.js';
import { AddDomainDto } from '../seller/dto/domain.dto.js';
import {
  SellerCreatedDto,
  StoreSettingsDto,
} from '../seller/dto/store-response.dto.js';
import {
  PlatformDomainDto,
  PlatformOwnerDto,
  PlatformStoreDetailDto,
  PlatformStoreListDto,
  PlatformStoreQueryDto,
  UpdatePlatformStoreDto,
  UpdateStoreOwnerDto,
} from './dto/platform-stores.dto.js';
import { PlatformStoresService } from './platform-stores.service.js';
import { PlatformGuard } from './platform.guard.js';

// Every store on the platform: open new ones, watch their numbers, suspend or close them,
// and help an owner who is locked out. Not tied to one store and not a store sign-in, hence
// @NoTenant() and @Public(); PlatformGuard checks the superadmin (or X-Platform-Key).
@ApiTags('Platform')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'X-Platform-Key',
  required: false,
  description: 'For scripts, instead of a superadmin sign-in',
})
@NoTenant()
@Public()
@UseGuards(PlatformGuard)
@Controller('platform/sellers')
export class PlatformStoresController {
  constructor(private readonly stores: PlatformStoresService) {}

  @Post()
  @ApiOperation({
    summary: 'Open a new store with its owner account',
    description:
      'Only the store name and the owner (name, username, password) are needed. The ' +
      'store starts PENDING; the owner signs in with the username, finishes the setup ' +
      '(web address, contact details) and that opens it.',
  })
  @ApiCreatedResponse({ type: SellerCreatedDto })
  @ApiConflictResponse({ description: 'The slug or owner username is taken' })
  create(@Body() dto: CreateSellerDto): Promise<SellerCreatedDto> {
    return this.stores.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Stores, newest first, with owner, customers, orders and revenue',
  })
  @ApiOkResponse({ type: PlatformStoreListDto })
  list(@Query() query: PlatformStoreQueryDto): Promise<PlatformStoreListDto> {
    return this.stores.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One store with its numbers and domains' })
  @ApiOkResponse({ type: PlatformStoreDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformStoreDetailDto> {
    return this.stores.detail(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a store or change its shop design' })
  @ApiOkResponse({ type: PlatformStoreDetailDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformStoreDto,
  ): Promise<PlatformStoreDetailDto> {
    return this.stores.update(id, dto);
  }

  @Post(':id/domains')
  @ApiOperation({
    summary: 'Give a store a domain of its own',
    description:
      'Serves the store at once (no DNS check: the platform vouches for it). The first ' +
      'domain becomes the one the store links to.',
  })
  @ApiCreatedResponse({ type: [PlatformDomainDto] })
  @ApiConflictResponse({ description: 'A store has this domain already' })
  addDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddDomainDto,
  ): Promise<PlatformDomainDto[]> {
    return this.stores.addDomain(id, dto.hostname);
  }

  @Post(':id/domains/:domainId/primary')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Make a domain the one the store links to' })
  @ApiOkResponse({ type: [PlatformDomainDto] })
  makePrimaryDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('domainId', ParseUUIDPipe) domainId: string,
  ): Promise<PlatformDomainDto[]> {
    return this.stores.makePrimaryDomain(id, domainId);
  }

  @Delete(':id/domains/:domainId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take a domain away from a store' })
  @ApiNoContentResponse()
  async removeDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('domainId', ParseUUIDPipe) domainId: string,
  ): Promise<void> {
    await this.stores.removeDomain(id, domainId);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Open, suspend or close a store' })
  @ApiOkResponse({ type: StoreSettingsDto })
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSellerStatusDto,
  ): Promise<StoreSettingsDto> {
    return this.stores.setStatus(id, dto.status);
  }

  @Patch(':id/owner')
  @ApiOperation({
    summary: "Change the owner's name, username or password, or block them",
    description: 'A new password or a block signs the owner out everywhere.',
  })
  @ApiOkResponse({ type: PlatformOwnerDto })
  @ApiConflictResponse({ description: 'Another owner has this username' })
  updateOwner(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoreOwnerDto,
  ): Promise<PlatformOwnerDto> {
    return this.stores.updateOwner(id, dto);
  }
}
