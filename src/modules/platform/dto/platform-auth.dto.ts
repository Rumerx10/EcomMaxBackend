import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { PASSWORD_MAX_LENGTH } from '../../../common/utils/password.js';
import { normalizeUsername } from '../../../common/utils/username.js';

export class PlatformLoginDto {
  @ApiProperty({ example: 'superadmin' })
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

export class PlatformAdminDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Platform owner' })
  name: string;

  @ApiProperty({ example: 'superadmin' })
  username: string;

  @ApiProperty({ nullable: true, type: Date })
  lastLoginAt: Date | null;

  @ApiProperty()
  createdAt: Date;
}

export class PlatformAuthResponseDto {
  @ApiProperty({
    description:
      'Send it as "Authorization: Bearer <token>" to /platform routes. There is no refresh ' +
      'token: sign in again when it expires.',
  })
  accessToken: string;

  @ApiProperty({ example: 43200, description: 'Seconds until it expires' })
  expiresIn: number;

  @ApiProperty({ type: PlatformAdminDto })
  admin: PlatformAdminDto;
}
