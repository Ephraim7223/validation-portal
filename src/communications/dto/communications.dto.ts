import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class QueryMessageDto {
  @ApiProperty({ example: 'Please confirm your TIN' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  subject: string;

  @ApiProperty({ example: 'Upload a clearer CAC certificate for review.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string;
}

export class ProfileChangeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  hubName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  TIN?: string;
}

export class RejectProfileChangeDto {
  @ApiProperty({ example: 'The CAC document is not readable.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ChangePasswordDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({ writeOnly: true })
  @IsString()
  @IsNotEmpty()
  @MinLength(7)
  newPassword: string;

  @ApiProperty({ writeOnly: true })
  @IsString()
  @IsNotEmpty()
  confirmPassword: string;
}
