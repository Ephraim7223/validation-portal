import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtGuard } from 'src/guards';
import { FileValidationPipe } from 'src/file-validation/file-validation.pipe';
import { CommunicationsService } from './communications.service';
import {
  ChangePasswordDto,
  ProfileChangeDto,
  QueryMessageDto,
  RejectProfileChangeDto,
} from './dto/communications.dto';

@ApiTags('Communications')
@Controller()
export class CommunicationsController {
  constructor(private readonly communications: CommunicationsService) {}

  @Get('notifications')
  @UseGuards(new JwtGuard(['admin', 'super-admin', 'hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List notifications for the signed-in account' })
  listNotifications(@Req() req) {
    return this.communications.listNotifications(req.user);
  }

  @Patch('notifications/read-all')
  @UseGuards(new JwtGuard(['admin', 'super-admin', 'hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Mark every notification as read' })
  markAllRead(@Req() req) {
    return this.communications.markAllNotificationsRead(req.user);
  }

  @Patch('notifications/:id/read')
  @UseGuards(new JwtGuard(['admin', 'super-admin', 'hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Mark one notification as read' })
  markRead(@Req() req, @Param('id') id: string) {
    return this.communications.markNotificationRead(req.user, id);
  }

  @Post('hubs/:id/queries')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Send an admin query to an organisation' })
  queryOrganisation(
    @Req() req,
    @Param('id') id: string,
    @Body() body: QueryMessageDto,
  ) {
    return this.communications.queryOrganisation(req.user, id, body);
  }

  @Post('members/:id/messages')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Email a query from an organisation to one of its members',
  })
  messageMember(
    @Req() req,
    @Param('id') id: string,
    @Body() body: QueryMessageDto,
  ) {
    return this.communications.messageMember(req.user, id, body);
  }

  @Post('profile-changes')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Submit organisation profile changes for admin approval',
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'logo', maxCount: 1 },
      { name: 'CAC', maxCount: 1 },
    ]),
  )
  submitProfileChange(
    @Req() req,
    @Body() body: ProfileChangeDto,
    @UploadedFiles(new FileValidationPipe())
    files: { logo?: Express.Multer.File[]; CAC?: Express.Multer.File[] },
  ) {
    return this.communications.submitProfileChange(req.user, body, files);
  }

  @Get('profile-changes/me')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get the organisation pending profile change' })
  myProfileChange(@Req() req) {
    return this.communications.getMyProfileChange(req.user);
  }

  @Get('profile-changes/me/history')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'List the organisation profile change history',
  })
  myProfileChangeHistory(@Req() req) {
    return this.communications.getMyProfileChangeHistory(req.user);
  }

  @Get('profile-changes')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List organisation profile change requests' })
  listProfileChanges(@Req() req, @Query('status') status?: string) {
    return this.communications.listProfileChanges(req.user, status);
  }

  @Patch('profile-changes/:id/approve')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Approve an organisation profile change' })
  approveProfileChange(@Req() req, @Param('id') id: string) {
    return this.communications.approveProfileChange(req.user, id);
  }

  @Patch('profile-changes/:id/reject')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Reject an organisation profile change' })
  rejectProfileChange(
    @Req() req,
    @Param('id') id: string,
    @Body() body: RejectProfileChangeDto,
  ) {
    return this.communications.rejectProfileChange(req.user, id, body.reason);
  }

  @Patch('hubs/password')
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Change the signed-in organisation password' })
  changeHubPassword(@Req() req, @Body() body: ChangePasswordDto) {
    return this.communications.changeHubPassword(req.user, body);
  }

  @Patch('auth/password')
  @UseGuards(new JwtGuard(['admin', 'super-admin']))
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Change the signed-in admin password' })
  changeAdminPassword(@Req() req, @Body() body: ChangePasswordDto) {
    return this.communications.changeAdminPassword(req.user, body);
  }
}
