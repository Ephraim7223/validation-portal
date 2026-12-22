import { JwtHelper } from './jwt.helper';

type Actor = {
  _id?: unknown;
  sub?: unknown;
  role?: string;
} | null;

const PUBLIC_HUB_FIELDS = [
  '_id',
  'hubName',
  'hubId',
  'logo',
  'address',
  'email',
  'phone',
  'category',
  'staffTypes',
  'isVerified',
  'isSuspended',
  'isPaid',
  'paidAt',
  'expiryDate',
  'createdAt',
] as const;

const PUBLIC_PARTNER_FIELDS = [
  '_id',
  'partnerName',
  'partnerId',
  'logo',
  'address',
  'email',
  'phone',
  'isVerified',
  'isSuspended',
  'isPaid',
  'paidAt',
  'createdAt',
] as const;

/** Directory fields for a Business Partner. Omits TIN and CAC. */
export function toPublicPartner(
  partner: Record<string, unknown> | null | undefined,
) {
  if (!partner) return null;
  const safe: Record<string, unknown> = {};
  for (const key of PUBLIC_PARTNER_FIELDS) {
    if (partner[key] !== undefined) safe[key] = partner[key];
  }
  return safe;
}

/** Directory and certificate fields. Omits TIN, CAC, and member records. */
export function toPublicHub(hub: Record<string, unknown> | null | undefined) {
  if (!hub) return null;
  const safe: Record<string, unknown> = {};
  for (const key of PUBLIC_HUB_FIELDS) {
    if (hub[key] !== undefined) safe[key] = hub[key];
  }
  return safe;
}

/** Verification card. Omits NIN, date of birth, and the hub's private documents. */
export function toPublicMember(user: Record<string, unknown>) {
  const hub = user.hub as Record<string, unknown> | null | undefined;
  const hubSummary =
    hub && typeof hub === 'object'
      ? {
          _id: hub._id,
          hubName: hub.hubName,
          hubId: hub.hubId,
        }
      : undefined;

  return {
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    profilePic: user.profilePic,
    gender: user.gender,
    Stack: user.Stack,
    role: user.role,
    staffType: user.staffType,
    userID: user.userID,
    isActive: user.isActive,
    isApproved: user.isApproved,
    start_date: user.start_date,
    end_date: user.end_date,
    createdAt: user.createdAt,
    duration: user.duration,
    calculatedExpiryDate: user.calculatedExpiryDate,
    expiryDate: user.expiryDate,
    qrcode: user.qrcode,
    hub: hubSummary,
  };
}

export function actorIsAdmin(actor?: Actor): boolean {
  const role = String(actor?.role || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  return role === 'admin' || role === 'super-admin' || role === 'superadmin';
}

export function actorId(actor?: Actor): string {
  return String(actor?._id || actor?.sub || '');
}

/** Reads a bearer token when one is present. Invalid tokens stay anonymous. */
export function actorFromAuthorization(header?: string | string[] | null) {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value?.startsWith('Bearer ')) return null;
  const token = value.slice('Bearer '.length).trim();
  if (!token) return null;

  try {
    const payload = JwtHelper.verifyToken(token) as {
      sub?: string;
      role?: string;
    };
    if (!payload?.sub) return null;
    return { _id: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
