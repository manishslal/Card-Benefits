import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UnifiedFilterBar, type UnifiedFilterBarProps } from '../UnifiedFilterBar';
import { SearchSortBar } from '../SearchSortBar';

const filters: UnifiedFilterBarProps = {
  selectedPeriodId: 'all-time', periods: [{ id: 'all-time', label: 'All time' }, { id: 'this-month', label: 'This month' }],
  onPeriodChange() {}, viewMode: 'current', onViewModeChange() {}, benefitEngineEnabled: true,
  filteredCount: 4, totalCount: 4, hideViewModeToggle: true,
};

describe('benefit toolbar semantics', () => {
  it('uses a labeled native period select instead of a custom popup', () => {
    const html = renderToStaticMarkup(createElement(UnifiedFilterBar, filters));
    expect(html).toContain('<select');
    expect(html).toContain('Period');
    expect(html).toContain('<option value="this-month">This month</option>');
    expect(html).not.toContain('role="listbox"');
  });
  it('shows Clear filters when search or sorting is active without a period filter', () => {
    const html = renderToStaticMarkup(createElement(UnifiedFilterBar, { ...filters, hasAdditionalFilters: true, onClearFilters() {} }));
    expect(html).toContain('Clear filters');
    expect(html).toContain('4 of 4 benefits');
  });
  it('keeps the all-clear state quiet while always exposing the benefit count', () => {
    const html = renderToStaticMarkup(createElement(UnifiedFilterBar, filters));
    expect(html).not.toContain('Clear filters');
    expect(html).toContain('4 of 4 benefits');
  });
  it('preserves all existing sort keys in a native select and labels search', () => {
    const html = renderToStaticMarkup(createElement(SearchSortBar, { searchQuery: 'dining', onSearch() {}, activeSort: 'expiry', onSort() {} }));
    expect(html).toContain('<select');
    for (const value of ['default', 'name', 'value', 'expiry', 'usage']) expect(html).toContain(`value="${value}"`);
    expect(html).toContain('Search benefits');
    expect(html).toContain('value="dining"');
    expect(html).not.toContain('role="listbox"');
  });
});
