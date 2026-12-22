import { Module } from '@nestjs/common';
import { HubsModule } from 'src/hubs/hubs.module';
import { OrganisationsController } from './organisations.controller';

@Module({
  imports: [HubsModule],
  controllers: [OrganisationsController],
})
export class OrganisationsModule {}
