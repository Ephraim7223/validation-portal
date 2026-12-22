import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BusinessPartnersController } from './business-partners.controller';
import { BusinessPartnersService } from './business-partners.service';
import {
  BusinessPartner,
  BusinessPartnerSchema,
} from './schema/business-partner.schema';
import { CloudinaryModule } from 'src/cloudinary/cloudinary.module';
import { JwtStrategy } from 'src/common/strategy';
import { Admin, AdminSchema } from 'src/auth/schema';
import { Hub, HubSchema } from 'src/hubs/schema/hubs.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BusinessPartner.name, schema: BusinessPartnerSchema },
      { name: Admin.name, schema: AdminSchema },
      { name: Hub.name, schema: HubSchema },
    ]),
    CloudinaryModule,
  ],
  controllers: [BusinessPartnersController],
  providers: [BusinessPartnersService, JwtStrategy],
})
export class BusinessPartnersModule {}
