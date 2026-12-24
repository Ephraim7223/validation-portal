import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Hub } from 'src/hubs/schema/hubs.schema';
import { User } from 'src/users/schema';
import { Admin } from 'src/auth/schema';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { Notification } from './schema/notification.schema';
import { PortalMessage } from './schema/message.schema';
import { ProfileChangeRequest } from './schema/profile-change.schema';
import {
  dispatchMail,
  hashPassword,
  isAdminRole,
  isOrganisationRole,
  sanitizeDocument,
  verifyPassword,
} from 'src/common/helpers';
import {
  digitsOnly,
  emailsMatch,
  isValidPhoneInput,
  phoneMatchVariants,
} from 'src/utils/phone.util';
import {
  cloudinaryPublicIdFromUrl,
  cloudinaryResourceTypeFromUrl,
} from 'src/utils/cloudinary-id';
import { QueryMail } from 'src/templates/query.mail';
import { MemberMessageMail } from 'src/templates/member-message.mail';
import { ProfileDecisionMail } from 'src/templates/profile-decision.mail';
import {
  ChangePasswordDto,
  ProfileChangeDto,
  QueryMessageDto,
} from './dto/communications.dto';

type Actor = {
  _id?: unknown;
  id?: unknown;
  role?: string;
  accountRole?: string;
};

type StoredFile = { url: string; publicId?: string };

@Injectable()
export class CommunicationsService {
  private readonly logger = new Logger(CommunicationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<Notification>,
    @InjectModel(PortalMessage.name)
    private readonly messageModel: Model<PortalMessage>,
    @InjectModel(ProfileChangeRequest.name)
    private readonly profileChangeModel: Model<ProfileChangeRequest>,
    @InjectModel(Hub.name) private readonly hubModel: Model<Hub>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Admin.name) private readonly adminModel: Model<Admin>,
    private readonly cloudinary: CloudinaryService,
  ) {}

  private actorId(actor: Actor): string {
    return String(actor?._id || actor?.id || '');
  }

  private actorRole(actor: Actor): string {
    return actor?.accountRole || actor?.role || '';
  }

  private assertPasswordPolicy(password: string) {
    if (
      password.length < 7 ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      throw new BadRequestException(
        'Password must be at least 7 characters and include an uppercase letter, a number, and a special character',
      );
    }
  }

  private async notify(params: {
    recipientType: 'admin' | 'hub';
    recipientId: string;
    title: string;
    body: string;
    kind: Notification['kind'];
    relatedId?: string;
    subject?: string;
  }) {
    return this.notificationModel.create({
      ...params,
      readAt: null,
    });
  }

  private async notifyAllAdmins(params: {
    title: string;
    body: string;
    kind: Notification['kind'];
    relatedId?: string;
    subject?: string;
  }) {
    const admins = await this.adminModel.find().select('_id').lean();
    if (!admins.length) return;
    await this.notificationModel.insertMany(
      admins.map((admin) => ({
        recipientType: 'admin',
        recipientId: String(admin._id),
        readAt: null,
        ...params,
      })),
    );
  }

  private recipientFor(actor: Actor) {
    const role = this.actorRole(actor);
    const id = this.actorId(actor);
    if (!id) {
      throw new UnauthorizedException('Sign in to view notifications');
    }
    if (isAdminRole(role)) {
      return { recipientType: 'admin' as const, recipientId: id };
    }
    if (isOrganisationRole(role)) {
      return { recipientType: 'hub' as const, recipientId: id };
    }
    throw new ForbiddenException('This account cannot view notifications');
  }

  async listNotifications(actor: Actor) {
    const recipient = this.recipientFor(actor);
    const items = await this.notificationModel
      .find(recipient)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const unreadCount = await this.notificationModel.countDocuments({
      ...recipient,
      readAt: null,
    });

    return {
      statusCode: 200,
      message: 'Notifications retrieved successfully',
      data: {
        items: sanitizeDocument(items),
        unreadCount,
      },
      error: null,
    };
  }

  async markNotificationRead(actor: Actor, id: string) {
    const recipient = this.recipientFor(actor);
    const item = await this.notificationModel.findOne({ _id: id, ...recipient });
    if (!item) {
      throw new NotFoundException('Notification not found');
    }
    if (!item.readAt) {
      item.readAt = new Date();
      await item.save();
    }
    return {
      statusCode: 200,
      message: 'Notification marked as read',
      data: sanitizeDocument(item),
      error: null,
    };
  }

  async markAllNotificationsRead(actor: Actor) {
    const recipient = this.recipientFor(actor);
    await this.notificationModel.updateMany(
      { ...recipient, readAt: null },
      { $set: { readAt: new Date() } },
    );
    return {
      statusCode: 200,
      message: 'All notifications marked as read',
      data: null,
      error: null,
    };
  }

  async queryOrganisation(
    actor: Actor,
    hubId: string,
    dto: QueryMessageDto,
  ) {
    if (!isAdminRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an administrator can query an organisation');
    }

    const subject = dto.subject.trim();
    const message = dto.message.trim();
    if (!subject || !message) {
      throw new BadRequestException('Subject and message are required');
    }

    const hub = await this.hubModel.findById(hubId);
    if (!hub) {
      throw new NotFoundException('Organisation not found');
    }

    const record = await this.messageModel.create({
      fromType: 'admin',
      fromId: this.actorId(actor),
      toType: 'hub',
      toId: String(hub._id),
      hubId: String(hub._id),
      toEmail: hub.email,
      subject,
      body: message,
    });

    await this.notify({
      recipientType: 'hub',
      recipientId: String(hub._id),
      title: subject,
      body: message,
      kind: 'query',
      relatedId: String(record._id),
      subject,
    });

    dispatchMail('admin-org-query', () =>
      QueryMail.sendToOrganisation({
        hubName: hub.hubName,
        email: hub.email,
        subject,
        message,
      }),
    );

    return {
      statusCode: 201,
      message: 'Query sent to the organisation',
      data: sanitizeDocument(record),
      error: null,
    };
  }

  async messageMember(actor: Actor, userId: string, dto: QueryMessageDto) {
    if (!isOrganisationRole(this.actorRole(actor))) {
      throw new ForbiddenException(
        'Only an organisation can message its members',
      );
    }

    const subject = dto.subject.trim();
    const message = dto.message.trim();
    if (!subject || !message) {
      throw new BadRequestException('Subject and message are required');
    }

    const hubId = this.actorId(actor);
    const member = await this.userModel.findById(userId);
    if (!member) {
      throw new NotFoundException('Member not found');
    }

    const memberHubId =
      member.hub && typeof member.hub === 'object' && (member.hub as { _id?: unknown })._id
        ? String((member.hub as { _id?: unknown })._id)
        : String(member.hub);

    if (memberHubId !== hubId) {
      throw new ForbiddenException(
        'You can only message members registered under your organisation',
      );
    }

    const hub = await this.hubModel.findById(hubId);
    const memberName = `${member.firstName} ${member.lastName}`.trim();

    const record = await this.messageModel.create({
      fromType: 'hub',
      fromId: hubId,
      toType: 'member',
      toId: String(member._id),
      hubId,
      toEmail: member.email,
      subject,
      body: message,
    });

    dispatchMail('org-member-message', () =>
      MemberMessageMail.send({
        memberName,
        email: member.email,
        organisationName: hub?.hubName || 'Your organisation',
        subject,
        message,
      }),
    );

    return {
      statusCode: 201,
      message: 'Message emailed to the member',
      data: sanitizeDocument(record),
      error: null,
    };
  }

  private async deleteStoredFile(file?: StoredFile | string | null) {
    if (!file) return;
    const url = typeof file === 'string' ? file : file.url;
    const publicId =
      (typeof file === 'object' ? file.publicId : undefined) ||
      cloudinaryPublicIdFromUrl(url);
    if (!publicId) return;

    try {
      await this.cloudinary.delete(
        publicId,
        cloudinaryResourceTypeFromUrl(url),
      );
    } catch (error) {
      this.logger.warn(
        `Could not delete Cloudinary asset ${publicId}: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  private fileFromHub(
    url?: string,
    publicId?: string,
  ): StoredFile | undefined {
    if (!url) return undefined;
    return {
      url,
      publicId: publicId || cloudinaryPublicIdFromUrl(url) || undefined,
    };
  }

  private async uploadFile(file?: Express.Multer.File): Promise<StoredFile | undefined> {
    if (!file) return undefined;
    const uploaded = await this.cloudinary.upload(file);
    if (!uploaded || !('secure_url' in uploaded) || !uploaded.secure_url) {
      throw new BadRequestException('Could not upload the selected file');
    }
    return {
      url: uploaded.secure_url,
      publicId: uploaded.public_id,
    };
  }

  private async assertUniqueOrganisationFields(
    hubId: string,
    changes: { email?: string; phone?: string; TIN?: string },
  ) {
    if (changes.email) {
      const emailTaken = await this.hubModel.findOne({
        _id: { $ne: hubId },
        email: { $regex: `^${changes.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      });
      if (emailTaken) {
        throw new BadRequestException('That email is already used by another organisation');
      }
    }

    if (changes.phone) {
      const phoneTaken = await this.hubModel.findOne({
        _id: { $ne: hubId },
        phone: { $in: phoneMatchVariants(changes.phone) },
      });
      if (phoneTaken) {
        throw new BadRequestException('That phone number is already used by another organisation');
      }
    }

    if (changes.TIN) {
      const tinTaken = await this.hubModel.findOne({
        _id: { $ne: hubId },
        TIN: changes.TIN,
      });
      if (tinTaken) {
        throw new BadRequestException('That TIN is already used by another organisation');
      }
    }
  }

  async submitProfileChange(
    actor: Actor,
    dto: ProfileChangeDto,
    files?: { logo?: Express.Multer.File[]; CAC?: Express.Multer.File[] },
  ) {
    if (!isOrganisationRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an organisation can edit this profile');
    }

    const hubId = this.actorId(actor);
    const hub = await this.hubModel.findById(hubId);
    if (!hub) {
      throw new NotFoundException('Organisation not found');
    }

    const logoFile = files?.logo?.[0];
    const cacFile = files?.CAC?.[0];
    const nextName = dto.hubName?.trim();
    const nextEmail = dto.email?.trim();
    const nextPhone = dto.phone?.trim();
    const nextTin = dto.TIN?.trim();

    if (nextTin && !/^\d{8}$/.test(nextTin)) {
      throw new BadRequestException('TIN must be 8 digits');
    }
    if (nextPhone && !isValidPhoneInput(nextPhone)) {
      throw new BadRequestException('Enter a valid phone number');
    }
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      throw new BadRequestException('Enter a valid email address');
    }

    const changes: ProfileChangeRequest['changes'] = {};
    if (nextName && nextName !== hub.hubName) changes.hubName = nextName;
    if (nextEmail && !emailsMatch(nextEmail, hub.email)) changes.email = nextEmail;
    if (nextPhone && digitsOnly(nextPhone) !== digitsOnly(hub.phone)) {
      changes.phone = digitsOnly(nextPhone);
    }
    if (nextTin && nextTin !== String(hub.TIN)) changes.TIN = nextTin;

    if (!Object.keys(changes).length && !logoFile && !cacFile) {
      throw new BadRequestException(
        'Change at least one profile field or upload a new logo or CAC document',
      );
    }

    await this.assertUniqueOrganisationFields(hubId, {
      email: changes.email,
      phone: changes.phone,
      TIN: changes.TIN,
    });

    const existing = await this.profileChangeModel.findOne({
      hubId,
      status: 'pending',
    });
    if (existing) {
      await this.deleteStoredFile(existing.changes?.logo);
      await this.deleteStoredFile(existing.changes?.CAC);
      existing.status = 'superseded';
      existing.reviewedAt = new Date();
      await existing.save();
    }

    if (logoFile) changes.logo = await this.uploadFile(logoFile);
    if (cacFile) changes.CAC = await this.uploadFile(cacFile);

    const previous = {
      hubName: hub.hubName,
      email: hub.email,
      phone: hub.phone,
      TIN: hub.TIN,
      logo: this.fileFromHub(hub.logo, hub.logoPublicId),
      CAC: this.fileFromHub(hub.CAC, hub.cacPublicId),
    };

    const request = await this.profileChangeModel.create({
      hubId,
      status: 'pending',
      changes,
      previous,
    });

    await this.notifyAllAdmins({
      title: 'Profile update awaiting approval',
      body: `${hub.hubName} submitted organisation details that need your review.`,
      kind: 'profile_pending',
      relatedId: String(request?._id),
      subject: hub.hubName,
    });

    return {
      statusCode: 201,
      message:
        'Profile changes submitted. An administrator must approve them before they take effect.',
      data: sanitizeDocument(request),
      error: null,
    };
  }

  async getMyProfileChange(actor: Actor) {
    if (!isOrganisationRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an organisation can view this request');
    }
    const request = await this.profileChangeModel
      .findOne({ hubId: this.actorId(actor), status: 'pending' })
      .sort({ createdAt: -1 });

    return {
      statusCode: 200,
      message: request
        ? 'Pending profile change retrieved'
        : 'No pending profile change',
      data: request ? sanitizeDocument(request) : null,
      error: null,
    };
  }

  async getMyProfileChangeHistory(actor: Actor) {
    if (!isOrganisationRole(this.actorRole(actor))) {
      throw new ForbiddenException(
        'Only an organisation can view this change history',
      );
    }

    const requests = await this.profileChangeModel
      .find({ hubId: this.actorId(actor) })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    return {
      statusCode: 200,
      message: 'Profile change history retrieved',
      data: sanitizeDocument(requests),
      error: null,
    };
  }

  async listProfileChanges(actor: Actor, status = 'pending') {
    if (!isAdminRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an administrator can review profile changes');
    }

    const filter =
      status === 'all' ? {} : { status: status || 'pending' };
    const requests = await this.profileChangeModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const hubIds = [...new Set(requests.map((item) => item.hubId))];
    const hubs = await this.hubModel
      .find({ _id: { $in: hubIds } })
      .select('hubName hubId email logo category')
      .lean();
    const hubMap = new Map(hubs.map((hub) => [String(hub._id), hub]));

    return {
      statusCode: 200,
      message: 'Profile change requests retrieved',
      data: requests.map((item) => ({
        ...sanitizeDocument(item),
        hub: hubMap.get(String(item.hubId))
          ? sanitizeDocument(hubMap.get(String(item.hubId)))
          : null,
      })),
      error: null,
    };
  }

  async approveProfileChange(actor: Actor, id: string) {
    if (!isAdminRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an administrator can approve profile changes');
    }

    const request = await this.profileChangeModel.findById(id);
    if (!request) {
      throw new NotFoundException('Profile change request not found');
    }
    if (request.status !== 'pending') {
      throw new BadRequestException('This profile change has already been reviewed');
    }

    const hub = await this.hubModel.findById(request.hubId);
    if (!hub) {
      throw new NotFoundException('Organisation not found');
    }

    await this.assertUniqueOrganisationFields(request.hubId, {
      email: request.changes?.email,
      phone: request.changes?.phone,
      TIN: request.changes?.TIN,
    });

    const previousLogo = this.fileFromHub(hub.logo, hub.logoPublicId);
    const previousCac = this.fileFromHub(hub.CAC, hub.cacPublicId);

    if (request.changes?.hubName) hub.hubName = request.changes.hubName;
    if (request.changes?.email) hub.email = request.changes.email;
    if (request.changes?.phone) hub.phone = request.changes.phone;
    if (request.changes?.TIN) hub.TIN = request.changes.TIN;
    if (request.changes?.logo?.url) {
      hub.logo = request.changes.logo.url;
      hub.logoPublicId = request.changes.logo.publicId;
    }
    if (request.changes?.CAC?.url) {
      hub.CAC = request.changes.CAC.url;
      hub.cacPublicId = request.changes.CAC.publicId;
    }

    await hub.save();

    if (
      request.changes?.logo?.url &&
      previousLogo?.url &&
      previousLogo.url !== request.changes.logo.url
    ) {
      await this.deleteStoredFile(previousLogo);
    }
    if (
      request.changes?.CAC?.url &&
      previousCac?.url &&
      previousCac.url !== request.changes.CAC.url
    ) {
      await this.deleteStoredFile(previousCac);
    }

    request.status = 'approved';
    request.reviewedBy = this.actorId(actor);
    request.reviewedAt = new Date();
    await request.save();

    await this.notify({
      recipientType: 'hub',
      recipientId: String(hub._id),
      title: 'Profile update approved',
      body: 'Your organisation profile changes were approved and are now live.',
      kind: 'profile_approved',
      relatedId: String(request._id),
    });

    dispatchMail('profile-approved', () =>
      ProfileDecisionMail.send({
        hubName: hub.hubName,
        email: hub.email,
        approved: true,
      }),
    );

    return {
      statusCode: 200,
      message: 'Profile changes approved',
      data: sanitizeDocument(hub),
      error: null,
    };
  }

  async rejectProfileChange(actor: Actor, id: string, reason: string) {
    if (!isAdminRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an administrator can reject profile changes');
    }

    const trimmed = reason?.trim();
    if (!trimmed) {
      throw new BadRequestException('A rejection reason is required');
    }

    const request = await this.profileChangeModel.findById(id);
    if (!request) {
      throw new NotFoundException('Profile change request not found');
    }
    if (request.status !== 'pending') {
      throw new BadRequestException('This profile change has already been reviewed');
    }

    const hub = await this.hubModel.findById(request.hubId);

    await this.deleteStoredFile(request.changes?.logo);
    await this.deleteStoredFile(request.changes?.CAC);

    request.status = 'rejected';
    request.rejectionReason = trimmed;
    request.reviewedBy = this.actorId(actor);
    request.reviewedAt = new Date();
    await request.save();

    if (hub) {
      await this.notify({
        recipientType: 'hub',
        recipientId: String(hub._id),
        title: 'Profile update rejected',
        body: trimmed,
        kind: 'profile_rejected',
        relatedId: String(request._id),
      });

      dispatchMail('profile-rejected', () =>
        ProfileDecisionMail.send({
          hubName: hub.hubName,
          email: hub.email,
          approved: false,
          reason: trimmed,
        }),
      );
    }

    return {
      statusCode: 200,
      message: 'Profile changes rejected',
      data: sanitizeDocument(request),
      error: null,
    };
  }

  async changeHubPassword(actor: Actor, dto: ChangePasswordDto) {
    if (!isOrganisationRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an organisation can update this password');
    }
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    this.assertPasswordPolicy(dto.newPassword);

    const hub = await this.hubModel
      .findById(this.actorId(actor))
      .select('+password');
    if (!hub) {
      throw new NotFoundException('Organisation not found');
    }

    const matches = await verifyPassword(hub.password, dto.currentPassword);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    hub.password = await hashPassword(dto.newPassword);
    await hub.save();

    return {
      statusCode: 200,
      message: 'Password updated successfully',
      data: null,
      error: null,
    };
  }

  async changeAdminPassword(actor: Actor, dto: ChangePasswordDto) {
    if (!isAdminRole(this.actorRole(actor))) {
      throw new ForbiddenException('Only an administrator can update this password');
    }
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    this.assertPasswordPolicy(dto.newPassword);

    const admin = await this.adminModel
      .findById(this.actorId(actor))
      .select('+password');
    if (!admin) {
      throw new NotFoundException('Admin account not found');
    }

    const matches = await verifyPassword(admin.password, dto.currentPassword);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    admin.password = await hashPassword(dto.newPassword);
    await admin.save();

    return {
      statusCode: 200,
      message: 'Password updated successfully',
      data: null,
      error: null,
    };
  }
}
