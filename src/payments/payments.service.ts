import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { canonicalPersonnelRole, dispatchMail } from 'src/common/helpers';
import { Hub } from 'src/hubs/schema/hubs.schema';
import { SubscriptionStatusMail } from 'src/templates/suscriptionMail';
import { User } from 'src/users/schema';
import { hubRegistrationFee, memberRegistrationFee, toKobo } from './fees';
import { PaystackClient, PaystackTransaction } from './paystack.client';
import { PaymentDocument, PaymentRecord } from './schema/payment.schema';

type Checkout = {
  reference: string | null;
  accessCode: string | null;
  authorizationUrl: string | null;
  amount: number;
  purpose: PaymentRecord['purpose'];
  alreadyPaid: boolean;
};

type MemberExpectation = {
  email: string;
  role: string;
  hubId: string;
};

const PENDING_WINDOW_MS = 30 * 60 * 1000;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectModel(PaymentRecord.name)
    private readonly paymentModel: Model<PaymentRecord>,
    @InjectModel(Hub.name)
    private readonly hubModel: Model<Hub>,
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
    private readonly paystack: PaystackClient,
    private readonly config: ConfigService,
  ) {}

  async startHubSubscription(
    hubId: string,
    origin?: string,
  ): Promise<{ statusCode: number; message: string; data: Checkout; error: null }> {
    const hub = await this.hubModel.findById(hubId);
    if (!hub) throw new NotFoundException('Organisation not found');
    if (hub.isSuspended) {
      throw new BadRequestException('This organisation is suspended');
    }

    const amount = hubRegistrationFee(hub.category);
    if (this.subscriptionActive(hub)) {
      return this.checkoutResponse(
        'Subscription is already active',
        this.paidCheckout('hub_subscription', amount, null),
      );
    }

    const reusable = await this.reuseOpenPayment({
      purpose: 'hub_subscription',
      hub: String(hub._id),
      amountKobo: toKobo(amount),
    });
    if (reusable) {
      if (reusable.status === 'paid') {
        await this.applyHubSubscription(reusable);
        return this.checkoutResponse(
          'Subscription is already active',
          this.paidCheckout('hub_subscription', amount, reusable.reference),
        );
      }
      return this.checkoutResponse(
        'Continue the payment already started',
        this.pendingCheckout(reusable),
      );
    }

    const created = await this.openCharge({
      purpose: 'hub_subscription',
      email: hub.email,
      amount,
      hubId: String(hub._id),
      origin,
      returnPath: '/dashboard',
      metadata: {
        purpose: 'hub_subscription',
        hubId: String(hub._id),
      },
    });

    return this.checkoutResponse('Payment started', this.pendingCheckout(created));
  }

  async startMemberPayment(input: {
    email: string;
    role: string;
    hubId: string;
    origin?: string;
    returnPath: string;
  }): Promise<{ statusCode: number; message: string; data: Checkout; error: null }> {
    const role = canonicalPersonnelRole(input.role);
    if (!role) throw new BadRequestException('Select a valid role');

    const email = input.email.trim().toLowerCase();
    const hub = await this.hubModel.findById(input.hubId);
    if (!hub) throw new NotFoundException('Organisation not found');
    if (hub.isSuspended || hub.isVerified !== true) {
      throw new BadRequestException('This organisation is not accepting applications');
    }

    const amount = memberRegistrationFee(role);
    const reusable = await this.reuseOpenPayment({
      purpose: 'member_registration',
      hub: String(hub._id),
      email,
      role,
      amountKobo: toKobo(amount),
    });
    if (reusable?.status === 'paid') {
      return this.checkoutResponse(
        'Payment already confirmed. Finish registration to complete it.',
        this.paidCheckout('member_registration', amount, reusable.reference),
      );
    }
    if (reusable?.accessCode) {
      return this.checkoutResponse(
        'Continue the payment already started',
        this.pendingCheckout(reusable),
      );
    }

    const created = await this.openCharge({
      purpose: 'member_registration',
      email,
      amount,
      hubId: String(hub._id),
      role,
      origin: input.origin,
      returnPath: input.returnPath,
      metadata: {
        purpose: 'member_registration',
        hubId: String(hub._id),
        role,
      },
    });

    return this.checkoutResponse('Payment started', this.pendingCheckout(created));
  }

  async resolvePublicHub(hubName: string) {
    const name = hubName?.trim();
    if (!name) throw new BadRequestException('Select an organisation');
    const hub = await this.hubModel.findOne({ hubName: name });
    if (!hub) throw new NotFoundException('Organisation not found');
    return hub;
  }

  async verify(reference: string) {
    const payment = await this.confirm(reference);
    if (!payment) throw new NotFoundException('Payment not found');

    if (payment.status === 'paid' && payment.purpose === 'hub_subscription') {
      await this.applyHubSubscription(payment);
    }

    const fresh = await this.paymentModel.findOne({ reference: payment.reference });
    const paid = fresh?.status === 'paid';
    return {
      statusCode: 200,
      message: paid
        ? fresh?.purpose === 'member_registration' && !fresh.userId
          ? 'Payment confirmed. Finish registration to complete it.'
          : 'Payment confirmed'
        : fresh?.status === 'abandoned'
          ? 'Payment was not completed'
          : 'Payment is still processing',
      data: {
        reference: fresh?.reference || reference,
        purpose: fresh?.purpose,
        amount: fresh ? fresh.amountKobo / 100 : 0,
        paid,
        pending: fresh?.status === 'pending',
        applied: Boolean(fresh?.userId || (fresh?.purpose === 'hub_subscription' && fresh?.consumedAt)),
      },
      error: null,
    };
  }

  async handleWebhook(rawBody: Buffer, signature?: string | string[]) {
    if (!this.paystack.validSignature(rawBody, signature)) {
      throw new BadRequestException('Invalid Paystack signature');
    }

    const event = JSON.parse(rawBody.toString('utf8')) as {
      event?: string;
      data?: PaystackTransaction;
    };
    if (event.event !== 'charge.success' || !event.data?.reference) {
      return { statusCode: 200, message: 'Ignored', data: null, error: null };
    }

    const payment = await this.confirm(event.data.reference, event.data);
    if (payment?.status === 'paid' && payment.purpose === 'hub_subscription') {
      await this.applyHubSubscription(payment);
    }

    return { statusCode: 200, message: 'Received', data: null, error: null };
  }

  /**
   * Links a confirmed member payment to a registration.
   * A retry of the same reference returns the user already created.
   */
  async claimMemberPayment(
    reference: string | undefined,
    expected: MemberExpectation,
  ): Promise<{ userId: string | null }> {
    if (!reference?.trim()) {
      throw new BadRequestException('A confirmed Paystack payment is required');
    }

    const payment = await this.confirm(reference.trim());
    if (!payment || payment.status !== 'paid') {
      throw new BadRequestException(
        'Payment has not been confirmed yet. If you already paid, wait a moment and submit again.',
      );
    }
    this.assertMemberPayment(payment, expected);

    if (payment.userId) return { userId: String(payment.userId) };

    const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
    const claimed = await this.paymentModel.findOneAndUpdate(
      {
        _id: payment._id,
        status: 'paid',
        userId: null,
        $or: [{ consumedAt: null }, { consumedAt: { $lt: staleBefore } }],
      },
      { $set: { consumedAt: new Date() } },
      { new: true },
    );

    if (!claimed) {
      const current = await this.paymentModel.findById(payment._id);
      if (current?.userId) return { userId: String(current.userId) };
      throw new BadRequestException(
        'This payment is already being applied. Submit the form again in a moment.',
      );
    }

    return { userId: null };
  }

  async finishMemberPayment(reference: string, userId: unknown) {
    await this.paymentModel.updateOne(
      { reference },
      { $set: { userId, consumedAt: new Date(), status: 'paid' } },
    );
  }

  async releaseMemberPayment(reference: string) {
    await this.paymentModel.updateOne(
      { reference, userId: null },
      { $unset: { consumedAt: 1 } },
    );
  }

  async resumeExistingMember(
    reference: string | undefined,
    user: { _id: unknown; email?: string; createdAt?: Date },
    expected: MemberExpectation,
  ): Promise<boolean> {
    if (!reference?.trim()) return false;
    const payment = await this.paymentModel.findOne({ reference: reference.trim() });
    if (!payment || payment.status !== 'paid') return false;
    try {
      this.assertMemberPayment(payment, expected);
    } catch {
      return false;
    }

    if (payment.userId && String(payment.userId) === String(user._id)) return true;

    const createdAt = user.createdAt ? new Date(user.createdAt).getTime() : 0;
    const paidAt = payment.paidAt ? new Date(payment.paidAt).getTime() : 0;
    const sameAttempt =
      !payment.userId &&
      createdAt > 0 &&
      paidAt > 0 &&
      createdAt >= paidAt - 60_000;
    if (!sameAttempt) return false;

    await this.finishMemberPayment(payment.reference, user._id);
    return true;
  }

  private assertMemberPayment(payment: PaymentDocument, expected: MemberExpectation) {
    const role = canonicalPersonnelRole(expected.role);
    if (payment.purpose !== 'member_registration') {
      throw new BadRequestException('This payment is not for member registration');
    }
    if (payment.email !== expected.email.trim().toLowerCase()) {
      throw new BadRequestException('Payment email does not match this application');
    }
    if (payment.role !== role) {
      throw new BadRequestException('Payment role does not match this application');
    }
    if (String(payment.hub) !== String(expected.hubId)) {
      throw new BadRequestException('Payment organisation does not match this application');
    }
    if (payment.amountKobo !== toKobo(memberRegistrationFee(role))) {
      throw new BadRequestException('Payment amount does not match the registration fee');
    }
  }

  private async confirm(
    reference: string,
    hinted?: PaystackTransaction,
  ): Promise<PaymentDocument | null> {
    const payment = await this.paymentModel.findOne({ reference });
    if (!payment || payment.status === 'paid') return payment;

    let transaction: PaystackTransaction | null = null;
    try {
      transaction = await this.paystack.verify(reference);
    } catch (error) {
      if (
        hinted?.status === 'success' &&
        hinted.amount === payment.amountKobo &&
        hinted.currency === 'NGN' &&
        hinted.reference === payment.reference
      ) {
        transaction = hinted;
      } else if (error instanceof BadRequestException) {
        const message = error.message.toLowerCase();
        if (message.includes('not found') || message.includes('reference')) {
          payment.status = 'abandoned';
          await payment.save();
          return payment;
        }
        throw error;
      } else {
        throw error;
      }
    }

    if (!transaction || transaction.reference !== payment.reference) {
      throw new BadRequestException('Payment reference mismatch');
    }
    if (transaction.currency && transaction.currency !== 'NGN') {
      throw new BadRequestException('Payment currency mismatch');
    }
    if (transaction.status === 'success' && transaction.amount !== payment.amountKobo) {
      throw new BadRequestException('Payment amount mismatch');
    }

    if (transaction.status === 'success') {
      payment.status = 'paid';
      payment.paidAt = transaction.paid_at ? new Date(transaction.paid_at) : new Date();
      payment.paystackId = transaction.id;
      await payment.save();
      return payment;
    }

    // Paystack reports "abandoned" until the customer finishes checkout. That
    // checkout can still be completed, so keep the same reference open.
    if (transaction.status === 'failed' || transaction.status === 'reversed') {
      payment.status = 'abandoned';
      await payment.save();
    }

    return payment;
  }

  private async applyHubSubscription(payment: PaymentDocument) {
    if (payment.status !== 'paid' || !payment.hub) return;
    const hub = await this.hubModel.findById(payment.hub);
    if (!hub) return;

    const activated = await this.activateHub(hub);
    await this.paymentModel.updateOne(
      { _id: payment._id, consumedAt: null },
      { $set: { consumedAt: new Date() } },
    );

    if (!activated) return;
    const expiry = this.subscriptionExpiry(hub.paidAt);
    dispatchMail('hub-payment-status', () =>
      SubscriptionStatusMail.mail(
        hub.hubName,
        hub.email,
        true,
        hub._id,
        hub.createdAt,
        expiry,
      ),
    );
  }

  private async activateHub(hub: Hub & { _id: unknown; paidAt?: Date | null; isPaid?: boolean; save: () => Promise<unknown> }) {
    if (this.subscriptionActive(hub)) return false;
    const paidAt = new Date();
    const first = await this.hubModel.updateOne(
      { _id: hub._id, isPaid: { $ne: true } },
      { $set: { isPaid: true, paidAt } },
    );
    if (first.modifiedCount === 1) {
      hub.isPaid = true;
      hub.paidAt = paidAt;
      return true;
    }

    const fresh = await this.hubModel.findById(hub._id);
    if (!fresh || this.subscriptionActive(fresh)) return false;
    const renewed = await this.hubModel.updateOne(
      { _id: hub._id },
      { $set: { isPaid: true, paidAt } },
    );
    hub.isPaid = true;
    hub.paidAt = paidAt;
    return renewed.modifiedCount === 1;
  }

  private async reuseOpenPayment(filter: Record<string, unknown>) {
    const paid = await this.paymentModel
      .findOne({ ...filter, status: 'paid', userId: null })
      .sort({ createdAt: -1 });
    if (paid) return paid;

    const pending = await this.paymentModel
      .findOne({ ...filter, status: 'pending' })
      .sort({ createdAt: -1 });
    if (!pending) return null;

    const recent =
      pending.createdAt &&
      Date.now() - new Date(pending.createdAt).getTime() < PENDING_WINDOW_MS;

    try {
      const confirmed = await this.confirm(pending.reference);
      if (!confirmed) return null;
      if (confirmed.status === 'paid') return confirmed;
      if (confirmed.status === 'pending' && confirmed.accessCode && recent) {
        return confirmed;
      }
    } catch (error) {
      this.logger.warn(
        `Could not refresh payment ${pending.reference}: ${error instanceof Error ? error.message : error}`,
      );
      // Keep the same checkout when Paystack cannot be reached, so a retry is not a second charge.
      if (pending.accessCode) return pending;
    }

    return null;
  }

  private async openCharge(input: {
    purpose: PaymentRecord['purpose'];
    email: string;
    amount: number;
    hubId: string;
    role?: string;
    origin?: string;
    returnPath: string;
    metadata: Record<string, string>;
  }) {
    const reference = `pdcvp_${randomBytes(16).toString('hex')}`;
    const amountKobo = toKobo(input.amount);
    const callbackUrl = `${this.callbackBase(input.origin)}${input.returnPath}`;

    const payment = await this.paymentModel.create({
      reference,
      purpose: input.purpose,
      amountKobo,
      currency: 'NGN',
      email: input.email.trim().toLowerCase(),
      hub: input.hubId,
      role: input.role,
      status: 'pending',
    });

    try {
      const started = await this.paystack.initialize({
        email: payment.email,
        amountKobo,
        reference,
        callbackUrl,
        metadata: input.metadata,
      });
      payment.accessCode = started.access_code;
      payment.authorizationUrl = started.authorization_url;
      await payment.save();
      return payment;
    } catch (error) {
      payment.status = 'abandoned';
      await payment.save();
      throw error;
    }
  }

  private callbackBase(origin?: string) {
    const configured = [
      this.config.get<string>('FRONTEND_URL'),
      ...(this.config.get<string>('CORS_ORIGINS') || '').split(','),
    ]
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value));

    const clean = (value: string) => value.replace(/\/$/, '');
    if (origin && configured.some((value) => clean(value) === clean(origin))) {
      return clean(origin);
    }
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return clean(origin);
    }
    return clean(configured[0] || 'http://localhost:5173');
  }

  private subscriptionExpiry(paidAt?: Date | string | null) {
    if (!paidAt) return null;
    const paid = new Date(paidAt);
    if (Number.isNaN(paid.getTime())) return null;
    const expiry = new Date(paid);
    expiry.setFullYear(expiry.getFullYear() + 1);
    return expiry;
  }

  private subscriptionActive(hub: { isPaid?: boolean; paidAt?: Date | string | null }) {
    const expiry = this.subscriptionExpiry(hub.paidAt);
    if (!expiry) return hub.isPaid === true;
    return expiry.getTime() > Date.now();
  }

  private pendingCheckout(payment: PaymentDocument): Checkout {
    return {
      reference: payment.reference,
      accessCode: payment.accessCode || null,
      authorizationUrl: payment.authorizationUrl || null,
      amount: payment.amountKobo / 100,
      purpose: payment.purpose,
      alreadyPaid: false,
    };
  }

  private paidCheckout(
    purpose: PaymentRecord['purpose'],
    amount: number,
    reference: string | null,
  ): Checkout {
    return {
      reference,
      accessCode: null,
      authorizationUrl: null,
      amount,
      purpose,
      alreadyPaid: true,
    };
  }

  private checkoutResponse(message: string, data: Checkout) {
    return { statusCode: 200, message, data, error: null };
  }
}
