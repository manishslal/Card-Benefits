'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Calendar, Check, ChevronDown, ChevronUp, Clock, RefreshCw } from 'lucide-react';
import Skeleton from '@/shared/components/ui/Skeleton';
import { formatCurrency } from '@/shared/lib/format-currency';
import { BenefitCalendar } from './BenefitCalendar';
import { BenefitHistoryTimeline } from './BenefitHistoryTimeline';
import { getDeadlineLabel, getTodaySections, type TodayBenefit, type TodaySections } from '../lib/todayBenefits';

export interface TodayViewProps {
  onMarkUsed: (benefitId: string) => void | boolean | Promise<void | boolean>;
  onNavigateToBenefit: (benefitId: string, cardId: string) => void;
  onViewAll?: () => void;
  /** Refresh the dashboard card data before offering actions from the Today API. */
  onRefreshData?: () => void | boolean | Promise<void | boolean>;
  /** Changes after a mutation outside Today, including Undo. */
  refreshKey?: number;
  /** Full benefit data lives in the dashboard; retain its special usage flows. */
  getBenefitAction?: (benefitId: string) => 'mark-used' | 'view-details';
}

const buttonClass = 'min-h-11 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-200 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] disabled:opacity-60 disabled:cursor-not-allowed';
const primaryClass = `${buttonClass} bg-[var(--color-primary-dark)] text-[var(--color-text-inverse)] hover:brightness-95 active:brightness-90`;
const secondaryClass = `${buttonClass} border border-[var(--color-border)] text-[var(--color-text)] hover:bg-[var(--color-bg-secondary)]`;

function CalendarSection() {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--color-border)]" aria-label="Benefit calendar">
      <button type="button" onClick={() => setExpanded(value => !value)}
        className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-sm font-medium text-[var(--color-text)] transition-colors duration-200 hover:bg-[var(--color-bg-secondary)] motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
        aria-expanded={expanded} aria-controls={panelId}>
        <span className="flex items-center gap-2"><Calendar size={18} aria-hidden="true" /> Calendar</span>
        {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      <div id={panelId} hidden={!expanded}>{expanded && <BenefitCalendar />}</div>
    </section>
  );
}

function BenefitRow({ benefit, actionable, busy, action, onMarkUsed, onNavigate, now }: {
  benefit: TodayBenefit; actionable: boolean; busy: boolean; action: 'mark-used' | 'view-details';
  onMarkUsed: (id: string) => void; onNavigate: (id: string, cardId: string) => void; now: Date;
}) {
  return (
    <li className="flex flex-col gap-4 py-5 first:pt-2 last:pb-1 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="break-words text-sm text-[var(--color-text-secondary)]">{benefit.cardName}</p>
        <button type="button" onClick={() => onNavigate(benefit.id, benefit.userCardId)}
          className="min-h-11 w-full break-words text-left text-base font-semibold text-[var(--color-text)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
          style={{ justifyContent: 'flex-start' }}
          aria-label={`View ${benefit.name} on ${benefit.cardName}`}>
          {benefit.name}
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {benefit.stickerValue > 0 && <span className="font-semibold tabular-nums text-[var(--color-text)]">{formatCurrency(benefit.stickerValue)} benefit value</span>}
          {actionable ? (
            <span className="inline-flex items-start gap-1.5 text-[var(--color-text-secondary)]">
              <Clock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{getDeadlineLabel(benefit.periodEnd, now)}</span>
            </span>
          ) : <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)]"><Check size={15} aria-hidden="true" />Used this period</span>}
        </div>
      </div>
      {actionable && <button type="button" disabled={busy} aria-busy={busy}
        onClick={() => action === 'mark-used' ? onMarkUsed(benefit.id) : onNavigate(benefit.id, benefit.userCardId)}
        className={`${action === 'mark-used' ? primaryClass : secondaryClass} shrink-0 self-start sm:self-center`}
        aria-label={`${action === 'mark-used' ? 'Mark used' : 'View details'}: ${benefit.name} on ${benefit.cardName}`}>
        {busy ? 'Saving…' : action === 'mark-used' ? 'Mark used' : 'View details'}
      </button>}
    </li>
  );
}

export function TodayView({ onMarkUsed, onNavigateToBenefit, onViewAll, onRefreshData, refreshKey = 0, getBenefitAction }: TodayViewProps) {
  const [sections, setSections] = useState<TodaySections | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingUsed, setMarkingUsed] = useState<Set<string>>(new Set());
  const pending = useRef(new Set<string>());
  const requestNumber = useRef(0);
  const refreshData = useRef(onRefreshData);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => { refreshData.current = onRefreshData; }, [onRefreshData]);

  const fetchTodayActions = useCallback(async () => {
    const request = ++requestNumber.current;
    setLoading(true);
    setLoadError(false);
    try {
      const refreshed = await refreshData.current?.();
      if (refreshed === false) throw new Error('Unable to refresh card data');
      if (request !== requestNumber.current) return;
      const response = await fetch('/api/benefits/today-actions', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to load benefits');
      const data = await response.json();
      if (!data.success || !data.sections || !['urgent', 'availableThisMonth', 'upcomingResets', 'recentlyUsed'].every(key => Array.isArray(data.sections[key]))) throw new Error('Unable to load benefits');
      if (request === requestNumber.current) {
        setSections(data.sections);
        setNow(new Date());
      }
    } catch {
      if (request === requestNumber.current) setLoadError(true);
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTodayActions();
    return () => { requestNumber.current += 1; };
  }, [fetchTodayActions, refreshKey]);

  // Returning to the tab refreshes stale deadlines and server state.
  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible') void fetchTodayActions(); };
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, [fetchTodayActions]);

  // Invalidate dates locally at expiration and midnight, without network polling.
  // A minute ceiling also catches a device clock adjustment while Today stays open.
  useEffect(() => {
    const currentTime = Date.now();
    const midnight = new Date(currentTime);
    midnight.setHours(24, 0, 0, 0);
    const deadlines = sections
      ? [...sections.urgent, ...sections.availableThisMonth, ...sections.upcomingResets]
        .flatMap(benefit => benefit.periodEnd ? [Date.parse(benefit.periodEnd)] : [])
        .filter(deadline => Number.isFinite(deadline) && deadline > now.getTime())
      : [];
    const nextUpdate = Math.min(currentTime + 60000, midnight.getTime(), ...deadlines);
    const timeout = window.setTimeout(() => setNow(new Date()), Math.max(1, nextUpdate - currentTime));
    return () => window.clearTimeout(timeout);
  }, [sections, now]);

  const handleMarkUsed = async (id: string) => {
    if (pending.current.has(id)) return;
    pending.current.add(id);
    setMarkingUsed(new Set(pending.current));
    setActionError(null);
    try {
      const saved = await onMarkUsed(id);
      if (saved === false) {
        setActionError('This benefit could not be marked used. Please try again.');
        return;
      }
      await fetchTodayActions();
    } catch {
      setActionError('This benefit could not be marked used. Please try again.');
    } finally {
      pending.current.delete(id);
      setMarkingUsed(new Set(pending.current));
    }
  };

  if (loading && !sections) return <div className="mt-4 space-y-4" role="status" aria-label="Loading benefits"><Skeleton variant="rectangular" width="100%" height={160} /><Skeleton variant="rectangular" width="100%" height={160} /></div>;

  // Hide stale action buttons on a failed refresh, including after a successful mutation.
  if (loadError) return (
    <div className="mt-4 space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-6">
      <p className="flex items-center gap-2 font-medium text-[var(--color-text)]" role="alert"><AlertCircle size={20} aria-hidden="true" />Unable to load your latest benefits</p>
      <p className="text-sm text-[var(--color-text-secondary)]">Refresh to see which benefits are available.</p>
      <button type="button" onClick={() => void fetchTodayActions()} disabled={loading} className={primaryClass}><RefreshCw size={16} aria-hidden="true" />{loading ? 'Refreshing…' : 'Try again'}</button>
    </div>
  );

  const current = sections ? getTodaySections(sections, now) : null;
  const groups = [
    { key: 'urgent' as const, title: 'Expiring soon', description: 'Across your cards, nearest deadline first. These benefits expire within 7 days.', actionable: true },
    { key: 'availableThisMonth' as const, title: 'More to use this month', description: 'Benefits with later deadlines this month.', actionable: true },
  ];

  return (
    <div className="mt-4 space-y-8" aria-busy={loading}>
      {actionError && <p role="alert" className="flex items-start gap-2 rounded-lg border border-[var(--color-border)] p-4 text-sm text-[var(--color-text)]"><AlertCircle size={18} className="shrink-0" aria-hidden="true" />{actionError}</p>}
      {groups.map(group => {
        const items = current?.[group.key] ?? [];
        if (!items.length && group.key !== 'urgent') return null;
        return <section key={group.key} aria-label={group.title}>
          <div className="mb-4 space-y-1">
            <h2 className="text-xl font-semibold text-[var(--color-text)]">{group.title}{items.length > 0 && <span className="ml-2 text-sm font-normal tabular-nums text-[var(--color-text-secondary)]">({items.length})</span>}</h2>
            <p className="max-w-prose text-sm text-[var(--color-text-secondary)]">{group.description}</p>
          </div>
          {items.length ? <ul className="divide-y divide-[var(--color-border)]">
            {items.map(benefit => <BenefitRow key={benefit.id} benefit={benefit} actionable busy={loading || markingUsed.has(benefit.id)} action={getBenefitAction?.(benefit.id) ?? 'view-details'} onMarkUsed={handleMarkUsed} onNavigate={onNavigateToBenefit} now={now} />)}
          </ul> : <div className="space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-5">
            <p className="font-medium text-[var(--color-text)]">No benefits expiring in the next 7 days</p>
            <p className="max-w-prose text-sm text-[var(--color-text-secondary)]">{current?.availableThisMonth.length ? 'You can still use the benefits below, or explore all your benefits in My Cards.' : 'Other benefits may still be available. Check My Cards for benefits with later deadlines or no expiration date.'}</p>
            {onViewAll && <button type="button" onClick={onViewAll} className={secondaryClass}>View My Cards <ArrowRight size={16} aria-hidden="true" /></button>}
          </div>}
        </section>;
      })}
      {Boolean(current?.recentlyUsed.length) && <section aria-label="Recently used"><h2 className="mb-3 text-lg font-semibold text-[var(--color-text)]">Recently used</h2><ul className="divide-y divide-[var(--color-border)]">{current!.recentlyUsed.map(benefit => <BenefitRow key={benefit.id} benefit={benefit} actionable={false} busy={false} action="view-details" onMarkUsed={handleMarkUsed} onNavigate={onNavigateToBenefit} now={now} />)}</ul></section>}
      {Boolean(current?.upcomingResets.length) && <details className="rounded-xl border border-[var(--color-border)] p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium text-[var(--color-text)]">Used benefits ending this month ({current!.upcomingResets.length})</summary><p className="mb-3 text-sm text-[var(--color-text-secondary)]">These periods are ending. Each benefit’s reset schedule determines when it becomes available again.</p><ul className="divide-y divide-[var(--color-border)]">{current!.upcomingResets.map(benefit => <li key={benefit.id} className="py-3"><button type="button" onClick={() => onNavigateToBenefit(benefit.id, benefit.userCardId)} className="min-h-11 text-left text-sm text-[var(--color-text)] hover:underline" style={{ justifyContent: 'flex-start' }}>{benefit.name} · {benefit.cardName}</button><p className="text-sm text-[var(--color-text-secondary)]">{getDeadlineLabel(benefit.periodEnd, now).replace('Expires', 'Period ends')}</p></li>)}</ul></details>}
      <CalendarSection />
      <details className="rounded-xl border border-[var(--color-border)] p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium text-[var(--color-text)]">Recent history</summary><p className="mb-3 text-sm text-[var(--color-text-secondary)]">Last expired benefit periods</p><BenefitHistoryTimeline compact limit={5} /></details>
    </div>
  );
}

export default TodayView;
