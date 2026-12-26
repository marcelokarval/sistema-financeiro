'use client';

import { useCallback, useId, useRef } from 'react';
import { Plus, Pencil, Trash2, RotateCcw, Pause, Play } from 'lucide-react';
import { QuietStrip } from '@/components/shared/quiet-layout';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { Button } from '@/components/ui/button';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt, numberFmt } from '@/lib/helpers';
import { maskQuietText } from '@/lib/quiet-format';
import { cn } from '@/lib/utils';
import { RECURRING_FREQUENCY_MAP } from './portfolio-i18n';

const focusClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ds-focus)] motion-reduce:transition-none';

export interface RecurringTransaction {
  id: string;
  description: string;
  amount: number;
  type: string;
  frequency: string;
  nextDate: string;
  isActive: boolean;
  categoryId?: string | null;
  accountId?: string | null;
  cardId?: string | null;
  category?: { id: string; name: string; color: string; icon: string } | null;
  account?: { id: string; name: string; color: string; icon: string } | null;
  card?: { id: string; name: string; color: string; lastFourDigits: string } | null;
}

interface RecurringPanelProps {
  selectedId?: string;
  blocked?: boolean;
  keepCreateFocusable?: boolean;
  recurring: RecurringTransaction[];
  loading: boolean;
  error?: boolean;
  processing: boolean;
  activeCount: number;
  inactiveCount: number;
  monthlyIncome: number;
  monthlyTotal: number;
  showValues?: boolean;
  canOpenNew?: () => boolean;
  openNew: (event: React.MouseEvent<HTMLButtonElement>) => void;
  processRecurring: () => void;
  openEdit: (entry: RecurringTransaction, event: React.MouseEvent<HTMLButtonElement>) => void;
  requestDelete: (id: string, event: React.MouseEvent<HTMLButtonElement>) => void;
  toggleActive: (entry: RecurringTransaction) => void;
  onRetry?: () => void;
}

export function RecurringPanel({
  recurring, loading, error = false, processing, activeCount, inactiveCount, monthlyIncome, monthlyTotal, showValues = true,
  canOpenNew, openNew, processRecurring, openEdit, requestDelete, toggleActive, onRetry, selectedId, blocked, keepCreateFocusable = false,
}: RecurringPanelProps) {
  const t = useSafeTranslations('recurring');
  const tShared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const maskedValue = tShared.has('maskedValue') ? tShared('maskedValue') : 'R$ ••••••';
  const money = (value: number) => (showValues ? currencyFmt(value, locale) : maskedValue);
  const headingId = useId();
  const listId = useId();
  const focused = useRef(false);
  const focusSelection = useCallback((node: HTMLLIElement | null) => {
    if (!node || focused.current) return;
    focused.current = true;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  }, []);
  const text = (value: string) => showValues ? value : maskQuietText(value);
  const listReady = !loading && !error;
  const createBlocked = blocked || !listReady;
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4" data-testid="quiet-recurring">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 id={headingId} className="text-lg font-semibold tracking-tight">{t('title')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        {(listReady || keepCreateFocusable) && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={createBlocked ? undefined : event => {
              if (event.currentTarget.isConnected && (!canOpenNew || canOpenNew())) openNew(event);
            }} disabled={createBlocked && !keepCreateFocusable} aria-disabled={keepCreateFocusable && createBlocked ? true : undefined}
              className={cn(focusClass, 'h-auto min-h-10 whitespace-normal')} data-recurring-create="">
              <Plus aria-hidden="true" /> {t('actions.newRecurring')}
            </Button>
            {listReady && <Button variant="outline" onClick={processRecurring} disabled={blocked || processing} className={focusClass}>
              <RotateCcw aria-hidden="true" /> {processing ? t('actions.processing') : t('actions.process')}
            </Button>}
          </div>
        )}
      </header>
      {loading ? (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          {t('loading')}
        </p>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
          <p role="alert" className="text-sm text-muted-foreground">
            {t('errors.loadList')}
          </p>
          {!blocked && <Button variant="outline" size="sm" className="min-h-9" onClick={onRetry}>
            {t('actions.retry')}
          </Button>}
        </div>
      ) : (
        <>
          <QuietStrip label={t('summary.ariaLabel')} className="[&_.quiet-metric_dd]:whitespace-nowrap max-[540px]:!grid-cols-1">
            <FinanceMetric variant="compact" label={t('summary.activeIncome')} kind="currency" value={money(monthlyIncome)} />
            <FinanceMetric variant="compact" label={t('summary.activeExpenses')} kind="currency" value={money(monthlyTotal)} />
            <FinanceMetric variant="compact" label={t('summary.activePaused')} value={`${numberFmt(activeCount, locale)} / ${numberFmt(inactiveCount, locale)}`} />
          </QuietStrip>
          <p className="text-xs text-muted-foreground">{t('summary.scope')}</p>
          {selectedId !== undefined && !recurring.some(entry => entry.id === selectedId) && <p role="alert">{t('errors.notFound')}</p>}
          <section aria-labelledby={listId} className="min-w-0 rounded-xl border border-border bg-card">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
              <h4 id={listId} className="text-sm font-semibold">{t('list.title')}</h4>
              <p className="text-xs tabular-nums text-muted-foreground">{t('list.count', { count: recurring.length })}</p>
            </header>
            {recurring.length === 0 ? (
              <div className="px-4 py-6">
                <p className="text-sm font-medium">{t('list.emptyTitle')}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t('list.emptySubtitle')}</p>
              </div>
            ) : (
              <ul role="list" className="divide-y divide-border">
                {recurring.map((entry) => {
                  const isIncome = entry.type === 'INCOME';
                  const toggleLabel = entry.isActive ? t('actions.pause') : t('actions.activate');
                  const freqKey = RECURRING_FREQUENCY_MAP[entry.frequency];
                  const selected = entry.id === selectedId;
                  const description = text(entry.description);
                  return (
                    <li key={entry.id} aria-current={selected || undefined} tabIndex={selected ? -1 : undefined}
                      ref={selected ? focusSelection : undefined} data-quiet-focus={`recurring-${entry.id}`}
                      className={cn('quiet-row grid min-w-0 grid-cols-1 items-start gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-center', selected && 'bg-(--ds-selected) outline-2 -outline-offset-2 outline-ring')}>
                      <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                        <p className="break-words text-sm font-semibold">{description}</p>
                        <p className="mt-0.5 break-words text-xs text-muted-foreground">
                          {text([isIncome ? t('types.INCOME') : t('types.EXPENSE'), freqKey ? t(freqKey) : entry.frequency, entry.category?.name, entry.account?.name, entry.card && `${entry.card.name} ****${entry.card.lastFourDigits}`].filter(Boolean).join(' · '))}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">{t('list.nextDate')}</p>
                        <time className="block break-words text-sm tabular-nums" dateTime={entry.nextDate}>{dateFmt(entry.nextDate, locale)}</time>
                      </div>
                      <div className="min-w-0 sm:text-right">
                        <p className="quiet-amount text-sm font-semibold">{showValues ? `${isIncome ? '+' : '-'}${currencyFmt(entry.amount, locale)}` : maskedValue}</p>
                        <p className="text-xs text-muted-foreground">{entry.isActive ? t('list.statusActive') : t('list.statusPaused')}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 sm:col-span-2 lg:col-span-1 lg:justify-end">
                        <Button variant="outline" size="sm" disabled={blocked} aria-label={t('actions.toggleAriaLabel', { action: toggleLabel, description })} onClick={() => toggleActive(entry)} className={focusClass}>
                          {entry.isActive ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />} {toggleLabel}
                        </Button>
                        <Button variant="ghost" size="icon" disabled={blocked} aria-label={t('actions.editAriaLabel', { description })} title={t('actions.edit')} onClick={(event) => openEdit(entry, event)} className={focusClass}>
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button variant="ghost" size="icon" disabled={blocked} aria-label={t('actions.deleteAriaLabel', { description })} title={t('actions.delete')} onClick={(event) => requestDelete(entry.id, event)} className={focusClass}>
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
