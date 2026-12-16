import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PaymentDocument = HydratedDocument<PaymentRecord>;

export type PaymentPurpose = 'hub_subscription' | 'member_registration';
export type PaymentStatus = 'pending' | 'paid' | 'abandoned';

@Schema({ timestamps: true, collection: 'payments' })
export class PaymentRecord {
  @Prop({ required: true, unique: true })
  reference: string;

  @Prop({ required: true, enum: ['hub_subscription', 'member_registration'] })
  purpose: PaymentPurpose;

  @Prop({ required: true })
  amountKobo: number;

  @Prop({ required: true, default: 'NGN' })
  currency: string;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, index: true })
  hub?: string;

  @Prop()
  role?: string;

  @Prop({ required: true, default: 'pending', enum: ['pending', 'paid', 'abandoned'] })
  status: PaymentStatus;

  @Prop()
  accessCode?: string;

  @Prop()
  authorizationUrl?: string;

  @Prop()
  paystackId?: number;

  @Prop()
  paidAt?: Date;

  @Prop()
  consumedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(PaymentRecord);

PaymentSchema.index({
  purpose: 1,
  hub: 1,
  email: 1,
  role: 1,
  status: 1,
  createdAt: -1,
});
