import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fixed2 } from '../../common/utils/money.js';
import { hashPassword } from '../../common/utils/password.js';
import { slugify } from '../../common/utils/slug.js';
import type { Seller } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RESERVED_SLUGS } from '../../tenant/host.js';
import { TenantService } from '../../tenant/tenant.service.js';
import { USER_PUBLIC_FIELDS } from '../users/dto/user-response.dto.js';
import type { CreateSellerDto } from './dto/create-seller.dto.js';
import type { StoreSetupDto } from './dto/store-setup.dto.js';
import { parseStoreDomain } from './store-domain.js';
import type {
  SellerCreatedDto,
  StoreProfileDto,
  StoreSettingsDto,
} from './dto/store-response.dto.js';
import type { UpdateStoreSettingsDto } from './dto/update-store-settings.dto.js';

// Stores themselves. The sellers table is the tenant list, so this service works on it with
// the plain PrismaService and an explicit seller id; every change clears the store cache.
@Injectable()
export class SellerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  // A new store with its order counter and owner account, all or nothing. Without a slug the
  // store gets one made from its name; the owner picks the real one during setup.
  async createSeller(dto: CreateSellerDto): Promise<SellerCreatedDto> {
    if (dto.slug) await this.assertSlugFree(dto.slug);
    const slug = dto.slug ?? (await this.freeSlugFor(dto.name));
    const domain = dto.domain ? await this.freeDomain(dto.domain) : undefined;
    const takenUsername = await this.prisma.user.findFirst({
      where: { role: 'OWNER', username: dto.owner.username },
      select: { id: true },
    });
    if (takenUsername) {
      throw new ConflictException(
        'Another store owner already has this username',
      );
    }
    const passwordHash = await hashPassword(dto.owner.password);
    const { seller, owner } = await this.prisma.$transaction(async (tx) => {
      const seller = await tx.seller.create({
        data: {
          name: dto.name,
          slug,
          email: dto.email ?? null,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          status: dto.status ?? 'PENDING',
          storefront: dto.storefront ?? null,
        },
      });
      await tx.orderCounter.create({ data: { sellerId: seller.id } });
      // The superadmin vouches for the domain, so it serves the store at once.
      if (domain) {
        await tx.sellerDomain.create({
          data: {
            sellerId: seller.id,
            hostname: domain,
            verificationToken: randomBytes(16).toString('hex'),
            verifiedAt: new Date(),
            isPrimary: true,
          },
        });
      }
      const owner = await tx.user.create({
        data: {
          sellerId: seller.id,
          role: 'OWNER',
          name: dto.owner.name,
          username: dto.owner.username,
          phone: dto.owner.phone ?? null,
          email: dto.owner.email ?? null,
          passwordHash,
        },
        select: USER_PUBLIC_FIELDS,
      });
      return { seller, owner };
    });
    // A cached "no store here" answer for the new slug must not linger.
    this.tenants.invalidate();
    return { store: await this.toSettings(seller), owner };
  }

  // The owner's first sign-in: web address and contact details. A store waiting for this
  // (PENDING) opens when it is done; one the platform suspended or closed stays that way.
  async completeSetup(
    sellerId: string,
    dto: StoreSetupDto,
  ): Promise<StoreSettingsDto> {
    await this.assertSlugFree(dto.slug, sellerId);
    const current = await this.requireSeller(sellerId);
    const seller = await this.prisma.seller.update({
      where: { id: sellerId },
      data: {
        slug: dto.slug,
        name: dto.name ?? current.name,
        email: dto.email,
        phone: dto.phone,
        address: dto.address || current.address,
        supportHours: dto.supportHours || current.supportHours,
        setupCompletedAt: current.setupCompletedAt ?? new Date(),
        status: current.status === 'PENDING' ? 'ACTIVE' : current.status,
      },
    });
    this.tenants.invalidate();
    return this.toSettings(seller);
  }

  // A new subdomain. Links to the old one stop working at once.
  async changeSlug(sellerId: string, slug: string): Promise<StoreSettingsDto> {
    await this.assertSlugFree(slug, sellerId);
    const seller = await this.prisma.seller.update({
      where: { id: sellerId },
      data: { slug },
    });
    this.tenants.invalidate();
    return this.toSettings(seller);
  }

  async setStatus(
    sellerId: string,
    status: Seller['status'],
  ): Promise<StoreSettingsDto> {
    const seller = await this.prisma.seller.update({
      where: { id: sellerId },
      data: { status },
    });
    this.tenants.invalidate();
    return this.toSettings(seller);
  }

  async listSellers(): Promise<StoreSettingsDto[]> {
    const sellers = await this.prisma.seller.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return Promise.all(sellers.map((seller) => this.toSettings(seller)));
  }

  async getProfile(sellerId: string): Promise<StoreProfileDto> {
    return this.toProfile(await this.requireSeller(sellerId));
  }

  async getSettings(sellerId: string): Promise<StoreSettingsDto> {
    return this.toSettings(await this.requireSeller(sellerId));
  }

  async updateSettings(
    sellerId: string,
    dto: UpdateStoreSettingsDto,
  ): Promise<StoreSettingsDto> {
    const seller = await this.prisma.seller.update({
      where: { id: sellerId },
      data: dto,
    });
    this.tenants.invalidate();
    return this.toSettings(seller);
  }

  // A domain for a store, checked and as stored; refused when any store has it already.
  async freeDomain(raw: string): Promise<string> {
    const hostname = parseStoreDomain(raw, this.tenants.platformDomain);
    const taken = await this.prisma.sellerDomain.findUnique({
      where: { hostname },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(`${hostname} is already a store's domain`);
    }
    return hostname;
  }

  // Reserved or another store's. Two stores racing for one slug still meet the unique index
  // (PrismaExceptionFilter answers 409 with the same message).
  private async assertSlugFree(slug: string, sellerId?: string) {
    if (RESERVED_SLUGS.has(slug)) {
      throw new BadRequestException(
        `"${slug}" is reserved. Choose another address.`,
      );
    }
    const owner = await this.prisma.seller.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (owner && owner.id !== sellerId) {
      throw new ConflictException('Another store already uses this address');
    }
  }

  // The store's name as a slug, with a random ending when it is taken or reserved. A store
  // named in Bangla (nothing left after slugify) becomes store-xxxxxx.
  private async freeSlugFor(name: string): Promise<string> {
    const base = slugify(name).slice(0, 32).replace(/-+$/, '');
    const candidates = base.length >= 3 ? [base] : [];
    for (let i = 0; i < 5; i++) {
      candidates.push(
        `${base.length >= 3 ? base : 'store'}-${randomBytes(3).toString('hex')}`,
      );
    }
    for (const slug of candidates) {
      if (RESERVED_SLUGS.has(slug)) continue;
      const taken = await this.prisma.seller.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) return slug;
    }
    throw new ConflictException(
      'Could not find a free store address; give a slug',
    );
  }

  private async requireSeller(sellerId: string): Promise<Seller> {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
    });
    if (!seller) throw new NotFoundException('Store not found');
    return seller;
  }

  private async toProfile(seller: Seller): Promise<StoreProfileDto> {
    const primary = await this.prisma.sellerDomain.findFirst({
      where: {
        sellerId: seller.id,
        isPrimary: true,
        verifiedAt: { not: null },
      },
      select: { hostname: true },
    });
    return {
      id: seller.id,
      name: seller.name,
      slug: seller.slug,
      logoUrl: seller.logoUrl,
      brandColor: seller.brandColor,
      currency: seller.currency,
      email: seller.email,
      phone: seller.phone,
      address: seller.address,
      supportHours: seller.supportHours,
      taxRate: fixed2(seller.taxRate),
      installationFee: fixed2(seller.installationFee),
      primaryHost: primary?.hostname ?? this.tenants.platformHost(seller.slug),
      status: seller.status,
      storefront: seller.storefront,
    };
  }

  async toSettings(seller: Seller): Promise<StoreSettingsDto> {
    return Object.assign(await this.toProfile(seller), {
      lowStockThreshold: seller.lowStockThreshold,
      taxId: seller.taxId,
      invoiceNote: seller.invoiceNote,
      notifyNewOrder: seller.notifyNewOrder,
      notifyLowStock: seller.notifyLowStock,
      notifyWeeklySummary: seller.notifyWeeklySummary,
      setupCompletedAt: seller.setupCompletedAt,
      createdAt: seller.createdAt,
      updatedAt: seller.updatedAt,
    });
  }
}
