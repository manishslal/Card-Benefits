import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hash, argon2d, verify } from 'argon2';
import { NextRequest } from 'next/server';

const db = vi.hoisted(() => ({ updateMany: vi.fn(), findUnique: vi.fn() }));
const auth = vi.hoisted(() => ({ getUserByEmail: vi.fn(), createSessionForVerifiedPassword: vi.fn() }));
vi.mock('@/features/auth/lib/session', () => ({ createSessionForVerifiedPassword: auth.createSessionForVerifiedPassword }));
vi.mock('@/features/auth/lib/auth', () => ({
  ...auth,
  verifyPassword: async (hashed: string, password: string) => (await import('argon2')).verify(hashed, password),
  createSessionPayload: () => ({}), signSessionToken: () => 'test-token',
  getSessionExpirationSeconds: () => 3600,
}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { user: db } }));
vi.mock('@/shared/lib', () => ({
  prisma: { user: db },
  RateLimiter: class { check() { return { isLocked: false }; } recordFailure() {} recordSuccess() {} },
  validateEmail: () => {}, AppError: class extends Error {},
  ERROR_CODES: { AUTH_INVALID: 'invalid', VALIDATION_FIELD: 'validation', INTERNAL_ERROR: 'internal', RATE_LIMIT_EXCEEDED: 'limit' },
  ERROR_MESSAGES: { invalid: { message: 'Invalid credentials', statusCode: 401 }, validation: { statusCode: 400 }, internal: { message: 'Internal error', statusCode: 500 }, limit: { message: 'Rate limit', statusCode: 429 } },
}));
import { POST } from '../../src/app/api/auth/login/route';

const password = 'A strong password 123!';
const request = (input: string) => new NextRequest('http://localhost/api/auth/login', {
  method: 'POST', body: JSON.stringify({ email: 'example@example.test', password: input }),
});

describe('login password hash migration', () => {
  let legacy: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    legacy = await hash(password, { type: argon2d, memoryCost: 65536, timeCost: 2, parallelism: 1 });
    auth.getUserByEmail.mockResolvedValue({ id: 'user-1', passwordHash: legacy, isActive: true });
    db.updateMany.mockResolvedValue({ count: 1 });
    db.findUnique.mockResolvedValue(null);
    auth.createSessionForVerifiedPassword.mockResolvedValue({ id: 'session-1' });
  });
  it('upgrades a verified legacy hash using a conditional write', async () => {
    const response = await POST(request(password));
    expect(response.status).toBe(200);
    expect(db.updateMany).toHaveBeenCalledOnce();
    const update = db.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'user-1', passwordHash: legacy });
    expect(update.data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(update.data.passwordHash, password)).toBe(true);
    expect(auth.createSessionForVerifiedPassword).toHaveBeenCalledWith('user-1', update.data.passwordHash, 'test-token', expect.any(Date));
  });
  it('does not overwrite or sign in after a concurrent password change', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    db.findUnique.mockResolvedValue({ passwordHash: await hash('Changed password 123!', { type: 2 }) });
    const response = await POST(request(password));
    expect(response.status).toBe(401);
    expect(auth.createSessionForVerifiedPassword).not.toHaveBeenCalled();
  });
  it('allows a concurrent legacy login after another request upgraded the same password', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    const current = await hash(password, { type: 2, memoryCost: 65536, timeCost: 2, parallelism: 1 });
    db.findUnique.mockResolvedValue({ passwordHash: current });
    const response = await POST(request(password));
    expect(response.status).toBe(200);
    expect(db.findUnique).toHaveBeenCalledWith({ where: { id: 'user-1' }, select: { passwordHash: true } });
    expect(auth.createSessionForVerifiedPassword).toHaveBeenCalledWith('user-1', current, 'test-token', expect.any(Date));
  });
  it('rejects a concurrent login if the user no longer exists', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    const response = await POST(request(password));
    expect(response.status).toBe(401);
    expect(auth.createSessionForVerifiedPassword).not.toHaveBeenCalled();
  });
  it('does not update the password hash after incorrect credentials', async () => {
    const response = await POST(request('wrong'));
    expect(response.status).toBe(401);
    expect(db.updateMany).not.toHaveBeenCalled();
  });
  it('rejects login when the password changed before session creation', async () => {
    auth.createSessionForVerifiedPassword.mockResolvedValue(null);
    const response = await POST(request(password));
    expect(response.status).toBe(401);
    expect(response.cookies.get('session')).toBeUndefined();
  });
  it('leaves current Argon2id hashes unchanged', async () => {
    const current = await hash(password, { type: 2, memoryCost: 65536, timeCost: 2, parallelism: 1 });
    auth.getUserByEmail.mockResolvedValue({ id: 'user-1', passwordHash: current, isActive: true });
    const response = await POST(request(password));
    expect(response.status).toBe(200);
    expect(db.updateMany).not.toHaveBeenCalled();
  });
});
