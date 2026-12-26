'use client';

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { QuietSensitive, useDialogListFeedback, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { INTL_LOCALE } from '@/i18n/config';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt, numberFmt, rateFmt } from '@/lib/helpers';
import { automaticMonthlyValue } from '@/lib/installment-amount';
import { byNext, createInstallmentSelection, firstOpen, obligationIntent, scheduleEnd, todayCivil,
  type InstallmentPlan, type InstallmentSelection, type NextDue } from '@/lib/installment-selection';
import { dueDay, localDay } from '@/lib/quiet-due';
import { maskQuietText, parseQuietAmount } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useQuietReadState } from '@/hooks/use-quiet-read-state';
import { ConsortiumInstallmentPayment, locked, paymentDraft, samePayment, SelectedPayment, useObligationWrites, usePaymentProof, validPayment, writeObligation } from './consortium-installment-payment';
import { InstallmentDeleteConfirmation } from './installment-delete-confirmation';
import { defaultFilters, InstallmentPlanEditor, usePortfolioOptions, usePortfolioPanel, usePrivateQuery, type InstallmentPlanDraft, type PortfolioFilters } from './installment-plan-editor';
import { buildInstallmentPlanTypes, INSTALLMENT_ENTRY_STATUS_META, INSTALLMENT_FILTER_TABS, INSTALLMENT_PLAN_STATUS_KEYS, INSTALLMENT_PLAN_TYPE_META } from './portfolio-i18n';
import { QuietEntryContext, useQuietHistoryState, useQuietReturnSelection } from './sidebar';

type Intent = NonNullable<ReturnType<typeof obligationIntent>>;
type Entry = NonNullable<InstallmentPlan['installments']>[number];
type Ready = Extract<InstallmentSelection, { phase: 'ready' }>;
type Editor = { original?: Ready; locale: string; draft: InstallmentPlanDraft };
type Dialog = { kind: 'edit'; editor: Editor } | { kind: 'delete'; selection: Ready } | { kind: 'pay'; selection: Ready; row: Entry; recoveringList?: boolean };

function displayStatus(plan: InstallmentPlan) {
  if (plan.status !== 'ACTIVE' && plan.status !== 'OVERDUE') return plan.status;
  return (plan.metrics?.overdueCount ?? plan.installments?.filter(row => row.isOverdue).length ?? 0) > 0 ? 'OVERDUE' : 'ACTIVE';
}

export function NextPayment({ next }: { next?: NextDue | null }) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  if (!next) return <>—</>;
  const days = dueDay(new Date(next.dueDate)) - localDay(new Date());
  return <div className="space-y-1">
    <time dateTime={next.dueDate}>{dateFmt(next.dueDate, locale)}</time>
    <p className="text-xs text-muted-foreground"><QuietAmount value={next.amount} /></p>
    {days <= 0 && <small className={cn(days < 0 ? 'text-[var(--ds-accent-danger)]' : 'text-[var(--ds-accent-warning)]')}>
      {days < 0 ? t('installmentStatus.OVERDUE') : t('quiet.today')}</small>}
  </div>;
}

/** Um único consumidor da intenção da agenda/busca e das invalidações de realtime por carteira. */
export function useObligationList<T extends { id: string }>(view: 'installments' | 'consortiums',
  open: (record: T, intent?: Intent) => void, close: () => void, refreshDetail: (list?: Promise<boolean>) => Promise<boolean> | undefined,
  reconcile: (rows: T[], only?: string) => void, retryReads: () => void) {
  const [rows, setRows] = useState<T[] | null>(null);
  const rememberSelection = useQuietReturnSelection(view);
  const reads = useQuietReadState();
  const refreshing = useRef<{ list: Promise<boolean>; detail: Promise<boolean> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(false);
  const [missing, setMissing] = useState(false);
  const request = useRef<symbol | null>(null);
  const current = useRef<T[] | null>(null);
  const validRows = useRef<T[] | null>(null);
  const handled = useRef<Intent['token']>(null);
  const sync = useCallback(() => {
    const intent = obligationIntent(view);
    if (!intent) { handled.current = null; return; }
    if (handled.current === intent.token) return;
    close(); setMissing(false);
    if (!current.current) return;
    handled.current = intent.token;
    const match = current.current.find(row => row.id === intent.id);
    if (match) open(match, intent);
    else { setMissing(intent.id != null); intent.consume(); }
  }, [close, open, view]);
  const read = useCallback(async (only?: string) => {
    if (refreshing.current) return refreshing.current.list;
    const token = Symbol(); request.current = token;
    setReading(true);
    current.current = null;
    try {
      const response = await fetch(`/api/${view}`);
      if (!response.ok) throw new Error();
      const list: T[] = await response.json();
      if (!Array.isArray(list) || list.some(row => !row?.id) || new Set(list.map(r => r.id)).size !== list.length) throw new Error();
      if (token !== request.current) return false;
      current.current = list; validRows.current = list;
      setRows(list); setError(false); reconcile(list, only); sync();
      return true;
    } catch {
      if (token === request.current) { validRows.current = null; setError(true); }
      return false;
    } finally { if (token === request.current) { setLoading(false); setReading(false); } }
  }, [reconcile, sync, view]);
  useEffect(() => {
    void read();
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.refreshVersion !== previous.refreshVersion) {
        const list = read();
        const sources = { list, detail: refreshDetail(list) ?? Promise.resolve(true) };
        reads.replace(sources);
        refreshing.current = sources;
        try { retryReads(); } finally { refreshing.current = null; }
      }
      if (state.target !== previous.target || state.selectedInstallmentPlanId !== previous.selectedInstallmentPlanId
        || state.selectedConsortiumId !== previous.selectedConsortiumId) sync();
    });
    return () => { unsubscribe(); request.current = null; current.current = null; handled.current = null; close(); };
  }, [close, read, reads, refreshDetail, retryReads, sync]);
  const follow = (list: Promise<boolean>, detail: Promise<boolean> | true) =>
    reads.follow(detail === true ? { list } : { list, detail });
  const dismiss = () => { setMissing(false); obligationIntent(view)?.consume(); };
  // Uma escolha explícita na última lista visível substitui a intenção que ainda aguarda um GET.
  const select = (record: T) => { rememberSelection(record.id); dismiss(); open(record); };
  const back = () => { rememberSelection(); dismiss(); close(); };
  const isValid = () => !!rows && rows === validRows.current;
  return { rows: rows ?? [], hasReading: rows !== null, loading, reading, error, missing, read, isValid, dismiss, select, back, follow, refreshing };
}

export function usePaymentFocus() {
  const pending = useRef(false);
  const focus = useCallback((node: HTMLElement | null) => {
    if (!node || !pending.current) return;
    pending.current = false;
    node.focus(); node.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return { pending, focus };
}

const blankPlan = (): InstallmentPlanDraft => ({ description: '', type: 'FINANCING', totalAmount: '', installmentCount: '',
  monthlyValue: '', interestRate: '', startDate: todayCivil(), cardId: '', categoryId: '' });

export function InstallmentsView() {
  const t = useSafeTranslations('installments');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const { showValues, guard } = useQuietPrivacy();
  const [filters, change] = useQuietHistoryState('installments.filters', defaultFilters);
  const [selection, setSelection] = useState<InstallmentSelection>(null);
  const [confirmedId, setConfirmed] = useState<string>();
  const [manager] = useState(() => createInstallmentSelection(next => {
    setSelection(next);
    if (!next || next.phase === 'ready') setConfirmed(next?.id);
  }));
  const [childId, setChildId] = useState<string>();
  const { focus, pending: pendingRef } = usePaymentFocus();
  const detailOrigin = useRef<string | null>(null);
  const intentRef = useRef<Intent | null>(null);
  const entry = useContext(QuietEntryContext);
  const dialogOrigin = useRef<{ trigger: HTMLElement | null; creation: Dialog | null } | null>(null);
  useLayoutEffect(() => () => { if (dialogOrigin.current?.creation) dialogOrigin.current = null; }, [entry]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const active = useRef<Dialog | null>(null);
  const [form, setForm] = useState(blankPlan);
  const [pay, setPay] = useState(paymentDraft);
  const cards = usePortfolioOptions('/api/cards');
  const categories = usePortfolioOptions('/api/categories', true);
  const { pending: isSending, ...writes } = useObligationWrites();
  const key = selection?.id ?? 'create';
  const action = writes.actions.get(key);
  const hide = useCallback(() => { active.current = null; setDialog(null); }, []);
  const close = useCallback(() => {
    hide(); manager.close(); setChildId(undefined); intentRef.current = null; pendingRef.current = false;
  }, [hide, manager, pendingRef]);
  const readPlan = useCallback(async (row: Pick<InstallmentPlan, 'id' | 'description'>) => {
    const intent = intentRef.current;
    const success = await manager.open(row);
    if (success && intent === intentRef.current) { intent?.consume(); intentRef.current = null; }
    return success;
  }, [manager]);
  const open = useCallback((plan: InstallmentPlan, intent?: Intent) => {
    hide(); detailOrigin.current = `plan-row-${plan.id}`;
    intentRef.current = intent ?? null; pendingRef.current = intent?.childId != null;
    setChildId(intent?.childId); void readPlan(plan);
  }, [hide, pendingRef, readPlan]);
  const reconcilePayment = useCallback((previous: Dialog | null, collection?: Promise<boolean>) => {
    if (previous?.kind !== 'pay' || active.current !== previous || isSending(previous.selection.id)) return;
    const next = manager.current();
    if (next?.phase === 'loading' || next?.phase === 'error' || next === previous.selection) return;
    if (next?.phase !== 'ready' || next.id !== previous.selection.id) { hide(); return; }
    const updated = next.detail.installments.find(i => i.id === previous.row.id);
    if (next.detail.status === 'COMPLETED' || !updated || !samePayment(previous.row, updated)) {
      // Uma leitura parcial não descarta o rascunho. Se a lista falhar, a recuperação fica no diálogo.
      if (!previous.recoveringList) void Promise.resolve(collection ?? true).then(ok => {
        if (ok && active.current === previous && manager.current() === next) hide();
      });
      return;
    }
    active.current = { ...previous, selection: next, row: updated };
    setDialog(active.current);
  }, [hide, isSending, manager]);
  const refresh = useCallback((collection?: Promise<boolean>) => {
    const row = manager.current();
    const previous = active.current;
    if (row) return readPlan(row).then(ok => { reconcilePayment(previous, collection); return ok; });
  }, [manager, readPlan, reconcilePayment]);
  const reconcile = useCallback((rows: InstallmentPlan[]) => {
    const current = manager.current();
    if (current && !rows.some(r => r.id === current.id) && active.current?.kind !== 'pay') close();
  }, [manager, close]);
  const list = useObligationList<InstallmentPlan>('installments', open, close, refresh, reconcile, writes.retryReads);
  const detail = selection?.phase === 'ready' ? selection.detail : null;
  const proof = usePaymentProof(selection?.id, detail?.installments, selection?.phase === 'loading', list, refresh, action);
  const busy = locked(action) || proof.blocked || (!!selection && list.error);
  useLayoutEffect(() => {
    const origin = detailOrigin.current;
    if (!origin || typeof document === 'undefined') return;
    if (selection?.id) return document.getElementById('plan-detail-title')?.focus();
    detailOrigin.current = null;
    const row = document.getElementById(origin);
    if (row) row.focus();
    else document.getElementById('installments-title')?.focus();
  }, [selection?.id]);
  const restore = (event: Event) => {
    event.preventDefault();
    const { trigger: origin, creation } = dialogOrigin.current ?? {};
    if (creation === dialog) dialogOrigin.current = null;
    const state = useAppStore.getState();
    if (editor && !editor.original && (creation !== dialog || active.current || !origin?.isConnected
      || state.currentView !== 'installments' || !state.showValues || origin.ownerDocument.activeElement !== origin.ownerDocument.body
      || origin.ownerDocument.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'))) return;
    if (origin?.isConnected && !origin.matches?.(':disabled')) origin.focus();
    else (document.getElementById('plan-detail-title') ?? document.getElementById('installments-title'))?.focus();
  };
  const rememberDialogOrigin = (trigger: HTMLElement | null, next: Dialog) => guard(() => {
    if (writes.busy(key) || proof.blocked || (selection && list.error) || manager.current() !== selection) return;
    list.dismiss(); dialogOrigin.current = { trigger, creation: selection ? null : next }; active.current = next; setDialog(next);
    if (next.kind === 'edit') setForm(next.editor.draft);
    if (next.kind === 'pay') setPay(paymentDraft());
  });
  const parent = list.rows.find(p => p.id === selection?.id);
  const current = () => !!dialog && dialog === active.current;
  const paymentIssue = useDialogListFeedback(list.error, !parent || parent.status === 'COMPLETED'
    || (dialog?.kind === 'pay' && !!detail && selection !== dialog.selection), list.reading, async () => {
    if (dialog?.kind !== 'pay' || !current() || writes.busy(key)) return;
    active.current = { ...dialog, recoveringList: true }; setDialog(active.current);
    await Promise.all([list.read(), refresh()]);
  });
  const retryDetail = selection?.phase === 'error'
    ? () => current() && !writes.busy(key) && manager.current() === selection && refresh() : undefined;
  const editor = dialog?.kind === 'edit' ? dialog.editor : undefined;
  const readAfter = async (id: string, reread: boolean) => {
    const currentPlan = manager.current();
    const ok = await list.follow(list.read(), reread && currentPlan?.id === id
      ? list.refreshing.current?.detail ?? readPlan(currentPlan) : true);
    if (current() && ok) hide();
    return ok;
  };
  const updateAmount = (field: 'totalAmount' | 'installmentCount', value: string) => setForm(previous => {
    const draft = { ...previous, [field]: value };
    const amount = parseQuietAmount(draft.totalAmount, editor?.locale ?? locale);
    const count = Number(draft.installmentCount);
    draft.monthlyValue = amount && count > 0 && Number.isInteger(count) ? numberFmt(automaticMonthlyValue(amount, count), editor?.locale ?? locale,
      { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) : '';
    return draft;
  });
  const save = async () => {
    if (!editor || !current() || !useAppStore.getState().showValues) return;
    const { original, draft } = editor;
    const description = form.description.trim();
    const rate = form.interestRate.trim() ? parseQuietAmount(form.interestRate, editor.locale) : 0;
    if (!description) { toast.error(t('errors.descriptionRequired')); return; }
    if (rate === null && form.interestRate !== draft.interestRate) { toast.error(t('errors.invalidInterestRate')); return; }
    let body: object;
    if (original) {
      if (selection?.phase !== 'ready' || selection.id !== original.id || manager.current() !== selection) return;
      body = { id: original.id, ...(form.description !== draft.description && { description }),
        ...(form.interestRate !== draft.interestRate && { interestRate: rate }) };
      if (Object.keys(body).length === 1) { hide(); return; }
    } else {
      const totalAmount = parseQuietAmount(form.totalAmount, editor.locale);
      const monthlyValue = parseQuietAmount(form.monthlyValue, editor.locale);
      const installmentCount = Number(form.installmentCount);
      if (!totalAmount) { toast.error(t('errors.totalPositive')); return; }
      if (!monthlyValue) { toast.error(t('errors.monthlyPositive')); return; }
      if (!scheduleEnd(form.startDate, installmentCount)) { toast.error(t('errors.countInvalid')); return; }
      body = { ...form, description, totalAmount, monthlyValue, installmentCount, interestRate: rate,
        cardId: form.cardId || null, categoryId: form.categoryId || null };
    }
    await writes.send(key, { isCurrent: current, write: () => writeObligation('/api/installments', original ? 'PUT' : 'POST', body),
      onConfirmed() { hide(); toast.success(t(original ? 'quiet.updated' : 'toast.planCreated')); },
      read: () => readAfter(key, !!original) }, t(original ? 'quiet.updateFailed' : 'errors.createPlan'));
  };
  const remove = async () => {
    if (dialog?.kind !== 'delete' || list.error || !detail || !current() || !useAppStore.getState().showValues || manager.current() !== selection) return;
    await writes.send(key, { isCurrent: current, write: () => writeObligation('/api/installments', 'DELETE', { id: key }),
      onConfirmed() { dialogOrigin.current = null; close(); toast.success(t('toast.planDeleted')); },
      read: () => readAfter(key, false) }, t('errors.deletePlan'));
  };
  const openPayment = (id: string, event?: MouseEvent<HTMLButtonElement>) => {
    if (selection?.phase !== 'ready' || (childId != null && id !== childId) || selection.detail.status === 'COMPLETED') return;
    const row = selection.detail.installments.find(r => r.id === manager.paymentTarget(selection, id));
    if (row) rememberDialogOrigin(event?.currentTarget ?? null, { kind: 'pay', row, selection });
  };
  const confirm = async () => {
    if (dialog?.kind !== 'pay' || paymentIssue || !list.isValid() || !current() || !useAppStore.getState().showValues || !validPayment(pay)) return;
    const installmentId = manager.paymentTarget(dialog.selection, dialog.row.id);
    if (!installmentId || (childId != null && childId !== installmentId)) return;
    let confirmed = false;
    const status = await writes.send(key, { isCurrent: current, async write() {
        const response = await writeObligation('/api/installments/pay', 'POST', { installmentId, paidDate: pay.paidDate });
        confirmed = response.ok && response.status !== 202;
        if (confirmed) proof.confirm(key, installmentId);
        return response;
      },
      onConfirmed() { hide(); toast.success(t('toast.installmentPaid')); },
      async read() {
        if (!confirmed) return readAfter(key, true);
        const updated = manager.current();
        if (updated?.id === key && !list.refreshing.current) void readPlan(updated);
        return list.follow(list.read(), true);
      } }, t('errors.payInstallment'));
    if (status === 'rejected') reconcilePayment(dialog);
  };
  const summary = list.rows.reduce((acc, p) => ({ totalFinanced: acc.totalFinanced + p.totalAmount,
    remaining: acc.remaining + (p.metrics?.remainingAmount ?? 0), totalPaid: acc.totalPaid + (p.metrics?.paidAmount ?? 0),
    overdueCount: acc.overdueCount + (p.metrics?.overdueCount ?? 0) }), { totalFinanced: 0, totalPaid: 0, remaining: 0, overdueCount: 0 });
  const query = normalizeSearchText(filters.search.trim());
  const types = buildInstallmentPlanTypes(t);
  const records = list.rows.filter(p => (!filters.tab || displayStatus(p) === filters.tab) && (!filters.type || p.type === filters.type)
    && normalizeSearchText([p.description, p.card?.name, p.category?.name, types[p.type]?.label].join(' ')).includes(query));
  records.sort((a, b) => filters.sort === 'name' ? a.description.localeCompare(b.description, locale)
    : filters.sort === 'amount' ? b.totalAmount - a.totalAmount : byNext(a, b));
  const paid = detail?.metrics?.paidAmount ?? detail?.installments.reduce((n, r) => n + (r.status === 'PAID' ? r.amount : 0), 0) ?? 0;
  const remaining = detail?.metrics?.remainingAmount ?? detail?.installments.reduce((n, r) => n + (r.status !== 'PAID' ? r.amount : 0), 0) ?? 0;
  const scheduleDifference = (principal: number) => {
    const brl = new Intl.NumberFormat(INTL_LOCALE[locale], { style: 'currency', currency: 'BRL' });
    const cents = (v: number) => BigInt(brl.formatToParts(v).filter(p => ['minusSign', 'integer', 'fraction'].includes(p.type)).map(p => p.value).join(''));
    return brl.format(`${cents(paid + remaining) - cents(principal)}e-2` as Intl.StringNumericLiteral);
  };
  const selected = detail && (childId != null ? detail.installments.find(r => r.id === childId)
    : parent?.nextInstallment === null ? undefined : firstOpen(detail.installments, parent?.nextInstallment));
  const dismissDialog = () => {
    if (active.current !== dialog || isSending(key)) return;
    if (dialog?.kind === 'pay' && !parent) close(); else hide();
  };
  return <>
    {selection ? <section className="quiet-panel min-w-0 space-y-4" aria-labelledby="plan-detail-title">
      <Button variant="ghost" data-quiet-focus="plans-back" onClick={list.back}><ArrowLeft />{t('actions.backToPlans')}</Button>
      <QuietHeading id="plan-detail-title" title={showValues ? selection.description : maskQuietText(selection.description)}
        description={detail && `${types[detail.type]?.label ?? '—'} · ${t(INSTALLMENT_PLAN_STATUS_KEYS[displayStatus(detail)])}`} />
      {writes.feedback(showValues && dialog ? key : undefined, list.rows.length > 0)}
      {proof.feedback}
      {list.error && !writes.recovering && !proof.blocked && <p role="alert">{t('errors.loadPlans')} {list.hasReading && shared('feedback.lastReading')}
        <Button variant="link" onClick={() => void list.read()}>{t('actions.retry')}</Button></p>}
      {detail && selected !== null ? <>
        <PlanMetrics label={t('detail.summaryAriaLabel')} principal={detail.totalAmount} paid={paid} remaining={remaining} />
        <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
          <p>{t('quiet.difference')}: <span className="quiet-amount">{showValues ? scheduleDifference(detail.totalAmount) : shared('maskedValue')}</span></p>
          <p>{t('quiet.rate')}: <QuietSensitive>{`${rateFmt(detail.interestRate, locale)}%`}</QuietSensitive></p>
          <p>{t('quiet.monthly')}: <QuietAmount value={detail.monthlyValue} /></p>
          <p>{t('quiet.range')}: {dateFmt(detail.installments[0]?.dueDate ?? detail.startDate, locale)} → {dateFmt(detail.installments.at(-1)?.dueDate ?? '', locale) || '—'}</p>
        </div>
        <PlanProgress plan={detail} />
        <SelectedPayment childId={childId} row={selected} count={detail.installmentCount} focus={focus}
          disabled={busy || detail.status === 'COMPLETED'} onPay={event => selected && openPayment(selected.id, event)} />
        <details><summary className="cursor-pointer py-3 font-medium">{t('quiet.agenda')}</summary>
          <InstallmentEntries plan={detail} childId={childId} next={parent?.nextInstallment} paying={busy ? dialog?.kind === 'pay' ? dialog.row.id : '' : null} onPay={openPayment} />
        </details>
      </> : selection.phase === 'loading' ? <p role="status">{t('loadingEntries')}</p> : <div role="alert">{t('errors.loadPlanDetail')}
        {!busy && !dialog && <Button variant="link" onClick={() => refresh()}>{t('actions.retry')}</Button>}</div>}
      {confirmedId === selection.id && <div className="quiet-actions justify-between border-t pt-3">
        <Button variant="outline" disabled={!detail || busy} data-quiet-focus="plan-edit" onClick={event =>
          selection.phase === 'ready' && rememberDialogOrigin(event.currentTarget, { kind: 'edit', editor: { original: selection, locale,
            draft: { ...blankPlan(), description: selection.description, interestRate: rateFmt(selection.detail.interestRate, locale, 12) } } })}><Pencil />{t('quiet.edit')}</Button>
        <Button variant="ghost" className="text-destructive" data-quiet-focus="plan-delete" aria-disabled={!detail || busy} onClick={event =>
          selection.phase === 'ready' && !busy && rememberDialogOrigin(event.currentTarget, { kind: 'delete', selection })}><Trash2 /> {t('actions.deletePlan')}</Button>
      </div>}
    </section> : <>
      {writes.feedback(showValues && dialog ? key : undefined, list.rows.length > 0)}
      {list.missing && <p role="alert">{t('quiet.notFound')}</p>}
      <InstallmentPortfolio records={records} count={list.rows.length} summary={summary} filter={filters.tab || 'ALL'} loading={list.loading}
        loadError={list.error} hasReading={list.hasReading} recovering={writes.recovering} createBlocked={busy}
        onRetry={() => void list.read()} onOpen={list.select} filters={filters} change={change}
        onFilter={tab => change({ ...filters, tab: tab === 'ALL' ? '' : tab })}
        onNew={event => !active.current && !writes.busy('create') && rememberDialogOrigin(event.currentTarget, { kind: 'edit', editor: { draft: blankPlan(), locale } })} />
    </>}
    {showValues && editor && <InstallmentPlanEditor open creating={action?.status === 'pending'} action={action} form={form} editing={!!editor.original}
      refreshing={!!editor.original && !detail} retryDetail={retryDetail}
      inputLocale={editor.locale} cards={cards.rows} categories={categories.rows} cardNotice={cards.notice} categoryNotice={categories.notice}
      planTypes={types} onSubmit={save}
      onFieldChange={(field, value) => setForm(prev => ({ ...prev, [field]: value }))} onAmountChange={v => updateAmount('totalAmount', v)}
      onCountChange={v => updateAmount('installmentCount', v)} onOpenChange={v => { if (!v) dismissDialog(); }} onCloseAutoFocus={restore} />}
    {showValues && dialog?.kind === 'delete' && <InstallmentDeleteConfirmation open deleting={action?.status === 'pending'} action={action}
      actionDisabled={!detail || list.error || busy} planDescription={dialog.selection.description} onConfirm={remove} onCloseAutoFocus={restore}
      onOpenChange={v => { if (!v) dismissDialog(); }} />}
    {showValues && dialog?.kind === 'pay' && <ConsortiumInstallmentPayment plan open refreshing={selection !== dialog.selection} retryDetail={retryDetail}
      listFeedback={!locked(action) && paymentIssue}
      submitting={action?.status === 'pending'} action={action}
      parent={dialog.selection.description} installment={dialog.row} form={pay} onFieldChange={(field, value) => setPay(prev => ({ ...prev, [field]: value }))}
      onCancel={dismissDialog} onCloseAutoFocus={restore} onConfirm={confirm} />}
  </>;
}

function PlanMetrics({ label, principal, paid, remaining, overdue }: { label: string; principal: number; paid: number; remaining: number; overdue?: number }) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  const values = [['quiet.open', remaining], ['quiet.principal', principal], ['quiet.total', paid + remaining], ['quiet.paid', paid]] as const;
  return <QuietStrip label={label}>
    {values.map(([key, amount], i) =>
      <FinanceMetric key={key} kind="currency" variant="compact" label={t(key)} value={currencyFmt(amount, locale)}
        caption={i === 0 && overdue !== undefined ? t('portfolio.overdueCount', { count: overdue }) : undefined}
        valueClassName={cn('mt-1 break-words', i === 0 ? 'text-xl' : 'text-base')} />)}
  </QuietStrip>;
}

function PlanProgress({ plan }: { plan: InstallmentPlan }) {
  const t = useSafeTranslations('installments');
  const label = `${plan.paidInstallments} / ${plan.installmentCount}`;
  return <div className="space-y-1.5"><span className="font-mono">{label}</span>
    <FinanceProgress label={t('quiet.count')} value={plan.paidInstallments} max={plan.installmentCount} valueText={label} showHeader={false} /></div>;
}

export function InstallmentPortfolio({ summary, count, records, filter, loading, loadError, hasReading, recovering, createBlocked, onRetry, onFilter, onNew, onOpen, filters = defaultFilters, change = () => {} }: {
  summary: { totalFinanced: number; totalPaid: number; remaining: number; overdueCount: number };
  count: number; records: InstallmentPlan[]; filter: string; loading?: boolean; loadError?: boolean; onRetry?: () => void;
  hasReading?: boolean; recovering?: boolean; createBlocked?: boolean;
  filters?: PortfolioFilters; change?: (filters: PortfolioFilters) => void; onFilter: (value: string) => void;
  onNew: (event: MouseEvent<HTMLButtonElement>) => void; onOpen: (plan: InstallmentPlan) => void;
}) {
  const t = useSafeTranslations('installments');
  const shared = useSafeTranslations('shared');
  const { showValues } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  const { capture, ...search } = usePrivateQuery(filters.search, value => change({ ...filters, search: value }));
  const panel = usePortfolioPanel(filters, change, buildInstallmentPlanTypes(t));
  return <section aria-labelledby="installments-title" onChangeCapture={capture}>
    <QuietHeading id="installments-title" title={t('title')} description={t('subtitle')} actions={
      <Button aria-disabled={createBlocked} onClick={createBlocked ? undefined : onNew} data-quiet-focus="plan-new"><Plus />{t('actions.newPlan')}</Button>} />
    {loading && <div role="status">{t('loading')}<Skeleton className="h-24" /></div>}
    {loadError && !recovering && <div role="alert">{t('errors.loadPlans')} {hasReading && shared('feedback.lastReading')}
      <Button variant="link" onClick={onRetry}>{t('actions.retry')}</Button></div>}
    {!loading && ((!loadError && !recovering) || (hasReading && count > 0)) && <>
      <PlanMetrics label={t('summary.ariaLabel')} principal={summary.totalFinanced} paid={summary.totalPaid} remaining={summary.remaining} overdue={summary.overdueCount} />
      <QuietFilters {...search} {...panel} label={t('quiet.search')} count={records.length} total={count} onClear={() => change(defaultFilters)}
        tab={filter === 'ALL' ? '' : filter} onTabChange={onFilter} tabs={[...INSTALLMENT_FILTER_TABS.map(f => ({ value: f.key === 'ALL' ? '' : f.key, label: t(f.labelKey) })),
          { value: 'CANCELLED', label: t('planStatus.CANCELLED') }]} />
      {records.length === 0 ? <p role="status">{t(count ? 'quiet.filtered' : 'empty.ALL')}</p> :
        <QuietTable label={t('portfolio.sectionTitle')} rows={records} rowKey={p => p.id} columns={[
          { key: 'plan', label: t('quiet.plan'), render: p => <div className="wrap-anywhere"><strong>{text(p.description)}</strong>
            <p className="text-xs text-muted-foreground">{t((INSTALLMENT_PLAN_TYPE_META[p.type] ?? INSTALLMENT_PLAN_TYPE_META.FINANCING).labelKey)} · <QuietAmount value={p.totalAmount} /></p>
            <small>{text([p.card?.name, p.category?.name].filter(Boolean).join(' · '))}</small></div> },
          { key: 'status', label: t('quiet.status'), render: p => <span className={cn('rounded-md bg-muted px-2 py-1 text-xs', displayStatus(p) === 'OVERDUE' && 'text-[var(--ds-accent-danger)]')}>{t(INSTALLMENT_PLAN_STATUS_KEYS[displayStatus(p)])}</span> },
          { key: 'count', label: t('quiet.count'), render: p => <PlanProgress plan={p} /> },
          { key: 'due', label: t('quiet.nextDue'), render: p => <NextPayment next={p.nextInstallment} /> },
          { key: 'amount', label: t('quiet.open'), align: 'end', sensitive: true, render: p => p.metrics ? <QuietAmount value={p.metrics.remainingAmount} /> : '—' },
          { key: 'action', label: t('quiet.action'), align: 'end', render: p => <Button variant="link" className="min-h-11 px-0" id={`plan-row-${p.id}`} data-quiet-focus={`plan-row-${p.id}`}
            aria-label={t('actions.openAriaLabel', { description: text(p.description) })} onClick={() => onOpen(p)}>{t('quiet.view')}<ChevronRight /></Button> },
        ]} />}
    </>}
  </section>;
}

export function InstallmentEntries({ plan, paying, onPay, childId, next }: {
  plan: InstallmentPlan; paying: string | null; childId?: string; next?: NextDue | null;
  onPay: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  const [filter, setFilter] = useState('ALL');
  const jump = useRef(false);
  const rows = plan.installments?.filter(r => r.installmentPlanId === plan.id) ?? [];
  const first = firstOpen(rows, next);
  const filtered = rows.filter(r => filter === 'ALL' || (filter === 'PAID' ? r.status === 'PAID' : filter === 'OVERDUE' ? r.isOverdue : r.status !== 'PAID'));
  useEffect(() => {
    if (jump.current && first) { jump.current = false; document.getElementById(`entry-${first.id}`)?.focus(); }
  }, [filter, first]);
  return <section className="space-y-3" aria-label={t('entries.title')}>
    <div role="group" aria-label={t('entries.filters.ariaLabel')} className="quiet-actions">
      {(['ALL','PENDING','PAID','OVERDUE'] as const).map(tab => <Button key={tab} aria-pressed={filter === tab}
        variant={filter === tab ? 'secondary' : 'ghost'} onClick={() => setFilter(tab)}>{t(`entries.filters.${tab}`)}</Button>)}
      <Button variant="outline" disabled={!first} onClick={() => {
        if (filter === 'ALL') document.getElementById(`entry-${first?.id}`)?.focus();
        else { jump.current = true; setFilter('ALL'); }
      }}>{t('actions.jumpToNextPending')}</Button>
    </div>
    {!filtered.length && <p>{t(rows.length ? 'entries.emptyFiltered' : 'entries.empty')}</p>}
    <ul className="divide-y rounded-xl border bg-card">{filtered.map(row => {
      const status = row.status === 'PAID' ? 'PAID' : row.isOverdue ? 'OVERDUE' : 'PENDING';
      const config = INSTALLMENT_ENTRY_STATUS_META[status];
      return <li key={row.id} id={`entry-${row.id}`} tabIndex={-1} className="quiet-row flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
        <div><strong>{t('entries.label', { number: row.number, total: plan.installmentCount })}</strong>
          <p>{t('entries.dueDate', { date: dateFmt(row.dueDate, locale) })}</p>
          {row.paidDate && <p>{t('entries.paidOn', { date: dateFmt(row.paidDate, locale) })}</p>}</div>
        <span className={cn('rounded px-2 py-1 text-xs', config.className)}>{status === 'PENDING' && dueDay(new Date(row.dueDate)) === localDay(new Date()) ? t('quiet.today') : t(config.labelKey)}</span>
        <QuietAmount value={row.amount} />
        {row.status !== 'PAID' && plan.status !== 'COMPLETED' && childId == null && <Button variant="outline" disabled={paying !== null}
          aria-label={t('entries.payAriaLabel', { number: row.number, total: plan.installmentCount })} data-quiet-focus={`pay-${row.id}`}
          onClick={event => onPay(row.id, event)}>{t('entries.pay')}</Button>}
      </li>;
    })}</ul>
  </section>;
}
