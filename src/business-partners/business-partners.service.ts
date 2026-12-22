import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomInt } from 'crypto';
import { BusinessPartner } from './schema/business-partner.schema';
import {
  CreateBusinessPartnerDto,
  PartnerSignInDto,
  UpdatePartnerPaidStatusDto,
} from './dto/create-business-partner.dto';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import {
  JwtHelper,
  actorId,
  actorIsAdmin,
  dispatchMail,
  formatExportDate,
  hashPassword,
  isBusinessPartnerRole,
  passwordNeedsRehash,
  sanitizeDocument,
  toCsv,
  toPublicPartner,
  verifyPassword,
} from 'src/common/helpers';
import { generatePartnerID } from 'src/functions/genrating-random-number';
import {
  digitsOnly,
  isValidPhoneInput,
  phoneMatchVariants,
} from 'src/utils/phone.util';
import { ForgotPasswordDto, ResetPasswordDto } from 'src/auth/dto';
import { PasswordResetMail } from 'src/templates/password.reset.mail';
import { BusinessPartnerMail } from 'src/templates/businessPartnerMail';
import { IResponse } from 'src/interfaces';

@Injectable()
export class BusinessPartnersService {
  private readonly logger = new Logger(BusinessPartnersService.name);

  constructor(
    @InjectModel(BusinessPartner.name)
    private readonly partnerModel: Model<BusinessPartner>,
    private readonly cloudinary: CloudinaryService,
  ) {}

  private emailQuery(email: string) {
    return {
      email: {
        $regex: `^${email.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
        $options: 'i',
      },
    };
  }

  private isValidObjectId(id: unknown): boolean {
    return /^[a-fA-F0-9]{24}$/.test(String(id || '').trim());
  }

  private async findByIdOrPartnerId(id: string) {
    if (!id?.trim()) return null;
    const trimmed = id.trim();
    if (this.isValidObjectId(trimmed)) {
      const byId = await this.partnerModel.findById(trimmed);
      if (byId) return byId;
    }
    return this.partnerModel.findOne({ partnerId: trimmed });
  }

  private async allocatePartnerId(partnerName: string) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const partnerId = generatePartnerID(partnerName);
      const taken = await this.partnerModel.exists({ partnerId });
      if (!taken) return partnerId;
    }
    throw new BadRequestException('Could not allocate a Business Partner ID');
  }

  private assertStrongPassword(password: string) {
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

  async checkUnique(email?: string, phone?: string) {
    const conflicts: string[] = [];
    if (email?.trim()) {
      if (await this.partnerModel.findOne(this.emailQuery(email))) {
        conflicts.push('email');
      }
    }
    if (phone) {
      if (!isValidPhoneInput(phone)) {
        return {
          statusCode: 400,
          message: 'Invalid phone number format',
          data: null,
          error: { code: 'INVALID_PHONE', message: 'Invalid phone number format' },
        };
      }
      if (
        await this.partnerModel.findOne({
          phone: { $in: phoneMatchVariants(phone) },
        })
      ) {
        conflicts.push('phone');
      }
    }
    if (!email?.trim() && !phone) {
      return {
        statusCode: 400,
        message: 'Provide at least one of email or phone',
        data: null,
        error: {
          code: 'MISSING_QUERY',
          message: 'Provide at least one of email or phone',
        },
      };
    }
    if (conflicts.length) {
      const message =
        conflicts.length === 2
          ? 'Business Partner with existing email or phone already exists'
          : conflicts[0] === 'email'
            ? 'Email already exists, please use a different email'
            : 'Phone number already exists, please use a different number';
      return {
        statusCode: 409,
        message,
        data: { conflicts },
        error: { code: 'FIELD_ALREADY_EXIST', message },
      };
    }
    return {
      statusCode: 200,
      message: 'Fields are unique',
      data: null,
      error: null,
    };
  }

  async register(dto: CreateBusinessPartnerDto) {
    if (!isValidPhoneInput(dto.phone)) {
      return {
        statusCode: 400,
        message: 'Invalid phone number format',
        data: null,
        error: { code: 'INVALID_PHONE', message: 'Invalid phone number format' },
      };
    }

    const normalizedEmail = dto.email?.trim();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return {
        statusCode: 400,
        message: 'Enter a valid email address',
        data: null,
        error: { code: 'INVALID_EMAIL', message: 'Enter a valid email address' },
      };
    }

    if (!dto.address?.trim()) {
      return {
        statusCode: 400,
        message: 'Address is required',
        data: null,
        error: { code: 'MISSING_ADDRESS', message: 'Address is required' },
      };
    }

    if (!/^\d{8}$/.test(digitsOnly(dto.TIN))) {
      return {
        statusCode: 400,
        message: 'TIN must be 8 digits',
        data: null,
        error: { code: 'INVALID_TIN', message: 'TIN must be 8 digits' },
      };
    }

    const emailTaken = await this.partnerModel.findOne(
      this.emailQuery(normalizedEmail),
    );
    const phoneTaken = await this.partnerModel.findOne({
      phone: { $in: phoneMatchVariants(dto.phone) },
    });
    if (emailTaken || phoneTaken) {
      const message =
        emailTaken && phoneTaken
          ? 'Business Partner with existing email or phone already exists'
          : emailTaken
            ? 'Email already exists, please use a different email'
            : 'Phone number already exists, please use a different number';
      return {
        statusCode: 409,
        message,
        data: {
          conflicts: [
            ...(emailTaken ? ['email'] : []),
            ...(phoneTaken ? ['phone'] : []),
          ],
        },
        error: { code: 'PARTNER_ALREADY_EXIST', message },
      };
    }

    const cacFile = Array.isArray(dto.CAC) ? dto.CAC[0] : dto.CAC;
    const logoFile = Array.isArray(dto.logo) ? dto.logo[0] : dto.logo;
    const [CAC, logo] = await Promise.all([
      this.cloudinary.upload(cacFile),
      this.cloudinary.upload(logoFile),
    ]);

    const partnerId = await this.allocatePartnerId(dto.partnerName);
    const created = await this.partnerModel.create({
      partnerName: dto.partnerName.trim(),
      email: normalizedEmail,
      phone: digitsOnly(dto.phone),
      password: await hashPassword(dto.password),
      address: dto.address,
      TIN: dto.TIN,
      CAC: (CAC as { secure_url: string }).secure_url,
      logo: (logo as { secure_url: string }).secure_url,
      partnerId,
      role: 'business-partner',
    });

    dispatchMail('partner-register', () =>
      BusinessPartnerMail.registration(
        created.partnerName,
        created.email,
        created.partnerId,
      ),
    );

    return {
      statusCode: 201,
      message: 'Business Partner created successfully',
      data: {
        ...sanitizeDocument(created),
        partnerId: created.partnerId,
        loginId: created.partnerId,
      },
      error: null,
    };
  }

  async login(dto: PartnerSignInDto) {
    const partner = await this.partnerModel
      .findOne({ partnerId: dto.partnerId })
      .select('+password');
    if (!partner) {
      throw new UnauthorizedException('Invalid Business Partner ID');
    }
    if (!partner.isVerified) {
      throw new UnauthorizedException('Account not verified');
    }
    if (partner.isSuspended) {
      throw new UnauthorizedException('Account is suspended');
    }
    if (!(await verifyPassword(partner.password, dto.password))) {
      throw new UnauthorizedException('Invalid password');
    }
    if (passwordNeedsRehash(partner.password)) {
      partner.password = await hashPassword(dto.password);
      await partner.save();
    }

    const token = JwtHelper.signToken(partner._id, 'business-partner');
    return {
      statusCode: 200,
      message: 'Login successful',
      data: {
        token,
        loginId: partner.partnerId,
        partner: sanitizeDocument(partner),
      },
      error: null,
    };
  }

  async list() {
    const partners = await this.partnerModel
      .find()
      .select(
        'partnerName partnerId logo address email phone isVerified isSuspended isPaid paidAt createdAt',
      )
      .lean();
    return {
      statusCode: 200,
      message: 'Business Partners retrieved successfully',
      data: partners.map((partner) =>
        toPublicPartner(partner as Record<string, unknown>),
      ),
      error: null,
    };
  }

  async getOne(
    id: string,
    actor?: { _id?: unknown; sub?: unknown; role?: string } | null,
  ) {
    const partner = await this.findByIdOrPartnerId(id);
    if (!partner) throw new NotFoundException('Business Partner not found');

    const full = sanitizeDocument(partner);
    const allowed =
      actorIsAdmin(actor) ||
      (isBusinessPartnerRole(actor?.role) &&
        actorId(actor) !== '' &&
        actorId(actor) === String(partner._id));

    return {
      statusCode: 200,
      message: 'Business Partner retrieved successfully',
      data: allowed
        ? full
        : toPublicPartner(full as unknown as Record<string, unknown>),
      error: null,
    };
  }

  async verify(id: string) {
    const partner = await this.findByIdOrPartnerId(id);
    if (!partner) throw new NotFoundException('Business Partner not found');
    if (partner.isVerified) {
      throw new BadRequestException('Business Partner is already verified');
    }
    partner.isVerified = true;
    await partner.save();
    dispatchMail('partner-verify', () =>
      BusinessPartnerMail.verified(
        partner.email,
        partner.partnerName,
        partner.partnerId,
      ),
    );
    return {
      statusCode: 200,
      message: 'Business Partner verification successful',
      data: sanitizeDocument(partner),
      error: null,
    };
  }

  async setSuspended(id: string, suspended: boolean) {
    const partner = await this.findByIdOrPartnerId(id);
    if (!partner) throw new NotFoundException('Business Partner not found');
    if (partner.isSuspended === suspended) {
      throw new BadRequestException(
        suspended
          ? 'Business Partner is already suspended'
          : 'Business Partner is not suspended',
      );
    }
    partner.isSuspended = suspended;
    await partner.save();
    return {
      statusCode: 200,
      message: suspended
        ? 'Business Partner suspended successfully'
        : 'Business Partner unsuspended successfully',
      data: sanitizeDocument(partner),
      error: null,
    };
  }

  async remove(id: string) {
    const partner = await this.findByIdOrPartnerId(id);
    if (!partner) throw new NotFoundException('Business Partner not found');
    await partner.deleteOne();
    return {
      statusCode: 200,
      message: 'Business Partner deleted successfully',
      data: null,
      error: null,
    };
  }

  async updatePaidStatus(id: string, dto: UpdatePartnerPaidStatusDto) {
    const partner = await this.findByIdOrPartnerId(id);
    if (!partner) throw new NotFoundException('Business Partner not found');
    partner.isPaid = dto.isPaid;
    partner.paidAt = dto.isPaid ? new Date() : undefined;
    await partner.save();
    return {
      statusCode: 200,
      message: 'Business Partner payment status updated successfully',
      data: sanitizeDocument(partner),
      error: null,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<IResponse> {
    const email = dto.email?.trim();
    if (!email) throw new BadRequestException('Email is required');
    const partner = await this.partnerModel
      .findOne(this.emailQuery(email))
      .select('+otp +otpCreatedAt');
    if (!partner) {
      throw new NotFoundException(`User with email ${email} not found`);
    }
    const otp = randomInt(100000, 1000000).toString();
    partner.otp = otp;
    partner.otpCreatedAt = new Date();
    await partner.save();
    try {
      await PasswordResetMail.sendOtp(partner.email, otp, 10);
    } catch {
      throw new BadRequestException(
        'Could not send OTP email. Please try again shortly.',
      );
    }
    return {
      statusCode: 200,
      message: 'OTP sent to email',
      data: null,
      error: null,
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const partner = await this.partnerModel
      .findOne({ otp: dto.otp })
      .select('+otp +otpCreatedAt +password');
    if (!partner || !partner.otpCreatedAt) {
      throw new UnauthorizedException('Invalid OTP');
    }
    if (Date.now() - partner.otpCreatedAt.getTime() > 10 * 60 * 1000) {
      throw new UnauthorizedException('OTP has expired');
    }
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    this.assertStrongPassword(dto.newPassword);
    partner.password = await hashPassword(dto.newPassword);
    partner.otp = undefined;
    partner.otpCreatedAt = undefined;
    await partner.save();
    return {
      statusCode: 200,
      message: 'Password reset successfully',
      data: null,
      error: null,
    };
  }

  async getMe(id: string): Promise<IResponse> {
    const partner = await this.partnerModel.findById(id);
    if (!partner) throw new NotFoundException('Business Partner not found');
    return {
      statusCode: 200,
      message: 'Business Partner retrieved successfully',
      data: {
        partner: sanitizeDocument(partner),
        loginId: partner.partnerId,
      },
      error: null,
    };
  }

  async exportCsv() {
    const partners = await this.partnerModel.find().lean();
    const headers = [
      'Business Partner',
      'Business Partner ID',
      'Email',
      'Phone',
      'Address',
      'TIN',
      'Verified',
      'Suspended',
      'Paid',
      'Registered',
    ];
    const rows = partners.map((partner) => ({
      'Business Partner': partner.partnerName,
      'Business Partner ID': partner.partnerId,
      Email: partner.email,
      Phone: partner.phone,
      Address: partner.address,
      TIN: partner.TIN,
      Verified: partner.isVerified ? 'Yes' : 'No',
      Suspended: partner.isSuspended ? 'Yes' : 'No',
      Paid: partner.isPaid ? 'Yes' : 'No',
      Registered: formatExportDate(partner.createdAt),
    }));
    return toCsv(headers, rows);
  }
}
