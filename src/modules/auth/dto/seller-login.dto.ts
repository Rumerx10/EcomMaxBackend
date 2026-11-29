import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { SellerStatus } from '../../../generated/prisma/client.js';
import { normalizeUsername } from '../../../common/utils/username.js';
import { PASSWORD_MAX_LENGTH } from '../../../common/utils/password.js';
import { AuthResponseDto } from './auth-response.dto.js';

// The seller centre's front door: the owner's username finds their store.
export class SellerLoginDto {
  @ApiProperty({
    example: 'solarbari',
    description: "The store owner's username",
  })
  @Transform(normalizeUsername)
  @IsString({ message: 'Enter your username' })
  @MinLength(3, { message: 'Enter your username' })
  @MaxLength(100)
  username: string;

  @ApiProperty({ example: 'correct horse battery' })
  @IsString()
  @MinLength(1, { message: 'Enter your password' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}

export class SignedInStoreDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Solar Bari' })
  name: string;

  @ApiProperty({
    example: 'solar-bari',
    description: 'The seller centre is /admin/<slug>',
  })
  slug: string;

  @ApiProperty({
    example: 'solar-bari.myplatform.com',
    description: 'Send it as X-Seller-Host with the tokens',
  })
  host: string;

  @ApiProperty({ enum: SellerStatus })
  status: SellerStatus;

  @ApiProperty({
    description: 'false: the owner still has to finish the store setup',
  })
  setupComplete: boolean;
}

export class SellerLoginResponseDto extends AuthResponseDto {
  @ApiProperty({ type: SignedInStoreDto })
  store: SignedInStoreDto;
}
