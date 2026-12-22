export type AccountRole =
  | 'admin'
  | 'super-admin'
  | 'hub'
  | 'organisation'
  | 'business-partner';

/** Canonical admin roles for JwtGuard allow-lists (admin implies super-admin via roleAllowed). */
export const ADMIN_ROLES = ['admin', 'super-admin'] as const;

/** Accepts admin, Super-admin, super-admin, Super Admin, hub, etc. */
export function normalizeAccountRole(
  role?: string | null,
): AccountRole | null {
  const value = (role || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');

  if (
    value === 'super-admin' ||
    value === 'superadmin' ||
    value === 'super-administrator'
  ) {
    return 'super-admin';
  }
  if (value === 'admin' || value === 'administrator') return 'admin';
  if (value === 'hub' || value === 'organisation' || value === 'organizations') {
    return 'organisation';
  }
  if (
    value === 'business-partner' ||
    value === 'businesspartner' ||
    value === 'partner'
  ) {
    return 'business-partner';
  }
  return null;
}

export function isOrganisationRole(role?: string | null): boolean {
  return normalizeAccountRole(role) === 'organisation';
}

export function isBusinessPartnerRole(role?: string | null): boolean {
  return normalizeAccountRole(role) === 'business-partner';
}

export function isAdminRole(role?: string | null): boolean {
  const normalized = normalizeAccountRole(role);
  return normalized === 'admin' || normalized === 'super-admin';
}

/**
 * `admin` in the allow-list also admits super-admin.
 * `super-admin` and `hub` match only themselves.
 */
export function roleAllowed(
  actualRole: string | undefined | null,
  allowed: string[],
): boolean {
  const actual = normalizeAccountRole(actualRole);
  if (!actual || !allowed?.length) return false;

  return allowed.some((role) => {
    const expected = normalizeAccountRole(role);
    if (!expected) return false;
    if (expected === 'admin') return isAdminRole(actual);
    // Legacy hub routes and organisation routes share the same account type.
    if (expected === 'hub' || expected === 'organisation') {
      return actual === 'organisation' || actual === 'hub';
    }
    return actual === expected;
  });
}

/** Staff is stored as Private. */
export function canonicalPersonnelRole(role?: string | null): string | null {
  const value = (role || '').trim().toLowerCase();
  if (value === 'intern') return 'Intern';
  if (value === 'freelancer' || value === 'freelancers') return 'Freelancer';
  if (value === 'private' || value === 'staff') return 'Private';
  return null;
}
