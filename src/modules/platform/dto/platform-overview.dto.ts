import { ApiProperty } from '@nestjs/swagger';
import { SellerStatus } from '../../../generated/prisma/client.js';

class StoreCountsDto {
  @ApiProperty({ example: 14 })
  total: number;

  @ApiProperty({ example: 10 })
  active: number;

  @ApiProperty({ example: 2 })
  pending: number;

  @ApiProperty({ example: 1 })
  suspended: number;

  @ApiProperty({ example: 1 })
  closed: number;

  @ApiProperty({
    example: 2,
    description:
      'Open or pending stores whose owner has not finished the setup',
  })
  awaitingSetup: number;

  @ApiProperty({ example: 3 })
  newThisMonth: number;
}

class UserCountsDto {
  @ApiProperty({ example: 5230, description: 'Every account at every store' })
  total: number;

  @ApiProperty({ example: 14 })
  owners: number;

  @ApiProperty({ example: 6 })
  managers: number;

  @ApiProperty({ example: 5210 })
  customers: number;

  @ApiProperty({ example: 180 })
  newCustomersThisMonth: number;

  @ApiProperty({ example: 4, description: 'Deactivated accounts' })
  blocked: number;
}

class MoneyTotalsDto {
  @ApiProperty({ example: 1280 })
  orders: number;

  @ApiProperty({ example: '8250000.00' })
  revenue: string;
}

class RevenueDto {
  @ApiProperty({ type: MoneyTotalsDto, description: 'All time' })
  total: MoneyTotalsDto;

  @ApiProperty({ type: MoneyTotalsDto })
  thisMonth: MoneyTotalsDto;

  @ApiProperty({ type: MoneyTotalsDto })
  lastMonth: MoneyTotalsDto;

  @ApiProperty({
    example: '7100000.00',
    description: 'Paid so far, all time',
  })
  collected: string;
}

class MonthDto {
  @ApiProperty({ example: '2026-11' })
  month: string;

  @ApiProperty({ example: '650000.00' })
  revenue: string;

  @ApiProperty({ example: 96 })
  orders: number;

  @ApiProperty({ example: 1 })
  newStores: number;

  @ApiProperty({ example: 140 })
  newCustomers: number;
}

class TopStoreDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ enum: SellerStatus })
  status: SellerStatus;

  @ApiProperty({ example: 610 })
  orders: number;

  @ApiProperty({ example: '4100000.00' })
  revenue: string;
}

class RecentStoreDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({ enum: SellerStatus })
  status: SellerStatus;

  @ApiProperty()
  setupComplete: boolean;

  @ApiProperty({ nullable: true, type: String })
  ownerName: string | null;

  @ApiProperty()
  createdAt: Date;
}

// The superadmin's dashboard. Money leaves out cancelled and returned orders, and is in
// taka: every store sells in BDT today.
export class PlatformOverviewDto {
  @ApiProperty({ type: StoreCountsDto })
  stores: StoreCountsDto;

  @ApiProperty({ type: UserCountsDto })
  users: UserCountsDto;

  @ApiProperty({ type: RevenueDto })
  revenue: RevenueDto;

  @ApiProperty({
    type: [MonthDto],
    description: 'The last 12 months, oldest first (Dhaka time)',
  })
  months: MonthDto[];

  @ApiProperty({ type: [TopStoreDto], description: 'By revenue, all time' })
  topStores: TopStoreDto[];

  @ApiProperty({ type: [RecentStoreDto] })
  recentStores: RecentStoreDto[];
}
