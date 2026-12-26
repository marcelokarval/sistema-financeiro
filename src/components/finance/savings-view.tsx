'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, MoreHorizontal, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { QuietFeedback, useDialogListFeedback, useQuietAction, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { EmptyState } from '@/components/shared/ui-helpers';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt, numberFmt, rateFmt } from '@/lib/helpers';
import { savingsGoalDisplayPercent, savingsGoalRemaining } from '@/lib/savings-goal-state';
import { maskQuietText, parseQuietAmount, privateFilterSearch } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { useQuietListReadback } from '@/hooks/use-quiet-list-readback';
import { SAVINGS_EDITOR_TYPES, SAVINGS_FILTER_TABS, SAVINGS_GOAL_COLORS, SAVINGS_TYPE_KEYS } from './portfolio-i18n';
import { referenceName, SavingsContributionDialog, type SavingsContributionDraft, type SavingsContributionTarget } from './savings-contribution-dialog';
import { SavingsGoalEditor, type SavingsGoalDraft } from './savings-goal-editor';
import { useQuietHistoryState, useQuietReturnSelection } from './sidebar';

interface SavingsGoal extends SavingsContributionTarget {
  type: string;
  description: string | null;
  targetAmount: number;
  monthlyContribution: number | null;
  yieldRate: number | null;
  targetDate: string | null;
  color: string;
  isCompleted: boolean;
  createdAt: string;
}

interface Account { id: string; name: string }
type Origin = HTMLButtonElement | null;
type Opening = {
  kind: 'detail' | 'edit' | 'deposit' | 'delete' | 'create'; id?: string; locale: string;
  initial?: SavingsGoalDraft;
};
type GoalRow = SavingsGoal & { priority?: number };
const emptyFilters = { search: '', type: '', status: '', due: '', sort: '' };
const emptyDeposit: SavingsContributionDraft = { amount: '', description: '' };
const emptyGoal: SavingsGoalDraft = {
  name: '', type: 'SAVINGS', description: '', targetAmount: '', currentAmount: '0',
  monthlyContribution: '', yieldRate: '', targetDate: '', accountId: 'none',
  color: SAVINGS_GOAL_COLORS[0].value, priority: '',
};
const complete = (goal: SavingsGoal) => goal.isCompleted;
const left = (goal: SavingsGoal) => Math.max(0, goal.targetAmount - goal.currentAmount);
const decimal = (amount: number, locale: string) => numberFmt(amount, locale, { useGrouping: false, maximumFractionDigits: 2 });
const optionalAmount = (value: string, locale: string) => value.trim() ? parseQuietAmount(value, locale) : null;

function editableValues(form: SavingsGoalDraft, locale: string) {
  return {
    name: form.name.trim(), type: form.type, description: form.description.trim() || null,
    targetAmount: parseQuietAmount(form.targetAmount, locale),
    monthlyContribution: optionalAmount(form.monthlyContribution, locale),
    yieldRate: optionalAmount(form.yieldRate, locale), color: form.color,
    targetDate: form.targetDate || null, accountId: form.accountId === 'none' ? null : form.accountId,
  };
}

export function restoreSavingsFocusAfterDeletion(
  deletedId: string, goals: readonly Pick<SavingsGoal, 'id'>[],
  activeElement: Pick<HTMLElement, 'isConnected'> | null, body: object,
  fallback: Pick<HTMLElement, 'isConnected' | 'focus'> | null,
): boolean {
  if (goals.some(goal => goal.id === deletedId)) return false;
  if (activeElement !== body && activeElement?.isConnected) return false;
  if (!fallback?.isConnected) return false;
  fallback.focus();
  return true;
}

function GoalFilter({ label, keyName, value, options, onChange }: {
  label: string; keyName: string; value: string; options: readonly (readonly string[])[]; onChange: (value: string) => void;
}) {
  return <label className="grid min-w-0 gap-2 text-sm font-medium">{label}
    <select className="w-full rounded-lg border px-3" name={keyName} value={value}
      onChange={event => onChange(event.currentTarget.value)}>
      {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select>
  </label>;
}

function useGoalLabels() {
  const t = useSafeTranslations('savings');
  const { showValues } = useQuietPrivacy();
  const locale = useSafeLocale();
  const safe = (value: string) => showValues ? value : maskQuietText(value);
  return {
    t, locale, showValues, safe,
    account: (goal: SavingsGoal) => safe(referenceName(goal, t('contribution.linkedAccountFallback'), t('contribution.accountNone'))),
    due: (goal: SavingsGoal) => goal.targetDate ? dateFmt(goal.targetDate, locale) : t('filters.none'),
    status: (goal: SavingsGoal) => complete(goal) ? t('row.completed') : t('row.inProgress'),
    type: (goal: SavingsGoal) => SAVINGS_TYPE_KEYS[goal.type] ? t(SAVINGS_TYPE_KEYS[goal.type]) : safe(goal.type),
  };
}

function GoalProgress({ goal }: { goal: SavingsGoal }) {
  const { t, locale } = useGoalLabels();
  const percent = savingsGoalDisplayPercent(goal);
  const formatted = numberFmt(percent, locale, { maximumFractionDigits: 1 });
  return <div className="space-y-1.5">
    <FinanceProgress label={t('row.progressLabel')} ariaLabel={t('row.progressAriaLabel', { name: goal.name })}
      value={percent} showHeader={false} valueText={t('row.progressValueText', {
        percent: formatted, current: currencyFmt(goal.currentAmount, locale), target: currencyFmt(goal.targetAmount, locale),
      })} />
    <p className="flex flex-wrap justify-end gap-x-1 text-xs text-muted-foreground min-[900px]:justify-start">
      <span>{t('row.ofTarget', { percent: `${formatted}%` })}</span>
      <QuietAmount value={goal.targetAmount} className="whitespace-nowrap" />
    </p>
  </div>;
}

function GoalRemaining({ goal, className }: { goal: SavingsGoal; className?: string }) {
  const { t, locale, showValues } = useGoalLabels();
  const { amount, subcent } = savingsGoalRemaining(goal.currentAmount, goal.targetAmount);
  if (showValues && subcent) return <span className={className}>{t('row.subcentRemaining', { amount: currencyFmt(0.01, locale) })}</span>;
  return <QuietAmount value={amount} className={className} />;
}

export function SavingsGoalTable({ rows, actions }: { rows: GoalRow[]; actions: (goal: GoalRow) => ReactNode }) {
  const { t, locale, showValues, safe, type, status, due, account } = useGoalLabels();
  return <QuietTable label={t('list.ariaLabel')} rows={rows} rowKey={goal => goal.id}
    className="!rounded-t-none [&_th]:!rounded-none [&_td:last-child>.quiet-cell-label]:hidden"
    columns={[
      { key: 'goal', label: t('row.target'), render: goal => {
        const Icon = SAVINGS_EDITOR_TYPES.find(item => item.value === goal.type)?.icon ?? PiggyBank;
        return <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
            <Icon aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0"><strong className="font-semibold">{safe(goal.name)}</strong>
            <p className="text-xs text-muted-foreground">{type(goal)} · {due(goal)}</p>
            {goal.priority && <p className="text-xs text-muted-foreground">{t('filters.priority')} {numberFmt(goal.priority, locale)}</p>}
            {showValues && !!goal.yieldRate && <p className="text-xs text-muted-foreground">{t('row.rate')} · {t('row.yieldRate', { rate: rateFmt(goal.yieldRate, locale) })}</p>}
          </div>
        </div>;
      } },
      { key: 'account', label: t('editor.accountLabel'), render: account },
      { key: 'progress', label: t('row.recordedTarget'), render: goal => <div className="space-y-1">
        <QuietAmount value={goal.currentAmount} className="whitespace-nowrap font-semibold" />
        {showValues && <GoalProgress goal={goal} />}
        <p className="text-xs text-muted-foreground">{status(goal)}</p>
      </div> },
      { key: 'left', label: t('row.left'), align: 'end', sensitive: true,
        render: goal => <GoalRemaining goal={goal} className="font-semibold" /> },
      { key: 'actions', label: t('actions.label'), align: 'end', render: actions },
    ]} />;
}

export function SavingsGoalRow({ goal, onOpen, onDeposit, onEdit, onDelete, blocked }: {
  goal: SavingsGoal; onOpen: (origin: Origin) => void; onDeposit: (origin: Origin) => void;
  onEdit: (origin: Origin) => void; onDelete: (origin: Origin) => void; blocked?: boolean;
}) {
  const t = useSafeTranslations('savings');
  const menu = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const fromMenu = (action: (origin: Origin) => void) => {
    openingDialog.current = true;
    action(menu.current);
  };
  const name = useQuietPrivacy().showValues ? goal.name : maskQuietText(goal.name);
  return <div className="quiet-actions gap-1">
    <Button variant="link" className="px-1" data-quiet-focus={`goal-${goal.id}`} id={`goal-${goal.id}`}
      aria-label={t('actions.detailsAria', { name })} onClick={event => onOpen(event.currentTarget)}>
      {t('actions.details')} <ChevronRight aria-hidden="true" />
    </Button>
    {!complete(goal) && <Button variant="secondary" className="px-2" aria-disabled={blocked}
      data-quiet-focus={`deposit-${goal.id}`} aria-label={t('actions.depositAriaLabel', { name })}
      onClick={event => { if (!blocked) onDeposit(event.currentTarget); }}>
      <Plus aria-hidden="true" /> {t('actions.deposit')}
    </Button>}
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={menu} variant="ghost" size="icon" data-quiet-focus={`more-${goal.id}`}
          aria-label={t('actions.moreActionsAriaLabel', { name })}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={event => {
        if (openingDialog.current) { event.preventDefault(); openingDialog.current = false; }
      }}>
        <DropdownMenuItem disabled={blocked} onSelect={() => fromMenu(onEdit)}><Pencil aria-hidden="true" />{t('actions.edit')}</DropdownMenuItem>
        {!complete(goal) && <DropdownMenuItem disabled={blocked} onSelect={() => fromMenu(onDeposit)}><Plus aria-hidden="true" />{t('actions.deposit')}</DropdownMenuItem>}
        <DropdownMenuItem disabled={blocked} variant="destructive" onSelect={() => fromMenu(onDelete)}><Trash2 aria-hidden="true" />{t('actions.delete')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}

export function SavingsView() {
  const { t, locale, showValues, safe, account, due, status, type } = useGoalLabels();
  const shared = useSafeTranslations('shared');
  const { guard } = useQuietPrivacy();
  const refresh = useAppStore(state => state.refreshVersion);
  const target = useAppStore(state => state.target);
  const requested = useAppStore(state => state.newGoalRequested);
  const [goals, setGoals] = useState<SavingsGoal[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountError, setAccountError] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [missingTarget, setMissingTarget] = useState(false);
  const [filters, setFilters] = useQuietHistoryState('savings', emptyFilters);
  const rememberList = useQuietReturnSelection('savings');
  const [draft, setDraft] = useState(emptyFilters);
  // A API não persiste prioridade: é uma preferência de ordenação desta entrada do histórico.
  const [priorities, setPriorities] = useQuietHistoryState<Record<string, number | undefined>>('savings-priority', {});
  const [opening, setOpening] = useState<Opening | null>(null);
  const active = useRef<Opening | null>(null);
  const superseded = useRef<QuietTarget | null>(null);
  const [form, setForm] = useState(emptyGoal);
  const [deposit, setDeposit] = useState(emptyDeposit);
  const [invalid, setInvalid] = useState<keyof SavingsGoalDraft | 'amount'>();
  const origin = useRef<Origin>(null);
  const createButton = useRef<Origin>(null);
  const removed = useRef<string | null>(null);
  const changedRowFocus = useRef<{ id: string; trigger: Origin } | null>(null);
  const accountGeneration = useRef(0);
  const action = useQuietAction();
  const checking = action.status === 'checking' || action.status === 'uncertain';
  const pending = action.status === 'pending' || action.status === 'checking';
  const blocked = pending || checking || action.status === 'readback' || action.status === 'refreshing';
  const rowBlocked = blocked || loadError;
  const selected = goals?.find(item => item.id === opening?.id);
  const validGoals = useRef<SavingsGoal[] | null>(null);

  const { load: read, readback, recovering, feedbackStatus } = useQuietListReadback(action, async isCurrent => {
    validGoals.current = null;
    setLoading(true);
    try {
      const response = await fetch('/api/savings');
      const data = response.ok ? await response.json() : null;
      if (!isCurrent()) return false;
      if (!Array.isArray(data) || !data.every(item => item && typeof item.id === 'string' && typeof item.name === 'string'
        && Number.isFinite(item.currentAmount) && Number.isFinite(item.targetAmount))) throw new Error();
      validGoals.current = data; setGoals(data);
      setLoadError(false);
      return true;
    } catch {
      if (isCurrent()) { validGoals.current = null; setLoadError(true); }
      return false;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  });

  const listFeedback = useDialogListFeedback(loadError, !selected || goals?.filter(g => g.id === opening?.id).length !== 1, loading, read);
  const readAccounts = useCallback(async () => {
    const version = ++accountGeneration.current;
    try {
      const response = await fetch('/api/accounts');
      const data = response.ok ? await response.json() : null;
      if (version !== accountGeneration.current) return;
      if (!Array.isArray(data)) throw new Error();
      setAccounts(data);
      setAccountError(false);
    } catch {
      if (version === accountGeneration.current) setAccountError(true);
    }
  }, []);

  useEffect(() => {
    const invalidate = () => { accountGeneration.current++; };
    void read(); void readAccounts();
    return invalidate;
  }, [read, readAccounts, refresh]);

  useEffect(() => {
    if (goals && removed.current && !goals.some(goal => goal.id === removed.current)) {
      restoreSavingsFocusAfterDeletion(removed.current, goals, document.activeElement, document.body, createButton.current);
      removed.current = null;
    }
    const focus = changedRowFocus.current;
    if (!goals || !focus) return;
    changedRowFocus.current = null;
    if (active.current || focus.trigger?.isConnected || typeof document === 'undefined') return;
    if (document.activeElement !== document.body && document.activeElement?.isConnected) return;
    const details = document.getElementById(`goal-${focus.id}`);
    (details?.isConnected ? details : createButton.current)?.focus();
  }, [goals]);

  const close = useCallback(() => { active.current = null; setOpening(null); }, []);
  const open = useCallback((kind: Opening['kind'], button: Origin, goal?: SavingsGoal) => {
    if (kind !== 'detail' && blocked) return;
    const start = () => {
      if (kind === 'deposit') {
        const live = validGoals.current?.filter(item => item.id === goal?.id);
        if (live?.length !== 1 || complete(live[0])) return;
      }
      if (active.current?.kind === 'detail' && kind !== 'detail') rememberList();
      const initial = kind === 'edit' && goal ? {
        name: goal.name, type: goal.type, description: goal.description ?? '', color: goal.color,
        targetAmount: decimal(goal.targetAmount, locale), currentAmount: decimal(goal.currentAmount, locale),
        monthlyContribution: goal.monthlyContribution ? decimal(goal.monthlyContribution, locale) : '',
        yieldRate: goal.yieldRate ? decimal(goal.yieldRate, locale) : '',
        targetDate: goal.targetDate?.split('T')[0] ?? '', accountId: goal.accountId ?? 'none',
        priority: String(priorities[goal.id] ?? ''),
      } : undefined;
      const next = { kind, id: goal?.id, locale, initial };
      // Uma escolha feita durante o GET prevalece apenas sobre a intenção já recebida.
      superseded.current = useAppStore.getState().target;
      origin.current = button;
      active.current = next;
      setOpening(next);
      setInvalid(undefined);
      setMissingTarget(false);
      if (kind !== 'detail') action.reset();
      if (kind === 'deposit') setDeposit(emptyDeposit);
      if (kind === 'create') setForm(emptyGoal);
      if (initial) setForm(initial);
    };
    if (kind === 'detail') start(); else guard(start);
  }, [action, blocked, guard, locale, priorities, rememberList]);

  useEffect(() => {
    if (requested && !blocked && useAppStore.getState().newGoalRequested) {
      useAppStore.getState().clearNewGoalRequest();
      open('create', createButton.current);
    }
  }, [requested, blocked, open]);

  useEffect(() => {
    if (target?.view !== 'savings' || loading || loadError || !goals || pending || useAppStore.getState().target !== target) return;
    if (superseded.current !== target) {
      const goal = goals.find(item => item.id === target.id);
      if (goal) open('detail', typeof document === 'undefined' ? null : document.getElementById(`goal-${goal.id}`) as Origin, goal);
      else { close(); setMissingTarget(!!target.id); }
    }
    superseded.current = null;
    useAppStore.getState().clearTarget();
  }, [goals, target, loading, loadError, open, close, pending]);

  const restore = (event: Event) => {
    event.preventDefault();
    if (active.current && active.current !== opening) return;
    // O Radix agenda o retorno após desmontar o portal. Respeite o foco já movido nesse intervalo.
    if ((opening?.kind === 'deposit' || opening?.kind === 'edit') && typeof document !== 'undefined'
      && document.activeElement !== document.body && document.activeElement?.isConnected) return;
    const details = opening?.kind === 'deposit' && typeof document !== 'undefined'
      ? document.getElementById(`goal-${opening.id}`) : null;
    const button = origin.current?.isConnected ? origin.current : details ?? createButton.current;
    button?.focus();
  };

  const rememberPriority = (id: string) => setPriorities(prev => ({
    ...prev, [id]: form.priority ? Number(form.priority) : undefined,
  }));

  const submit = async (method: string, payload: object) => {
    if (!opening || blocked || (opening.id && loadError) || !useAppStore.getState().showValues) return;
    // A máscara protege a abertura e o envio, mas não invalida a confirmação já em curso.
    const isCurrent = () => active.current === opening;
    const contribution = opening.kind === 'deposit';
    const url = contribution ? '/api/savings/deposit' : '/api/savings';
    await action.submit({
      isCurrent, read: readback,
      write: async () => {
        try {
          const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          if ((!response.ok || response.status === 202) && isCurrent()) toast.error(shared(
            response.status >= 400 && response.status < 500 && response.status !== 408 ? 'feedback.rejected' : 'feedback.uncertain'));
          return response;
        } catch (error) {
          if (isCurrent()) toast.error(shared('feedback.uncertain'));
          throw error;
        }
      },
      onConfirmed(response) {
        if ((contribution || method === 'PUT') && opening.id) changedRowFocus.current = { id: opening.id, trigger: origin.current };
        if (method === 'DELETE') {
          removed.current = opening.id ?? null;
          origin.current = createButton.current;
        }
        if (opening.kind === 'edit' || opening.kind === 'create') {
          if (opening.id) rememberPriority(opening.id);
          else if (form.priority) void response.json().then(created => {
            if (typeof created?.id === 'string') rememberPriority(created.id);
          }).catch(() => toast.error(t('errors.priority')));
        }
        toast.success(t(contribution ? 'toast.depositSuccess' : method === 'DELETE' ? 'toast.goalDeleted'
          : method === 'POST' ? 'toast.goalCreated' : 'toast.goalUpdated'));
        close();
      },
    });
  };

  const save = async () => {
    if (!opening || active.current !== opening || blocked || !useAppStore.getState().showValues
      || (opening.id && (listFeedback || validGoals.current !== goals))) return;
    const values = editableValues(form, opening.locale);
    const { targetAmount, monthlyContribution, yieldRate } = values;
    const currentAmount = optionalAmount(form.currentAmount, opening.locale);
    const error = !form.name.trim() ? 'name' : !targetAmount ? 'targetAmount'
      : !opening.id && form.currentAmount.trim() && currentAmount == null ? 'currentAmount'
      : form.monthlyContribution.trim() && monthlyContribution == null ? 'monthlyContribution'
      : form.yieldRate.trim() && yieldRate == null ? 'yieldRate'
      : form.priority && !/^[1-9]\d?$/.test(form.priority) ? 'priority' : undefined;
    if (error) {
      setInvalid(error);
      document.getElementById(`goal-${({ name: 'name', targetAmount: 'target', currentAmount: 'current',
        monthlyContribution: 'monthly', yieldRate: 'yield', priority: 'priority' })[error]}`)?.focus();
      return;
    }
    if (opening.kind === 'create') {
      await submit('POST', { ...values, currentAmount: currentAmount ?? 0 });
      return;
    }
    if (!opening.id || !opening.initial) return;
    // Compare com a abertura, nunca com a lista atualizada por realtime durante a edição.
    const original = editableValues(opening.initial, opening.locale);
    const changes = Object.entries(values).filter(([key, value]) => value !== original[key as keyof typeof original]);
    if (changes.length) await submit('PUT', { id: opening.id, ...Object.fromEntries(changes) });
    else {
      rememberPriority(opening.id);
      close();
    }
  };

  const contribute = async () => {
    if (!selected || opening?.kind !== 'deposit' || active.current !== opening || loading || loadError
      || validGoals.current !== goals || complete(selected)) return;
    const amount = parseQuietAmount(deposit.amount, opening.locale);
    if (!amount) { setInvalid('amount'); document.getElementById('deposit-amount')?.focus(); return; }
    await submit('POST', { savingsGoalId: selected.id, amount, description: deposit.description.trim() || undefined });
  };
  const check = action.onReadback;
  useEffect(() => {
    if (action.status === 'checked' && opening && opening.kind !== 'detail') close();
  }, [action.status, opening, close]);

  const list = goals ?? [];
  const query = normalizeSearchText(filters.search.trim());
  const year = new Date().getFullYear();
  const rows = list.filter(goal => {
    if (filters.type && filters.type !== goal.type) return false;
    if (filters.status && (filters.status === 'done') !== complete(goal)) return false;
    if (filters.due === 'none' && goal.targetDate) return false;
    if (filters.due === 'year' && !goal.targetDate?.startsWith(String(year))) return false;
    if (filters.due === 'next' && !goal.targetDate?.startsWith(String(year + 1))) return false;
    return !query || normalizeSearchText([goal.name, type(goal), goal.account?.name ?? account(goal), goal.description].join(' ')).includes(query);
  }).map(goal => ({ ...goal, priority: priorities[goal.id] })).sort((a, b) => {
    if (filters.sort === 'left') return left(b) - left(a);
    if (filters.sort === 'amount') return b.currentAmount - a.currentAmount;
    if (filters.sort === 'name') return a.name.localeCompare(b.name, locale);
    return (a.priority ?? Infinity) - (b.priority ?? Infinity);
  });
  const fields = [
    { key: 'type', label: t('filters.type'), options: SAVINGS_FILTER_TABS.map(item => [item.value === 'ALL' ? '' : item.value, t(item.labelKey)]) },
    { key: 'due', label: t('filters.due'), options: [['', t('filters.ALL')], ['year', t('filters.year')], ['next', t('filters.next')], ['none', t('filters.none')]] },
    { key: 'sort', label: t('filters.sort'), options: [['', t('filters.default')], ['name', t('filters.name')], ['amount', t('filters.amount')], ['priority', t('filters.priority')], ['left', t('row.left')]] },
  ] as const;
  const feedback = <QuietFeedback status={feedbackStatus} onReadback={check} lastReading={list.length > 0} />;
  const dialog = { open: true, onOpenChange: (value: boolean) => {
    if (value || pending || active.current !== opening) return;
    if (opening?.kind === 'detail') rememberList();
    close();
  }, onCloseAutoFocus: restore };
  const editor = { ...dialog, submitting: pending, status: action.status, onReadback: check };

  return <section aria-labelledby="savings-title" className="min-w-0">
    <QuietHeading title={t('title')} id="savings-title" description={t('subtitle')} actions={
      <Button ref={createButton} id="savings-create" data-quiet-focus="savings-create" aria-disabled={blocked}
        onClick={event => open('create', event.currentTarget)}><Plus aria-hidden="true" />{t('actions.newGoal')}</Button>
    } />
    {(!opening || opening.kind === 'detail' || !showValues) && feedback}
    {loading && <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>}
    {loadError && !blocked && <div role="alert" className="quiet-actions mb-4">
      {t('list.loadError')} {goals && shared('feedback.lastReading')}
      <Button variant="outline" onClick={read}>{t('actions.retry')}</Button>
    </div>}
    {missingTarget && <p role="status">{t('errors.unavailable')}</p>}
    {goals && (list.length > 0 || (!loadError && !recovering)) && <>
      <QuietStrip label={t('summary.ariaLabel')}>
        <FinanceMetric variant="strip" kind="currency" label={t('summary.totalAccumulated')}
          value={<QuietAmount value={list.reduce((sum, goal) => sum + goal.currentAmount, 0)} />} caption={t('summary.independent')} />
        <FinanceMetric variant="strip" kind="count" label={t('summary.completedGoals')}
          value={`${numberFmt(list.filter(complete).length, locale)} / ${numberFmt(list.length, locale)}`} />
        <FinanceMetric variant="strip" kind="currency" label={t('summary.monthlyContribution')}
          value={<QuietAmount value={list.reduce((sum, goal) => sum + (goal.monthlyContribution ?? 0), 0)} />} />
      </QuietStrip>
      <QuietFilters label={t('filters.search')}
        {...privateFilterSearch(filters.search, showValues, search => setFilters(prev => ({ ...prev, search })))}
        tabs={[{ value: '', label: t('filters.ALL') }, { value: 'active', label: t('row.inProgress') }, { value: 'done', label: t('row.completed') }]}
        tab={filters.status} onTabChange={status => setFilters(prev => ({ ...prev, status }))}
        count={loading ? null : rows.length} total={list.length} onClear={() => setFilters(emptyFilters)}
        chips={fields.filter(field => filters[field.key]).map(({ key, label, options }) => ({
          key, label: `${label}: ${options.find(([value]) => value === filters[key])?.[1]}`,
          onRemove: () => setFilters(prev => ({ ...prev, [key]: '' })),
        }))} onPanelOpen={() => setDraft(filters)} onApply={() => setFilters(draft)}
        panel={fields.map(({ key, label, options }) => <GoalFilter key={key} keyName={key} label={label}
          options={options} value={draft[key]} onChange={value => setDraft(prev => ({ ...prev, [key]: value }))} />)} />
      <div className="rounded-t-[var(--ds-radius-lg)] border border-b-0 bg-card px-(--ds-space) py-4">
        <h2 className="text-lg font-semibold">{t('list.title')}</h2>
      </div>
      {rows.length ? <SavingsGoalTable rows={rows} actions={goal => <SavingsGoalRow goal={goal} blocked={rowBlocked}
        onOpen={button => open('detail', button, goal)} onEdit={button => open('edit', button, goal)}
        onDeposit={button => open('deposit', button, goal)} onDelete={button => open('delete', button, goal)} />} />
        : <div className="rounded-b-xl border bg-card"><EmptyState icon={PiggyBank}
          title={list.length ? shared('queryPanel.filtered') : t('list.emptyAllTitle')}
          subtitle={list.length ? t('list.emptyFilteredSubtitle') : t('list.emptyAllSubtitle')} /></div>}
    </>}
    {opening?.kind === 'detail' && <FinanceFormDialogShell {...dialog} title={selected ? safe(selected.name) : t('actions.details')}
      description={selected ? `${type(selected)} · ${status(selected)}` : t('errors.unavailable')}
      footer={selected && <>
        <Button variant="ghost" disabled={rowBlocked} onClick={() => open('delete', origin.current, selected)}>{t('actions.delete')}</Button>
        <Button variant="outline" disabled={rowBlocked} onClick={() => open('edit', origin.current, selected)}>{t('actions.edit')}</Button>
        {!complete(selected) && <Button disabled={rowBlocked} onClick={() => open('deposit', origin.current, selected)}><Plus aria-hidden="true" />{t('actions.deposit')}</Button>}
      </>}>
      {selected && <div className="space-y-4 text-sm">
        <dl className="grid gap-3 sm:grid-cols-2">
          <FinanceMetric variant="compact" kind="currency" label={t('row.accumulated')} value={<QuietAmount value={selected.currentAmount} />} />
          <FinanceMetric variant="compact" kind="currency" label={t('row.target')} value={<QuietAmount value={selected.targetAmount} />} />
          <FinanceMetric variant="compact" kind="currency" label={t('row.left')} value={<GoalRemaining goal={selected} />} />
          <FinanceMetric variant="compact" kind="currency" label={t('summary.monthlyContribution')} value={<QuietAmount value={selected.monthlyContribution ?? 0} />} />
          <FinanceMetric variant="compact" kind="percent" label={t('row.rate')} value={t('row.yieldRate', { rate: rateFmt(selected.yieldRate ?? 0, locale) })} />
          <div><dt className="text-muted-foreground">{t('editor.accountLabel')}</dt><dd>{account(selected)}</dd></div>
          <div><dt className="text-muted-foreground">{t('filters.due')}</dt><dd>{due(selected)}</dd></div>
          <div><dt className="text-muted-foreground">{t('filters.priority')}</dt><dd>{priorities[selected.id] ?? shared('noneOption')}</dd></div>
        </dl>
        {showValues && <GoalProgress goal={selected} />}
        <p className="rounded-lg bg-secondary p-3">{t('row.effect')}</p>
        {showValues && selected.description && <p>{selected.description}</p>}
      </div>}
    </FinanceFormDialogShell>}
    {showValues && (opening?.kind === 'edit' || opening?.kind === 'create') && <SavingsGoalEditor {...editor}
      listFeedback={opening.kind === 'edit' && !blocked && listFeedback}
      mode={opening.kind} form={form} accounts={accounts} accountError={accountError} retryAccounts={readAccounts}
      missing={opening.kind === 'edit' && !selected} invalid={invalid !== 'amount' ? invalid : undefined}
      onFieldChange={(key, value) => { setInvalid(undefined); setForm(prev => ({ ...prev, [key]: value })); }} onSubmit={save} />}
    {showValues && opening?.kind === 'deposit' && <SavingsContributionDialog {...editor}
      goal={selected && !complete(selected) ? selected : null} inputLocale={opening.locale}
      loading={loading} loadError={loadError} retry={read}
      form={deposit} invalid={invalid === 'amount'} onSubmit={contribute}
      onFieldChange={(key, value) => { setInvalid(undefined); setDeposit(prev => ({ ...prev, [key]: value })); }} />}
    {showValues && opening?.kind === 'delete' && <FinanceConfirmationDialogShell {...dialog} pending={pending}
      rejected={action.status === 'rejected'} title={t('delete.title')}
      description={selected ? <><strong>{selected.name}</strong> · {t('delete.description')}</> : t('errors.unavailable')}
      footer={<>
        {checking && feedback}
        <AlertDialogCancel disabled={pending}>{t('delete.cancel')}</AlertDialogCancel>
        {selected && !checking && <AlertDialogAction disabled={rowBlocked}
          className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline"
          onClick={event => { event.preventDefault(); return submit('DELETE', { id: selected.id }); }}>
          {t('delete.confirm')}
        </AlertDialogAction>}
      </>} />}
  </section>;
}
