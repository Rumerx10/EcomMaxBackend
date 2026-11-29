import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { SLUG_PATTERN } from '../../../common/utils/slug.js';
import { STORE_PHONE_PATTERN } from './create-seller.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const slugRule = {
  message: 'Use lowercase letters, digits and dashes, like solar-bari',
};

// The store's address on the platform: <slug>.<platform domain>.
export class ChangeSlugDto {
  @ApiProperty({
    example: 'solar-bari',
    description: '3 to 40 lowercase letters, digits and dashes',
  })
  @Transform(lower)
  @Matches(SLUG_PATTERN, slugRule)
  @Length(3, 40)
  slug: string;
}

// What the owner fills in the first time they sign in: the web address and how customers
// reach the store. Finishing it opens a PENDING store.
export class StoreSetupDto extends ChangeSlugDto {
  @ApiPropertyOptional({ example: 'Solar Bari' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  name?: string;

  @ApiProperty({ example: 'support@solarbari.com' })
  @Transform(lower)
  @IsEmail({}, { message: 'Enter the store’s email address' })
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: '+8809612345678' })
  @Transform(trim)
  @Matches(STORE_PHONE_PATTERN, { message: 'Enter the store’s phone number' })
  phone: string;

  @ApiPropertyOptional({ example: 'House 42, Road 11, Banani, Dhaka 1213' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 'Saturday to Thursday, 9:00 to 21:00' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  supportHours?: string;
}
