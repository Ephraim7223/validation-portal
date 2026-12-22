import * as argon2 from 'argon2';

/**
 * Argon2id with 64 MiB memory, stronger time cost than the previous
 * library defaults, and a single lane for interactive logins.
 */
export const PASSWORD_HASH_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 4,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, PASSWORD_HASH_OPTIONS);
}

export async function verifyPassword(
  hash: string,
  plain: string,
): Promise<boolean> {
  if (!hash || !plain) return false;
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/**
 * Upgrade hashes that are not Argon2id, or that use weaker memory/time
 * than the current policy. Existing stronger hashes stay valid.
 */
export function passwordNeedsRehash(hash: string): boolean {
  if (!hash) return true;
  const match = hash.match(
    /^\$argon2id\$v=\d+\$m=(\d+),t=(\d+),p=(\d+)\$/,
  );
  if (!match) return true;

  const memoryCost = Number(match[1]);
  const timeCost = Number(match[2]);
  return (
    memoryCost < (PASSWORD_HASH_OPTIONS.memoryCost ?? 65536) ||
    timeCost < (PASSWORD_HASH_OPTIONS.timeCost ?? 4)
  );
}
