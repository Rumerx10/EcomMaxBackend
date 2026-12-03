import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CursorQueryDto } from '../../../common/dto/cursor-query.dto.js';
import { PlatformEntryKind } from '../../../generated/prisma/client.js';

// One line of text, tidied: "  Car   rent " -> "Car rent".
const tidy = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

// Text that can be cleared: an empty string or null means none.
const tidyOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : value;
const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'Use a date like 2026-11-30';

// ---- Members ------------------------------------------------------------------------------

export class CreatePlatformMemberDto {
  @ApiProperty({ example: 'Rume' })
  @Transform(tidy)
  @IsString()
  @MinLength(1, { message: 'Enter a name' })
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({ example: 'Co-founder', nullable: true })
  @IsOptional()
  @Transform(tidyOrNull)
  @IsString()
  @MaxLength(120)
  note?: string | null;
}

export class UpdatePlatformMemberDto extends PartialType(
  CreatePlatformMemberDto,
) {
  @ApiPropertyOptional({
    description:
      'true takes the member out of the pickers; their entries stay. false brings them back.',
  })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class PlatformMemberDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Rume' })
  name: string;

  @ApiProperty({ nullable: true, type: String, example: 'Co-founder' })
  note: string | null;

  @ApiProperty()
  archived: boolean;

  @ApiProperty({ example: '12500.00', description: 'Costs this member paid' })
  spent: string;

  @ApiProperty({
    example: '2000.00',
    description: 'Money returned to this member',
  })
  returned: string;

  @ApiProperty({
    example: '10500.00',
    description: 'spent minus returned: what the platform still owes them',
  })
  balance: string;

  @ApiProperty({ example: 14 })
  entries: number;

  @ApiProperty({ nullable: true, type: String, example: '2026-11-30' })
  lastEntryOn: string | null;

  @ApiProperty()
  createdAt: Date;
}

// ---- Entries ------------------------------------------------------------------------------

export class CreateLedgerEntryDto {
  @ApiPropertyOptional({
    enum: PlatformEntryKind,
    default: PlatformEntryKind.COST,
    description:
      'COST: a member paid for something. RETURN: money went back to a member.',
  })
  @IsOptional()
  @IsIn(Object.values(PlatformEntryKind))
  kind?: PlatformEntryKind;

  @ApiProperty({
    example: 'Railway server, November',
    description: 'What it was for',
  })
  @Transform(tidy)
  @IsString()
  @MinLength(1, { message: 'Say what it was for' })
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({
    example: 'Server',
    nullable: true,
    description:
      'Needed for a cost; returns have none. Matches an existing category whatever the case.',
  })
  @IsOptional()
  @Transform(tidyOrNull)
  @IsString()
  @MaxLength(40)
  category?: string | null;

  @ApiProperty({ example: 1500, description: 'BDT, more than 0' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100_000_000)
  amount: number;

  @ApiProperty({
    example: '2026-11-30',
    description: 'The day it was paid (Bangladesh date)',
  })
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  date: string;

  @ApiProperty({ description: 'Who paid (cost) or who got the money (return)' })
  @IsUUID()
  memberId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class UpdateLedgerEntryDto extends PartialType(CreateLedgerEntryDto) {}

export class LedgerQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: PlatformEntryKind })
  @IsOptional()
  @IsIn(Object.values(PlatformEntryKind))
  kind?: PlatformEntryKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  memberId?: string;

  @ApiPropertyOptional({ example: 'Server', description: 'Any case' })
  @IsOptional()
  @Transform(tidy)
  @IsString()
  @MaxLength(40)
  category?: string;

  @ApiPropertyOptional({ example: '2026-11-01', description: 'On or after' })
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30', description: 'On or before' })
  @IsOptional()
  @Matches(DAY, { message: DAY_MESSAGE })
  @IsISO8601({ strict: true }, { message: DAY_MESSAGE })
  to?: string;

  @ApiPropertyOptional({
    description: 'Part of the title, category, note or member name',
  })
  @IsOptional()
  @Transform(tidy)
  @IsString()
  @MaxLength(100)
  search?: string;
}

class LedgerRefDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Rume' })
  name: string;
}

export class LedgerEntryDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: PlatformEntryKind })
  kind: PlatformEntryKind;

  @ApiProperty({ example: 'Railway server, November' })
  title: string;

  @ApiProperty({ nullable: true, type: String, example: 'Server' })
  category: string | null;

  @ApiProperty({ example: '1500.00' })
  amount: string;

  @ApiProperty({ example: '2026-11-30' })
  date: string;

  @ApiProperty({ nullable: true, type: String })
  note: string | null;

  @ApiProperty({ type: LedgerRefDto })
  member: LedgerRefDto;

  @ApiProperty({
    type: LedgerRefDto,
    nullable: true,
    description: 'The superadmin who wrote it down',
  })
  recordedBy: LedgerRefDto | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class LedgerTotalsDto {
  @ApiProperty({ example: '45000.00' })
  cost: string;

  @ApiProperty({ example: '5000.00' })
  returned: string;

  @ApiProperty({ example: 23 })
  entries: number;
}

export class LedgerListDto {
  @ApiProperty({ type: [LedgerEntryDto] })
  data: LedgerEntryDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;

  @ApiProperty({
    type: LedgerTotalsDto,
    description: 'Every entry that matches the filters, not only this page',
  })
  totals: LedgerTotalsDto;
}

class LedgerSummaryTotalsDto {
  @ApiProperty({ example: '45000.00' })
  cost: string;

  @ApiProperty({ example: '5000.00' })
  returned: string;

  @ApiProperty({
    example: '40000.00',
    description:
      'cost minus returned; below 0 when more came back than was spent',
  })
  outstanding: string;

  @ApiProperty({ example: 20 })
  costs: number;

  @ApiProperty({ example: 3 })
  returns: number;

  @ApiProperty({ nullable: true, type: String, example: '2026-06-01' })
  firstDate: string | null;

  @ApiProperty({ example: '6500.00' })
  thisMonthCost: string;

  @ApiProperty({ example: '4200.00' })
  lastMonthCost: string;
}

class LedgerCategoryDto {
  @ApiProperty({ example: 'Server' })
  category: string;

  @ApiProperty({ example: '18000.00' })
  amount: string;

  @ApiProperty({ example: 6 })
  entries: number;
}

class LedgerMonthDto {
  @ApiProperty({ example: '2026-11' })
  month: string;

  @ApiProperty({ example: '6500.00' })
  cost: string;

  @ApiProperty({ example: '0.00' })
  returned: string;
}

export class LedgerSummaryDto {
  @ApiProperty({ type: LedgerSummaryTotalsDto })
  totals: LedgerSummaryTotalsDto;

  @ApiProperty({
    type: [LedgerCategoryDto],
    description: 'Costs by category, largest first',
  })
  categories: LedgerCategoryDto[];

  @ApiProperty({
    type: [LedgerMonthDto],
    description: 'The last 12 months, this one last (Bangladesh months)',
  })
  months: LedgerMonthDto[];
}
