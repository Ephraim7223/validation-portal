import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AdminDocument = HydratedDocument<Admin>;

@Schema({ timestamps: true })
export class Admin {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  phone: string;

  @Prop({ required: true, select: false })
  password: string;

  @Prop({ select: false })
  secretToken?: string;

  @Prop({ default: 'admin' })
  role?: string;

  @Prop({ default: null, select: false })
  otp?: string;

  @Prop({ type: Date, default: undefined, select: false })
  otpCreatedAt?: Date;
}

export const AdminSchema = SchemaFactory.createForClass(Admin);
