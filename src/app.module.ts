import { Module } from '@nestjs/common';
import { HubsModule } from './hubs/hubs.module';
import { UsersModule } from './users/users.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { AuthModule } from './auth/auth.module';
import { CronModule } from './cron/cron.module';
import { HealthModule } from './health/health.module';
import { PaymentsModule } from './payments/payments.module';
import { OrganisationsModule } from './organisations/organisations.module';
import { BusinessPartnersModule } from './business-partners/business-partners.module';
import { CommunicationsModule } from './communications/communications.module';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { envValidationSchema } from './common/config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
        allowUnknown: true,
      },
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get('THROTTLE_TTL_MS') || 60000),
          limit: Number(config.get('THROTTLE_LIMIT') || 100),
        },
      ],
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
      }),
    }),
    HealthModule,
    PaymentsModule,
    HubsModule,
    OrganisationsModule,
    BusinessPartnersModule,
    AuthModule,
    UsersModule,
    CommunicationsModule,
    CloudinaryModule,
    CronModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
