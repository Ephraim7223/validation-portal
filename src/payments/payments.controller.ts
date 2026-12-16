import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Request } from 'express';
import { JwtGuard } from 'src/guards';
import { MemberPaymentDto, VerifyPaymentDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

type RawRequest = Request & { rawBody?: Buffer };

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('hub-subscription')
  @HttpCode(HttpStatus.OK)
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Start a hub subscription checkout',
    description:
      'Creates the Paystack charge on the server for this hub category fee. An active subscription is not charged again.',
  })
  startHubSubscription(@Req() req, @Headers('origin') origin?: string) {
    return this.payments.startHubSubscription(String(req.user._id), origin);
  }

  @Post('member')
  @HttpCode(HttpStatus.OK)
  @UseGuards(new JwtGuard(['hub']))
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Start a member registration checkout for the signed-in hub',
  })
  startHubMember(
    @Req() req,
    @Body() body: MemberPaymentDto,
    @Headers('origin') origin?: string,
  ) {
    return this.payments.startMemberPayment({
      email: body.email,
      role: body.role,
      hubId: String(req.user._id),
      origin,
      returnPath: '/dashboard/add',
    });
  }

  @Post('member/public')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start a public applicant checkout',
    description: 'The server sets the fee from the role. The same email is not charged twice.',
  })
  async startPublicMember(
    @Body() body: MemberPaymentDto,
    @Headers('origin') origin?: string,
  ) {
    const hub = await this.payments.resolvePublicHub(body.hub || '');
    return this.payments.startMemberPayment({
      email: body.email,
      role: body.role,
      hubId: String(hub._id),
      origin,
      returnPath: '/apply',
    });
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a Paystack reference and apply it once',
    description:
      'Safe to retry after a network failure. A successful hub subscription is activated here. A member payment stays ready until registration is submitted.',
  })
  verify(@Body() body: VerifyPaymentDto) {
    return this.payments.verify(body.reference);
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  @ApiOperation({
    summary: 'Paystack webhook',
    description: 'Confirms charge.success and activates a hub subscription if the browser never returns.',
  })
  webhook(@Req() req: RawRequest, @Headers('x-paystack-signature') signature?: string) {
    const raw = req.rawBody;
    if (!raw?.length) {
      return { statusCode: 400, message: 'Missing raw body', data: null, error: null };
    }
    return this.payments.handleWebhook(raw, signature);
  }
}
