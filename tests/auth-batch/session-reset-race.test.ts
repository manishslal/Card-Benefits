import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';

const state = vi.hoisted(() => ({ password: 'old-hash', token: 'a'.repeat(64), sessions: [] as { isValid: boolean }[] }));
const db = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(async (_strings: TemplateStringsArray, id: string, password?: string) =>
      id === 'user-1' && (password === undefined || password === state.password) ? [{ id }] : []),
    $executeRaw: vi.fn(async (_strings: TemplateStringsArray, hash: string, id: string, _hasGrant: boolean, token: string) => {
      if (id !== 'user-1' || token !== state.token) return 0;
      state.password = hash;
      state.token = '';
      return 1;
    }),
    recoveryGrant: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    session: {
      create: vi.fn(async () => { const session = { isValid: true }; state.sessions.push(session); return session; }),
      updateMany: vi.fn(async () => { state.sessions.forEach(session => { session.isValid = false; }); return { count: state.sessions.length }; }),
    },
  };
  return {
    tx,
    recoveryGrant: { findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(async (callback: any) => callback(tx)),
    user: { findUnique: vi.fn(async () => state.token ? { id: 'user-1', passwordResetExpiry: new Date(Date.now() + 60_000) } : null) },
  };
});
vi.mock('@/shared/lib/prisma', () => ({ default: db, prisma: db }));
vi.mock('@/shared/lib', () => ({ prisma: db }));
import { createSessionForVerifiedPassword } from '../../src/features/auth/lib/session';
import { POST as reset } from '../../src/app/api/auth/reset-password/route';

const resetRequest = () => new NextRequest('http://localhost/api/auth/reset-password', {
  method: 'POST', body: JSON.stringify({ token: 'a'.repeat(64), password: 'NewPass123!' }),
});
const login = () => createSessionForVerifiedPassword('user-1', 'old-hash', 'signed-token', new Date(Date.now() + 60000));

describe('reset and session transaction ordering', () => {
  beforeEach(() => { state.password = 'old-hash'; state.token = createHash('sha256').update('a'.repeat(64)).digest('hex'); state.sessions = []; vi.clearAllMocks(); });
  it('revokes an old-password session when the login commits before the reset', async () => {
    expect(await login()).not.toBeNull();
    expect((await reset(resetRequest())).status).toBe(200);
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].isValid).toBe(false);
    expect(db.tx.session.updateMany).toHaveBeenCalledWith({ where: { userId: 'user-1', isValid: true }, data: { isValid: false } });
  });
  it('refuses old-password session creation when the reset commits first', async () => {
    expect((await reset(resetRequest())).status).toBe(200);
    expect(await login()).toBeNull();
    expect(state.sessions).toHaveLength(0);
  });
  it('does not revoke sessions when the reset token has already been consumed', async () => {
    db.tx.$executeRaw.mockResolvedValueOnce(0);
    expect((await reset(resetRequest())).status).toBe(400);
    expect(db.tx.session.updateMany).not.toHaveBeenCalled();
  });
  it('locks the user before checking expiry with the database clock', async () => {
    await reset(resetRequest());
    const lockCall = db.tx.$queryRaw.mock.calls.find((call: any[]) => call[0].join('?').includes('FOR UPDATE'));
    expect(lockCall).toBeDefined();
    expect(db.tx.$executeRaw).toHaveBeenCalledOnce();
    expect(db.tx.$executeRaw.mock.calls[0][0].join('?')).toContain('clock_timestamp()');
    expect(db.tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(db.tx.$executeRaw.mock.invocationCallOrder[0]);
  });
});
