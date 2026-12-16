import * as QRCode from 'qrcode';

const SITE_URL = (process.env.SITE_URL || 'https://devverify.pl.gov.ng').replace(
  /\/+$/,
  '',
);

/** Public page a scan of a member's QR code opens. */
export function memberVerifyUrl(id: unknown): string {
  return `${SITE_URL}/verify-details/${String(id)}`;
}

export function memberQrDataUrl(id: unknown): Promise<string> {
  return QRCode.toDataURL(memberVerifyUrl(id), {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 300,
  });
}
