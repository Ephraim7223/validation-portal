import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProfileChangeRequestDocument =
  HydratedDocument<ProfileChangeRequest>;

class StoredFile {
  url: string;
  publicId?: string;
}

class ProfileFields {
  hubName?: string;
  email?: string;
  phone?: string;
  TIN?: string;
  logo?: StoredFile;
  CAC?: StoredFile;
}

@Schema({ timestamps: true })
export class ProfileChangeRequest {
  @Prop({ required: true, index: true })
  hubId: string;

  @Prop({
    required: true,
    default: 'pending',
    enum: ['pending', 'approved', 'rejected', 'superseded'],
  })
  status: 'pending' | 'approved' | 'rejected' | 'superseded';

  @Prop({ type: Object, required: true })
  changes: ProfileFields;

  @Prop({ type: Object, required: true })
  previous: ProfileFields;

  @Prop()
  rejectionReason?: string;

  @Prop()
  reviewedBy?: string;

  @Prop()
  reviewedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ProfileChangeRequestSchema =
  SchemaFactory.createForClass(ProfileChangeRequest);

ProfileChangeRequestSchema.index({ hubId: 1, status: 1, createdAt: -1 });
