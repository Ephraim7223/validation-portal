import { Module } from '@nestjs/common';
import { HubService } from './hubs.service';
import { HubsController } from './hubs.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from 'src/users/schema';
import { Hub, HubSchema } from './schema/hubs.schema';
import { JwtStrategy } from 'src/common/strategy';
import { Admin, AdminSchema } from 'src/auth/schema';
import { PaymentsModule } from 'src/payments/payments.module';
import {
  BusinessPartner,
  BusinessPartnerSchema,
} from 'src/business-partners/schema/business-partner.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Hub.name, schema: HubSchema },
      { name: User.name, schema: UserSchema },
      { name: Admin.name, schema: AdminSchema },
      { name: BusinessPartner.name, schema: BusinessPartnerSchema },
    ]),
    PaymentsModule,
  ],
  controllers: [HubsController],
  providers: [HubService, JwtStrategy],
  exports: [HubService],
})
export class HubsModule {}
