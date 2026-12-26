'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ChevronRight, Download, Plus, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { QuietFeedback, useQuietAction, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, numberFmt } from '@/lib/helpers';
import { formatPurchaseDate, purchaseDateForInput } from '@/lib/purchase-date';
import { maskQuietText } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useQuietListReadback } from '@/hooks/use-quiet-list-readback';
import { isPurchaseRangeTarget, type PurchaseRangeTarget } from './dashboard-query';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import { PurchaseEditor, type PurchaseCardOption, type PurchaseCategoryOption, type PurchaseFormDraft } from './purchase-editor';
import { projectItems, type PurchaseItemDraft } from './purchase-items-editor';
import { downloadPurchases, privateFilterSearch, QuietPurchaseDetail, type Purchase } from './quiet-purchase-detail';
import { QuietEntryContext, useQuietHistoryState, useQuietReturnSelection } from './sidebar';

const empty = { search: '', from: '', to: '', cardId: '', categoryId: '', merchant: '', sort: '' };
type Filters = typeof empty;
type Opening = { kind: 'detail' | 'edit' | 'delete'; purchase: Purchase; locale: string }
  | { kind: 'create'; purchase?: undefined; locale: string }
  | { kind: 'csv'; purchase?: undefined; locale: string; rows: Purchase[] };
type Collection = { all: Purchase[]; range: Purchase[]; query: string; read: number };
const panel = 'quiet-panel min-w-0 rounded-[var(--ds-radius-lg)] border bg-card';
const noCategory = '__none__';
const blank = (): PurchaseItemDraft => ({ name: '', quantity: '1', unitPrice: '' });
const draftFor = (row?: Purchase): PurchaseFormDraft => ({ merchant: row?.merchant ?? '', date: purchaseDateForInput(row?.date),
  categoryId: row?.categoryId ?? row?.category?.id ?? '', cardId: row?.cardId ?? row?.card?.id ?? '', notes: row?.notes ?? '' });

function filtersFor(intent: QuietTarget | null): Filters {
  const range: PurchaseRangeTarget | null = isPurchaseRangeTarget(intent) ? intent : null;
  return intent?.view === 'purchases' ? { ...empty, from: range?.from ?? '', to: range?.to ?? '',
    cardId: intent.cardId ?? '', categoryId: intent.categoryId ?? '' } : empty;
}

function queryFor({ from, to }: Filters) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return params.toString();
}

async function readRows<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw Error();
  const rows = await response.json();
  if (!Array.isArray(rows)) throw Error();
  return rows;
}

function optionsWithLinks<T extends { id: string }>(options: T[], links: (T | null | undefined)[]) {
  const byId = new Map(options.map(row => [row.id, row]));
  for (const row of links) if (row && !byId.has(row.id)) byId.set(row.id, row);
  return [...byId.values()];
}

function project(rows: Purchase[], filters: Filters, locale: string) {
  const term = normalizeSearchText(filters.search.trim());
  const results = rows.filter(p => {
    const category = p.categoryId ?? p.category?.id ?? noCategory;
    return (!filters.categoryId || category === filters.categoryId)
      && (!filters.cardId || (p.cardId ?? p.card?.id) === filters.cardId)
      && (!filters.merchant || p.merchant === filters.merchant)
      && (!term || normalizeSearchText([p.merchant, p.card?.name, p.category?.name, p.notes, ...p.items.map(item => item.name)].join(' ')).includes(term));
  });
  if (filters.sort === 'name') results.sort((a, b) => a.merchant.localeCompare(b.merchant, locale));
  else if (filters.sort === 'amount') results.sort((a, b) => b.totalAmount - a.totalAmount);
  else results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const stores = new Map<string, number>();
  let total = 0, lines = 0, units = 0;
  for (const row of results) {
    stores.set(row.merchant, (stores.get(row.merchant) ?? 0) + row.totalAmount);
    total += row.totalAmount;
    lines += row.items.length;
    for (const item of row.items) units += item.quantity;
  }
  return { results, total, lines, units, ranking: [...stores].sort((a, b) => b[1] - a[1]) };
}

export function PurchasesView() {
  const locale = useSafeLocale();
  const t = createFallbackTranslator(useSafeTranslations('purchases'), PT_OPERATIONS_MESSAGES.purchases);
  const shared = useSafeTranslations('shared');
  const { showValues, guard } = useQuietPrivacy();
  const text = (s: string) => showValues ? s : maskQuietText(s);
  const target = useAppStore(s => s.target);
  const legacyId = useAppStore(s => s.selectedPurchaseId);
  const refresh = useAppStore(s => s.refreshVersion);
  const entry = useContext(QuietEntryContext);
  const rememberList = useQuietReturnSelection('purchases');
  const [filters, setFilters] = useQuietHistoryState('purchases', () => filtersFor(target));
  const [draft, setDraft] = useState(empty);
  const [invalidRange, setInvalidRange] = useState(false);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [reading, setReading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cards, setCards] = useState<PurchaseCardOption[]>([]);
  const [categories, setCategories] = useState<PurchaseCategoryOption[]>([]);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [form, setForm] = useState<PurchaseFormDraft>(() => draftFor());
  const [items, setItems] = useState<PurchaseItemDraft[]>([]);
  const [invalid, setInvalid] = useState('');
  const [savedId, setSavedId] = useState('');
  const active = useRef<Opening | null>(null);
  const transition = useRef<{ source: Opening; target: QuietTarget | null; destination?: QuietTarget } | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const optionRead = useRef(0), nextItem = useRef(0);
  const mounted = useRef(false);
  const lastIntent = useRef({ target, legacyId });
  const requested = useRef({ target, legacyId });
  const consumedTarget = useRef<typeof target>(null);
  const openingVersion = useRef(0);
  const targetVersion = useRef(0);
  const query = queryFor(filters);
  const currentQuery = useRef(query);
  const action = useQuietAction();
  const { status } = action;
  const pending = status === 'pending' || status === 'checking';
  const blocked = pending || status === 'refreshing' || status === 'readback' || status === 'uncertain';

  // A janela usa os limites locais da API; a data civil é só a apresentação do registro.
  const { load, readback, generation: listRead, recovering, feedbackStatus } = useQuietListReadback(action, async (isCurrent, id) => {
    const key = currentQuery.current;
    const state = useAppStore.getState();
    requested.current = { target: state.target, legacyId: state.selectedPurchaseId };
    setReading(true);
    try {
      const [all, range] = await Promise.all([readRows<Purchase>('/api/purchases'),
        key ? readRows<Purchase>(`/api/purchases?${key}`) : null]);
      if (!isCurrent()) return false;
      setCollection({ all, range: range ?? all, query: key, read: id }); setFailed(false);
      return true;
    } catch {
      if (isCurrent()) setFailed(true);
      return false;
    } finally { if (isCurrent()) setReading(false); }
  });
  const loadOptions = useCallback(async () => {
    const id = ++optionRead.current;
    const [a, b] = await Promise.allSettled([readRows<PurchaseCardOption>('/api/cards'), readRows<PurchaseCategoryOption>('/api/categories')]);
    if (id !== optionRead.current || !mounted.current) return;
    if (a.status === 'fulfilled') setCards(a.value);
    if (b.status === 'fulfilled') setCategories(b.value);
    setOptionsFailed(a.status === 'rejected' || b.status === 'rejected');
  }, []);
  useEffect(() => {
    mounted.current = true;
    const cancel = () => { mounted.current = false; optionRead.current++; };
    return cancel;
  }, []);
  useEffect(() => { void loadOptions(); }, [refresh, loadOptions]);
  useEffect(() => {
    currentQuery.current = query;
    void load();
  }, [query, refresh, load]);
  const open = useCallback((session: Opening | null, destination?: QuietTarget) => {
    openingVersion.current++;
    transition.current = !session && active.current ? { source: active.current, target: useAppStore.getState().target, destination } : null;
    active.current = session; setOpening(session); setInvalid('');
  }, []);
  useEffect(() => {
    const state = useAppStore.getState();
    if (state.target !== target || state.selectedPurchaseId !== legacyId || (target && target.view !== 'purchases')) return;
    const id = target?.id ?? legacyId;
    const fresh = lastIntent.current.target !== target || lastIntent.current.legacyId !== legacyId;
    lastIntent.current = { target, legacyId };
    if (!target && !legacyId) return;
    if (fresh) {
      setMissing(false); setSavedId('');
      if (active.current) open(null);
      targetVersion.current = openingVersion.current;
      if (target && !entry) {
        const next = filtersFor(target);
        setFilters(next);
        if (queryFor(next) !== query) return;
      }
      // A busca pode ter visto um cadastro posterior à lista, mesmo no mesmo intervalo.
      if (id && (requested.current.target !== target || requested.current.legacyId !== legacyId)) {
        void load();
        return;
      }
    }
    if (reading || failed || collection?.query !== query || collection.read !== listRead.current) return;
    if (targetVersion.current === openingVersion.current && !entry?.focus?.startsWith('purchase-') && id) {
      const row = collection.all.find(p => p.id === id);
      setMissing(!row); origin.current = null;
      open(row ? { kind: 'detail', purchase: row, locale } : null);
    }
    if (target) {
      consumedTarget.current = target;
      state.clearTarget();
    }
    if (legacyId && useAppStore.getState().selectedPurchaseId === legacyId) state.setSelectedPurchaseId(null);
  }, [target, legacyId, reading, failed, collection, query, entry, locale, setFilters, open, load, listRead]);

  const all = collection?.all ?? [];
  const sameQuery = collection?.query === query;
  const ready = sameQuery && (all.length > 0 || (!failed && !recovering));
  const current = all.find(row => row.id === opening?.purchase?.id);
  useEffect(() => {
    if (!reading && !failed && opening?.kind === 'detail' && !current && active.current === opening) {
      setMissing(true); open(null);
    }
  }, [current, failed, reading, open, opening]);
  const original = opening?.purchase;
  const changed = Boolean(original && (!current || original.updatedAt !== current.updatedAt));
  const cannotSubmit = blocked || changed || status === 'checked' || Boolean(original && (reading || failed));
  const cardOptions = optionsWithLinks(cards, all.map(p => p.card));
  const categoryOptions = optionsWithLinks(categories, all.map(p => p.category));
  const projection = projectItems(items, opening?.locale ?? locale);
  const itemsChanged = !original || items.length !== original.items.length || projection.items.some((item, index) => {
    const old = original.items[index];
    return item.name !== old.name || item.quantity !== old.quantity || item.unitPrice !== old.unitPrice;
  });
  const totalAmount = original && !itemsChanged ? original.totalAmount : projection.total;
  const close = (destination?: QuietTarget) => {
    if (active.current !== opening) return;
    if (opening?.kind === 'detail') rememberList();
    if (status === 'rejected') action.reset();
    open(null, destination);
  };
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    const next = transition.current;
    if (!mounted.current || !next || next.source !== opening || active.current) return;
    transition.current = null;
    const state = useAppStore.getState();
    if (state.currentView !== 'purchases' || state.target !== next.target) return;
    const button = origin.current?.isConnected ? origin.current : original && triggers.current.get(original.id);
    (button ?? newButton.current ?? heading.current)?.focus();
    if (next.destination) state.navigateTo(next.destination);
  };
  const inspect = (purchase: Purchase, button: HTMLButtonElement) => {
    origin.current = button; open({ kind: 'detail', purchase, locale });
  };
  const begin = (kind: 'create' | 'edit' | 'delete', button?: HTMLButtonElement) => {
    if (blocked || (kind !== 'create' && !current)) return;
    guard(() => {
      if (active.current !== opening || !mounted.current) return;
      action.reset(); setSavedId('');
      if (kind === 'create') {
        origin.current = button ?? null;
        setForm({ ...draftFor(), cardId: filters.cardId, categoryId: filters.categoryId === noCategory ? '' : filters.categoryId });
        setItems([blank()]); open({ kind, locale });
      } else if (current) {
        rememberList();
        setForm(draftFor(current));
        setItems(current.items.map(item => ({ ...item, original: item })));
        open({ kind, purchase: current, locale });
      }
    });
  };
  const submit = async () => {
    if (!opening || active.current !== opening || cannotSubmit || !useAppStore.getState().showValues || !mounted.current) return;
    if (original && collection?.read !== listRead.current) return;
    const deleting = opening.kind === 'delete';
    const payload: Record<string, unknown> = { id: original?.id };
    if (!deleting) {
      const error = (field: string, message: string) => {
        setInvalid(field); toast.error(message);
        if (typeof document !== 'undefined') document.getElementById(`purchase-${field}`)?.focus();
      };
      const merchant = form.merchant.trim();
      if (!merchant) return error('merchant', t('errors.merchantRequired'));
      if (!form.date) return error('date', t('errors.date'));
      const before = draftFor(original);
      const values = { ...form, merchant };
      for (const field of Object.keys(values) as (keyof PurchaseFormDraft)[]) {
        if (!original || form[field] !== before[field]) payload[field] = values[field];
      }
      if (itemsChanged || projection.errors.length) {
        if (!items.length) return error('item-name-0', t('errors.itemsRequired'));
        const issue = projection.errors[0];
        if (issue) return error(`item-${issue.field}-${issue.index}`, t(issue.field === 'name' ? 'errors.itemsRequired' : 'errors.invalidItems'));
        if (!totalAmount) return error('item-price-0', t('errors.totalPositive'));
        payload.items = projection.items; payload.totalAmount = totalAmount;
      }
    }
    const isCurrent = () => {
      const state = useAppStore.getState();
      return mounted.current && active.current === opening && state.currentView === 'purchases'
        && (state.target === target || (state.target === null && consumedTarget.current === target));
    };
    await action.submit({ isCurrent, read: readback,
      write: async () => {
        const response = await fetch('/api/purchases', { method: deleting ? 'DELETE' : original ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (response.status >= 400 && response.status < 500 && response.status !== 408) {
          const data = await response.json().catch(() => null);
          if (isCurrent()) toast.error(typeof data?.error === 'string' ? maskQuietText(data.error) : t(deleting ? 'errors.delete' : 'errors.save'));
        }
        return response;
      },
      onConfirmed: response => {
        toast.success(t(deleting ? 'toasts.deleted' : original ? 'toasts.updated' : 'toasts.created'));
        if (deleting) origin.current = newButton.current;
        open(null);
        const closed = openingVersion.current;
        if (!deleting) void response.json().then(row => {
          if (mounted.current && !active.current && openingVersion.current === closed && typeof row?.id === 'string'
            && (!original || row.id === original.id)) setSavedId(row.id);
        }).catch(() => {});
      },
    });
  };

  const { results, total, lines, units, ranking } = project(ready ? collection.range : [], filters, locale);
  const saved = status === 'saved' && all.find(p => p.id === savedId);
  const feedback = <QuietFeedback status={feedbackStatus} lastReading={ready} onReadback={action.onReadback}
    detail={saved && <Button variant="link" onClick={e => inspect(saved, e.currentTarget)}>{t('actions.view')} · <QuietAmount value={saved.totalAmount} /></Button>} />;
  const count = shared('filters.count', { count: numberFmt(results.length, locale), total: numberFmt(all.length, locale) });
  const options: Record<'cardId' | 'categoryId' | 'merchant' | 'sort', [string, string][]> = {
    cardId: cardOptions.map(c => [c.id, text(c.name)]),
    categoryId: [[noCategory, t('filters.none')], ...categoryOptions.map(c => [c.id, text(c.name)] as [string, string])],
    merchant: [...new Set(all.map(p => p.merchant))].map(m => [m, text(m)]),
    sort: ['date', 'name', 'amount'].map(key => [key, t(`filters.${key}`)]),
  };
  const chips = (['from', 'to', 'cardId', 'categoryId', 'merchant', 'sort'] as const).filter(key => filters[key]).map(key => {
    const display = key === 'from' || key === 'to' ? formatPurchaseDate(filters[key], 'date', locale)
      : options[key].find(([id]) => id === filters[key])?.[1] ?? t('filters.unknown');
    return { key, label: `${t(`filters.${key}`)}: ${display}`, onRemove: () => setFilters({ ...filters, [key]: '' }) };
  });
  const setPeriod = (start: number, end: number) => {
    const today = new Date();
    const date = (offset: number, day: number) => purchaseDateForInput(undefined, new Date(today.getFullYear(), today.getMonth() + offset, day));
    setDraft({ ...draft, from: date(start, 1), to: date(end + 1, 0) }); setInvalidRange(false);
  };
  const filterPanel = <>
    <div className="quiet-actions col-span-full">
      <Button type="button" variant="secondary" onClick={() => setPeriod(0, 0)}>{t('filters.month')}</Button>
      <Button type="button" variant="secondary" onClick={() => setPeriod(-1, -1)}>{t('filters.previous')}</Button>
      <Button type="button" variant="secondary" onClick={() => setPeriod(-2, 0)}>{t('filters.quarter')}</Button>
    </div>
    {(['from', 'to'] as const).map(field => <label className="grid gap-2 text-sm" key={field}>{t(`filters.${field}`)}
      <Input id={`purchase-filter-${field}`} type="date" aria-invalid={invalidRange} aria-describedby={invalidRange ? 'purchase-range-error' : undefined}
        value={draft[field]} onChange={e => { setInvalidRange(false); setDraft({ ...draft, [field]: e.target.value }); }} /></label>)}
    {invalidRange && <p id="purchase-range-error" role="alert" className="col-span-full text-destructive">{t('filters.range')}</p>}
    {(['cardId', 'categoryId', 'merchant', 'sort'] as const).map(field => {
      const list = options[field];
      return <label className="grid min-w-0 gap-2 text-sm" key={field}>{t(`filters.${field}`)}
        <select className="min-h-11 w-full border px-2" id={`purchase-filter-${field}`}
          value={list.findIndex(([id]) => id === draft[field])} onChange={e => setDraft({ ...draft, [field]: list[Number(e.target.value)]?.[0] ?? '' })}>
          <option value={-1}>{t(field === 'sort' ? 'filters.default' : 'filters.all')}</option>
          {list.map(([, label], index) => <option key={index} value={index}>{label}</option>)}
        </select></label>;
    })}
  </>;
  const retry = failed && !blocked && <div className="quiet-actions mb-4"><p role="alert">{t('errors.refresh')} {ready && shared('feedback.lastReading')}</p>
    <Button type="button" variant="outline" disabled={reading} onClick={load}>{t('actions.retryList')}</Button></div>;
  const inline = <>{retry}{changed && <p role="alert">{t('errors.changed')}</p>}{!pending && status !== 'rejected' && feedback}</>;
  return <section className="min-w-0" aria-labelledby="purchases-heading">
    <QuietHeading id="purchases-heading" ref={heading} title={t('title')} description={t('subtitle')}
      actions={<Button ref={newButton} data-quiet-focus="purchase-new" aria-disabled={blocked} onClick={e => begin('create', e.currentTarget)}>
        <Plus aria-hidden="true" />{t('actions.newPurchase')}</Button>} />
    {!opening && feedback}
    {missing && <p role="status">{t('errors.missing')}</p>}
    {!opening && retry}
    {optionsFailed && <div className="quiet-actions mb-4"><p role="alert">{t('errors.options')}</p><Button variant="outline" onClick={loadOptions}>{t('actions.retryOptions')}</Button></div>}
    {reading && <p role="status">{t('loading')}</p>}
    {ready && <QuietStrip label={t('summary.ariaLabel')}>
      <FinanceMetric kind="currency" label={t('summary.totalSpent')} value={currencyFmt(total, locale)}
        caption={<>{count} · {t('summary.all')} <QuietAmount value={all.reduce((s, p) => s + p.totalAmount, 0)} /></>} />
      <FinanceMetric kind="currency" label={t('summary.avgPurchase')} value={results.length ? currencyFmt(total / results.length, locale) : '—'} caption={t('summary.totalSpent')} />
      <FinanceMetric kind="count" label={t('summary.items')} value={lines} caption={t('summary.units', { count: numberFmt(units, locale) })} />
      <FinanceMetric kind="count" label={t('summary.merchants')} value={ranking.length} caption={t('summary.totalSpent')} />
    </QuietStrip>}
    <QuietFilters label={t('records.searchLabel')} placeholder={t('records.searchPlaceholder')}
      {...privateFilterSearch(filters.search, showValues, search => setFilters({ ...filters, search }))}
      chips={chips} onClear={() => setFilters(empty)} panel={filterPanel}
      onPanelOpen={() => { setDraft(filters); setInvalidRange(false); }} onApply={() => {
        if (draft.from && draft.to && draft.from > draft.to) {
          setInvalidRange(true);
          if (typeof document !== 'undefined') document.getElementById('purchase-filter-from')?.focus();
          return false;
        }
        setFilters(draft);
      }} />
    {ready && <div className="grid min-w-0 items-start gap-5 min-[1051px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section aria-labelledby="purchase-records-heading" className={panel}>
        <header className="quiet-actions justify-between p-[var(--ds-space)]">
          <div><h2 id="purchase-records-heading" className="text-lg font-semibold tracking-tight">{t('title')}</h2><p role="status" className="text-xs text-muted-foreground">{count}</p></div>
          <Button variant="link" className="px-0" disabled={!results.length || reading || failed} onClick={e => {
            const button = e.currentTarget;
            guard(() => { if (mounted.current && !active.current) { origin.current = button; open({ kind: 'csv', rows: results, locale }); } });
          }}>{t('actions.csv')}<ChevronRight aria-hidden="true" /></Button>
        </header>
        {!results.length ? <p role="status" className="border-t p-5 text-sm">{all.length ? shared('queryPanel.filtered') : t('records.empty')}</p> :
          <QuietTable label={t('records.title')} rows={results} rowKey={p => p.id} className="rounded-none! border-0!" columns={[
            { key: 'purchase', label: t('records.purchase'), render: p => <div className="flex items-center gap-2.5">
              <ShoppingCart aria-hidden="true" className="size-9 shrink-0 rounded-lg bg-muted p-2 text-muted-foreground" />
              <div className="min-w-0 wrap-anywhere"><strong>{text(p.merchant)}</strong><p className="mt-1 text-xs text-muted-foreground">{formatPurchaseDate(p.date, 'date', locale)} · {text(p.category?.name ?? t('filters.none'))}</p></div></div> },
            { key: 'card', label: t('editor.cardLabel'), render: p => text(p.card?.name ?? '—') },
            { key: 'amount', label: t('records.total'), align: 'end', render: p => <QuietAmount value={p.totalAmount} className="font-semibold" /> },
            { key: 'action', label: t('records.action'), align: 'end', render: p => <Button variant="link" className="px-0" aria-haspopup="dialog"
              ref={el => { if (el) triggers.current.set(p.id, el); else triggers.current.delete(p.id); }} data-quiet-focus={`purchase-${p.id}`}
              aria-label={t('records.open', { merchant: text(p.merchant) })} onClick={e => inspect(p, e.currentTarget)}>{t('records.details')}<ChevronRight aria-hidden="true" /></Button> },
          ]} />}
      </section>
      <section aria-labelledby="purchase-ranking-heading" className={cn(panel, 'p-[var(--ds-space)] max-[1050px]:row-start-1')}>
        <h2 id="purchase-ranking-heading" className="text-lg font-semibold tracking-tight">{t('ranking.title')}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{t('ranking.subtitle')}</p>
        {!ranking.length && <p className="mt-3 text-sm">{all.length ? shared('queryPanel.filtered') : t('records.empty')}</p>}
        <ol className="mt-2 divide-y">{ranking.slice(0, 6).map(([merchant, amount], index) => <li key={merchant} className="max-[1050px]:nth-[n+3]:hidden">
          <button type="button" aria-label={t('ranking.filter', { merchant: text(merchant) })} onClick={() => setFilters({ ...filters, merchant })}
            className="flex w-full flex-wrap items-center gap-3 py-4 text-left text-sm hover:bg-muted max-[1050px]:py-2">
            <span className="text-muted-foreground">{index + 1}</span>
            <span className="min-w-0 flex-1 basis-20 font-medium">{text(merchant)}
              {showValues && <span aria-hidden="true" className="mt-2 block h-1.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${ranking[0][1] ? 100 * amount / ranking[0][1] : 0}%` }} /></span>}
            </span><QuietAmount value={amount} className="font-semibold" /><ChevronRight className="size-4 text-muted-foreground max-sm:hidden" aria-hidden="true" />
          </button>
        </li>)}</ol>
      </section>
    </div>}
    {opening?.kind === 'detail' && current && <QuietPurchaseDetail purchase={current} blocked={blocked || failed || reading} retry={retry}
      onEdit={() => begin('edit')} onDelete={() => begin('delete')} onClose={close} onCloseAutoFocus={restoreFocus} />}
    {showValues && (opening?.kind === 'create' || opening?.kind === 'edit') && <PurchaseEditor open mode={original ? 'edit' : 'create'}
      form={form} items={items} totalAmount={totalAmount} errors={invalid ? projection.errors : []} invalid={invalid} inputLocale={opening.locale}
      cards={cardOptions} categories={categoryOptions.filter(c => c.type !== 'INCOME' || c.id === form.categoryId)}
      pending={pending} rejected={status === 'rejected'} blocked={cannotSubmit} feedback={inline}
      onFieldChange={(field, value) => setForm(prev => ({ ...prev, [field]: value }))}
      onItemChange={(index, field, value) => setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))}
      onAddItem={() => { const id = `draft-${++nextItem.current}`; setItems(prev => [...prev, { ...blank(), id }]); }}
      onRemoveItem={index => setItems(prev => prev.length > 1 ? prev.filter((_, i) => i !== index) : prev)}
      onOpenChange={value => { if (!value) close(); }} onCloseAutoFocus={restoreFocus} onCancel={() => close()} onSubmit={submit} />}
    {showValues && opening?.kind === 'delete' && <FinanceConfirmationDialogShell open pending={pending} rejected={status === 'rejected'}
      onOpenChange={value => { if (!value) close(); }} onCloseAutoFocus={restoreFocus} title={t('deleteDialog.title')}
      description={<>{opening.purchase.merchant} · {formatPurchaseDate(opening.purchase.date, 'date', locale)} · <QuietAmount value={opening.purchase.totalAmount} />. {t('deleteDialog.description')}</>}
      footer={<>{inline}<AlertDialogCancel disabled={pending}>{t('actions.cancel')}</AlertDialogCancel>
        <AlertDialogAction disabled={cannotSubmit} onClick={(event) => { event.preventDefault(); return submit(); }}
          className={cn('bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline')}>{t('actions.delete')}</AlertDialogAction></>} />}
    {showValues && opening?.kind === 'csv' && <FinanceFormDialogShell open title={t('actions.csv')} description={t('records.fullValues')}
      onOpenChange={value => { if (!value) close(); }} onCloseAutoFocus={restoreFocus} footer={<>
        <Button variant="ghost" onClick={() => close()}>{t('actions.cancel')}</Button>
        <Button onClick={() => {
          if (active.current === opening && useAppStore.getState().showValues) { downloadPurchases(opening.rows, locale, t); close(); }
        }}><Download aria-hidden="true" />{t('actions.download')}</Button></>}>
      <p>{t('records.foundCount', { count: opening.rows.length })} · CSV · BRL</p>
    </FinanceFormDialogShell>}
  </section>;
}
