'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { format } from 'date-fns';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { createQuietAction, QuietFeedback, type QuietStatus } from '@/components/shared/quiet-feedback';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt, percentFmt } from '@/lib/helpers';
import { maskQuietText, parseQuietAmount } from '@/lib/quiet-format';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useQuietReadState } from '@/hooks/use-quiet-read-state';
import { getDateFnsLocale } from './analytics-i18n';
import { observeQuery, type QueryResult } from './dashboard-query';
import { MonthlyBudgetEditor, type BudgetDestinationStatus, type MonthlyBudgetCategoryOption, type MonthlyBudgetDraft } from './monthly-budget-editor';

interface BudgetItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  amount: number;
  spent: number;
  remaining: number;
  percentage: number;
  isOverBudget: boolean;
}

interface DeleteIntent {
  generation: number;
  period: string;
  view: ReturnType<typeof useAppStore.getState>['currentView'];
  trigger: HTMLButtonElement | null;
  phase: 'open' | 'cancelled' | 'confirmed';
}

type DeleteAction = ReturnType<typeof createQuietAction>;
const subscribeToIdle = () => () => {};
function useDeleteStatus(action?: DeleteAction) {
  return useSyncExternalStore<QuietStatus>(action?.subscribe ?? subscribeToIdle,
    () => action?.getState().status ?? 'idle', () => 'idle');
}

const smallText = 'text-xs leading-relaxed text-muted-foreground';
// O mesmo arredondamento decimal do currencyFmt, antes de somar ou comparar.
// Multiplicar o Float por 100 antes de arredondar perderia o centavo de 1.005.
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', useGrouping: false });
function cents(value: number) {
  const digits = brl.formatToParts(value)
    .filter(part => part.type === 'integer' || part.type === 'fraction')
    .map(part => part.value).join('');
  return Math.sign(value) * Number(digits);
}
function budgetValues({ spent, amount }: BudgetItem) {
  const limitCents = cents(amount);
  const spentCents = cents(spent);
  return { limitCents, spentCents, pct: limitCents > 0 ? spentCents / limitCents * 100 : 0 };
}
const emptyDraft: MonthlyBudgetDraft = { amount: '', categoryId: '', month: '', year: '' };
const draftPeriod = ({ month, year }: MonthlyBudgetDraft) => `${Number(year)}-${Number(month)}`;

function budgetActionBlocked(status: QuietStatus): status is BudgetDestinationStatus {
  return ['pending', 'refreshing', 'readback', 'uncertain', 'checking'].includes(status);
}

function focusDeleteAnnouncement(node: HTMLParagraphElement | null) {
  node?.focus();
}

export function BudgetRow({ budget, showValues, onEdit, onDelete, disabled }: {
  budget: BudgetItem; showValues: boolean; disabled?: boolean;
  onEdit: (trigger?: HTMLButtonElement | null) => void; onDelete: (trigger?: HTMLButtonElement | null) => void;
}) {
  const t = useSafeTranslations('goals.monthlyBudget.row');
  const locale = useSafeLocale();
  const { limitCents, spentCents, pct } = budgetValues(budget);
  const remaining = limitCents - spentCents;
  const excess = remaining < 0;
  const category = showValues ? budget.categoryName : maskQuietText(budget.categoryName);
  const used = t('usedPct', { pct: percentFmt(pct, locale, { signed: false, precision: 0 }) });
  const difference = t(excess ? 'exceededBy' : 'remaining', { amount: currencyFmt(Math.abs(remaining) / 100, locale) });
  const status = excess ? 'exceeded' : pct >= 90 ? 'critical' : pct >= 60 ? 'warning' : 'good';
  return <li className="mt-2">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <button type="button" disabled={disabled} onClick={event => onEdit(event.currentTarget)} aria-label={`${t('edit')}: ${category}`}
        className="flex items-center gap-1 text-left text-[.83rem] font-medium text-primary hover:underline">
        {category}<Pencil size={14} aria-hidden="true" className="shrink-0" />
      </button>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
        {showValues ? <span className="quiet-amount text-[.83rem] font-semibold">{currencyFmt(spentCents / 100, locale)} <span className="font-normal text-muted-foreground">/ {currencyFmt(limitCents / 100, locale)}</span></span> : '••••••'}
        <button type="button" disabled={disabled} aria-label={`${t('delete')}: ${category}`} onClick={event => onDelete(event.currentTarget)}
          className="grid min-w-8 place-items-center text-muted-foreground hover:bg-secondary hover:text-destructive"><Trash2 size={15} aria-hidden="true" /></button>
      </div>
    </div>
    {showValues && <>
      <FinanceProgress label={category} value={pct} valueText={`${used} · ${difference}`} showHeader={false}
        tone={excess ? 'danger' : pct >= 85 ? 'warning' : 'primary'} trackClassName="h-[7px]" />
      <p className={cn('mt-1.5 text-xs', excess ? 'text-(--ds-accent-danger)' : 'text-muted-foreground')}>
        <span className="sr-only">{t(`status.${status}`)} · </span>{used} · {difference}
      </p>
    </>}
  </li>;
}

async function readBudgets(month: number, year: number, signal?: AbortSignal) {
  const response = await fetch(`/api/monthly-budgets?month=${month}&year=${year}`, { signal });
  if (!response.ok) throw new Error('Orçamento indisponível');
  const data: { budgets: BudgetItem[] } = await response.json();
  if (!Array.isArray(data?.budgets) || data.budgets.some(row => !Number.isFinite(row.spent) || !Number.isFinite(row.amount) || row.amount <= 0)) throw new Error('Orçamento inválido');
  return data.budgets.map(row => ({ row, pct: budgetValues(row).pct }))
    .sort((a, b) => b.pct - a.pct).map(({ row }) => row);
}

export function MonthlyBudgetTracker({ showValues = true, refreshCounter = 0 }: { showValues?: boolean; refreshCounter?: number } = {}) {
  const t = useSafeTranslations('goals');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const fieldId = useId();
  const [request, setRequest] = useState(0);
  const [settled, setSettled] = useState<{ key: string; period: string; rows?: BudgetItem[]; error: boolean } | null>(null);
  const [categories, setCategories] = useState<QueryResult<MonthlyBudgetCategoryOption[]>>({ status: 'loading' });
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [deletion, setDeletion] = useState<{ budget: BudgetItem | null; period: string; confirmed: boolean } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const liveDraft = useRef(draft);
  const [action] = useState(createQuietAction);
  const [status, setStatus] = useState(action.getState().status);
  const [deleteActions, setDeleteActions] = useState<Record<string, { action: DeleteAction; limit?: number | null }>>({});
  const [readLimit, setReadLimit] = useState<number | null>(null);
  const [generation, setGeneration] = useState(0);
  const opening = useRef(0);
  const reads = useQuietReadState();
  const controller = useRef<AbortController | null>(null);
  const latest = useRef<{ period: string; rows: BudgetItem[] } | null>(null);
  const submittedPeriod = useRef('');
  const activeReading = useRef({ month: 0, year: 0, key: '' });
  const activeDeleteAction = useRef<DeleteAction | null>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const deleteIntent = useRef<DeleteIntent | null>(null);
  const section = useRef<HTMLElement>(null);
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const monthLabel = format(now, 'MMMM yyyy', { locale: getDateFnsLocale(locale) });
  const period = `${currentYear}-${currentMonth}`;
  const deleteAction = deleteActions[period]?.action;
  const deleteStatus = useDeleteStatus(deleteAction);
  const destination = draftPeriod(draft);
  const destinationAction = dialogOpen && !editingBudget ? deleteActions[destination]?.action : undefined;
  const destinationStatus = useDeleteStatus(destinationAction);
  const pendingDelete = showValues && deletion?.period === period ? deletion.budget : null;
  if (deletion?.budget && !pendingDelete) setDeletion({ ...deletion, budget: null });
  const key = `${period}-${request}-${refreshCounter}-${locale}`;
  const queryStatus = settled?.key !== key ? 'loading' : settled.error ? 'error' : 'ready';
  const previous = settled?.period === period ? settled.rows : undefined;
  const draftInPeriod = Number(draft.month) === currentMonth && Number(draft.year) === currentYear;
  const deleteRecovering = deleteStatus === 'refreshing' || deleteStatus === 'readback';
  const editorRecovering = (status === 'refreshing' || status === 'readback') && draftInPeriod;
  const recovering = deleteRecovering || editorRecovering;
  const refreshBudgets = () => setRequest(value => value + 1);
  const deleteBlocked = budgetActionBlocked(deleteStatus);
  const blocked = budgetActionBlocked(status) || deleteBlocked;
  const busy = status === 'pending' || status === 'checking';
  const deleteBusy = deleteStatus === 'pending' || deleteStatus === 'checking';

  useEffect(() => action.subscribe((state, previous) => {
    // A abertura conferida não pode voltar a aceitar o mesmo envio ao expirar o aviso.
    if (state.status === 'idle' && previous.status === 'checked') {
      ++opening.current;
      setDialogOpen(false);
    }
    setStatus(state.status);
  }), [action]);
  useEffect(() => {
    // Associar a ação à leitura visível sem consultar ao abrir uma confirmação.
    activeDeleteAction.current = deleteAction ?? null;
    return deleteAction?.subscribe((state, previous) => {
      if (state.status !== 'idle' || previous.status !== 'checked' || deleteIntent.current?.phase !== 'open') return;
      ++opening.current;
      deleteIntent.current = null;
      setDeletion(current => current?.budget ? { ...current, budget: null } : current);
    });
  }, [deleteAction]);
  useEffect(() => {
    if (!showValues || deleteIntent.current?.period !== period) deleteIntent.current = null;
  }, [showValues, period]);
  useEffect(() => () => {
    deleteIntent.current = null;
    activeReading.current = { month: 0, year: 0, key: '' };
  }, []);
  const [load] = useState(() => async () => {
    const { month, year, key } = activeReading.current;
    const period = `${year}-${month}`;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    try {
      const rows = await readBudgets(month, year, next.signal);
      if (next.signal.aborted) return false;
      latest.current = { period, rows };
      setSettled({ key, period, rows, error: false });
      return true;
    } catch {
      if (!next.signal.aborted) setSettled(last => ({ key, period, error: true, rows: last?.period === period ? last.rows : undefined }));
      return false;
    }
  });
  useEffect(() => {
    activeReading.current = { month: currentMonth, year: currentYear, key };
    const state = action.getState();
    if (state.status === 'saved' || state.status === 'checked') state.reset();
    const deleting = activeDeleteAction.current?.getState();
    if (deleting?.status === 'saved' || deleting?.status === 'checked') deleting.reset();
    if (deleting?.status === 'readback') void deleting.onReadback();
    else if (state.status === 'readback' && submittedPeriod.current === period) void state.onReadback();
    else {
      const visible = load();
      reads.replace({ visible, [period]: visible });
    }
    return () => controller.current?.abort();
  }, [action, currentMonth, currentYear, key, load, reads, period]);

  useEffect(() => observeQuery(async signal => {
    const response = await fetch('/api/categories', { signal });
    if (!response.ok) throw new Error('Categorias indisponíveis');
    type Category = MonthlyBudgetCategoryOption & { type: string };
    const data: { categories: Category[] } | Category[] = await response.json();
    return (Array.isArray(data) ? data : data.categories).filter(category => category.type === 'EXPENSE');
  }, setCategories), [key]);

  function updateDraft(next: MonthlyBudgetDraft) {
    liveDraft.current = next;
    setDraft(next);
  }
  function begin(budget: BudgetItem | null, trigger?: HTMLButtonElement | null, remove = false) {
    const canBegin = () => {
      const current = activeReading.current;
      return current.month === currentMonth && current.year === currentYear && !budgetActionBlocked(action.getState().status)
        && !budgetActionBlocked(activeDeleteAction.current?.getState().status ?? 'idle');
    };
    if (!canBegin()) return;
    useAppStore.getState().guard(() => {
      if (!canBegin()) return;
      action.getState().reset();
      activeDeleteAction.current?.getState().reset();
      if (remove) {
        const record = { action: activeDeleteAction.current ?? createQuietAction() };
        setDeleteActions(current => ({ ...current, [period]: record }));
      }
      const generation = ++opening.current;
      const source = trigger ?? createButtonRef.current;
      setGeneration(generation);
      setReadLimit(null);
      deleteIntent.current = remove ? { generation, period, view: useAppStore.getState().currentView, trigger: source, phase: 'open' } : null;
      origin.current = remove ? null : source;
      setDeletion(remove && budget ? { budget, period, confirmed: false } : null);
      setEditingBudget(remove ? null : budget);
      updateDraft({ categoryId: budget?.categoryId ?? '', amount: budget ? numberFmt(budget.amount, locale, { useGrouping: false, maximumFractionDigits: 2 }) : '',
        month: String(currentMonth), year: String(currentYear) });
      setDialogOpen(!remove);
    });
  }
  function close(confirmed = false) {
    ++opening.current;
    setDialogOpen(false);
    setDeletion(current => current?.budget ? { ...current, budget: null, confirmed } : current);
  }
  function closeDelete(confirmed: boolean) {
    const intent = deleteIntent.current;
    if (intent?.generation !== generation || intent.phase !== 'open' || generation !== opening.current) return;
    intent.phase = confirmed ? 'confirmed' : 'cancelled';
    close(confirmed);
  }

  function restoreDelete(event: Event) {
    event.preventDefault();
    const intent = deleteIntent.current;
    if (intent?.generation !== generation || intent.phase === 'open' || opening.current !== generation + 1) return;
    deleteIntent.current = null;
    const panel = section.current;
    const { currentView, showValues: valuesVisible } = useAppStore.getState();
    const current = activeReading.current;
    if (!panel?.isConnected || !valuesVisible || currentView !== intent.view || intent.period !== `${current.year}-${current.month}`) return;
    const doc = panel.ownerDocument;
    if ((doc.activeElement && doc.activeElement !== doc.body)
      || doc.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
    const confirmed = intent.phase === 'confirmed';
    const trigger = intent.trigger;
    const target = confirmed || !trigger?.isConnected ? createButtonRef.current : trigger;
    if (target?.isConnected && !target.disabled) target.focus();
    else if (!confirmed) panel.focus();
  }

  function restore(event: Event) {
    event.preventDefault();
    const target = origin.current?.isConnected ? origin.current : createButtonRef.current;
    if (target?.isConnected && !target.disabled) target.focus();
    else section.current?.focus();
    origin.current = null;
  }

  async function submit() {
    const operation = pendingDelete ? deleteAction?.getState() : action.getState();
    if (!operation || operation.status === 'checked' || generation !== opening.current || (!dialogOpen && !pendingDelete)) return;
    const amount = parseQuietAmount(draft.amount, locale);
    const month = Number(draft.month);
    const year = Number(draft.year);
    if (!pendingDelete && (!draft.categoryId || !amount || amount <= 0)) {
      toast.error(t('monthlyBudget.toasts.invalidFields'));
      return;
    }
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2021 || year > 2100) {
      toast.error(t('monthlyBudget.toasts.invalidPeriod'));
      return;
    }
    const isCurrent = () => {
      const { showValues, currentView } = useAppStore.getState();
      if (generation !== opening.current || !showValues) return false;
      const current = activeReading.current;
      const intent = deleteIntent.current;
      return !pendingDelete || (intent?.generation === generation && currentView === intent.view
        && current.month === month && current.year === year);
    };
    const method = pendingDelete ? 'DELETE' : editingBudget ? 'PUT' : 'POST';
    const endpoint = '/api/monthly-budgets';
    const submitted = `${year}-${month}`;
    if (!pendingDelete && submitted !== draftPeriod(liveDraft.current)) return;
    // O editor de criação também permite escolher um mês diferente do exibido.
    const competing = pendingDelete ? action.getState().status : deleteActions[submitted]?.action.getState().status;
    if (competing && budgetActionBlocked(competing)) return;
    await operation.submit({
      isCurrent,
      write: async () => {
        if (!pendingDelete) submittedPeriod.current = submitted;
        let response: Response;
        try {
          response = pendingDelete
            ? await fetch(`${endpoint}?id=${encodeURIComponent(pendingDelete.id)}`, { method })
            : await fetch(endpoint, { method, headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(editingBudget ? { id: editingBudget.id, amount } : { categoryId: draft.categoryId, amount, month, year }) });
        } catch (error) {
          if (isCurrent()) toast.error(t('monthlyBudget.toasts.connectionError'));
          throw error;
        }
        if (!response.ok || response.status === 202) {
          const body = await response.json().catch(() => null);
          const fallback = t(pendingDelete ? 'monthlyBudget.toasts.deleteError' : editingBudget ? 'monthlyBudget.toasts.updateError' : 'monthlyBudget.toasts.createError');
          if (isCurrent()) toast.error(typeof body?.error === 'string' ? maskQuietText(body.error) : fallback);
        }
        return response;
      },
      onConfirmed: () => {
        if (pendingDelete) closeDelete(true);
        else { origin.current = createButtonRef.current; close(); }
      },
      read: async () => {
        const current = activeReading.current;
        const samePeriod = current.month === month && current.year === year;
        if (pendingDelete && deleteAction) {
          if (!current.key) return false;
          let hiddenRows: BudgetItem[] | undefined;
          const reading = samePeriod ? load() : readBudgets(month, year).then(rows => { hiddenRows = rows; return true; });
          if (samePeriod) reads.replace({ visible: reading });
          // Outro mês não pode substituir a consulta que resolve este DELETE.
          if (!await reads.follow({ [submitted]: reading })) return false;
          const rows = latest.current?.period === submitted && activeReading.current.month === month
            && activeReading.current.year === year ? latest.current.rows : hiddenRows;
          if (rows) {
            const limit = rows.find(row => row.id === pendingDelete.id)?.amount ?? null;
            setDeleteActions(actions => ({ ...actions, [submitted]: { action: deleteAction, limit } }));
          }
          return true;
        }
        if (samePeriod) {
          const visible = load();
          reads.replace({ [submitted]: visible });
          if (!await reads.follow({ visible })) return false;
        }
        if (samePeriod && (activeReading.current.month !== month || activeReading.current.year !== year)) return false;
        const budgets = samePeriod ? latest.current?.rows ?? [] : await readBudgets(month, year);
        setReadLimit(budgets.find(row => editingBudget ? row.id === editingBudget.id : row.categoryId === draft.categoryId)?.amount ?? null);
        return true;
      },
    });
  }

  const budgets = previous ?? [];
  const limitCents = budgets.reduce((sum, budget) => sum + cents(budget.amount), 0);
  const spentCents = budgets.reduce((sum, budget) => sum + cents(budget.spent), 0);
  const remaining = (limitCents - spentCents) / 100;
  const money = (amount: number) => showValues ? currencyFmt(amount, locale) : t('maskedValue');
  const onReadback = action.getState().onReadback;
  const recoverDelete = () => {
    if (activeDeleteAction.current === deleteAction) return deleteAction?.getState().onReadback();
  };
  const recoverDestination = (beforeRead: () => void) => {
    const state = destinationAction?.getState();
    if (state?.status !== 'uncertain' && state?.status !== 'readback') return;
    if (generation !== opening.current || !activeReading.current.key || !useAppStore.getState().showValues
      || destination !== draftPeriod(liveDraft.current)) return;
    beforeRead();
    return state.onReadback();
  };
  const detail = showValues && (status === 'checked' || status === 'saved') ? <p>
    {draft.month}/{draft.year} · {readLimit === null ? t('monthlyBudget.notFound') : t('monthlyBudget.readLimit', { amount: money(readLimit) })}
  </p> : null;
  const deleteLimit = deleteActions[period]?.limit;
  const deleteDetail = showValues && (deleteStatus === 'checked' || deleteStatus === 'saved') && deleteLimit !== undefined ? <p>
    {currentMonth}/{currentYear} · {deleteLimit === null ? t('monthlyBudget.notFound') : t('monthlyBudget.readLimit', { amount: money(deleteLimit) })}
  </p> : null;
  const options = categories.status === 'ready' ? categories.data : [];
  const years = [currentYear - 1, currentYear, currentYear + 1].map(String);
  const visibleEditor = showValues && dialogOpen;
  const visibleDelete = !!pendingDelete;
  return <section ref={section} id="budget" tabIndex={-1} aria-label={t('monthlyBudget.title')}
    className="quiet-panel h-full min-w-0 rounded-(--ds-radius-lg) border bg-card p-(--ds-space) max-[1051px]:row-start-1">
    {queryStatus === 'ready' && <BudgetTarget section={section} />}
    <BudgetHeader status={queryStatus} monthLabel={monthLabel} disabled={blocked} createButtonRef={createButtonRef}
      keepCreateFocusable={deletion?.confirmed && deletion.period === period}
      recovering={recovering}
      openCreateDialog={trigger => begin(null, trigger)} refreshBudgets={refreshBudgets} />
    {!visibleEditor && !visibleDelete && <>
      {(status !== 'idle' || deleteStatus === 'idle') && <QuietFeedback status={status} detail={detail} onReadback={onReadback} lastReading={editorRecovering && budgets.length > 0} />}
      {deleteStatus !== 'idle' && <QuietFeedback status={deleteStatus} detail={deleteDetail} onReadback={recoverDelete} lastReading={deleteRecovering && budgets.length > 0} />}
    </>}
    {queryStatus === 'error' && previous && !recovering && <p role="status">{shared('feedback.lastReading')}</p>}
    {previous && queryStatus !== 'loading' && (budgets.length ? <>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-[.83rem]"><span className="text-muted-foreground">{t('monthlyBudget.summary.totalSpent')}</span><span className="quiet-amount font-semibold">{money(spentCents / 100)}</span></div>
      <ul>{budgets.map(budget => <BudgetRow key={budget.id} budget={budget} showValues={showValues} disabled={blocked || queryStatus === 'error'}
        onEdit={trigger => begin(budget, trigger)} onDelete={trigger => begin(budget, trigger, true)} />)}</ul>
      <dl className="mt-4 grid gap-2 border-t pt-4 text-[.83rem]">
        <div className="flex flex-wrap justify-between gap-2"><dt>{t('monthlyBudget.summary.totalBudget')}</dt><dd className="quiet-amount">{money(limitCents / 100)}</dd></div>
        <div className="flex flex-wrap justify-between gap-2"><dt>{t('monthlyBudget.summary.available')}</dt><dd className="quiet-amount font-semibold">{money(remaining)}</dd></div>
      </dl>
      {showValues && remaining < 0 && <p className="mt-2 text-xs text-destructive"><strong>{t('monthlyBudget.overBudgetPrefix')}</strong> {t('monthlyBudget.overBudgetMessage', { amount: money(-remaining) })}</p>}
    </> : queryStatus === 'ready' && !recovering && !deleteBlocked && <div className="mt-4 space-y-2"><p className="text-sm font-medium">{t('monthlyBudget.emptyTitle')}</p><p className={smallText}>{t('monthlyBudget.emptyDescription')}</p></div>)}
    <MonthlyBudgetEditor mode={editingBudget ? 'edit' : 'create'} open={visibleEditor} submitting={busy} fieldId={fieldId}
      form={showValues ? draft : emptyDraft} categories={showValues ? options : []} years={years} status={status} detail={detail} onReadback={onReadback} categoryError={categories.status === 'error'} retryCategories={refreshBudgets}
      destinationDeletion={visibleEditor && budgetActionBlocked(destinationStatus) ? { status: destinationStatus, recover: recoverDestination } : undefined}
      loadingCategories={categories.status === 'loading'}
      onFieldChange={(field, value) => updateDraft({ ...liveDraft.current, [field]: value })}
      onOpenChange={open => { if (!open && !busy) close(); }} onCloseAutoFocus={restore} onSubmit={submit} />
    <AlertDialog open={visibleDelete} onOpenChange={open => {
      const current = deleteAction?.getState().status;
      if (!open && visibleDelete && current !== 'pending' && current !== 'checking') closeDelete(false);
    }}>
      <AlertDialogContent className="quiet-confirmation" onCloseAutoFocus={restoreDelete}>
        <AlertDialogHeader><AlertDialogTitle>{t('monthlyBudget.deleteDialog.title')}</AlertDialogTitle>
          <AlertDialogDescription>{visibleDelete && pendingDelete && t('monthlyBudget.deleteDialog.descriptionWithCategory', { category: pendingDelete.categoryName })}</AlertDialogDescription>
        </AlertDialogHeader>
        {deleteBusy ? <p ref={focusDeleteAnnouncement} role="status" aria-atomic="true" tabIndex={0} className="quiet-feedback text-sm">
          {shared(deleteStatus === 'checking' ? 'feedback.checking' : 'feedback.pending')}
        </p> : <QuietFeedback status={deleteStatus} detail={deleteDetail} onReadback={recoverDelete} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteBusy}>{t('monthlyBudget.deleteDialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction disabled={blocked || deleteStatus === 'checked' || queryStatus !== 'ready'} className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline"
            onClick={event => { event.preventDefault(); if (pendingDelete) void submit(); }}>{t('monthlyBudget.deleteDialog.confirm')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}

function BudgetTarget({ section }: { section: RefObject<HTMLElement | null> }) {
  const target = useAppStore(state => state.target);
  useEffect(() => {
    if (target?.view !== 'dashboard' || target.tool !== 'budget' || useAppStore.getState().target !== target) return;
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
    useAppStore.getState().clearTarget();
  }, [target, section]);
  return null;
}

export function BudgetHeader({ status, monthLabel, createButtonRef, openCreateDialog, refreshBudgets, disabled, recovering, keepCreateFocusable }: {
  status: QueryResult<BudgetItem[]>['status']; monthLabel: string; createButtonRef?: RefObject<HTMLButtonElement | null>;
  openCreateDialog: (origin?: HTMLButtonElement | null) => void; refreshBudgets: () => void; disabled?: boolean; recovering?: boolean;
  keepCreateFocusable?: boolean;
}) {
  const t = useSafeTranslations('goals');
  return <>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <div><h2 className="text-lg font-semibold tracking-tight">{t('monthlyBudget.heading')}</h2>
        <p className={smallText}>{t('monthlyBudget.scope')}<span className="sr-only"> · {monthLabel}</span></p></div>
      <Button ref={createButtonRef} variant="secondary" disabled={disabled && !keepCreateFocusable} aria-disabled={disabled && keepCreateFocusable ? true : undefined}
        className={cn('border text-[.83rem]', disabled && keepCreateFocusable && 'opacity-50')}
        onClick={event => { if (!disabled) openCreateDialog(event.currentTarget); }}><Plus aria-hidden="true" />{t('monthlyBudget.newLimit')}</Button>
    </div>
    {status === 'loading' && <p role="status" className={cn(smallText, 'mt-4')}>{t('monthlyBudget.loading')}</p>}
    {status === 'error' && !recovering && <div className="mt-4 space-y-2"><p role="alert" className="text-sm text-destructive">{t('monthlyBudget.error')}</p><Button size="sm" variant="outline" onClick={refreshBudgets}>{t('common.retry')}</Button></div>}
  </>;
}
