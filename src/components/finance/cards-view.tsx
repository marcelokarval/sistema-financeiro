'use client';

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Copy, CreditCard, Ellipsis, Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from 'zustand';
import { Button } from '@/components/ui/button';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { QueryPanel } from '@/components/shared/query-panel';
import { createQuietAction, QuietFeedback, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable, type QuietColumn } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt, percentFmt } from '@/lib/helpers';
import { formatPurchaseDate } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useKeyedMutationLock } from '@/hooks/use-keyed-mutation-lock';
import { useQuietListReadback } from '@/hooks/use-quiet-list-readback';
import { CardEditor, emptyCardForm, validateCardDraft, type CardFormDraft } from './card-editor';
import { CARD_BRAND_KEYS, CARD_TYPE_KEYS, createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import { QuietEntryContext, useQuietHistoryState } from './sidebar';
import { privateFilterSearch, type Purchase } from './quiet-purchase-detail';

interface CardData {
  id: string; name: string; type: string; brand: string; lastFourDigits: string;
  creditLimit: number; currentBalance: number; closingDay: number; dueDay: number;
  color: string; flag: string; updatedAt?: string;
  _count?: { purchases: number; transactions: number; recurringTransactions: number; installmentPlans: number };
}

type Opening = { card?: CardData; initial?: CardFormDraft; deleting: boolean; locale: string; key: string };
type EditOrigin = { button: HTMLButtonElement; key: string; generation: number; returned: boolean };
const locked = (status: string) => ['pending', 'checking', 'readback', 'uncertain', 'refreshing'].includes(status);
const emptyFilters = { search: '', type: '', sort: '' };
const panel = 'quiet-panel min-w-0 rounded-[var(--ds-radius-lg)] border bg-card';

function CardUsage({ card }: { card: CardData }) {
  const t = useSafeTranslations('cards');
  const locale = useSafeLocale();
  if (card.creditLimit <= 0) return null;
  const percent = card.currentBalance * 100 / card.creditLimit;
  return <FinanceProgress label={t(percent > 80 ? 'usage.high' : 'usage.normal')} value={percent}
    tone={percent > 80 ? 'warning' : 'primary'} className="mt-2 text-muted-foreground"
    displayValue={percentFmt(percent, locale, { signed: false })} />;
}

function CardPurchaseRow({ purchase, expanded, onToggle }: {
  purchase: Purchase; expanded: boolean; onToggle: () => void;
}) {
  const t = useSafeTranslations('cards');
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  return <li>
    <button type="button" className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted"
      aria-expanded={expanded} aria-controls={`card-purchase-${purchase.id}`} onClick={onToggle}>
      <span className="min-w-0 flex-1 basis-28">
        <span className="block text-sm font-medium">{text(purchase.merchant)}</span>
        <span className="block text-xs text-muted-foreground">{formatPurchaseDate(purchase.date, 'date', locale)}{purchase.category && ` · ${text(purchase.category.name)}`}</span>
      </span>
      <QuietAmount value={purchase.totalAmount} /><ChevronDown aria-hidden="true" className={cn('size-4', expanded && 'rotate-180')} />
    </button>
    <div id={`card-purchase-${purchase.id}`} hidden={!expanded} className="space-y-2 border-t bg-muted/30 p-4 text-sm">
      {expanded && <>
        <p>{purchase.items.length ? t('detail.purchaseItems', { count: purchase.items.length }) : t('detail.noItems')}</p>
        {purchase.items.map(item => <div key={item.id} className="flex flex-wrap justify-between gap-2">
          <span>{numberFmt(item.quantity, locale)} × {text(item.name)} · <QuietAmount value={item.unitPrice} /></span>
          <QuietAmount value={item.totalPrice} />
        </div>)}
        <Button variant="link" className="px-0" data-quiet-focus={`card-purchase-${purchase.id}`}
          onClick={() => useAppStore.getState().navigateTo({ view: 'purchases', id: purchase.id })}>{t('detail.openPurchase')}</Button>
      </>}
    </div>
  </li>;
}

async function readRows<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw Error();
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error();
  return rows;
}

export function CardsView() {
  const locale = useSafeLocale();
  const t = createFallbackTranslator(useSafeTranslations('cards'), PT_OPERATIONS_MESSAGES.cards);
  const shared = useSafeTranslations('shared');
  const { showValues, guard } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  const target = useAppStore(s => s.target);
  const refresh = useAppStore(s => s.refreshVersion);
  const legacyId = useAppStore(s => s.selectedCardId);
  const navigateTo = useAppStore(s => s.navigateTo);
  const [cards, setCards] = useState<CardData[]>([]);
  const [history, setHistory] = useState<{ cardId: string; purchases: Purchase[] } | null>(null);
  const [selection, setSelection] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [verifiedRead, setVerifiedRead] = useState(0);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const entry = useContext(QuietEntryContext);
  const [expanded, setExpanded] = useQuietHistoryState('card-purchase', '');
  const [savedId, setSavedId] = useQuietHistoryState('card-detail', '');
  const [resolvedIntent, setResolvedIntent] = useQuietHistoryState<string | null>('card-resolved-intent', null);
  const [filters, setFilters] = useQuietHistoryState('cards', emptyFilters);
  const [draft, setDraft] = useState(emptyFilters);
  const [debits, setDebits] = useState<Map<string, { count: number; total: number }> | null>(null);
  const [debitError, setDebitError] = useState(false);
  const [copy, setCopy] = useState<{ id: string; status: 'busy' | 'copied' | 'error' } | null>(null);
  const [form, setForm] = useState<CardFormDraft>(emptyCardForm);
  const [invalid, setInvalid] = useState<{ field: string; error: string } | null>(null);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [controller, setController] = useState(createQuietAction);
  const action = useStore(controller);
  const { pending, tryAcquire, release } = useKeyedMutationLock();
  const active = useRef<Opening | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const [editOrigin, setEditOrigin] = useState<EditOrigin | null>(null);
  const [editGeneration, setEditGeneration] = useState(0);
  const editIntent = useRef(0);
  const newButton = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const returning = useRef('');
  const shellRestoresFocus = useRef(false);
  const detailRead = useRef(0), debitRead = useRef(0), copied = useRef(0);
  const lastIntent = useRef<typeof target>(null);
  const consumedTarget = useRef<typeof target>(null);
  const lastRefresh = useRef(refresh);
  const selected = cards.find(row => row.id === selection?.id);
  const current = cards.find(row => row.id === opening?.card?.id);
  const links = current?._count;
  const changed = Boolean(opening?.card && (!current || current.updatedAt !== opening.card.updatedAt));
  const busy = action.status === 'pending' || action.status === 'checking';
  const blocked = locked(action.status);
  const cannotSubmit = blocked || changed || action.status === 'checked' || Boolean(opening && pending.has(opening.key))
    || Boolean(opening?.card && (reading || failed));

  const loadHistory = useCallback(async (id: string) => {
    const read = ++detailRead.current;
    setHistory(null); setHistoryError(false);
    try {
      const rows = await readRows<Purchase>(`/api/purchases?cardId=${encodeURIComponent(id)}`);
      if (read === detailRead.current) setHistory({ cardId: id, purchases: rows.filter(p => p.cardId === undefined || p.cardId === id) });
    } catch { if (read === detailRead.current) setHistoryError(true); }
  }, []);
  const loadDebits = useCallback(async () => {
    const read = ++debitRead.current;
    setDebitError(false); setDebits(null);
    try {
      const rows = await readRows<Purchase>('/api/purchases');
      const sums = new Map<string, { count: number; total: number }>();
      for (const row of rows) if (row.cardId) {
        const prev = sums.get(row.cardId);
        sums.set(row.cardId, { count: (prev?.count ?? 0) + 1, total: (prev?.total ?? 0) + row.totalAmount });
      }
      if (read === debitRead.current) setDebits(sums);
    } catch { if (read === debitRead.current) setDebitError(true); }
  }, []);
  const { load, readback, generation: listRead, recovering, feedbackStatus } = useQuietListReadback(action, async (isCurrent, read) => {
    setReading(true);
    const intent = useAppStore.getState().target;
    lastIntent.current = intent;
    try {
      const rows = await readRows<CardData>('/api/cards');
      if (!isCurrent()) return false;
      setCards(rows); setVerifiedRead(read); setFailed(false);
      if (rows.some(card => card.type === 'DEBIT')) void loadDebits();
      return true;
    } catch {
      if (isCurrent()) setFailed(true);
      return false;
    } finally {
      if (isCurrent()) { setReading(false); setLoading(false); }
    }
  });
  useEffect(() => {
    void load();
    const cancel = () => { debitRead.current++; };
    return cancel;
  }, [load, refresh]);
  useEffect(() => () => { detailRead.current++; copied.current++; active.current = null; }, []);
  const invalidateEdit = useCallback(() => {
    setEditGeneration(++editIntent.current);
    setEditOrigin(null);
    if (!active.current?.card || active.current.deleting) return;
    active.current = null;
    setOpening(null);
    setForm(emptyCardForm);
  }, []);
  useLayoutEffect(() => { invalidateEdit(); }, [entry, locale, invalidateEdit]);
  useEffect(() => {
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.currentView !== previous.currentView || (state.target && state.target !== previous.target)
        || (state.selectedCardId && state.selectedCardId !== previous.selectedCardId)
        || (!state.showValues && previous.showValues)) invalidateEdit();
    });
    return () => { unsubscribe(); editIntent.current += 1; };
  }, [invalidateEdit]);
  useLayoutEffect(() => {
    const button = editOrigin?.button;
    if (!opening && (recovering || action.status === 'saved') && editOrigin?.generation === editIntent.current && button?.isConnected
      && button.ownerDocument.activeElement === button) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [action.status, editOrigin, opening, recovering, verifiedRead]);
  // Uma seleção vazia também é uma escolha. Sair pela lateral não deixa uma
  // origem em main, mas não torna a busca inicial uma nova intenção.
  const returningToEntry = Boolean(entry && target && resolvedIntent === (target.id ?? '')
    && entry.target.id === target.id);
  const hasDetailOrigin = returningToEntry || (Boolean(savedId) && (entry?.focus === `card-history-${savedId}`
    || (Boolean(expanded) && entry?.focus === `card-purchase-${expanded}`)));
  const openCard = useCallback((card: CardData | null, restore = false) => {
    if (!restore) invalidateEdit();
    shellRestoresFocus.current = restore && hasDetailOrigin;
    copied.current++; setCopy(null); setSelection(card); setSavedId(card?.id ?? '');
    if (!restore) setExpanded('');
    if (card) void loadHistory(card.id);
    else detailRead.current++;
  }, [loadHistory, setSavedId, setExpanded, hasDetailOrigin, invalidateEdit]);
  useEffect(() => {
    const store = useAppStore.getState();
    if (store.target !== target || store.selectedCardId !== legacyId) return;
    if (target?.view === 'cards' && lastIntent.current !== target) {
      active.current = null; setOpening(null);
      setLoading(true); void load(); return;
    }
    if (loading || failed || (target && target.view !== 'cards')) return;
    if (!target && !legacyId && !(!selection && savedId)) return;
    const id = hasDetailOrigin ? savedId : target?.id ?? legacyId ?? savedId;
    const card = cards.find(row => row.id === id);
    if (!active.current) {
      setMissing(Boolean(id && !card));
      openCard(card ?? null, id === savedId);
    }
    if (target) {
      if (entry?.target.view === 'cards' && entry.target.id === target.id) setResolvedIntent(target.id ?? '');
      consumedTarget.current = target;
      store.clearTarget();
    }
    if (legacyId && useAppStore.getState().selectedCardId === legacyId) store.setSelectedCardId(null);
  }, [cards, failed, loading, target, legacyId, savedId, selection, openCard, load, hasDetailOrigin, entry, setResolvedIntent]);
  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId) {
      if (!shellRestoresFocus.current) back.current?.focus();
      shellRestoresFocus.current = false;
    }
    else if (returning.current) {
      (buttons.current.get(returning.current) ?? newButton.current)?.focus();
      returning.current = '';
    }
  }, [selectedId]);
  useEffect(() => {
    if (lastRefresh.current !== refresh && selection) void loadHistory(selection.id);
    lastRefresh.current = refresh;
  }, [refresh, selection, loadHistory]);

  const copyNumber = (card: CardData) => guard(async () => {
    const token = ++copied.current;
    setCopy({ id: card.id, status: 'busy' });
    try {
      await navigator.clipboard.writeText(card.lastFourDigits);
      if (token === copied.current) setCopy({ id: card.id, status: 'copied' });
    } catch { if (token === copied.current) setCopy({ id: card.id, status: 'error' }); }
  });
  const copyControl = (card: CardData, full = false) => <>
    <Button variant="ghost" className={cn(full ? 'px-1' : 'size-11')} disabled={copy?.id === card.id && copy.status === 'busy'}
      aria-label={full ? t('detail.copy') : t('list.copyNumberAria', { name: text(card.name) })} onClick={() => copyNumber(card)}>
      <Copy aria-hidden="true" />{full && t('detail.copy')}
    </Button>
    {copy?.id === card.id && copy.status !== 'busy' && <span role="status" className="text-sm">{t(copy.status === 'error' ? 'errors.copy' : 'list.copied')}</span>}
  </>;
  const start = (button: HTMLButtonElement, card?: CardData, deleting = false) => {
    const edit = Boolean(card && !deleting);
    const canEdit = () => editGeneration === editIntent.current && (!button || (button.isConnected
      && !button.disabled && button.getAttribute('aria-disabled') !== 'true' && !button.closest('details:not([open])')
      && !failed && !active.current && !locked(controller.getState().status)));
    if (edit && (!canEdit() || useAppStore.getState().currentView !== 'cards')) return;
    if (blocked && (active.current || action.status !== 'pending')) return;
    guard(() => {
      if (active.current !== opening || (edit && !canEdit())) return;
      const money = (value: number) => numberFmt(value, locale, { useGrouping: false, maximumFractionDigits: 20 });
      const initial = card ? { name: card.name, brand: card.brand, type: card.type, lastFourDigits: card.lastFourDigits,
        color: card.color, flag: card.flag, closingDay: String(card.closingDay), dueDay: String(card.dueDay),
        creditLimit: money(card.creditLimit), currentBalance: money(card.currentBalance) } : undefined;
      const session = { card, initial, deleting, locale, key: card?.id ?? 'create' };
      const generation = ++editIntent.current;
      setEditGeneration(generation);
      setEditOrigin(edit && button ? { button, key: session.key, generation, returned: false } : null);
      origin.current = button;
      active.current = session; setOpening(session); setInvalid(null); setController(createQuietAction());
      setForm(initial ?? emptyCardForm);
    });
  };
  const close = () => {
    if (!opening || opening !== active.current) return;
    active.current = null; setOpening(null);
    if (opening.card && !opening.deleting) setForm(emptyCardForm);
    if (action.status === 'rejected') action.reset();
  };
  const restoreEdit = (event: Event) => {
    event.preventDefault();
    if (!editOrigin || editOrigin.returned || editOrigin.generation !== editIntent.current || active.current) return;
    editOrigin.returned = true;
    const { button } = editOrigin;
    const doc = button.ownerDocument;
    if (!useAppStore.getState().showValues || !button.isConnected || button.disabled || !button.getClientRects().length
      || button.closest('details:not([open])')
      || doc.activeElement !== doc.body || doc.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
    button.focus();
    if (doc.activeElement === button) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const restore = (event: Event) => {
    event.preventDefault();
    if (active.current) return;
    (origin.current?.isConnected ? origin.current : back.current ?? newButton.current)?.focus();
    origin.current = null;
  };
  const submit = async () => {
    if (!opening || opening !== active.current || cannotSubmit || !useAppStore.getState().showValues) return;
    const { card, deleting, key } = opening;
    if (card && verifiedRead !== listRead.current) return;
    const method = deleting ? 'DELETE' : card ? 'PUT' : 'POST';
    const payload: Record<string, unknown> = { id: card?.id };
    if (!deleting) {
      const result = validateCardDraft(form, t, opening.locale, opening.initial);
      if (!result.ok) {
        setInvalid(result); toast.error(result.error);
        if (typeof document !== 'undefined') document.getElementById(`card-${result.field}`)?.focus();
        return;
      }
      for (const [field, value] of Object.entries(result.payload)) {
        if (!card || card[field as keyof CardData] !== value) payload[field] = value;
      }
    }
    if (!tryAcquire(key)) return;
    const isCurrent = () => {
      const state = useAppStore.getState();
      return active.current === opening && state.currentView === 'cards'
        && (state.target === target || (state.target === null && consumedTarget.current === target));
    };
    try {
      await action.submit({ isCurrent, read: readback,
        write: async () => {
          const response = await fetch('/api/cards', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          if (response.status >= 400 && response.status < 500 && response.status !== 408) {
            const data = await response.json().catch(() => null);
            if (isCurrent()) toast.error(typeof data?.error === 'string' ? maskQuietText(data.error) : t(deleting ? 'errors.deleteCard' : 'errors.saveCard'));
          }
          return response;
        },
        onConfirmed: () => {
          toast.success(t(deleting ? 'toasts.cardDeleted' : card ? 'toasts.cardUpdated' : 'toasts.cardAdded'));
          if (deleting) { origin.current = null; openCard(null); }
          close();
        },
      });
    } finally { release(key); }
  };
  const actions = (card: CardData) => <div className="quiet-actions">
    {copyControl(card, Boolean(selected))}
    <Button variant="ghost" className="size-11" aria-disabled={blocked || failed}
      disabled={(blocked || failed) && (!showValues || editOrigin?.key !== card.id)} aria-label={t('list.editCardAria', { name: text(card.name) })}
      onClick={event => start(event.currentTarget, card)}><Pencil aria-hidden="true" /></Button>
    <Button variant="ghost" className="size-11 text-destructive" disabled={blocked || failed} aria-label={t('list.deleteCardAria', { name: text(card.name) })}
      onClick={event => start(event.currentTarget, card, true)}><Trash2 aria-hidden="true" /></Button>
  </div>;
  const hasReading = verifiedRead > 0 && (!recovering || cards.length > 0);
  const feedback = <QuietFeedback status={feedbackStatus} onReadback={action.onReadback} lastReading={hasReading} />;
  const retry = failed && !blocked && <div className="quiet-actions">
    <p role="alert">{t('errors.loadCards')} {hasReading && shared('feedback.lastReading')}</p>
    <Button type="button" variant="outline" disabled={reading} onClick={load}>{t('actions.retry')}</Button>
  </div>;
  const inline = <>{retry}{changed && <p role="alert">{t('errors.changed')}</p>}{!busy && action.status !== 'rejected' && feedback}</>;
  const credit = hasReading && (!failed || cards.length) ? cards.filter(card => card.type === 'CREDIT').reduce((sum, card) => ({
    limit: sum.limit + card.creditLimit, balance: sum.balance + card.currentBalance,
  }), { limit: 0, balance: 0 }) : null;
  const name = (card: CardData) => text(card.name);
  const brand = (card: CardData) => (CARD_BRAND_KEYS as readonly string[]).includes(card.brand) ? t(`brands.${card.brand}`) : text(card.brand);
  const masked = (card: CardData) => `•••• •••• •••• ${card.lastFourDigits}`;
  const term = normalizeSearchText(filters.search.trim());
  const rows = cards.filter(card => (!filters.type || card.type === filters.type) && normalizeSearchText(
    [card.name, brand(card), card.flag, card.lastFourDigits, t(`types.${card.type}`)].join(' ')).includes(term));
  if (filters.sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, locale));
  if (filters.sort === 'amount') {
    const value = (c: CardData) => c.type === 'CREDIT' ? c.currentBalance : debits?.get(c.id)?.total ?? 0;
    rows.sort((a, b) => value(b) - value(a));
  }
  const purchases = history?.cardId === selected?.id ? history?.purchases : undefined;
  const columns = (isCredit: boolean): QuietColumn<CardData>[] => {
    const result: QuietColumn<CardData>[] = [{ key: 'name', label: t('list.card'), render: card => <div className="flex items-center gap-3">
      <CreditCard className="size-9 shrink-0 rounded-lg bg-muted p-2 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 wrap-anywhere"><strong>{name(card)}</strong><p className="text-xs text-muted-foreground">{brand(card)} · •••• {card.lastFourDigits}</p></div>
    </div> }];
    if (isCredit) result.push(
      { key: 'cycle', label: t('list.cycle'), render: c => t('list.cycleDates', { closingDay: c.closingDay, dueDay: c.dueDay }) },
      { key: 'balance', label: t('list.currentBalance'), align: 'end', render: c => <><QuietAmount value={c.currentBalance} /><CardUsage card={c} /></> },
      { key: 'limit', label: t('list.available'), align: 'end', render: c => <QuietAmount value={c.creditLimit - c.currentBalance} /> },
    );
    else result.push({ key: 'purchases', label: t('list.debitNoCredit'), align: 'end', render: c => debitError
      ? <Button variant="link" onClick={loadDebits}>{t('actions.retry')}</Button> : !debits ? shared('queryPanel.loading') : <>
        <QuietAmount value={debits.get(c.id)?.total ?? 0} /><p className="text-xs text-muted-foreground">{t('detail.purchaseCount', { count: debits.get(c.id)?.count ?? 0 })}</p>
      </> });
    result.push({ key: 'action', label: t('list.action'), align: 'end', render: c => <div className="quiet-actions">
      <Button variant="link" className="min-h-11 px-1" data-quiet-focus={`card-${c.id}`} data-card-detail={c.id}
        ref={el => { if (el) buttons.current.set(c.id, el); else buttons.current.delete(c.id); }}
        aria-label={t('list.openCardAria', { name: name(c) })} onClick={() => openCard(c)}>{t('list.open')} <ChevronRight aria-hidden="true" /></Button>
      <details><summary aria-label={t('list.more', { name: name(c) })} className="grid size-11 cursor-pointer list-none place-items-center rounded-md hover:bg-muted"><Ellipsis aria-hidden="true" /></summary>{actions(c)}</details>
    </div> });
    return result;
  };
  const tabs = [{ value: '', label: t('filters.all') }, ...CARD_TYPE_KEYS.map(value => ({ value, label: t(`types.${value}`) }))];
  const label = (type: string) => `${t('list.title')} · ${t(`types.${type}`)}`;
  return <section className="min-w-0 space-y-5">
    {selected && <Button ref={back} variant="ghost" className="min-h-11" onClick={() => { returning.current = selected.id; openCard(null); }}>
      <ArrowLeft aria-hidden="true" />{t('actions.backToCards')}</Button>}
    <QuietHeading title={selected ? name(selected) : t('title')}
      description={selected ? [t(`types.${selected.type}`), brand(selected), text(selected.flag)].filter(Boolean).join(' · ') : t('subtitle')}
      actions={selected ? <Button data-quiet-focus={`card-history-${selected.id}`} onClick={() => navigateTo({ view: 'purchases', cardId: selected.id })}>
        <ShoppingCart aria-hidden="true" />{t('detail.history')}</Button> :
        <Button ref={newButton} data-quiet-focus="card-new" aria-disabled={blocked} onClick={e => start(e.currentTarget)}><Plus aria-hidden="true" />{t('actions.newCard')}</Button>} />
    {!opening && feedback}
    {!opening && retry}
    {missing && <p role="status">{t('errors.missing')}</p>}
    {loading ? <p role="status">{t('loading')}</p> : selected ? <>
      {selected.type === 'CREDIT' && <QuietStrip label={t('detail.positionAria')}>
        <FinanceMetric kind="currency" label={t('detail.currentBalance')} value={currencyFmt(selected.currentBalance, locale)} />
        <FinanceMetric kind="currency" label={t('detail.limit')} value={currencyFmt(selected.creditLimit, locale)} />
        <FinanceMetric kind="currency" label={t('detail.available')} value={currencyFmt(selected.creditLimit - selected.currentBalance, locale)} caption={t('summary.formula')} />
      </QuietStrip>}
      <section aria-label={t('detail.infoAria')} className={cn(panel, 'space-y-3 p-4 text-sm')}>
        <div className="quiet-actions justify-between"><span className="font-mono">{masked(selected)}</span>{actions(selected)}</div>
        {selected.type === 'DEBIT' ? <p>{t('detail.debitNotice')}</p> : <>
          <p>{t('list.cycle')} · {t('detail.closing')}: {t('detail.day', { day: String(selected.closingDay).padStart(2, '0') })} · {t('detail.due')}: {t('detail.day', { day: String(selected.dueDay).padStart(2, '0') })}</p>
          <CardUsage card={selected} />
        </>}
        <p className="text-muted-foreground">{t('detail.effect')}</p>
      </section>
      <QueryPanel titleId="card-purchases" title={t('detail.purchasesTitle')}
        controls={purchases && <>{t('detail.purchaseCount', { count: purchases.length })}<QuietAmount value={purchases.reduce((s, p) => s + p.totalAmount, 0)} /></>}
        status={historyError ? 'error' : !purchases ? 'loading' : purchases.length ? 'success' : 'empty'}
        loadingMessage={t('detail.loadingPurchases')} errorMessage={t('errors.loadPurchases')} emptyMessage={t('detail.emptyPurchases')}
        retryLabel={t('actions.retry')} onRetry={() => void loadHistory(selected.id)} contentClassName="p-0 sm:p-0">
        <ul className="divide-y">{purchases?.map(p => <CardPurchaseRow key={p.id} purchase={p} expanded={expanded === p.id}
          onToggle={() => setExpanded(expanded === p.id ? '' : p.id)} />)}</ul>
      </QueryPanel>
    </> : credit ? <>
      <QuietStrip label={t('summary.ariaLabel')}>
        <FinanceMetric kind="currency" label={t('summary.totalBalance')} value={currencyFmt(credit.balance, locale)} caption={t('summary.credit')} />
        <FinanceMetric kind="currency" label={t('summary.totalLimit')} value={currencyFmt(credit.limit, locale)} caption={t('summary.credit')} />
        <FinanceMetric kind="currency" label={t('detail.available')} value={currencyFmt(credit.limit - credit.balance, locale)} caption={t('summary.formula')} />
      </QuietStrip>
      <QuietFilters label={t('filters.search')} {...privateFilterSearch(filters.search, showValues, search => setFilters({ ...filters, search }))}
        tabs={tabs} tab={filters.type} onTabChange={type => setFilters({ ...filters, type })}
        chips={filters.sort ? [{ key: 'sort', label: t(`filters.${filters.sort}`), onRemove: () => setFilters({ ...filters, sort: '' }) }] : []}
        onClear={() => setFilters(emptyFilters)} onPanelOpen={() => setDraft(filters)} onApply={() => setFilters(draft)}
        panel={<>{(['type', 'sort'] as const).map(field => <label key={field} className="grid gap-2 text-sm">{t(`filters.${field}`)}
          <select className="min-h-11 border px-2" id={`card-filter-${field}`} value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value })}>
            {field === 'type' ? tabs.map(tab => <option key={tab.value} value={tab.value}>{tab.label}</option>) :
              ['', 'name', 'amount'].map(value => <option key={value} value={value}>{t(`filters.${value || 'default'}`)}</option>)}
          </select></label>)}</>} />
      {debitError && rows.some(c => c.type === 'DEBIT') && <p role="alert">{t('errors.loadPurchases')}</p>}
      {!rows.length ? <p role="status">{cards.length ? shared('queryPanel.filtered') : t('list.empty')}</p> : CARD_TYPE_KEYS.map(type => {
        const group = rows.filter(c => c.type === type);
        return group.length > 0 && <section key={type} className={panel}>
          <header className="p-[var(--ds-space)]"><h2 className="text-lg font-semibold tracking-tight">{t(`types.${type}`)}</h2>
            <p role="status" className="text-xs text-muted-foreground">{shared('filters.count', { count: numberFmt(group.length, locale), total: numberFmt(cards.length, locale) })}</p></header>
          <QuietTable label={label(type)} rows={group} rowKey={card => card.id} columns={columns(type === 'CREDIT')} className="rounded-none! border-0!" />
        </section>;
      })}
    </> : null}
    {showValues && <CardEditor key={editOrigin?.generation} mode={opening?.card ? 'edit' : 'create'} open={Boolean(opening && !opening.deleting)} pending={busy}
      rejected={action.status === 'rejected'} blocked={cannotSubmit} feedback={inline} invalid={invalid} form={form}
      onFieldChange={(field, value) => {
        if (!opening || opening !== active.current || !useAppStore.getState().showValues) return;
        setInvalid(null); setForm(previous => ({ ...previous, [field]: value }));
      }}
      onOpenChange={open => { if (!open) close(); }} onCloseAutoFocus={editOrigin ? restoreEdit : restore} onSubmit={submit} />}
    {showValues && <FinanceConfirmationDialogShell open={Boolean(opening?.deleting)} pending={busy} rejected={action.status === 'rejected'}
      onOpenChange={close} onCloseAutoFocus={restore} title={t('deleteDialog.title')}
      description={<>{opening?.card?.name} · {t('deleteDialog.description')}
        {links && <span className="mt-2 block">{t('deleteDialog.links', {
          purchases: numberFmt(links.purchases, locale), transactions: numberFmt(links.transactions, locale),
          plans: numberFmt(links.installmentPlans, locale), recurring: numberFmt(links.recurringTransactions, locale),
        })}</span>}</>}
      footer={<>{inline}<AlertDialogCancel disabled={busy}>{t('actions.cancel')}</AlertDialogCancel>
        <AlertDialogAction disabled={cannotSubmit} aria-disabled={cannotSubmit} onClick={event => { event.preventDefault(); void submit(); }}
          className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline">{t('actions.delete')}</AlertDialogAction></>} />}
  </section>;
}
