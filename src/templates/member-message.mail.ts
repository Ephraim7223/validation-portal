import { mailTransport } from 'src/common/config/google-oauth-mail';
import { renderEmail } from './layout';

export class MemberMessageMail {
  static async send(params: {
    memberName: string;
    email: string;
    organisationName: string;
    subject: string;
    message: string;
  }) {
    const html = renderEmail({
      eyebrow: 'Organisation message',
      title: params.subject,
      greeting: `Hello ${params.memberName},`,
      paragraphs: [
        `${params.organisationName} has sent you a message about your membership.`,
        params.message,
      ],
      note: 'This mailbox is used for organisation communication. Reply to your organisation if you need to follow up.',
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      params.email,
      params.subject,
      html,
    );
  }
}
