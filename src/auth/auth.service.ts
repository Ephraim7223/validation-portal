import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomInt } from 'crypto';
import { ForgotPasswordDto, ResetPasswordDto, SignInDto } from './dto';
import { IResponse } from 'src/interfaces';
import {
  JwtHelper,
  hashPassword,
  normalizeAccountRole,
  passwordNeedsRehash,
  verifyPassword,
} from 'src/common/helpers';
import { Admin } from './schema/user.schema';
import { PasswordResetMail } from 'src/templates/password.reset.mail';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(@InjectModel('Admin') private readonly userModel: Model<Admin>) {}
  async signIn(signInDto: SignInDto): Promise<IResponse> {
    try {
      const admin = await this.userModel
        .findOne({ email: signInDto.email })
        .select('+password');

      if (!admin) {
        throw new NotFoundException(
          `User with email ${signInDto.email} not found`,
        );
      }

      const passMatches = await verifyPassword(
        admin.password,
        signInDto.password,
      );

      if (!passMatches) {
        throw new UnauthorizedException('Invalid login credentials');
      }

      if (passwordNeedsRehash(admin.password)) {
        admin.password = await hashPassword(signInDto.password);
        await admin.save();
      }

      const canonicalRole = normalizeAccountRole(admin.role);
      if (!canonicalRole || (canonicalRole !== 'admin' && canonicalRole !== 'super-admin')) {
        throw new UnauthorizedException('Invalid admin role');
      }

      // Keep legacy Super-admin label for existing clients; normalize for JWT checks
      const tokenRole =
        canonicalRole === 'super-admin' ? 'Super-admin' : 'admin';
      const accessToken = JwtHelper.signToken(admin.id, tokenRole);

      this.logger.log(`Admin signed in successfully`);
      return {
        statusCode: 200,
        message: 'Signed in successfully',
        data: { accessToken, role: tokenRole },
        error: null,
      };
    } catch (error) {
      this.logger.error(`Error during sign-in: ${error.message}`);
      throw error;
    }
  }

  private generateOtp(): string {
    return randomInt(100000, 1000000).toString();
  }

  private hashOtp(otp: string): string {
    return createHash('sha256').update(otp.trim()).digest('hex');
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

  async forgotPassword(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<IResponse> {
    const email = forgotPasswordDto.email?.trim();
    if (!email) {
      throw new BadRequestException('Email is required');
    }

    const admin = await this.userModel
      .findOne({ email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } })
      .select('+otp +otpCreatedAt');

    if (!admin) {
      return {
        statusCode: 200,
        message: 'If that email is registered, a reset code has been sent',
        data: null,
        error: null,
      };
    }

    const otp = this.generateOtp();
    const timeoutMinutes = 10;
    admin.otp = this.hashOtp(otp);
    admin.otpCreatedAt = new Date();
    await admin.save();

    const storedEmail = admin.email;
    setTimeout(async () => {
      const adminToUpdate = await this.userModel
        .findOne({ email: storedEmail })
        .select('+otp +otpCreatedAt');
      if (adminToUpdate && adminToUpdate.otp === this.hashOtp(otp)) {
        adminToUpdate.otp = undefined;
        adminToUpdate.otpCreatedAt = undefined;
        await adminToUpdate.save();
      }
    }, timeoutMinutes * 60 * 1000);

    try {
      await PasswordResetMail.sendOtp(storedEmail, otp, timeoutMinutes);
    } catch (mailError) {
      this.logger.error(
        `Failed to send admin password-reset OTP mail to ${storedEmail}`,
        mailError instanceof Error ? mailError.stack : undefined,
      );
      throw new BadRequestException(
        'Could not send OTP email. Please try again shortly.',
      );
    }

    return {
      statusCode: 200,
      message: 'If that email is registered, a reset code has been sent',
      data: null,
      error: null,
    };
  }

  async resetPassword(resetPasswordDto: ResetPasswordDto): Promise<IResponse> {
    const { email, otp, newPassword, confirmPassword } = resetPasswordDto;

    if (!email?.trim() || !otp || !newPassword || !confirmPassword) {
      throw new BadRequestException(
        'Email, OTP, newPassword, and confirmPassword are required',
      );
    }

    const admin = await this.userModel
      .findOne({
        email: {
          $regex: `^${email.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
          $options: 'i',
        },
        otp: this.hashOtp(otp),
      })
      .select('+otp +otpCreatedAt +password');

    if (!admin || admin.otp !== this.hashOtp(otp) || !admin.otpCreatedAt) {
      throw new UnauthorizedException('Invalid OTP');
    }

    const timeoutMinutes = 10;
    if (Date.now() - admin.otpCreatedAt.getTime() > timeoutMinutes * 60 * 1000) {
      throw new UnauthorizedException('OTP has expired');
    }

    if (newPassword !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    this.assertPasswordPolicy(newPassword);

    admin.password = await hashPassword(newPassword);
    admin.otp = undefined;
    admin.otpCreatedAt = undefined;
    await admin.save();

    return {
      statusCode: 200,
      message: 'Password reset successfully',
      data: null,
      error: null,
    };
  }
}
