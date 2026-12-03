import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fixed2 } from '../../common/utils/money.js';
import { type PlatformMember, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  CreatePlatformMemberDto,
  PlatformMemberDto,
  UpdatePlatformMemberDto,
} from './dto/platform-ledger.dto.js';

const ZERO = new Prisma.Decimal(0);

// The people who pay the platform's costs and get money back: founders and partners. Picked
// on each ledger entry. A member with entries is archived rather than deleted, so the books
// keep adding up.
@Injectable()
export class PlatformMembersService {
  constructor(private readonly prisma: PrismaService) {}

  // Active members first, each group in the order they were added.
  async list(): Promise<PlatformMemberDto[]> {
    const members = await this.prisma.platformMember.findMany({
      orderBy: [
        { archivedAt: { sort: 'asc', nulls: 'first' } },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    return this.withTotals(members);
  }

  async create(dto: CreatePlatformMemberDto): Promise<PlatformMemberDto> {
    await this.refuseTakenName(dto.name);
    const member = await this.prisma.platformMember.create({
      data: { name: dto.name, note: dto.note ?? null },
    });
    return (await this.withTotals([member]))[0];
  }

  async update(
    id: string,
    dto: UpdatePlatformMemberDto,
  ): Promise<PlatformMemberDto> {
    const existing = await this.require(id);
    const name = dto.name ?? undefined;
    if (name && name.toLowerCase() !== existing.name.toLowerCase()) {
      await this.refuseTakenName(name, id);
    }
    const member = await this.prisma.platformMember.update({
      where: { id },
      data: {
        name,
        note: dto.note === undefined ? undefined : dto.note,
        archivedAt:
          dto.archived === undefined
            ? undefined
            : dto.archived
              ? (existing.archivedAt ?? new Date())
              : null,
      },
    });
    return (await this.withTotals([member]))[0];
  }

  async remove(id: string): Promise<void> {
    const member = await this.require(id);
    const entries = await this.prisma.platformLedgerEntry.count({
      where: { memberId: id },
    });
    if (entries > 0) {
      throw new ConflictException(
        `${member.name} has entries in the books. Archive them instead.`,
      );
    }
    await this.prisma.platformMember.delete({ where: { id } });
  }

  // For a new entry, or one moved to another member: they must exist and not be archived.
  async requireForEntry(id: string): Promise<PlatformMember> {
    const member = await this.prisma.platformMember.findUnique({
      where: { id },
    });
    if (!member) throw new NotFoundException('Member not found');
    if (member.archivedAt) {
      throw new ConflictException(
        `${member.name} is archived. Bring them back to add entries for them.`,
      );
    }
    return member;
  }

  private async require(id: string): Promise<PlatformMember> {
    const member = await this.prisma.platformMember.findUnique({
      where: { id },
    });
    if (!member) throw new NotFoundException('Member not found');
    return member;
  }

  // Two members with the same name would be impossible to tell apart in the pickers.
  private async refuseTakenName(name: string, exceptId?: string) {
    const taken = await this.prisma.platformMember.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(`There is a member called ${name} already`);
    }
  }

  private async withTotals(
    members: PlatformMember[],
  ): Promise<PlatformMemberDto[]> {
    if (members.length === 0) return [];
    const ids = members.map((member) => member.id);
    const [sums, latest] = await Promise.all([
      this.prisma.platformLedgerEntry.groupBy({
        by: ['memberId', 'kind'],
        where: { memberId: { in: ids } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.platformLedgerEntry.groupBy({
        by: ['memberId'],
        where: { memberId: { in: ids } },
        _max: { date: true },
      }),
    ]);
    return members.map((member) => {
      const sum = (kind: 'COST' | 'RETURN') =>
        sums.find((row) => row.memberId === member.id && row.kind === kind);
      const spent = sum('COST')?._sum.amount ?? ZERO;
      const returned = sum('RETURN')?._sum.amount ?? ZERO;
      const last = latest.find((row) => row.memberId === member.id)?._max.date;
      return {
        id: member.id,
        name: member.name,
        note: member.note,
        archived: member.archivedAt !== null,
        spent: fixed2(spent),
        returned: fixed2(returned),
        balance: fixed2(spent.minus(returned)),
        entries:
          (sum('COST')?._count._all ?? 0) + (sum('RETURN')?._count._all ?? 0),
        lastEntryOn: last ? last.toISOString().slice(0, 10) : null,
        createdAt: member.createdAt,
      };
    });
  }
}
