import { NextRequest, NextResponse } from 'next/server';
import { readBoundedJson } from '@/features/auth/lib/bounded-json';
import { allowPasswordRecovery, releasePasswordRecovery } from '@/features/auth/lib/recovery-rate-limit';
import { enqueueRecovery } from '@/features/auth/lib/recovery-outbox';
import { validateEmail } from '@/lib/validators/email';

const generic = { success: true, message: 'If an account exists with this email, a password reset link will be sent.' };
const unavailable = { success: false, message: 'Password recovery is temporarily unavailable. Please try again later.' };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = await readBoundedJson(request);
  if (!parsed.ok) return NextResponse.json({ success: false, message: 'Invalid request' }, { status: parsed.status });
  const email = parsed.value.email;
  if (typeof email !== 'string' || email.length > 254 || !validateEmail(email)) {
    return NextResponse.json({ success: false, message: 'Please enter a valid email address' }, { status: 400 });
  }
  let reservation: string | null = null;
  try {
    reservation = await allowPasswordRecovery(email);
    if (!reservation) return NextResponse.json(generic);
    if (!(await enqueueRecovery(email))) {
      await releasePasswordRecovery(email, reservation);
      return NextResponse.json(unavailable, { status: 503 });
    }
    return NextResponse.json(generic);
  } catch {
    if (reservation) {
      try { await releasePasswordRecovery(email, reservation); } catch { console.error('Recovery reservation release failed'); }
    }
    console.error('Password recovery request failed');
    return NextResponse.json(unavailable, { status: 503 });
  }
}
