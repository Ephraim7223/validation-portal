import { mailTransport } from 'src/common/config';
import { portalUrl, renderEmail } from './layout';

export class VerifiedMail {
  static async mail(email: string, hubName: string, hubId: string) {
    const html = renderEmail({
      eyebrow: 'Verification',
      title: 'Your organisation is verified',
      greeting: `Dear ${hubName},`,
      paragraphs: [
        'Your organisation has been verified. Sign in with the Organisation ID below. The first sign-in asks you to complete the yearly subscription.',
      ],
      details: [{ label: 'Organisation ID', value: hubId }],
      button: { label: 'Sign in', href: portalUrl('sign-in') },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      email,
      'Your organisation has been verified',
      html,
    );
  }
}
