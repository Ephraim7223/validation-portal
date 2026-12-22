import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BusinessPartnerDocument = HydratedDocument<BusinessPartner>;

@Schema({ timestamps: true })
export class BusinessPartner {
  @Prop({ required: true })
  partnerName: string;

  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true, unique: true })
  phone: string;

  @Prop({ required: true, select: false })
  password: string;

  @Prop({ select: false })
  secretToken?: string;

  @Prop({ required: true })
  logo: string;

  @Prop({ required: true })
  address: string;

  @Prop({ required: true })
  TIN: string;

  @Prop({ required: true })
  CAC: string;

  @Prop({ unique: true })
  partnerId: string;

  @Prop({ default: false })
  isSuspended: boolean;

  @Prop({ default: false })
  isVerified: boolean;

  @Prop({ default: 'business-partner' })
  role: string;

  @Prop({ default: false })
  isPaid: boolean;

  @Prop()
  paidAt: Date;

  @Prop({ default: null, select: false })
  otp?: string;

  @Prop({ type: Date, default: undefined, select: false })
  otpCreatedAt?: Date;

  _id: any;
  createdAt?: Date;
  updatedAt?: Date;
}

export const BusinessPartnerSchema =
  SchemaFactory.createForClass(BusinessPartner);
