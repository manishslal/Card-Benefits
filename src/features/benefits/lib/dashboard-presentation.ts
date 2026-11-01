export type DashboardView = 'today' | 'current' | 'history';

export function getInitialDashboardView(search: string): DashboardView {
  const view = new URLSearchParams(search).get('view');
  return view === 'current' || view === 'history' ? view : 'today';
}

export function getAnnualFeeCents(card: {
  actualAnnualFee?: number | null;
  defaultAnnualFee?: number | null;
}): number | null {
  return card.actualAnnualFee ?? card.defaultAnnualFee ?? null;
}

export function getTodayBenefitAction(benefit?: {
  name?: string | null;
  usage?: number | null;
}): 'mark-used' | 'view-details' {
  return benefit && typeof benefit.usage === 'number'
    ? 'mark-used'
    : 'view-details';
}
