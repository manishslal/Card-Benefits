import { pathToFileURL } from 'node:url';

/** Run as a separate short-lived scheduled service; never log credentials. */
export async function dispatchRecovery(env = process.env, fetcher = fetch) {
  const secret = env.CRON_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Recovery dispatcher secret unavailable');
  let url;
  try { url = new URL(env.RECOVERY_WORKER_URL || ''); } catch { throw new Error('Recovery dispatcher URL unavailable'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/api/cron/process-recovery') throw new Error('Recovery dispatcher URL invalid');
  const response = await fetcher(url, {
    method: 'POST', headers: { Authorization: `Bearer ${secret}` },
    redirect: 'error', signal: AbortSignal.timeout(240_000),
  });
  if (!response.ok) throw new Error('Recovery dispatcher invocation failed');
  const body = await response.json();
  if (body.success !== true || body.failed !== 0) throw new Error('Recovery dispatcher reported failure');
  return { processed: body.processed };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  dispatchRecovery().then(result => console.log(`Recovery worker processed ${result.processed} jobs`)).catch(() => { console.error('Recovery dispatcher failed'); process.exitCode = 1; });
}
