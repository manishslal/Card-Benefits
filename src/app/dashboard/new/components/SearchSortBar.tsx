'use client';

import { memo, useState, useRef, useEffect, useCallback, useId } from 'react';
import { Search, X } from 'lucide-react';

export type SortKey = 'default' | 'name' | 'value' | 'expiry' | 'usage';

export interface SearchSortBarProps {
  searchQuery: string;
  /** Search updates are debounced by 300 ms. */
  onSearch: (query: string) => void;
  activeSort: SortKey;
  onSort: (sortKey: SortKey) => void;
  /** Increment on global clear, including when a local search has not committed. */
  resetKey?: number;
}

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'default', label: 'Default order' },
  { key: 'name', label: 'Name (A–Z)' },
  { key: 'value', label: 'Highest value' },
  { key: 'expiry', label: 'Expiring soonest' },
  { key: 'usage', label: 'Most used' },
];
const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]';

export const SearchSortBar = memo(function SearchSortBar({
  searchQuery, onSearch, activeSort, onSort, resetKey = 0,
}: SearchSortBarProps) {
  const [localValue, setLocalValue] = useState(searchQuery);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const searchId = useId();
  const sortId = useId();

  const cancelPending = useCallback(() => {
    if (debounce.current !== null) clearTimeout(debounce.current);
    debounce.current = null;
  }, []);

  useEffect(() => {
    cancelPending();
    setLocalValue(searchQuery);
  }, [searchQuery, resetKey, cancelPending]);

  useEffect(() => cancelPending, [cancelPending]);

  const clearSearch = () => {
    cancelPending();
    setLocalValue('');
    onSearch('');
    input.current?.focus();
  };

  return (
    <div role="search" aria-label="Search and sort benefits" className="flex min-w-0 flex-wrap items-end gap-3">
      <div className="min-w-0 flex-[2_1_200px]">
        <label htmlFor={searchId} className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">Search benefits</label>
        <div className="relative">
          <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
          <input ref={input} id={searchId} type="search" data-search-input value={localValue}
            onChange={event => {
              const next = event.target.value;
              setLocalValue(next);
              cancelPending();
              debounce.current = setTimeout(() => {
                debounce.current = null;
                onSearch(next);
              }, 300);
            }}
            onKeyDown={event => { if (event.key === 'Escape' && localValue) { event.preventDefault(); clearSearch(); } }}
            placeholder="Try dining or travel" autoComplete="off" spellCheck={false}
            className={`min-h-11 w-full text-sm transition-colors duration-200 placeholder:text-[var(--color-text-secondary)] motion-reduce:transition-none ${focusClass}`}
            style={{ paddingLeft: '2.5rem', paddingRight: '3rem', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }} />
          {localValue && <button type="button" onClick={clearSearch} aria-label="Clear search"
            className={`absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--color-text)] transition-colors duration-200 hover:bg-[var(--color-bg-secondary)] motion-reduce:transition-none ${focusClass}`}>
            <X size={17} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <div className="min-w-0 flex-[1_1_160px]">
        <label htmlFor={sortId} className="mb-1.5 block text-sm font-medium text-[var(--color-text)]">Sort by</label>
        <select id={sortId} value={activeSort} onChange={event => onSort(event.target.value as SortKey)}
          className={`min-h-11 max-w-full text-sm transition-colors duration-200 motion-reduce:transition-none ${focusClass}`}
          style={{ border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}>
          {SORT_OPTIONS.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
      </div>
    </div>
  );
});
