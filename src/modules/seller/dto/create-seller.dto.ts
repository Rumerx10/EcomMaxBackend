import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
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
import { IsBdPhone } from '../../../common/validators/is-bd-phone.decorator.js';
import { SellerStatus } from '../../../generated/prisma/client.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const STORE_PHONE_PATTERN = /^\+?[0-9 ()-]{6,20}$/;

// The store owner's account. They sign in to the seller centre with the username, which is
// unique among store owners, so it alone finds their store.
export class StoreOwnerDto {
  @ApiProperty({ example: 'Karim Uddin', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({ example: 'solarbari', description: USERNAME_RULE })
  @Transform(normalizeUsername)
  @Matches(USERNAME_PATTERN, { message: USERNAME_RULE })
  username: string;

  @ApiProperty({ example: 'correct horse battery' })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: `Password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters`,
  })
  password: string;

  @ApiPropertyOptional({
    example: '01712345678',
    description: 'Lets the owner sign in with the phone too',
  })
  @IsOptional()
  @IsBdPhone()
  phone?: string;

  @ApiPropertyOptional({ example: 'karim@example.com' })
  @IsOptional()
  @Transform(lower)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email?: string;
}

// A new store needs only its name and the owner's sign-in; the owner fills in the rest (web
// address, contact details) the first time they sign in.
export class CreateSellerDto {
  @ApiProperty({ example: 'Solar Bari' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiPropertyOptional({
    example: 'solar-bari',
    description:
      'The store subdomain: solar-bari.<platform domain>, 3 to 40 characters. ' +
      'Made from the name when left out; the owner can change it during setup.',
  })
  @IsOptional()
  @Transform(lower)
  @Matches(SLUG_PATTERN, {
    message: 'Use lowercase letters, digits and dashes, like next-power',
  })
  @Length(3, 40)
  slug?: string;

  @ApiPropertyOptional({
    example: 'solarbari.com',
    description:
      "The store's own domain; its shop is served there (point the domain's DNS at the " +
      'storefront app). Trusted, so it serves at once; "www." is dropped and works too.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(253)
  domain?: string;

  @ApiPropertyOptional({
    example: 'next-power',
    description:
      'The shop design the frontend serves on the domain. Left out: a simple page with ' +
      "the store's details until its own design exists.",
  })
  @IsOptional()
  @Transform(lower)
  @Matches(SLUG_PATTERN, {
    message: 'storefront is a design key, like next-power',
  })
  @MaxLength(40)
  storefront?: string;

  @ApiPropertyOptional({
    example: 'support@solarbari.com',
    description: 'The store contact email',
  })
  @IsOptional()
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    example: '+8809612345678',
    description: 'The store contact phone',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(STORE_PHONE_PATTERN, { message: 'Enter a phone number' })
  phone?: string;

  @ApiPropertyOptional({ example: 'House 42, Road 11, Banani, Dhaka 1213' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({
    enum: [SellerStatus.PENDING, SellerStatus.ACTIVE],
    default: SellerStatus.PENDING,
    description:
      'PENDING lets only the owner and managers in; finishing the setup opens the store',
  })
  @IsOptional()
  @IsIn([SellerStatus.PENDING, SellerStatus.ACTIVE])
  status?: 'PENDING' | 'ACTIVE';

  @ApiProperty({ type: StoreOwnerDto })
  @ValidateNested()
  @Type(() => StoreOwnerDto)
  owner: StoreOwnerDto;
}

export class UpdateSellerStatusDto {
  @ApiProperty({ enum: SellerStatus })
  @IsIn(Object.values(SellerStatus))
  status: SellerStatus;
}
