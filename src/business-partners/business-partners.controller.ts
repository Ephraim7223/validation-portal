import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { BusinessPartnersService } from './business-partners.service';
import {
  CreateBusinessPartnerDto,
  PartnerSignInDto,
  UpdatePartnerPaidStatusDto,
} from './dto/create-business-partner.dto';
import { FileValidationPipe } from 'src/file-validation/file-validation.pipe';
import { responseFormatter } from 'src/utils/response.formatter';
import { JwtGuard } from 'src/guards';
import { ForgotPasswordDto, ResetPasswordDto } from 'src/auth/dto';
import { actorFromAuthorization } from 'src/common/helpers';

@ApiTags('Business Partners')
@Controller('business-partners')
export class BusinessPartnersController {
  constructor(private readonly partnersService: BusinessPartnersService) {}

  @Get('check-unique')
  @ApiOperation({ summary: 'Check Business Partner email / phone uniqueness' })
  @ApiQuery({ name: 'email', required: false })
  @ApiQuery({ name: 'phone', required: false })
  @ApiQuery({ name: 'phoneNumber', required: false })
  checkUnique(
    @Query('email') email: string,
    @Query('phone') phone: string,
    @Query('phoneNumber') phoneNumber: string,
  ) {
    return this.partnersService.checkUnique(email, phone || phoneNumber);
  }

  @HttpCode(HttpStatus.OK)
  @Post('register')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateBusinessPartnerDto })
  @ApiOperation({
    summary: 'Register a Business Partner',
    description:
      'Creates the account and returns the Business Partner login ID immediately.',
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'CAC', maxCount: 1 },
      { name: 'logo', maxCount: 1 },
    ]),
  )
  async register(
    @UploadedFiles(new FileValidationPipe())
    file: { CAC: Express.Multer.File; logo: Express.Multer.File },
    @Body() dto: CreateBusinessPartnerDto,
  ) {
    if (!file?.CAC || !file?.logo) {
      return {
        statusCode: 400,
        message: 'CAC and Logo fields are required',
        data: null,
        error: null,
      };
    }
    return responseFormatter(
      await this.partnersService.register({ ...dto, ...file }),
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({
    summary: 'Business Partner login',
    description:
      'Authenticates with partnerId + password. Returns JWT, login ID, and profile.',
  })
  login(@Body() dto: PartnerSignInDto) {
    return this.partnersService.login(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List Business Partners',
    description:
      'Public directory. Returns listing fields only, without TIN or CAC.',
  })
  list() {
    return this.partnersService.list();
  }

  @Patch('forgot-password')
  @ApiOperation({ summary: 'Request a Business Partner password reset OTP' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.partnersService.forgotPassword(dto);
  }

  @Patch('reset-password')
  @ApiOperation({ summary: 'Reset a Business Partner password with OTP' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.partnersService.resetPassword(dto);
  }

  @Post('me')
  @UseGuards(new JwtGuard(['business-partner']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get the authenticated Business Partner profile' })
  getMe(@Req() req) {
    return this.partnersService.getMe(req.user._id);
  }

  @Get('export')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Export Business Partners as CSV' })
  async exportPartners(@Res() res: Response) {
    const csv = await this.partnersService.exportCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="business-partners.csv"',
    );
    res.send(`\uFEFF${csv}`);
  }

  @Patch('verify/:id')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId or Business Partner ID' })
  @ApiOperation({ summary: 'Verify a Business Partner account' })
  verify(@Param('id') id: string) {
    return this.partnersService.verify(id);
  }

  @Patch('suspend/:id')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Suspend a Business Partner' })
  suspend(@Param('id') id: string) {
    return this.partnersService.setSuspended(id, true);
  }

  @Patch('unsuspend/:id')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Unsuspend a Business Partner' })
  unsuspend(@Param('id') id: string) {
    return this.partnersService.setSuspended(id, false);
  }

  @Patch('payment/:id')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Update Business Partner payment status' })
  updatePaid(
    @Param('id') id: string,
    @Body() dto: UpdatePartnerPaidStatusDto,
  ) {
    return this.partnersService.updatePaidStatus(id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single Business Partner by id' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId or Business Partner ID' })
  getOne(@Param('id') id: string, @Req() req) {
    return this.partnersService.getOne(
      id,
      actorFromAuthorization(req.headers?.authorization),
    );
  }

  @Delete(':id')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Delete a Business Partner' })
  remove(@Param('id') id: string) {
    return this.partnersService.remove(id);
  }
}
