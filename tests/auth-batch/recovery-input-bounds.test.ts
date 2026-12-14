import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ limit: vi.fn(), find: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ default: { user: { findUnique: mocks.find } } }));
vi.mock('@/shared/lib/email/factory', () => ({ emailProvider: { sendPasswordReset: vi.fn() } }));
vi.mock('@/features/auth/lib/recovery-rate-limit', () => ({ allowPasswordRecovery: mocks.limit }));
import { POST as forgot } from '../../src/app/api/auth/forgot-password/route';
import { POST as reset } from '../../src/app/api/auth/reset-password/route';

const make = (body: string, headers?: Record<string, string>) => new NextRequest('http://localhost/api/auth/recovery', { method: 'POST', body, headers });
describe('recovery request bounds', () => {
  it.each([forgot, reset])('rejects an oversized streamed request even with a spoofed small length', async handler => {
    const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('a'.repeat(5000))); c.enqueue(new TextEncoder().encode('b'.repeat(5000))); c.close(); } });
    const request = new NextRequest('http://localhost/api/auth/recovery', { method: 'POST', body: stream, headers: { 'content-length': '1' }, duplex: 'half' } as RequestInit);
    expect((await handler(request)).status).toBe(413);
  });
  it.each([forgot, reset])('rejects malformed JSON with a client error', async handler => { expect((await handler(make('{'))).status).toBe(400); });
  it('rejects excessive email before calling limiter or database', async () => {
    vi.clearAllMocks();
    expect((await forgot(make(JSON.stringify({ email: 'a'.repeat(400) + '@example.com' })))).status).toBe(400);
    expect(mocks.limit).not.toHaveBeenCalled(); expect(mocks.find).not.toHaveBeenCalled();
  });
  it.each(['bad-token', 'a'.repeat(65), 'g'.repeat(64)])('rejects invalid reset token format before lookup', async token => {
    vi.clearAllMocks(); expect((await reset(make(JSON.stringify({ token, password: 'NewPass123!' })))).status).toBe(400); expect(mocks.find).not.toHaveBeenCalled();
  });
  it('rejects excessive password before database lookup', async () => {
    vi.clearAllMocks(); expect((await reset(make(JSON.stringify({ token: 'a'.repeat(64), password: 'A'.repeat(300) + 'a1!' })))).status).toBe(400); expect(mocks.find).not.toHaveBeenCalled();
  });
});
