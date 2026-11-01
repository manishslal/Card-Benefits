/** Today API payload. Never infer eligibility from the API's rounded daysLeft. */
export interface TodayBenefit {
  id: string;
  name: string;
  type: string;
  stickerValue: number;
  isUsed: boolean;
  periodEnd: string | null;
  periodStart: string | null;
  resetCadence: string;
  claimedAt: string | null;
  daysLeft: number | null;
  cardName: string;
  cardIssuer: string;
  userCardId: string;
}

export interface TodaySections {
  urgent: TodayBenefit[];
  availableThisMonth: TodayBenefit[];
  upcomingResets: TodayBenefit[];
  recentlyUsed: TodayBenefit[];
}

function calendarDay(date: Date, timeZone?: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date);
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / 86400000;
}

export function getDeadlineLabel(periodEnd: string | null, now: Date, timeZone?: string): string {
  if (!periodEnd) return 'No expiration date';
  const end = new Date(periodEnd);
  if (!Number.isFinite(end.getTime())) return 'Expiration date unavailable';
  const absolute = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', year: 'numeric' }).format(end);
  const days = calendarDay(end, timeZone) - calendarDay(now, timeZone);
  const relative = end <= now ? 'Period ended' : days === 0 ? 'Expires today' : days === 1 ? 'Expires tomorrow' : `Expires in ${days} days`;
  return `${relative} · ${absolute}`;
}

export function getTodaySections(input: TodaySections, now: Date): TodaySections {
  const isCurrent = (benefit: TodayBenefit) =>
    (!benefit.periodStart || new Date(benefit.periodStart).getTime() <= now.getTime()) &&
    (!benefit.periodEnd || new Date(benefit.periodEnd).getTime() > now.getTime());
  const byDeadline = (a: TodayBenefit, b: TodayBenefit) =>
    (a.periodEnd ? Date.parse(a.periodEnd) : Infinity) - (b.periodEnd ? Date.parse(b.periodEnd) : Infinity) || a.name.localeCompare(b.name);
  const available = [...new Map([...input.urgent, ...input.availableThisMonth]
    .filter(b => !b.isUsed && isCurrent(b)).map(b => [b.id, b])).values()].sort(byDeadline);
  const urgent = (b: TodayBenefit) => b.periodEnd !== null && calendarDay(new Date(b.periodEnd)) - calendarDay(now) <= 7;
  return {
    urgent: available.filter(urgent),
    availableThisMonth: available.filter(b => !urgent(b)),
    upcomingResets: input.upcomingResets.filter(b => b.isUsed && isCurrent(b)).slice().sort(byDeadline),
    recentlyUsed: input.recentlyUsed.filter(b => b.isUsed && b.claimedAt && Date.parse(b.claimedAt) <= now.getTime() && Date.parse(b.claimedAt) >= now.getTime() - 7 * 86400000)
      .slice().sort((a, b) => Date.parse(b.claimedAt!) - Date.parse(a.claimedAt!)),
  };
}
