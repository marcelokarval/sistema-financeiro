'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, type MouseEvent } from 'react';
import {
  Plus,
  ArrowLeft,
  Check,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  currencyFmt,
  dateFmt,
  rateFmt,
} from '@/lib/helpers';
import { cn } from '@/lib/utils';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { createInstallmentSelection, type InstallmentPlan, type InstallmentSelection } from '@/lib/installment-selection';
import { useAppStore } from '@/lib/store';
import { toast } from 'sonner';
import {
  buildInstallmentPlanTypes,
  INSTALLMENT_ENTRY_STATUS_META,
  INSTALLMENT_FILTER_TABS,
  INSTALLMENT_PLAN_STATUS_KEYS,
  INSTALLMENT_PLAN_TYPE_META,
} from './portfolio-i18n';
import { InstallmentPlanEditor, type InstallmentPlanDraft } from './installment-plan-editor';
import { InstallmentDeleteConfirmation } from './installment-delete-confirmation';

// ── Interfaces ─────────────────────────────────────────────────────
interface CardOption {
  id: string;
  name: string;
  color: string;
}

interface CategoryOption {
  id: string;
  name: string;
  type: string;
  color: string;
}

function planDisplayStatus(plan: InstallmentPlan): string {
  if (plan.status !== 'ACTIVE' && plan.status !== 'OVERDUE') return plan.status;
  const overdueCount = plan.metrics?.overdueCount ?? plan.installments?.filter((row) => row.isOverdue).length ?? 0;
  return overdueCount > 0 ? 'OVERDUE' : 'ACTIVE';
}

// ── Component ──────────────────────────────────────────────────────
export function InstallmentsView() {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  const planTypes = useMemo(() => buildInstallmentPlanTypes(t), [t]);
  const [plans, setPlans] = useState<InstallmentPlan[]>([]);
  const [selection, setSelection] = useState<InstallmentSelection>(null);
  const [confirmedPlanId, setConfirmedPlanId] = useState<string | null>(null);
  const [detailSelection] = useState(() => createInstallmentSelection((next) => {
    setSelection(next);
    if (next?.phase === 'ready') setConfirmedPlanId(next.id);
    else if (!next) setConfirmedPlanId(null);
  }));
  const selectedPlan = selection?.phase === 'ready' ? selection.detail : null;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');

  // Dialogs
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const createInFlight = useRef(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteInFlight = useRef(false);
  const [payingInstallment, setPayingInstallment] = useState<string | null>(null);
  const paymentInFlight = useRef(false);

  // Options for selects
  const [cards, setCards] = useState<CardOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);

  // Create form
  const [form, setForm] = useState<InstallmentPlanDraft>({
    description: '',
    totalAmount: '',
    installmentCount: '',
    monthlyValue: '',
    interestRate: '',
    type: 'FINANCING',
    startDate: new Date().toISOString().split('T')[0],
    cardId: '',
    categoryId: '',
  });
  const handleFormFieldChange = (field: keyof InstallmentPlanDraft, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // ── Data fetching ────────────────────────────────────────────────
  const fetchPlans = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await fetch('/api/installments');
      if (!res.ok) {
        setLoadError(true);
        return;
      }
      setPlans(await res.json());
    } catch (e) {
      setLoadError(true);
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCards = useCallback(async () => {
    try {
      const res = await fetch('/api/cards');
      if (res.ok) setCards(await res.json());
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories');
      if (res.ok) setCategories(await res.json());
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
    fetchCards();
    fetchCategories();
  }, [fetchPlans, fetchCards, fetchCategories]);

  useEffect(() => {
    const syncSelection = () => {
      const targetId = useAppStore.getState().selectedInstallmentPlanId;
      if (!targetId || loading) return;
      const target = plans.find((p) => p.id === targetId);
      if (target) void detailSelection.open(target);
      useAppStore.getState().setSelectedInstallmentPlanId(null);
    };
    syncSelection();
    return useAppStore.subscribe(syncSelection);
  }, [detailSelection, loading, plans]);

  // ── Auto-calculate monthly value ─────────────────────────────────
  const handleAmountChange = (amount: string) => {
    setForm((prev) => {
      const a = parseFloat(amount) || 0;
      const c = parseInt(prev.installmentCount) || 1;
      const mv = c > 0 ? a / c : 0;
      return { ...prev, totalAmount: amount, monthlyValue: mv > 0 ? mv.toFixed(2) : '' };
    });
  };

  const handleCountChange = (count: string) => {
    setForm((prev) => {
      const a = parseFloat(prev.totalAmount) || 0;
      const c = parseInt(count) || 1;
      const mv = c > 0 ? a / c : 0;
      return { ...prev, installmentCount: count, monthlyValue: mv > 0 ? mv.toFixed(2) : '' };
    });
  };

  // ── Computed summary ─────────────────────────────────────────────
  const summary = useMemo(() => {
    const totalFinanced = plans.reduce((s, p) => s + (p.totalAmount || 0), 0);
    const totalPaid = plans.reduce((s, p) => s + (p.metrics?.paidAmount ?? 0), 0);
    const remaining = plans.reduce((s, p) => s + (p.metrics?.remainingAmount ?? 0), 0);
    const overdueCount = plans.reduce((s, p) => s + (p.metrics?.overdueCount ?? 0), 0);
    return { totalFinanced, totalPaid, remaining, overdueCount };
  }, [plans]);

  // ── Filtered plans ───────────────────────────────────────────────
  const filteredPlans = useMemo(() => {
    switch (activeTab) {
      case 'ACTIVE':
        return plans.filter((p) => p.status === 'ACTIVE' || planDisplayStatus(p) === 'ACTIVE');
      case 'COMPLETED':
        return plans.filter((p) => p.status === 'COMPLETED');
      case 'OVERDUE':
        return plans.filter((p) => (p.metrics?.overdueCount ?? 0) > 0);
      default:
        return plans;
    }
  }, [plans, activeTab]);

  // ── Actions ──────────────────────────────────────────────────────
  const closePlanDetail = () => {
    setShowDeleteDialog(null);
    detailSelection.close();
  };

  const createPlan = async () => {
    if (createInFlight.current) return;

    const description = form.description.trim();
    if (!description) {
      toast.error(t('errors.descriptionRequired'));
      return;
    }
    const totalAmount = Number(form.totalAmount);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      toast.error(t('errors.totalPositive'));
      return;
    }
    const installmentCount = Number(form.installmentCount);
    if (!Number.isInteger(installmentCount) || installmentCount < 1) {
      toast.error(t('errors.countInvalid'));
      return;
    }
    const monthlyValue = Number(form.monthlyValue);
    if (!Number.isFinite(monthlyValue) || monthlyValue <= 0) {
      toast.error(t('errors.monthlyPositive'));
      return;
    }
    const rawInterestRate = form.interestRate.trim();
    const interestRate = rawInterestRate === '' ? 0 : Number(rawInterestRate);
    if (!Number.isFinite(interestRate) || interestRate < 0) {
      toast.error(t('errors.invalidInterestRate'));
      return;
    }

    createInFlight.current = true;
    setCreating(true);
    try {
      const body = {
        description,
        totalAmount,
        installmentCount,
        monthlyValue,
        interestRate,
        type: form.type,
        startDate: form.startDate,
        cardId: form.cardId || null,
        categoryId: form.categoryId || null,
      };

      const res = await fetch('/api/installments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || t('errors.createPlan'));
        return;
      }

      toast.success(t('toast.planCreated'));
      setShowCreateDialog(false);
      setForm({
        description: '',
        totalAmount: '',
        installmentCount: '',
        monthlyValue: '',
        interestRate: '',
        type: 'FINANCING',
        startDate: new Date().toISOString().split('T')[0],
        cardId: '',
        categoryId: '',
      });
      fetchPlans();
    } catch {
      toast.error(t('errors.createPlan'));
    } finally {
      createInFlight.current = false;
      setCreating(false);
    }
  };

  const deletePlan = async (id: string) => {
    if (deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeleting(true);
    try {
      const res = await fetch('/api/installments', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error('Falha ao excluir plano');
      toast.success(t('toast.planDeleted'));
      prepareDeleteFocus();
      setShowDeleteDialog(null);
      if (selection?.id === id) detailSelection.close(selection);
      fetchPlans();
    } catch {
      toast.error(t('errors.deletePlan'));
    } finally {
      deleteInFlight.current = false;
      setDeleting(false);
    }
  };

  const markAsPaid = async (installmentId: string, paidDate?: string) => {
    const target = detailSelection.paymentTarget(selection, installmentId);
    if (!target || paymentInFlight.current) return;
    paymentInFlight.current = true;
    setPayingInstallment(target);
    try {
      const body: { installmentId: string; paidDate?: string } = { installmentId: target };
      if (paidDate) body.paidDate = paidDate;

      const res = await fetch('/api/installments/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || t('errors.payInstallment'));
        return;
      }

      toast.success(t('toast.installmentPaid'));

      await detailSelection.refresh(selection);
      fetchPlans();
    } catch {
      toast.error(t('errors.payInstallment'));
    } finally {
      paymentInFlight.current = false;
      setPayingInstallment(null);
    }
  };

  const focusListAfterDelete = useRef(false);
  const detailOrigin = useRef<string | null>(null);
  const isShowingDetail = selection !== null;
  useLayoutEffect(() => {
    if (isShowingDetail) {
      document.getElementById('plan-detail-title')?.focus();
      return;
    }
    if (focusListAfterDelete.current) {
      focusListAfterDelete.current = false;
      detailOrigin.current = null;
      document.getElementById('installments-title')?.focus();
      return;
    }
    const origin = detailOrigin.current;
    if (origin) {
      detailOrigin.current = null;
      const row = document.getElementById(origin);
      if (row) row.focus();
      else document.getElementById('installments-title')?.focus();
    }
  }, [isShowingDetail]);

  const dialogOrigin = useRef<HTMLElement | null>(null);
  const rememberDialogOrigin = (trigger: HTMLButtonElement, open: () => void) => {
    dialogOrigin.current = trigger;
    open();
  };
  const prepareDeleteFocus = () => {
    dialogOrigin.current = null;
    focusListAfterDelete.current = isShowingDetail;
  };
  const restoreDialogFocus = (event: Event) => {
    event.preventDefault();
    const origin = dialogOrigin.current;
    if (origin?.isConnected) origin.focus();
    else (document.getElementById('installments-title') ?? document.getElementById('plan-detail-title'))?.focus();
  };

  if (loading) {
    return (
      <section className="space-y-4" aria-labelledby="installments-title">
        <h2 id="installments-title" tabIndex={-1} className="text-xl font-semibold tracking-tight">{t('title')}</h2>
        <div role="status" className="space-y-3 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          <p>{t('loading')}</p>
          <Skeleton aria-hidden="true" className="h-20 rounded-lg motion-reduce:animate-none" />
          <Skeleton aria-hidden="true" className="h-32 rounded-lg motion-reduce:animate-none" />
        </div>
      </section>
    );
  }

  // ── Plan Detail View ─────────────────────────────────────────────
  if (selection) {
    const config = selectedPlan && (INSTALLMENT_PLAN_TYPE_META[selectedPlan.type] || INSTALLMENT_PLAN_TYPE_META.FINANCING);
    const statusKey = selectedPlan ? INSTALLMENT_PLAN_STATUS_KEYS[planDisplayStatus(selectedPlan)] : undefined;
    const progressPct = selectedPlan && selectedPlan.installmentCount > 0
      ? Math.round((selectedPlan.paidInstallments / selectedPlan.installmentCount) * 100)
      : 0;
    const paidAmount = selectedPlan?.metrics?.paidAmount ?? selectedPlan?.installments.reduce((sum, row) => sum + (row.status === 'PAID' ? row.amount : 0), 0) ?? 0;
    const remainingAmount = selectedPlan?.metrics?.remainingAmount ?? selectedPlan?.installments.reduce((sum, row) => sum + (row.status === 'PENDING' || row.status === 'OVERDUE' ? row.amount : 0), 0) ?? 0;
    const nextInstallment = selectedPlan?.installments?.find((i) => i.status === 'PENDING' || i.status === 'OVERDUE');
    return (
      <section key={selection.id} className="min-w-0 space-y-5" aria-labelledby="plan-detail-title">
        <Button variant="ghost" className="min-h-11" onClick={closePlanDetail}><ArrowLeft aria-hidden="true" /> {t('actions.backToPlans')}</Button>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="plan-detail-title" tabIndex={-1} className="break-words text-xl font-semibold tracking-tight">{selection.description}</h2>
            {selectedPlan && config && (
              <p className="mt-1 text-sm text-muted-foreground">{t(config.labelKey)} · {statusKey ? t(statusKey) : selectedPlan.status}</p>
            )}
          </div>
          {confirmedPlanId === selection.id && (
            <Button variant="outline" className="min-h-11 text-destructive aria-disabled:opacity-50" aria-disabled={!selectedPlan}
              onClick={(event) => {
                if (selectedPlan) rememberDialogOrigin(event.currentTarget, () => setShowDeleteDialog(selectedPlan.id));
              }}><Trash2 aria-hidden="true" /> {t('actions.deletePlan')}</Button>
          )}
        </header>
        {selectedPlan ? (
          <>
            <InstallmentMetrics label={t('detail.summaryAriaLabel')} metrics={[
              { label: t('detail.remainingAmount'), value: currencyFmt(remainingAmount, locale) },
              { label: t('detail.totalFinanced'), value: currencyFmt(selectedPlan.totalAmount, locale) },
              { label: t('detail.paidAmount'), value: currencyFmt(paidAmount, locale) },
              { label: t('detail.nextDue'), value: nextInstallment ? dateFmt(nextInstallment.dueDate, locale) : '—' },
            ]} />
            <section aria-labelledby="plan-progress-title" className="space-y-2 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id="plan-progress-title" className="text-sm font-semibold">{t('detail.progressTitle')}</h3>
                <p className="font-mono text-sm tabular-nums">{t('detail.paidOf', { paid: selectedPlan.paidInstallments, total: selectedPlan.installmentCount, percent: progressPct })}</p>
              </div>
              <Progress aria-labelledby="plan-progress-title" value={progressPct} className="h-2 motion-reduce:[&>div]:transition-none" />
              {selectedPlan.interestRate > 0 && (
                <p className="text-sm text-muted-foreground">
                  {t.rich('detail.interestDetails', {
                    rate: rateFmt(selectedPlan.interestRate, locale),
                    monthly: currencyFmt(selectedPlan.monthlyValue, locale),
                    startDate: dateFmt(selectedPlan.startDate, locale),
                    strong: (chunks) => <strong>{chunks}</strong>,
                    mono: (chunks) => <strong className="font-mono tabular-nums">{chunks}</strong>,
                  })}
                </p>
              )}
            </section>
            <InstallmentEntries plan={selectedPlan} paying={payingInstallment} onPay={markAsPaid} />
          </>
        ) : selection.phase === 'loading' ? (
          <p role="status" className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">{t('loadingEntries')}</p>
        ) : (
          <p role="alert" className="rounded-lg border bg-card p-4 text-sm text-destructive">{t('errors.loadPlanDetail')}</p>
        )}
        {confirmedPlanId === selection.id && (
          <InstallmentDeleteConfirmation
            open={!!showDeleteDialog}
            deleting={deleting}
            planDescription={selection.description}
            actionDisabled={!selectedPlan}
            onOpenChange={(open) => { if (!open && !deleteInFlight.current) setShowDeleteDialog(null); }}
            onCloseAutoFocus={restoreDialogFocus}
            onConfirm={() => {
              if (selectedPlan?.id === showDeleteDialog) return deletePlan(selectedPlan.id);
            }}
          />
        )}
      </section>
    );
  }

  return (
    <>
      <InstallmentPortfolio summary={summary} count={plans.length} records={filteredPlans} filter={activeTab} loadError={loadError} onRetry={() => { setLoading(true); void fetchPlans(); }}
        onFilter={setActiveTab} onNew={(event) => rememberDialogOrigin(event.currentTarget, () => setShowCreateDialog(true))} onOpen={(plan) => {
          detailOrigin.current = `plan-row-${plan.id}`;
          void detailSelection.open(plan);
        }} />

        {/* Create Plan Dialog */}
        <InstallmentPlanEditor
          open={showCreateDialog}
          creating={creating}
          form={form}
          cards={cards}
          categories={categories}
          planTypes={planTypes}
          onFieldChange={handleFormFieldChange}
          onAmountChange={handleAmountChange}
          onCountChange={handleCountChange}
          onOpenChange={setShowCreateDialog}
          onCloseAutoFocus={restoreDialogFocus}
          onSubmit={createPlan}
        />

        {/* Delete confirmation */}
        <InstallmentDeleteConfirmation
          open={!!showDeleteDialog}
          deleting={deleting}
          onOpenChange={(open) => { if (!open && !deleteInFlight.current) setShowDeleteDialog(null); }}
          onCloseAutoFocus={restoreDialogFocus}
          onConfirm={() => {
            if (showDeleteDialog) return deletePlan(showDeleteDialog);
          }}
        />
    </>
  );
}

function InstallmentMetrics({ label, metrics }: { label: string; metrics: { label: string; value: string; note?: string }[] }) {
  return (
    <dl aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-lg border bg-card p-4 md:grid-cols-4">
      {metrics.map((metric, index) => (
        <div key={metric.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{metric.label}</dt>
          <dd className={cn('mt-1 break-words font-mono font-semibold tabular-nums', index === 0 ? 'text-xl' : 'text-base')}>{metric.value}</dd>
          {metric.note && <dd className="mt-1 text-xs text-muted-foreground">{metric.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function InstallmentPortfolio({ summary, count, records, filter, loadError, onRetry, onFilter, onNew, onOpen }: {
  summary: { totalFinanced: number; totalPaid: number; remaining: number; overdueCount: number };
  count: number; records: InstallmentPlan[]; filter: string; loadError?: boolean; onRetry?: () => void; onFilter: (value: string) => void; onNew: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpen: (plan: InstallmentPlan) => void;
}) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  const emptyKey = INSTALLMENT_FILTER_TABS.find((tab) => tab.key === filter)?.emptyKey;
  return (
    <section className="min-w-0 space-y-5" aria-labelledby="installments-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="installments-title" tabIndex={-1} className="text-xl font-semibold tracking-tight">{t('title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        <Button className="min-h-11" onClick={onNew}><Plus aria-hidden="true" /> {t('actions.newPlan')}</Button>
      </header>
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-4 text-sm">
          <p className="text-destructive">{t('errors.loadPlans')}</p>
          {onRetry && <Button variant="outline" className="min-h-11" onClick={onRetry}>{t('actions.retry')}</Button>}
        </div>
      )}
      <InstallmentMetrics label={t('summary.ariaLabel')} metrics={[
        { label: t('summary.remainingAmount'), value: currencyFmt(summary.remaining, locale), note: t('summary.remainingNote') },
        { label: t('summary.totalFinanced'), value: currencyFmt(summary.totalFinanced, locale), note: t('summary.planCount', { count }) },
        { label: t('summary.totalPaid'), value: currencyFmt(summary.totalPaid, locale) },
        { label: t('summary.overdueInstallments'), value: String(summary.overdueCount), note: summary.overdueCount > 0 ? t('summary.attentionNeeded') : t('summary.noOverdue') },
      ]} />
      <section aria-labelledby="plan-records-title" className="space-y-3">
        <h3 id="plan-records-title" className="font-semibold">{t('portfolio.sectionTitle')}</h3>
        <div role="group" aria-label={t('filters.ariaLabel')} className="flex flex-wrap gap-2">
          {INSTALLMENT_FILTER_TABS.map((tab) => (
            <Button key={tab.key} className="min-h-11" variant={filter === tab.key ? 'secondary' : 'outline'}
              aria-pressed={filter === tab.key} onClick={() => onFilter(tab.key)}>{t(tab.labelKey)}</Button>
          ))}
        </div>
        {records.length === 0 ? (
          <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{emptyKey ? t(emptyKey) : ''}</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {records.map((plan) => {
              const config = INSTALLMENT_PLAN_TYPE_META[plan.type] || INSTALLMENT_PLAN_TYPE_META.FINANCING;
              const statusKey = INSTALLMENT_PLAN_STATUS_KEYS[planDisplayStatus(plan)];
              const progressPct = plan.installmentCount > 0 ? Math.round((plan.paidInstallments / plan.installmentCount) * 100) : 0;
              const nextInstallment = plan.installments?.find((i) => i.status === 'PENDING' || i.status === 'OVERDUE');
              const overdueInstallments = plan.metrics?.overdueCount ?? 0;
              return (
                <li key={plan.id} className="min-w-0 p-2">
                  <button type="button" id={`plan-row-${plan.id}`} aria-label={t('actions.openAriaLabel', { description: plan.description })} onClick={() => onOpen(plan)}
                    className="grid w-full min-w-0 gap-3 rounded-md p-2 text-left hover:bg-accent md:grid-cols-3 md:items-center">
                    <span className="flex min-w-0 items-start gap-2">
                      <config.icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-semibold">{plan.description}</span>
                        <span className="block text-xs text-muted-foreground">{t(config.labelKey)} · {statusKey ? t(statusKey) : plan.status}</span>
                        {(plan.card || plan.category) && <span className="block break-words text-xs text-muted-foreground">{[plan.card?.name, plan.category?.name].filter(Boolean).join(' · ')}</span>}
                      </span>
                    </span>
                    <span className="min-w-0 text-xs text-muted-foreground">
                      {t('portfolio.totalLabel')} <span className="break-words font-mono font-semibold tabular-nums text-foreground">{currencyFmt(plan.totalAmount, locale)}</span>
                      <span className="block font-mono tabular-nums">{t('portfolio.perMonth', { amount: currencyFmt(plan.monthlyValue, locale), count: plan.installmentCount })}</span>
                    </span>
                    <span className="min-w-0 text-xs text-muted-foreground">
                      <span className="block font-mono tabular-nums">{t('portfolio.paidOf', { paid: plan.paidInstallments, total: plan.installmentCount, percent: progressPct })}</span>
                      {overdueInstallments > 0 && <span className="block text-destructive">{t('portfolio.overdueCount', { count: overdueInstallments })}</span>}
                      {nextInstallment && (plan.status === 'ACTIVE' || planDisplayStatus(plan) === 'ACTIVE') && <span className="block">{t('portfolio.nextDue', { date: dateFmt(nextInstallment.dueDate, locale) })}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}

type InstallmentEntryFilter = 'ALL' | 'PENDING' | 'PAID' | 'OVERDUE';

export function InstallmentEntries({ plan, paying, onPay }: { plan: InstallmentPlan; paying: string | null; onPay: (id: string) => void }) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  const [entryFilter, setEntryFilter] = useState<InstallmentEntryFilter>('ALL');
  const pendingJumpIdRef = useRef<string | null>(null);
  const entryRefs = useRef(new Map<string, HTMLLIElement>());
  const payButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  const allInstallments = useMemo(() => plan.installments ?? [], [plan.installments]);
  const filteredInstallments = useMemo(() => {
    if (entryFilter === 'PENDING') {
      return allInstallments.filter((inst) => inst.status === 'PENDING' || inst.status === 'OVERDUE');
    }
    if (entryFilter === 'OVERDUE') {
      return allInstallments.filter((inst) => inst.isOverdue);
    }
    if (entryFilter === 'PAID') {
      return allInstallments.filter((inst) => inst.status === 'PAID');
    }
    return allInstallments;
  }, [allInstallments, entryFilter]);

  const firstOpenInstallment = useMemo(
    () => allInstallments.find((inst) => inst.installmentPlanId === plan.id && (inst.status === 'PENDING' || inst.status === 'OVERDUE')),
    [allInstallments, plan.id],
  );

  const focusPendingEntry = useCallback((targetId: string) => {
    const rowEl = entryRefs.current.get(targetId);
    const actionEl = payButtonRefs.current.get(targetId);
    if (!rowEl && !actionEl) return false;
    const prefersReducedMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    rowEl?.scrollIntoView?.({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
    if (actionEl && !actionEl.disabled) {
      actionEl.focus();
    } else {
      rowEl?.focus();
    }
    return true;
  }, []);

  useEffect(() => {
    const targetId = pendingJumpIdRef.current;
    if (!targetId) return;
    if (focusPendingEntry(targetId)) {
      pendingJumpIdRef.current = null;
    }
  }, [entryFilter, filteredInstallments, focusPendingEntry]);

  const jumpToNextPending = () => {
    if (!firstOpenInstallment) return;
    if (entryFilter === 'PAID' || entryFilter === 'OVERDUE') {
      pendingJumpIdRef.current = firstOpenInstallment.id;
      setEntryFilter('ALL');
      return;
    }
    pendingJumpIdRef.current = null;
    focusPendingEntry(firstOpenInstallment.id);
  };

  return (
    <section aria-labelledby="plan-entries-title" className="space-y-3">
      <h3 id="plan-entries-title" className="font-semibold">{t('entries.title')}</h3>
      {allInstallments.length === 0 ? (
        <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{t('entries.empty')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label={t('entries.filters.ariaLabel')} className="flex flex-wrap gap-2">
              {(['ALL', 'PENDING', 'PAID', 'OVERDUE'] as const).map((status) => (
                <Button
                  key={status}
                  type="button"
                  variant={entryFilter === status ? 'secondary' : 'outline'}
                  className="min-h-11"
                  aria-pressed={entryFilter === status}
                  onClick={() => setEntryFilter(status)}
                >
                  {t(`entries.filters.${status}`)}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={!firstOpenInstallment}
              onClick={jumpToNextPending}
            >
              {t('actions.jumpToNextPending')}
            </Button>
          </div>
          {filteredInstallments.length === 0 ? (
            <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{t('entries.emptyFiltered')}</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {filteredInstallments.map((inst) => {
                const status = inst.status === 'PAID' ? 'PAID' : inst.isOverdue ? 'OVERDUE' : 'PENDING';
                const config = INSTALLMENT_ENTRY_STATUS_META[status];
                const isPaying = paying === inst.id;
                const label = t('entries.label', { number: inst.number, total: plan.installmentCount });
                return (
                  <li
                    key={inst.id}
                    tabIndex={-1}
                    ref={(node) => {
                      if (node) entryRefs.current.set(inst.id, node);
                      else entryRefs.current.delete(inst.id);
                    }}
                    className="grid min-w-0 items-center gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs text-muted-foreground">{t('entries.dueDate', { date: dateFmt(inst.dueDate, locale) })}{inst.paidDate && ` · ${t('entries.paidOn', { date: dateFmt(inst.paidDate, locale) })}`}</p>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className={cn('rounded px-2 py-0.5 text-xs font-medium', config.className)}>{t(config.labelKey)}</span>
                      <span className="break-words font-mono text-sm font-semibold tabular-nums">{currencyFmt(inst.amount, locale)}</span>
                      {inst.installmentPlanId === plan.id && inst.status !== 'PAID' && (
                        <Button
                          ref={(node) => {
                            if (node) payButtonRefs.current.set(inst.id, node);
                            else payButtonRefs.current.delete(inst.id);
                          }}
                          variant="outline"
                          className="min-h-11"
                          disabled={paying !== null}
                          aria-label={t('entries.payAriaLabel', { number: inst.number, total: plan.installmentCount })}
                          aria-busy={isPaying}
                          onClick={(event) => {
                            const button = event.currentTarget;
                            // Preserve keyboard focus before the control is disabled or replaced.
                            if (button.ownerDocument.activeElement === button) {
                              button.ownerDocument.getElementById('plan-detail-title')?.focus();
                            }
                            return onPay(inst.id);
                          }}
                        >
                          <Check aria-hidden="true" /> {isPaying ? t('entries.paying') : t('entries.pay')}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
