import { createHash } from 'node:crypto';

/** Store only a digest of a high-entropy, single-use reset token. */
export function hashResetToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
