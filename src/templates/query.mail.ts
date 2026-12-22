import { mailTransport } from 'src/common/config/google-oauth-mail';
import { portalUrl, renderEmail } from './layout';

export class QueryMail {
  static async sendToOrganisation(params: {
    hubName: string;
    email: string;
    subject: string;
    message: string;
  }) {
    const html = renderEmail({
      eyebrow: 'Admin query',
      title: params.subject,
      greeting: `Hello ${params.hubName},`,
      paragraphs: [
        'PICTDA has sent a query about your organisation account. Sign in to the portal and open Notifications to read it.',
        params.message,
      ],
      button: {
        label: 'Open notifications',
        href: portalUrl('/dashboard/notifications'),
      },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      params.email,
      params.subject,
      html,
    );
  }
}
