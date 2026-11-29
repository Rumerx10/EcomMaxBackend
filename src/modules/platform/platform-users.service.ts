import { Injectable, NotFoundException } from '@nestjs/common';
import { toCursorPage } from '../../common/dto/cursor-query.dto.js';
import { normalizeBdPhone } from '../../common/utils/phone.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { USER_PUBLIC_FIELDS } from '../users/dto/user-response.dto.js';
import type {
  PlatformUserDto,
  PlatformUserListDto,
  PlatformUserQueryDto,
  UpdatePlatformUserDto,
} from './dto/platform-users.dto.js';

const PLATFORM_USER_FIELDS = {
  ...USER_PUBLIC_FIELDS,
  lastLoginAt: true,
  seller: { select: { id: true, name: true, slug: true } },
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof PLATFORM_USER_FIELDS }>;

const toDto = ({ seller, ...user }: UserRow): PlatformUserDto => ({
  ...user,
  store: seller,
});

// Every account at every store, for the superadmin: find one, block or unblock it.
@Injectable()
export class PlatformUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PlatformUserQueryDto): Promise<PlatformUserListDto> {
    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role;
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      const phone = normalizeBdPhone(query.search);
      if (phone) where.phone = phone;
      else {
        const text = query.search.toLowerCase();
        where.OR = [
          { name: { contains: query.search, mode: 'insensitive' } },
          { username: { contains: text } },
          { email: { contains: text } },
        ];
      }
    }
    const rows = await this.prisma.user.findMany({
      where,
      select: PLATFORM_USER_FIELDS,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = toCursorPage(rows, query.limit);
    return { data: page.data.map(toDto), nextCursor: page.nextCursor };
  }

  // A blocked account can't sign in, and its sessions end at once.
  async update(
    id: string,
    dto: UpdatePlatformUserDto,
  ): Promise<PlatformUserDto> {
    const exists = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('User not found');
    const user = await this.prisma.user.update({
      where: { id },
      data: { isActive: dto.isActive },
      select: PLATFORM_USER_FIELDS,
    });
    if (!dto.isActive) {
      await this.prisma.session.updateMany({
        where: { sellerId: user.sellerId, userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return toDto(user);
  }
}
