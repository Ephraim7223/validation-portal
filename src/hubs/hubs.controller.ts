import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFiles,
  UseGuards,
  Req,
  Get,
  BadRequestException,
  Param,
  Patch,
  Delete,
  Put,
  UsePipes,
  ValidationPipe,
  Query,
  Logger,
  Res,
} from '@nestjs/common';
import { HubService } from './hubs.service';
import {
  CreateHubDto,
  SignInDto,
  UpdatePaidStatusDto,
} from './dto/create-hub.dto';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { FileValidationPipe } from 'src/file-validation/file-validation.pipe';
import { responseFormatter } from 'src/utils/response.formatter';
import {
  ApproveApplicationDto,
  ApproveUserDto,
  ScheduleInterviewDto,
  UpdateStaffTypesDto,
} from 'src/users/dto/create-user.dto';
import { Response } from 'express';
import { JwtGuard } from 'src/guards';
import { actorFromAuthorization, isAdminRole } from 'src/common/helpers';
import { ForgotPasswordDto, ResetPasswordDto } from 'src/auth/dto';
import { IResponse } from 'src/interfaces';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('Hubs')
@Controller('hubs')
export class HubsController {
  private readonly logger = new Logger(HubsController.name);

  constructor(private readonly hubsService: HubService) {}

  @Get('check-unique')
  @ApiOperation({
    summary: 'Check uniqueness of organisation email / phone',
    description:
      'Checks whether an organisation email and/or phone already exist. Accepts `phone` or `phoneNumber` query params. At least one field is required.',
  })
  @ApiQuery({ name: 'email', required: false })
  @ApiQuery({ name: 'phone', required: false, description: 'Hub phone number' })
  @ApiQuery({
    name: 'phoneNumber',
    required: false,
    description: 'Alias for phone (frontend compatibility)',
  })
  @ApiResponse({ status: 200, description: 'Fields are unique' })
  @ApiResponse({ status: 409, description: 'Email and/or phone already exist' })
  async checkUnique(
    @Query('email') email: string,
    @Query('phone') phone: string,
    @Query('phoneNumber') phoneNumber: string,
  ) {
    return this.hubsService.checkUniqueField(email, phone || phoneNumber);
  }

  @HttpCode(HttpStatus.OK)
  @Post('register')
  @ApiOperation({
    summary: 'Register a new organisation',
    description:
      'Creates an organisation application with CAC and logo uploads. Returns the organisation login ID. Password is hashed at rest and never returned in responses.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateHubDto })
  @ApiResponse({ status: 201, description: 'Hub created successfully' })
  @ApiResponse({ status: 400, description: 'Missing files or validation error' })
  @ApiResponse({ status: 409, description: 'Hub email/phone already exists' })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'CAC', maxCount: 1 },
      { name: 'logo', maxCount: 1 },
    ]),
  )
  async register(
    @UploadedFiles(new FileValidationPipe())
    file: {
      CAC: Express.Multer.File;
      logo: Express.Multer.File;
    },
    @Body() createHubDto: CreateHubDto,
  ) {
    if (!file?.CAC && !file?.logo) {
      return {
        statusCode: 400,
        message: 'CAC and Logo fields are required',
        data: null,
        error: null,
      };
    }

    const newHub = await this.hubsService.register({
      ...createHubDto,
      ...file,
    });
    if (!newHub || !newHub.statusCode) {
      return {
        statusCode: 500,
        message: 'Internal server error',
        data: null,
        error: null,
      };
    }

    return responseFormatter(newHub);
  }

  @HttpCode(HttpStatus.CREATED)
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Post('register-user')
  @ApiOperation({
    summary: 'Register a user under the authenticated hub',
    description: 'Requires a hub JWT. Uploads a profile picture and creates the applicant under the hub.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ApproveUserDto })
  @UseInterceptors(FileFieldsInterceptor([{ name: 'profilePic', maxCount: 1 }]))
  async addUser(
    @UploadedFiles(new FileValidationPipe())
    file: { profilePic: Express.Multer.File },
    @Body() createUserDto: ApproveUserDto,
    @Req() req,
  ) {
    const hubId = req.user._id;
    if (!file?.profilePic) {
      return {
        statusCode: 400,
        message: 'Profile pic is required',
        data: null,
        error: null,
      };
    }

    const newUser = await this.hubsService.createUser(
      {
        ...createUserDto,
        profilePic: file.profilePic,
      },
      hubId,
    );

    return responseFormatter(newUser);
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({
    summary: 'Organisation login',
    description:
      'Authenticates with hubId + password. Returns JWT, login ID, and organisation profile (without password/OTP).',
  })
  @ApiBody({ type: SignInDto })
  @ApiResponse({ status: 200, description: 'Login successful' })
  @ApiResponse({ status: 401, description: 'Invalid credentials / suspended / unverified' })
  async login(@Body() signInDto: SignInDto) {
    return this.hubsService.login(signInDto);
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Get('dashboard-stats')
  @ApiOperation({
    summary: 'Admin dashboard counts',
    description:
      'Organisation counts by category, verification status, and personnel totals.',
  })
  async getDashboardStats() {
    return this.hubsService.getDashboardStats();
  }

  @HttpCode(HttpStatus.OK)
  @Get()
  @ApiOperation({
    summary: 'List all organisations',
    description:
      'Public directory. Returns listing fields only, without TIN, CAC, or member records.',
  })
  async getAllHubs() {
    return this.hubsService.getAllHubs();
  }

  @HttpCode(HttpStatus.OK)
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Patch('verify/:id')
  @ApiOperation({ summary: 'Verify an organisation account' })
  @ApiParam({ name: 'id', description: 'Organisation MongoDB ObjectId' })
  async verifyHub(@Param('id') id: string) {
    return this.hubsService.verifyHub(id);
  }

  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Patch('suspend/:id')
  @ApiOperation({ summary: 'Suspend an organisation' })
  @ApiParam({ name: 'id', description: 'Organisation MongoDB ObjectId' })
  async suspendHub(@Param('id') id: string) {
    return this.hubsService.suspendHub(id);
  }

  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Patch('unsuspend/:id')
  @ApiOperation({ summary: 'Unsuspend an organisation' })
  @ApiParam({ name: 'id', description: 'Organisation MongoDB ObjectId' })
  async unsuspendHub(@Param('id') id: string) {
    return this.hubsService.unsuspendHub(id);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/users')
  @ApiOperation({ summary: 'List users under the authenticated hub' })
  async getUsersUnderHub(@Req() req) {
    const hubId = req.user._id;
    return this.hubsService.getUsersUnderHub(hubId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/users/:userId')
  @ApiOperation({ summary: 'Get a single user under the authenticated hub' })
  @ApiParam({ name: 'userId' })
  async getSingleUser(@Req() req, @Param('userId') userId: string) {
    const hubId = req.user._id;
    return this.hubsService.getSingleUser(hubId, userId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Put('approve/:userId')
  @ApiOperation({ summary: 'Approve a user application' })
  @ApiParam({ name: 'userId' })
  @UsePipes(new ValidationPipe({ transform: true }))
  async approveUser(
    @Param('userId') userId: string,
    @Req() req,
    @Body() approveApplicationDto: ApproveApplicationDto,
  ) {
    const hubId = req.user._id;
    return responseFormatter(
      await this.hubsService.approveUser(
        approveApplicationDto,
        userId,
        hubId,
      ),
    );
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Post('users/schedule/:id')
  @ApiOperation({ summary: 'Schedule an interview for a user' })
  @ApiParam({ name: 'id', description: 'User MongoDB ObjectId' })
  async scheduleInterview(
    @Req() req,
    @Param('id') id: string,
    @Body() interviewDto: ScheduleInterviewDto,
  ) {
    const hubId = req.user._id;
    try {
      const result = await this.hubsService.scheduleInterview(
        id,
        hubId,
        interviewDto,
      );
      return responseFormatter(result);
    } catch (error) {
      this.logger.error(
        `Error scheduling interview: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadRequestException('Could not schedule interview');
    }
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/pending-interview')
  @ApiOperation({ summary: 'List users pending interview for the hub' })
  async getUsersPendingInterview(@Req() req) {
    const hubId = req.user._id;
    return this.hubsService.getUsersPendingInterview(hubId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/role/:role')
  @ApiOperation({ summary: 'List hub users filtered by role' })
  @ApiParam({ name: 'role', example: 'intern' })
  async getUsersByRole(@Param('role') role: string, @Req() req) {
    const hubId = req.user._id;
    return this.hubsService.getUsersByRole(role, hubId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('stacks/count')
  @ApiOperation({ summary: 'Count users per stack for the authenticated hub' })
  async getStacksCount(@Req() req) {
    const hubId = req.user._id;
    return this.hubsService.getStacksCount(hubId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/pending-users')
  @ApiOperation({ summary: 'List pending (unapproved) users for the hub' })
  async getPendingUsers(@Req() req) {
    const hubId = req.user._id;
    return await this.hubsService.getPendingUsers(hubId);
  }

  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @Get('users/users-count-by-role-and-month')
  @ApiOperation({
    summary: 'Aggregate hub user counts by role and month',
  })
  async getUsersCountByRoleAndMonth(@Req() req) {
    const hubId = req.user._id;
    return await this.hubsService.getUsersCountByRoleAndMonth(hubId);
  }

  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Patch('payment/:id')
  @ApiOperation({
    summary: 'Manually update organisation paid / subscription status',
    description: 'Admin correction only. Organisation checkout is confirmed through POST /payments.',
  })
  @ApiParam({ name: 'id', description: 'Hub MongoDB ObjectId' })
  async updatePaidStatus(
    @Param('id') id: string,
    @Body() updatePaidStatusDto: UpdatePaidStatusDto,
    @Req() req,
  ) {
    return this.hubsService.updatePaidStatus(
      id,
      updatePaidStatusDto,
      req.user,
    );
  }

  @Patch('forgot-password')
  @ApiOperation({
    summary: 'Request password reset OTP',
    description: 'Sends a 6-digit OTP to the organisation email if the account exists.',
  })
  async forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
  ): Promise<IResponse> {
    return this.hubsService.forgotPassword(forgotPasswordDto);
  }

  @Patch('reset-password')
  @ApiOperation({ summary: 'Reset organisation password with OTP' })
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.hubsService.resetPassword(resetPasswordDto);
  }

  @Post('me')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Get authenticated organisation profile',
    description: 'Returns organisation details and related users (sensitive fields excluded).',
  })
  async getMe(@Req() req): Promise<IResponse> {
    const hubId = req.user._id;
    return this.hubsService.getMe(hubId);
  }

  @Patch('staff-types')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Save organisation staff types',
    description:
      'Lets an organisation add or replace the staff types used when registering members.',
  })
  async updateStaffTypes(@Req() req, @Body() body: UpdateStaffTypesDto) {
    return this.hubsService.updateStaffTypes(req.user._id, body.staffTypes);
  }

  @Get('export')
  @UseGuards(new JwtGuard(['admin', 'hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Export organisations as CSV',
    description:
      'Admins export every organisation. An organisation exports only its own registration details.',
  })
  async exportHubs(@Req() req, @Res() res: Response) {
    const csv = await this.hubsService.exportHubs(req.user);
    const ownHubOnly = !isAdminRole(req.user?.accountRole || req.user?.role);
    const filename = ownHubOnly ? 'organisation.csv' : 'organisations.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${csv}`);
  }

  // Parametric routes last so they do not shadow static paths above
  @Get(':id')
  @ApiOperation({ summary: 'Get a single organisation by id' })
  @ApiParam({ name: 'id', description: 'Organisation MongoDB ObjectId' })
  async getSingleHub(@Param('id') id: string, @Req() req) {
    return this.hubsService.getSingleHub(
      id,
      actorFromAuthorization(req.headers?.authorization),
    );
  }

  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @Delete(':id')
  @ApiOperation({ summary: 'Delete an organisation by id' })
  @ApiParam({ name: 'id', description: 'Organisation MongoDB ObjectId' })
  async deleteHub(@Param('id') id: string) {
    return this.hubsService.deleteHub(id);
  }
}
