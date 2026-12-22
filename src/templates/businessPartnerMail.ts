import { mailTransport } from 'src/common/config';
import { portalUrl, renderEmail } from './layout';

export class BusinessPartnerMail {
  static async registration(partnerName: string, email: string, partnerId: string) {
    const signInUrl = portalUrl('sign-in');
    const html = renderEmail({
      eyebrow: 'Registration',
      title: 'Business Partner registration received',
      greeting: `Dear ${partnerName},`,
      paragraphs: [
        'Your Business Partner registration was received. An administrator will verify the account before you can sign in.',
        'Keep your Business Partner ID. You will use it to sign in after verification.',
        `Sign-in page: ${signInUrl}`,
      ],
      details: [{ label: 'Business Partner ID', value: partnerId }],
      button: { label: 'Sign in', href: signInUrl },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      email,
      'Business Partner registration received',
      html,
    );
  }

  static async verified(email: string, partnerName: string, partnerId: string) {
    const html = renderEmail({
      eyebrow: 'Verification',
      title: 'Your Business Partner account is verified',
      greeting: `Dear ${partnerName},`,
      paragraphs: [
        'Your Business Partner account has been verified. Sign in with the Business Partner ID below.',
      ],
      details: [{ label: 'Business Partner ID', value: partnerId }],
      button: { label: 'Sign in', href: portalUrl('sign-in') },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      email,
      'Your Business Partner account has been verified',
      html,
    );
  }
}
