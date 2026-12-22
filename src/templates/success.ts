import { mailTransport } from 'src/common/config';
import { portalUrl, renderEmail } from './layout';

export class SuccessMail {
  static async mail(hubName: string, email: string, organisationId?: string) {
    const signInUrl = portalUrl('sign-in');
    const html = renderEmail({
      eyebrow: 'Registration',
      title: 'Organisation registration received',
      greeting: `Dear ${hubName},`,
      paragraphs: [
        'Your organisation registration was received. An administrator will verify the account before you can sign in.',
        'Keep your Organisation ID. You will use it to sign in after verification.',
        `Sign-in page: ${signInUrl}`,
      ],
      details: organisationId
        ? [{ label: 'Organisation ID', value: organisationId }]
        : undefined,
      button: { label: 'Sign in', href: signInUrl },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      email,
      'Organisation registration received',
      html,
    );
  }
}
