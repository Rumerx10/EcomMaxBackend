import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CursorQueryDto } from '../../../common/dto/cursor-query.dto.js';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../../../common/utils/password.js';
import { SLUG_PATTERN } from '../../../common/utils/slug.js';
import {
  normalizeUsername,
  USERNAME_PATTERN,
  USERNAME_RULE,
} from '../../../common/utils/username.js';
import { SellerStatus } from '../../../generated/prisma/client.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class PlatformStoreQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: SellerStatus })
  @IsOptional()
  @IsIn(Object.values(SellerStatus))
  status?: SellerStatus;

  @ApiPropertyOptional({
    enum: ['pending', 'done'],
    description: 'pending: the owner has not finished the first-sign-in setup',
  })
  @IsOptional()
  @IsIn(['pending', 'done'])
  setup?: 'pending' | 'done';

  @ApiPropertyOptional({
    description: "Part of the store's name or address, or its owner's username",
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class PlatformOwnerDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Karim Uddin' })
  name: string;

  @ApiProperty({ example: 'solarbari', nullable: true, type: String })
  username: string | null;

  @ApiProperty({ nullable: true, type: String })
  phone: string | null;

  @ApiProperty({ nullable: true, type: String })
  email: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ nullable: true, type: Date })
  lastLoginAt: Date | null;
}

// One store in the superadmin's list, with its numbers.
export class PlatformStoreDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Solar Bari' })
  name: string;

  @ApiProperty({ example: 'solar-bari' })
  slug: string;

  @ApiProperty({ enum: SellerStatus })
  status: SellerStatus;

  @ApiProperty({ nullable: true, type: String })
  logoUrl: string | null;

  @ApiProperty({ nullable: true, type: String })
  brandColor: string | null;

  @ApiProperty({ example: 'solarbari.com' })
  primaryHost: string;

  @ApiProperty({
    example: 'next-power',
    nullable: true,
    type: String,
    description:
      'The shop design served on its domains; null for the simple page',
  })
  storefront: string | null;

  @ApiProperty({ description: 'The owner finished the first-sign-in setup' })
  setupComplete: boolean;

  @ApiProperty({ type: PlatformOwnerDto, nullable: true })
  owner: PlatformOwnerDto | null;

  @ApiProperty({ example: 120 })
  customers: number;

  @ApiProperty({
    example: 48,
    description: 'Orders, cancelled and returned ones left out',
  })
  orders: number;

  @ApiProperty({
    example: '254300.00',
    description: 'Order totals, cancelled and returned ones left out',
  })
  revenue: string;

  @ApiProperty()
  createdAt: Date;
}

export class PlatformStoreListDto {
  @ApiProperty({ type: [PlatformStoreDto] })
  data: PlatformStoreDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;
}

export class PlatformDomainDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'solarbari.com' })
  hostname: string;

  @ApiProperty()
  isPrimary: boolean;

  @ApiProperty()
  verified: boolean;
}

export class PlatformStoreDetailDto extends PlatformStoreDto {
  @ApiProperty({ nullable: true, type: String })
  email: string | null;

  @ApiProperty({ nullable: true, type: String })
  phone: string | null;

  @ApiProperty({ nullable: true, type: String })
  address: string | null;

  @ApiProperty({ example: 'BDT' })
  currency: string;

  @ApiProperty({ example: 2 })
  managers: number;

  @ApiProperty({ example: 27 })
  products: number;

  @ApiProperty({
    example: '18200.00',
    description: 'Revenue this calendar month (Dhaka time)',
  })
  revenueThisMonth: string;

  @ApiProperty({
    example: '96000.00',
    description: 'Paid orders, cancelled and returned ones left out',
  })
  collected: string;

  @ApiProperty({ nullable: true, type: Date })
  lastOrderAt: Date | null;

  @ApiProperty({ nullable: true, type: Date })
  setupCompletedAt: Date | null;

  @ApiProperty({ type: [PlatformDomainDto] })
  domains: PlatformDomainDto[];
}

// What the superadmin can change about a store's owner account. A new password or a block
// signs the owner out everywhere.
export class UpdateStoreOwnerDto {
  @ApiPropertyOptional({ example: 'Karim Uddin' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({ example: 'solarbari', description: USERNAME_RULE })
  @IsOptional()
  @Transform(normalizeUsername)
  @Matches(USERNAME_PATTERN, { message: USERNAME_RULE })
  username?: string;

  @ApiPropertyOptional({ description: 'A new password for the owner' })
  @IsOptional()
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: `Password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters`,
  })
  password?: string;

  @ApiPropertyOptional({
    description: 'false blocks the owner from signing in',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// What the superadmin changes about a store itself.
export class UpdatePlatformStoreDto {
  @ApiPropertyOptional({ example: 'Solar Bari' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({
    example: 'next-power',
    nullable: true,
    description:
      'The shop design served on its domains; null for the simple page',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @ValidateIf((_, value) => value !== null)
  @Matches(SLUG_PATTERN, {
    message: 'storefront is a design key, like next-power',
  })
  @MaxLength(40)
  storefront?: string | null;
}
