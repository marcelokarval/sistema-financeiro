'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { QuietFeedback, useQuietAction, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { numberFmt } from '@/lib/helpers';
import { maskQuietText, privateFilterSearch } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useQuietListReadback } from '@/hooks/use-quiet-list-readback';
import { CategoryEditor, type CategoryFormDraft } from './category-editor';
import { iconOptions } from './category-icon-color-picker';
import { CATEGORY_COLOR_KEYS } from './operations-i18n';
import { QuietEntryContext, useQuietHistoryState, useQuietReturnSelection } from './sidebar';

const relations = ['transactions', 'purchases', 'monthlyBudgets', 'budgetGoals', 'recurringTransactions',
  'investments', 'installmentPlans', 'consortiums'] as const;
type Relation = typeof relations[number];
const categoriesSchema = z.array(z.object({
  id: z.string().trim().min(1), name: z.string(), type: z.enum(['INCOME', 'EXPENSE']),
  icon: z.string(), color: z.string(), _count: z.record(z.string(), z.unknown()).nullish(),
}));
type Category = z.infer<typeof categoriesSchema>[number];
type Opening = { kind: 'links' | 'edit' | 'delete'; category: Category } | { kind: 'new'; category?: never };
type UsageView = 'accounts' | 'purchases';
const initialFilters = { search: '', type: '', sort: '' };
const initialForm: CategoryFormDraft = {
  name: '', type: 'EXPENSE', icon: 'tag', color: Object.entries(CATEGORY_COLOR_KEYS).find(([, key]) => key === 'slate')![0],
};

function count(category: Category, key: Relation) {
  const value = category._count?.[key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function dependency(category: Category) {
  if (!category._count || Object.keys(category._count).length !== relations.length
    || relations.some(key => count(category, key) === null)) return 'incomplete';
  return relations.some(key => count(category, key) !== 0) ? 'protected' : 'free';
}

// O uso no histórico não inclui limites, recorrências nem outros vínculos administrativos.
function usage(category: Category) {
  const transactions = count(category, 'transactions');
  const purchases = count(category, 'purchases');
  return transactions === null || purchases === null ? null : transactions + purchases;
}

export function CategoriesView() {
  const t = useSafeTranslations('categories');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const { showValues, guard } = useQuietPrivacy();
  const navigateTo = useAppStore(state => state.navigateTo);
  const target = useAppStore(state => state.target);
  const entry = useContext(QuietEntryContext);
  const rememberList = useQuietReturnSelection('categories');
  const refreshVersion = useAppStore(state => state.refreshVersion);
  const [filters, setFilters] = useQuietHistoryState('categories', initialFilters);
  const [draft, setDraft] = useState(initialFilters);
  const [list, setList] = useState<Category[] | null>(null);
  const [reading, setReading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState(false);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [form, setForm] = useState(initialForm);
  const [invalidName, setInvalidName] = useState(false);
  const [conflict, setConflict] = useState(false);
  const mounted = useRef(false);
  const openingVersion = useRef(0);
  const requestedTarget = useRef({ intent: null as typeof target, version: 0 });
  const active = useRef<Opening | null>(null);
  const closing = useRef<{ session: Opening; intent: typeof target; destination?: UsageView } | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const linksButtons = useRef(new Map<string, HTMLButtonElement>());
  const action = useQuietAction();
  const { status } = action;
  const pending = status === 'pending' || status === 'checking';
  const blocked = pending || status === 'uncertain' || status === 'refreshing' || status === 'readback';

  const open = useCallback((next: Opening | null, destination?: UsageView) => {
    openingVersion.current++;
    closing.current = !next && active.current
      ? { session: active.current, intent: useAppStore.getState().target, destination } : null;
    active.current = next;
    setOpening(next);
    setInvalidName(false);
    setConflict(false);
  }, []);

  const { load, readback, recovering, feedbackStatus } = useQuietListReadback(action, async isCurrent => {
    const intent = useAppStore.getState().target;
    // Uma releitura da mesma intenção não a torna mais nova que uma abertura manual.
    if (requestedTarget.current.intent !== intent) {
      // Voltar entre duas entradas de Categorias não desmonta a tela. O vínculo
      // da entrada que saiu não pertence à lista restaurada, nem durante o GET.
      if (intent?.view === 'categories' && !intent.id && active.current?.kind === 'links') open(null);
      requestedTarget.current = { intent, version: openingVersion.current };
    }
    const { version } = requestedTarget.current;
    setReading(true);
    try {
      const res = await fetch('/api/categories');
      if (!res.ok) throw new Error();
      const rows = categoriesSchema.parse(await res.json());
      if (!isCurrent()) return false;
      setList(rows);
      setFailed(false);
      setConflict(false);
      const session = active.current;
      if (session?.kind === 'edit') {
        const current = rows.find(row => row.id === session.category.id);
        if (current && dependency(current) !== 'free') setForm(previous => ({ ...previous, type: current.type }));
      }
      const state = useAppStore.getState();
      if (intent?.view === 'categories' && state.target === intent) {
        const match = rows.find(row => row.id === intent.id);
        const current = version === openingVersion.current && !entry?.focus?.startsWith('category-');
        setMissing(Boolean(current && intent.id && !match));
        if (current && intent.id) {
          origin.current = null;
          open(match ? { kind: 'links', category: match } : null);
        }
        // O Radix pode devolver o foco depois deste GET. Só o consumo da própria
        // intenção acompanha o fechamento; outra navegação invalida o callback.
        const transition = closing.current;
        if (transition) closing.current = transition.intent === intent ? { ...transition, intent: null } : null;
        state.clearTarget();
      }
      return true;
    } catch {
      if (isCurrent()) setFailed(true);
      return false;
    } finally {
      if (isCurrent()) setReading(false);
    }
  });

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; };
  }, [load, entry, refreshVersion]);

  useEffect(() => {
    if (target?.view === 'categories' && target !== requestedTarget.current.intent && useAppStore.getState().target === target) {
      void load();
    }
  }, [target, load]);

  const categories = list ?? [];
  const selected = categories.find(row => row.id === opening?.category?.id);
  const changed = opening?.category && opening.kind !== 'links' && selected &&
    (opening.category.name !== selected.name || opening.category.type !== selected.type
      || opening.category.icon !== selected.icon || opening.category.color !== selected.color);
  const availability = !selected || failed || reading || conflict ? 'incomplete' : dependency(selected);
  const locked = Boolean(opening?.category) && availability !== 'free';
  const canWrite = !blocked && status !== 'checked' && !changed && (!opening?.category || Boolean(selected && !reading && !failed));
  const nameOf = (row: Category) => showValues ? row.name : maskQuietText(row.name);
  const displayCount = (row: Category, key: Relation) => {
    const value = count(row, key);
    return value === null ? t('links.unknown') : numberFmt(value, locale);
  };

  const restoreFocus = (event: Event) => {
    event.preventDefault();
    const transition = closing.current;
    if (!mounted.current || !transition || transition.session !== opening || active.current) return;
    closing.current = null;
    const state = useAppStore.getState();
    if (state.currentView !== 'categories' || state.target !== transition.intent) return;
    const fallback = opening?.category && linksButtons.current.get(opening.category.id);
    const trigger = origin.current?.isConnected ? origin.current : fallback;
    const control = trigger ?? newButton.current;
    (control && !control.disabled ? control : heading.current)?.focus();
    // O histórico lê activeElement de forma síncrona. Aguarde a liberação do foco pelo Radix.
    if (transition.destination && opening.kind === 'links' && useAppStore.getState().target === transition.intent) {
      navigateTo({ view: transition.destination, categoryId: opening.category.id });
    }
  };
  const close = () => {
    if (pending || active.current !== opening) return;
    if (opening?.kind === 'links') rememberList();
    if (status === 'rejected') action.reset();
    open(null);
  };
  const inspect = (category: Category, button: HTMLButtonElement) => {
    origin.current = button;
    open({ kind: 'links', category });
    if (failed || dependency(category) === 'incomplete') void load();
  };
  const start = (next: Opening) => {
    if (blocked) return;
    guard(() => {
      if (active.current !== opening) return;
      if (opening?.kind === 'links') rememberList();
      action.reset();
      if (next.category) {
        const { name, icon, type, color } = next.category;
        setForm({ name, icon, type, color });
      } else setForm(initialForm);
      open(next);
    });
  };
  const submit = async () => {
    if (!opening || active.current !== opening || opening.kind === 'links' || !canWrite
      || !useAppStore.getState().showValues) return;
    const deleting = opening.kind === 'delete';
    if (deleting && locked) return;
    const name = form.name.trim();
    if (!deleting && !name) {
      setInvalidName(true);
      toast.error(t('errors.nameRequired'));
      if (typeof document !== 'undefined') document.getElementById('category-name')?.focus();
      return;
    }
    const method = deleting ? 'DELETE' : selected ? 'PUT' : 'POST';
    const payload = deleting ? { id: selected?.id } : {
      id: selected?.id, name, icon: form.icon, color: form.color,
      ...(!selected || (!locked && form.type !== selected.type) ? { type: form.type } : {}),
    };
    const isCurrent = () => mounted.current && active.current === opening;
    await action.submit({
      isCurrent,
      write: async () => {
        const response = await fetch('/api/categories', {
          method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        if (response.status >= 400 && response.status < 500 && response.status !== 408) {
          const error = await response.json().catch(() => null);
          if (isCurrent()) {
            if (error?.code === 'CATEGORY_IN_USE') { setConflict(true); void load(); }
            const message = typeof error?.error === 'string' ? error.error : t(deleting ? 'errors.delete' : 'errors.save');
            toast.error(maskQuietText(message));
          }
        }
        return response;
      },
      read: readback,
      onConfirmed: () => {
        toast.success(t(deleting ? 'toasts.deleted' : selected ? 'toasts.updated' : 'toasts.created'));
        if (deleting) origin.current = newButton.current;
        open(null);
      },
    });
  };

  const term = normalizeSearchText(filters.search.trim());
  const filtered = categories.filter(row => (!filters.type || row.type === filters.type)
    && normalizeSearchText(`${row.name} ${t(`types.${row.type}`)}`).includes(term));
  if (filters.sort === 'name') filtered.sort((a, b) => nameOf(a).localeCompare(nameOf(b), locale));
  if (filters.sort === 'usage') filtered.sort((a, b) => (usage(b) ?? -1) - (usage(a) ?? -1));
  const limits = categories.reduce<number | null>((total, row) => {
    const value = count(row, 'monthlyBudgets');
    return total === null || value === null ? null : total + value;
  }, 0);
  const mostUsed = categories.every(row => usage(row) !== null)
    ? categories.reduce<{ row: Category; total: number } | null>((best, row) => {
      const total = usage(row);
      return total !== null && total > (best?.total ?? 0) ? { row, total } : best;
    }, null) : null;
  const tabs = [
    { value: '', label: t('list.filterAll') },
    { value: 'INCOME', label: t('list.filterIncome') },
    { value: 'EXPENSE', label: t('list.filterExpense') },
  ];
  const go = (row: Category, view: UsageView) => {
    if (active.current !== opening) return;
    if (opening?.kind === 'links') { rememberList(); open(null, view); }
    else navigateTo({ view, categoryId: row.id });
  };
  const linkCount = (row: Category, key: 'transactions' | 'purchases') => {
    const text = displayCount(row, key);
    return <Button variant="link" className="min-w-11 px-1 font-mono tabular-nums" data-quiet-focus={`category-${key}-${row.id}`}
      aria-label={t('links.countAria', { label: t(`links.${key}`), count: text, name: nameOf(row) })}
      onClick={() => go(row, key === 'transactions' ? 'accounts' : 'purchases')}>{text}</Button>;
  };
  const links = selected ? <>
    <dl className="divide-y divide-border">
      {relations.map(key => <div key={key} className="flex flex-wrap justify-between gap-2 py-2">
        <dt className="text-muted-foreground">{t(`links.${key}`)}</dt>
        <dd className="font-mono tabular-nums">{displayCount(selected, key)}</dd>
      </div>)}
    </dl>
    <p role="status" className={cn('rounded-lg bg-muted p-3 text-sm', locked && 'text-[var(--ds-accent-warning)]')}>
      {reading ? t('loading') : t(`links.${availability}`)}
    </p>
    {availability === 'incomplete' && <Button variant="outline" disabled={reading} onClick={load}>{t('links.retry')}</Button>}
  </> : <p role="alert">{t('links.missing')}</p>;
  const feedback = <QuietFeedback status={feedbackStatus} onReadback={action.onReadback} lastReading={categories.length > 0} />;
  const editing = opening?.kind === 'edit' || opening?.kind === 'new';
  const confirming = opening?.kind === 'delete';

  return (
    <section aria-labelledby="categories-heading" className="min-w-0">
      <QuietHeading title={t('title')} id="categories-heading" ref={heading} description={t('subtitle')}
        actions={<Button ref={newButton} data-quiet-focus="category-new" disabled={blocked || list === null}
          onClick={event => { origin.current = event.currentTarget; start({ kind: 'new' }); }}>
          <Plus aria-hidden="true" />{t('actions.newCategory')}
        </Button>} />
      {(!opening || !showValues) && feedback}
      {failed && !recovering && status !== 'uncertain' && <div className="quiet-actions mb-4">
        <p role="alert" className="text-sm">{t('errors.refresh')} {list && shared('feedback.lastReading')}</p>
        <Button variant="outline" disabled={reading} onClick={load}>{t('actions.retryList')}</Button>
      </div>}
      {missing && <p role="status" className="mb-4 text-sm">{t('links.missing')}</p>}
      {reading && list === null && <div role="status" className="space-y-3 text-sm text-muted-foreground">
        <p>{t('loading')}</p><Skeleton className="h-20 rounded-lg" /><Skeleton className="h-32 rounded-lg" />
      </div>}
      {list && !failed && !recovering && categories.length === 0 && <p className="quiet-panel rounded-lg border p-6 text-sm" role="status">{t('list.emptyAll')}</p>}
      {categories.length > 0 && <>
        <QuietStrip label={t('summary.ariaLabel')}>
          <FinanceMetric kind="count" label={t('summary.total')} value={categories.length} />
          <FinanceMetric kind="count" label={t('summary.incomes')} value={categories.filter(row => row.type === 'INCOME').length} />
          <FinanceMetric kind="count" label={t('summary.expenses')} value={categories.filter(row => row.type === 'EXPENSE').length} />
          <FinanceMetric kind="count" label={t('links.monthlyBudgets')} value={limits ?? t('links.unknown')} />
        </QuietStrip>
        <QuietFilters label={t('filters.search')} tabs={tabs} tab={filters.type}
          {...privateFilterSearch(filters.search, showValues, search => setFilters(prev => ({ ...prev, search })))}
          onTabChange={type => setFilters({ ...filters, type })}
          count={reading ? null : filtered.length} total={categories.length}
          onClear={() => setFilters(initialFilters)} onPanelOpen={() => setDraft(filters)}
          onApply={() => setFilters(draft)}
          chips={filters.sort ? [{ key: 'sort', label: `${t('filters.sort')}: ${t(filters.sort === 'usage' ? 'filters.usage' : 'filters.name')}`,
            onRemove: () => setFilters({ ...filters, sort: '' }) }] : []}
          panel={<>
            <label className="grid gap-2 text-sm">{t('editor.typeLabel')}
              <select className="rounded-lg border px-2" value={draft.type} onChange={event => setDraft({ ...draft, type: event.currentTarget.value })}>
                {tabs.map(tab => <option key={tab.value} value={tab.value}>{tab.label}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm">{t('filters.sort')}
              <select id="category-sort" className="rounded-lg border px-2" value={draft.sort} onChange={event => setDraft({ ...draft, sort: event.currentTarget.value })}>
                <option value="">{t('filters.default')}</option>
                <option value="name">{t('filters.name')}</option>
                <option value="usage">{t('filters.usage')}</option>
              </select>
            </label>
            <p className="col-span-full text-sm text-muted-foreground">{t('filters.basis')}</p>
          </>} />
        <section aria-labelledby="category-records-heading" className="quiet-ledger [&>.quiet-ledger]:rounded-t-none [&>.quiet-ledger]:border-0">
          <header className="space-y-1 p-[var(--ds-space)]">
            <h2 id="category-records-heading" className="text-lg font-semibold tracking-tight">{t('list.title')}</h2>
            <p className="text-xs text-muted-foreground">{t('filters.basis')}{' '}
              {mostUsed && <span>{t('summary.mostUsed')}: {nameOf(mostUsed.row)} · {t('summary.recordsCaption', { count: mostUsed.total })}</span>}
            </p>
          </header>
          {!filtered.length ? <p role="status" className="border-t p-5 text-sm text-muted-foreground">{t('filters.noResults')}</p> :
            <QuietTable rows={filtered} rowKey={row => row.id} label={t('list.title')} columns={[
              { key: 'category', label: t('links.category'), render: row => {
                const Icon = iconOptions.find(option => option.value === row.icon)?.Icon ?? Tag;
                return <div className="flex min-w-0 items-center gap-3">
                  <span className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground" aria-hidden="true">
                    <Icon size={18} /><span className="absolute right-0 bottom-0 size-2.5 rounded-full border" style={{ backgroundColor: row.color }} />
                  </span>
                  <div className="min-w-0"><strong className="font-medium">{nameOf(row)}</strong>
                    {count(row, 'recurringTransactions') !== 0 && <p className="text-xs text-muted-foreground">{t('links.recurringTransactions')}: {displayCount(row, 'recurringTransactions')}</p>}
                  </div>
                </div>;
              } },
              { key: 'type', label: t('editor.typeLabel'), render: row => <span className={cn('rounded-md bg-muted px-2 py-1 text-xs',
                row.type === 'INCOME' && 'text-[var(--ds-accent-positive)]')}>{t(`types.${row.type}`)}</span> },
              { key: 'transactions', label: t('links.transactions'), align: 'end', render: row => linkCount(row, 'transactions') },
              { key: 'purchases', label: t('links.purchases'), align: 'end', render: row => linkCount(row, 'purchases') },
              { key: 'monthlyBudgets', label: t('links.monthlyBudgets'), align: 'end', className: 'font-mono tabular-nums', render: row => displayCount(row, 'monthlyBudgets') },
              { key: 'action', label: t('links.action'), align: 'end', render: row => <Button variant="link" className="px-1"
                ref={node => { if (node) linksButtons.current.set(row.id, node); else linksButtons.current.delete(row.id); }}
                data-quiet-focus={`category-links-${row.id}`} aria-label={t('links.openAria', { name: nameOf(row) })}
                onClick={event => inspect(row, event.currentTarget)}>{t('links.open')}<ArrowUpRight aria-hidden="true" /></Button> },
            ]} />}
        </section>
      </>}
      {opening?.kind === 'links' && <FinanceFormDialogShell open onOpenChange={value => { if (!value) close(); }}
        onCloseAutoFocus={restoreFocus} closeLabel={t('links.close')}
        title={t('links.open')} description={selected ? t(`types.${selected.type}`) : t('title')}
        bodyClassName="space-y-3 text-sm" footer={selected && <>
          <Button variant="ghost" className="mr-auto text-destructive" disabled={locked || blocked}
            aria-label={t('list.deleteAria', { name: nameOf(selected) })} onClick={() => start({ kind: 'delete', category: selected })}>
            <Trash2 aria-hidden="true" />{t('actions.delete')}
          </Button>
          <Button variant="secondary" disabled={blocked || failed || reading} aria-label={t('list.editAria', { name: nameOf(selected) })}
            onClick={() => start({ kind: 'edit', category: selected })}><Pencil aria-hidden="true" />{t('links.edit')}</Button>
        </>}>
        {selected && <h3 className="wrap-anywhere text-base font-semibold">{nameOf(selected)}</h3>}
        {links}
        {selected && <div className="quiet-actions">
          <Button variant="link" onClick={() => go(selected, 'accounts')}>{t('links.viewTransactions')}</Button>
          <Button variant="link" onClick={() => go(selected, 'purchases')}>{t('links.viewPurchases')}</Button>
        </div>}
      </FinanceFormDialogShell>}
      {editing && showValues && <CategoryEditor open mode={opening.kind === 'edit' ? 'edit' : 'create'}
        form={selected && locked ? { ...form, type: selected.type } : form}
        typeLocked={locked} links={opening.category && links} invalidName={invalidName}
        pending={pending} rejected={status === 'rejected'} blocked={!canWrite}
        feedback={<>{changed && <p role="alert">{t('links.changed')}</p>}{!pending && status !== 'rejected' && feedback}</>}
        onFieldChange={(field, value) => {
          if (pending || (field === 'type' && locked)) return;
          if (field === 'name') setInvalidName(false);
          setForm(previous => ({ ...previous, [field]: value }));
        }} onOpenChange={value => { if (!value) close(); }} onCloseAutoFocus={restoreFocus} onCancel={close} onSubmit={submit} />}
      {confirming && showValues && <FinanceConfirmationDialogShell open pending={pending} rejected={status === 'rejected'}
        onOpenChange={value => { if (!value) close(); }} onCloseAutoFocus={restoreFocus} title={t('deleteDialog.title')}
        description={<>{!selected ? t('links.missing') : changed ? t('links.changed') : locked ? t(`links.${availability}`)
          : t('deleteDialog.description', { name: selected.name })}</>}
        footer={<>
          {!pending && status !== 'rejected' && feedback}
          <AlertDialogCancel disabled={pending}>{t('actions.cancel')}</AlertDialogCancel>
          <AlertDialogAction disabled={locked || !canWrite} onClick={(event) => {
            event.preventDefault();
            return submit();
          }} className={cn('bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring')}>
            {t('actions.delete')}
          </AlertDialogAction>
        </>} />}
    </section>
  );
}
