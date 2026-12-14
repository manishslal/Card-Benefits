import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';

const hash = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({ user: { findUnique: vi.fn<() => Promise<{ id: string } | null>>(async () => null) }, recoveryGrant: { findUnique: vi.fn(async () => null) } }));
vi.mock('@/shared/lib/prisma', () => ({ default: db, prisma: db }));
vi.mock('argon2', () => ({ hash }));
import { POST } from '../../src/app/api/auth/reset-password/route';

describe('password reset token storage', () => {
  it('looks up a one-way digest rather than the bearer token', async () => {
    const token = 'a'.repeat(64);
    await POST(new NextRequest('http://localhost/api/auth/reset-password', {
      method: 'POST', body: JSON.stringify({ token, password: 'ValidPass123!' }),
    }));
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { passwordResetToken: createHash('sha256').update(token).digest('hex') },
    }));
  });

  it('does not log sensitive database errors during password recovery', async () => {
    const secret = 'synthetic-private-database-error';
    db.user.findUnique.mockRejectedValueOnce(new Error(secret));
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await POST(new NextRequest('http://localhost/api/auth/reset-password', {
        method: 'POST', body: JSON.stringify({ token: 'b'.repeat(64), password: 'ValidPass123!' }),
      }));
      expect(response.status).toBe(500);
      const logged = logger.mock.calls.flat().map(value => value instanceof Error ? value.message : String(value)).join(' ');
      expect(logged).not.toContain(secret);
    } finally {
      logger.mockRestore();
    }
  });

  it('does not log sensitive password-hashing errors during password recovery', async () => {
    const secret = 'synthetic-private-hashing-error';
    db.user.findUnique.mockResolvedValueOnce({ id: 'test-user' });
    hash.mockRejectedValueOnce(new Error(secret));
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await POST(new NextRequest('http://localhost/api/auth/reset-password', {
        method: 'POST', body: JSON.stringify({ token: 'c'.repeat(64), password: 'ValidPass123!' }),
      }));
      expect(response.status).toBe(500);
      const logged = logger.mock.calls.flat().map(value => value instanceof Error ? value.message : String(value)).join(' ');
      expect(logged).not.toContain(secret);
      expect(hash).toHaveBeenCalled();
    } finally {
      logger.mockRestore();
    }
  });
});
