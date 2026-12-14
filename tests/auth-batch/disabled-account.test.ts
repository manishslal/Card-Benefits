import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(), userUpdate: vi.fn(), sessionUpdate: vi.fn(), transaction: vi.fn(),
  getUserByEmail: vi.fn(), verifyPassword: vi.fn(), createSession: vi.fn(), audit: vi.fn(),
}));
vi.mock('@/shared/lib', () => ({
  prisma: { user: { findUnique: mocks.findUnique, update: mocks.userUpdate }, session: { updateMany: mocks.sessionUpdate }, $transaction: mocks.transaction },
  RateLimiter: class { check() { return { isLocked: false }; } recordFailure() {} recordSuccess() {} },
  validateEmail: () => {}, AppError: class extends Error {},
  ERROR_CODES: { AUTH_INVALID: 'invalid', VALIDATION_FIELD: 'validation', INTERNAL_ERROR: 'internal', RATE_LIMIT_EXCEEDED: 'limit' },
  ERROR_MESSAGES: { invalid: { message: 'Invalid credentials', statusCode: 401 }, validation: { statusCode: 400 }, internal: { message: 'Internal error', statusCode: 500 }, limit: { message: 'Rate limit', statusCode: 429 } },
}));
vi.mock('@/shared/lib/prisma', () => ({ prisma: { user: { updateMany: vi.fn(), findUnique: mocks.findUnique } } }));
vi.mock('@/features/auth/lib/auth', () => ({
  getUserByEmail: mocks.getUserByEmail, verifyPassword: mocks.verifyPassword,
  createSessionPayload: () => ({}), signSessionToken: () => 'test-token', getSessionExpirationSeconds: () => 3600,
}));
vi.mock('@/features/auth/lib/session', () => ({ createSessionForVerifiedPassword: mocks.createSession }));
vi.mock('@/features/admin/middleware/auth', () => ({ verifyAdminRole: async () => ({ userId: 'admin' }), extractRequestContext: () => ({}), createAuthErrorResponse: () => new Response('', { status: 403 }) }));
vi.mock('@/features/admin/lib/audit', () => ({ logResourceUpdate: mocks.audit }));
import { userExists } from '../../src/features/auth/lib/server';
import { POST } from '../../src/app/api/auth/login/route';
import { PATCH } from '../../src/app/api/admin/users/[id]/route';

const login = () => new NextRequest('http://localhost/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'user@example.test', password: 'StrongPass123!' }) });
const updateRequest = (isActive: boolean) => new NextRequest('http://localhost/api/admin/users/user-1', { method: 'PATCH', body: JSON.stringify({ email: 'user@example.test', isActive, role: 'USER' }) });
const target = { id: 'user-1', email: 'user@example.test', firstName: null, lastName: null, role: 'USER', isActive: true, createdAt: new Date(), updatedAt: new Date() };

describe('disabled account controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserByEmail.mockResolvedValue({ id: 'user-1', passwordHash: '$argon2id$test', isActive: false });
    mocks.verifyPassword.mockResolvedValue(true);
    mocks.createSession.mockResolvedValue({ id: 'session' });
    mocks.findUnique.mockResolvedValue(target);
    mocks.userUpdate.mockResolvedValue({ ...target, isActive: false });
    mocks.sessionUpdate.mockResolvedValue({ count: 1 });
    mocks.transaction.mockImplementation(async (callback) => callback({ user: { update: mocks.userUpdate }, session: { updateMany: mocks.sessionUpdate }, recoveryGrant: { deleteMany: vi.fn(async () => ({ count: 0 })) }, $executeRaw: vi.fn(async () => 1) }));
    mocks.audit.mockResolvedValue(undefined);
  });
  it('rejects disabled login without issuing a session', async () => {
    const response = await POST(login());
    expect(response.status).toBe(401);
    expect(mocks.createSession).not.toHaveBeenCalled();
    expect(response.cookies.get('session')).toBeUndefined();
  });
  it('rejects a disabled account during protected session verification', async () => {
    mocks.findUnique.mockResolvedValue({ id: 'user-1', isActive: false });
    expect(await userExists('user-1')).toBe(false);
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: 'user-1' }, select: { id: true, isActive: true } });
  });
  it('revokes sessions in the same transaction as admin deactivation', async () => {
    const response = await PATCH(updateRequest(false), { params: Promise.resolve({ id: 'user-1' }) });
    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.sessionUpdate).toHaveBeenCalledWith({ where: { userId: 'user-1', isValid: true }, data: { isValid: false } });
  });
});
