import { mailTransport } from 'src/common/config/google-oauth-mail';
import { portalUrl, renderEmail } from './layout';

export class ProfileDecisionMail {
  static async send(params: {
    hubName: string;
    email: string;
    approved: boolean;
    reason?: string;
  }) {
    const title = params.approved
      ? 'Your profile update was approved'
      : 'Your profile update was rejected';

    const paragraphs = params.approved
      ? [
          'An administrator approved the organisation profile changes you submitted. The updated details are now live on your account.',
        ]
      : [
          'An administrator rejected the organisation profile changes you submitted. Your previous details remain in place.',
          params.reason
            ? `Reason: ${params.reason}`
            : 'Open Notifications on the portal to review the decision.',
        ];

    const html = renderEmail({
      eyebrow: 'Profile update',
      title,
      greeting: `Hello ${params.hubName},`,
      paragraphs,
      button: {
        label: 'Open notifications',
        href: portalUrl('/dashboard/notifications'),
      },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      params.email,
      title,
      html,
    );
  }
}
