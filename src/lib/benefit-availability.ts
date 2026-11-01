/** Presentation guard for delayed period rollovers; does not change persisted data.
 * Benefit-engine periods use an inclusive start and exclusive end.
 */
export type BenefitAvailability = 'available' | 'ended' | 'upcoming' | 'unavailable';

export function getBenefitAvailability(benefit: {
  periodStart?: Date | string | null;
  periodEnd?: Date | string | null;
  expirationDate?: Date | string | null;
  periodStatus?: string | null;
  status?: string;
}, now: Date = new Date()): BenefitAvailability {
  const end = benefit.periodEnd ?? benefit.expirationDate;
  const endTime = end ? new Date(end).getTime() : null;
  const startTime = benefit.periodStart ? new Date(benefit.periodStart).getTime() : null;
  if ((endTime !== null && !Number.isFinite(endTime)) ||
      (startTime !== null && !Number.isFinite(startTime))) return 'unavailable';
  if (endTime !== null && endTime <= now.getTime()) return 'ended';
  if (startTime !== null && startTime > now.getTime()) return 'upcoming';
  if (benefit.periodStatus && benefit.periodStatus !== 'ACTIVE') return 'ended';
  if (benefit.status === 'expired') return 'ended';
  if (benefit.status === 'pending') return 'unavailable';
  return 'available';
}
