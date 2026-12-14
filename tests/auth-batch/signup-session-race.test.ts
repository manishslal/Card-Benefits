import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ createUser: vi.fn(), createSession: vi.fn(), legacyCreate: vi.fn() }));
vi.mock('@/features/auth/lib/session', () => ({ createSessionForVerifiedPassword: auth.createSession }));
vi.mock('@/features/auth/lib/auth', () => ({
  createUser: auth.createUser,
  createAndUpdateSession: auth.legacyCreate,
  hashPassword: async () => 'initial-hash',
  validatePasswordStrength: () => ({ isValid: true, errors: [] }),
  createSessionPayload: () => ({}),
  signSessionToken: () => 'signed-token',
  getSessionExpirationSeconds: () => 3600,
}));
vi.mock('@/shared/lib', () => ({
  validateEmail: () => {}, validateString: () => {},
  AppError: class extends Error {},
  ERROR_CODES: { VALIDATION_FIELD: 'validation', VALIDATION_PASSWORD: 'password', INTERNAL_ERROR: 'internal', CONFLICT_DUPLICATE: 'duplicate' },
  ERROR_MESSAGES: { validation: { statusCode: 400 }, password: { message: 'Invalid password' }, internal: { message: 'Internal error', statusCode: 500 }, duplicate: { statusCode: 409 } },
}));
import { POST } from '../../src/app/api/auth/signup/route';

const request = () => new NextRequest('http://localhost/api/auth/signup', {
  method: 'POST', body: JSON.stringify({ email: 'new@example.test', password: 'A strong password 123!' }),
});

describe('signup session and concurrent password reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.createUser.mockResolvedValue({ id: 'new-user' });
    auth.createSession.mockResolvedValue({ id: 'new-session' });
  });

  it('creates the session only if the initial password hash remains current', async () => {
    const response = await POST(request());
    expect(response.status).toBe(201);
    expect(auth.createSession).toHaveBeenCalledWith('new-user', 'initial-hash', 'signed-token', expect.any(Date));
    expect(auth.legacyCreate).not.toHaveBeenCalled();
    expect(response.cookies.get('session')?.value).toBe('signed-token');
  });

  it('does not issue a cookie when a reset changed the password before session creation', async () => {
    auth.createSession.mockResolvedValue(null);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(response.cookies.get('session')).toBeUndefined();
  });
});
