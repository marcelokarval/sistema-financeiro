'use client';

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { createTranslator } from 'next-intl';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownRight,
  Building2,
  CalendarClock,
  PiggyBank,
  Repeat2,
  Wallet,
  CreditCard,
  Search,
  ShoppingBag,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { DEFAULT_LOCALE, normalizeLocale, type CanonicalLocale } from '@/i18n/config';
import { getMessagesForLocale } from '@/i18n/messages';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { consortiumIdentity } from '@/lib/consortium-selection';
import { maskQuietText, statementDay } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore, type ViewType } from '@/lib/store';
import { cn } from '@/lib/utils';
import { navigationItems } from './sidebar';
import { requestGlobalSearch, transactionType, type Source } from './global-search-sources';
import {
  GlobalSearchResult,
  SearchResults,
  searchGroupMeta,
  type SearchGroup,
  type SearchResult,
  type SearchResultType,
} from './global-search-result';

export type { GlobalSearchStatus } from './global-search-sources';
export {
  requestGlobalSearch,
  GlobalSearchResult,
  SearchResults,
  type SearchGroup,
  type SearchResult,
  type SearchResultType,
};

const searchDestinations: Record<Source, ViewType> = {
  transactions: 'accounts',
  purchases: 'purchases',
  accounts: 'accounts',
  cards: 'cards',
  categories: 'categories',
  investments: 'investments',
  installments: 'installments',
  consortiums: 'consortiums',
  savings: 'savings',
  recurring: 'dashboard',
};

export function searchDestination(type: string): ViewType | undefined {
  return Object.hasOwn(searchDestinations, type)
    ? searchDestinations[type as Source]
    : undefined;
}

function translated(labels: Record<string, string>, key: unknown) {
  return typeof key === 'string' && Object.hasOwn(labels, key) ? labels[key] : '';
}
const SEARCH_GROUP_KEYS = [
  'destinations',
  'transactions',
  'purchases',
  'accounts',
  'cards',
  'categories',
  'investments',
  'installments',
  'consortiums',
  'savings',
  'recurring',
] as const;

interface GlobalSearchProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreFocus?: () => void;
  onSelect?: (type: SearchResultType, id: string, meta?: { accountId?: string }) => void;
}

type KeyboardResult = Pick<SearchResult, 'type' | 'id' | 'meta'>;

export function handleSearchKeyDown(
  e: Pick<React.KeyboardEvent, 'key' | 'preventDefault'>,
  { results: flatResults, activeIndex, setActiveIndex, onSelect, onClose }: {
    results: KeyboardResult[];
    activeIndex: number;
    setActiveIndex: (update: (index: number) => number) => void;
    onSelect?: (type: SearchResultType, id: string, meta?: { accountId?: string }) => void;
    onClose: () => void;
  },
) {
  const boundedIndex = (index: number) => Number.isInteger(index) ? Math.max(0, Math.min(index, flatResults.length - 1)) : 0;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (flatResults.length === 0) return;
    const direction = e.key === 'ArrowDown' ? 1 : -1;
    setActiveIndex(prev => prev === -1 ? (direction === 1 ? 0 : flatResults.length - 1)
      : (boundedIndex(prev) + direction + flatResults.length) % flatResults.length);
  } else if (e.key === 'Enter' && activeIndex !== -1 && flatResults.length > 0) {
    e.preventDefault();
    const result = flatResults[boundedIndex(activeIndex)];
    onSelect?.(result.type, result.id, result.meta);
    onClose();
  }
}

export interface BuildSearchResultsOptions {
  showValues?: boolean;
  locale?: CanonicalLocale | string;
  t?: (key: any, values?: any) => string;
}

export function buildSearchResults(
  rawData: Record<string, any[]>,
  query: string,
  options?: BuildSearchResultsOptions,
): SearchResult[] {
  const locale = normalizeLocale(options?.locale ?? DEFAULT_LOCALE);
  const messages = getMessagesForLocale(locale);
  const t = options?.t ?? createTranslator({
    locale,
    messages,
    namespace: 'shell.globalSearch',
  });
  const q = normalizeSearchText(query.trim());
  const results: SearchResult[] = [];
  const visible = useAppStore.getState().showValues && options?.showValues !== false;
  const text = (value: string) => visible ? value : maskQuietText(value);
  const matches = (value: string) => !q || normalizeSearchText(text(value)).includes(q);
  const money = (amount: number) => visible ? (Number.isFinite(amount) ? currencyFmt(amount, locale) : '—') : '••••••';

  for (const tx of rawData.transactions ?? []) {
    // A projeção também é usada diretamente, sem passar pela leitura HTTP.
    if (!transactionType.options.includes(tx.type)) continue;
    const isTransfer = tx.type === 'TRANSFER';
    const txDate = tx.civilDay || isTransfer ? formatPurchaseDate(statementDay(tx), 'date', locale) : formatPurchaseDate(tx.date, 'date', locale);
    const typeLabel = isTransfer ? t('labels.transfer') : translated(messages.recurring.types, tx.type);
    const label = [tx.description || t('fallbacks.noDescription'), tx.account?.name].filter(Boolean).join(' · ');
    if (!matches(`${label} ${tx.category?.name || ''} ${typeLabel} ${txDate}`)) continue;
    const isIn = tx.type === 'INCOME';
    results.push({
      id: tx.id,
      type: 'transactions',
      label: text(label),
      secondary: [`${isTransfer ? '' : isIn ? '+' : '-'}${money(tx.amount)}`, typeLabel, txDate].filter(Boolean).join(' · '),
      icon: isTransfer ? ArrowLeftRight : isIn ? ArrowUpRight : ArrowDownRight,
      iconTone: isTransfer ? 'text-muted-foreground' : isIn ? 'text-(--ds-accent-positive)' : 'text-(--ds-accent-danger)',
      meta: tx.accountId ? { accountId: tx.accountId } : undefined,
    });
  }

  for (const p of rawData.purchases ?? []) {
    const date = formatPurchaseDate(p.date, 'date', locale);
    const items = Array.isArray(p.items) ? p.items.map((item: { name: string }) => item?.name).join(' ') : '';
    if (!matches(`${p.merchant || ''} ${p.card?.name || ''} ${p.category?.name || ''} ${date} ${items}`)) continue;

    results.push({
      id: p.id,
      type: 'purchases',
      label: text(p.merchant || t('fallbacks.noMerchant')),
      secondary: `${money(p.totalAmount)} · ${date}${p.card?.name ? ` · ${text(p.card.name)}` : ''}`,
      icon: ShoppingBag,
    });
  }

  for (const a of rawData.accounts ?? []) {
    const typeLabel = translated(messages.shell.globalSearch.accountTypes, a.type);
    if (!matches(`${a.name || ''} ${typeLabel || ''} ${money(a.balance)}`)) continue;

    results.push({
      id: a.id,
      type: 'accounts',
      label: text(a.name || t('fallbacks.noName')),
      secondary: [money(a.balance), typeLabel].filter(Boolean).join(' · '),
      icon: Wallet,
    });
  }

  for (const c of rawData.cards ?? []) {
    const typeLabel = translated(messages.shell.globalSearch.cardTypes, c.type);
    if (!matches(`${c.name || ''} ${c.brand || ''} ${c.lastFourDigits || ''} ${typeLabel || ''}`)) continue;

    results.push({
      id: c.id,
      type: 'cards',
      label: text([c.name || t('fallbacks.cardDefault'), c.lastFourDigits && `•••• ${c.lastFourDigits}`].filter(Boolean).join(' · ')),
      secondary: [text(typeLabel || ''), text(c.brand || ''), visible && c.type === 'CREDIT' && t('labels.statement', { amount: money(c.currentBalance) })].filter(Boolean).join(' · '),
      icon: CreditCard,
    });
  }

  for (const cat of rawData.categories ?? []) {
    const typeLabel = translated(messages.shell.globalSearch.categoryTypes, cat.type);
    if (!matches(`${cat.name || ''} ${typeLabel || ''}`)) continue;

    results.push({
      id: cat.id,
      type: 'categories',
      label: text(cat.name || t('fallbacks.noName')),
      secondary: text(typeLabel || ''),
      icon: Tag,
    });
  }

  for (const inv of rawData.investments ?? []) {
    const details = [inv.ticker, translated(messages.investments.types, inv.type), inv.brokerage].filter(Boolean).join(' · ');
    if (!matches(`${inv.name || ''} ${details}`)) continue;
    results.push({
      id: inv.id,
      type: 'investments',
      label: text(inv.name || t('fallbacks.noName')),
      secondary: `${money(inv.currentBalance)}${details ? ` · ${text(details)}` : ''}`,
      icon: TrendingUp,
    });
  }

  for (const ins of rawData.installments ?? []) {
    const type = translated(messages.installments.planTypes, ins.type);
    const status = translated(messages.installments.planStatus, ins.status);
    if (!matches(`${ins.description || ''} ${type} ${status} ${ins.card?.name || ''} ${ins.category?.name || ''}`)) continue;

    const count = ins.installmentCount ?? 0;
    const paid = ins.paidInstallments ?? 0;
    results.push({
      id: ins.id,
      type: 'installments',
      label: text(ins.description || t('fallbacks.noDescription')),
      secondary: [t('labels.perMonth', { amount: money(ins.monthlyValue) }), `${paid}/${count}`, type, status, text(ins.card?.name || '')].filter(Boolean).join(' · '),
      icon: CalendarClock,
    });
  }

  const consortium = createTranslator({ locale, messages, namespace: 'consortiums.list' });
  for (const con of rawData.consortiums ?? []) {
    const status = translated(messages.consortiums.status, con.status);
    if (!matches(`${con.description || ''} ${con.group || ''} ${con.quota || ''} ${con.administrator || ''} ${status}`)) continue;

    const { group, quota } = consortiumIdentity(con.group, con.quota);
    const groupQuota = group && quota ? t('labels.groupQuota', { group, quota })
      : group ? consortium('group', { group }) : quota ? consortium('quota', { quota }) : '';
    const details = [con.administrator, groupQuota, status].filter(Boolean).join(' · ');
    results.push({
      id: con.id,
      type: 'consortiums',
      label: text(con.description || t('fallbacks.noDescription')),
      secondary: `${money(con.totalAmount)}${details ? ` · ${text(details)}` : ''}`,
      icon: Building2,
    });
  }

  for (const goal of rawData.savings ?? []) {
    const type = translated(messages.savings.types, goal.type);
    if (!matches(`${goal.name || ''} ${type} ${goal.account?.name || ''}`)) continue;
    results.push({ type: 'savings', id: goal.id, label: text(goal.name || t('fallbacks.noName')),
      secondary: [money(goal.currentAmount), type].filter(Boolean).join(' · '), icon: PiggyBank });
  }
  for (const item of rawData.recurring ?? []) {
    const type = translated(messages.recurring.types, item.type);
    const frequency = translated(messages.recurring.frequencies, item.frequency);
    if (!matches(`${item.description || ''} ${item.category?.name || ''} ${item.account?.name || ''} ${type} ${frequency}`)) continue;
    results.push({ type: 'recurring', id: item.id, label: text(item.description || t('fallbacks.noDescription')),
      secondary: [money(item.amount), type, frequency, formatPurchaseDate(item.nextDate, 'date', locale)].filter(Boolean).join(' · '), icon: Repeat2 });
  }
  return results;
}

export function GlobalSearch({ isOpen, onClose, onSelect, onRestoreFocus }: GlobalSearchProps) {
  const locale = useSafeLocale();
  const t = useSafeTranslations('shell.globalSearch');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState<Source[]>([]);
  const [rawData, setRawData] = useState<Record<string, any[]>>({});
  const [selection, setSelection] = useState<Pick<SearchResult, 'type' | 'id'> | 'missing' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { showValues } = useQuietPrivacy();
  const nav = useSafeTranslations('shell.navigation');
  const refreshVersion = useAppStore(s => s.refreshVersion);

  const fetchAll = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    if (listRef.current?.contains(document.activeElement)) inputRef.current?.focus();
    setLoading(true);
    setUnavailable([]);
    setRawData({});
    try {
      await requestGlobalSearch(controller.signal, (result) => {
        setUnavailable(result.unavailable);
        setRawData(result.rawData);
      });
    } catch {
      if (!controller.signal.aborted) {
        setUnavailable(Object.keys(searchDestinations) as Source[]);
      }
    } finally {
      if (!controller.signal.aborted && abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  // Fecha a disponibilidade antes de pintar uma nova abertura com dados antigos.
  useLayoutEffect(() => {
    if (!isOpen) {
      setLoading(true);
      setSelection(null);
      setQuery('');
      setRawData({});
      return;
    }
    void fetchAll();
    return () => abortControllerRef.current?.abort();
  }, [isOpen, fetchAll, refreshVersion]);

  const flatResults = useMemo<SearchResult[]>(() => {
    if (!isOpen || loading) return [];
    const term = normalizeSearchText(query.trim());
    const destinations = navigationItems.map<SearchResult>(({ view, icon }) => ({
      type: 'destinations', id: view, label: nav(`items.${view}`), icon, secondary: '',
    })).filter(item => normalizeSearchText(item.label).includes(term));
    return term ? destinations.concat(buildSearchResults(rawData, query, { locale, t, showValues })) : destinations;
  }, [isOpen, loading, rawData, query, locale, t, nav, showValues]);

  const groupedResults = useMemo<SearchGroup[]>(() => {
    const groups: SearchGroup[] = [];
    for (const key of SEARCH_GROUP_KEYS) {
      const results = flatResults.filter((r) => r.type === key);
      if (results.length > 0 && searchGroupMeta[key]) {
        groups.push({ key, title: t(`groups.${key}`), results });
      }
    }
    return groups;
  }, [flatResults, t]);

  // Apenas a seleção implícita acompanha o primeiro resultado. A explícita é por identidade.
  const activeIndex = !selection ? 0 : selection === 'missing' ? -1
    : flatResults.findIndex(item => item.type === selection.type && item.id === selection.id);
  const activeResult = flatResults[activeIndex];
  const missing = isOpen && !loading && activeIndex === -1;
  useLayoutEffect(() => {
    if (missing) setSelection('missing');
  }, [missing]);

  const activate = (index: number) => {
    const item = flatResults[index];
    if (item) setSelection({ type: item.type, id: item.id });
  };
  const handleKeyDown = (event: React.KeyboardEvent) => handleSearchKeyDown(event, {
    results: flatResults, activeIndex, setActiveIndex: update => activate(update(activeIndex)), onSelect, onClose,
  });

  useEffect(() => {
    if (listRef.current) {
      const items = listRef.current.querySelectorAll('[data-result-index]');
      const target = items[activeIndex] as HTMLElement | undefined;
      if (target) {
        target.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [activeIndex, loading]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={event => { event.preventDefault(); inputRef.current?.focus(); }}
        onCloseAutoFocus={event => { if (onRestoreFocus) { event.preventDefault(); onRestoreFocus(); } }}
        className="gap-0 overflow-hidden rounded-(--ds-radius-overlay) border border-border bg-(--ds-overlay) p-0 text-card-foreground shadow-lg motion-reduce:animate-none sm:max-w-[560px]"
      >
        {isOpen && (
          <div
            data-quiet-search
            className="flex max-h-[80dvh] min-w-0 flex-col transition-opacity duration-150 motion-reduce:transition-none"
          >
            <header className="shrink-0 border-b border-border px-4 pb-3 pt-4 sm:px-5">
              <div className="relative pr-10">
                <DialogClose asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t('closeSearch')}
                    className="absolute -right-1 -top-2 size-11"
                  >
                    <X aria-hidden="true" />
                  </Button>
                </DialogClose>
                <DialogTitle className="text-base">{t('title')}</DialogTitle>
                <DialogDescription className="mt-1.5 text-xs">
                  {t('description')}
                </DialogDescription>
              </div>
              <div className="relative mt-3">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  aria-label={t('inputAriaLabel')}
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setSelection(null); }}
                  onKeyDown={handleKeyDown}
                  placeholder={t('placeholder')}
                  className="h-11 rounded-(--ds-radius-control) border-(--ds-control) bg-background pl-9"
                />
              </div>
            </header>

            <div role="status" aria-atomic="true" className={cn(missing ? 'px-4 py-2 text-sm text-muted-foreground' : 'sr-only')}>
              {missing ? t('selectionMissing') : activeResult ? t('activeResult', { name: activeResult.label, position: activeIndex + 1, count: flatResults.length }) : ''}
            </div>

            <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]]:max-h-[48dvh]">
              <div ref={listRef}>
                {unavailable.length > 0 && !loading && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5 text-xs sm:px-5">
                    <span className="text-destructive">{t('loadError')} {unavailable.map(key => t(`groups.${key}`)).join(', ')}</span>
                    <button
                      type="button"
                      onClick={() => { inputRef.current?.focus(); void fetchAll(); }}
                      className="min-h-11 min-w-11 rounded border border-border bg-card px-2 py-1 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-(--ds-focus)"
                    >
                      {t('retry')}
                    </button>
                  </div>
                )}
                <SearchResults
                  groups={groupedResults}
                  query={query}
                  loading={loading}
                  activeIndex={activeIndex}
                  onActivate={activate}
                  onSelect={(type, id, meta) => {
                    onSelect?.(type, id, meta);
                    onClose();
                  }}
                />
              </div>
            </ScrollArea>

            {flatResults.length > 0 && (
              <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                <span className="tabular-nums">
                  {t('resultCount', { count: flatResults.length })}
                </span>
                <div className="flex gap-3">
                  <span><kbd className="rounded border border-border px-1 font-mono">↑↓</kbd> {t('navigateHint')}</span>
                  <span><kbd className="rounded border border-border px-1 font-mono">↵</kbd> {t('selectHint')}</span>
                </div>
              </footer>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
