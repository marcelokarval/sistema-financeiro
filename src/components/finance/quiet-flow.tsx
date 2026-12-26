'use client';

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { isLastDayOfMonth, parseISO } from 'date-fns';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChevronDown, Info, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { QuietAmount, QuietTable } from '@/components/shared/quiet-layout';
import { INTL_LOCALE, type CanonicalLocale } from '@/i18n/config';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';
import { QUICK_FILTERS, quickRange, type DashboardData, type DashboardRange, type PurchaseRangeTarget, type QuickFilterKey } from './dashboard-query';

export type PeriodSelection = { preset: QuickFilterKey | 'custom'; range: DashboardRange };

/** O histórico captura activeElement ao navegar. Só o fechamento da própria abertura
 * pode devolver o foco e emitir o destino, depois de o Radix liberar o portal. */
export function useSummaryDialog(trigger: RefObject<HTMLButtonElement | null>) {
  const origin = useRef<HTMLElement | null>(null);
  const version = useRef(0);
  const [opening, setOpening] = useState(0);
  const [open, setOpen] = useState(false);
  const closing = useRef<{ opening: number; target?: QuietTarget } | null>(null);

  useEffect(() => {
    const invalidate = () => { version.current++; closing.current = null; };
    const unsubscribe = useAppStore.subscribe((next, previous) => {
      // clearTarget apenas consome uma intenção. Uma nova navegação a substitui,
      // mesmo se outro consumidor já a tiver limpado ao fim da animação.
      if (next.currentView !== previous.currentView || (next.target && next.target !== previous.target)) {
        invalidate();
        setOpen(false);
      }
    });
    return () => { unsubscribe(); invalidate(); };
  }, []);

  function launch(source?: HTMLElement | null) {
    origin.current = source ?? trigger.current;
    closing.current = null;
    setOpening(++version.current);
    setOpen(true);
  }
  function close(target?: QuietTarget) {
    if (!open || opening !== version.current || closing.current) return;
    closing.current = { opening, target };
    setOpen(false);
  }
  function onCloseAutoFocus(event: Event) {
    event.preventDefault();
    const pending = closing.current;
    if (!pending || pending.opening !== opening || version.current !== opening) return;
    closing.current = null;
    const source = origin.current?.isConnected ? origin.current : trigger.current;
    if (!source?.isConnected || useAppStore.getState().currentView !== 'dashboard') return;
    source.focus();
    if (pending.target && version.current === opening) useAppStore.getState().navigateTo(pending.target);
  }
  return { launch, close, open, onOpenChange: (next: boolean) => { if (!next) close(); }, onCloseAutoFocus };
}

export const metricClass = 'font-mono tabular-nums tracking-tight mt-1 font-semibold [overflow-wrap:anywhere]';
const dateLabel = (value: string, locale: CanonicalLocale) => new Intl.DateTimeFormat(INTL_LOCALE[locale], {
  year: 'numeric', month: '2-digit', day: '2-digit',
}).format(parseISO(value));

export function periodLabel({ from, to }: DashboardRange, locale: CanonicalLocale) {
  if (from.endsWith('-01') && from.slice(0, 7) === to.slice(0, 7) && isLastDayOfMonth(parseISO(to))) {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale], { month: 'long', year: 'numeric' }).format(parseISO(from));
  }
  return `${dateLabel(from, locale)} – ${dateLabel(to, locale)}`;
}

export function PeriodPicker({ selection, onChange, retry }: {
  selection: PeriodSelection; onChange: (value: PeriodSelection) => void; retry: () => void;
}) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const formId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(selection.range);
  const invalid = draft.to && draft.from && draft.to < draft.from;
  const apply = (value: PeriodSelection) => { onChange(value); setOpen(false); };
  return <>
    <button ref={trigger} type="button" aria-haspopup="dialog" data-quiet-focus="period"
      className="flex flex-wrap items-center justify-center gap-2 border bg-secondary px-2.5 py-1.5 text-[.83rem] font-medium"
      onClick={() => { setDraft(selection.range); setOpen(true); }}>
      <CalendarDays aria-hidden="true" size={16} /><span>{periodLabel(selection.range, locale)}</span><ChevronDown aria-hidden="true" size={16} />
    </button>
    <FinanceFormDialogShell open={open} title={t('summary.changePeriod')} description={t('summary.periodScope')}
      onOpenChange={setOpen} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}
      footer={<><Button variant="outline" onClick={() => setOpen(false)}>{shared('cancel')}</Button>
        <Button type="submit" form={formId} disabled={!draft.from || !draft.to || !!invalid}>{t('customPeriod.apply')}</Button></>}>
      <div className="quiet-actions" role="group" aria-label={t('periodGroupAriaLabel')}>
        {QUICK_FILTERS.map(({ key }) => <Button key={key} variant={selection.preset === key ? 'secondary' : 'outline'}
          aria-pressed={selection.preset === key} onClick={() => apply({ preset: key, range: quickRange(key) })}>{t(`filters.${key}`)}</Button>)}
      </div>
      <form id={formId} className="quiet-filter-fields my-5" onSubmit={event => {
        event.preventDefault();
        if (draft.from && draft.to && !invalid) apply({ preset: 'custom', range: draft });
      }}>
        {(['from', 'to'] as const).map(field => <label key={field} className="grid min-w-0 gap-1.5 text-sm">{t(`customPeriod.${field}`)}
          <input type="date" className="min-w-0 rounded-md border px-2" required min="1900-01-01" max="2100-12-31" value={draft[field]}
            aria-invalid={!!invalid} aria-describedby={invalid ? `${formId}-error` : undefined}
            onChange={event => setDraft({ ...draft, [field]: event.target.value })} /></label>)}
        {invalid && <p className="col-span-full text-sm text-destructive" id={`${formId}-error`} role="alert">{t('customPeriod.invalidRange')}</p>}
      </form>
      <Button variant="ghost" onClick={() => { retry(); setOpen(false); }}><RefreshCw aria-hidden="true" />{t('refreshAriaLabel')}</Button>
    </FinanceFormDialogShell>
  </>;
}

function MonthlySeries({ trend, range }: { trend: DashboardData['monthlyTrend']; range: DashboardRange }) {
  const t = useSafeTranslations('dashboard');
  const locale = useSafeLocale();
  const start = `${trend[0].monthKey ?? range.from.slice(0, 7)}-01`;
  const max = Math.max(1, ...trend.flatMap(row => [row.income, row.expense]));
  const points = (key: 'income' | 'expense') => trend.map((row, index) => `${5 + 490 * index / (trend.length - 1)},${125 - 115 * row[key] / max}`).join(' ');
  return <>
    {trend.length > 1 && <svg role="img" aria-label={t('flow.title')} className="my-3 h-[116px] w-full sm:h-[148px]" viewBox="0 0 500 134" preserveAspectRatio="none">
      {[10, 48, 86, 125].map(y => <path key={y} d={`M0 ${y}H500`} stroke="var(--ds-border)" />)}
      <polyline points={points('income')} stroke="var(--ds-accent-positive)" strokeWidth="2.6" fill="none" />
      <polyline points={points('expense')} stroke="var(--ds-accent-danger)" strokeWidth="2.6" strokeDasharray="6 4" fill="none" />
    </svg>}
    <div className="flex justify-between text-xs text-muted-foreground"><span>{dateLabel(start, locale)}</span><span>{dateLabel(range.to, locale)}</span></div>
    <p className="mt-1.5 text-xs text-muted-foreground">{trend.length === 1 ? t('flow.caption') : t('summary.series', { from: dateLabel(start, locale) })}</p>
    <details className="mt-2 text-sm"><summary className="cursor-pointer py-2 font-medium">{t('flow.tableSummary')}</summary>
      <QuietTable label={t('flow.title')} rows={trend} rowKey={row => row.monthKey ?? row.month} columns={[
        { key: 'month', label: t('flow.monthColumn'), render: row => row.month },
        { key: 'income', label: t('flow.income'), sensitive: true, align: 'end', render: row => <QuietAmount value={row.income} /> },
        { key: 'expense', label: t('flow.expense'), sensitive: true, align: 'end', render: row => <QuietAmount value={row.expense} /> },
      ]} />
    </details>
  </>;
}

export function QuietFlow({ data, range, showValues, loading }: {
  data: DashboardData | null; range: DashboardRange; showValues: boolean; loading?: boolean;
}) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useSummaryDialog(trigger);
  const purchases: PurchaseRangeTarget = { view: 'purchases', from: range.from, to: range.to };
  const net = data ? data.monthIncome - data.monthExpense : null;
  const multi = range.from.slice(0, 7) !== range.to.slice(0, 7);
  const max = data ? Math.max(1, data.monthIncome, data.monthExpense) : undefined;
  const money = (value: number) => showValues ? currencyFmt(value, locale) : shared('maskedValue');
  const unavailable = <p className="text-xs text-muted-foreground">{t(loading ? 'loading' : 'unavailable')}</p>;
  return <>
    {/* O acionador e o portal precisam sobreviver à releitura até onCloseAutoFocus. */}
    <dl className="my-[18px] grid gap-3.5" aria-label={t('flow.title')}>
      {(['income', 'expense'] as const).map(key => {
        const income = key === 'income';
        const value = income ? data?.monthIncome : data?.monthExpense;
        return <div key={key} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          <dt className="flex items-center gap-1.5 text-sm">
            {income ? <><ArrowDownLeft size={16} aria-hidden="true" />{t('flow.income')}</> :
              <button type="button" ref={trigger} data-quiet-focus="summary-expenses" className="-my-2 flex items-center gap-1.5 text-primary" aria-haspopup="dialog" onClick={() => dialog.launch()}>
                <ArrowUpRight size={16} aria-hidden="true" />{t('flow.expense')}<Info size={14} aria-hidden="true" />
              </button>}
          </dt>
          <dd className={cn(metricClass, 'text-xl sm:text-2xl')}><span className={cn('block text-base', income ? 'text-(--ds-accent-positive)' : 'text-(--ds-accent-danger)')}>{value == null ? '—' : money(value)}</span></dd>
          {value != null && !multi && showValues && <FinanceProgress label={t(`flow.${key}`)} className="basis-full" trackClassName="h-[11px]" value={value} max={max}
            showHeader={false} tone={income ? 'positive' : 'danger'} valueText={money(value)} />}
        </div>;
      })}
    </dl>
    <p className="sr-only">{t('metrics.periodExpense.caption')}</p>
    {!data ? unavailable : !showValues ? <p className="text-xs text-muted-foreground">{t('flow.hidden')}</p> : <>
      {multi && data.monthlyTrend.length > 0 && <MonthlySeries trend={data.monthlyTrend} range={range} />}
      {multi && !data.monthlyTrend.length && <p className="text-sm text-muted-foreground">{t('flow.empty')}</p>}
      {data.monthlyTrend.length > 0 && data.monthlyTrend.every(row => !row.income && !row.expense) &&
        <p className="text-xs text-muted-foreground">{t('flow.zeroedNote')}</p>}
    </>}
    {net != null && <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm font-semibold">
      {t('summary.net')}<span className={cn('quiet-amount text-xl', showValues && (net < 0 ? 'text-(--ds-accent-danger)' : 'text-(--ds-accent-positive)'))}>
        {showValues && net > 0 && '+'}{money(net)}</span>
    </div>}
    <FinanceFormDialogShell open={dialog.open} onOpenChange={dialog.onOpenChange} title={t('summary.composition')} description={periodLabel(range, locale)}
      onCloseAutoFocus={dialog.onCloseAutoFocus}
      footer={<Button variant="secondary" onClick={() => dialog.close(purchases)}>{t('summary.periodPurchases')}</Button>}>
      {data ? <dl className="grid gap-3 text-sm">{([['transactions', data.expenseTransactions], ['purchases', data.expensePurchases], ['total', data.monthExpense]] as const).map(([key, value]) =>
        <div key={key} className="flex flex-wrap justify-between gap-2"><dt>{t(`summary.${key}`)}</dt><dd className="quiet-amount">{value == null ? '—' : money(value)}</dd></div>)}</dl> : unavailable}
      <p className="mt-4 text-sm text-muted-foreground">{t('summary.compositionNote')}</p>
    </FinanceFormDialogShell>
  </>;
}
