'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useContext, useMemo, useRef, type MouseEvent } from 'react';
import { ArrowLeft, ChevronRight, Ellipsis, Info, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from 'zustand';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { createQuietAction, QuietFeedback, useQuietPrivacy, type QuietStatus } from '@/components/shared/quiet-feedback';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt, percentFmt } from '@/lib/helpers';
import { formatPurchaseDate, purchaseDateForInput, purchaseDateForSave } from '@/lib/purchase-date';
import { maskQuietText, parseQuietAmount } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useQuietReadState } from '@/hooks/use-quiet-read-state';
import {
  INVESTMENT_TYPE_KEYS,
  INVESTMENT_TX_META,
  INVESTMENT_TYPE_META,
} from './portfolio-i18n';
import { InvestmentDeleteConfirmation } from './investment-delete-confirmation';
import { InvestmentEditor, type InvestmentDraft } from './investment-editor';
import { InvestmentEntryEditor, PositionPreview, afterMovement, type InvestmentEntryDraft } from './investment-entry-editor';
import { QuietEntryContext, useQuietHistoryState, useQuietReturnSelection } from './sidebar';

// ── Interfaces ──────────────────────────────────────────────────────

interface Investment {
  id: string;
  name: string;
  type: string;
  description?: string | null;
  investedAmount: number;
  currentBalance: number;
  yieldRate: number;
  brokerage?: string | null;
  ticker?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  _count?: { transactions: number };
}

interface InvestmentTransaction {
  id: string;
  investmentId?: string;
  type: string;
  amount: number;
  quantity?: number | null;
  unitPrice?: number | null;
  date: string;
  description?: string | null;
  notes?: string | null;
}

interface Account {
  id: string;
  name: string;
}

interface Category {
  id: string;
  name: string;
  type: string;
}

type InvestmentDialog = { kind: 'asset'; asset?: Investment } | { kind: 'delete'; asset: Investment }
  | { kind: 'entry'; asset: Investment; tx?: InvestmentTransaction }
  | { kind: 'remove'; asset: Investment; tx: InvestmentTransaction };

type AssetOrigin = {
  dialog: InvestmentDialog;
  button: HTMLButtonElement;
  confirmed?: boolean;
  visibility?: { align: () => void; stop: () => void };
};
const isBusy = (status: QuietStatus) => ['pending', 'uncertain', 'checking', 'readback', 'refreshing'].includes(status);
const openModal = 'dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';

function keepDetailEditVisible(origin: AssetOrigin, main: HTMLElement, reading: boolean) {
  const { button } = origin;
  const doc = button.ownerDocument;
  const align = () => {
    if (!button.isConnected || doc.activeElement !== button || button.closest('main') !== main || doc.querySelector(openModal)) {
      origin.visibility?.stop();
      return;
    }
    const viewport = main.getBoundingClientRect();
    const { top, bottom } = button.getBoundingClientRect();
    if (top < viewport.top) main.scrollBy({ top: Math.floor(top - viewport.top) - 4, behavior: 'instant' });
    else if (bottom > viewport.bottom) main.scrollBy({ top: Math.ceil(bottom - viewport.bottom) + 4, behavior: 'instant' });
  };
  align();
  if (!reading) return;

  const listener = new AbortController();
  const stop = () => { listener.abort(); origin.visibility = undefined; };
  const respectChoice = (event: Event) => {
    if (event.type === 'focusin' && doc.activeElement === button) return;
    if (event.type === 'pointerdown' && button.contains(event.target as Node)) return;
    if (event.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes((event as KeyboardEvent).key)) return;
    stop();
  };
  origin.visibility = { align, stop };
  for (const type of ['focusin', 'wheel', 'touchmove', 'pointerdown', 'keydown']) {
    doc.addEventListener(type, respectChoice, { capture: true, passive: true, signal: listener.signal });
  }
}

async function list<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error();
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error();
  return rows;
}

const decimal = (value: string) => /^-?\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.replace(',', '.')) : NaN;
const historyKey = (id: string) => `${id}:history`;

const initialForm: InvestmentDraft = { name: '', type: 'STOCK', description: '', investedAmount: '', yieldRate: '0', brokerage: '', ticker: '', accountId: '', categoryId: '' };
const initialEntry: InvestmentEntryDraft = { type: 'APORTE', amount: '', quantity: '', unitPrice: '', date: '', description: '', notes: '' };

/** O PUT é parcial. Compare com a abertura, não com o GET que pode ter chegado depois. */
function editedFields<T extends object>(draft: T, original: T): Partial<T> {
  const edits: Partial<T> = {};
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (draft[key] !== original[key]) edits[key] = draft[key];
  }
  return edits;
}

export function InvestmentsView() {
  const t = useSafeTranslations('investments');
  const locale = useSafeLocale();
  const shared = useSafeTranslations('shared');
  const { showValues, guard } = useQuietPrivacy();
  const [actionStore] = useState(createQuietAction);
  const action = useStore(actionStore);
  const refreshVersion = useAppStore(state => state.refreshVersion);
  const target = useAppStore(state => state.target);
  const legacy = useAppStore(state => state.selectedInvestmentId);
  const visit = useContext(QuietEntryContext);
  const rememberSelection = useQuietReturnSelection('investments');
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [history, setHistory] = useState<
    { phase: 'loading' | 'error' } | { phase: 'ready'; transactions: InvestmentTransaction[] }
  >({ phase: 'loading' });
  const historyRequest = useRef(0);
  const activeInvestmentId = useRef<string | null>(null);
  const detailOrigin = useRef<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedInvestmentId, setSelectedInvestmentId] = useState<string | null>(null);
  const selectedInvestment = investments.find((investment) => investment.id === selectedInvestmentId);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [dividendEntries, setDividendEntries] = useState<{ investmentId?: string; type: string; amount: number }[]>([]);
  const [dividendLoadError, setDividendLoadError] = useState(false);
  const [dividendLoading, setDividendLoading] = useState(true);
  const [relationError, setRelationError] = useState(false);
  const [missing, setMissing] = useState(false);
  const [activeFilter, setActiveFilter] = useQuietHistoryState('investments.type', '');
  const [search, setSearch] = useQuietHistoryState('investments.search', '');
  const [sort, setSort] = useQuietHistoryState<Sort>('investments.sort', '');
  const [dialog, setDialog] = useState<InvestmentDialog | null>(null);
  const opening = useRef<InvestmentDialog | null>(null);
  const [form, setForm] = useState(initialForm);
  const [txForm, setTxForm] = useState(initialEntry);
  const originalForm = useRef(initialForm);
  const [originalEntry, setOriginalEntry] = useState(initialEntry);
  const [inputError, setInputError] = useState('');
  const portfolioRequest = useRef(0);
  const dividendRequest = useRef(0);
  const relationRequest = useRef(0);
  const [reading, setReading] = useState(true);
  const reads = useQuietReadState();
  const [hasReading, setHasReading] = useState(false);
  const [operationId, setOperationId] = useState<string>();
  const assetOrigin = useRef<AssetOrigin | null>(null);
  const detailLayoutPending = useRef(false);
  const readbackButton = useRef<HTMLButtonElement>(null);
  const recoveryFocus = useRef<{ origin: AssetOrigin; button: HTMLButtonElement; stop: () => void } | null>(null);
  const forgetAssetFocus = useCallback(() => {
    assetOrigin.current?.visibility?.stop();
    assetOrigin.current = null;
    recoveryFocus.current?.stop();
  }, []);
  useLayoutEffect(() => {
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.currentView !== previous.currentView || state.showValues !== previous.showValues
        || (state.target && state.target !== previous.target)
        || (state.selectedInvestmentId && state.selectedInvestmentId !== previous.selectedInvestmentId)) forgetAssetFocus();
    });
    return () => { unsubscribe(); forgetAssetFocus(); };
  }, [visit, forgetAssetFocus]);
  const selectDetail = useCallback((id: string | null) => {
    forgetAssetFocus();
    const previous = activeInvestmentId.current;
    // Ao sair, apenas o histórico anterior deixa de ser necessário. A carteira e
    // os dividendos da operação continuam vinculados aos próprios GETs.
    if (previous && previous !== id) reads.replace({ [historyKey(previous)]: Promise.resolve(true) });
    activeInvestmentId.current = id;
    historyRequest.current++;
    setSelectedInvestmentId(id);
  }, [reads, forgetAssetFocus]);

  // ── Data fetching ────────────────────────────────────────────────

  const fetchInvestments = useCallback(async () => {
    const request = ++portfolioRequest.current;
    setReading(true);
    try {
      const rows = await list<Investment>('/api/investments');
      if (request !== portfolioRequest.current) return false;
      if (rows.some(row => !row.id || !Number.isFinite(row.currentBalance) || !Number.isFinite(row.investedAmount))) throw new Error();
      setInvestments(rows);
      setHasReading(true);
      setLoadError(false);
      if (activeInvestmentId.current && !rows.some(row => row.id === activeInvestmentId.current)) {
        selectDetail(null);
        setMissing(true);
      }
      return true;
    } catch {
      if (request === portfolioRequest.current) setLoadError(true);
      return false;
    } finally {
      if (request === portfolioRequest.current) { setLoading(false); setReading(false); }
    }
  }, [selectDetail]);

  const fetchDividends = useCallback(async () => {
    const request = ++dividendRequest.current;
    setDividendLoading(true);
    setDividendLoadError(false);
    try {
      const rows = await list<InvestmentTransaction>('/api/investments/transactions');
      if (request !== dividendRequest.current) return false;
      if (rows.some(tx => !tx.type || !Number.isFinite(tx.amount))) throw new Error();
      setDividendEntries(rows.filter(tx => tx.type === 'DIVIDENDO'));
      return true;
    } catch {
      if (request === dividendRequest.current) setDividendLoadError(true);
      return false;
    } finally {
      if (request === dividendRequest.current) setDividendLoading(false);
    }
  }, []);

  const fetchTransactions = useCallback(async (investmentId: string) => {
    if (activeInvestmentId.current !== investmentId) return true;
    const requestId = ++historyRequest.current;
    setHistory({ phase: 'loading' });
    try {
      const transactions = await list<InvestmentTransaction>(`/api/investments/transactions?investmentId=${encodeURIComponent(investmentId)}`);
      if (transactions.some(tx => (tx.investmentId && tx.investmentId !== investmentId) || !tx.id || !Number.isFinite(tx.amount))) throw new Error();
      if (requestId === historyRequest.current) setHistory({ phase: 'ready', transactions });
      return requestId === historyRequest.current || activeInvestmentId.current !== investmentId;
    } catch {
      if (requestId === historyRequest.current) setHistory({ phase: 'error' });
      return activeInvestmentId.current !== investmentId;
    }
  }, []);

  const fetchRelations = useCallback(async () => {
    const request = ++relationRequest.current;
    try {
      const [accounts, categories] = await Promise.all([list<Account>('/api/accounts'), list<Category>('/api/categories')]);
      if (request !== relationRequest.current) return;
      setAccounts(accounts);
      setCategories(categories);
      setRelationError(false);
    } catch {
      if (request === relationRequest.current) setRelationError(true);
    }
  }, []);

  const activeAction = useRef(action);
  const refreshing = useRef<Record<string, Promise<boolean>> | null>(null);
  useEffect(() => { activeAction.current = action; }, [action]);
  const adoptReads = useCallback((sources: Record<string, Promise<boolean>>) => {
    const state = activeAction.current;
    if (state.status === 'saved' || state.status === 'checked') state.reset();
    reads.replace(sources);
    if (state.status === 'readback') {
      // A operação já terminou em falha: reutilizar estes GETs e pedir só os que faltam.
      refreshing.current = sources;
      try { void state.onReadback(); } finally { refreshing.current = null; }
    }
  }, [reads]);
  const openInvestmentDetail = useCallback((id: string) => {
    selectDetail(id);
    adoptReads({ [historyKey(id)]: fetchTransactions(id) });
  }, [selectDetail, adoptReads, fetchTransactions]);
  useEffect(() => {
    const id = activeInvestmentId.current;
    adoptReads({ portfolio: fetchInvestments(), dividends: fetchDividends(),
      ...(id ? { [historyKey(id)]: fetchTransactions(id) } : {}) });
    void fetchRelations();
  }, [fetchInvestments, fetchDividends, fetchRelations, fetchTransactions, refreshVersion, adoptReads]);

  useEffect(() => {
    const state = useAppStore.getState();
    if (reading || loadError || dialog || target !== state.target || legacy !== state.selectedInvestmentId) return;
    if (target ? target.view !== 'investments' : !legacy) return;
    const id = target ? target.id : legacy;
    const record = investments.find(inv => inv.id === id);
    if (record) {
      detailOrigin.current = `investment-row-${record.id}`;
      openInvestmentDetail(record.id);
    } else selectDetail(null);
    setMissing(Boolean(id && !record));
    if (legacy) state.setSelectedInvestmentId(null);
    if (target && useAppStore.getState().target === target) state.clearTarget();
  }, [target, legacy, reading, loadError, investments, openInvestmentDetail, selectDetail, dialog]);

  const summary = useMemo(() => {
    const totalInvested = investments.reduce((sum, inv) => sum + (inv.investedAmount || 0), 0);
    const currentTotal = investments.reduce((sum, inv) => sum + (inv.currentBalance || 0), 0);
    const dividendsReceived = dividendEntries.reduce((sum, tx) => sum + (tx.amount || 0), 0);
    return { totalInvested, currentTotal, dividendsReceived };
  }, [investments, dividendEntries]);

  const investmentStats = useMemo(() => {
    if (history.phase !== 'ready') return null;
    const { transactions } = history;
    let totalAportes = 0;
    let totalDividendos = 0;
    for (const tx of transactions) {
      if (tx.type === 'APORTE' || tx.type === 'REINVESTIMENTO' || tx.type === 'BONUS') {
        totalAportes += tx.amount;
      }
      if (tx.type === 'DIVIDENDO') {
        totalDividendos += tx.amount;
      }
    }
    return { totalAportes, totalDividendos, txCount: transactions.length };
  }, [history]);

  // ── Actions ──────────────────────────────────────────────────────

  const closeInvestmentDetail = () => selectDetail(null);
  const chooseInvestment = (id?: string) => {
    const state = useAppStore.getState();
    if (state.target !== target || state.selectedInvestmentId !== legacy) return;
    rememberSelection(id);
    // Uma escolha na carteira ainda visível supera a busca que aguarda a releitura.
    if (target?.view === 'investments' || legacy) useAppStore.setState({ target: null, selectedInvestmentId: null });
    setMissing(false);
    if (!id) return closeInvestmentDetail();
    detailOrigin.current = `investment-row-${id}`;
    openInvestmentDetail(id);
  };

  const pending = action.status === 'pending';
  const busy = isBusy(action.status);
  const disabled = busy || reading || loadError;
  const asset = dialog?.asset;
  const current = investments.find(record => record.id === asset?.id);
  const entry = dialog?.kind === 'entry' || dialog?.kind === 'remove' ? dialog.tx : undefined;
  const entryFields = entry ? editedFields(txForm, originalEntry) : txForm;
  // O PUT reutiliza o valor armazenado se amount for omitido, inclusive frações de centavo.
  const entryAmount = entryFields.amount === undefined ? entry?.amount ?? null : parseQuietAmount(entryFields.amount, locale);
  const currentTx = history.phase === 'ready' ? history.transactions.find(tx => tx.id === entry?.id) : undefined;
  const changed = Boolean(asset && (!current || current.currentBalance !== asset.currentBalance || current.investedAmount !== asset.investedAmount
    || current.name !== asset.name || current._count?.transactions !== asset._count?.transactions))
    || Boolean(entry && (!currentTx || currentTx.amount !== entry.amount || currentTx.type !== entry.type));
  const blocked = busy || changed || (asset != null && (reading || loadError));
  const closeDialog = () => { opening.current = null; setDialog(null); };
  const invalid = (message: string) => { setInputError(message); toast.error(message); };

  const submit = async () => {
    if (!dialog || opening.current !== dialog || blocked || !useAppStore.getState().showValues) return;
    const movement = dialog.kind === 'entry' || dialog.kind === 'remove';
    if (movement && activeInvestmentId.current !== dialog.asset.id) return;
    let url = movement ? '/api/investments/transactions' : '/api/investments';
    let method: 'PUT' | 'POST' | 'DELETE';
    let body: object;
    let success: string;
    let failure: string;
    if (dialog.kind === 'asset') {
      if (!form.name.trim()) return invalid(t('errors.nameRequired'));
      const fields = asset ? editedFields(form, originalForm.current) : form;
      // A base armazenada pode conter resíduos de Float. Só validar BRL quando digitado.
      const investedAmount = fields.investedAmount === undefined ? undefined : parseQuietAmount(fields.investedAmount || '0', locale);
      const currentBalance = fields.currentBalance ? parseQuietAmount(fields.currentBalance, locale) : undefined;
      const yieldRate = fields.yieldRate === undefined ? undefined : decimal(fields.yieldRate || '0');
      if (investedAmount === null || currentBalance === null || !Number.isFinite(yieldRate ?? 0)) return invalid(t('errors.invalid'));
      method = asset ? 'PUT' : 'POST';
      body = {
        id: asset?.id, name: fields.name?.trim(), type: fields.type,
        investedAmount: investedAmount === asset?.investedAmount ? undefined : investedAmount,
        currentBalance, yieldRate: yieldRate === asset?.yieldRate ? undefined : yieldRate,
        accountId: fields.accountId === '' ? (asset ? null : undefined) : fields.accountId,
        categoryId: fields.categoryId === '' ? (asset ? null : undefined) : fields.categoryId,
        description: fields.description || undefined, brokerage: fields.brokerage || undefined, ticker: fields.ticker || undefined,
      };
      success = t(asset ? 'toast.updated' : 'toast.created');
      failure = t('errors.saveInvestment');
    } else if (dialog.kind === 'entry') {
      const fields = entryFields;
      if (entryAmount === null || entryAmount <= 0) return invalid(t('errors.amountPositive'));
      const optionalNumber = (value?: string) => value === undefined ? undefined : value ? decimal(value) : entry ? 0 : null;
      const quantity = optionalNumber(fields.quantity);
      const unitPrice = optionalNumber(fields.unitPrice);
      if ((fields.date !== undefined && !Number.isFinite(Date.parse(fields.date))) || !Number.isFinite(quantity ?? 0) || !Number.isFinite(unitPrice ?? 0)) return invalid(t('errors.invalid'));
      method = entry ? 'PUT' : 'POST';
      body = { id: entry?.id, investmentId: entry ? undefined : dialog.asset.id, ...fields,
        amount: entryAmount === entry?.amount ? undefined : entryAmount, quantity, unitPrice,
        date: fields.date && purchaseDateForSave(fields.date, entry?.date) };
      success = t(entry ? 'toast.txUpdated' : 'toast.txCreated');
      failure = t(entry ? 'errors.updateTransaction' : 'errors.createTransaction');
    } else {
      method = 'DELETE';
      if (dialog.kind === 'remove') url = `/api/investments/transactions?id=${encodeURIComponent(dialog.tx.id)}`;
      body = { id: entry?.id ?? dialog.asset.id };
      success = t(movement ? 'toast.txDeleted' : 'toast.deleted');
      failure = t(movement ? 'errors.deleteTransaction' : 'errors.deleteInvestment');
    }
    setInputError('');
    await action.submit({
      isCurrent: () => opening.current === dialog,
      write: async () => {
        setOperationId(dialog.asset?.id);
        try {
          const init = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
          const response = await fetch(url, method === 'PUT' ? { ...init, method: 'PUT' } : { ...init, method });
          if (!response.ok || response.status === 202) toast.error(response.status >= 400 && response.status < 500 && response.status !== 408 ? failure : shared('feedback.uncertain'));
          return response;
        } catch (error) { toast.error(shared('feedback.uncertain')); throw error; }
      },
      onConfirmed: () => {
        toast.success(success);
        const origin = assetOrigin.current;
        if (origin?.dialog === dialog) origin.confirmed = true;
        if (dialog.kind === 'delete') {
          prepareDeleteFocus();
          if (activeInvestmentId.current === dialog.asset.id) closeInvestmentDetail();
        }
        closeDialog();
      },
      read: () => {
        const currentReads = refreshing.current;
        const checks: Record<string, Promise<boolean>> = {};
        const history = (id: string) => {
          const key = historyKey(id);
          checks[key] = currentReads?.[key] ?? fetchTransactions(id);
        };
        if (movement) history(dialog.asset.id);
        checks.portfolio = currentReads?.portfolio ?? fetchInvestments();
        if (dialog.kind === 'asset' && asset && activeInvestmentId.current === asset.id) history(asset.id);
        if (dialog.kind === 'delete' || entry?.type === 'DIVIDENDO' || (movement && txForm.type === 'DIVIDENDO')) {
          checks.dividends = currentReads?.dividends ?? fetchDividends();
        }
        return reads.follow(checks);
      },
    });
  };

  const focusListAfterDelete = useRef(false);
  const isShowingDetail = selectedInvestment !== undefined;
  useLayoutEffect(() => {
    if (isShowingDetail) {
      document.getElementById('investment-detail-title')?.focus();
      return;
    }
    if (focusListAfterDelete.current) {
      focusListAfterDelete.current = false;
      detailOrigin.current = null;
      document.getElementById('investments-title')?.focus();
      return;
    }
    const origin = detailOrigin.current;
    if (origin) {
      detailOrigin.current = null;
      const row = document.getElementById(origin);
      if (row) row.focus();
      else document.getElementById('investments-title')?.focus();
    }
  }, [isShowingDetail, selectedInvestmentId]);

  const dialogOrigin = useRef<HTMLElement | null>(null);
  const displayedPortfolio = portfolioRequest.current;
  const rememberDialogOrigin = (trigger: HTMLButtonElement, next: InvestmentDialog) => {
    const cannotOpenAsset = () => disabled || isBusy(actionStore.getState().status) || opening.current !== null
      || displayedPortfolio !== portfolioRequest.current || selectedInvestmentId !== activeInvestmentId.current
      || trigger?.isConnected === false;
    if (next.kind === 'asset' && cannotOpenAsset()) return;
    guard(() => {
      if (next.kind === 'asset' && cannotOpenAsset()) return;
      forgetAssetFocus();
      const display = (value?: number | null, maximumFractionDigits = 20) => value == null ? '' : numberFmt(value, locale, { useGrouping: false, maximumFractionDigits });
      dialogOrigin.current = trigger;
      action.reset();
      setInputError('');
      const inv = next.asset;
      if (next.kind === 'asset') {
        if (trigger) assetOrigin.current = { dialog: next, button: trigger };
        originalForm.current = inv ? {
          name: inv.name, type: inv.type, description: inv.description || '', investedAmount: display(inv.investedAmount, 2),
          yieldRate: display(inv.yieldRate), brokerage: inv.brokerage || '', ticker: inv.ticker || '',
          accountId: inv.accountId || '', categoryId: inv.categoryId || '',
        } : initialForm;
        setForm(originalForm.current);
      }
      if (next.kind === 'entry') {
        const tx = next.tx;
        const draft = tx ? {
          type: tx.type, amount: display(tx.amount), quantity: display(tx.quantity), unitPrice: display(tx.unitPrice),
          date: purchaseDateForInput(tx.date), description: tx.description || '', notes: tx.notes || '',
        } : { ...initialEntry, date: purchaseDateForInput() };
        setOriginalEntry(draft);
        setTxForm(draft);
      }
      opening.current = next;
      setDialog(next);
    });
  };
  const prepareDeleteFocus = () => {
    dialogOrigin.current = null;
    focusListAfterDelete.current = isShowingDetail;
  };
  const restoreDialogFocus = (event: Event) => {
    event.preventDefault();
    if (dialog?.kind === 'asset') {
      const origin = assetOrigin.current;
      if (origin?.dialog !== dialog || opening.current || !useAppStore.getState().showValues) return;
      const { button } = origin;
      const doc = button.ownerDocument;
      if (doc.activeElement !== doc.body || doc.querySelector(openModal)) return;
      if (button.isConnected) {
        const main = origin.confirmed && selectedInvestmentId ? button.closest('main') : null;
        button.focus(main ? { preventScroll: true } : undefined);
        if (main && doc.activeElement === button) keepDetailEditVisible(origin, main, detailLayoutPending.current);
      }
      if (doc.activeElement === doc.body) doc.getElementById(selectedInvestmentId ? 'investment-detail-title' : 'investments-title')?.focus();
      return;
    }
    const origin = dialogOrigin.current;
    if (origin?.isConnected && !origin.matches(':disabled')) origin.focus();
    else (document.getElementById('investments-title') ?? document.getElementById('investment-detail-title'))?.focus();
  };

  const onReadback = async () => {
    const { status } = action;
    // O mesmo status pode voltar em outra operação; validar o estado que exibiu o botão.
    if (actionStore.getState() !== action || opening.current !== dialog || (status !== 'uncertain' && status !== 'readback')) return;
    const button = readbackButton.current;
    const origin = assetOrigin.current;
    const doc = button?.ownerDocument;
    if (!dialog && origin && button && doc?.activeElement === button && useAppStore.getState().showValues) {
      const stop = () => {
        doc.removeEventListener('focusin', moved, true);
        doc.removeEventListener('pointerdown', stop, true);
        recoveryFocus.current = null;
      };
      // O próprio botão deixa o DOM durante a leitura. Só outra interação anula o retorno.
      const moved = () => { if (doc.activeElement !== button && doc.activeElement !== doc.body) stop(); };
      recoveryFocus.current = { origin, button, stop };
      doc.addEventListener('focusin', moved, true);
      doc.addEventListener('pointerdown', stop, true);
    }
    if (dialog && opening.current === dialog) closeDialog();
    await action.onReadback();
  };
  useLayoutEffect(() => {
    // O histórico encurta no carregamento e volta a deslocar o botão ao publicar os lançamentos.
    detailLayoutPending.current = action.status === 'refreshing' || reading || history.phase === 'loading';
    const visibility = assetOrigin.current?.visibility;
    visibility?.align();
    if (!detailLayoutPending.current) visibility?.stop();
  }, [action.status, history, investments, loadError, reading]);
  useLayoutEffect(() => {
    const recovery = recoveryFocus.current;
    if (!recovery || action.status === 'checking' || action.status === 'refreshing') return;
    const complete = action.status === 'saved' || action.status === 'checked';
    // O estado externo da ação pode confirmar antes do commit dos dados na view.
    if (complete && (reading || loadError || (selectedInvestmentId && history.phase !== 'ready'))) return;
    recovery.stop();
    if (!complete || opening.current || recovery.origin !== assetOrigin.current || recovery.button.isConnected || !showValues) return;
    const { button } = recovery.origin;
    const doc = button.ownerDocument;
    if (button.isConnected && doc.activeElement === doc.body && !doc.querySelector(openModal)) button.focus();
  }, [action, reading, loadError, selectedInvestmentId, history.phase, showValues]);
  const recovering = action.status === 'refreshing' || action.status === 'readback';
  const otherDetail = selectedInvestment && selectedInvestment.id !== operationId;
  const feedback = <QuietFeedback status={otherDetail && (action.status === 'saved' || action.status === 'checked') ? 'idle' : action.status}
    onReadback={onReadback} readbackRef={readbackButton} lastReading={investments.length > 0} />;
  const lastReading = loadError && hasReading && !recovering
    && <p role="status">{shared('feedback.lastReading')}</p>;
  const dialogProps = {
    open: showValues, blocked, rejected: action.status === 'rejected',
    onOpenChange: (open: boolean) => { if (!open && dialog === opening.current) closeDialog(); },
    onCloseAutoFocus: restoreDialogFocus,
    feedback: <>
      {inputError && <p role="alert" className="text-sm text-destructive">{inputError}</p>}
      {changed && !pending && <p role="alert" className="text-sm text-destructive">{t('errors.changed')}</p>}
      {action.status === 'uncertain' && feedback}
    </>,
  };
  const text = (value: string) => showValues ? value : maskQuietText(value);
  const openTransactionDialog = (event: MouseEvent<HTMLButtonElement>) => {
    if (selectedInvestment) rememberDialogOrigin(event.currentTarget, { kind: 'entry', asset: selectedInvestment });
  };
  return <>
    {selectedInvestment ? (
      <section className="min-w-0 space-y-5" aria-labelledby="investment-detail-title">
        <Button variant="ghost" className="min-h-11" onClick={() => chooseInvestment()}><ArrowLeft aria-hidden="true" /> {t('actions.backToPortfolio')}</Button>
        <QuietHeading id="investment-detail-title" title={text(selectedInvestment.name)}
          description={text([t((INVESTMENT_TYPE_META[selectedInvestment.type] ?? INVESTMENT_TYPE_META.OTHER).labelKey), selectedInvestment.ticker, selectedInvestment.brokerage].filter(Boolean).join(' · '))} />
        {!dialog && feedback}
        {lastReading}
        {loadError && !busy && <div className="quiet-feedback"><p role="alert">{t('errors.loadPortfolio')}</p><Button variant="link" onClick={fetchInvestments}>{t('actions.retry')}</Button></div>}
        <InvestmentMetrics label={t('detail.positionAriaLabel')} metrics={[
          { label: t('summary.currentValue'), value: currencyFmt(selectedInvestment.currentBalance, locale) },
          { label: t('summary.totalInvested'), value: currencyFmt(selectedInvestment.investedAmount, locale) },
          { label: t('summary.totalYield'), kind: 'percent', value: difference(selectedInvestment.currentBalance, selectedInvestment.investedAmount, locale, t('summary.noBase')),
            note: currencyFmt(selectedInvestment.currentBalance - selectedInvestment.investedAmount, locale) },
        ]} />
        <p className="rounded-lg bg-muted p-3 text-sm">{t('summary.formula')}</p>
        {history.phase === 'ready' && investmentStats ? (
          <>
            <InvestmentMetrics label={t('detail.txSummaryAriaLabel')} metrics={[
              { label: t('detail.totalContributions'), value: currencyFmt(investmentStats.totalAportes, locale) },
              { label: t('summary.dividendsReceived'), value: currencyFmt(investmentStats.totalDividendos, locale) },
              { label: t('detail.transactions'), kind: 'count', value: investmentStats.txCount },
            ]} />
            <InvestmentEntries
              transactions={history.transactions}
              onNew={openTransactionDialog}
              disabled={disabled}
              onEdit={(tx, event) => rememberDialogOrigin(event.currentTarget, { kind: 'entry', asset: selectedInvestment, tx })}
              onDelete={(tx, event) => rememberDialogOrigin(event.currentTarget, { kind: 'remove', asset: selectedInvestment, tx })}
            />
          </>
        ) : (
          <section aria-labelledby="investment-history-title" className="space-y-3">
            <InvestmentHistoryHeader onNew={openTransactionDialog} disabled={disabled} />
            {history.phase === 'error' ? (
              <div className="quiet-feedback"><p role="alert">{t('errors.loadHistory')}</p>
                {!busy && <Button variant="link" onClick={() => fetchTransactions(selectedInvestment.id)}>{t('actions.retry')}</Button>}</div>
            ) : (
              <p role="status" className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">{t('loadingHistory')}</p>
            )}
          </section>
        )}

        <div className="quiet-actions">
          <Button aria-disabled={disabled} variant="outline" className="aria-disabled:opacity-50" onClick={event => rememberDialogOrigin(event.currentTarget, { kind: 'asset', asset: selectedInvestment })}><Pencil aria-hidden="true" /> {t('actions.editInvestment')}</Button>
          <Button disabled={disabled} variant="ghost" className="text-destructive" onClick={event => rememberDialogOrigin(event.currentTarget, { kind: 'delete', asset: selectedInvestment })}><Trash2 aria-hidden="true" /> {t('actions.deleteInvestment')}</Button>
        </div>
      </section>
    ) : <>
      {missing && <p role="alert">{t('errors.missing')}</p>}
      {!dialog && feedback}
      {lastReading}
      <InvestmentPortfolio summary={summary} count={investments.length} records={investments} filter={activeFilter}
        search={search} sort={sort} onSearch={setSearch} onSort={setSort} loading={loading} busy={disabled} recovering={recovering}
        loadError={loadError} dividendLoadError={dividendLoadError} dividendLoading={dividendLoading}
        onRetry={busy ? undefined : fetchInvestments} onRetryDividends={busy ? undefined : fetchDividends}
        onFilter={setActiveFilter} onNew={event => rememberDialogOrigin(event.currentTarget, { kind: 'asset' })}
        onOpen={investment => chooseInvestment(investment.id)}
        onEdit={(investment, event) => rememberDialogOrigin(event.currentTarget, { kind: 'asset', asset: investment })}
        onDelete={(id, event) => {
          const record = investments.find(inv => inv.id === id);
          if (record) rememberDialogOrigin(event.currentTarget, { kind: 'delete', asset: record });
        }} />
    </>}
    {showValues && dialog?.kind === 'asset' && <InvestmentEditor {...dialogProps} mode={!asset ? 'create' : selectedInvestment ? 'edit-detail' : 'edit-portfolio'}
      saving={pending} form={form} accounts={accounts} categories={categories} onSave={submit}
      onFieldChange={(field, value) => { setInputError(''); setForm(draft => ({ ...draft, [field]: value })); }}
      feedback={<>{relationError && <div className="quiet-feedback"><p role="alert">{t('errors.relations')}</p><Button variant="link" onClick={fetchRelations}>{t('actions.retry')}</Button></div>}{dialogProps.feedback}</>} />}
    {showValues && dialog?.kind === 'entry' && <InvestmentEntryEditor {...dialogProps} mode={entry ? 'edit' : 'create'} saving={pending}
      investmentName={dialog.asset.name} form={txForm} position={dialog.asset} previous={entry} effectiveAmount={entryAmount} onSave={submit}
      onFieldChange={(field, value) => { setInputError(''); setTxForm(draft => ({ ...draft, [field]: value })); }} />}
    {showValues && dialog?.kind === 'delete' && <InvestmentDeleteConfirmation {...dialogProps} deleting={pending} investmentName={dialog.asset.name} onConfirm={submit} />}
    {showValues && dialog?.kind === 'remove' && <FinanceConfirmationDialogShell open pending={pending} rejected={dialogProps.rejected}
      onOpenChange={dialogProps.onOpenChange} onCloseAutoFocus={restoreDialogFocus} title={t('deleteTx.title')}
      description={<>{t.rich('deleteTx.description', { name: dialog.asset.name, strong: chunks => <strong>{chunks}</strong> })}
        <span className="my-2 block">{t(INVESTMENT_TX_META[dialog.tx.type].labelKey)} · {formatPurchaseDate(dialog.tx.date, 'date', locale)} · <QuietAmount value={dialog.tx.amount} /></span>
        <PositionPreview position={afterMovement(dialog.asset, undefined, dialog.tx)} /></>}
      footer={<>{dialogProps.feedback}<AlertDialogCancel disabled={pending}>{t('deleteTx.cancel')}</AlertDialogCancel>
        <AlertDialogAction disabled={blocked} onClick={event => { event.preventDefault(); return submit(); }}
          className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline">{t('deleteTx.confirm')}</AlertDialogAction></>} />}
  </>;
}

function difference(position: number, invested: number, locale: string, noBase: string) {
  return invested > 0 ? percentFmt((position - invested) / invested * 100, locale) : noBase;
}

type Sort = '' | 'amount' | 'name';
const fixed = ['BOND', 'LCI', 'LCA', 'CDB'];

// Um marcador por dígito mantém os índices da seleção. Reaproveitar apenas os
// trechos intactos da consulta real, nunca os marcadores exibidos no input.
function editPrivateSearch(previous: string, masked: string, next: string, caret?: number) {
  let start = 0;
  while (start < (caret ?? next.length) && next[start] === masked[start]) start++;
  let end = next.length;
  const offset = previous.length - next.length;
  while (end > (caret ?? start) && end + offset > start && next[end - 1] === masked[end + offset - 1]) end--;
  return previous.slice(0, start) + next.slice(start, end) + previous.slice(end + offset);
}

function InvestmentMetrics({ label, metrics }: { label: string; metrics: {
  label: string; value: string | number; note?: string; kind?: 'currency' | 'count' | 'percent';
}[] }) {
  return <QuietStrip label={label}>
    {metrics.map((metric, index) => <FinanceMetric key={metric.label} variant="compact" label={metric.label}
      value={metric.value} kind={metric.kind ?? 'currency'} caption={metric.note}
      valueClassName={cn('mt-1 break-words', index === 0 ? 'text-xl' : 'text-base')} />)}
  </QuietStrip>;
}

export function InvestmentPortfolio({ summary, count, records, filter, loadError, dividendLoadError, dividendLoading, onRetry, onRetryDividends, onFilter, onNew, onOpen, onEdit, onDelete,
  search = '', sort = '', onSearch, onSort, busy, loading, recovering }: {
  search?: string; sort?: Sort; onSearch?: (value: string) => void; onSort?: (value: Sort) => void;
  dividendLoading?: boolean; busy?: boolean; loading?: boolean; recovering?: boolean;
  summary: { totalInvested: number; currentTotal: number; rentabilidade?: number; dividendsReceived: number };
  count: number; records: Investment[]; filter: string; loadError?: boolean; dividendLoadError?: boolean; onRetry?: () => void; onRetryDividends?: () => void; onFilter: (value: string) => void; onNew: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpen: (investment: Investment) => void; onEdit: (investment: Investment, event: MouseEvent<HTMLButtonElement>) => void;
  onDelete: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const t = useSafeTranslations('investments');
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  const text = (value: string) => showValues ? value : maskQuietText(value);
  const [formula, setFormula] = useState(false);
  const formulaTrigger = useRef<HTMLButtonElement>(null);
  const active = filter.toLowerCase() === 'all' ? '' : filter;
  const [draft, setDraft] = useState({ type: active, sort });
  const displayedSearch = showValues ? search : search.replace(/\d/g, '•');
  const selection = useRef<{ input: HTMLInputElement; caret: number } | null>(null);
  useLayoutEffect(() => {
    const edit = selection.current;
    if (edit && !showValues) edit.input.setSelectionRange(edit.caret, edit.caret);
    selection.current = null;
  }, [search, showValues]);
  const tabs = [
    { value: '', label: t('filters.all') },
    { value: 'fixed', label: t('filters.fixed') },
    ...INVESTMENT_TYPE_KEYS.map(value => ({ value, label: value === 'OTHER' ? t('filters.other') : t(`types.${value}`) })),
  ];
  const query = normalizeSearchText(search.trim());
  const rows = records.filter(inv => {
    if (active === 'fixed' ? !fixed.includes(inv.type) : active && inv.type !== active) return false;
    return normalizeSearchText([inv.name, inv.ticker, inv.brokerage].join(' ')).includes(query);
  });
  if (sort === 'amount') rows.sort((a, b) => b.currentBalance - a.currentBalance);
  if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, locale));
  const noBase = t('summary.noBase');
  const { totalInvested, currentTotal } = summary;
  const hasData = !loading && (records.length > 0 || (!loadError && !recovering));
  return (
    <section className="min-w-0" aria-labelledby="investments-title" onChangeCapture={event => {
      const input = event.target;
      if (!showValues && input instanceof HTMLInputElement && input.type === 'search') {
        selection.current = { input, caret: input.selectionStart ?? input.value.length };
      }
    }}>
      <QuietHeading id="investments-title" title={t('title')} description={t('subtitle')} actions={
        <Button aria-disabled={busy} onClick={event => { if (!busy) onNew(event); }} className="min-h-11 aria-disabled:opacity-50" data-quiet-focus="investment-new"><Plus aria-hidden="true" /> {t('actions.newInvestment')}</Button>
      } />
      {loading && <div role="status" className="space-y-3 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {t('loading')}<Skeleton aria-hidden="true" className="h-20 rounded-lg motion-reduce:animate-none" />
      </div>}
      {loadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-4 text-sm">
          <p className="text-destructive">{t('errors.loadPortfolio')}</p>
          {onRetry && <Button variant="outline" className="min-h-11" onClick={onRetry}>{t('actions.retry')}</Button>}
        </div>
      )}
      {!loadError && dividendLoadError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-4 text-sm">
          <p className="text-destructive">{t('errors.loadDividends')}</p>
          {onRetryDividends && <Button variant="outline" className="min-h-11" onClick={onRetryDividends}>{t('actions.retry')}</Button>}
        </div>
      )}
      {hasData && <>
      <InvestmentMetrics label={t('summary.ariaLabel')} metrics={[
        { label: t('summary.currentValue'), value: currencyFmt(summary.currentTotal, locale), note: t('summary.currentValueNote') },
        { label: t('summary.totalInvested'), value: currencyFmt(summary.totalInvested, locale), note: t('summary.investmentCount', { count }) },
        { label: t('summary.totalYield'), kind: 'percent', value: difference(currentTotal, totalInvested, locale, noBase), note: currencyFmt(currentTotal - totalInvested, locale) },
        {
          label: t('summary.dividendsReceived'),
          value: dividendLoadError || dividendLoading ? '—' : currencyFmt(summary.dividendsReceived, locale),
          note: dividendLoadError ? t('errors.loadDividendsShort') : dividendLoading ? t('loadingHistory') : t('summary.dividendsNote'),
        },
      ]} />
      <QuietFilters label={t('filters.search')} search={displayedSearch}
        onSearchChange={value => onSearch?.(showValues ? value : editPrivateSearch(search, displayedSearch, value, selection.current?.caret))}
        count={loadError ? undefined : rows.length} total={count} tab={active} tabs={tabs} onTabChange={onFilter}
        onClear={() => { onFilter(''); onSearch?.(''); onSort?.(''); }}
        chips={sort ? [{ key: 'sort', label: `${t('filters.sort')}: ${t(`filters.${sort}`)}`, onRemove: () => onSort?.('') }] : []}
        onPanelOpen={() => setDraft({ type: active, sort })}
        onApply={() => { onFilter(draft.type); onSort?.(draft.sort); }}
        panel={<>
          <label className="grid gap-2 text-sm">{t('editor.typeLabel')}
            <select className="rounded-md border bg-background px-2" value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value })}>
              {tabs.map(tab => <option key={tab.value} value={tab.value}>{tab.label}</option>)}
            </select>
          </label>
          <label className="grid gap-2 text-sm">{t('filters.sort')}
            <select className="rounded-md border bg-background px-2" value={draft.sort} onChange={event => setDraft({ ...draft, sort: event.target.value as Sort })}>
              <option value="">{t('filters.default')}</option><option value="name">{t('filters.name')}</option><option value="amount">{t('filters.amount')}</option>
            </select>
          </label>
        </>} />
      <section aria-labelledby="investment-records-title" className="quiet-panel rounded-[var(--ds-radius-lg)] border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 px-[var(--ds-space)] py-3">
          <h2 id="investment-records-title" className="font-semibold">{t('portfolio.sectionTitle')}</h2>
          <Button variant="link" ref={formulaTrigger} className="px-0" onClick={() => setFormula(true)}><Info aria-hidden="true" />{t('actions.formula')}</Button>
        </header>
        <FinanceFormDialogShell open={formula} onOpenChange={setFormula} title={t('summary.totalYield')} description={t('summary.formula')}
          onCloseAutoFocus={event => { event.preventDefault(); formulaTrigger.current?.focus(); }} footer={null}>{null}</FinanceFormDialogShell>
        {rows.length === 0 ? <p role="status" className="border-t p-5 text-sm text-muted-foreground">{count ? t('portfolio.emptyFiltered') : t('portfolio.emptyAll')}</p>
          : <QuietTable label={t('portfolio.sectionTitle')} rows={rows} rowKey={inv => inv.id} className="rounded-t-none border-x-0 border-b-0" columns={[
            { key: 'asset', label: t('portfolio.asset'), render: inv => {
              const Icon = (INVESTMENT_TYPE_META[inv.type] ?? INVESTMENT_TYPE_META.OTHER).icon;
              return <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted"><Icon aria-hidden="true" size={17} /></span>
                <div className="min-w-0"><strong className="font-medium">{text(inv.name)}</strong>
                  <p className="text-xs text-muted-foreground">{text([inv.ticker, inv.brokerage].filter(Boolean).join(' · '))}</p></div>
              </div>;
            } },
            { key: 'type', label: t('editor.typeLabel'), render: inv => t((INVESTMENT_TYPE_META[inv.type] ?? INVESTMENT_TYPE_META.OTHER).labelKey) },
            { key: 'invested', label: t('portfolio.investedLabel'), align: 'end', sensitive: true, render: inv => <QuietAmount value={inv.investedAmount} /> },
            { key: 'position', label: t('portfolio.currentLabel'), align: 'end', sensitive: true, render: inv => <QuietAmount value={inv.currentBalance} /> },
            { key: 'difference', label: t('portfolio.difference'), align: 'end', sensitive: true, render: inv => <span className={cn(inv.investedAmount > 0 && 'quiet-amount')}>{difference(inv.currentBalance, inv.investedAmount, locale, noBase)}</span> },
            { key: 'actions', label: t('portfolio.action'), align: 'end', className: 'basis-full', render: inv => <div className="quiet-actions">
              <Button variant="link" id={`investment-row-${inv.id}`} data-quiet-focus={`investment-row-${inv.id}`} className="min-h-11 px-0" onClick={() => onOpen(inv)} aria-label={t('actions.openAriaLabel', { name: text(inv.name) })}>{t('actions.open')}<ChevronRight aria-hidden="true" /></Button>
              <details>
                <summary className="grid size-11 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label={t('actions.more', { name: text(inv.name) })}><Ellipsis aria-hidden="true" size={18} /></summary>
                <div className="flex flex-wrap">
                  <Button aria-disabled={busy} size="icon" variant="ghost" className="size-11 aria-disabled:opacity-50" aria-label={t('actions.editAriaLabel', { name: text(inv.name) })} onClick={event => { if (!busy) onEdit(inv, event); }}><Pencil aria-hidden="true" /></Button>
                  <Button disabled={busy} size="icon" variant="ghost" aria-label={t('actions.deleteAriaLabel', { name: text(inv.name) })} className="size-11 text-destructive" onClick={event => onDelete(inv.id, event)}><Trash2 aria-hidden="true" /></Button>
                </div>
              </details>
            </div> },
          ]} />}
      </section>
      </>}
    </section>
  );
}

function InvestmentHistoryHeader({ onNew, disabled }: { onNew: (event: MouseEvent<HTMLButtonElement>) => void; disabled?: boolean }) {
  const t = useSafeTranslations('investments');
  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="investment-history-title" className="font-semibold">{t('detail.historyTitle')}</h2>
      <Button disabled={disabled} data-quiet-focus="investment-new-entry" className="min-h-11" onClick={onNew}><Plus aria-hidden="true" /> {t('actions.newTransaction')}</Button>
    </header>
  );
}

export function InvestmentEntries({ transactions, onNew, onEdit, onDelete, disabled }: {
  disabled?: boolean;
  transactions: InvestmentTransaction[];
  onNew: (event: MouseEvent<HTMLButtonElement>) => void;
  onEdit?: (tx: InvestmentTransaction, event: MouseEvent<HTMLButtonElement>) => void;
  onDelete?: (tx: InvestmentTransaction, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const t = useSafeTranslations('investments');
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  return (
    <section aria-labelledby="investment-history-title" className="space-y-3">
      <InvestmentHistoryHeader onNew={onNew} disabled={disabled} />
      {transactions.length === 0 ? (
        <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{t('detail.emptyHistory')}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {transactions.map((tx) => {
            const type = INVESTMENT_TX_META[tx.type] || INVESTMENT_TX_META.APORTE;
            const isCredit = ['APORTE', 'DIVIDENDO', 'REINVESTIMENTO', 'BONUS'].includes(tx.type);
            const txTitle = tx.description ? (showValues ? tx.description : maskQuietText(tx.description)) : t(type.labelKey);
            return (
              <li key={tx.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 items-start gap-2 wrap-anywhere">
                  <type.icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 space-y-1">
                    <p className="break-words text-sm font-medium">{txTitle}</p>
                    <p className="text-xs text-muted-foreground">{formatPurchaseDate(tx.date, 'date', locale)} · {t(type.labelKey)}{showValues && tx.quantity && tx.unitPrice ? ` · ${numberFmt(tx.quantity, locale, { maximumFractionDigits: 20 })} × ${currencyFmt(tx.unitPrice, locale)}` : null}</p>
                    {tx.notes && showValues && <p className="text-xs text-muted-foreground">{tx.notes}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <QuietAmount signed value={isCredit ? tx.amount : -tx.amount} className="mr-auto text-sm font-semibold" />
                  {onEdit && (
                    <Button disabled={disabled} data-quiet-focus={`investment-edit-${tx.id}`} size="icon" variant="ghost" className="size-11" aria-label={t('actions.editTxAriaLabel', { title: txTitle })} onClick={(event) => onEdit(tx, event)}>
                      <Pencil aria-hidden="true" />
                    </Button>
                  )}
                  {onDelete && (
                    <Button disabled={disabled} data-quiet-focus={`investment-delete-${tx.id}`} size="icon" variant="ghost" aria-label={t('actions.deleteTxAriaLabel', { title: txTitle })} className="size-11 text-destructive hover:text-destructive" onClick={(event) => onDelete(tx, event)}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
