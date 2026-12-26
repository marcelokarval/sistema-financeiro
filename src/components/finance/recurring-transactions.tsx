'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { addMonths } from 'date-fns';
import { toast } from 'sonner';
import { useStore } from 'zustand';
import { createQuietAction, QuietFeedback, useQuietPrivacy, type QuietStatus } from '@/components/shared/quiet-feedback';
import { FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt, numberFmt } from '@/lib/helpers';
import { purchaseDateForInput } from '@/lib/purchase-date';
import { parseQuietAmount } from '@/lib/quiet-format';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { RecurringPanel, type RecurringTransaction } from './recurring-panel';
import {
  RecurringTransactionEditor,
  RecurringRemoval,
  type RecurringTransactionDraft,
} from './recurring-transaction-editor';

export { RecurringPanel };

interface Category {
  id: string;
  name: string;
  type: string;
  color: string;
  icon: string;
}

interface Account {
  id: string;
  name: string;
  color: string;
  icon: string;
}

interface CardItem {
  id: string;
  name: string;
  color: string;
  lastFourDigits: string;
}

type RecurringDialog = 'new' | 'edit' | 'delete' | 'process';
type RecurringFocusReturn = { dialog: RecurringDialog; origin: HTMLButtonElement | null };

const isPending = (status: QuietStatus) => status === 'pending' || status === 'checking' || status === 'refreshing';
const isBlocked = (status: QuietStatus) => isPending(status) || status === 'uncertain' || status === 'readback';

function focusFellBack(panel: HTMLElement, withinTool: boolean) {
  const { activeElement, body } = panel.ownerDocument;
  // O FocusScope externo pode assumir foco ao tirar um nó ativo do DOM.
  const tool = withinTool ? panel.closest('[role="dialog"][data-slot="dialog-content"][data-state="open"]') : null;
  return !activeElement || activeElement === body || activeElement === tool;
}

/** O shell sobrevive ao histórico. Só a lista montada pode confirmar uma releitura. */
export function createRecurringOperations() {
  type Reader = () => Promise<void>;
  let active: Reader | undefined;
  // A trava da ação admite uma única conferência. Ela acompanha a lista em
  // vigor, mesmo quando outro GET substitui o iniciado pela gravação.
  let waiting: ((ok: boolean) => void) | undefined;
  function finish(ok: boolean) {
    if (!waiting) return false;
    waiting(ok);
    waiting = undefined;
    return true;
  }
  return {
    action: createQuietAction(),
    connect(read: Reader) {
      active = read;
      return () => {
        if (active !== read) return;
        active = undefined;
        // Uma remontagem no mesmo ciclo pode assumir a consulta pendente.
        queueMicrotask(() => { if (!active) finish(false); });
      };
    },
    isActive: (read: Reader) => active === read,
    finish,
    read(local?: Reader) {
      const read = active ?? local;
      if (read) return new Promise<boolean>(resolve => {
        waiting = resolve;
        void read();
      });
      // A gravação terminou com a ferramenta fechada. Invalidar o Resumo, sem
      // considerar a lista atualizada até uma consulta na próxima abertura.
      useAppStore.getState().refresh();
      return Promise.resolve(false);
    },
  };
}

export function RecurringTransactionsWidget({ showValues = true, target, onResolved, refreshCounter, operations }: {
  showValues?: boolean; target?: QuietTarget; onResolved?: () => void; refreshCounter?: number;
  operations?: ReturnType<typeof createRecurringOperations>;
} = {}) {
  const t = useSafeTranslations('recurring');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const [recurring, setRecurring] = useState<RecurringTransaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [processOpen, setProcessOpen] = useState(false);
  const [lookupsError, setLookupsError] = useState(false);
  const [validation, setValidation] = useState(false);
  const [session] = useState(() => operations ?? createRecurringOperations());
  const action = useStore(session.action);
  const { status, submit, onReadback, reset } = action;
  const [dismissed, setDismissed] = useState<typeof action | null>(null);
  const pending = isPending(status);
  const blocked = isBlocked(status);
  const { guard, showValues: visible } = useQuietPrivacy();
  const resolution = useRef(onResolved);
  const generation = useRef(0);
  const lookupGeneration = useRef(0);
  const ownRefresh = useRef<number | null>(null);
  const [selectedId, setSelectedId] = useState(target?.id);

  const panelRef = useRef<HTMLDivElement>(null);
  const readbackRef = useRef<HTMLButtonElement>(null);
  const failedCreator = useRef<HTMLButtonElement | null>(null);
  const [focusReturn, setFocusReturn] = useState<RecurringFocusReturn | null>(null);
  const latestFocusReturn = useRef<{ request: RecurringFocusReturn; deleted: boolean } | null>(null);
  const [confirmedDeletion, setConfirmedDeletion] = useState(false);
  const formOpening = useRef<object | null>(null);
  const deleteOpening = useRef<object | null>(null);
  const processOpening = useRef<object | null>(null);
  useEffect(() => useAppStore.subscribe((state, previous) => {
    if (previous.showValues && !state.showValues) {
      latestFocusReturn.current = null;
      failedCreator.current = null;
      setConfirmedDeletion(false);
    }
  }), []);

  const restoreFocus = (event: Event, dialog: RecurringDialog) => {
    event.preventDefault();
    const current = latestFocusReturn.current;
    if (focusReturn?.dialog !== dialog || current?.request !== focusReturn) return;
    latestFocusReturn.current = null;
    const panel = panelRef.current;
    if (!panel?.isConnected || !showValues || !useAppStore.getState().showValues || panel.closest('[aria-hidden="true"], [inert]')) return;
    const closingPortal = event.currentTarget as Element | null;
    if (!focusFellBack(panel, current.deleted) && !closingPortal?.contains(panel.ownerDocument.activeElement)) return;

    const origin = current.deleted ? null : focusReturn.origin;
    const create = panel.querySelector<HTMLButtonElement>('[data-recurring-create]:enabled');
    (readbackRef.current ?? (origin?.isConnected && !origin.disabled ? origin : create ?? panel)).focus();
  };

  const attachReadback = useCallback((button: HTMLButtonElement | null) => {
    readbackRef.current = button;
    if (!button) return;
    const creator = failedCreator.current;
    failedCreator.current = null;
    const panel = panelRef.current;
    if (creator && panel?.isConnected && panel.contains(button) && showValues && useAppStore.getState().showValues
      && !panel.closest('[aria-hidden="true"], [inert]')
      && (focusFellBack(panel, true) || panel.ownerDocument.activeElement === creator)) button.focus();
  }, [showValues]);

  // Dialogs
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; initial: RecurringTransactionDraft } | null>(null);

  // Form state
  const defaultNextDateStr = purchaseDateForInput(undefined, addMonths(new Date(), 1));

  const [form, setForm] = useState<RecurringTransactionDraft>({
    description: '',
    amount: '',
    type: 'EXPENSE',
    frequency: 'MONTHLY',
    nextDate: defaultNextDateStr,
    categoryId: '',
    accountId: '',
    cardId: '',
  });

  // ── Data fetching ────────────────────────────────────────────────
  const fetchRecurring = useCallback(async () => {
    const request = ++generation.current;
    const state = session.action.getState();
    if (state.status === 'saved') state.reset();
    // Expirar o aviso sem liberar o mesmo formulário já conferido.
    if (state.status === 'checked') setDismissed(state);
    setLoading(true);
    setLoadError(false);
    let loaded = false;
    try {
      const res = await fetch('/api/recurring');
      if (!res.ok) throw new Error();
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error();
      if (generation.current !== request) return;
      setRecurring(rows);
      resolution.current?.();
      resolution.current = undefined;
      loaded = true;
    } catch {
      if (generation.current === request) {
        // Capturar o criador retido antes de o erro desmontá-lo. Só a ação de
        // releitura explícita montada nessa visita pode receber esse foco.
        const panel = panelRef.current;
        const creator = panel?.querySelector<HTMLButtonElement>('[data-recurring-create][aria-disabled="true"]');
        failedCreator.current = creator && panel?.ownerDocument.activeElement === creator ? creator : null;
        setLoadError(true);
        setConfirmedDeletion(false);
      }
    } finally {
      if (generation.current === request) {
        setLoading(false);
        if (session.finish(loaded) && loaded) {
          const store = useAppStore.getState();
          ownRefresh.current = store.refreshVersion + 1;
          store.refresh();
        }
      }
    }
  }, [session]);
  useEffect(() => session.connect(fetchRecurring), [session, fetchRecurring]);

  const fetchLookups = useCallback(async () => {
    const request = ++lookupGeneration.current;
    try {
      const [cats, accounts, cards] = await Promise.all(['categories', 'accounts', 'cards'].map(async name => {
        const response = await fetch(`/api/${name}`);
        if (!response.ok) throw new Error();
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error();
        return rows;
      }));
      if (request !== lookupGeneration.current) return;
      setCategories(cats);
      setAccounts(accounts);
      setCards(cards);
      setLookupsError(false);
    } catch {
      if (request === lookupGeneration.current) setLookupsError(true);
    }
  }, []);

  const invalidateQueries = useCallback(() => {
    generation.current++;
    lookupGeneration.current++;
  }, []);
  useEffect(() => {
    if (ownRefresh.current !== refreshCounter) {
      const state = session.action.getState();
      if (state.status === 'readback') void state.onReadback();
      else void fetchRecurring();
    }
    ownRefresh.current = null;
    fetchLookups();
    return invalidateQueries;
  }, [session, fetchRecurring, fetchLookups, locale, refreshCounter, invalidateQueries]);

  // ── Computed ─────────────────────────────────────────────────────
  const activeCount = recurring.filter((r) => r.isActive).length;
  const inactiveCount = recurring.filter((r) => !r.isActive).length;
  const monthlyTotal = recurring
    .filter((r) => r.isActive && r.type === 'EXPENSE')
    .reduce((sum, r) => sum + r.amount, 0);
  const monthlyIncome = recurring
    .filter((r) => r.isActive && r.type === 'INCOME')
    .reduce((sum, r) => sum + r.amount, 0);

  // ── Actions ──────────────────────────────────────────────────────
  const openNew = () => {
    formOpening.current = {};
    setEditing(null);
    setForm({
      description: '',
      amount: '',
      type: 'EXPENSE',
      frequency: 'MONTHLY',
      nextDate: defaultNextDateStr,
      categoryId: '',
      accountId: '',
      cardId: '',
    });
    setShowFormDialog(true);
  };

  const openEdit = (r: RecurringTransaction) => {
    formOpening.current = {};
    const initial: RecurringTransactionDraft = {
      description: r.description,
      amount: numberFmt(r.amount, locale, { useGrouping: false, maximumFractionDigits: 2 }),
      type: r.type,
      frequency: r.frequency,
      nextDate: purchaseDateForInput(r.nextDate),
      categoryId: r.categoryId || '',
      accountId: r.accountId || '',
      cardId: r.cardId || '',
    };
    setEditing({ id: r.id, initial });
    setForm(initial);
    setShowFormDialog(true);
  };

  function persist(method: 'POST' | 'PUT' | 'DELETE', body: object | null, message: string,
    opening?: React.RefObject<object | null>, close?: () => void) {
    const token = opening?.current;
    return submit({
      isCurrent: () => useAppStore.getState().showValues && (!operations || operations.isActive(fetchRecurring))
        && (!opening || (!!token && opening.current === token)),
      write: async () => {
        setConfirmedDeletion(false);
        let response: Response;
        try {
          response = await fetch(body ? '/api/recurring' : '/api/recurring/process', {
            method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
          });
        } catch (error) {
          toast.error(shared('feedback.uncertain'));
          throw error;
        }
        if (!response.ok || response.status === 202) {
          const rejected = response.status >= 400 && response.status < 500 && response.status !== 408;
          toast.error(shared(rejected ? 'feedback.rejected' : 'feedback.uncertain'));
        }
        return response;
      },
      onConfirmed: response => {
        if (opening) opening.current = null;
        close?.();
        if (body) toast.success(message);
        else void response.json().then(result => toast.success(Number.isSafeInteger(result.processed)
          ? t('toast.processedCount', { count: result.processed }) : message)).catch(() => toast.success(message));
      },
      read: operations?.read ?? (() => session.read(fetchRecurring)),
    });
  }

  // Comparar com o rascunho de abertura, não com a lista relida: o processamento
  // pode ter avançado a data, e o texto monetário não preserva toda a precisão do Float.
  const initial = editing?.initial;
  const changed = (key: keyof RecurringTransactionDraft) => form[key] !== initial?.[key];
  const unchanged = editing && !Object.keys(form).some(key => changed(key as keyof RecurringTransactionDraft));
  const saveForm = async () => {
    if (blocked || status === 'checked' || lookupsError || unchanged) return;
    const amount = changed('amount') ? parseQuietAmount(form.amount, locale) : undefined;
    if (!form.description.trim() || (amount !== undefined && !amount) || !form.nextDate) {
      setValidation(true);
      toast.error(t('errors.validation'));
      return;
    }
    setValidation(false);
    return persist(editing ? 'PUT' : 'POST', {
      id: editing?.id,
      description: changed('description') ? form.description.trim() : undefined,
      amount,
      type: changed('type') ? form.type : undefined,
      frequency: changed('frequency') ? form.frequency : undefined,
      nextDate: changed('nextDate') ? form.nextDate : undefined,
      categoryId: changed('categoryId') ? form.categoryId || null : undefined,
      accountId: changed('accountId') ? form.accountId || null : undefined,
      cardId: changed('cardId') ? form.cardId || null : undefined,
    }, t(editing ? 'toast.updated' : 'toast.created'), formOpening, () => setShowFormDialog(false));
  };
  const checking = status === 'uncertain' || status === 'checking' || status === 'readback' || status === 'checked';
  const expired = dismissed === action || ((loading || loadError) && (status === 'saved' || status === 'checked'));
  const feedbackStatus = expired ? 'idle' : status;
  const feedback = <QuietFeedback status={feedbackStatus} onReadback={onReadback} />;
  const deleting = recurring.find(entry => entry.id === showDeleteDialog);
  const canOpenNew = () => !isBlocked(session.action.getState().status);
  const launch = (origin: HTMLButtonElement | null, dialog: RecurringDialog, open: () => void) => {
    const waitingForReveal = !useAppStore.getState().showValues;
    guard(() => {
      if (waitingForReveal && (origin?.isConnected === false || (dialog === 'new' && !canOpenNew()))) return;
      const request = { origin, dialog };
      latestFocusReturn.current = { request, deleted: false };
      failedCreator.current = null;
      setFocusReturn(request);
      setConfirmedDeletion(false);
      reset();
      setValidation(false);
      open();
    });
  };

  return (
    <div ref={panelRef} className="min-w-0 space-y-3" tabIndex={-1}>
      <QuietFeedback status={feedbackStatus} onReadback={onReadback} readbackRef={attachReadback} />
      <RecurringPanel
        selectedId={selectedId}
        recurring={recurring}
        loading={loading}
        error={loadError}
        blocked={blocked}
        keepCreateFocusable={confirmedDeletion && status === 'refreshing' && showValues && visible}
        processing={processOpen && pending}
        activeCount={activeCount}
        inactiveCount={inactiveCount}
        monthlyIncome={monthlyIncome}
        monthlyTotal={monthlyTotal}
        showValues={showValues && visible}
        canOpenNew={canOpenNew}
        processRecurring={() => launch(typeof document === 'undefined' ? null : document.activeElement as HTMLButtonElement, 'process',
          () => { processOpening.current = {}; setProcessOpen(true); })}
        openNew={event => launch(event.currentTarget, 'new', openNew)}
        openEdit={(entry, event) => launch(event.currentTarget, 'edit', () => openEdit(entry))}
        requestDelete={(id, event) => launch(event.currentTarget, 'delete', () => { deleteOpening.current = {}; setShowDeleteDialog(id); })}
        toggleActive={entry => {
          const toggle = () => persist('PUT', { id: entry.id, isActive: !entry.isActive }, t(entry.isActive ? 'toast.paused' : 'toast.activated'));
          if (useAppStore.getState().showValues) return toggle();
          guard(toggle);
        }}
        onRetry={blocked ? onReadback : fetchRecurring}
      />
      {showValues && visible && <>
      <RecurringTransactionEditor
        mode={editing ? 'edit' : 'create'}
        open={showFormDialog}
        submitting={pending}
        validation={validation}
        rejected={status === 'rejected'}
        blocked={blocked || checking || lookupsError || Boolean(unchanged)}
        feedback={<>{checking && feedback}{lookupsError && <div role="alert">{t('errors.lookups')}
          <Button variant="link" onClick={fetchLookups}>{t('actions.retry')}</Button></div>}</>}
        form={form}
        categories={categories}
        accounts={accounts}
        cards={cards}
        onFieldChange={(field, value) => setForm(prev => ({ ...prev, [field]: value,
          ...(field === 'type' && value !== prev.type && { categoryId: '' }) }))}
        onOpenChange={(open) => {
          if (!open) formOpening.current = null;
          setShowFormDialog(open);
        }}
        onCloseAutoFocus={event => restoreFocus(event, editing ? 'edit' : 'new')}
        onSave={saveForm}
      />

      <RecurringRemoval
        pending={pending}
        rejected={status === 'rejected'}
        feedback={checking ? feedback : undefined}
        record={deleting && `${deleting.description} · ${currencyFmt(deleting.amount, locale)} · ${dateFmt(deleting.nextDate, locale)}`}
        open={showDeleteDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            deleteOpening.current = null;
            setShowDeleteDialog(null);
          }
        }}
        onCloseAutoFocus={event => restoreFocus(event, 'delete')}
        onConfirm={() => {
          if (showDeleteDialog) {
            return persist('DELETE', { id: showDeleteDialog }, t('toast.deleted'), deleteOpening, () => {
              // O portal pode fechar com o callback da abertura, antes de ler novos props.
              const current = latestFocusReturn.current;
              if (current?.request === focusReturn) current.deleted = true;
              setConfirmedDeletion(true);
              if (selectedId === showDeleteDialog) setSelectedId(undefined);
              setShowDeleteDialog(null);
            });
          }
        }}
      />
      <FinanceConfirmationDialogShell open={processOpen} title={t('process.title')} description={t('process.effect')}
        pending={pending} rejected={status === 'rejected'} onCloseAutoFocus={event => restoreFocus(event, 'process')}
        onOpenChange={open => { if (!open) { processOpening.current = null; setProcessOpen(false); } }}
        footer={<><AlertDialogCancel>{shared('cancel')}</AlertDialogCancel>
          {checking ? feedback : <Button disabled={blocked} onClick={() => persist('POST', null, t('toast.processed'), processOpening,
            () => setProcessOpen(false))}>{t('actions.process')}</Button>}</>} />
      </>}
    </div>
  );
}
