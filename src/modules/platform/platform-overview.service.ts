import { Injectable } from '@nestjs/common';
import { fixed2 } from '../../common/utils/money.js';
import { Prisma, type SellerStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { at, COUNTED } from '../analytics/sql.js';
import type { PlatformOverviewDto } from './dto/platform-overview.dto.js';
import { monthOf, monthStarts } from './platform-period.js';
import { NOT_COUNTED } from './platform-stores.service.js';

interface MonthRevenueRow {
  month: string;
  orders: number;
  revenue: string;
}

interface MonthCountRow {
  month: string;
  count: number;
}

const ZERO = new Prisma.Decimal(0);

// Numbers across every store for the superadmin's dashboard. Each is a single aggregate;
// the monthly series group by Dhaka month in SQL. At far larger scale these become daily
// summaries (PLAN.md step 13).
@Injectable()
export class PlatformOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(now = new Date()): Promise<PlatformOverviewDto> {
    const { thisMonth, lastMonth, yearFrom, months } = monthStarts(now);
    const counted = { status: { notIn: NOT_COUNTED } };
    const totals = (where: Prisma.OrderWhereInput) =>
      this.prisma.order.aggregate({
        where: { ...counted, ...where },
        _count: { _all: true },
        _sum: { totalAmount: true },
      });

    const [
      byStatus,
      awaitingSetup,
      newStores,
      byRole,
      newCustomers,
      blocked,
      allTime,
      current,
      previous,
      collected,
      revenueByMonth,
      storesByMonth,
      customersByMonth,
      top,
      recent,
    ] = await Promise.all([
      this.prisma.seller.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.seller.count({
        where: {
          setupCompletedAt: null,
          status: { in: ['PENDING', 'ACTIVE'] },
        },
      }),
      this.prisma.seller.count({ where: { createdAt: { gte: thisMonth } } }),
      this.prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      this.prisma.user.count({
        where: { role: 'CUSTOMER', createdAt: { gte: thisMonth } },
      }),
      this.prisma.user.count({ where: { isActive: false } }),
      totals({}),
      totals({ createdAt: { gte: thisMonth } }),
      totals({ createdAt: { gte: lastMonth, lt: thisMonth } }),
      this.prisma.order.aggregate({
        where: { ...counted, paymentStatus: 'PAID' },
        _sum: { totalAmount: true },
      }),
      this.prisma.$queryRaw<MonthRevenueRow[]>`
        SELECT ${monthOf(Prisma.sql`o."createdAt"`)} AS month,
               count(*)::int AS orders,
               coalesce(sum(o."totalAmount"), 0)::text AS revenue
        FROM orders o
        WHERE o."createdAt" >= ${at(yearFrom)} AND ${COUNTED}
        GROUP BY 1`,
      this.prisma.$queryRaw<MonthCountRow[]>`
        SELECT ${monthOf(Prisma.sql`s."createdAt"`)} AS month, count(*)::int AS count
        FROM sellers s
        WHERE s."createdAt" >= ${at(yearFrom)}
        GROUP BY 1`,
      this.prisma.$queryRaw<MonthCountRow[]>`
        SELECT ${monthOf(Prisma.sql`u."createdAt"`)} AS month, count(*)::int AS count
        FROM users u
        WHERE u.role = 'CUSTOMER' AND u."createdAt" >= ${at(yearFrom)}
        GROUP BY 1`,
      this.prisma.order.groupBy({
        by: ['sellerId'],
        where: counted,
        _count: { _all: true },
        _sum: { totalAmount: true },
        orderBy: { _sum: { totalAmount: 'desc' } },
        take: 5,
      }),
      this.prisma.seller.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 5,
        include: {
          users: { where: { role: 'OWNER' }, select: { name: true }, take: 1 },
        },
      }),
    ]);

    const statusCount = (status: SellerStatus) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    const roleCount = (role: string) =>
      byRole.find((row) => row.role === role)?._count._all ?? 0;
    const money = (aggregate: typeof allTime) => ({
      orders: aggregate._count._all,
      revenue: fixed2(aggregate._sum.totalAmount ?? ZERO),
    });
    const byMonth = <T extends { month: string }>(rows: T[]) =>
      new Map(rows.map((row) => [row.month, row]));
    const revenueMonths = byMonth(revenueByMonth);
    const storeMonths = byMonth(storesByMonth);
    const customerMonths = byMonth(customersByMonth);

    const topSellers = await this.prisma.seller.findMany({
      where: { id: { in: top.map((row) => row.sellerId) } },
      select: { id: true, name: true, slug: true, status: true },
    });

    return {
      stores: {
        total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
        active: statusCount('ACTIVE'),
        pending: statusCount('PENDING'),
        suspended: statusCount('SUSPENDED'),
        closed: statusCount('CLOSED'),
        awaitingSetup,
        newThisMonth: newStores,
      },
      users: {
        total: byRole.reduce((sum, row) => sum + row._count._all, 0),
        owners: roleCount('OWNER'),
        managers: roleCount('MANAGER'),
        customers: roleCount('CUSTOMER'),
        newCustomersThisMonth: newCustomers,
        blocked,
      },
      revenue: {
        total: money(allTime),
        thisMonth: money(current),
        lastMonth: money(previous),
        collected: fixed2(collected._sum.totalAmount ?? ZERO),
      },
      months: months.map((month) => ({
        month,
        revenue: new Prisma.Decimal(
          revenueMonths.get(month)?.revenue ?? 0,
        ).toFixed(2),
        orders: revenueMonths.get(month)?.orders ?? 0,
        newStores: storeMonths.get(month)?.count ?? 0,
        newCustomers: customerMonths.get(month)?.count ?? 0,
      })),
      topStores: top.flatMap((row) => {
        const seller = topSellers.find((s) => s.id === row.sellerId);
        return seller
          ? [
              {
                ...seller,
                orders: row._count._all,
                revenue: fixed2(row._sum.totalAmount ?? ZERO),
              },
            ]
          : [];
      }),
      recentStores: recent.map((seller) => ({
        id: seller.id,
        name: seller.name,
        slug: seller.slug,
        status: seller.status,
        setupComplete: seller.setupCompletedAt !== null,
        ownerName: seller.users[0]?.name ?? null,
        createdAt: seller.createdAt,
      })),
    };
  }
}
