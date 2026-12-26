'use client';

import { useState, useEffect, useCallback, useRef, type MouseEvent } from 'react';
import { MoreHorizontal, Pencil, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from 'zustand';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { currencyFmt } from '@/lib/helpers';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { createQuietAction, QuietFeedback, type QuietStatus } from '@/components/shared/quiet-feedback';
import { maskQuietText, parseQuietAmount } from '@/lib/quiet-format';
import { useAppStore } from '@/lib/store';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import {
  BudgetGoalEditor,
  type BudgetGoalCategoryOption,
  type BudgetGoalDraft,
} from './budget-goal-editor';

interface BudgetGoal {
  id: string;
  name: string;
  description: string;
  targetAmount: number;
  currentAmount: number;
  categoryId: string | null;
  category: { id: string; name: string; color: string } | null;
  startDate: string;
  endDate: string | null;
  isCompleted: boolean;
}

const emptyForm: BudgetGoalDraft = {
  name: '',
  description: '',
  targetAmount: '',
  currentAmount: '0',
  categoryId: 'none',
  endDate: '',
};

const panel = 'min-w-0 space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5';

type FocusTarget = Pick<HTMLElement, 'isConnected' | 'focus'>;

export function restoreBudgetGoalFocus(origin: FocusTarget | null, fallback: FocusTarget | null) {
  const target = origin?.isConnected ? origin : fallback;
  if (target?.isConnected) target.focus();
}

function focusIfVacant(target: HTMLButtonElement | null) {
  if (!target?.isConnected) return;
  const { activeElement, body } = target.ownerDocument;
  if (activeElement === body || !activeElement?.isConnected) target.focus();
}

export function restoreBudgetGoalFocusAfterDeletion(
  deletedId: string,
  goals: readonly Pick<BudgetGoal, 'id'>[],
  activeElement: object | null,
  body: object,
  fallback: FocusTarget | null,
) {
  if (activeElement === body && !goals.some((goal) => goal.id === deletedId)) {
    restoreBudgetGoalFocus(null, fallback);
  }
}

export function BudgetGoalRow({ goal, onEdit, onDelete, onToggle, showValues = true, blocked = false }: {
  blocked?: boolean;
  goal: BudgetGoal;
  onEdit: (goal: BudgetGoal, trigger: HTMLButtonElement | null) => void;
  onDelete: (goal: BudgetGoal) => void;
  onToggle: (goal: BudgetGoal) => void;
  showValues?: boolean;
}) {
  const t = useSafeTranslations('goals');
  const locale = useSafeLocale();
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const openingEditor = useRef(false);
  const name = showValues ? goal.name : maskQuietText(goal.name);
  const percent = goal.targetAmount > 0 ? Math.min((goal.currentAmount / goal.targetAmount) * 100, 100) : 0;
  const remaining = Math.max(goal.targetAmount - goal.currentAmount, 0);
  const width = Math.max(0, percent);
  const metrics: Array<[string, number]> = [
    [t('budgetGoals.metrics.current'), goal.currentAmount],
    [t('budgetGoals.metrics.target'), goal.targetAmount],
    ...(!goal.isCompleted && remaining > 0 ? [[t('budgetGoals.metrics.remaining'), remaining] as [string, number]] : []),
  ];

  return (
    <li className="grid min-w-0 gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-5">
      <div className="min-w-0">
        <h3 className="break-words text-sm font-semibold">{name}</h3>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words text-xs text-muted-foreground">
          <span>{goal.isCompleted ? t('budgetGoals.status.completed') : t('budgetGoals.status.active')}</span>
          {goal.category && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full border border-border" style={{ backgroundColor: goal.category.color }} />
              <span className="min-w-0 break-words">{showValues ? goal.category.name : maskQuietText(goal.category.name)}</span>
            </span>
          )}
        </p>
        {goal.description && <p className="mt-1 break-words text-sm text-muted-foreground">{showValues ? goal.description : maskQuietText(goal.description)}</p>}
      </div>
      <div className="min-w-0 space-y-1.5 text-xs">
        <FinanceProgress
          label={t('budgetGoals.progressLabel')}
          ariaLabel={t('budgetGoals.progressAriaLabel', { name })}
          value={showValues ? width : 0}
          min={0}
          max={100}
          unit="%"
          displayValue={showValues ? `${Math.round(percent)}%` : '•••'}
          valueText={showValues ? `${Math.round(percent)}%` : '•••'}
        />
        <dl className="flex flex-wrap gap-x-4 gap-y-1">
          {metrics.map(([label, value]) => (
            <FinanceMetric key={label} variant="compact" label={label} value={currencyFmt(value, locale)} showValues={showValues} maskedValue={t('maskedValue')} valueClassName="text-xs font-normal" />
          ))}
        </dl>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        {!goal.isCompleted && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild disabled={blocked}>
              <Button ref={menuTrigger} type="button" variant="outline" size="icon" aria-label={t('budgetGoals.actions.more', { name })}><MoreHorizontal aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" onCloseAutoFocus={(event) => {
              // Do not pull focus back out of the editor or off a new target.
              if (openingEditor.current || document.activeElement !== document.body) event.preventDefault();
              openingEditor.current = false;
            }}>
              <DropdownMenuItem onSelect={() => {
                openingEditor.current = true;
                onEdit(goal, menuTrigger.current);
              }}><Pencil aria-hidden="true" /> {t('budgetGoals.actions.edit')}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onToggle(goal)}><CheckCircle2 aria-hidden="true" /> {t('budgetGoals.actions.markCompleted')}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(goal)}><Trash2 aria-hidden="true" /> {t('budgetGoals.actions.delete')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button type="button" variant="outline" size="sm" className="min-h-9" aria-disabled={blocked} onClick={() => { if (!blocked) onToggle(goal); }}>
          {goal.isCompleted ? t('budgetGoals.actions.reopen') : t('budgetGoals.actions.markCompleted')}
        </Button>
      </div>
    </li>
  );
}

const busy = (status: QuietStatus) => status === 'pending' || status === 'refreshing' || status === 'checking';
const locked = (status: QuietStatus) => busy(status) || status === 'uncertain' || status === 'readback';
const readComplete = (status: QuietStatus) => status === 'saved' || status === 'checked';

/** A SPA conserva a operação entre destinos e sob máscara. Somente a lista montada pode reler. */
export function createBudgetGoalOperations() {
  type Reader = (signal: AbortSignal) => Promise<boolean>;
  let current: Reader | undefined;
  let reading: AbortController | undefined;
  // Há uma só gravação/conferência bloqueada. Ela aguarda a leitura vigente,
  // não o transporte do primeiro GET, que pode até ignorar o cancelamento.
  let finishReadback: ((ok: boolean) => void) | undefined;
  function finish(ok: boolean) {
    finishReadback?.(ok);
    finishReadback = undefined;
  }
  async function refresh() {
    if (!current) return;
    reading?.abort();
    reading = new AbortController();
    const { signal } = reading;
    const ok = await current(signal);
    if (!signal.aborted) finish(ok);
  }
  return {
    action: createQuietAction(),
    connect(read: Reader) {
      current = read;
      return () => {
        if (current !== read) return;
        current = undefined;
        reading?.abort();
        // Uma remontagem no mesmo ciclo assume a leitura; na ausência da
        // lista, devolver a operação à recuperação sem esperar pela rede.
        queueMicrotask(() => { if (!current) finish(false); });
      };
    },
    isCurrent: (read: Reader) => current === read,
    refresh,
    read() {
      if (!current || !useAppStore.getState().showValues) return Promise.resolve(false);
      return new Promise<boolean>(resolve => {
        finishReadback = resolve;
        void refresh();
      });
    },
  };
}

export type BudgetGoalOperations = ReturnType<typeof createBudgetGoalOperations>;

export function BudgetGoalsWidget({ showValues = true, refreshCounter = 0, operations: sharedOperations }: {
  showValues?: boolean; refreshCounter?: number; operations?: BudgetGoalOperations;
} = {}) {
  const t = useSafeTranslations('goals');
  const locale = useSafeLocale();
  const [goals, setGoals] = useState<BudgetGoal[]>([]);
  const [categories, setCategories] = useState<BudgetGoalCategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [opening, setOpening] = useState<{ id?: string; initial: BudgetGoalDraft } | null>(null);
  const active = useRef<typeof opening>(null);
  const [form, setForm] = useState<BudgetGoalDraft>(emptyForm);
  const [operations] = useState(() => sharedOperations ?? createBudgetGoalOperations());
  const { action } = operations;
  const { status, onReadback } = useStore(action);
  const blocked = locked(status);
  const createButton = useRef<HTMLButtonElement>(null);
  const dialogOrigin = useRef<HTMLButtonElement | null>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const restoreRetry = useRef(false);
  const pendingDeletionFocus = useRef(new Set<string>());

  // O botão de recuperação sai do DOM ao iniciar a releitura. Só herdar o
  // foco se ele ainda era o controle ativo no momento da remoção.
  const trackRetry = useCallback((node: HTMLButtonElement | null) => {
    const previous = retryButton.current;
    if (!node && previous && previous.ownerDocument.activeElement === previous) restoreRetry.current = true;
    retryButton.current = node;
  }, []);

  useEffect(() => {
    if (!restoreRetry.current || busy(status) || opening) return;
    const target = retryButton.current ?? createButton.current;
    if (!target) return;
    restoreRetry.current = false;
    focusIfVacant(target);
  }, [status, opening, loading, error]);

  const fetchData = useCallback(async (signal: AbortSignal) => {
    // A confirmação descreve a leitura que concluiu a operação, não a próxima consulta.
    const state = action.getState();
    if (readComplete(state.status)) state.reset();
    try {
      const [goalsRes, catsRes] = await Promise.all([
        fetch('/api/budgets', { signal }),
        fetch('/api/categories', { signal }),
      ]);
      if (signal.aborted) return false;
      if (!goalsRes.ok) throw new Error();
      const nextGoals = await goalsRes.json();
      const nextCategories = catsRes.ok ? await catsRes.json() : null;
      if (signal.aborted) return false;
      if (!Array.isArray(nextGoals)) throw new Error();
      setError(false);
      setGoals(nextGoals);
      if (Array.isArray(nextCategories)) setCategories(nextCategories);
      return true;
    } catch {
      if (!signal.aborted) setError(true);
      return false;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [action]);

  useEffect(() => operations.connect(fetchData), [operations, fetchData]);
  useEffect(() => {
    // Ao montar, trocar idioma ou recarregar, retomar a leitura confirmada.
    // Uma gravação incerta ainda exige conferência explícita.
    const state = action.getState();
    if (state.status === 'readback') void state.onReadback();
    else void operations.refresh();
  }, [action, operations, locale, refreshCounter]);

  useEffect(() => {
    if (pendingDeletionFocus.current.size === 0) return;
    // Wait for the refreshed list to commit and the menu's focus scope to close.
    const frame = requestAnimationFrame(() => {
      for (const id of pendingDeletionFocus.current) {
        if (goals.some((goal) => goal.id === id)) continue;
        pendingDeletionFocus.current.delete(id);
        restoreBudgetGoalFocusAfterDeletion(id, goals, document.activeElement, document.body, createButton.current);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [goals]);

  const isCurrent = () => showValues && useAppStore.getState().showValues && operations.isCurrent(fetchData);
  const available = () => isCurrent() && !locked(action.getState().status);
  const open = (trigger: HTMLButtonElement | null, goal?: BudgetGoal) => {
    if (!available() || active.current) return;
    action.getState().reset();
    dialogOrigin.current = trigger;
    const decimal = (amount: number) => locale === 'en' ? String(amount) : String(amount).replace('.', ',');
    const initial = goal ? {
      name: goal.name,
      description: goal.description,
      targetAmount: decimal(goal.targetAmount),
      currentAmount: decimal(goal.currentAmount),
      categoryId: goal.categoryId || 'none',
      endDate: goal.endDate ? goal.endDate.split('T')[0] : '',
    } : emptyForm;
    active.current = { id: goal?.id, initial };
    setOpening(active.current);
    setForm(initial);
  };

  const close = () => {
    if (!opening || active.current !== opening) return;
    active.current = null;
    setOpening(null);
    setForm(emptyForm);
  };

  const persist = (method: 'POST' | 'PUT' | 'DELETE', payload: { id?: string } & Record<string, unknown>, message: string) => {
    if (!available() || active.current !== opening) return;
    return action.getState().submit({
      isCurrent: () => active.current === opening && isCurrent(),
      write: async () => {
        try {
          const response = await fetch('/api/budgets', {
            method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          });
          if (!response.ok || response.status === 202) {
            const rejected = response.status >= 400 && response.status < 500 && response.status !== 408;
            const body = rejected ? await response.json().catch(() => null) : null;
            const fallback = method === 'DELETE' ? t('budgetGoals.toasts.deleteError') : t('budgetGoals.toasts.saveError');
            if (isCurrent()) toast.error(rejected ? body?.error || fallback : t('budgetGoals.toasts.connectionError'));
          }
          return response;
        } catch (error) {
          if (isCurrent()) toast.error(t('budgetGoals.toasts.connectionError'));
          throw error;
        }
      },
      onConfirmed: () => toast.success(message),
      read: async () => {
        if (isCurrent() && method === 'DELETE' && payload.id) pendingDeletionFocus.current.add(payload.id);
        const ok = await operations.read();
        if (ok && isCurrent()) close();
        return ok;
      },
    });
  };

  const handleSubmit = async () => {
    if (!opening || opening !== active.current || !available()) return;
    const changed = (key: keyof BudgetGoalDraft) => !opening.id || form[key] !== opening.initial[key];
    if (!form.name.trim()) {
      toast.error(t('budgetGoals.toasts.nameRequired'));
      return;
    }
    const target = changed('targetAmount') ? parseQuietAmount(form.targetAmount, locale) : undefined;
    if (target !== undefined && !target) {
      toast.error(t('budgetGoals.toasts.targetPositive'));
      return;
    }

    const current = changed('currentAmount') ? parseQuietAmount(form.currentAmount.trim() || '0', locale) : undefined;
    if (current === null) {
      toast.error(t('budgetGoals.toasts.currentInvalid'));
      return;
    }
    return persist(opening.id ? 'PUT' : 'POST', {
      id: opening.id,
      name: changed('name') ? form.name.trim() : undefined,
      description: changed('description') ? form.description.trim() : undefined,
      targetAmount: target,
      currentAmount: current,
      categoryId: changed('categoryId') ? (form.categoryId === 'none' ? null : form.categoryId) : undefined,
      endDate: changed('endDate') ? form.endDate || null : undefined,
    }, t(opening.id ? 'budgetGoals.toasts.updated' : 'budgetGoals.toasts.created'));
  };

  return (
    <>
      {!opening && <QuietFeedback status={(loading || error) && readComplete(status) ? 'idle' : status}
        onReadback={onReadback} readbackRef={trackRetry} />}
      <BudgetGoalsContent
        goals={goals}
        loading={loading}
        error={error}
        blocked={blocked || !!opening}
        createButtonRef={createButton}
        retryButtonRef={trackRetry}
        onCreate={event => open(event.currentTarget)}
        onEdit={(goal, trigger) => open(trigger, goal)}
        onDelete={goal => !opening && persist('DELETE', { id: goal.id }, t('budgetGoals.toasts.deleted'))}
        onToggle={goal => !opening && persist('PUT', { id: goal.id, isCompleted: !goal.isCompleted },
          t(goal.isCompleted ? 'budgetGoals.toasts.reopened' : 'budgetGoals.toasts.completed'))}
        onRetry={operations.refresh}
        showValues={showValues}
      />
      <BudgetGoalEditor
        mode={opening?.id ? 'edit' : 'create'}
        open={showValues && !!opening}
        submitting={busy(status)}
        status={status}
        onReadback={onReadback}
        form={form}
        categories={categories}
        onFieldChange={(field, value) => {
          if (opening && active.current === opening && available()) setForm(prev => ({ ...prev, [field]: value }));
        }}
        onOpenChange={next => { if (!next && !busy(action.getState().status)) close(); }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (active.current || !isCurrent()) return;
          const origin = dialogOrigin.current;
          dialogOrigin.current = null;
          focusIfVacant(retryButton.current ?? (origin?.isConnected ? origin : createButton.current));
        }}
        onSubmit={handleSubmit}
      />
    </>
  );
}

export function BudgetGoalsContent({
  goals,
  loading,
  error,
  createButtonRef,
  retryButtonRef,
  onCreate,
  onEdit,
  onDelete,
  onToggle,
  onRetry,
  blocked = false,
  showValues = true,
}: {
  blocked?: boolean;
  goals: BudgetGoal[];
  loading: boolean;
  error: boolean;
  createButtonRef?: React.Ref<HTMLButtonElement>;
  retryButtonRef?: React.Ref<HTMLButtonElement>;
  onCreate: (event: MouseEvent<HTMLButtonElement>) => void;
  onEdit: (goal: BudgetGoal, trigger: HTMLButtonElement | null) => void;
  onDelete: (goal: BudgetGoal) => void;
  onToggle: (goal: BudgetGoal) => void;
  onRetry: () => void;
  showValues?: boolean;
}) {
  const t = useSafeTranslations('goals');
  if (loading) {
    return (
      <section data-qa="quiet-budget-goals" aria-label={t('budgetGoals.title')} aria-busy="true" className={panel}>
        <h2 className="font-semibold">{t('budgetGoals.title')}</h2>
        <p role="status" className="text-sm text-muted-foreground">{t('budgetGoals.loading')}</p>
      </section>
    );
  }
  if (error) {
    return (
      <section data-qa="quiet-budget-goals" aria-label={t('budgetGoals.title')} className={panel}>
        <h2 className="font-semibold">{t('budgetGoals.title')}</h2>
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <p role="alert" className="text-sm text-muted-foreground">{t('budgetGoals.error')}</p>
          {/* Na recuperação da gravação, só QuietFeedback pode avançar a operação. */}
          {!blocked && <Button ref={retryButtonRef} variant="outline" size="sm" className="min-h-9" onClick={onRetry}>{t('common.retry')}</Button>}
        </div>
      </section>
    );
  }
  const activeCount = goals.filter((g) => !g.isCompleted).length;
  const completedCount = goals.filter((g) => g.isCompleted).length;
  return (
    <section data-qa="quiet-budget-goals" aria-label={t('budgetGoals.title')} className={panel}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{t('budgetGoals.title')}</h2>
          <p className="text-xs text-muted-foreground">{t('budgetGoals.summary', { activeCount, completedCount })}</p>
        </div>
        <Button ref={createButtonRef} aria-disabled={blocked} variant="default" size="sm" className="min-h-9" onClick={onCreate}><Plus aria-hidden="true" /> {t('budgetGoals.newGoal')}</Button>
      </header>
      {goals.length === 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium">{t('budgetGoals.emptyTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('budgetGoals.emptyDescription')}</p>
          <Button disabled={blocked} variant="outline" size="sm" onClick={onCreate}>{t('budgetGoals.createGoal')}</Button>
        </div>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {goals.map((goal) => <BudgetGoalRow key={goal.id} goal={goal} blocked={blocked} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} showValues={showValues} />)}
        </ul>
      )}
    </section>
  );
}
