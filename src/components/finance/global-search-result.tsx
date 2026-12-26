'use client';

import type { ElementType } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  CalendarClock,
  CreditCard,
  FileX,
  Loader2,
  MapPin,
  PiggyBank,
  Repeat2,
  Search,
  ShoppingBag,
  Tag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useSafeTranslations } from '@/i18n/provider';
import { cn } from '@/lib/utils';

export type SearchResultType =
  | 'destinations'
  | 'savings'
  | 'recurring'
  | 'transactions'
  | 'purchases'
  | 'accounts'
  | 'cards'
  | 'categories'
  | 'investments'
  | 'installments'
  | 'consortiums';

export interface SearchResult {
  id: string;
  type: SearchResultType;
  label: string;
  secondary: string;
  icon: ElementType;
  iconTone?: string;
  meta?: { accountId?: string };
}

export interface SearchGroup {
  key: string;
  title: string;
  results: SearchResult[];
}

export const searchGroupMeta: Record<string, { title: string; icon: ElementType }> = {
  destinations: { title: 'Destinos', icon: MapPin },
  savings: { title: 'Caixinhas', icon: PiggyBank },
  recurring: { title: 'Recorrências', icon: Repeat2 },
  transactions: { title: 'Transações', icon: ArrowLeftRight },
  purchases: { title: 'Compras', icon: ShoppingBag },
  accounts: { title: 'Contas', icon: Wallet },
  cards: { title: 'Cartões', icon: CreditCard },
  categories: { title: 'Categorias', icon: Tag },
  investments: { title: 'Investimentos', icon: TrendingUp },
  installments: { title: 'Parcelas', icon: CalendarClock },
  consortiums: { title: 'Consórcios', icon: Building2 },
};

export interface GlobalSearchResultProps {
  result: SearchResult;
  index: number;
  active: boolean;
  onActivate: (index: number) => void;
  onSelect: (type: SearchResultType, id: string, meta?: SearchResult['meta']) => void;
}

/** Single selectable global search result row preserving active state and tabular secondary numbers. */
export function GlobalSearchResult({
  result,
  index,
  active,
  onActivate,
  onSelect,
}: GlobalSearchResultProps) {
  const Icon = result.icon;

  return (
    <li>
      <button
        type="button"
        data-result-index={index}
        data-active={active ? 'true' : undefined}
        onClick={() => onSelect(result.type, result.id, result.meta)}
        onFocus={() => onActivate(index)}
        className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-(--ds-radius-control) border-s-2 border-transparent px-3 py-2.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ds-focus) data-[active=true]:border-primary data-[active=true]:bg-(--ds-selected)"
      >
        <Icon aria-hidden="true" className={cn('size-4 shrink-0', result.iconTone ?? 'text-muted-foreground')} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere">{result.label}</p>
          {result.secondary && <p className={cn('text-xs wrap-anywhere text-muted-foreground', result.type !== 'categories' && 'font-mono tabular-nums')}>
            {result.secondary}
          </p>}
        </div>
        <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

interface SearchResultsProps {
  groups: SearchGroup[];
  query: string;
  loading: boolean;
  activeIndex: number;
  onActivate: (index: number) => void;
  onSelect: (type: SearchResult['type'], id: string, meta?: SearchResult['meta']) => void;
}

/** Grouped global search results with loading, initial guidance, and filtered empty states. */
export function SearchResults({ groups, query, loading, activeIndex, onActivate, onSelect }: SearchResultsProps) {
  const t = useSafeTranslations('shell.globalSearch');

  if (loading || groups.length === 0) {
    const hasQuery = query.trim() !== '';
    const Icon = loading ? Loader2 : hasQuery ? FileX : Search;
    return (
      <div role="status" className="flex items-start gap-3 px-4 py-6 text-muted-foreground sm:px-5">
        <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', loading && 'motion-safe:animate-spin')} />
        <div>
          <p className="text-sm font-medium text-foreground">
            {loading ? t('loading') : hasQuery ? t('noResults') : t('startTyping')}
          </p>
          {(!loading && hasQuery) && <p className="mt-1 text-xs">{t('noResultsHint')}</p>}
        </div>
      </div>
    );
  }

  const offsets = groups.reduce<number[]>((acc, _group, idx) => {
    acc.push(idx === 0 ? 0 : acc[idx - 1] + groups[idx - 1].results.length);
    return acc;
  }, []);

  return (
    <div className="divide-y divide-border">
      {groups.map((group, groupIdx) => {
        const GroupIcon = searchGroupMeta[group.key].icon;
        const startIdx = offsets[groupIdx];
        return (
          <section key={group.key} className="px-2 pb-2 sm:px-3">
            <div className="flex items-center gap-2 px-2 pb-1 pt-2.5 text-muted-foreground">
              <GroupIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <h3 className="text-xs font-semibold">{group.title}</h3>
              <span className="ml-auto font-mono text-xs tabular-nums">{group.results.length}</span>
            </div>
            <ul>
              {group.results.map((result, offset) => {
                const index = startIdx + offset;
                return (
                  <GlobalSearchResult
                    key={`${result.type}-${result.id}`}
                    result={result}
                    index={index}
                    active={index === activeIndex}
                    onActivate={onActivate}
                    onSelect={onSelect}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
