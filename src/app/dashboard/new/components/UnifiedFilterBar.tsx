'use client';

import { useId, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface PeriodItem {
  id: string;
  label: string;
  displayLabel?: string;
  icon?: ReactNode;
  getDateRange?: () => { start: Date; end: Date };
}

export interface UnifiedFilterBarProps {
  selectedPeriodId: string;
  onPeriodChange: (id: string) => void;
  periods: PeriodItem[];
  viewMode: 'current' | 'history';
  onViewModeChange: (mode: 'current' | 'history') => void;
  benefitEngineEnabled: boolean;
  filteredCount: number;
  totalCount: number;
  hideViewModeToggle?: boolean;
  /** Include search, quick filters, and non-default sorting in the reset state. */
  hasAdditionalFilters?: boolean;
  /** The parent resets every related control in a single action. */
  onClearFilters?: () => void;
}

const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]';

export function UnifiedFilterBar({
  selectedPeriodId, onPeriodChange, periods, viewMode, onViewModeChange,
  benefitEngineEnabled, filteredCount, totalCount, hideViewModeToggle,
  hasAdditionalFilters = false, onClearFilters,
}: UnifiedFilterBarProps) {
  const periodId = useId();
  const hasActiveFilters = selectedPeriodId !== 'all-time' || hasAdditionalFilters;

  return (
    <div role="group" aria-label="Benefit filters" className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-40 sm:max-w-56">
        <label htmlFor={periodId} className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">Period</label>
        <select id={periodId} value={selectedPeriodId} onChange={event => onPeriodChange(event.target.value)}
          className={`min-h-11 w-full max-w-full text-sm transition-colors duration-200 motion-reduce:transition-none ${focusClass}`}
          style={{ backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)', color: 'var(--color-text)' }}>
          {periods.map(period => <option key={period.id} value={period.id}>{period.label}</option>)}
        </select>
      </div>

      {benefitEngineEnabled && !hideViewModeToggle && (
        <div role="group" aria-label="Benefit period view mode" className="inline-flex overflow-hidden rounded-lg"
          style={{ border: '1px solid var(--color-border)' }}>
          {(['current', 'history'] as const).map(mode => (
            <button key={mode} type="button" aria-pressed={viewMode === mode} onClick={() => onViewModeChange(mode)}
              className={`min-h-11 px-3 py-2 text-sm transition-colors duration-200 motion-reduce:transition-none ${focusClass}`}
              style={{
                backgroundColor: viewMode === mode ? 'var(--color-primary-dark)' : 'var(--color-bg)',
                color: viewMode === mode ? 'var(--color-text-inverse)' : 'var(--color-text)',
              }}>
              {mode === 'current' ? 'Current' : 'History'}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="tabular-nums text-[var(--color-text-secondary)]">{filteredCount} of {totalCount} benefit{totalCount === 1 ? '' : 's'}</span>
        {hasActiveFilters && (
          <button type="button" onClick={() => onClearFilters ? onClearFilters() : onPeriodChange('all-time')}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-[var(--color-text)] underline-offset-4 transition-colors duration-200 hover:bg-[var(--color-bg-secondary)] hover:underline motion-reduce:transition-none ${focusClass}`}>
            <X size={16} aria-hidden="true" />Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
