import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CursorQueryDto } from '../../../common/dto/cursor-query.dto.js';
import { Role } from '../../../generated/prisma/client.js';
import { UserResponseDto } from '../../users/dto/user-response.dto.js';

const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' || value === true
    ? true
    : value === 'false' || value === false
      ? false
      : value;

export class PlatformUserQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsIn(Object.values(Role))
  role?: Role;

  @ApiPropertyOptional({ description: 'Only this store' })
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'A phone number (exact), or part of a name, username or email',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;
}

class UserStoreDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'Solar Bari' })
  name: string;

  @ApiProperty({ example: 'solar-bari' })
  slug: string;
}

export class PlatformUserDto extends UserResponseDto {
  @ApiProperty({ nullable: true, type: Date })
  lastLoginAt: Date | null;

  @ApiProperty({ type: UserStoreDto })
  store: UserStoreDto;
}

export class PlatformUserListDto {
  @ApiProperty({ type: [PlatformUserDto] })
  data: PlatformUserDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor: string | null;
}

export class UpdatePlatformUserDto {
  @ApiProperty({
    description: 'false blocks the account and signs it out everywhere',
  })
  @IsBoolean()
  isActive: boolean;
}
