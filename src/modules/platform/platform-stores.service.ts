import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toCursorPage } from '../../common/dto/cursor-query.dto.js';
import { fixed2 } from '../../common/utils/money.js';
import { hashPassword } from '../../common/utils/password.js';
import {
  Prisma,
  type OrderStatus,
  type SellerStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TenantService } from '../../tenant/tenant.service.js';
import type { CreateSellerDto } from '../seller/dto/create-seller.dto.js';
import type {
  SellerCreatedDto,
  StoreSettingsDto,
} from '../seller/dto/store-response.dto.js';
import { MAX_DOMAINS_PER_STORE } from '../seller/domain.service.js';
import { SellerService } from '../seller/seller.service.js';
import type {
  PlatformDomainDto,
  PlatformOwnerDto,
  PlatformStoreDetailDto,
  PlatformStoreDto,
  PlatformStoreListDto,
  PlatformStoreQueryDto,
  UpdatePlatformStoreDto,
  UpdateStoreOwnerDto,
} from './dto/platform-stores.dto.js';
import { monthStarts } from './platform-period.js';

// Cancelled and returned orders bring in no money (as on each store's dashboard).
export const NOT_COUNTED: OrderStatus[] = ['CANCELLED', 'RETURNED'];

const OWNER_FIELDS = {
  id: true,
  name: true,
  username: true,
  phone: true,
  email: true,
  isActive: true,
  lastLoginAt: true,
} as const;

const LIST_INCLUDE = {
  users: { where: { role: 'OWNER' }, select: OWNER_FIELDS, take: 1 },
  domains: {
    where: { isPrimary: true, verifiedAt: { not: null } },
    select: { hostname: true },
    take: 1,
  },
} satisfies Prisma.SellerInclude;

type ListedSeller = Prisma.SellerGetPayload<{ include: typeof LIST_INCLUDE }>;

interface StoreStats {
  customers: number;
  orders: number;
  revenue: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

const toDomainDto = (domain: {
  id: string;
  hostname: string;
  isPrimary: boolean;
  verifiedAt: Date | null;
}): PlatformDomainDto => ({
  id: domain.id,
  hostname: domain.hostname,
  isPrimary: domain.isPrimary,
  verified: domain.verifiedAt !== null,
});

// Every store, as the superadmin sees it. Works across stores on purpose, so it uses the
// plain PrismaService and names sellerId itself in every query.
@Injectable()
export class PlatformStoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sellers: SellerService,
    private readonly tenants: TenantService,
  ) {}

  create(dto: CreateSellerDto): Promise<SellerCreatedDto> {
    return this.sellers.createSeller(dto);
  }

  setStatus(id: string, status: SellerStatus): Promise<StoreSettingsDto> {
    return this.sellers.setStatus(id, status);
  }

  async list(query: PlatformStoreQueryDto): Promise<PlatformStoreListDto> {
    const where: Prisma.SellerWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.setup) {
      where.setupCompletedAt = query.setup === 'pending' ? null : { not: null };
    }
    if (query.search) {
      const text = query.search.toLowerCase();
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { slug: { contains: text } },
        { domains: { some: { hostname: { contains: text } } } },
        { users: { some: { role: 'OWNER', username: { contains: text } } } },
      ];
    }
    const rows = await this.prisma.seller.findMany({
      where,
      include: LIST_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = toCursorPage(rows, query.limit);
    const stats = await this.statsFor(page.data.map((seller) => seller.id));
    return {
      data: page.data.map((seller) => this.toRow(seller, stats.get(seller.id))),
      nextCursor: page.nextCursor,
    };
  }

  async detail(id: string): Promise<PlatformStoreDetailDto> {
    const seller = await this.prisma.seller.findUnique({
      where: { id },
      include: {
        ...LIST_INCLUDE,
        domains: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!seller) throw new NotFoundException('Store not found');

    const counted = { sellerId: id, status: { notIn: NOT_COUNTED } };
    const [stats, managers, products, month, collected, lastOrder] =
      await Promise.all([
        this.statsFor([id]),
        this.prisma.user.count({ where: { sellerId: id, role: 'MANAGER' } }),
        this.prisma.product.count({
          where: { sellerId: id, status: { not: 'ARCHIVED' } },
        }),
        this.prisma.order.aggregate({
          where: { ...counted, createdAt: { gte: monthStarts().thisMonth } },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.aggregate({
          where: { ...counted, paymentStatus: 'PAID' },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.findFirst({
          where: { sellerId: id },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
      ]);
    const primary = seller.domains.find(
      (domain) => domain.isPrimary && domain.verifiedAt,
    );
    return Object.assign(
      this.toRow(
        { ...seller, domains: primary ? [primary] : [] },
        stats.get(id),
      ),
      {
        email: seller.email,
        phone: seller.phone,
        address: seller.address,
        currency: seller.currency,
        managers,
        products,
        revenueThisMonth: fixed2(month._sum.totalAmount ?? ZERO),
        collected: fixed2(collected._sum.totalAmount ?? ZERO),
        lastOrderAt: lastOrder?.createdAt ?? null,
        setupCompletedAt: seller.setupCompletedAt,
        domains: seller.domains.map(toDomainDto),
      },
    );
  }

  async update(
    id: string,
    dto: UpdatePlatformStoreDto,
  ): Promise<PlatformStoreDetailDto> {
    await this.requireStore(id);
    await this.prisma.seller.update({
      where: { id },
      data: { name: dto.name, storefront: dto.storefront },
    });
    this.tenants.invalidate();
    return this.detail(id);
  }

  // A domain the superadmin gives a store serves it at once: the platform vouches for it, so
  // there is no DNS check. The first one becomes the address the store links to.
  async addDomain(id: string, raw: string): Promise<PlatformDomainDto[]> {
    await this.requireStore(id);
    const hostname = await this.sellers.freeDomain(raw);
    const count = await this.prisma.sellerDomain.count({
      where: { sellerId: id },
    });
    if (count >= MAX_DOMAINS_PER_STORE) {
      throw new ConflictException(
        `A store can have at most ${MAX_DOMAINS_PER_STORE} domains`,
      );
    }
    const hasPrimary =
      (await this.prisma.sellerDomain.count({
        where: { sellerId: id, isPrimary: true },
      })) > 0;
    await this.prisma.sellerDomain.create({
      data: {
        sellerId: id,
        hostname,
        verificationToken: randomBytes(16).toString('hex'),
        verifiedAt: new Date(),
        isPrimary: !hasPrimary,
      },
    });
    this.tenants.invalidate();
    return this.domainsOf(id);
  }

  // The address the store links to. A domain still waiting for the owner's DNS check is
  // vouched for by the superadmin here.
  async makePrimaryDomain(
    id: string,
    domainId: string,
  ): Promise<PlatformDomainDto[]> {
    const domain = await this.requireDomain(id, domainId);
    await this.prisma.$transaction([
      this.prisma.sellerDomain.updateMany({
        where: { sellerId: id, isPrimary: true, id: { not: domainId } },
        data: { isPrimary: false },
      }),
      this.prisma.sellerDomain.update({
        where: { id: domainId },
        data: { isPrimary: true, verifiedAt: domain.verifiedAt ?? new Date() },
      }),
    ]);
    this.tenants.invalidate();
    return this.domainsOf(id);
  }

  // The store stops answering there. Removing the primary one hands that role to the oldest
  // verified domain left, if any.
  async removeDomain(id: string, domainId: string): Promise<void> {
    const domain = await this.requireDomain(id, domainId);
    await this.prisma.$transaction(async (tx) => {
      await tx.sellerDomain.delete({ where: { id: domainId } });
      if (!domain.isPrimary) return;
      const next = await tx.sellerDomain.findFirst({
        where: { sellerId: id, verifiedAt: { not: null } },
        orderBy: { createdAt: 'asc' },
      });
      if (next) {
        await tx.sellerDomain.update({
          where: { id: next.id },
          data: { isPrimary: true },
        });
      }
    });
    this.tenants.invalidate();
  }

  private async domainsOf(sellerId: string): Promise<PlatformDomainDto[]> {
    const domains = await this.prisma.sellerDomain.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'asc' },
    });
    return domains.map(toDomainDto);
  }

  private async requireStore(id: string): Promise<void> {
    const store = await this.prisma.seller.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!store) throw new NotFoundException('Store not found');
  }

  private async requireDomain(sellerId: string, domainId: string) {
    const domain = await this.prisma.sellerDomain.findFirst({
      where: { id: domainId, sellerId },
    });
    if (!domain) throw new NotFoundException('Domain not found');
    return domain;
  }

  // Rename, new username, new password or a block. A new password or a block ends every
  // session the owner has, so a stolen sign-in stops working (access tokens already issued
  // run out within JWT_ACCESS_TTL_SECONDS).
  async updateOwner(
    sellerId: string,
    dto: UpdateStoreOwnerDto,
  ): Promise<PlatformOwnerDto> {
    const owner = await this.prisma.user.findFirst({
      where: { sellerId, role: 'OWNER' },
      select: { id: true, username: true },
    });
    if (!owner) throw new NotFoundException('This store has no owner account');
    if (dto.username && dto.username !== owner.username) {
      const taken = await this.prisma.user.findFirst({
        where: { role: 'OWNER', username: dto.username },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException(
          'Another store owner already has this username',
        );
      }
    }
    const updated = await this.prisma.user.update({
      where: { id: owner.id },
      data: {
        name: dto.name,
        username: dto.username,
        isActive: dto.isActive,
        ...(dto.password
          ? { passwordHash: await hashPassword(dto.password) }
          : {}),
      },
      select: OWNER_FIELDS,
    });
    if (dto.password || dto.isActive === false) {
      await this.prisma.session.updateMany({
        where: { sellerId, userId: owner.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return updated;
  }

  // Customers, orders and revenue of a page of stores, in two grouped queries.
  private async statsFor(ids: string[]): Promise<Map<string, StoreStats>> {
    const stats = new Map<string, StoreStats>(
      ids.map((id) => [id, { customers: 0, orders: 0, revenue: ZERO }]),
    );
    if (ids.length === 0) return stats;
    const [customers, orders] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['sellerId'],
        where: { sellerId: { in: ids }, role: 'CUSTOMER' },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['sellerId'],
        where: { sellerId: { in: ids }, status: { notIn: NOT_COUNTED } },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
    ]);
    for (const row of customers)
      stats.get(row.sellerId)!.customers = row._count._all;
    for (const row of orders) {
      const entry = stats.get(row.sellerId)!;
      entry.orders = row._count._all;
      entry.revenue = row._sum.totalAmount ?? ZERO;
    }
    return stats;
  }

  private toRow(seller: ListedSeller, stats?: StoreStats): PlatformStoreDto {
    return {
      id: seller.id,
      name: seller.name,
      slug: seller.slug,
      status: seller.status,
      logoUrl: seller.logoUrl,
      brandColor: seller.brandColor,
      primaryHost:
        seller.domains[0]?.hostname ?? this.tenants.platformHost(seller.slug),
      storefront: seller.storefront,
      setupComplete: seller.setupCompletedAt !== null,
      owner: seller.users[0] ?? null,
      customers: stats?.customers ?? 0,
      orders: stats?.orders ?? 0,
      revenue: fixed2(stats?.revenue ?? ZERO),
      createdAt: seller.createdAt,
    };
  }
}
