'use client';

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { endOfMonth, format, startOfMonth } from 'date-fns';
import { ArrowLeft, ArrowLeftRight, ChevronRight, Download, Landmark, Pencil, Plus, ReceiptText, Smartphone, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceRow } from '@/components/shared/finance-row';
import { QueryPanel } from '@/components/shared/query-panel';
import { createQuietAction, QuietFeedback, QuietSensitive, type QuietStatus, useDialogListFeedback, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt } from '@/lib/helpers';
import { formatPurchaseDate, purchaseDateForInput } from '@/lib/purchase-date';
import { maskQuietText, statementDay } from '@/lib/quiet-format';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { useKeyedMutationLock } from '@/hooks/use-keyed-mutation-lock';
import { useQuietReadState } from '@/hooks/use-quiet-read-state';
import { AccountPicker } from './account-picker';
import { AccountTransactionFields, type AccountTransactionForm } from './account-transaction-fields';
import { AccountTransferDialog, type AccountTransferDraft } from './account-transfer-dialog';
import { ACCOUNT_COLORS, ACCOUNT_TYPE_KEYS } from './operations-i18n';
import { accountAmount, downloadStatement, movement, txLabel, useAccountsText, useStatement,
  type Account, type Category, type Transaction } from './quiet-statement';
import { QuietEntryContext, useQuietHistoryState, type QuietEntry } from './sidebar';

type BoundTransactionDraft<T> = { accountId: string; data: T };
export function reconcileTransactionDraft<T>(draft: BoundTransactionDraft<T> | null,
  accounts: readonly { id: string }[] | null, isCurrentResponse: boolean) {
  if (!draft || !isCurrentResponse || !accounts) return draft;
  return accounts.some(a => a.id === draft.accountId) ? draft : null;
}

export function transactionDraftForAccount<T>(draft: BoundTransactionDraft<T> | null,
  accountId: string | null, accounts: readonly { id: string }[]) {
  return draft?.accountId === accountId ? reconcileTransactionDraft(draft, accounts, true) : null;
}

const validAccount = (a: Account) => !!a?.id && typeof a.name === 'string' && Number.isFinite(a.balance) && typeof a.isActive === 'boolean';
const validCategory = (c: Category) => !!c?.id && typeof c.name === 'string';
const civilDay = z.iso.date().optional();
const validTransaction = (tx: Transaction) => !!tx?.id && typeof tx.description === 'string' && !!tx.date && !!purchaseDateForInput(tx.date)
  && civilDay.safeParse(tx.civilDay).success
  && ['EXPENSE', 'INCOME', 'TRANSFER'].includes(tx.type) && Number.isFinite(tx.amount);

/** Uma resposta só pertence ao recurso solicitado e à última consulta dessa abertura. */
function useCollection<T>(url: string | null, refresh: number, valid: (row: T) => boolean, entry?: QuietEntry | null) {
  const revision = useRef(0);
  const validRows = useRef<T[] | null>(null);
  const [reading, setReading] = useState(false);
  const invalidate = useCallback(() => { ++revision.current; }, []);
  const [result, setResult] = useState<{ url: string; entry?: QuietEntry | null; rows: T[] | null; error: boolean } | null>(null);
  const latest = useRef<Promise<boolean>>(Promise.resolve(false));
  const load = useCallback(async () => {
    const request = ++revision.current;
    if (!url) { validRows.current = null; setResult(null); setReading(false); return null; }
    setReading(true);
    try {
      const response = await fetch(url);
      const data: T[] = response.ok ? await response.json() : null;
      if (request !== revision.current) return null;
      if (!Array.isArray(data) || !data.every(valid)) throw new Error();
      validRows.current = data;
      setResult({ url, entry, rows: data, error: false });
      return data;
    } catch {
      if (request === revision.current) {
        validRows.current = null;
        setResult(last => ({ url, entry, rows: last?.url === url && last.entry === entry ? last.rows : null, error: true }));
      }
      return null;
    } finally { if (request === revision.current) setReading(false); }
  }, [url, valid, entry]);
  useEffect(() => {
    latest.current = load().then(Boolean);
    return invalidate;
  }, [load, refresh, invalidate]);
  const active = result?.url === url && result.entry === entry ? result : null;
  const isValid = () => !!active?.rows && active.rows === validRows.current;
  return { load, latest, reading, isValid, hasReading: !!active?.rows, rows: active?.rows ?? [], error: !!active?.error, loading: !active && !!url };
}

type Editor = { kind: 'account'; original?: Account; initialBalance: string; form: { name: string; type: string; balance: string; color: string; icon: string; isActive: boolean } }
  | { kind: 'deleteAccount'; account: Account }
  | { kind: 'transfer'; form: AccountTransferDraft }
  | { kind: 'transaction'; original?: Transaction; accountId: string; initialAmount: string; data: AccountTransactionForm }
  | { kind: 'deleteTransaction'; tx: Transaction; accountId: string }
  | { kind: 'csv'; scope: string | null; rows: Transaction[]; accountName?: string };
type Opening = Editor & { key: string; session: symbol };
type LocalContext = { entry: QuietEntry | null; scope: string | null; locale: string };
type DialogTrigger = HTMLButtonElement | 'launch';
type DialogOrigin = LocalContext & {
  session: symbol; trigger: DialogTrigger | null; submitted: boolean; confirmed: boolean;
  localConfirmation?: boolean;
};
type CancelledTransfer = LocalContext & { trigger: HTMLButtonElement; form: AccountTransferDraft };
function unavailableTransfer(form: AccountTransferDraft, accounts: Account[]) {
  return [form.fromAccountId, form.toAccountId].some(id => {
    if (!id) return false;
    const matches = accounts.filter(a => a.id === id);
    return matches.length !== 1 || !matches[0].isActive;
  });
}
type Notice = { key: string; status: QuietStatus; retry: () => Promise<void>; pair?: string[]; editOrigin?: LocalContext };
const emptyTransfer = (): AccountTransferDraft => ({ fromAccountId: '', toAccountId: '', amount: '', date: purchaseDateForInput(), description: '' });
const blocked = (status?: QuietStatus) => status === 'uncertain' || status === 'readback' || status === 'checking' || status === 'refreshing';
const jsonHeaders = { 'Content-Type': 'application/json' };

// O cancelamento e o pedido seguinte podem chegar ao React no mesmo render.
function usePickerSession(open: boolean, entry: QuietEntry | null) {
  const [picker, setPicker] = useState(() => ({ open, entry, session: Symbol() }));
  const ended = useRef<symbol | null>(null);
  const changed = picker.open !== open || picker.entry !== entry;
  const session = changed && open ? Symbol() : picker.session;
  if (changed) setPicker({ open, entry, session });
  const retire = () => {
    // Bloquear callbacks repetidos agora, mas manter a identidade para o autofocus de saída.
    if (ended.current === session) return false;
    ended.current = session;
    setPicker({ open: false, entry, session });
    return true;
  };
  return { session, retire };
}

export function AccountsView({ onLaunchClose, refreshCounter }: { onLaunchClose: () => void; refreshCounter: number }) {
  const t = useAccountsText();
  const quick = useSafeTranslations('shell.quickActions');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const { showValues, guard } = useQuietPrivacy();
  const target = useAppStore(s => s.target);
  const selectedAccountId = useAppStore(s => s.selectedAccountId);
  const newTransactionRequested = useAppStore(s => s.newTransactionRequested);
  const clearLaunch = useAppStore(s => s.clearNewTransactionRequest);
  const entry = useContext(QuietEntryContext);
  const accounts = useCollection('/api/accounts', refreshCounter, validAccount, entry);
  const categories = useCollection('/api/categories', refreshCounter, validCategory);
  const now = new Date();
  const monthly = useCollection(`/api/transactions?from=${format(startOfMonth(now), 'yyyy-MM-dd')}&to=${format(endOfMonth(now), 'yyyy-MM-dd')}`, refreshCounter, validTransaction);
  const [scope, setScope] = useQuietHistoryState<string | null>('accounts.scope', null);
  const transactions = useCollection(scope === null ? null : `/api/transactions${scope ? `?accountId=${encodeURIComponent(scope)}` : ''}`, refreshCounter, validTransaction, entry);
  const selected = accounts.rows.find(a => a.id === scope);
  const active = accounts.rows.filter(a => a.isActive);
  const ready = !accounts.loading && !accounts.error;
  const loadingTx = transactions.loading;
  const [missing, setMissing] = useQuietHistoryState('accounts.missing', false);
  const [focusId, setFocusId] = useQuietHistoryState<string | null>('accounts.focus', null);
  const heading = useRef<HTMLHeadingElement>(null);
  const accountRetry = useRef<HTMLButtonElement>(null);
  const newAccountButton = useRef<HTMLButtonElement>(null);
  const newTransactionButton = useRef<HTMLButtonElement>(null);
  const origin = useRef<DialogOrigin | null>(null);
  const cancelled = useRef<CancelledTransfer | null>(null);
  // O Radix pode entregar o evento depois do render que já retirou o editor.
  const [returnSession, setReturnSession] = useState<symbol | null>(null);
  const { session: pickerSession, retire: retirePicker } = usePickerSession(newTransactionRequested, entry);
  const lastAccount = useRef<string | null>(null);
  const focusStatement = useRef(false);
  const requested = useRef<typeof target | string>(null);
  const focused = useRef<string | null>(null);
  const [expanded, setExpanded] = useQuietHistoryState<string | null>('accounts.expanded', null);
  const [editor, setEditor] = useState<Opening | null>(null);
  const current = useRef<symbol | null>(null);
  const [rejected, setRejected] = useState(false);
  const [insufficient, setInsufficient] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const { tryAcquire, pending, release } = useKeyedMutationLock();
  const busy = !!editor && pending.has(editor.key);
  const recovery = notices.find(n => blocked(n.status));
  const recovering = notices.some(n => n.status === 'refreshing' || n.status === 'readback');
  const close = useCallback(() => {
    current.current = null;
    setEditor(null);
    setRejected(false);
    setInsufficient(false);
  }, []);
  const sameContext = (source: LocalContext) => source.entry === entry && source.scope === scope && source.locale === locale;
  useLayoutEffect(() => {
    const saved = cancelled.current;
    if (saved && (!sameContext(saved) || !showValues || newTransactionRequested || !saved.trigger.isConnected
      || !ready || unavailableTransfer(saved.form, accounts.rows))) cancelled.current = null;
    if (newTransactionRequested && !current.current) {
      origin.current = { session: pickerSession, trigger: 'launch', entry, scope, locale, submitted: false, confirmed: false };
      return;
    }
    const source = origin.current;
    if (!source) return;
    // A edição de conta mantém o alvo durante a recuperação de uma lista sem a linha.
    const changed = source.entry !== entry || (source.scope !== scope && editor?.kind !== 'account');
    if (changed || (source.localConfirmation && (!sameContext(source) || !showValues))
      || (editor?.kind === 'transfer' && (!showValues || newTransactionRequested || source.locale !== locale))) {
      origin.current = null;
      if (current.current === source.session) close();
    }
  });
  useLayoutEffect(() => () => {
    origin.current = null;
    current.current = null;
    cancelled.current = null;
  }, []);
  const begin = (next: Editor, key: string, trigger?: DialogTrigger | null) => {
    // aria-disabled conserva o foco. Clique, Enter e Espaço passam pela mesma trava.
    if (recovery) return;
    const localTrigger = trigger && trigger !== 'launch'
      && (next.kind === 'account' || next.kind === 'deleteTransaction' || (next.kind === 'transaction' && !next.original)) ? trigger : null;
    guard(() => {
      if (!useAppStore.getState().showValues) return;
      // Um callback guardado antes da releitura ainda precisa respeitar o estado do botão atual.
      if (localTrigger && (!localTrigger.isConnected || localTrigger.matches(':disabled, [aria-disabled="true"]'))) return;
      const session = Symbol();
      const saved = cancelled.current;
      cancelled.current = null;
      if (next.kind === 'transfer' && saved && saved.trigger === trigger && trigger.isConnected && sameContext(saved)
        && accounts.isValid() && !unavailableTransfer(saved.form, accounts.rows)) next = { ...next, form: saved.form };
      // A seleção global muda o extrato no mesmo evento que abre o editor.
      const openingScope = trigger === 'launch' && next.kind === 'transaction' ? next.accountId : scope;
      origin.current = { session, trigger: trigger ?? null, entry, scope: openingScope, locale, submitted: false, confirmed: false };
      current.current = session;
      setReturnSession(session);
      setEditor({ ...next, session, key });
      setRejected(false);
      setInsufficient(false);
      setNotices(old => old.filter(n => blocked(n.status)));
    });
  };
  const restore = (event: Event, session = returnSession) => {
    event.preventDefault();
    const source = origin.current;
    if (!source || source.session !== session || current.current) return;
    const store = useAppStore.getState();
    if (store.newTransactionRequested) return;
    origin.current = null;
    if (store.currentView !== 'accounts' || !store.showValues) return;
    const button = source.trigger === 'launch' ? null : source.trigger;
    const doc = button?.ownerDocument ?? heading.current?.ownerDocument;
    if (doc && ((doc.activeElement && doc.activeElement !== doc.body)
      || doc.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'))) return;
    if (source.trigger === 'launch') { onLaunchClose(); return; }
    if (button?.isConnected && !button.disabled && (source.confirmed || !button.matches?.(':disabled, [aria-disabled="true"]'))) {
      button.focus();
      if (!button.ownerDocument || button.ownerDocument.activeElement === button) {
        if (source.localConfirmation) button.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        return;
      }
    }
    // A lista pode ter falhado com o diálogo aberto. O disparador continua no DOM,
    // mas está desabilitado; trazer a recuperação para dentro da área rolável.
    const fallback = accountRetry.current ?? (source.localConfirmation ? null : newAccountButton.current ?? newTransactionButton.current);
    const destination = fallback && !fallback.disabled && (source.confirmed || fallback.getAttribute?.('aria-disabled') !== 'true') ? fallback : heading.current;
    destination?.focus();
    destination?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  };

  useEffect(() => {
    if (scope !== null && focusStatement.current && origin.current?.trigger !== 'launch') heading.current?.focus();
    focusStatement.current = false;
  }, [scope]);

  const request = target?.view === 'accounts' ? target : selectedAccountId;
  const finishRequest = useCallback(() => {
    const store = useAppStore.getState();
    if (store.target !== target || store.selectedAccountId !== selectedAccountId) return;
    entry?.filters.set('accounts.consumed', true);
    if (selectedAccountId) store.setSelectedAccountId(null);
    if (target?.view === 'accounts' && useAppStore.getState().target === target) store.clearTarget();
  }, [entry, target, selectedAccountId]);
  const chooseScope = (id: string | null) => {
    finishRequest();
    setMissing(false); setExpanded(null); setFocusId(null);
    setScope(id);
  };
  const { filters, visible, rows, accountType, text, resetStatement } = useStatement(
    accounts.rows, transactions.rows, categories.rows, scope, chooseScope, transactions.loading, transactions.error);
  useEffect(() => {
    if (!request) { requested.current = null; return; }
    if (newTransactionRequested) return;
    const store = useAppStore.getState();
    if (store.target !== target || store.selectedAccountId !== selectedAccountId) return;
    const intent: QuietTarget = typeof request === 'string' ? { view: 'accounts', id: request } : request;
    const detail = !!(intent.id || intent.categoryId || intent.childId);
    // Uma visita já resolvida tem escopo e filtros próprios. Uma busca interrompida
    // antes do GET ainda precisa resolver o alvo, exceto se houve escolha explícita.
    if (target && entry?.restoredTarget === target && entry.filters.get('accounts.consumed')) {
      finishRequest(); return;
    }
    if (detail && !ready) return;
    if (!detail || (intent.id && !accounts.rows.some(a => a.id === intent.id))) {
      setScope(null);
      setMissing(detail);
      setExpanded(null); setFocusId(null);
      finishRequest();
      return;
    }
    if (requested.current !== request) {
      requested.current = request;
      focused.current = null;
      setMissing(false);
      setExpanded(null);
      setFocusId(null);
      setScope(intent.id ?? '');
      resetStatement(intent.categoryId);
      if (scope !== (intent.id ?? '')) return;
    }
    if (scope !== (intent.id ?? '') || loadingTx || transactions.error) return;
    if (intent.childId) {
      const child = transactions.rows.find(tx => tx.id === intent.childId && (!intent.id || tx.accountId === intent.id));
      setMissing(!child);
      setFocusId(child?.id ?? null);
      if (!child) heading.current?.focus();
    } else heading.current?.focus();
    finishRequest();
  }, [request, entry, ready, accounts.rows, newTransactionRequested, target, selectedAccountId, scope, setScope, loadingTx, transactions, resetStatement, finishRequest, setExpanded, setFocusId, setMissing]);

  useEffect(() => {
    if (!ready) return;
    if (scope && !selected) { setScope(null); setMissing(true); }
    if (editor?.kind === 'transaction' && !reconcileTransactionDraft(editor, accounts.rows, true)) {
      queueMicrotask(() => { if (current.current === editor.session) close(); });
    }
  }, [ready, scope, selected, setScope, setMissing, accounts.rows, editor, close]);

  const reads = useQuietReadState();
  const readback = useRef<() => Promise<boolean>>(async () => false);
  const retries = useRef(new Map<string, () => Promise<void>>());
  const joining = useRef(false);
  useLayoutEffect(() => {
    // Ausência em uma lista válida é uma divergência de dados, não uma falha de transporte.
    readback.current = () => reads.follow({
      accounts: joining.current ? accounts.latest.current : accounts.load().then(Boolean),
      month: joining.current ? monthly.latest.current : monthly.load().then(Boolean),
      ...(scope === null ? {} : { detail: joining.current ? transactions.latest.current : transactions.load().then(Boolean) }),
    });
  });
  const { latest: all } = accounts, { latest: monthRead } = monthly, { latest: detailRead } = transactions;
  useEffect(() => {
    setNotices(old => old.filter(n => blocked(n.status)));
    reads.replace({ accounts: all.current, month: monthRead.current });
    joining.current = true;
    try { for (const retry of retries.current.values()) void retry(); }
    finally { joining.current = false; }
  }, [reads, all, monthRead, refreshCounter, entry]);
  useEffect(() => {
    reads.replace({ detail: scope === null ? Promise.resolve(true) : detailRead.current });
  }, [reads, detailRead, scope, refreshCounter, entry]);

  async function submit(opening: Opening, url: string, init: RequestInit, message: string, failure: string, pair?: string[]) {
    const { key, session } = opening;
    const isCurrent = () => current.current === session;
    if (!isCurrent() || !useAppStore.getState().showValues || recovery || !tryAcquire(key)) return;
    if (origin.current?.session === session) origin.current.submitted = true;
    const action = createQuietAction();
    let editOrigin: LocalContext | undefined;
    const retry = async () => {
      await action.getState().onReadback();
      if (action.getState().status === 'checked' && isCurrent()) close();
    };
    const unsubscribe = action.subscribe(({ status }) => {
      if (status === 'readback') retries.current.set(key, retry);
      else retries.current.delete(key);
      if (status === 'pending' || status === 'rejected') return;
      setNotices(previous => [...previous.filter(n => n.key !== key && blocked(n.status)), { key, status, retry, pair, editOrigin }]);
      if (status === 'saved' || status === 'checked') { release(key); unsubscribe(); }
    });
    let error = failure;
    await action.getState().submit({
      isCurrent,
      async write() {
        const response = await fetch(url, { ...init, headers: jsonHeaders });
        if (response.status >= 400 && response.status < 500 && response.status !== 408) {
          const data = await response.json().catch(() => null);
          if (isCurrent() && data?.code === 'INSUFFICIENT_BALANCE') setInsufficient(true);
          if (typeof data?.error === 'string' && data.error) error = data.error;
        }
        return response;
      },
      read: () => readback.current(),
      onConfirmed() {
        const source = origin.current;
        if (source?.session === session) {
          const localAccount = opening.kind === 'account' && !!source.trigger && source.trigger !== 'launch';
          if (opening.kind === 'deleteAccount') source.trigger = null;
          if (opening.kind === 'deleteTransaction') {
            source.trigger = source.scope === opening.accountId ? newTransactionButton.current : null;
          }
          source.localConfirmation = localAccount || (opening.kind === 'deleteTransaction' && !!source.trigger);
          if (localAccount && opening.original) editOrigin = { entry: source.entry, scope: source.scope, locale: source.locale };
          source.confirmed = source.localConfirmation || opening.kind === 'deleteAccount' || opening.kind === 'transfer'
            || (opening.kind === 'transaction' && !opening.original);
        }
        if (opening.kind === 'deleteAccount' && opening.account.id === scope) {
          // A lista ainda pode montar a linha excluída antes de terminar o GET.
          lastAccount.current = null;
          if (source) source.scope = null;
          setScope(null);
        }
        if (opening.kind === 'deleteTransaction') setExpanded(null);
        close();
        toast.success(message);
      },
    });
    if (action.getState().status === 'rejected') {
      unsubscribe();
      release(key);
      if (isCurrent()) {
        setRejected(true);
        toast.error(/\d/.test(error) ? failure : error);
      }
    }
  }

  const openAccount = (acc?: Account) => {
    focusStatement.current = true;
    lastAccount.current = acc?.id ?? null;
    chooseScope(acc?.id ?? '');
    resetStatement();
  };
  const balanceInput = (value: number) => numberFmt(value, locale, { useGrouping: false, maximumFractionDigits: 2 });
  const accountForm = (acc?: Account, trigger?: DialogTrigger) => {
    const initialBalance = balanceInput(acc?.balance ?? 0);
    begin({ kind: 'account', original: acc, initialBalance,
      form: { name: acc?.name ?? '', type: acc?.type ?? 'CASH', balance: initialBalance, color: acc?.color ?? ACCOUNT_COLORS[0].value,
        icon: acc?.icon ?? 'wallet', isActive: acc?.isActive ?? true } }, acc ? `edit:${acc.id}` : 'create', trigger);
  };
  const account = editor?.kind === 'account' ? editor : null;
  const changeAccountForm = (changes: Partial<NonNullable<typeof account>['form']>) => {
    if (!account || current.current !== account.session || !useAppStore.getState().showValues) return;
    setEditor(latest => latest?.kind === 'account' && latest.session === account.session
      ? { ...latest, form: { ...latest.form, ...changes } }
      : latest);
  };
  const transfer = editor?.kind === 'transfer' ? editor : null;
  const unavailable = account?.original ? accounts.rows.filter(a => a.id === account.original?.id).length !== 1
    : !!transfer && unavailableTransfer(transfer.form, accounts.rows);
  const dismissTransfer = (open: boolean) => {
    const source = origin.current;
    if (open || !transfer || current.current !== transfer.session || source?.session !== transfer.session) return;
    if (!source.submitted && source.trigger !== 'launch' && source.trigger?.isConnected && sameContext(source) && useAppStore.getState().showValues
      && accounts.isValid() && !unavailable && !recovery) {
      cancelled.current = { entry, scope, locale, trigger: source.trigger, form: transfer.form };
    }
    close();
  };
  const listFeedback = useDialogListFeedback(!ready, unavailable, accounts.reading, accounts.load);
  const saveAccount = async () => {
    if (!account) return;
    const { form, original } = account;
    if (!form.name.trim()) { toast.error(t('errors.accountNameRequired')); return; }
    const { balance: input, name, type, isActive, color, icon } = form;
    const amount = !input && !original ? 0 : accountAmount(input.replace(/^-/, ''), locale);
    const changed = !original || input !== account.initialBalance;
    if (changed && amount === null) { toast.error(t('statement.invalidBalance')); return; }
    if (original && (listFeedback || !accounts.isValid())) return;
    const body = {
      id: original?.id,
      ...(name.trim() !== original?.name.trim() && { name: name.trim() }),
      ...(type !== original?.type && { type }),
      ...(isActive !== original?.isActive && { isActive }),
      ...(color !== original?.color && { color }),
      ...(!original && { icon }),
      ...(changed && amount !== null && { balance: input.startsWith('-') ? -amount : amount }),
    };
    await submit(account, '/api/accounts', { method: original ? 'PUT' : 'POST', body: JSON.stringify(body) },
      t(original ? 'toasts.accountUpdated' : 'toasts.accountCreated'), t(original ? 'errors.updateAccount' : 'errors.createAccount'));
  };
  const openTransaction = (id: string, trigger?: DialogTrigger, tx?: Transaction) => {
    if (tx?.type === 'TRANSFER' || !accounts.rows.some(a => a.id === id && (tx || a.isActive))) return;
    const initialAmount = tx ? String(tx.amount).replace('.', locale === 'en' ? '.' : ',') : '';
    begin({ kind: 'transaction', original: tx, accountId: id, initialAmount, data: {
      type: tx?.type ?? 'EXPENSE', amount: initialAmount,
      description: tx?.description ?? '', notes: tx?.notes ?? '', categoryId: tx?.category?.id ?? tx?.categoryId ?? '', date: tx ? statementDay(tx) : purchaseDateForInput(),
    } }, tx ? `tx-edit:${tx.id}` : `transaction:${id}`, trigger);
  };
  const draft = editor?.kind === 'transaction' ? editor : null;
  const bound = accounts.rows.find(a => a.id === draft?.accountId);
  // A criação depende da conta, não do extrato. A edição também exige a linha consultada.
  const originalTx = draft?.original;
  const accountIssue = !ready ? t('errors.loadAccounts')
    : bound && !bound.isActive && bound.id !== originalTx?.accountId ? t('statement.inactiveTransaction') : null;
  const transactionIssue = accountIssue ?? (originalTx && (transactions.error || loadingTx) ? t('errors.loadTransactions') : null);
  // Um Float histórico pode ter mais de duas casas. Só interpretar uma nova entrada monetária.
  const amount = draft && (draft.original && draft.data.amount === draft.initialAmount
    ? draft.original.amount : accountAmount(draft.data.amount, locale));
  const saveTransaction = async () => {
    if (!draft || transactionIssue || !bound || !transactionDraftForAccount(draft, bound.id, accounts.rows)) return;
    const { original, data } = draft;
    if (!data.description.trim()) { toast.error(t('errors.descriptionRequired')); return; }
    if (!amount || amount < 0) { toast.error(t('errors.amountPositive')); return; }
    if (!data.date) { toast.error(t('statement.range')); return; }
    if (!['INCOME', 'EXPENSE'].includes(data.type)) return;
    if (original && !transactions.rows.some(tx => tx.id === original.id && tx.type === original.type && tx.amount === original.amount && tx.accountId === original.accountId)) {
      toast.error(t('statement.unavailable')); return;
    }
    const { categoryId, date, notes, type, description } = data;
    const body = original ? {
      id: original.id,
      ...(type !== original.type && { type }),
      ...(amount !== original.amount && { amount }),
      ...(description.trim() !== original.description.trim() && { description: description.trim() }),
      ...(notes !== (original.notes ?? '') && { notes }),
      ...(bound.id !== original.accountId && { accountId: bound.id }),
      ...(date !== statementDay(original) && { date }),
      ...(categoryId !== (original.category?.id ?? original.categoryId ?? '') && { categoryId: categoryId || null }),
    } : { ...data, amount, description: description.trim(), accountId: bound.id };
    await submit(draft, '/api/transactions', { ...(original ? { method: 'PUT' } : { method: 'POST' }), body: JSON.stringify(body) },
      t(original ? 'toasts.transactionUpdated' : 'toasts.transactionCreated'), t(original ? 'errors.updateTransaction' : 'errors.createTransaction'));
  };
  const saveTransfer = async () => {
    if (!transfer || listFeedback || !accounts.isValid()) return;
    const { fromAccountId, toAccountId, amount: value, date, description } = transfer.form;
    const from = active.find(a => a.id === fromAccountId);
    const parsed = accountAmount(value, locale);
    if (!from || !active.some(a => a.id === toAccountId) || fromAccountId === toAccountId || !parsed || parsed > from.balance || !date || insufficient) return;
    await submit(transfer, '/api/transfer', { method: 'POST', body: JSON.stringify({ fromAccountId, toAccountId, amount: parsed, date, description: description.trim() || undefined }) },
      t('toasts.transferSuccess'), t('errors.transferFailed'), [fromAccountId, toAccountId]);
  };
  const deletion = editor?.kind === 'deleteAccount' || editor?.kind === 'deleteTransaction' ? editor : null;
  const deletingTx = deletion?.kind === 'deleteTransaction' ? deletion.tx : null;
  const deletingAccount = deletion?.kind === 'deleteAccount' ? accounts.rows.find(a => a.id === deletion.account.id)
    : deletion && accounts.rows.find(a => a.id === deletion.accountId);
  const remove = async () => {
    if (!deletion || !deletingAccount || !ready || (deletingTx && transactions.error)) return;
    if (deletingTx && !transactions.rows.some(tx => tx.id === deletingTx.id && tx.type !== 'TRANSFER' && tx.type === deletingTx.type
      && tx.amount === deletingTx.amount && tx.accountId === deletingTx.accountId)) { toast.error(t('statement.unavailable')); return; }
    const id = deletingTx?.id ?? deletingAccount.id;
    await submit(deletion, deletingTx ? `/api/transactions?id=${encodeURIComponent(id)}` : '/api/accounts',
      { method: 'DELETE', body: JSON.stringify({ id }) }, t(deletingTx ? 'toasts.transactionDeleted' : 'toasts.accountDeleted'),
      t(deletingTx ? 'errors.deleteTransaction' : 'errors.deleteAccount'));
  };
  const notice = (n: Notice) => {
    const pair = n.pair?.map(id => accounts.rows.find(a => a.id === id));
    if (ready && (n.status === 'saved' || n.status === 'checked') && pair?.some(a => !a)) {
      return <p key={n.key} className="quiet-feedback text-[var(--ds-accent-warning)]" role="alert">
        {t(n.status === 'saved' ? 'statement.transferSaved' : 'statement.transferUnconfirmed')} {t('statement.accountMissing')}
      </p>;
    }
    return <QuietFeedback key={n.key} status={n.status} onReadback={n.retry} lastReading={accounts.rows.length > 0}
      detail={n.status === 'saved' && ready && pair?.map(a => a && <p key={a.id}>{a.name} · <QuietAmount value={a.balance} /></p>)} />;
  };
  const reconcile = recovery && editor?.key === recovery.key ? notice(recovery) : null;
  const dismiss = () => { if (editor && current.current === editor.session) close(); };
  const shell = { pending: busy && !reconcile, rejected, onOpenChange: (next: boolean) => { if (!next) dismiss(); },
    onCloseAutoFocus: restore, closeLabel: t('actions.closeDialog') };
  const retry = (message: string, load: () => Promise<unknown>, ref?: React.Ref<HTMLButtonElement>) => <div role="alert" className="quiet-actions mb-4 text-sm">
    <p className="text-destructive">{message}</p><Button ref={ref} variant="outline" onClick={() => void load()}>{t('actions.retry')}</Button>
  </div>;
  const footer = (label: string, kind: 'account' | 'transaction') => {
    const disabled = busy || !!recovery || (kind === 'transaction' ? !!transactionIssue : !!account?.original && !!listFeedback);
    return <>
      <Button data-dialog-cancel variant="outline" onClick={dismiss}>{t('actions.cancel')}</Button>
      {reconcile ?? <Button disabled={disabled} aria-disabled={disabled}
        onClick={kind === 'account' ? saveAccount : saveTransaction}>{label}</Button>}
    </>;
  };
  const openCSV = (trigger: HTMLButtonElement) => begin({ kind: 'csv', scope, rows, accountName: selected?.name }, 'csv', trigger);
  const csv = editor?.kind === 'csv' ? editor : null;
  const allCSV = csv?.scope === null;
  const validCSV = !!csv && csv.scope === scope && ready && (!csv.scope || !!selected) &&
    (allCSV || (!loadingTx && !transactions.error && csv.rows.length > 0));
  const activeCSV = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    activeCSV.current = validCSV && showValues ? csv.session : null;
    return () => { activeCSV.current = null; };
  }, [csv, validCSV, showValues]);
  useEffect(() => {
    if (csv && !validCSV) queueMicrotask(() => { if (current.current === csv.session) close(); });
  }, [csv, validCSV, close]);
  const download = () => {
    if (!csv || current.current !== csv.session || activeCSV.current !== csv.session || !useAppStore.getState().showValues) return;
    if (csv.scope === null) window.open('/api/export?type=transactions&format=csv', '_blank', 'noopener');
    else downloadStatement(csv.rows, locale, t);
    close();
  };
  const finishPicker = () => {
    if (origin.current?.session !== pickerSession || !useAppStore.getState().newTransactionRequested) return false;
    if (!retirePicker()) return false;
    clearLaunch();
    return true;
  };
  const dialogs = showValues && <>
    {/* A lista pode chegar antes do mês ou do extrato. Só a operação libera begin. */}
    <AccountPicker open={newTransactionRequested} loading={accounts.loading} loadFailed={accounts.error} accounts={active}
      recovery={recovery?.status} onRetry={recovery?.retry ?? accounts.load} onClose={finishPicker}
      onCreateAccount={() => { if (finishPicker()) accountForm(undefined, 'launch'); }}
      onSelectAccount={a => { if (finishPicker()) { openAccount(a); openTransaction(a.id, 'launch'); } }}
      onCloseAutoFocus={event => restore(event, pickerSession)} />
    <FinanceFormDialogShell {...shell} open={!!account}
      title={t(account?.original ? 'accountForm.editTitle' : 'accountForm.createTitle')}
      description={t(account?.original ? 'accountForm.editDescription' : 'accountForm.createDescription')}
      footer={footer(t(account?.original ? 'actions.update' : 'actions.create'), 'account')}>
      {account?.original && !busy && !recovery && listFeedback}
      {account && <fieldset disabled={!!reconcile} className="quiet-filter-fields [&>div]:grid [&>div]:gap-2">
        <div className="col-span-full"><Label htmlFor="account-name">{t('accountForm.nameLabel')}</Label>
          <Input id="account-name" value={account.form.name} placeholder={t('accountForm.namePlaceholder')}
            onChange={e => changeAccountForm({ name: e.target.value })} /></div>
        <div><Label htmlFor="account-type">{t('accountForm.typeLabel')}</Label>
          <Select value={account.form.type} onValueChange={type => changeAccountForm({ type })}>
            <SelectTrigger id="account-type" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{ACCOUNT_TYPE_KEYS.map(key => <SelectItem key={key} value={key}>{accountType(key)}</SelectItem>)}</SelectContent>
          </Select></div>
        <div><Label htmlFor="account-active">{t('statement.status')}</Label>
          <select id="account-active" className="min-h-11 rounded-lg border px-2" value={account.form.isActive ? 'active' : 'inactive'}
            onChange={e => changeAccountForm({ isActive: e.target.value === 'active' })}>
            <option value="active">{t('statement.active')}</option><option value="inactive">{t('statement.inactive')}</option>
          </select></div>
        <div className="col-span-full"><Label htmlFor="account-balance">{t(account.original ? 'detail.currentBalance' : 'accountForm.balanceLabel')}</Label>
          <Input id="account-balance" inputMode="decimal" value={account.form.balance}
            onChange={e => changeAccountForm({ balance: e.target.value })} />
          <p className="text-xs text-muted-foreground">{t('statement.balanceEffect')}</p></div>
        <div className="col-span-full"><p id="account-color" className="text-sm font-medium">{t('accountForm.colorLabel')}</p>
          <div role="group" aria-labelledby="account-color" className="quiet-actions">
            {ACCOUNT_COLORS.map(({ value, key }) => <button key={key} type="button" aria-label={t(`colors.${key}`)}
              aria-pressed={account.form.color === value} className="grid size-11 place-items-center rounded-lg aria-pressed:outline-2"
              onClick={() => changeAccountForm({ color: value })}>
              <span className="size-7 rounded-full" style={{ backgroundColor: value }} />
            </button>)}
          </div></div>
      </fieldset>}
    </FinanceFormDialogShell>
    <AccountTransferDialog {...shell} open={!!transfer} onOpenChange={dismissTransfer} form={transfer?.form ?? emptyTransfer()} accounts={active}
      recovery={reconcile} listFeedback={transfer && !busy && !recovery && listFeedback} insufficient={insufficient} onCreate={() => accountForm()}
      onFieldChange={(field, value) => {
        if (!transfer || current.current !== transfer.session) return;
        setEditor({ ...transfer, form: { ...transfer.form, [field]: value } });
        setInsufficient(false);
      }} onSubmit={saveTransfer} />
    <FinanceFormDialogShell {...shell} open={!!draft && !newTransactionRequested}
      title={t(draft?.original ? 'transactionDialog.editTitle' : 'transactionDialog.createTitle')}
      description={t('transactionDialog.help')}
      footer={footer(t(draft?.original ? 'actions.save' : 'actions.register'), 'transaction')}>
      {draft && bound && <fieldset disabled={!!reconcile} className="min-w-0 space-y-4">
        <p className="wrap-anywhere text-sm text-muted-foreground">
          {t(draft.original ? 'transactionDialog.editDescription' : 'transactionDialog.createDescription', { account: bound.name })}
        </p>
        {draft.original && <label className="grid gap-2 text-sm">{t('statement.account')}
          <select className="min-h-11 w-full rounded-lg border px-2" value={bound.id} onChange={e => setEditor({ ...draft, accountId: e.target.value })}>
            {accounts.rows.filter(a => a.isActive || a.id === draft.original?.accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>}
        <AccountTransactionFields mode={draft.original ? 'edit' : 'create'} value={draft.data} categories={categories.rows}
          onChange={data => setEditor({ ...draft, data })} />
        {transactionIssue && !busy && !recovery && retry(transactionIssue, accountIssue ? accounts.load : transactions.load)}
        {!transactionIssue && !!amount && <div aria-live="polite" className="rounded-lg bg-muted p-3 text-sm">
          <p>{t('statement.preview')}</p>
          {accounts.rows.filter(a => a.id === bound.id || a.id === draft.original?.accountId).map(a => <p key={a.id}>{a.name} · <QuietAmount value={a.balance
            - (draft.original && a.id === draft.original.accountId ? movement(draft.original) : 0)
            + (a.id === bound.id ? (draft.data.type === 'EXPENSE' ? -amount : amount) : 0)} /></p>)}
        </div>}
      </fieldset>}
    </FinanceFormDialogShell>
    <FinanceConfirmationDialogShell {...shell} open={!!deletion}
      title={deletingTx ? t('transactionDialog.deleteTitle') : t('deleteAccountDialog.title')}
      description={deletingAccount ? deletingTx ? <>{deletingTx.description} · {currencyFmt(deletingTx.amount, locale)}<br />
        {t('transactionDialog.deleteDescription', { account: deletingAccount.name })}<br />{t('statement.afterDelete')} <QuietAmount value={deletingAccount.balance - movement(deletingTx)} /></>
        : <>{deletingAccount.name} · {currencyFmt(deletingAccount.balance, locale)}<br />{t('deleteAccountDialog.description')}<br />
          {deletingAccount._count && t('statement.links', { count: numberFmt(Object.values(deletingAccount._count).reduce((sum, n) => sum + n, 0), locale) })}</>
        : t('statement.unavailable')}
      footer={<><AlertDialogCancel>{t('actions.cancel')}</AlertDialogCancel>
        {reconcile ?? <AlertDialogAction disabled={!ready || !deletingAccount || busy || (!!deletingTx && transactions.error)} aria-disabled={busy}
          onClick={event => { event.preventDefault(); void remove(); }}
          className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline">{t('actions.delete')}</AlertDialogAction>}</>} />
    <FinanceFormDialogShell open={validCSV} onOpenChange={shell.onOpenChange} onCloseAutoFocus={restore}
      title={allCSV ? quick('transactionCsv') : t('statement.csv')} description={t('statement.exportDetail')}
      footer={<><Button variant="outline" onClick={dismiss}>{t('actions.cancel')}</Button>
        <Button disabled={!validCSV} onClick={download}>{t('statement.download')}</Button></>}>
      {csv && !allCSV && <>{t('list.transactionCount', { count: csv.rows.length })} · </>}{csv?.accountName ?? t('statement.allAccounts')} · BRL
    </FinanceFormDialogShell>
  </>;

  const actions = (a: Account) => {
    // Só a linha editada nesta abertura mantém o alvo focável sob a trava de begin.
    const keepEditFocusable = showValues && notices.some(n => n.key === `edit:${a.id}` && blocked(n.status)
      && n.editOrigin && sameContext(n.editOrigin));
    return <>
      <Button variant="ghost" size="icon" disabled={!keepEditFocusable && (!ready || !!recovery)} aria-disabled={keepEditFocusable || undefined}
        className="size-11 aria-disabled:opacity-50" aria-label={t('list.editAccountAria', { name: text(a.name) })}
        onClick={e => accountForm(a, e.currentTarget)}><Pencil aria-hidden="true" /></Button>
      <Button variant="ghost" size="icon" disabled={!ready || !!recovery} className="size-11 text-destructive" aria-label={t('list.deleteAccountAria', { name: text(a.name) })}
        onClick={e => begin({ kind: 'deleteAccount', account: a }, `delete:${a.id}`, e.currentTarget)}><Trash2 aria-hidden="true" /></Button>
    </>;
  };
  const transferButton = <Button variant="secondary" aria-label={t('actions.transfer')} disabled={!ready && !recovery} aria-disabled={!!recovery}
    onClick={e => begin({ kind: 'transfer', form: emptyTransfer() }, 'transfer', e.currentTarget)}><ArrowLeftRight aria-hidden="true" />{t('actions.transfer')}</Button>;
  const sum = (items: Transaction[], type: string) => items.reduce((total, tx) => tx.type === type ? total + tx.amount : total, 0);
  const metric = (label: string, value: number | null, caption?: string, tone?: 'positive' | 'danger') => <FinanceMetric variant="strip"
    kind="currency" label={label} caption={caption} tone={tone} value={value === null ? '—' : currencyFmt(value, locale)} />;
  const month = (type: string) => monthly.hasReading ? sum(monthly.rows, type) : null;
  const inDetail = scope !== null;
  const detailReady = ready && !loadingTx && !transactions.error && (!scope || !!selected);
  const showDetail = transactions.hasReading && (!transactions.error || transactions.rows.length > 0);
  const back = () => chooseScope(null);
  const row = (tx: Transaction) => {
    const id = tx.accountId ?? tx.account?.id ?? selected?.id;
    const label = text(tx.description);
    const controls = <>
      <Button variant="ghost" size="icon" className="min-w-11" aria-label={t('statement.receipt', { name: label })} data-quiet-focus={`receipt-${tx.id}`}
        onClick={() => guard(() => useAppStore.getState().navigateTo({ view: 'dashboard', tool: 'receipts', receiptType: 'transaction', id: tx.id }))}>
        <ReceiptText aria-hidden="true" /></Button>
      {tx.type !== 'TRANSFER' && id && <>
        <Button variant="ghost" size="icon" disabled={!detailReady || !!recovery} className="size-11" aria-label={t('detail.editTransactionAria', { description: label })}
          onClick={e => openTransaction(id, e.currentTarget, tx)}><Pencil aria-hidden="true" /></Button>
        <Button variant="ghost" size="icon" disabled={!detailReady || !!recovery} className="size-11 text-destructive" aria-label={t('detail.deleteTransactionAria', { description: label })}
          onClick={e => begin({ kind: 'deleteTransaction', tx, accountId: id }, `tx-delete:${tx.id}`, e.currentTarget)}><Trash2 aria-hidden="true" /></Button>
      </>}
    </>;
    const summary = `${formatPurchaseDate(statementDay(tx), 'date', locale)} · ${txLabel(t, tx.type)}`;
    const metadata = <>
      <span>{summary} · {text(tx.account?.name ?? selected?.name ?? t('statement.noAccount'))} · {text(tx.category?.name ?? t('statement.none'))}</span>
      {expanded === tx.id && <span className="mt-2 block text-foreground">{showValues && tx.notes && <span className="block">{tx.notes}</span>}
        {tx.type === 'TRANSFER' && t('statement.protected')}</span>}
    </>;
    const publicMetadata = expanded !== tx.id ? summary
      : `${summary} · ${tx.type === 'TRANSFER' ? t('statement.protected') : shared('privacy.title')}`;
    const trigger = <Button type="button" variant="link" className="h-auto min-h-11 justify-start px-0 text-left whitespace-normal text-foreground"
      data-quiet-focus={`transaction-${tx.id}`} aria-expanded={expanded === tx.id}
      ref={node => { if (node && focusId === tx.id && focused.current !== tx.id && !entry?.focus) { focused.current = tx.id; node.focus(); } }}
      onClick={() => setExpanded(expanded === tx.id ? null : tx.id)}>
      <QuietSensitive fallback={maskQuietText(tx.description)}>{label}</QuietSensitive><ChevronRight aria-hidden="true" />
    </Button>;
    return <FinanceRow key={tx.id} tone={tx.type === 'INCOME' ? 'positive' : tx.type === 'TRANSFER' ? 'neutral' : 'negative'}
      description={trigger} amount={tx.amount} metadata={metadata}
      safeSlots={{ publicTrigger: true, metadata: publicMetadata, children: controls }}
      className="[&_.font-mono]:whitespace-nowrap">{controls}</FinanceRow>;
  };
  let content: ReactNode;
  if (accounts.loading) content = <div role="status">{t('loading')}<Skeleton className="mt-4 h-24" /></div>;
  else if (!accounts.hasReading || ((accounts.error || recovering) && !accounts.rows.length) || (scope && !selected)) content = null;
  else if (inDetail && recovering && !transactions.rows.length) content = null;
  else if (inDetail) content = <>
    {showDetail && <QuietStrip label={t('detail.ariaLabel')}>
      {selected && metric(t('detail.currentBalance'), selected.balance)}
      {metric(t('detail.listIncome'), sum(rows, 'INCOME'), undefined, 'positive')}
      {metric(t('detail.listExpense'), sum(rows, 'EXPENSE'), t('statement.noPurchases'), 'danger')}
      {metric(t('statement.net'), rows.reduce((net, tx) => net + movement(tx), 0), t('statement.scope'))}
    </QuietStrip>}
    {filters}
    {transactions.error && showDetail && !recovery && retry(`${t('errors.loadTransactions')} ${shared('feedback.lastReading')}`, transactions.load)}
    <QueryPanel titleId="account-transactions" title={t('detail.transactionsTitle')}
      status={loadingTx ? 'loading' : transactions.error && !showDetail ? 'error' : rows.length ? 'success' : 'empty'}
      errorMessage={t('errors.loadTransactions')} loadingMessage={t('detail.loadingTransactions')} onRetry={recovery ? undefined : () => void transactions.load()}
      emptyMessage={t('detail.emptyTransactions')} filtered={transactions.rows.length > 0}
      controls={detailReady && <Button variant="link" disabled={!rows.length} onClick={e => openCSV(e.currentTarget)}>
        <Download aria-hidden="true" />{t('statement.csv')}</Button>} contentClassName="p-0 sm:p-0">
      <ul className="divide-y" aria-labelledby="account-transactions">{showDetail && rows.map(row)}</ul>
    </QueryPanel>
  </>;
  else content = <>
    <QuietStrip label={t('summary.ariaLabel')}>
      {metric(t('detail.currentBalance'), accounts.rows.reduce((s, a) => s + a.balance, 0), t('statement.allAccounts'))}
      {metric(t('statement.activeAccounts'), active.reduce((s, a) => s + a.balance, 0), t('statement.count', { count: numberFmt(active.length, locale), total: numberFmt(accounts.rows.length, locale) }))}
      {metric(t('summary.monthIncome'), month('INCOME'), t('detail.transactionsTitle'), 'positive')}
      {metric(t('summary.monthExpense'), month('EXPENSE'), t('statement.noPurchases'), 'danger')}
    </QuietStrip>
    {monthly.loading && <p role="status">{t('detail.loadingTransactions')}</p>}
    {monthly.error && !recovery && retry(t('statement.monthError') + (monthly.hasReading ? ` ${shared('feedback.lastReading')}` : ''), monthly.load)}
    {filters}
    <QueryPanel titleId="account-list" title={t('list.title')} status={visible.length ? 'success' : 'empty'}
      emptyMessage={t('list.empty')} filtered={accounts.rows.length > 0} contentClassName="p-0 sm:p-0"
      controls={<><Button variant="link" onClick={() => openAccount()}>{t('statement.allTransactions')}</Button>
        <Button variant="link" onClick={e => openCSV(e.currentTarget)}><Download aria-hidden="true" />{quick('transactionCsv')}</Button></>}>
      <QuietTable label={t('list.title')} rows={visible} rowKey={a => a.id} className="border-0" columns={[
        { key: 'name', label: t('statement.account'), render: a => {
          const Icon = a.type === 'BANK' ? Landmark : a.type === 'DIGITAL_WALLET' ? Smartphone : Wallet;
          return <div className="flex min-w-0 items-center gap-3"><Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0"><strong>{text(a.name)}</strong>{a._count && <p className="text-xs text-muted-foreground">{t('list.transactionCount', { count: a._count.transactions })}</p>}</div></div>;
        } },
        { key: 'type', label: t('accountForm.typeLabel'), render: a => accountType(a.type) },
        { key: 'status', label: t('statement.status'), render: a => a.isActive ? <span className="text-[var(--ds-accent-positive)]">{t('statement.active')}</span> : t('statement.inactive') },
        { key: 'balance', label: t('detail.currentBalance'), align: 'end', sensitive: true, render: a => <QuietAmount value={a.balance} className="whitespace-nowrap" /> },
        { key: 'actions', label: t('statement.action'), align: 'end', render: acc => <div className="quiet-actions">
          <Button variant="link" aria-label={t('list.openAccountAria', { name: text(acc.name) })} data-account-detail={acc.id} data-quiet-focus={`account-${acc.id}`}
            ref={node => { if (node && lastAccount.current === acc.id) { lastAccount.current = null; node.focus(); } }}
            onClick={() => openAccount(acc)}>{t('statement.view')}<ChevronRight aria-hidden="true" /></Button>
          {actions(acc)}</div> },
      ]} />
    </QueryPanel>
  </>;
  return <div className="min-w-0">
    {inDetail && <Button variant="ghost" className="mb-2 min-h-11" onClick={back}><ArrowLeft aria-hidden="true" />{t('actions.backToAccounts')}</Button>}
    <QuietHeading ref={heading} title={inDetail ? t('statement.title') : t('title')}
      description={inDetail ? selected ? `${text(selected.name)} · ${accountType(selected.type)} · ${t(selected.isActive ? 'statement.active' : 'statement.inactive')}` : t('statement.allAccounts') : t('subtitle')}
      actions={<>{transferButton}{selected && actions(selected)}
        {inDetail ? selected?.isActive && <Button disabled={!ready && !recovery} aria-disabled={!!recovery} ref={newTransactionButton} aria-label={t('actions.newTransaction')} onClick={e => openTransaction(selected.id, e.currentTarget)}>
          <Plus aria-hidden="true" />{t('actions.newTransaction')}</Button> : <Button ref={newAccountButton} aria-disabled={!!recovery} className="min-h-11" onClick={e => accountForm(undefined, e.currentTarget)}>
          <Plus aria-hidden="true" />{t('actions.newAccount')}</Button>}
      </>} />
    {notices.filter(n => !reconcile || n !== recovery).map(notice)}
    {missing && <p role="alert" className="mb-4 text-sm">{t('statement.unavailable')}</p>}
    {accounts.error && !recovery && retry(t('errors.loadAccounts') + (accounts.hasReading ? ` ${shared('feedback.lastReading')}` : ''), accounts.load, accountRetry)}
    {categories.error && retry(t('statement.categoriesError'), categories.load)}
    {content}
    {dialogs}
  </div>;
}
