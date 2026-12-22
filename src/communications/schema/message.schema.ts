import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PortalMessageDocument = HydratedDocument<PortalMessage>;

@Schema({ timestamps: true })
export class PortalMessage {
  @Prop({ required: true, enum: ['admin', 'hub'] })
  fromType: 'admin' | 'hub';

  @Prop({ required: true })
  fromId: string;

  @Prop({ required: true, enum: ['hub', 'member'] })
  toType: 'hub' | 'member';

  @Prop({ required: true })
  toId: string;

  @Prop()
  hubId?: string;

  @Prop({ required: true })
  toEmail: string;

  @Prop({ required: true })
  subject: string;

  @Prop({ required: true })
  body: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PortalMessageSchema = SchemaFactory.createForClass(PortalMessage);
