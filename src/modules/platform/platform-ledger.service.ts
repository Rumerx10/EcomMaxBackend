import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toCursorPage } from '../../common/dto/cursor-query.dto.js';
import { fixed2 } from '../../common/utils/money.js';
import {
  type PlatformEntryKind,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  CreateLedgerEntryDto,
  LedgerEntryDto,
  LedgerListDto,
  LedgerQueryDto,
  LedgerSummaryDto,
  LedgerTotalsDto,
  UpdateLedgerEntryDto,
} from './dto/platform-ledger.dto.js';
import { PlatformMembersService } from './platform-members.service.js';
import { monthStarts } from './platform-period.js';

const ENTRY_FIELDS = {
  id: true,
  kind: true,
  title: true,
  category: true,
  amount: true,
  date: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  member: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} as const satisfies Prisma.PlatformLedgerEntrySelect;

type EntryRow = Prisma.PlatformLedgerEntryGetPayload<{
  select: typeof ENTRY_FIELDS;
}>;

interface MonthRow {
  month: string;
  kind: PlatformEntryKind;
  amount: string;
}

const ZERO = new Prisma.Decimal(0);

// Dates are calendar days ("2026-11-30"), stored in a DATE column as UTC midnight.
const fromDay = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

const toDto = ({
  amount,
  date,
  createdBy,
  ...entry
}: EntryRow): LedgerEntryDto => ({
  ...entry,
  amount: fixed2(amount),
  date: toDay(date),
  recordedBy: createdBy,
});

// Sums of a groupBy by kind: what went out (costs) and what came back (returns).
const byKind = (
  rows: {
    kind: PlatformEntryKind;
    _sum: { amount: Prisma.Decimal | null };
    _count: { _all: number };
  }[],
) => {
  const row = (kind: PlatformEntryKind) => rows.find((r) => r.kind === kind);
  return {
    cost: row('COST')?._sum.amount ?? ZERO,
    returned: row('RETURN')?._sum.amount ?? ZERO,
    costs: row('COST')?._count._all ?? 0,
    returns: row('RETURN')?._count._all ?? 0,
  };
};

// The platform's own books for the superadmin panel: what running it costs, who paid, and
// what came back to them. Amounts are BDT.
@Injectable()
export class PlatformLedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly members: PlatformMembersService,
  ) {}

  // Newest first, with the totals of everything that matches (not just this page).
  async list(query: LedgerQueryDto): Promise<LedgerListDto> {
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('The start date is after the end date');
    }
    const where = this.where(query);
    const [rows, sums] = await Promise.all([
      this.prisma.platformLedgerEntry.findMany({
        where,
        select: ENTRY_FIELDS,
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      this.prisma.platformLedgerEntry.groupBy({
        by: ['kind'],
        where,
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);
    const page = toCursorPage(rows, query.limit);
    const totals = byKind(sums);
    const listTotals: LedgerTotalsDto = {
      cost: fixed2(totals.cost),
      returned: fixed2(totals.returned),
      entries: totals.costs + totals.returns,
    };
    return {
      data: page.data.map(toDto),
      nextCursor: page.nextCursor,
      totals: listTotals,
    };
  }

  async create(
    dto: CreateLedgerEntryDto,
    adminId: string | null,
  ): Promise<LedgerEntryDto> {
    const kind = dto.kind ?? 'COST';
    await this.members.requireForEntry(dto.memberId);
    const entry = await this.prisma.platformLedgerEntry.create({
      data: {
        kind,
        title: dto.title,
        category: await this.categoryFor(kind, dto.category),
        amount: dto.amount,
        date: fromDay(dto.date),
        memberId: dto.memberId,
        note: dto.note ?? null,
        createdById: adminId,
      },
      select: ENTRY_FIELDS,
    });
    return toDto(entry);
  }

  async update(id: string, dto: UpdateLedgerEntryDto): Promise<LedgerEntryDto> {
    const existing = await this.prisma.platformLedgerEntry.findUnique({
      where: { id },
      select: { kind: true, category: true, memberId: true },
    });
    if (!existing) throw new NotFoundException('Entry not found');
    const kind = dto.kind ?? existing.kind;
    const memberId = dto.memberId ?? existing.memberId;
    // An entry of a member who was archived later can still be corrected.
    if (memberId !== existing.memberId) {
      await this.members.requireForEntry(memberId);
    }
    const entry = await this.prisma.platformLedgerEntry.update({
      where: { id },
      data: {
        kind,
        title: dto.title ?? undefined,
        category: await this.categoryFor(
          kind,
          dto.category === undefined ? existing.category : dto.category,
        ),
        amount: dto.amount ?? undefined,
        date: dto.date ? fromDay(dto.date) : undefined,
        memberId,
        note: dto.note === undefined ? undefined : dto.note,
      },
      select: ENTRY_FIELDS,
    });
    return toDto(entry);
  }

  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.platformLedgerEntry.deleteMany({
      where: { id },
    });
    if (count === 0) throw new NotFoundException('Entry not found');
  }

  // All-time totals, costs by category and the last 12 months (Bangladesh months).
  async summary(now = new Date()): Promise<LedgerSummaryDto> {
    const { months } = monthStarts(now);
    const thisMonth = fromDay(`${months[11]}-01`);
    const lastMonth = fromDay(`${months[10]}-01`);
    const yearFrom = `${months[0]}-01`;
    const costSum = (date: Prisma.DateTimeFilter) =>
      this.prisma.platformLedgerEntry.aggregate({
        where: { kind: 'COST', date },
        _sum: { amount: true },
      });

    const [sums, first, current, previous, categories, monthRows] =
      await Promise.all([
        this.prisma.platformLedgerEntry.groupBy({
          by: ['kind'],
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.platformLedgerEntry.aggregate({ _min: { date: true } }),
        costSum({ gte: thisMonth }),
        costSum({ gte: lastMonth, lt: thisMonth }),
        this.prisma.platformLedgerEntry.groupBy({
          by: ['category'],
          where: { kind: 'COST' },
          _sum: { amount: true },
          _count: { _all: true },
          orderBy: { _sum: { amount: 'desc' } },
        }),
        this.prisma.$queryRaw<MonthRow[]>`
          SELECT to_char(e."date", 'YYYY-MM') AS month,
                 e."kind" AS kind,
                 coalesce(sum(e."amount"), 0)::text AS amount
          FROM platform_ledger_entries e
          WHERE e."date" >= ${yearFrom}::date
          GROUP BY 1, 2`,
      ]);

    const totals = byKind(sums);
    const monthAmount = (month: string, kind: PlatformEntryKind) =>
      new Prisma.Decimal(
        monthRows.find((row) => row.month === month && row.kind === kind)
          ?.amount ?? 0,
      ).toFixed(2);

    return {
      totals: {
        cost: fixed2(totals.cost),
        returned: fixed2(totals.returned),
        outstanding: fixed2(totals.cost.minus(totals.returned)),
        costs: totals.costs,
        returns: totals.returns,
        firstDate: first._min.date ? toDay(first._min.date) : null,
        thisMonthCost: fixed2(current._sum.amount ?? ZERO),
        lastMonthCost: fixed2(previous._sum.amount ?? ZERO),
      },
      categories: categories.map((row) => ({
        category: row.category ?? 'Other',
        amount: fixed2(row._sum.amount ?? ZERO),
        entries: row._count._all,
      })),
      months: months.map((month) => ({
        month,
        cost: monthAmount(month, 'COST'),
        returned: monthAmount(month, 'RETURN'),
      })),
    };
  }

  private where(query: LedgerQueryDto): Prisma.PlatformLedgerEntryWhereInput {
    const where: Prisma.PlatformLedgerEntryWhereInput = {};
    if (query.kind) where.kind = query.kind;
    if (query.memberId) where.memberId = query.memberId;
    if (query.category) {
      where.category = { equals: query.category, mode: 'insensitive' };
    }
    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: fromDay(query.from) } : {}),
        ...(query.to ? { lte: fromDay(query.to) } : {}),
      };
    }
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' } as const;
      where.OR = [
        { title: contains },
        { category: contains },
        { note: contains },
        { member: { name: contains } },
      ];
    }
    return where;
  }

  // Costs need a category, returns have none. A category typed in another case joins the one
  // already in the books ("server" -> "Server"), so the breakdown doesn't split.
  private async categoryFor(
    kind: PlatformEntryKind,
    category: string | null | undefined,
  ): Promise<string | null> {
    if (kind === 'RETURN') return null;
    if (!category) {
      throw new BadRequestException('Pick a category for the cost');
    }
    const existing = await this.prisma.platformLedgerEntry.findFirst({
      where: { category: { equals: category, mode: 'insensitive' } },
      select: { category: true },
      orderBy: { createdAt: 'asc' },
    });
    return existing?.category ?? category;
  }
}
