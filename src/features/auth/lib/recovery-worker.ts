import fs from 'node:fs';
import path from 'node:path';
import prisma from '@/shared/lib/prisma';
import { emailProvider } from '@/shared/lib/email/factory';
import { senderAddress, requiredSetting } from '@/shared/lib/email/providers/provider-utils';
import { buildPasswordResetUrl } from '@/shared/lib/email/reset-url';
import { hashResetToken } from '@/features/auth/lib/reset-token';
import { claimRecovery, cleanupExpiredRecoveryData, decryptJob, finishRecovery, heartbeatRecovery, RecoveryJobPayload } from '@/features/auth/lib/recovery-outbox';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
/** Check static setup before declaring the worker healthy. No keys are logged. */
export function checkRecoveryWorkerConfig(): void {
  const provider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (process.env.NODE_ENV === 'production' || (provider && provider !== 'mock')) {
    senderAddress();
    if (provider === 'resend') requiredSetting('RESEND_API_KEY');
    else if (provider === 'sendgrid') requiredSetting('SENDGRID_API_KEY');
    else if (provider === 'mailgun') { requiredSetting('MAILGUN_API_KEY'); requiredSetting('MAILGUN_DOMAIN'); }
    else throw new Error('Recovery provider unavailable');
  }
  buildPasswordResetUrl('a'.repeat(64));
  if (!process.env.RECOVERY_QUEUE_SECRET || Buffer.byteLength(process.env.RECOVERY_QUEUE_SECRET, 'utf8') < 32) throw new Error('Recovery queue key unavailable');
}
/** The same token is reused for a reclaimed job; existing grants remain valid. */
export async function deliverRecoveryJob(job: RecoveryJobPayload, claim: { id: string; leaseId: string }): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: job.email }, select: { id: true, email: true, firstName: true, isActive: true } });
  if (!user || !user.isActive) return;
  const tokenHash = hashResetToken(job.token);
  const grant = await prisma.$transaction(async tx => {
    const leases = await tx.$queryRaw<{ id: string; createdAt: Date }[]>`SELECT id, "createdAt" FROM "RecoveryOutbox" WHERE id = ${claim.id} AND status = 'processing' AND "leaseId" = ${claim.leaseId} AND "leaseUntil" > (clock_timestamp() AT TIME ZONE 'UTC') AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC') FOR UPDATE`;
    if (!leases.length) return null;
    const users = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${user.id} AND email = ${job.email} AND "isActive" = true AND "createdAt" <= (SELECT "createdAt" FROM "RecoveryOutbox" WHERE id = ${claim.id}) AND ("recoveryInvalidatedAt" IS NULL OR "recoveryInvalidatedAt" < (SELECT "createdAt" FROM "RecoveryOutbox" WHERE id = ${claim.id})) FOR UPDATE`;
    if (!users.length) return null;
    await tx.$executeRaw`DELETE FROM "RecoveryGrant" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')`;
    const rows = await tx.$queryRaw<{ userId: string; expiresAt: Date }[]>`
      INSERT INTO "RecoveryGrant" ("tokenHash", "userId", "expiresAt", "createdAt")
      VALUES (${tokenHash}, ${user.id}, (clock_timestamp() AT TIME ZONE 'UTC') + interval '30 minutes', (clock_timestamp() AT TIME ZONE 'UTC'))
      ON CONFLICT ("tokenHash") DO UPDATE SET "tokenHash" = EXCLUDED."tokenHash"
      RETURNING "userId", "expiresAt"`;
    return rows[0]?.userId === user.id ? rows[0] : null;
  });
  if (!grant) return;
  const resetLink = buildPasswordResetUrl(job.token);
  const expiryText = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'long' }).format(grant.expiresAt);
  const html = fs.readFileSync(path.join(process.cwd(), 'src/shared/lib/email/templates/passwordReset.html'), 'utf8');
  const text = fs.readFileSync(path.join(process.cwd(), 'src/shared/lib/email/templates/passwordReset.txt'), 'utf8');
  const htmlContent = html.replace(/{{resetLink}}/g, () => resetLink).replace(/{{expiresAt}}/g, () => expiryText).replace(/{{username}}/g, () => escapeHtml(user.firstName || 'there'));
  const textContent = text.replace(/{{resetLink}}/g, () => resetLink).replace(/{{expiresAt}}/g, () => expiryText).replace(/{{username}}/g, () => user.firstName || 'there');
  await emailProvider.sendPasswordReset({ to: user.email, subject: 'Reset Your Password', htmlContent, textContent, variables: { resetLink, expiresAt: expiryText, username: user.firstName || 'there' } });
}
/** Each invocation handles at most 100 jobs in groups of ten. */
export async function processRecoveryQueue(): Promise<{ processed: number; failed: number }> {
  await cleanupExpiredRecoveryData();
  checkRecoveryWorkerConfig();
  let processed = 0, failed = 0;
  for (let batch = 0; batch < 10; batch++) {
    const jobs = (await Promise.all(Array.from({ length: 10 }, () => claimRecovery()))).filter((job): job is NonNullable<typeof job> => job !== null);
    if (!jobs.length) break;
    await Promise.all(jobs.map(async job => {
      try { await deliverRecoveryJob(decryptJob(job.payload), job); await finishRecovery(job.id, job.leaseId); processed++; }
      catch { failed++; console.error('Recovery queue job failed'); }
    }));
  }
  if (failed === 0) await heartbeatRecovery();
  return { processed, failed };
}
