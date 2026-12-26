'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Activity, Calculator, CalendarDays, ChartColumn, ChartPie, ChevronDown, ChevronRight, Download, ReceiptText, Repeat2, Sparkles, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuietHeading } from '@/components/shared/quiet-layout';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { INTL_LOCALE } from '@/i18n/config';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, percentFmt } from '@/lib/helpers';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { BudgetGoalsWidget, createBudgetGoalOperations, type BudgetGoalOperations } from './budget-goals';
import { FinancialHealthScore } from './financial-health-score';
import { UpcomingBills } from './upcoming-bills';
import { MonthlyBudgetTracker } from './monthly-budget-tracker';
import { QuietActivity } from './quiet-activity';
import { metricClass, PeriodPicker, QuietFlow, type PeriodSelection } from './quiet-flow';
import { useQuietHistoryState } from './sidebar';
import { currentDashboardResult, dashboardMetrics, fetchDashboard, observeQuery, quickRange, type DashboardData, type DashboardRange, type DashboardResult, type QueryResult } from './dashboard-query';

const panel = 'quiet-panel min-w-0 rounded-(--ds-radius-lg) border bg-card p-(--ds-space)';
const disclosure = 'cursor-pointer rounded-sm py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';
const muted = 'text-xs leading-relaxed text-muted-foreground';
const shortcuts = [['activity', Activity], ['budget', ChartPie], ['agenda', CalendarDays]] as const;

function jumpTo(id: 'activity' | 'budget' | 'agenda') {
  const section = document.getElementById(id);
  if (id === 'agenda') section?.querySelector<HTMLButtonElement>('[aria-haspopup="dialog"]')?.click();
  else {
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
  }
}

export function DashboardView({ children, refreshCounter = 0, budgetOperations }: {
  children?: ReactNode; refreshCounter?: number; budgetOperations?: BudgetGoalOperations;
} = {}) {
  const t = useSafeTranslations('dashboard');
  const locale = useSafeLocale();
  const [request, setRequest] = useQuietHistoryState<PeriodSelection>('summary-period', () => ({ preset: 'month', range: quickRange('month') }));
  const [settled, setSettled] = useState<DashboardResult | null>(null);
  const target = useAppStore(state => state.target);
  const showValues = useAppStore((state) => state.showValues);
  const query = currentDashboardResult(request, settled, refreshCounter);
  const retry = () => setRequest(current => ({ ...current }));

  useLayoutEffect(() => {
    // O Recharts mede eixos fora da árvore React e deixa o último texto no body.
    function clearMeasurement() {
      const span = document.getElementById('recharts_measurement_span');
      if (span) span.textContent = '';
    }
    if (!showValues) clearMeasurement();
    return clearMeasurement;
  }, [showValues]);

  useEffect(() => {
    void locale;
    return observeQuery(signal => fetchDashboard(request.range, signal), result => setSettled({ request, refreshCounter, result }));
  }, [request, refreshCounter, locale]);

  useEffect(() => {
    if (target?.view !== 'dashboard' || target.tool !== 'activity' || query.status !== 'ready') return;
    if (useAppStore.getState().target !== target) return;
    jumpTo('activity');
    useAppStore.getState().clearTarget();
  }, [target, query.status]);

  return <>
    <QuietHeading title={t('title')} description={new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: 'long' }).format(new Date())}
      className="max-sm:mb-2 max-sm:[&>.quiet-actions]:justify-between max-sm:[&>.quiet-actions]:gap-1"
      actions={shortcuts.map(([id, Icon]) => <button key={id} type="button" aria-controls={id} data-quiet-focus={`jump-${id}`}
        onClick={() => jumpTo(id)} className="flex items-center justify-center gap-2 px-2 text-[.83rem] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground max-sm:px-0.5 max-sm:text-xs max-[365px]:gap-1">
        <Icon size={17} aria-hidden="true" className="max-[365px]:hidden" />{t(`summary.${id}`)}
      </button>)} />
    <DashboardContent query={query} range={request.range} showValues={showValues} retry={retry} refreshCounter={refreshCounter} budgetOperations={budgetOperations}
      picker={<PeriodPicker selection={request} onChange={setRequest} retry={retry} />}>
      {children}
    </DashboardContent>
  </>;
}

export function DashboardContent({ query, showValues, retry, children, refreshCounter = 0, range, picker, budgetOperations: owner }: {
  query: QueryResult<DashboardData>; showValues: boolean; retry: () => void; children?: ReactNode; refreshCounter?: number;
  range?: DashboardRange; picker?: ReactNode; budgetOperations?: BudgetGoalOperations;
}) {
  const t = useSafeTranslations('dashboard');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const [budgetOperations] = useState(() => owner ?? createBudgetGoalOperations());
  const data = query.status === 'ready' ? query.data : null;
  const period = range ?? quickRange('month');
  const balance = data && (showValues ? currencyFmt(data.totalBalance, locale) : shared('maskedValue'));
  const multi = period.from.slice(0, 7) !== period.to.slice(0, 7);
  return <div className="grid min-w-0 gap-3.5 min-[901px]:gap-5">
    <div className="grid min-w-0 gap-3.5 min-[1051px]:grid-cols-[minmax(0,1.52fr)_minmax(0,1fr)] min-[1051px]:grid-rows-[auto_1fr] min-[1051px]:gap-x-5 min-[1051px]:gap-y-0">
      <section aria-label={t('metrics.sectionAriaLabel')} aria-busy={query.status === 'loading'}
        className={cn(panel, 'min-[1051px]:rounded-b-none min-[1051px]:border-b-0 min-[1051px]:pb-0')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[.72rem] font-semibold tracking-wider text-muted-foreground uppercase"><Wallet aria-hidden="true" size={17} />{t('summary.now')}</h2>
          <button type="button" className="flex items-center gap-1 text-[.83rem] font-medium text-primary" data-quiet-focus="summary-accounts"
            onClick={() => useAppStore.getState().navigateTo({ view: 'accounts' })}>{t('summary.accounts')}<ChevronRight size={15} aria-hidden="true" /></button>
        </div>
        {query.status === 'loading' && <p className={muted} role="status">{t('loading')}</p>}
        {query.status === 'error' && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm text-destructive">{t('error')}</p>
          <Button variant="outline" onClick={retry}>{t('retry')}</Button></div>}
        <dl className="min-[1051px]:border-b min-[1051px]:pb-[21px]">
          <dt className="sr-only">{t('metrics.totalBalance.label')}</dt>
          <dd className={cn(metricClass, 'text-4xl sm:text-5xl')}>
            <span className={cn('block font-semibold leading-[1.18] tracking-[-.066em]', balance && balance.length > 15 ? 'text-[clamp(1.05rem,5vw,2rem)]' : 'text-[clamp(1.8rem,8vw,2.2rem)] min-[901px]:text-[clamp(1.9rem,3vw,2.85rem)]')}>
              {balance?.startsWith('R$ ') ? <><span className="text-[65%] font-medium tracking-tight text-muted-foreground">R$</span> {balance.slice(3)}</> : balance ?? '—'}
            </span>
          </dd>
          <dd className="mt-1.5 text-sm text-muted-foreground">{t('summary.balance')}</dd>
        </dl>
      </section>
      <div className="min-w-0 min-[1051px]:col-start-2 min-[1051px]:row-span-2 min-[1051px]:row-start-1"><UpcomingBills showValues={showValues} refreshCounter={refreshCounter} expanded={multi && showValues} /></div>
      <section className={cn(panel, 'min-[1051px]:rounded-t-none min-[1051px]:border-t-0 min-[1051px]:pt-[19px]')}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold tracking-tight">{t('summary.period')}</h2>{picker}</div>
        <QuietFlow data={data} range={period} showValues={showValues} loading={query.status === 'loading'} />
      </section>
    </div>
    <div className="grid min-w-0 gap-3.5 min-[1051px]:grid-cols-[minmax(0,1.52fr)_minmax(0,1fr)] min-[1051px]:gap-5">
      <QuietActivity query={query} range={period} showValues={showValues} refreshCounter={refreshCounter} />
      <MonthlyBudgetTracker showValues={showValues} refreshCounter={refreshCounter} />
    </div>
    <SummaryTools />
    <details id="summary-details" className={panel}>
      <summary className={disclosure}>{t('moreDetails')}</summary>
      <div className="mt-5 grid min-w-0 gap-4">
        {data && <DashboardDetails data={data} showValues={showValues} />}
        {showValues && <>
          {/* Preservar a identidade do painel inicial; só a leitura varia a cada evento. */}
          <FinancialHealthScore key="FinancialHealthScore-1" refreshCounter={refreshCounter} showValues={showValues} />
          <BudgetGoalsWidget showValues={showValues} refreshCounter={refreshCounter} operations={budgetOperations} />
          {children}
        </>}
        {!showValues && <RevealWidgets />}
      </div>
    </details>
  </div>;
}

function RevealWidgets() {
  const t = useSafeTranslations('dashboard');
  const { guard } = useQuietPrivacy();
  return <Button variant="outline" onClick={() => guard(() => document.querySelector<HTMLElement>('#summary-details > summary')?.focus())}>{t('showValues')}</Button>;
}

function SummaryTools() {
  const t = useSafeTranslations('shell.quickActions');
  const nav = useSafeTranslations('shell.navigation');
  const { guard } = useQuietPrivacy();
  const navigate = useAppStore(state => state.navigateTo);
  const tools = [['calendar', CalendarDays], ['recurring', Repeat2], ['reports', ChartColumn], ['receipts', ReceiptText], ['projection', Calculator], ['advisor', Sparkles]] as const;
  return <section className={panel}>
    <h2 className="mb-4 text-lg font-semibold tracking-tight">{nav('tools')}</h2>
    <div className="quiet-actions max-sm:grid max-sm:grid-cols-2">
      {tools.map(([tool, Icon]) => <Button key={tool} variant="secondary" data-quiet-focus={`summary-${tool}`} onClick={() => navigate({ view: 'dashboard', tool })}>
        <Icon aria-hidden="true" />{t(tool)}
      </Button>)}
      <Button variant="secondary" data-quiet-focus="summary-csv" onClick={() => guard(() => { window.open('/api/export?type=transactions&format=csv', '_blank', 'noopener'); })}>
        <Download aria-hidden="true" />{t('transactionCsv')}
      </Button>
    </div>
  </section>;
}

function Panel({ title, caption, children }: { title: string; caption: string; children: ReactNode }) {
  return <section className={panel} aria-label={title}>
    <h3 className="text-base font-semibold">{title}</h3><p className={muted}>{caption}</p><div className="mt-4">{children}</div>
  </section>;
}

function DashboardDetails({ data, showValues }: { data: DashboardData; showValues: boolean }) {
  const t = useSafeTranslations('dashboard.details');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const metrics = dashboardMetrics(data);
  const money = (amount: number) => showValues ? currencyFmt(amount, locale) : shared('maskedValue');
  const text = (value: string) => showValues ? value : maskQuietText(value);
  const pct = (value: number, precision = 0) => showValues ? percentFmt(value, locale, { precision, signed: false }) : '•••';
  const change = (label: string, value?: number) => value === undefined ? null : <span className={muted}> · {label}: {pct(value, 1)}</span>;
  return <>
    <Panel title={t('otherMetrics.title')} caption={t('otherMetrics.caption')}>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
        <div><dt>{t('otherMetrics.cardBill')}</dt><dd className="quiet-amount">{money(data.totalCardBalance)}</dd><dd className={muted}>{t('otherMetrics.cardUsage', { usage: pct(metrics.cardUsage), available: money(metrics.cardAvailable) })}</dd></div>
        <div><dt>{t('otherMetrics.accountsMinusBills')}</dt><dd className="quiet-amount">{money(metrics.assetsEstimate)}{change(t('variations.net'), metrics.variations?.net)}</dd></div>
        <div><dt>{t('otherMetrics.periodIncome')}</dt><dd className="quiet-amount">{money(data.monthIncome)}</dd><dd className={muted}>{showValues && `${t(metrics.net >= 0 ? 'otherMetrics.surplus' : 'otherMetrics.deficit')}: ${money(Math.abs(metrics.net))} · `}{t('otherMetrics.savingsLabel')}: {pct(metrics.savingsRate)}</dd></div>
        <div><dt>{t('otherMetrics.recentPurchasesCount')}</dt><dd>{data.recentPurchases.length}{change(t('variations.expense'), metrics.variations?.expense)}</dd></div>
        <div><dt>{t('otherMetrics.recentTransactionsCount')}</dt><dd>{data.recentTransactions.length}{change(t('variations.volume'), metrics.variations?.volume)}</dd></div>
        <div><dt>{t('otherMetrics.dailyAverage')}</dt><dd className="quiet-amount">{money(metrics.daily)}{change(t('variations.daily'), metrics.variations?.daily)}</dd><dd className={muted}>{t('otherMetrics.dailyAverageCaption')}</dd></div>
      </dl>
      {data.monthlyTrend.length >= 2 && <details className="mt-4">
        <summary className={disclosure}>{t('monthlyComparison.summary')}</summary>
        <ul className="mt-2 divide-y text-xs">{data.monthlyTrend.map((month, index) => {
          const prev = data.monthlyTrend[index - 1];
          const income = prev && prev.income > 0 ? ((month.income - prev.income) / prev.income) * 100 : 0;
          const expense = prev && prev.expense > 0 ? ((month.expense - prev.expense) / prev.expense) * 100 : 0;
          return <li className="flex flex-wrap gap-x-4 gap-y-1 py-2" key={month.monthKey ?? month.month}><span>{month.month}</span><span>{t('monthlyComparison.income', { value: pct(income) })}</span><span>{t('monthlyComparison.expense', { value: pct(expense) })}</span><span>{t('monthlyComparison.balance', { value: money(month.income - month.expense) })}</span></li>;
        })}</ul>
      </details>}
    </Panel>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={t('expenseByCategory.title')} caption={t('expenseByCategory.caption')}>
        {data.expenseByCategory.length ? <ul className="divide-y">{data.expenseByCategory.map(category => <li key={category.categoryId} className="flex flex-wrap justify-between gap-x-4 py-2 text-sm"><span className="break-words">{text(category.categoryName)}</span><span className="quiet-amount">{money(category.total)}</span></li>)}</ul> : <p className={muted}>{t('expenseByCategory.empty')}</p>}
      </Panel>
      <Panel title={t('accountBalances.title')} caption={t('accountBalances.caption')}>
        {data.accountBalances.length ? <ul className="divide-y">{data.accountBalances.map(account => <li key={account.accountId} className="flex flex-wrap justify-between gap-x-4 py-2 text-sm"><span className="break-words">{text(account.accountName)}</span><span className="quiet-amount">{money(account.balance)}</span></li>)}</ul> : <p className={muted}>{t('accountBalances.empty')}</p>}
      </Panel>
    </div>
    <Panel title={t('recentPurchases.title')} caption={t('recentPurchases.caption')}>
      {data.recentPurchases.length ? <ul className="divide-y">{data.recentPurchases.map(purchase => (
        <li key={purchase.id} className="py-2"><details>
          <summary className={cn(disclosure, 'group flex list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden')}>
            <span className="min-w-0 flex-1 basis-36 break-words">{text(purchase.merchant)}<span className={cn('block', muted)}>{formatPurchaseDate(purchase.date, 'date', locale)}{purchase.card && ` · ${text(purchase.card.name)}`} · {t('recentPurchases.itemCount', { count: purchase.items.length })}</span></span>
            <span className="quiet-amount">{money(purchase.totalAmount)}</span><ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
          </summary>
          {purchase.items.length ? <ul className="mt-2 border-l pl-3">{purchase.items.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-x-3 py-1 text-xs"><span className="break-words">{item.quantity}× {text(item.name)}</span><span className="quiet-amount">{money(item.totalPrice)}</span></li>)}</ul> : <p className={cn(muted, 'mt-2')}>{t('recentPurchases.noItems')}</p>}
        </details></li>))}</ul> : <p className={muted}>{t('recentPurchases.empty')}</p>}
    </Panel>
  </>;
}
