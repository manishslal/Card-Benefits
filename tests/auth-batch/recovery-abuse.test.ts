import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const m = vi.hoisted(() => ({ limit: vi.fn(), enqueue: vi.fn(), release: vi.fn(), find: vi.fn(), send: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ default: { user: { findUnique: m.find } } }));
vi.mock('@/shared/lib/email/factory', () => ({ emailProvider: { sendPasswordReset: m.send } }));
vi.mock('@/features/auth/lib/recovery-rate-limit', () => ({ allowPasswordRecovery: m.limit, releasePasswordRecovery: m.release }));
vi.mock('@/features/auth/lib/recovery-outbox', () => ({ enqueueRecovery: m.enqueue }));
import { POST } from '../../src/app/api/auth/forgot-password/route';
const request = (email = 'user@example.test') => new NextRequest('http://localhost/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
describe('password recovery admission', () => {
 beforeEach(() => { vi.clearAllMocks(); m.limit.mockResolvedValue('ticket-1'); m.release.mockResolvedValue(undefined); m.enqueue.mockResolvedValue(true); });
 it('queues both known and unknown addresses without looking up or emailing synchronously', async () => {
  const first = await POST(request('known@example.test')); const second = await POST(request('unknown@example.test'));
  expect(first.status).toBe(200); expect(await first.json()).toEqual(await second.json());
  expect(m.enqueue).toHaveBeenCalledTimes(2); expect(m.find).not.toHaveBeenCalled(); expect(m.send).not.toHaveBeenCalled();
 });
 it('does not queue throttled requests and returns generic success', async () => {
  m.limit.mockResolvedValue(false); const response = await POST(request()); expect(response.status).toBe(200); expect(m.enqueue).not.toHaveBeenCalled();
 });
 it('releases only its reservation after failed enqueue, so a retry can be admitted', async () => {
  m.enqueue.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect((await POST(request())).status).toBe(503); expect(m.release).toHaveBeenCalledWith('user@example.test', 'ticket-1');
  expect((await POST(request())).status).toBe(200); expect(m.enqueue).toHaveBeenCalledTimes(2);
 });
 it('fails closed when rate limiter or queue is unavailable', async () => {
  m.limit.mockRejectedValueOnce(new Error('private')); let response = await POST(request()); expect(response.status).toBe(503); expect(m.enqueue).not.toHaveBeenCalled();
  m.enqueue.mockResolvedValueOnce(false); response = await POST(request()); expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain('private');
 });
});
