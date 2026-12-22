import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtStrategy } from 'src/common/strategy';
import { Hub, HubSchema } from 'src/hubs/schema/hubs.schema';
import { User, UserSchema } from 'src/users/schema';
import { Admin, AdminSchema } from 'src/auth/schema';
import {
  BusinessPartner,
  BusinessPartnerSchema,
} from 'src/business-partners/schema/business-partner.schema';
import { Notification, NotificationSchema } from './schema/notification.schema';
import { PortalMessage, PortalMessageSchema } from './schema/message.schema';
import {
  ProfileChangeRequest,
  ProfileChangeRequestSchema,
} from './schema/profile-change.schema';
import { CommunicationsService } from './communications.service';
import { CommunicationsController } from './communications.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: PortalMessage.name, schema: PortalMessageSchema },
      { name: ProfileChangeRequest.name, schema: ProfileChangeRequestSchema },
      { name: Hub.name, schema: HubSchema },
      { name: User.name, schema: UserSchema },
      { name: Admin.name, schema: AdminSchema },
      { name: BusinessPartner.name, schema: BusinessPartnerSchema },
    ]),
  ],
  controllers: [CommunicationsController],
  providers: [CommunicationsService, JwtStrategy],
})
export class CommunicationsModule {}
