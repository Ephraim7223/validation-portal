import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';
import { categoryEnum } from 'src/users/schema';
// import { User } from 'src/users/schema/index';

export type HubDocument = HydratedDocument<Hub>;

@Schema({ timestamps: true })
export class Hub {
  @Prop({ required: true })
  hubName: string;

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

  @Prop()
  logoPublicId?: string;

  @Prop({ required: true })
  address: string;

  @Prop({ required: true })
  TIN: string;

  @Prop({ required: true })
  CAC: string;

  @Prop()
  cacPublicId?: string;

  @Prop({})
  hubId: string;

  @Prop({ default: false })
  isSuspended: boolean;

  @Prop({ default: false })
  isVerified: boolean;

  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] })
  hubs_users: Types.ObjectId[];

  @Prop({ default: 'hub' })
  role: string;

  @Prop({ default: false })
  isPaid: boolean;

  @Prop()
  paidAt: Date;

  _id: any;

  @Prop({ default: null, select: false })
  otp?: string;

  @Prop({ type: Date, default: undefined, select: false })
  otpCreatedAt?: Date;

  @Prop({ type: String, enum: Object.values(categoryEnum), required: true })
  category: string;

  @Prop({ type: [String], default: [] })
  staffTypes: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const HubSchema = SchemaFactory.createForClass(Hub);
