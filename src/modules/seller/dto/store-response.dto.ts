import { ApiProperty } from '@nestjs/swagger';
import { SellerStatus } from '../../../generated/prisma/client.js';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

// What any storefront may show: header, footer, contact page, checkout fees.
export class StoreProfileDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'NextPower' })
  name: string;

  @ApiProperty({ example: 'next-power' })
  slug: string;

  @ApiProperty({ nullable: true, type: String })
  logoUrl: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '#1d4ed8',
    description:
      "The store's own colour; the seller centre themes itself with it",
  })
  brandColor: string | null;

  @ApiProperty({ example: 'BDT' })
  currency: string;

  @ApiProperty({
    example: 'support@nextpower.com.bd',
    nullable: true,
    type: String,
    description: 'null until the owner finishes the store setup',
  })
  email: string | null;

  @ApiProperty({ example: '+8809612345678', nullable: true, type: String })
  phone: string | null;

  @ApiProperty({ nullable: true, type: String })
  address: string | null;

  @ApiProperty({ nullable: true, type: String })
  supportHours: string | null;

  @ApiProperty({ example: '5.00', description: 'VAT in percent' })
  taxRate: string;

  @ApiProperty({ example: '15000.00', nullable: true, type: String })
  installationFee: string | null;

  @ApiProperty({
    example: 'next-power.myplatform.com',
    description:
      'The primary custom domain if verified, else the platform subdomain',
  })
  primaryHost: string;

  @ApiProperty({
    enum: SellerStatus,
    description: 'PENDING: not open to shoppers yet',
  })
  status: SellerStatus;

  @ApiProperty({
    example: 'next-power',
    nullable: true,
    type: String,
    description:
      'The shop design the frontend serves on this store’s domains; null for the simple page',
  })
  storefront: string | null;
}

// The full settings, for the store's own staff.
export class StoreSettingsDto extends StoreProfileDto {
  @ApiProperty({ example: 5 })
  lowStockThreshold: number;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'VAT registration (BIN), printed on invoices',
  })
  taxId: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Printed at the foot of every invoice',
  })
  invoiceNote: string | null;

  @ApiProperty()
  notifyNewOrder: boolean;

  @ApiProperty()
  notifyLowStock: boolean;

  @ApiProperty()
  notifyWeeklySummary: boolean;

  @ApiProperty({
    nullable: true,
    type: Date,
    description:
      'When the owner finished the first-sign-in setup; null sends them to it',
  })
  setupCompletedAt: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class SellerCreatedDto {
  @ApiProperty({ type: StoreSettingsDto })
  store: StoreSettingsDto;

  @ApiProperty({ type: UserResponseDto })
  owner: UserResponseDto;
}
