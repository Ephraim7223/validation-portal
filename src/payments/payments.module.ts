import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Hub, HubSchema } from 'src/hubs/schema/hubs.schema';
import { User, UserSchema } from 'src/users/schema';
import { PaystackClient } from './paystack.client';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentRecord, PaymentSchema } from './schema/payment.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PaymentRecord.name, schema: PaymentSchema },
      { name: Hub.name, schema: HubSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaystackClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
