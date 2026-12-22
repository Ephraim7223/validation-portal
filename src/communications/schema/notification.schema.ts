import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

export const NOTIFICATION_KINDS = [
  'query',
  'profile_pending',
  'profile_approved',
  'profile_rejected',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

@Schema({ timestamps: true })
export class Notification {
  @Prop({ required: true, enum: ['admin', 'hub'] })
  recipientType: 'admin' | 'hub';

  @Prop({ required: true, index: true })
  recipientId: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  body: string;

  @Prop({ required: true, enum: NOTIFICATION_KINDS })
  kind: NotificationKind;

  @Prop()
  relatedId?: string;

  @Prop()
  subject?: string;

  @Prop({ type: Date, default: null })
  readAt?: Date | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

NotificationSchema.index({ recipientType: 1, recipientId: 1, createdAt: -1 });
