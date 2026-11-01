'use client';

import React, { useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Badge from '@/shared/components/ui/Badge';
import {
  extractMultiplierFromName,
  isMultiplierBenefit,
  formatSpendCents,
} from '@/features/benefits/lib/multiplier-benefits';
import {
  Plane, Tag, Utensils, DollarSign, Zap, CheckCircle2,
  Shield, Music, Tv, Star, Armchair, Hotel, Heart, Car, Landmark,
  Pencil,
} from 'lucide-react';
import { SwipeToBenefitUsed } from '@/components/SwipeToBenefitUsed';
import { getPeriodDisplayInfo } from '@/lib/benefit-period-display';
import { getBenefitAvailability } from '@/lib/benefit-availability';
import type { PeriodDisplayInfo } from '@/lib/benefit-period-display';
import { ProgressBar } from '@/shared/components/ui/ProgressBar';
import { groupBenefitsByCategory } from '@/lib/benefit-categories';
import { BenefitCategoryHeader } from '../BenefitCategoryHeader';
import { LoungeBenefitCard } from '../LoungeBenefitCard';

interface Benefit {
  id: string;
  name: string;
  description?: string;
  status: 'active' | 'expiring' | 'expired' | 'pending';
  expirationDate?: Date | string;
  value?: number;
  usage?: number | null; // 0-100 percentage, null = unlimited/multiplier benefit
  unlimitedUseCount?: number | null;
  multiplierSpendCentsTotal?: number | null;
  multiplierPointsTotal?: number | null;
  type?: string; // travel, shopping, dining, cashback, other
  // Period-based fields (present when benefit engine is enabled)
  periodStart?: string | null;
  periodEnd?: string | null;
  periodStatus?: string | null;
  // Enhanced period UI fields
  resetCadence?: string;
  claimingCadence?: string | null;
  isUsed?: boolean;
  claimedAt?: Date | string | null;
  masterBenefitId?: string | null;
}

interface BenefitsGridProps {
  benefits: Benefit[];
  cardId?: string;
  onEdit?: (benefitId: string) => void;
  onMarkUsed?: (benefitId: string) => void;
  onAdjustUnlimitedUsage?: (benefitId: string, direction: 1 | -1) => void;
  onOpenMultiplierEntry?: (benefitId: string) => void;
  unlimitedUsageLoadingIds?: Set<string>;
  loading?: boolean;
  emptyMessage?: string;
  gridColumns?: 'auto' | 2 | 3 | 4;
  celebratingIds?: Set<string>;
}

// ---------------------------------------------------------------------------
/** Cadence sort priority — lower number = shown first */
const CADENCE_ORDER: Record<string, number> = {
  MONTHLY: 0,
  QUARTERLY: 1,
  SEMI_ANNUAL: 2,
  ANNUAL: 3,
  ONE_TIME: 4,
};

function getCadencePriority(benefit: { resetCadence?: string; claimingCadence?: string | null }): number {
  const cadence = (benefit.claimingCadence || benefit.resetCadence || '').toUpperCase();
  return CADENCE_ORDER[cadence] ?? 5;
}

// ---------------------------------------------------------------------------
// Helper: Cadence info text for benefit cards (Sprint 11b)
// Returns a short human-readable description of the benefit's reset frequency.
// Checks specific benefit name overrides first, then falls back to generic text.
// ---------------------------------------------------------------------------
function getCadenceInfoText(
  name: string,
  resetCadence?: string,
  claimingCadence?: string | null
): string {
  const nameLower = name.toLowerCase();

  // ── Specific benefit name overrides ──
  if (/global entry|tsa precheck/i.test(nameLower)) return 'Once every 4.5 years';
  if (/\bclear\b.*credit|\bclear\+/i.test(nameLower)) return 'Once per year';
  if (/free night award/i.test(nameLower)) return 'Once per cardmember year';
  if (/centurion lounge/i.test(nameLower)) return 'Unlimited access';
  if (/priority pass/i.test(nameLower)) return 'Unlimited access';
  if (/fine hotels\s*&\s*resorts/i.test(nameLower)) return 'Use anytime';

  // ── Generic cadence-based fallback ──
  const cadence = (claimingCadence || resetCadence || '').toUpperCase();
  switch (cadence) {
    case 'MONTHLY':
      return 'Resets monthly';
    case 'QUARTERLY':
      return 'Resets quarterly';
    case 'SEMI_ANNUAL':
      return 'Resets every 6 months';
    case 'ANNUAL':
      return 'Resets annually';
    case 'ONE_TIME':
      return 'One-time benefit';
    case 'FLEXIBLE_ANNUAL':
      return 'Use anytime this year';
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Helper: Left border color — based on period urgency (Item 1)
// ---------------------------------------------------------------------------
function getLeftBorderColor(urgency?: 'urgent' | 'normal' | 'done'): string {
  switch (urgency) {
    case 'urgent':
      return 'var(--color-warning)';
    case 'done':
      return 'var(--color-success)';
    default:
      return 'var(--color-border)';
  }
}

// ---------------------------------------------------------------------------
// Helper: Extract abbreviated month from periodStart for button label
// ---------------------------------------------------------------------------
function getPeriodMonth(periodStart?: string | null): string {
  if (!periodStart) return '';
  return new Date(periodStart).toLocaleDateString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

// ---------------------------------------------------------------------------
// Helper: Period progress text (Phase 2)
// "Period 4 of 12" for MONTHLY, "Q2 of 4" for QUARTERLY, etc.
// ---------------------------------------------------------------------------
function getPeriodProgress(
  periodStart?: string | null,
  resetCadence?: string,
  claimingCadence?: string | null
): string {
  if (!periodStart) return '';
  const cadence = (claimingCadence || resetCadence || '').toUpperCase();
  const month = new Date(periodStart).getUTCMonth() + 1; // 1-indexed

  switch (cadence) {
    case 'MONTHLY':
      return `Period ${month} of 12`;
    case 'QUARTERLY': {
      const quarter = Math.ceil(month / 3);
      return `Q${quarter} of 4`;
    }
    case 'SEMI_ANNUAL': {
      const half = month <= 6 ? 1 : 2;
      return `H${half} of 2`;
    }
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Helper: Progress ring stroke color by percentage
// green >75%, blue >50%, amber ≤50%
// ---------------------------------------------------------------------------
function getProgressRingColor(isUsed?: boolean): string {
  if (isUsed) return 'var(--color-success)';
  return 'var(--color-primary)';
}

// ---------------------------------------------------------------------------
// Sub-component: SVG Circular Progress Ring
// 40px diameter, stroke-dasharray/offset for percentage, center text
// ---------------------------------------------------------------------------
function ProgressRing({
  usage,
  isUsed,
}: {
  usage?: number | null;
  isUsed?: boolean;
}) {
  const size = 40;
  const strokeWidth = 3;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  // No usage data and not used — don't render
  if (usage === undefined && !isUsed) return null;

  // Infinity mode — unlimited/multiplier benefits
  if (usage === null) {
    // M-1 fix: Dynamic color — green when used, accent when unused
    const infinityColor = isUsed
      ? 'var(--color-success)'
      : 'var(--color-accent, var(--color-primary))';
    return (
      <div
        className="relative flex-shrink-0"
        style={{ width: size, height: size }}
        role="img"
        aria-label="Unlimited benefit"
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ transform: 'rotate(-90deg)' }}
        >
          {/* Full ring background (faded) */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={infinityColor}
            strokeWidth={strokeWidth}
            opacity={0.3}
          />
          {/* Full ring foreground */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={infinityColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={0}
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center leading-none"
          style={{
            fontSize: '14px',
            fontWeight: 700,
            color: infinityColor,
          }}
          aria-hidden="true"
        >
          ∞
        </span>
      </div>
    );
  }

  const pct = Math.min(Math.max(usage ?? 0, 0), 100);
  const offset = circumference - (pct / 100) * circumference;
  const ringColor = getProgressRingColor(isUsed);

  return (
    <div
      className="relative flex-shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${pct}% used`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="progress-ring-svg"
        style={{ transform: 'rotate(-90deg)' }}
        {...(pct >= 100 ? { 'data-ring-complete': '' } as Record<string, string> : {})}
      >
        {/* Background track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={strokeWidth}
        />
        {/* Progress arc */}
        {pct > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="progress-ring-circle animate-ring-fill"
          style={{
            '--ring-circumference': circumference,
            '--ring-offset': offset,
          } as React.CSSProperties}
        />
        )}
      </svg>
      {/* Center percentage */}
      <span
        className="absolute inset-0 flex items-center justify-center font-mono tabular-nums leading-none"
        style={{
          fontSize: '10px',
          fontWeight: 600,
          color: 'var(--color-text)',
        }}
        aria-hidden="true"
      >
        {pct}%
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helper: Infer a UI category from the DB benefit type AND the benefit name
// DB types: StatementCredit, TravelPerk, Insurance, Rewards, UsagePerk, Other
// ---------------------------------------------------------------------------
function inferBenefitCategory(type?: string, name?: string): string {
  const nameLower = (name || '').toLowerCase();
  const typeLower = (type || '').toLowerCase();

  // Points/multiplier earning benefits — check BEFORE category keywords
  if (/\d+x\s*(point|mile|cash\s*back|reward)/i.test(name || '')) return 'points';
  if (/welcome\s*bonus|sign.?up\s*bonus|intro.*bonus/i.test(nameLower)) return 'points';

  // Name-based inference (most specific)
  if (/uber|lyft|ride|via\b|\btransit\b/.test(nameLower)) return 'rideshare';
  if (/dining|restaurant|resy|grubhub|dunkin|food|doordash|seamless|postmates|caviar|chownow|instacart/.test(nameLower)) return 'dining';
  if (/hotel|hilton|hyatt|marriott|bonvoy|ihg/.test(nameLower)) return 'hotel';
  if (/lounge|priority pass|centurion/.test(nameLower)) return 'lounge';
  if (/travel|flight|airline|tsa|precheck|global entry|amtrak|hertz|avis|national\s*car|rental\s*car|seat\s*upgrade/.test(nameLower)) return 'travel';
  if (/entertain|spotify|audible|disney|hulu|peacock|sirius|youtube|apple\s*music|tidal|deezer/.test(nameLower)) return 'entertainment';
  if (/stream|netflix|hbo|paramount|apple\s*tv|crunchyroll|discovery\+|espn\+|\bmax\b/.test(nameLower)) return 'streaming';
  if (/shop|saks|nordstrom|walmart|dell|best buy|lululemon|athleta|gap\b|home\s*depot|rei\b|target|amazon/.test(nameLower)) return 'shopping';
  if (/fitness|gym|equinox|wellness|peloton|oura|whoop|apple\s*fitness|classpass|soulcycle|barry|beachbody/.test(nameLower)) return 'wellness';
  if (/insur|protect|luggage|cancel|delay|medical|dental/.test(nameLower)) return 'insurance';
  if (/point|reward|bonus|earn|multiplier|\dx\b/.test(nameLower)) return 'points';
  if (/cash\s*back|statement\s*credit|annual\s+credit|monthly\s+credit/.test(nameLower)) return 'cashback';
  if (/\bapr\b|0%\s*intro|financing|banking|fdic|\bapy\b/.test(nameLower)) return 'banking';
  if (/clear|bag|board|companion|free night/.test(nameLower)) return 'travel';

  // Type-based fallback
  if (typeLower === 'travelperk') return 'travel';
  if (typeLower === 'insurance') return 'insurance';
  if (typeLower === 'rewards') return 'points';
  if (typeLower === 'statementcredit') return 'cashback';
  if (typeLower === 'usageperk') return 'points';

  return 'default';
}

/**
 * BenefitsGrid Component - Grid View of Benefits
 *
 * Sprint 4 Redesign — polished, professional, visually clean.
 *
 * Design principles:
 * - **MAX 2 color signals**: thin urgency border + status badge only
 * - **Circular progress ring**: SVG ring replaces flat progress bar
 * - **Uniform card heights**: min-h, flex layout, actions pinned to bottom
 * - **Clear info hierarchy**: name → value → description/meta → actions
 * - **Neutral period banner**: no per-status color variation
 *
 * Layout:
 * - Mobile (320 px): 1 column
 * - Tablet (768 px): 2 columns
 * - Desktop (1440 px): 3 columns (default)
 */
const BenefitsGrid = React.forwardRef<HTMLDivElement, BenefitsGridProps>(
  (
    {
      benefits,
      cardId,
      onEdit,
      onMarkUsed,
      onAdjustUnlimitedUsage,
      onOpenMultiplierEntry,
      unlimitedUsageLoadingIds,
      loading = false,
      emptyMessage = 'No benefits found',
      gridColumns = 3,
      celebratingIds,
    },
    ref
  ) => {
    const router = useRouter();

    // ── Category collapse state ──
    const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>(() => {
      // Initialize from localStorage if available
      const initial: Record<string, boolean> = {};
      if (typeof window !== 'undefined' && cardId) {
        try {
          const stored = localStorage.getItem(`benefit_category_collapsed_${cardId}`);
          if (stored) Object.assign(initial, JSON.parse(stored));
        } catch { /* ignore */ }
      }
      return initial;
    });

    const toggleCategory = useCallback((catType: string) => {
      setCollapsedCategories((prev) => {
        const next = { ...prev, [catType]: !prev[catType] };
        if (typeof window !== 'undefined' && cardId) {
          try {
            localStorage.setItem(`benefit_category_collapsed_${cardId}`, JSON.stringify(next));
          } catch { /* ignore */ }
        }
        return next;
      });
    }, [cardId]);

    // Pre-compute period display info per benefit (must be before sort)
    const periodInfoMap = useMemo(() => {
      const map = new Map<string, PeriodDisplayInfo>();
      for (const b of benefits) {
        const info = getPeriodDisplayInfo({
          isUsed: !!b.isUsed,
          claimedAt: b.claimedAt ?? null,
          periodStart: b.periodStart ?? null,
          periodEnd: b.periodEnd ?? null,
          resetCadence: b.resetCadence || '',
          claimingCadence: b.claimingCadence ?? null,
          stickerValue: b.value ?? 0,
        });
        const availability = getBenefitAvailability(b);
        if (availability !== 'available') {
          info.label = availability === 'ended'
            ? (b.isUsed ? 'Used · Period ended' : 'Period ended')
            : availability === 'upcoming' ? 'Available when this period starts' : 'Not available';
          info.urgency = b.isUsed ? 'done' : 'normal';
        }
        map.set(b.id, info);
      }
      return map;
    }, [benefits]);

    // Sort by urgency tier: urgent → normal → done, with sub-sorting within each
    const sortedBenefits = useMemo(() => {
      return [...benefits].sort((a, b) => {
        const aInfo = periodInfoMap.get(a.id);
        const bInfo = periodInfoMap.get(b.id);
        const aUrgency = aInfo?.urgency ?? 'normal';
        const bUrgency = bInfo?.urgency ?? 'normal';

        const tierOrder = { urgent: 0, normal: 1, done: 2 } as const;
        const aTier = tierOrder[aUrgency] ?? 1;
        const bTier = tierOrder[bUrgency] ?? 1;

        if (aTier !== bTier) return aTier - bTier;

        // Within urgent: sort by days remaining ascending (most urgent first)
        if (aUrgency === 'urgent') {
          const aDays = aInfo?.remainingDays ?? 7;
          const bDays = bInfo?.remainingDays ?? 7;
          if (aDays !== bDays) return aDays - bDays;
        }

        // Within normal: sort by value descending (highest value first)
        if (aUrgency === 'normal') {
          const aVal = a.value ?? 0;
          const bVal = b.value ?? 0;
          if (aVal !== bVal) return bVal - aVal;
        }

        // Within done: sort by claimedAt descending (most recently used first)
        if (aUrgency === 'done' && a.claimedAt && b.claimedAt) {
          const aTime = new Date(a.claimedAt).getTime();
          const bTime = new Date(b.claimedAt).getTime();
          if (aTime !== bTime) return bTime - aTime;
        }

        // Fallback: cadence priority
        const cadenceA = getCadencePriority(a);
        const cadenceB = getCadencePriority(b);
        return cadenceA - cadenceB;
      });
    }, [benefits, periodInfoMap]);

    // ── Category grouping (primary axis) ──
    const categoryGroups = useMemo(() => {
      return groupBenefitsByCategory(sortedBenefits, (b) =>
        inferBenefitCategory(b.type, b.name)
      );
    }, [sortedBenefits]);

    // Pre-compute animation indices across all groups
    const cardAnimationIndices = useMemo(() => {
      const indices = new Map<string, number>();
      let idx = 0;
      for (const group of categoryGroups) {
        for (const b of group.benefits) {
          indices.set(b.id, idx++);
        }
      }
      return indices;
    }, [categoryGroups]);

    // Benefit type icons — uses inferred category from DB type + benefit name
    const getBenefitTypeIcon = (type?: string, name?: string) => {
      const category = inferBenefitCategory(type, name);
      const iconProps = { size: 16, className: 'flex-shrink-0' };
      switch (category) {
        case 'travel':
          return <Plane {...iconProps} aria-hidden="true" />;
        case 'shopping':
          return <Tag {...iconProps} aria-hidden="true" />;
        case 'dining':
          return <Utensils {...iconProps} aria-hidden="true" />;
        case 'cashback':
          return <DollarSign {...iconProps} aria-hidden="true" />;
        case 'insurance':
          return <Shield {...iconProps} aria-hidden="true" />;
        case 'entertainment':
          return <Music {...iconProps} aria-hidden="true" />;
        case 'streaming':
          return <Tv {...iconProps} aria-hidden="true" />;
        case 'points':
          return <Star {...iconProps} aria-hidden="true" />;
        case 'lounge':
        case 'airport':
          return <Armchair {...iconProps} aria-hidden="true" />;
        case 'hotel':
          return <Hotel {...iconProps} aria-hidden="true" />;
        case 'wellness':
        case 'fitness':
          return <Heart {...iconProps} aria-hidden="true" />;
        case 'transportation':
        case 'rideshare':
          return <Car {...iconProps} aria-hidden="true" />;
        case 'banking':
          return <Landmark {...iconProps} aria-hidden="true" />;
        default:
          return <Zap {...iconProps} aria-hidden="true" />;
      }
    };

    const getStatusBadge = (benefit: Benefit) => {
      const availability = getBenefitAvailability(benefit);
      const variant = availability === 'ended' ? 'neutral'
        : availability !== 'available' ? 'info'
        : benefit.isUsed ? 'info' : benefit.status === 'expiring' ? 'warning' : 'success';
      const label = availability === 'ended' ? 'Period ended'
        : availability === 'upcoming' ? 'Upcoming'
        : availability === 'unavailable' ? 'Not available'
        : benefit.isUsed ? 'Used' : benefit.status === 'expiring' ? 'Expiring soon' : 'Available';
      return <Badge variant={variant} size="sm" className="shrink-0">{label}</Badge>;
    };

    const formatDate = (date?: Date | string) => {
      if (!date) return 'No exp.';
      const d = new Date(date);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
    };

    const getGridColsClass = () => {
      if (gridColumns === 'auto') return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
      if (gridColumns === 2) return 'grid-cols-1 md:grid-cols-2';
      if (gridColumns === 3) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
      if (gridColumns === 4) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4';
      return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
    };

    // ------------------------------------------------------------------
    // Shared card body renderer — used by both inline rendering and the
    // UsedBenefitsAccordion's renderCard prop to avoid JSX duplication.
    // ------------------------------------------------------------------
    const renderCardBody = (benefit: Benefit) => {
      const periodMonth = getPeriodMonth(benefit.periodStart);
      const progressText = getPeriodProgress(
        benefit.periodStart,
        benefit.resetCadence,
        benefit.claimingCadence
      );
      const isUsed = benefit.isUsed === true;
      const cadenceText = getCadenceInfoText(benefit.name, benefit.resetCadence, benefit.claimingCadence);

      return (
        <div
          className="p-4 flex-1 flex flex-col gap-2"
          style={{
            backgroundColor: isUsed ? 'var(--color-bg-secondary)' : undefined,
            transition: 'background-color 0.2s ease',
          }}
        >
          {/* ── Row 1: Header — Icon + Name + Badge ── */}
          <div className="flex flex-wrap justify-between items-start gap-2 mb-1.5">
            <div className="flex items-start gap-2 flex-1 min-w-0">
              <div
                className="flex-shrink-0"
                style={{
                  color: 'var(--color-primary)',
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: 'var(--color-bg-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {getBenefitTypeIcon(benefit.type, benefit.name)}
              </div>
              <p
                className="flex-1 font-semibold break-words min-w-0"
                style={{
                  fontSize: 'var(--text-body-sm)',
                  color: 'var(--color-text)',
                }}
                title={benefit.name}
              >
                {benefit.name}
              </p>
            </div>
            {getStatusBadge(benefit)}
          </div>

          {/* ── Row 2: Value · Cadence + Progress Ring (merged, Sprint 28B) ── */}
          {(() => {
            const multiplier = extractMultiplierFromName(benefit.name);
            const isUnlimited = benefit.usage === null;
            const hasMonetaryValue = benefit.value != null && benefit.value > 0;
            const showRow = hasMonetaryValue || isUnlimited || multiplier !== null || !!cadenceText;

            if (!showRow) return null;

            return (
              <div className="flex items-center justify-between gap-3 mb-1">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {multiplier !== null ? (
                    <span
                      className="font-mono tabular-nums font-bold text-base px-2 py-0.5 rounded flex-shrink-0"
                      style={{
                        color: 'var(--color-accent, var(--color-primary))',
                        backgroundColor: 'var(--color-bg-secondary)',
                      }}
                    >
                      {multiplier}x
                    </span>
                  ) : hasMonetaryValue ? (
                    <span
                      className="font-mono tabular-nums font-semibold text-base flex-shrink-0"
                      style={{ color: 'var(--color-text)' }}
                    >
                      ${(benefit.value ?? 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                    </span>
                  ) : null}
                  {cadenceText && (hasMonetaryValue || multiplier !== null) && (
                    <span className="text-xs flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>·</span>
                  )}
                  {cadenceText && (
                    <span className="text-xs break-words" style={{ color: 'var(--color-text-tertiary)' }}>
                      {cadenceText}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-center gap-1">
                  <ProgressRing usage={benefit.usage} isUsed={isUsed} />
                  {typeof benefit.usage === 'number' && (
                    <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      {(benefit.claimingCadence || benefit.resetCadence || '').toUpperCase() === 'ONE_TIME' ? 'Used' : 'Yearly use'}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ── Row 2b: Period progress bar + label (Item 1) ── */}
          {(() => {
            const pInfo = periodInfoMap.get(benefit.id);
            if (!pInfo) return null;
            return (
              <div className="mb-1">
                {pInfo.progressPercent != null && (
                  <p className="text-xs mb-1" style={{ color: 'var(--color-text-secondary)' }}>
                    {pInfo.progressPercent}% of period elapsed
                  </p>
                )}
                {pInfo.progressPercent != null && (
                  <ProgressBar
                    percent={pInfo.progressPercent}
                    urgency={pInfo.urgency}
                    className="mb-1"
                  />
                )}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    className="text-xs break-words"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {pInfo.label}
                  </span>
                  {pInfo.resetLabel && (
                    <span
                      className="text-xs break-words"
                      style={{ color: 'var(--color-text-tertiary)' }}
                    >
                      {pInfo.resetLabel}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ── Row 3: Description ── */}
          <div className="flex-1 min-h-0">
            {benefit.description && (
              <p
                className="text-xs line-clamp-2 mb-1"
                style={{ color: 'var(--color-text-secondary)' }}
                title={benefit.description}
              >
                {benefit.description}
              </p>
            )}
          </div>

          {/* ── Row 4: Meta — period progress + expiration + inline action icons (Sprint 28B) ── */}
          <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-2 border-t border-[var(--color-border)]">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className="text-xs break-words"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {progressText}
              </span>
              {benefit.usage === null && (
                <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {isMultiplierBenefit(benefit)
                    ? `Spend: ${formatSpendCents(benefit.multiplierSpendCentsTotal ?? 0)} · Points: ${Math.max(0, benefit.multiplierPointsTotal ?? 0).toLocaleString('en-US')}`
                    : `Uses: ${Math.max(0, benefit.unlimitedUseCount ?? 0)}`}
                </span>
              )}
              {benefit.expirationDate && (
                <span
                  className="text-xs flex-shrink-0"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Exp: {formatDate(benefit.expirationDate)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              {onMarkUsed && getBenefitAvailability(benefit) === 'available' && (
                isMultiplierBenefit(benefit) && onOpenMultiplierEntry ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenMultiplierEntry(benefit.id);
                    }}
                    disabled={unlimitedUsageLoadingIds?.has(benefit.id)}
                    className="h-10 px-3 rounded-full inline-flex items-center justify-center gap-1 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-secondary)] transition-colors press-feedback"
                    aria-label={`Add multiplier spend entry for ${benefit.name}`}
                  >
                    <DollarSign size={14} aria-hidden="true" />
                    Add Spend
                  </button>
                ) : benefit.usage === null && onAdjustUnlimitedUsage ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAdjustUnlimitedUsage(benefit.id, -1);
                      }}
                      disabled={(benefit.unlimitedUseCount ?? 0) <= 0 || unlimitedUsageLoadingIds?.has(benefit.id)}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-secondary)] transition-colors press-feedback disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-label={`Remove one use from ${benefit.name}`}
                    >
                      <span aria-hidden="true" className="text-base font-bold">−</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAdjustUnlimitedUsage(benefit.id, 1);
                      }}
                      disabled={unlimitedUsageLoadingIds?.has(benefit.id)}
                      className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-secondary)] transition-colors press-feedback disabled:opacity-50 disabled:cursor-not-allowed"
                      aria-label={`Add one use to ${benefit.name}`}
                    >
                      <span aria-hidden="true" className="text-base font-bold">+</span>
                    </button>
                  </div>
                ) : isUsed ? (
                  <button
                    type="button"
                    disabled
                    className={`w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-tertiary)] opacity-50 cursor-not-allowed${celebratingIds?.has(benefit.id) ? ' animate-toggle-check' : ''}`}
                    aria-label={`${benefit.name} has been used${
                      periodMonth ? ` for ${periodMonth}` : ''
                    }`}
                  >
                    <CheckCircle2 size={16} fill="currentColor" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMarkUsed(benefit.id);
                    }}
                    className="min-h-11 px-3 rounded-lg inline-flex items-center justify-center gap-2 text-sm font-semibold border border-[var(--color-primary)] bg-[var(--color-bg)] text-[var(--color-primary)] hover:bg-[var(--color-bg-secondary)] transition-colors press-feedback focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                    aria-label={`Mark ${benefit.name} as used${
                      periodMonth ? ` for ${periodMonth}` : ''
                    }`}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    Mark used
                  </button>
                )
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(benefit.id);
                  }}
                  className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-secondary)] transition-colors press-feedback"
                  aria-label={`Edit ${benefit.name}`}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      );
    };

    if (loading) {
      return (
        <div ref={ref} className={`grid ${getGridColsClass()} gap-4`}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="min-h-[120px] rounded-lg"
              style={{
                background: 'linear-gradient(90deg, var(--color-bg-secondary) 25%, var(--color-bg-tertiary, var(--color-bg)) 50%, var(--color-bg-secondary) 75%)',
                backgroundSize: '200% 100%',
                animation: 'shimmer 2s infinite linear',
              }}
            />
          ))}
        </div>
      );
    }

    if (benefits.length === 0) {
      return (
        <div
          ref={ref}
          className="p-8 rounded-lg border text-center col-span-full"
          style={{
            backgroundColor: 'var(--color-bg-secondary)',
            borderColor: 'var(--color-border)',
          }}
        >
          <p
            className="text-sm"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            {emptyMessage}
          </p>
        </div>
      );
    }

    return (
      <section ref={ref} aria-label="Your benefits" className={`grid ${getGridColsClass()} gap-4`}>
        {categoryGroups.map((group) => {
          const { category, benefits: catBenefits } = group;
          const usedCount = catBenefits.filter((b) => !!b.isUsed).length;
          const urgentCount = catBenefits.filter((b) => {
            const pInfo = periodInfoMap.get(b.id);
            return pInfo?.urgency === 'urgent';
          }).length;
          const allUsed = usedCount === catBenefits.length && catBenefits.length > 0;

          // Determine collapse state
          const isCollapsed = urgentCount > 0
            ? false // urgent categories stay expanded
            : collapsedCategories[category.type] ?? (allUsed ? true : false);

          return (
            <React.Fragment key={`cat-${category.type}`}>
              <BenefitCategoryHeader
                category={category}
                benefitCount={catBenefits.length}
                usedCount={usedCount}
                urgentCount={urgentCount}
                isCollapsed={isCollapsed}
                onToggle={() => toggleCategory(category.type)}
              />
              {!isCollapsed && (() => {
                // Compute tier boundaries for dividers
                const tierBoundaries = new Set<number>();
                let prevUrgency: string | null = null;
                catBenefits.forEach((benefit, index) => {
                  const pInfo = periodInfoMap.get(benefit.id);
                  const urgency = pInfo?.urgency ?? 'normal';
                  if (prevUrgency && prevUrgency !== urgency && index > 0) {
                    tierBoundaries.add(index);
                  }
                  prevUrgency = urgency;
                });

                return catBenefits.map((benefit, index) => {
                const isUsed = benefit.isUsed === true;
                const animIndex = cardAnimationIndices.get(benefit.id) ?? 0;
                const pInfo = periodInfoMap.get(benefit.id);
                const urgency = pInfo?.urgency;

                const divider = tierBoundaries.has(index) ? (
                  <div key={`divider-${benefit.id}`} className="col-span-full">
                    <hr className="my-2 opacity-40" style={{ borderColor: 'var(--color-border)' }} />
                  </div>
                ) : null;

                // Item 3: Lounge benefits get a specialized card
                const isLounge = inferBenefitCategory(benefit.type, benefit.name) === 'lounge';
                if (isLounge) {
                  return (
                    <React.Fragment key={benefit.id}>
                      {divider}
                      <LoungeBenefitCard
                        benefit={benefit}
                        onFindLounges={() => router.push('/dashboard/lounges')}
                      />
                    </React.Fragment>
                  );
                }

                return (
                  <React.Fragment key={benefit.id}>
                    {divider}
                    <SwipeToBenefitUsed
                      benefitId={benefit.id}
                      isUsed={isUsed}
                      onMarkUsed={onMarkUsed}
                      disabled={getBenefitAvailability(benefit) !== 'available'}
                    >
                      <div
                        data-benefit-card
                        className={`rounded-lg border overflow-hidden transition-all duration-200 bg-[var(--color-bg)] hover:border-[var(--color-primary)] flex flex-col${celebratingIds?.has(benefit.id) ? ' animate-celebrate-used' : ''}`}
                        style={{
                          opacity: isUsed ? 0.85 : 1,
                          animation: celebratingIds?.has(benefit.id)
                            ? undefined
                            : `slideUp 0.3s ease-out both`,
                          animationDelay: celebratingIds?.has(benefit.id)
                            ? undefined
                            : `${Math.min(animIndex * 60, 500)}ms`,
                          borderColor: getLeftBorderColor(urgency),
                        }}
                      >
                        {renderCardBody(benefit)}
                      </div>
                    </SwipeToBenefitUsed>
                  </React.Fragment>
                );
              });
              })()}
            </React.Fragment>
          );
        })}
      </section>
    );
  }
);

BenefitsGrid.displayName = 'BenefitsGrid';

export default BenefitsGrid;
