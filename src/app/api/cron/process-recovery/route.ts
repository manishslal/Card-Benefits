import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { processRecoveryQueue } from '@/features/auth/lib/recovery-worker';

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get('authorization') || '');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const result = await processRecoveryQueue();
    if (result.failed) return NextResponse.json({ error: 'Recovery processing failed', ...result }, { status: 503 });
    return NextResponse.json({ success: true, ...result });
  } catch {
    console.error('Recovery worker unavailable');
    return NextResponse.json({ error: 'Unavailable' }, { status: 503 });
  }
}
