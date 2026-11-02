'use client';

import { useId, useState } from 'react';
import { ChevronDown, CreditCard, Pencil, Search } from 'lucide-react';

interface SelectorCard {
  id: string;
  name: string;
  productName?: string;
  issuer: string;
  customName?: string | null;
}

interface DashboardCardSelectorProps {
  cards: SelectorCard[];
  selectedCardId: string;
  onSelectCard: (cardId: string) => void;
  benefitCounts?: Record<string, number>;
  onEditCard?: (cardId: string) => void;
  artworkExpanded: boolean;
  onToggleArtwork: () => void;
}

function cardLabel(card: SelectorCard): string {
  const product = card.productName || card.name;
  return card.customName && card.customName !== product
    ? `${card.customName} · ${product}`
    : product;
}

/** Native controls keep choosing a card familiar on phones and keyboards. */
export default function DashboardCardSelector({
  cards,
  selectedCardId,
  onSelectCard,
  benefitCounts,
  onEditCard,
  artworkExpanded,
  onToggleArtwork,
}: DashboardCardSelectorProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const selected = cards.find((card) => card.id === selectedCardId);
  const searchEnabled = cards.length > 6;
  const normalizedQuery = searchEnabled ? query.trim().toLocaleLowerCase() : '';
  const matches = cards.filter((card) =>
    `${cardLabel(card)} ${card.issuer}`.toLocaleLowerCase().includes(normalizedQuery)
  );
  // Preserve the native select's value even when the user narrows the results.
  const selectedOutsideResults = selected && !matches.some((card) => card.id === selected.id);
  const controlClass = 'min-h-11 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]';

  return (
    <section aria-label="Choose a card" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label htmlFor={`${id}-card`} className="mb-1.5 block text-sm font-semibold text-[var(--color-text)]">
            Your card
          </label>
          <div className="relative">
            <select
              id={`${id}-card`}
              value={selectedCardId}
              onChange={(event) => onSelectCard(event.target.value)}
              aria-describedby={`${id}-selection${searchEnabled && normalizedQuery ? ` ${id}-results` : ''}`}
              className={`${controlClass} w-full min-w-0 appearance-none pl-3 pr-10 text-base`}
              disabled={cards.length === 0}
            >
              {!selected && <option value="">Choose a card</option>}
              {selectedOutsideResults && <option value={selected.id}>{cardLabel(selected)} (current selection)</option>}
              {matches.map((card) => <option key={card.id} value={card.id}>{cardLabel(card)}</option>)}
            </select>
            <ChevronDown size={18} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {selected && onEditCard && (
            <button type="button" onClick={() => onEditCard(selected.id)} className={`${controlClass} inline-flex items-center gap-2 px-3 text-sm hover:bg-[var(--color-bg-secondary)] transition-colors motion-reduce:transition-none`}>
              <Pencil size={16} aria-hidden="true" />Edit card
            </button>
          )}
          <button type="button" onClick={onToggleArtwork} aria-expanded={artworkExpanded} className={`${controlClass} inline-flex items-center gap-2 px-3 text-sm hover:bg-[var(--color-bg-secondary)] transition-colors motion-reduce:transition-none`}>
            <CreditCard size={16} aria-hidden="true" />{artworkExpanded ? 'Hide card designs' : 'Show card designs'}
          </button>
        </div>
      </div>
      {searchEnabled && (
        <div className="max-w-md">
          <label htmlFor={`${id}-search`} className="mb-1.5 block text-sm text-[var(--color-text-secondary)]">Find a card by name or issuer</label>
          <div className="relative">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
            <input id={`${id}-search`} type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={`${controlClass} w-full pl-9 pr-3 text-base`} aria-controls={`${id}-card`} placeholder="Search your cards" />
          </div>
          <p id={`${id}-results`} role="status" className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
            {normalizedQuery ? `${matches.length} matching ${matches.length === 1 ? 'card' : 'cards'}${selectedOutsideResults ? ' · Current selection kept' : ''}` : `${cards.length} cards in your wallet`}
          </p>
        </div>
      )}
      <p id={`${id}-selection`} className="break-words text-sm text-[var(--color-text-secondary)]">
        {selected ? <><span className="font-medium text-[var(--color-text)]">Selected: {cardLabel(selected)}</span>{benefitCounts?.[selected.id] !== undefined && <> · {benefitCounts[selected.id]} {benefitCounts[selected.id] === 1 ? 'benefit' : 'benefits'}</>}</> : 'Choose a card to view its benefits.'}
      </p>
    </section>
  );
}
