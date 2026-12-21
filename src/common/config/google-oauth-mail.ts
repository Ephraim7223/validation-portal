import { google } from 'googleapis';
import { Logger } from '@nestjs/common';
import MailComposer = require('nodemailer/lib/mail-composer');

const logger = new Logger('GoogleMailConfig');

type MailEnv = {
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  REDIRECT_URI: string;
  REFRESH_TOKEN: string;
  GMAIL_NAME: string;
};

type MailAttachment = {
  filename?: string;
  content?: string | Buffer;
  path?: string;
  contentType?: string;
};

function getMailEnv(): MailEnv {
  const {
    CLIENT_ID,
    CLIENT_SECRET,
    REDIRECT_URI,
    REFRESH_TOKEN,
    GMAIL_NAME,
  } = process.env;

  if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN || !GMAIL_NAME) {
    throw new Error(
      'Gmail OAuth env vars are incomplete (CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, GMAIL_NAME)',
    );
  }

  return {
    CLIENT_ID,
    CLIENT_SECRET,
    REDIRECT_URI:
      REDIRECT_URI || 'https://developers.google.com/oauthplayground',
    REFRESH_TOKEN,
    GMAIL_NAME,
  };
}

function getOAuthClient() {
  const env = getMailEnv();
  const oauth2Client = new google.auth.OAuth2(
    env.CLIENT_ID,
    env.CLIENT_SECRET,
    env.REDIRECT_URI,
  );
  oauth2Client.setCredentials({ refresh_token: env.REFRESH_TOKEN });
  return { oauth2Client, env };
}

async function buildRawMessage(
  from: string,
  to: string,
  subject: string,
  html: string,
  attachments?: MailAttachment[],
): Promise<string> {
  const composer = new MailComposer({
    from,
    to,
    subject,
    html,
    attachments,
  });

  const raw = await new Promise<Buffer>((resolve, reject) => {
    composer.compile().build((err, message) => {
      if (err) return reject(err);
      resolve(message);
    });
  });

  return raw
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function formatGmailError(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error);
  const err = error as {
    message?: string;
    response?: { data?: { error?: { message?: string; status?: string } } };
  };
  return (
    err.response?.data?.error?.message ||
    err.response?.data?.error?.status ||
    err.message ||
    'Unknown Gmail API error'
  );
}

/**
 * Send mail through the Gmail REST API over HTTPS (port 443).
 * Render free web services block outbound SMTP ports 25/465/587, which
 * caused Nodemailer "Connection timeout" and OTP emails never left the server.
 */
export const mailTransport = async (
  from: string,
  to: string,
  subject: string,
  html,
  attachments?,
) => {
  if (!to) {
    throw new Error('Mail recipient (to) is required');
  }

  const { oauth2Client, env } = getOAuthClient();
  const sender = from || env.GMAIL_NAME;

  logger.log(
    `sending mail to applicant with email: [${to}] subject=[${subject}]`,
  );

  try {
    const raw = await buildRawMessage(
      sender,
      to,
      subject,
      html,
      attachments,
    );

    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const response = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    logger.log(
      `mail accepted for [${to}] messageId=${response.data.id || 'n/a'}`,
    );
    return response.data;
  } catch (error) {
    const detail = formatGmailError(error);
    logger.error(`Gmail API send failed for [${to}]: ${detail}`);
    throw new Error(`Gmail API send failed: ${detail}`);
  }
};
