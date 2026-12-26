'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ChevronRight, CircleAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { INTL_LOCALE } from '@/i18n/config';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt } from '@/lib/helpers';
import { formatPurchaseDate, purchaseDateForInput } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';
import { observeQuery, type QueryResult, type SettledQuery } from './dashboard-query';
import { useSummaryDialog } from './quiet-flow';

interface Bill {
  id: string;
  recordId?: string;
  childId?: string;
  installmentNumber?: number;
  installmentCount?: number;
  parentStatus?: string;
  type: 'installment' | 'consortium' | 'card' | 'recurring';
  title: string;
  amount: number;
  dueDate: string;
  daysUntilDue: number;
  status: 'overdue' | 'urgent' | 'upcoming' | 'later';
  source: string;
}

interface UpcomingBillsData {
  bills: Bill[];
  summary: { thisWeek: { count: number; amount: number }; thisMonth: { count: number; amount: number }; totalAmount: number };
}

export function billTarget({ type, recordId: id, childId, id: entryId }: Bill): QuietTarget | null {
  if (!id?.trim()) return null;
  if (type === 'card') return { view: 'cards', id };
  if (type === 'recurring') return { view: 'dashboard', tool: 'recurring', id };
  if (!childId?.trim() || childId !== entryId) return null;
  if (type === 'installment') return { view: 'installments', id, childId };
  if (type === 'consortium') return { view: 'consortiums', id, childId };
  return null;
}

const smallText = 'text-xs leading-relaxed text-muted-foreground';
const link = 'inline-flex items-center justify-center gap-1 font-medium text-[.83rem] text-primary hover:underline';
const sum = (bills: Bill[]) => bills.reduce((total, bill) => total + bill.amount, 0);

export function UpcomingBills({ showValues = true, refreshCounter = 0, expanded = false }: { showValues?: boolean; refreshCounter?: number; expanded?: boolean } = {}) {
  const locale = useSafeLocale();
  const [request, setRequest] = useState(0);
  const key = `${request}-${refreshCounter}-${locale}`;
  const [settled, setSettled] = useState<{ key: string; result: SettledQuery<UpcomingBillsData> } | null>(null);
  const query = settled?.key === key ? settled.result : { status: 'loading' as const };
  const refresh = () => setRequest(current => current + 1);
  useEffect(() => observeQuery(async signal => {
    const response = await fetch('/api/upcoming-bills', { signal });
    if (!response.ok) throw new Error(`Upcoming bills unavailable (${response.status})`);
    const data: UpcomingBillsData = await response.json();
    if (!Array.isArray(data?.bills) || !data.summary?.thisMonth || !data.summary.thisWeek || !Number.isFinite(data.summary.totalAmount)
      || data.bills.some(bill => !Number.isFinite(bill.amount) || !Number.isInteger(bill.daysUntilDue) || !purchaseDateForInput(bill.dueDate))) {
      throw new Error('Invalid upcoming bills data');
    }
    return data;
  }, result => setSettled({ key, result })), [key]);
  return <UpcomingBillsPanel query={query} refresh={refresh} showValues={showValues} expanded={expanded} />;
}

export function UpcomingBillsPanel({ query, refresh, showValues, referenceDate, expanded }: {
  query: QueryResult<UpcomingBillsData>; refresh: () => void; showValues: boolean; referenceDate?: Date; expanded?: boolean;
}) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const actions = useSafeTranslations('shell.quickActions');
  const locale = useSafeLocale();
  const target = useAppStore(state => state.target);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useSummaryDialog(trigger);
  const launch = () => {
    const active = document.activeElement;
    dialog.launch(active instanceof HTMLElement && active.matches('[data-quiet-focus="jump-agenda"], [data-quiet-focus="all-bills"], [data-quiet-focus="first-overdue"]') ? active : trigger.current);
  };
  useEffect(() => {
    if (target?.view !== 'dashboard' || target.tool !== 'agenda' || query.status !== 'ready' || useAppStore.getState().target !== target) return;
    trigger.current?.click();
    useAppStore.getState().clearTarget();
  }, [target, query.status, trigger]);
  const bills = query.status === 'ready' ? query.data.bills : [];
  const late = bills.filter(bill => bill.daysUntilDue < 0);
  const first = late.length && billTarget(late[0]);
  const money = (value: number) => showValues ? currencyFmt(value, locale) : shared('maskedValue');
  const navigate = (next: QuietTarget) => useAppStore.getState().navigateTo(next);
  const status = query.status === 'loading' ? <p role="status" className={smallText}>{t('upcomingBills.loading')}</p> : query.status === 'error' ?
    <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{t('upcomingBills.error')}</p><Button size="sm" variant="outline" onClick={refresh}>{t('retry')}</Button></div>
    : !bills.length && <p className={smallText}>{t('upcomingBills.empty')}</p>;
  return <section id="agenda" aria-label={t('upcomingBills.title')} className="quiet-panel flex h-full min-w-0 flex-col rounded-(--ds-radius-lg) border bg-card p-(--ds-space)">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 sm:mb-3">
      <div><h2 className="text-lg font-semibold tracking-tight">{t('summary.due')}</h2>
        <p className={smallText}>{t('upcomingBills.totals.next30Days')}</p></div>
      <button ref={trigger} type="button" className={link} aria-haspopup="dialog" onClick={launch} data-quiet-focus="open-agenda">
        {t('summary.viewAgenda')}<ChevronRight aria-hidden="true" size={15} />
      </button>
    </div>
    {status}
    {!!late.length && <button type="button" data-quiet-focus="first-overdue" onClick={first ? () => navigate(first) : launch}
      className="flex w-full flex-wrap items-center justify-between gap-1 bg-[color-mix(in_srgb,currentColor_9%,transparent)] px-3 py-3 text-[.83rem] font-medium text-(--ds-accent-danger)">
      <CircleAlert size={17} aria-hidden="true" />
      <span>{t('summary.lateCount', { count: numberFmt(late.length, locale) })} · <span className="quiet-amount">{money(sum(late))}</span></span>
      <ArrowRight size={17} aria-hidden="true" />
    </button>}
    <BillList preview bills={bills.slice(0, expanded ? 6 : 4)} showValues={showValues} navigate={navigate} />
    {bills.length > 2 && <button type="button" className={cn(link, 'mt-auto self-center')} onClick={launch} data-quiet-focus="all-bills">
      {t('summary.allBills', { count: numberFmt(bills.length, locale) })}<ChevronRight aria-hidden="true" size={15} />
    </button>}
    <FinanceFormDialogShell open={dialog.open} title={t('summary.agenda')} description={t('upcomingBills.subtitle')} contentClassName="sm:max-w-2xl"
      onOpenChange={dialog.onOpenChange} onCloseAutoFocus={dialog.onCloseAutoFocus}
      footer={<><Button variant="outline" onClick={refresh}><RefreshCw aria-hidden="true" />{t('upcomingBills.refreshAriaLabel')}</Button>
        <Button onClick={() => dialog.close({ view: 'dashboard', tool: 'calendar' })}><CalendarDays aria-hidden="true" />{actions('calendar')}</Button></>}>
      {status}
      {query.status === 'ready' && <AgendaDetails data={query.data} referenceDate={referenceDate} showValues={showValues} navigate={dialog.close} />}
    </FinanceFormDialogShell>
  </section>;
}

export function AgendaDetails({ data, referenceDate = new Date(), showValues, navigate }: {
  data: UpcomingBillsData; referenceDate?: Date; showValues: boolean; navigate: (target: QuietTarget) => void;
}) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const money = (value: number) => showValues ? currencyFmt(value, locale) : shared('maskedValue');
  const month = purchaseDateForInput(undefined, referenceDate).slice(0, 7);
  const { bills, summary } = data;
  const groups = [
    { label: t('upcomingBills.groups.overdue'), rows: bills.filter(bill => bill.daysUntilDue < 0) },
    { label: t('upcomingBills.days.today'), rows: bills.filter(bill => bill.daysUntilDue === 0) },
    { label: t('summary.next'), rows: bills.filter(bill => bill.daysUntilDue > 0) },
    { label: t('upcomingBills.groups.urgent'), rows: bills.filter(bill => bill.status === 'urgent') },
    { label: t('upcomingBills.groups.thisMonth'), rows: bills.filter(bill => bill.daysUntilDue >= 0 && purchaseDateForInput(bill.dueDate).startsWith(month)) },
  ];
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">{t('summary.cardScope')}</p>
    {groups.map(({ label, rows }, index) => rows.length ? <details key={label} open={index < 3} className="border-t pt-2">
      <summary className="cursor-pointer py-2 text-sm font-semibold">{label} ({numberFmt(rows.length, locale)}) · <span className="quiet-amount">{money(sum(rows))}</span></summary>
      <BillList bills={rows} showValues={showValues} navigate={navigate} />
    </details> : null)}
    <h3 className="font-semibold">{t('upcomingBills.totals.summary')}</h3>
    <dl className="grid gap-2 text-sm">{([
      ['thisWeek', summary.thisWeek], ['thisMonth', summary.thisMonth], ['next30Days', { count: bills.length, amount: summary.totalAmount }],
    ] as const).map(([key, total]) => <div key={key} className="flex flex-wrap justify-between gap-x-2">
      <dt>{t(`upcomingBills.totals.${key}`)} ({numberFmt(total.count, locale)})</dt><dd className="quiet-amount">{money(total.amount)}</dd>
    </div>)}</dl>
  </div>;
}

function BillList({ bills, showValues, navigate, preview }: { bills: Bill[]; showValues: boolean; navigate: (next: QuietTarget) => void; preview?: boolean }) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const types = useSafeTranslations('installments.planTypes');
  const plans = useSafeTranslations('installments.planStatus');
  const consortiums = useSafeTranslations('consortiums.status');
  const locale = useSafeLocale();
  const month = new Intl.DateTimeFormat(INTL_LOCALE[locale], { month: 'short', timeZone: 'UTC' });
  const source = (bill: Bill) => {
    const status = bill.parentStatus;
    if (bill.type === 'consortium') {
      const state = status === 'ACTIVE' || status === 'CONTEMPLATED' || status === 'COMPLETED' || status === 'CANCELLED'
        ? consortiums(status) : '—';
      return t('summary.consortiumStatus', { state });
    }
    if (bill.type === 'installment') {
      const state = status === 'ACTIVE' || status === 'OVERDUE' || status === 'COMPLETED' || status === 'CANCELLED'
        ? plans(status) : '—';
      const type = bill.source;
      const name = type === 'LOAN' || type === 'FINANCING' || type === 'CARD_INSTALLMENT' || type === 'PERSONAL' || type === 'RENTAL'
        ? types(type) : t('summary.plan');
      return `${name} · ${t('summary.planStatus', { state })}`;
    }
    return showValues ? bill.source : maskQuietText(bill.source);
  };
  return <ul className={cn('divide-y', preview && 'flex-1 max-[900px]:[&>li:nth-child(n+3)]:hidden')}>
    {bills.map(bill => {
      const { daysUntilDue: days, installmentNumber, installmentCount } = bill;
      const target = billTarget(bill);
      const day = purchaseDateForInput(bill.dueDate);
      const tone = days < 0 ? 'text-(--ds-accent-danger)' : days === 0 ? 'text-(--ds-accent-warning)' : 'text-muted-foreground';
      const caption = bill.type === 'card' ? t('summary.card') : bill.type === 'recurring' ? t('summary.recurring') :
        t(bill.type === 'installment' ? 'summary.installment' : 'summary.consortium', { number: installmentNumber ?? '—', count: installmentCount ?? '—' });
      const state = days < 0 ? t('summary.overdue') : days === 0 ? t('upcomingBills.days.today') : days === 1 ? t('upcomingBills.days.tomorrow') : t('upcomingBills.days.inDays', { count: days });
      return <li key={`${bill.type}-${bill.id}`}>
        <button type="button" className="quiet-row flex w-full flex-wrap items-center gap-x-2 gap-y-1 py-[11px] text-left hover:bg-muted/40 sm:gap-x-3 sm:py-[13px]"
          disabled={!target} onClick={() => target && navigate(target)} data-quiet-focus={`due-${bill.type}-${bill.id}`}>
          <time dateTime={day} className={cn('grid min-w-10 shrink-0 place-items-center rounded-lg bg-secondary py-1 text-[.65rem] font-semibold uppercase', tone)}>
            <span className="sr-only">{formatPurchaseDate(bill.dueDate, 'date', locale)}</span>
            <span aria-hidden="true" className="font-mono text-[1.07rem] leading-tight">{day.slice(-2)}</span>
            <span aria-hidden="true">{month.format(new Date(day)).replace('.', '')}</span>
          </time>
          <span className="min-w-0 flex-1 basis-28 text-sm font-semibold max-[365px]:basis-24">
            {showValues ? bill.title : maskQuietText(bill.title)}
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{caption}</span>
            {!preview && <span className="block text-xs font-normal text-muted-foreground">{source(bill)} · {formatPurchaseDate(bill.dueDate, 'date', locale)}</span>}
            {!target && <span className="block text-xs font-normal text-muted-foreground">{t('summary.noOrigin')}</span>}
          </span>
          <span className="ml-auto text-right text-sm max-[365px]:text-[.8rem]">
            <span className="quiet-amount font-semibold whitespace-nowrap">{showValues ? currencyFmt(bill.amount, locale) : shared('maskedValue')}</span>
            <span className={cn('mt-0.5 block text-xs', tone, preview && days > 0 && 'sr-only')}>{state}</span>
          </span>
          {target && <ChevronRight size={15} className="text-muted-foreground max-[900px]:hidden" aria-hidden="true" />}
        </button>
      </li>;
    })}
  </ul>;
}
