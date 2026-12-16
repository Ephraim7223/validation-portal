import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

export type PaystackTransaction = {
  id?: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string;
};

type InitializeResult = {
  authorization_url: string;
  access_code: string;
  reference: string;
};

@Injectable()
export class PaystackClient {
  private readonly logger = new Logger(PaystackClient.name);

  constructor(private readonly config: ConfigService) {}

  secret(): string {
    const key = this.config.get<string>('PAYSTACK_SECRET_KEY')?.trim();
    if (!key) {
      throw new BadRequestException(
        'Paystack is not configured on the server',
      );
    }
    return key;
  }

  validSignature(rawBody: Buffer, signature?: string | string[]): boolean {
    const header = Array.isArray(signature) ? signature[0] : signature;
    if (!header || !rawBody?.length) return false;
    let expected: string;
    try {
      expected = createHmac('sha512', this.secret())
        .update(rawBody)
        .digest('hex');
    } catch {
      return false;
    }
    const left = Buffer.from(expected);
    const right = Buffer.from(header);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  async initialize(input: {
    email: string;
    amountKobo: number;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, string>;
  }): Promise<InitializeResult> {
    return this.request<InitializeResult>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        amount: input.amountKobo,
        reference: input.reference,
        callback_url: input.callbackUrl,
        currency: 'NGN',
        metadata: input.metadata,
      }),
    });
  }

  async verify(reference: string): Promise<PaystackTransaction> {
    return this.request<PaystackTransaction>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
      { method: 'GET' },
    );
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    let lastError = 'Could not reach Paystack. Try again.';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(`https://api.paystack.co${path}`, {
          ...init,
          headers: {
            Authorization: `Bearer ${this.secret()}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20_000),
        });
        const body = (await response.json().catch(() => null)) as {
          status?: boolean;
          message?: string;
          data?: T;
        } | null;

        if (response.status >= 500 || !body) {
          lastError = body?.message || 'Paystack is unavailable';
          await this.pause(attempt);
          continue;
        }

        if (!response.ok || body.status === false || !body.data) {
          throw new BadRequestException(
            body?.message || 'Paystack rejected the payment request',
          );
        }

        return body.data;
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        lastError =
          error instanceof Error ? error.message : 'Paystack network error';
        this.logger.warn(`Paystack ${path} attempt ${attempt} failed`);
        await this.pause(attempt);
      }
    }

    throw new BadRequestException(lastError);
  }

  private pause(attempt: number) {
    return new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }
}
