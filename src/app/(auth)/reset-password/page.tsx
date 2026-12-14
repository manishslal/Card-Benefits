'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';

// The router may remount after URL replacement. The token stays only in this
// document's JavaScript memory; the history entry contains an opaque key only.
let pendingReset: { key: string; value: string } | null = null;

/** Preserve Next's router history state while removing its cached URL token. */
function scrubHistoryState(value: unknown, token: string, seen = new WeakMap<object, unknown>()): unknown {
  if (typeof value === 'string') return token ? value.split(token).join('') : value;
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const entry of value) copy.push(scrubHistoryState(entry, token, seen));
    return copy;
  }
  const copy: Record<string, unknown> = {};
  seen.set(value, copy);
  for (const [key, entry] of Object.entries(value)) copy[key] = scrubHistoryState(entry, token, seen);
  return copy;
}

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const tokenRead = useRef(false);

  useEffect(() => {
    if (tokenRead.current) return;
    tokenRead.current = true;
    const current = new URL(window.location.href);
    const incoming = current.searchParams.get('token') || '';
    const historyKey = window.history.state?.cardTrackResetKey;
    const value = incoming || (pendingReset && pendingReset.key === historyKey ? pendingReset.value : '');
    if (incoming) pendingReset = { key: crypto.randomUUID(), value: incoming };
    current.searchParams.delete('token');
    // Use the native method to avoid a router navigation that remounts this
    // page and loses the token before the user submits the form.
    const routerState = scrubHistoryState(window.history.state, value) as Record<string, unknown> | null;
    History.prototype.replaceState.call(window.history, { ...routerState, cardTrackResetKey: pendingReset?.key }, '', `${current.pathname}${current.search}${current.hash}`);
    setToken(value);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    if (!token) { setMessage('This reset link is missing or invalid. Request a new link.'); return; }
    if (password !== confirmation) { setMessage('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.message || 'Unable to reset your password.'); return; }
      pendingReset = null;
      setPassword(''); setConfirmation(''); setToken(''); setDone(true);
    } catch {
      setMessage('Unable to reset your password. Please try again.');
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-[var(--color-bg)] px-4 py-12 text-[var(--color-text)]">
      <meta name="referrer" content="no-referrer" />
      <div className="mx-auto max-w-md rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-6 shadow-sm">
        <Link href="/" className="font-semibold text-[var(--color-primary)]">CardTrack</Link>
        <h1 className="mt-6 text-2xl font-semibold">Reset your password</h1>
        {done ? <div role="status" className="mt-5 space-y-4"><p>Your password has been reset. Please sign in.</p><Link className="underline" href="/login">Go to sign in</Link></div> :
          <form onSubmit={submit} className="mt-5 space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.</p>
            {message && <p role="alert" className="text-sm text-[var(--color-error)]">{message}</p>}
            {token === '' && <p role="alert" className="text-sm">This link is missing or has already been used. <Link href="/forgot-password" className="underline">Request a new link</Link>.</p>}
            <label className="block text-sm font-medium" htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} className="min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3" />
            <label className="block text-sm font-medium" htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} value={confirmation} onChange={e => setConfirmation(e.target.value)} className="min-h-11 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-bg)] px-3" />
            <button type="submit" disabled={busy || !token} className="min-h-11 w-full rounded-md bg-[var(--color-primary-dark)] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Resetting…' : 'Reset password'}</button>
          </form>}
      </div>
    </main>
  );
}
