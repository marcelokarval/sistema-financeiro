'use client';

import { useEffect, useRef, useState } from 'react';
import { parseISO } from 'date-fns';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceRow } from '@/components/shared/finance-row';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { INTL_LOCALE } from '@/i18n/config';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';
import { activityRows, fetchActivity, observeQuery, type ActivityRow, type DashboardData, type DashboardRange, type QueryResult } from './dashboard-query';
import { periodLabel, useSummaryDialog } from './quiet-flow';

const icons = { income: ArrowDownLeft, expense: ArrowUpRight, purchase: ShoppingBag, transfer: ArrowLeftRight };

function ActivityList({ rows, showValues, onNavigate }: {
  rows: ActivityRow[]; showValues: boolean; onNavigate?: (target: QuietTarget) => void;
}) {
  const locale = useSafeLocale();
  const t = useSafeTranslations('dashboard');
  const transactionDay = new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (!rows.length) return <p className="py-4 text-sm text-muted-foreground">{t('recentTransactions.empty')}</p>;
  return <ul className="divide-y divide-border">
    {rows.map(({ type, id, target, description, date, civilDay, context, amount }) => {
      const purchase = type === 'purchase';
      const key = `${purchase ? 'purchase' : 'transaction'}-${id}`;
      const Icon = icons[type];
      const day = purchase ? formatPurchaseDate(date, 'date', locale) : transactionDay.format(parseISO(civilDay ?? date));
      const metadata = [day, t(`recentTransactions.${type}`), context].filter(Boolean).join(' · ');
      const tone = type === 'transfer' ? 'neutral' : type === 'income' ? 'positive' : 'negative';
      const action = target && <button type="button" data-quiet-focus={`activity-${key}`}
        aria-label={t('summary.open', { name: showValues ? description : maskQuietText(description), context: showValues ? metadata : t(`recentTransactions.${type}`) })}
        className="absolute inset-0 flex w-full items-center justify-end text-muted-foreground hover:bg-muted/30"
        onClick={() => (onNavigate ?? useAppStore.getState().navigateTo)(target)}>
        <ChevronRight aria-hidden="true" className="size-4" />
      </button>;
      return <FinanceRow key={key} variant="compact" description={description} metadata={metadata}
        amount={amount} tone={tone} showValues={showValues}
        className={cn('relative py-4 [&_.tabular-nums]:whitespace-nowrap', target && 'pr-6')}
        safeSlots={{ actions: action, leading: <Icon aria-hidden="true" className={cn('size-9 shrink-0 rounded-(--ds-radius-control) bg-current/10 p-2 max-[360px]:hidden',
          tone === 'positive' ? 'text-[var(--ds-accent-positive)]' : tone === 'negative' ? 'text-[var(--ds-accent-danger)]' : 'text-muted-foreground')} /> }} />;
    })}
  </ul>;
}

export function QuietActivity({ query, range, showValues, refreshCounter }: {
  query: QueryResult<DashboardData>; range: DashboardRange; showValues: boolean; refreshCounter: number;
}) {
  const locale = useSafeLocale();
  const t = useSafeTranslations('dashboard');
  const title = t('summary.activityTitle');
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useSummaryDialog(trigger);
  const opened = dialog.open;
  const [attempt, setAttempt] = useState(0);
  const key = `${range.from}-${range.to}-${locale}-${refreshCounter}-${attempt}`;
  const [settled, setSettled] = useState<{ key: string; result: QueryResult<ActivityRow[]> } | null>(null);
  const full = settled?.key === key ? settled.result : { status: 'loading' as const };
  useEffect(() => {
    if (opened) return observeQuery(signal => fetchActivity(range, signal), result => setSettled({ key, result }));
  }, [opened, key, range]);
  const period = periodLabel(range, locale);
  const sample = query.status === 'ready' && activityRows(query.data.recentTransactions, query.data.recentPurchases).slice(0, 5);
  return <section id="activity" tabIndex={-1} aria-label={title} className="quiet-panel min-w-0 rounded-(--ds-radius-lg) border bg-card p-(--ds-space)">
    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-xs text-muted-foreground">{period} · {t('summary.sample')}</p></div>
      <button ref={trigger} type="button" data-quiet-focus="all-activity" className="flex items-center gap-1 text-[.83rem] font-medium text-primary"
        onClick={() => { setAttempt(value => value + 1); dialog.launch(); }}>{t('summary.all')}<ChevronRight aria-hidden="true" size={15} /></button>
    </div>
    {sample ? <ActivityList rows={sample} showValues={showValues} /> :
      <p className="mt-4 text-sm text-muted-foreground">{t(query.status === 'loading' ? 'loading' : 'unavailable')}</p>}
    <FinanceFormDialogShell open={opened} onOpenChange={dialog.onOpenChange} title={title} description={period}
      contentClassName="sm:max-w-2xl" footer={null}
      onCloseAutoFocus={dialog.onCloseAutoFocus}>
      {full.status === 'ready' ? <ActivityList rows={full.data} showValues={showValues} onNavigate={dialog.close} />
        : full.status === 'loading' ? <p role="status">{t('summary.loadingActivity')}</p>
          : <div role="alert">{t('summary.failedActivity')} <Button variant="outline" onClick={() => setAttempt(value => value + 1)}>{t('retry')}</Button></div>}
    </FinanceFormDialogShell>
  </section>;
}
