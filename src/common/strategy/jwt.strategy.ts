import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { Model } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Admin } from 'src/auth/schema';
import { Hub } from 'src/hubs/schema/hubs.schema';
import { BusinessPartner } from 'src/business-partners/schema/business-partner.schema';
import {
  isAdminRole,
  isBusinessPartnerRole,
  isOrganisationRole,
  normalizeAccountRole,
} from 'src/common/helpers';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    @InjectModel(Admin.name) private readonly adminModel: Model<Admin>,
    @InjectModel(Hub.name) private readonly hubModel: Model<Hub>,
    @InjectModel(BusinessPartner.name)
    private readonly partnerModel: Model<BusinessPartner>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: { sub: string; role: string }) {
    let user: Record<string, unknown> | null = null;
    const tokenRole = normalizeAccountRole(payload.role);

    if (isAdminRole(payload.role) || isAdminRole(tokenRole)) {
      user = await this.adminModel
        .findById(payload.sub)
        .select('-password -secretToken')
        .lean()
        .exec();
    } else if (isOrganisationRole(payload.role) || isOrganisationRole(tokenRole)) {
      user = await this.hubModel
        .findById(payload.sub)
        .select('-password -otp -otpCreatedAt -secretToken')
        .lean()
        .exec();
    } else if (
      isBusinessPartnerRole(payload.role) ||
      isBusinessPartnerRole(tokenRole)
    ) {
      user = await this.partnerModel
        .findById(payload.sub)
        .select('-password -otp -otpCreatedAt -secretToken')
        .lean()
        .exec();
    }

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const resolvedRole = user.role || payload.role;
    const normalized =
      normalizeAccountRole(String(resolvedRole)) ||
      normalizeAccountRole(payload.role);

    if (!normalized) {
      throw new UnauthorizedException('Account role is invalid');
    }

    return {
      ...user,
      role: resolvedRole,
      accountRole: normalized,
    };
  }
}
