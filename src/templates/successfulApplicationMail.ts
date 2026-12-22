import { mailTransport } from 'src/common/config';
import { portalUrl, renderEmail } from './layout';

export class ApplicationMail {
  static async mail(firstName: string, lastName: string, email: string) {
    const html = renderEmail({
      eyebrow: 'Application',
      title: 'Application received',
      greeting: `Dear ${firstName} ${lastName},`,
      paragraphs: [
        'Your application has been sent to the organisation. They will review it and contact you if an interview is needed.',
        'You will receive another email when a decision is made.',
      ],
      note: 'If you did not submit this application, you can ignore this message.',
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      email,
      'Your application was received',
      html,
    );
  }

  static async notifyOrganisation(
    hubName: string,
    hubEmail: string,
    applicantName: string,
  ) {
    const signInUrl = portalUrl('sign-in');
    const html = renderEmail({
      eyebrow: 'Application',
      title: 'A new account was created',
      greeting: `Dear ${hubName},`,
      paragraphs: [
        `${applicantName} created an account under your organisation and is awaiting review.`,
        `Sign in to review the application: ${signInUrl}`,
      ],
      button: { label: 'Sign in', href: signInUrl },
    });

    return mailTransport(
      process.env.GMAIL_NAME,
      hubEmail,
      'New applicant account created',
      html,
    );
  }
}
