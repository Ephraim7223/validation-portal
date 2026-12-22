import { IsBoolean, IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateBusinessPartnerDto {
  @ApiProperty({ example: 'Acme Partners Ltd' })
  @IsString()
  @IsNotEmpty()
  partnerName: string;

  @ApiProperty({ example: 'partner@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: '08012345678' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty({ example: 'StrongPassword123!', writeOnly: true })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiProperty({ type: 'string', format: 'binary' })
  logo: Express.Multer.File;

  @ApiProperty({ example: '12 Admiralty Way, Lagos' })
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty({ example: '12345678-0001' })
  @IsString()
  @IsNotEmpty()
  TIN: string;

  @ApiProperty({ type: 'string', format: 'binary' })
  CAC: Express.Multer.File;
}

export class PartnerSignInDto {
  @ApiProperty({
    example: 'BPAC/1234',
    description: 'Business Partner ID issued at signup',
  })
  @IsString()
  @IsNotEmpty()
  partnerId: string;

  @ApiProperty({ writeOnly: true })
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class UpdatePartnerPaidStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  @IsNotEmpty()
  isPaid: boolean;
}
