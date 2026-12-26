'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft, Building2, ChevronRight, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceProgress } from '@/components/shared/finance-progress';
import { QuietFeedback, QuietSensitive, useDialogListFeedback, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietAmount, QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { StatusBadge } from '@/components/shared/ui-helpers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { consortiumIdentity, findPayableConsortiumInstallment, isCurrentConsortiumSelection, readConsortiumInstallments, resolveConsortiumPaymentRefresh,
  type ConsortiumInstallment, type ConsortiumSelection } from '@/lib/consortium-selection';
import { currencyFmt, dateFmt, numberFmt, rateFmt } from '@/lib/helpers';
import { byNext, firstOpen, obligationIntent, scheduleEnd, todayCivil, validDay, type NextDue } from '@/lib/installment-selection';
import { dueDay, localDay } from '@/lib/quiet-due';
import { maskQuietText, parseQuietAmount } from '@/lib/quiet-format';
import { normalizeSearchText } from '@/lib/search-normalize';
import { useAppStore } from '@/lib/store';
import { ConsortiumEditor, useConsortiumEditFocus, type ConsortiumDraft } from './consortium-editor';
import { ConsortiumDeleteConfirmation } from './consortium-delete-confirmation';
import { ConsortiumInstallmentPayment, locked, paymentDraft, samePayment, SelectedPayment, useObligationWrites, usePaymentProof, validPayment, writeObligation } from './consortium-installment-payment';
import { defaultFilters, SchedulePreview, usePortfolioOptions, usePortfolioPanel, usePrivateQuery } from './installment-plan-editor';
import { NextPayment, useObligationList, usePaymentFocus } from './installments-view';
import { buildStatusBadgeLabels, CONSORTIUM_FILTER_TABS, CONSORTIUM_INSTALLMENT_STATUS_META, CONSORTIUM_STATUS_META, formatCivilDate } from './portfolio-i18n';
import { useQuietHistoryState } from './sidebar';

interface Consortium {
  id: string; description: string; group: string; quota: string; administrator: string;
  totalAmount: number; fundedAmount: number; monthlyPayment: number; installmentCount: number; paidInstallments: number;
  startDate: string; nextAssemblyDate: string | null; assembliesAttended: number; status: string;
  category: { id: string; name: string; color: string } | null; accountId: string | null; isActive: boolean;
  nextInstallment?: NextDue | null;
}
type Intent = NonNullable<ReturnType<typeof obligationIntent>>;
type Opening = ConsortiumSelection & { childId?: string; intent?: Intent };
type Load = 'loading' | 'ready' | 'error';
type Trigger = MouseEvent<HTMLButtonElement>;
type Dialog = { kind: 'create'; key: symbol; locale: string }
  | { kind: 'edit'; key: string; original: ConsortiumDraft }
  | { kind: 'delete'; key: string; description: string }
  | { kind: 'pay'; key: string; row: ConsortiumInstallment; opening: Opening; recoveringList?: boolean };
const createDraft = () => ({ description: '', group: '', quota: '', administrator: '', totalAmount: '', monthlyPayment: '',
  installmentCount: '', startDate: todayCivil(), nextAssemblyDate: '', categoryId: '', accountId: '' });

export function ConsortiumsView() {
  const t = useSafeTranslations('consortiums');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  const [filters, change] = useQuietHistoryState('consortiums.filters', defaultFilters);
  const { capture, ...search } = usePrivateQuery(filters.search, value => change({ ...filters, search: value }));
  const panel = usePortfolioPanel(filters, change);
  const [selection, setSelection] = useState<{ opening: Opening; consortium: Consortium } | null>(null);
  const currentOpening = useRef<Opening | null>(null);
  const currentRows = useRef<ConsortiumInstallment[] | null>(null);
  const request = useRef<AbortController | null>(null);
  const [installments, setInstallments] = useState<ConsortiumInstallment[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const accounts = usePortfolioOptions('/api/accounts');
  const categories = usePortfolioOptions('/api/categories');
  const [create, setCreate] = useState(createDraft);
  const [edit, setEdit] = useState<ConsortiumDraft>({ nextAssemblyDate: '', assembliesAttended: '' });
  const [pay, setPay] = useState(paymentDraft);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const active = useRef<Dialog | null>(null);
  const dialogOrigin = useRef<HTMLButtonElement | null>(null);
  const detailOrigin = useRef<string | null>(null);
  const { focus, pending: pendingRef } = usePaymentFocus();
  const { pending: isSending, ...writes } = useObligationWrites();
  const editFocus = useConsortiumEditFocus(writes, dialog, active, selection?.opening ?? null, currentOpening);
  const paid = useRef(new Set<string>());
  const action = dialog ? writes.actions.get(dialog.key) : undefined;
  const hide = useCallback(() => { active.current = null; setDialog(null); }, []);
  const closeConsortium = useCallback(() => {
    currentOpening.current = null; currentRows.current = null;
    request.current?.abort(); pendingRef.current = false;
    hide(); setSelection(null); setInstallments([]);
  }, [hide, pendingRef]);
  const reconcilePayment = useCallback((previous: Dialog | null, collection?: Promise<boolean>) => {
    if (previous?.kind !== 'pay' || active.current !== previous || isSending(previous.key) || request.current) return;
    // Falha de leitura não comprova que o filho deixou de existir ou já foi pago.
    if (currentRows.current === null) return;
    const updated = findPayableConsortiumInstallment(currentOpening.current, previous.opening, currentRows.current, previous.row.id);
    if (!updated || !samePayment(previous.row, updated)) {
      const rows = currentRows.current;
      if (!previous.recoveringList) void Promise.resolve(collection ?? true).then(ok => {
        if (ok && active.current === previous && currentRows.current === rows) hide();
      });
      return;
    }
    if (updated === previous.row) return;
    active.current = { ...previous, row: updated };
    setDialog(active.current);
  }, [hide, isSending]);
  const fetchInstallments = useCallback(async (opening: Opening, revalidate?: Dialog | null, collection?: Promise<boolean>) => {
    if (!isCurrentConsortiumSelection(currentOpening.current, opening)) return false;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    currentRows.current = null; setInstallments([]); setLoad('loading');
    let rows: ConsortiumInstallment[] | null = null;
    try {
      const res = await fetch(`/api/consortiums/installments?consortiumId=${encodeURIComponent(opening.consortiumId)}`, { signal: controller.signal });
      if (res.ok) rows = readConsortiumInstallments(opening, await res.json());
    } catch { /* Só publicar se a abertura ainda for a mesma. */ }
    if (request.current !== controller || controller.signal.aborted || !isCurrentConsortiumSelection(currentOpening.current, opening)) return false;
    request.current = null;
    currentRows.current = rows; setInstallments(rows ?? []); setLoad(rows ? 'ready' : 'error');
    // Publicar e reconciliar na mesma geração. Um GET abortado não decide sobre o rascunho.
    if (revalidate) reconcilePayment(revalidate, collection);
    if (rows) opening.intent?.consume();
    return !!rows;
  }, [reconcilePayment]);
  const openConsortium = useCallback((c: Consortium, intent?: Intent) => {
    const opening = { consortiumId: c.id, childId: intent?.childId, intent };
    hide(); dialogOrigin.current = null; detailOrigin.current = c.id;
    currentOpening.current = opening; pendingRef.current = intent?.childId != null;
    setSelection({ opening, consortium: c }); void fetchInstallments(opening);
  }, [fetchInstallments, hide, pendingRef]);
  const refresh = useCallback((collection?: Promise<boolean>) => {
    const opening = currentOpening.current;
    if (!opening) return;
    return fetchInstallments(opening, active.current, collection);
  }, [fetchInstallments]);
  const reconcile = useCallback((rows: Consortium[], only?: string) => {
    const opening = currentOpening.current;
    if (!opening || (only && opening.consortiumId !== only)) return;
    const consortium = rows.find(c => c.id === opening.consortiumId);
    if (consortium) setSelection({ opening, consortium });
    else if (active.current?.kind !== 'pay' && active.current?.kind !== 'delete') closeConsortium();
  }, [closeConsortium]);
  const list = useObligationList<Consortium>('consortiums', openConsortium, closeConsortium, refresh, reconcile, writes.retryReads);
  const proof = usePaymentProof(selection?.opening.consortiumId, installments, load === 'loading', list, refresh,
    selection ? writes.actions.get(selection.opening.consortiumId) : undefined);
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (selection?.opening) { document.getElementById('consortium-detail-title')?.focus(); return; }
    if (detailOrigin.current) {
      (document.getElementById(`consortium-open-${detailOrigin.current}`) ?? document.getElementById('consortium-list-title'))?.focus();
      detailOrigin.current = null;
    }
  }, [selection?.opening]);
  const restore = (event: Event) => {
    event.preventDefault();
    const origin = dialogOrigin.current;
    if (origin?.isConnected && !origin.matches?.(':disabled')) origin.focus();
    else (document.getElementById('consortium-detail-title') ?? document.getElementById('consortium-create'))?.focus();
  };
  const show = (event: Trigger, next: Dialog) => {
    const trigger = event.currentTarget;
    const available = () => currentOpening.current === (selection?.opening ?? null)
      && (next.kind === 'create' || !list.error) && (next.kind !== 'edit' || list.isValid())
      && (next.kind !== 'pay' || (!writes.busy(next.key) && !!currentRows.current?.includes(next.row)));
    editFocus.open(next, trigger, available, () => {
      list.dismiss(); dialogOrigin.current = trigger; active.current = next; setDialog(next);
      if (next.kind === 'create') setCreate(createDraft());
      if (next.kind === 'edit') setEdit(next.original);
      if (next.kind === 'pay') setPay(paymentDraft());
    });
  };
  const openEdit = (event: Trigger, c: Consortium) => show(event, { kind: 'edit', key: c.id, original: {
    description: c.description, group: c.group, quota: c.quota, administrator: c.administrator,
    nextAssemblyDate: c.nextAssemblyDate?.slice(0, 10) ?? '', assembliesAttended: String(c.assembliesAttended),
  } });
  const openDelete = (event: Trigger, c: Consortium) => show(event, { kind: 'delete', key: c.id, description: c.description });
  const openPayDialog = (inst: ConsortiumInstallment, event: Trigger) => {
    const opening = selection?.opening;
    if (!opening || !inst || proof.blocked || (opening.childId != null && inst.id !== opening.childId)) return;
    const installment = findPayableConsortiumInstallment(currentOpening.current, opening, currentRows.current, inst.id);
    if (!installment || installment !== inst || paid.current.has(inst.id)) return;
    show(event, { kind: 'pay', key: opening.consortiumId, row: installment, opening });
  };
  const current = () => !!dialog && active.current === dialog && (dialog.kind !== 'edit' || editFocus.isCurrent());
  const originalParent = list.rows.find(row => row.id === dialog?.key);
  const listIssue = useDialogListFeedback(list.error, !originalParent || (dialog?.kind === 'pay' && load === 'ready'
    && !installments.includes(dialog.row)), list.reading, async () => {
    if (!dialog || !current() || writes.busy(dialog.key)) return;
    if (dialog.kind === 'pay') {
      active.current = { ...dialog, recoveringList: true }; setDialog(active.current);
      await Promise.all([list.read(), refresh()]);
    } else await list.read();
  });
  const cancel = () => {
    if (!dialog || !current() || isSending(dialog.key)) return;
    if ((dialog.kind === 'pay' || dialog.kind === 'delete') && selection && !originalParent) closeConsortium();
    else hide();
  };
  const readAfter = async (id: string, opening?: Opening) => {
    const target = opening && resolveConsortiumPaymentRefresh(currentOpening.current, opening, true).detail;
    const reload = list.refreshing.current;
    const ok = await (reload ? list.follow(reload.list, target ? reload.detail : true)
      : list.follow(list.read(id), target ? fetchInstallments(target) : true));
    if (ok && current()) hide();
    return ok;
  };
  const createConsortium = async () => {
    if (dialog?.kind !== 'create' || !current() || !useAppStore.getState().showValues) return;
    const description = create.description.trim();
    const totalAmount = parseQuietAmount(create.totalAmount, dialog.locale);
    const monthlyPayment = parseQuietAmount(create.monthlyPayment, dialog.locale);
    const installmentCount = Number(create.installmentCount);
    if (!description) { toast.error(t('errors.descriptionRequired')); return; }
    if (!totalAmount) { toast.error(t('errors.totalPositive')); return; }
    if (!monthlyPayment) { toast.error(t('errors.monthlyPositive')); return; }
    if (!scheduleEnd(create.startDate, installmentCount, true)) { toast.error(t('errors.installmentCountInvalid')); return; }
    const data = { ...create, description, totalAmount, monthlyPayment, installmentCount, nextAssemblyDate: create.nextAssemblyDate || null,
      categoryId: create.categoryId || null, accountId: create.accountId || null };
    await writes.send(dialog.key, { isCurrent: current, write: () => writeObligation('/api/consortiums', 'POST', data),
      onConfirmed() { hide(); toast.success(t('toast.created')); }, read: () => readAfter('create') }, t('errors.create'));
  };
  const updateConsortium = async () => {
    if (dialog?.kind !== 'edit' || !current() || !useAppStore.getState().showValues) return;
    const { original, key } = dialog;
    const data: Record<string, string | number | null> = { id: key };
    for (const field of ['description','group','quota','administrator'] as const) {
      if (edit[field] !== original[field]) data[field] = edit[field]?.trim() ?? '';
    }
    if (data.description === '') { toast.error(t('errors.descriptionRequired')); return; }
    if (edit.nextAssemblyDate !== original.nextAssemblyDate) {
      if (edit.nextAssemblyDate && !validDay(edit.nextAssemblyDate)) { toast.error(t('errors.update')); return; }
      data.nextAssemblyDate = edit.nextAssemblyDate || null;
    }
    if (edit.assembliesAttended !== original.assembliesAttended) {
      if (!/^\d+$/.test(edit.assembliesAttended) || Number(edit.assembliesAttended) > 2147483647) { toast.error(t('quiet.invalidCount')); return; }
      data.assembliesAttended = Number(edit.assembliesAttended);
    }
    if (Object.keys(data).length === 1) { hide(); return; }
    editFocus.submitted(key);
    await writes.send(key, { isCurrent: current, write: () => writeObligation('/api/consortiums', 'PUT', data),
      onConfirmed() { hide(); toast.success(t('toast.updated')); }, read: () => readAfter(key) }, t('errors.update'));
  };
  const confirmDelete = async (event: Trigger) => {
    event.preventDefault();
    if (dialog?.kind !== 'delete' || listIssue || !list.isValid() || !current() || !useAppStore.getState().showValues) return;
    const id = dialog.key;
    await writes.send(id, { isCurrent: current, write: () => writeObligation('/api/consortiums', 'DELETE', { id }),
      onConfirmed() { dialogOrigin.current = null; detailOrigin.current = null; closeConsortium(); toast.success(t('toast.deleted')); },
      read: () => readAfter(id) }, t('errors.delete'));
  };
  const markAsPaid = async () => {
    if (dialog?.kind !== 'pay' || listIssue || !list.isValid() || !current() || !useAppStore.getState().showValues || !validPayment(pay)) return;
    const { opening, row, key } = dialog;
    const installment = findPayableConsortiumInstallment(currentOpening.current, opening, currentRows.current, row.id);
    if (installment !== row || paid.current.has(row.id) || (opening.childId != null && row.id !== opening.childId)) return;
    const body = { installmentId: installment.id, paidDate: pay.paidDate, ...(pay.notes && { notes: pay.notes }),
      ...(pay.assemblyDate && { assemblyDate: pay.assemblyDate }), ...(pay.assemblyResult && { assemblyResult: pay.assemblyResult }) };
    const status = await writes.send(key, { isCurrent: current, async write() {
        const response = await writeObligation('/api/consortiums/installments', 'POST', body);
        if (response.ok && response.status !== 202) {
          paid.current.add(row.id);
          proof.confirm(key, row.id);
        }
        return response;
      },
      onConfirmed() { hide(); toast.success(t('toast.installmentPaid')); },
      async read() {
        if (!paid.current.has(row.id)) return readAfter(key, opening);
        const target = currentOpening.current;
        if (target?.consortiumId === key && !list.refreshing.current) void fetchInstallments(target);
        return list.follow(list.read(key), true);
      } }, t('errors.markPaidError'));
    if (status === 'rejected') reconcilePayment(dialog);
  };
  const total = list.rows.reduce((n, c) => n + c.totalAmount, 0);
  const funded = list.rows.reduce((n, c) => n + c.fundedAmount, 0);
  const query = normalizeSearchText(filters.search.trim());
  const rows = list.rows.filter(c => (!filters.tab || c.status === filters.tab)
    && normalizeSearchText([c.description, c.group, c.quota, c.administrator, c.category?.name].join(' ')).includes(query));
  rows.sort((a,b) => filters.sort === 'name' ? a.description.localeCompare(b.description, locale)
    : filters.sort === 'amount' ? b.totalAmount - a.totalAmount : byNext(a,b));
  const c = selection?.consortium;
  const feedback = editFocus.feedback(writes.feedback(showValues ? dialog?.key : undefined, list.rows.length > 0));
  const listError = list.error && !writes.recovering && <div role="alert">{t('errors.loadList')} {list.hasReading && shared('feedback.lastReading')}
    <Button variant="link" onClick={() => void list.read()}>{t('actions.retry')}</Button></div>;
  const createBlocked = Array.from(writes.actions).some(([key, state]) => typeof key === 'symbol' && state.status !== 'pending' && locked(state));
  const saving = action?.status === 'pending';
  const fields = (['description','group','quota','administrator','totalAmount','monthlyPayment','installmentCount','startDate','nextAssemblyDate'] as const);
  const fieldIds = ['description','group','quota','administrator','total-amount','monthly-payment','installment-count','start-date','next-assembly'];
  return <>
    {c && selection ? <section className="quiet-panel min-w-0 space-y-4" aria-labelledby="consortium-detail-title">
      <Button variant="ghost" data-quiet-focus="consortium-back" onClick={list.back}><ArrowLeft /> {t('actions.backToConsortiums')}</Button>
      <QuietHeading id="consortium-detail-title" title={showValues ? c.description : maskQuietText(c.description)} description={<ConsortiumIdentity consortium={c} />} />
      {feedback}
      {proof.feedback}
      {!proof.blocked && listError}
      <ConsortiumDetail key={`${c.id}-${selection.opening.childId ?? ''}`} consortium={c} installments={installments} installmentLoad={load}
        focus={focus} childId={selection.opening.childId} onPay={openPayDialog} busy={list.error || proof.blocked || locked(writes.actions.get(c.id))}
        onRetry={dialog ? undefined : () => refresh()} />
      <div className="quiet-actions justify-between border-t pt-3">
        <Button variant="outline" aria-disabled={list.error || locked(writes.actions.get(c.id))} className="aria-disabled:opacity-50"
          data-quiet-focus="consortium-edit" onClick={event => openEdit(event,c)}><Pencil /> {t('actions.edit')}</Button>
        <Button variant="ghost" disabled={list.error} className="text-destructive" data-quiet-focus="consortium-delete" onClick={event => openDelete(event,c)}><Trash2 /> {t('actions.delete')}</Button>
      </div>
    </section> : <section onChangeCapture={capture} aria-labelledby="consortium-list-title">
      <QuietHeading id="consortium-list-title" title={t('title')} description={t('subtitle')} actions={
        <Button id="consortium-create" disabled={createBlocked} data-quiet-focus="consortium-create" onClick={event => show(event, { kind: 'create', key: Symbol(), locale })}>
          <Plus /> {t('actions.newConsortium')}</Button>} />
      {feedback}
      {list.missing && <p role="alert">{t('quiet.notFound')}</p>}
      {list.loading && <div role="status">{t('loading')}<Skeleton className="h-24" /></div>}
      {listError}
      {list.hasReading && (list.rows.length > 0 || (!list.error && !writes.recovering)) && <>
        <QuietStrip label={t('summary.ariaLabel')}>
          <FinanceMetric variant="compact" kind="currency" label={t('quiet.value')} value={currencyFmt(total,locale)} />
          <FinanceMetric variant="compact" kind="currency" label={t('quiet.registered')} value={currencyFmt(funded,locale)} caption={total > 0 ? `${rateFmt(funded / total * 100, locale, 1)}%` : undefined} />
          <FinanceMetric variant="compact" kind="currency" label={t('quiet.difference')} value={currencyFmt(total - funded,locale)} caption={t('quiet.basis')} />
        </QuietStrip>
        <QuietFilters {...panel} {...search} label={t('quiet.search')} tab={filters.tab} onTabChange={tab => change({ ...filters, tab })}
          onPanelOpen={() => { editFocus.invalidate(); panel.onPanelOpen?.(); }}
          tabs={CONSORTIUM_FILTER_TABS.map(tab => ({ value: tab === 'ALL' ? '' : tab, label: t(`filters.${tab}`) }))}
          count={rows.length} total={list.rows.length} onClear={() => change(defaultFilters)} />
        {rows.length ? <ConsortiumTable rows={rows} actions={record => <ConsortiumRow consortium={record} disabled={list.error || locked(writes.actions.get(record.id))} onOpen={() => list.select(record)}
          onEdit={event => openEdit(event, record)} onDelete={event => openDelete(event, record)} />} /> :
          <p role="status">{list.rows.length ? t('list.emptyFilteredTitle') : `${t('list.emptyAllTitle')}. ${t('list.emptyAllSubtitle')}`}</p>}
      </>}
    </section>}
    {showValues && dialog?.kind === 'create' && <FinanceFormDialogShell open pending={saving} rejected={action?.status === 'rejected'}
      onOpenChange={v => { if (!v) cancel(); }} onCloseAutoFocus={restore} closeLabel={t('createDialog.closeLabel')}
      title={t('createDialog.title')} description={t('createDialog.description')} footer={<>
        <Button variant="outline" onClick={cancel}>{t('createDialog.cancel')}</Button>
        <Button onClick={createConsortium} disabled={locked(action)}>{t('createDialog.submit')}</Button></>}>
      {action && !saving && <QuietFeedback {...action} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field, index) => {
          const id = `consortium-${fieldIds[index]}`;
          const money = field === 'totalAmount' || field === 'monthlyPayment';
          return <div key={field} className={field === 'description' ? 'sm:col-span-2' : undefined}>
            <Label htmlFor={id}>{t(`createDialog.${field === 'nextAssemblyDate' ? 'nextAssembly' : field}Label`)}</Label>
            <Input id={id} value={create[field]} type={field.endsWith('Date') ? 'date' : field === 'installmentCount' ? 'number' : 'text'}
              inputMode={money ? 'decimal' : undefined} placeholder={money ? t('createDialog.decimalPlaceholder') : undefined}
              onChange={event => { const value = event.target.value; setCreate(prev => ({ ...prev, [field]: value })); }} />
          </div>;
        })}
        {(['accountId','categoryId'] as const).map(field => {
          const id = field === 'accountId' ? 'consortium-account' : 'consortium-category';
          const options = field === 'accountId' ? accounts : categories;
          return <div key={field} className="grid content-start gap-1 text-sm">
            <Label htmlFor={id}>{t(field === 'accountId' ? 'createDialog.accountLabel' : 'createDialog.categoryLabel')}</Label>
            <select id={id} className="rounded-md border bg-background px-2" value={create[field]} disabled={!options.rows.length}
              onChange={event => setCreate({ ...create, [field]: event.target.value })}>
              <option value="">{shared('noneOption')}</option>
              {options.rows.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {options.notice}
          </div>;
        })}
      </div>
      <SchedulePreview consortium {...create} monthly={create.monthlyPayment} inputLocale={dialog.locale} />
    </FinanceFormDialogShell>}
    {showValues && dialog?.kind === 'edit' && <ConsortiumEditor open origin={c ? 'detail' : 'list'} draft={edit} saving={saving} action={editFocus.editorAction(action)}
      onFieldChange={editFocus.fieldChange(setEdit)} onCancel={cancel} onSave={updateConsortium} onCloseAutoFocus={editFocus.restore} />}
    {showValues && dialog?.kind === 'delete' && <ConsortiumDeleteConfirmation open context={{ origin: c ? 'detail' : 'list', description: dialog.description }}
      listFeedback={!locked(action) && listIssue}
      deleting={saving} action={action} onOpenChange={v => { if (!v) cancel(); }} onConfirm={confirmDelete} onCloseAutoFocus={restore} />}
    {showValues && dialog?.kind === 'pay' && <ConsortiumInstallmentPayment open refreshing={load !== 'ready' || !installments.includes(dialog.row)}
      listFeedback={!locked(action) && listIssue}
      retryDetail={load === 'error' ? () => {
        if (current() && !writes.busy(dialog.key) && !request.current && currentRows.current === null) refresh();
      } : undefined}
      parent={c?.description} installment={dialog.row} form={pay}
      submitting={saving} action={action} onFieldChange={(field, value) => setPay(prev => ({ ...prev, [field]: value }))}
      onCancel={cancel} onConfirm={markAsPaid} onCloseAutoFocus={restore} />}
  </>;
}

function ConsortiumIdentity({ consortium: c }: { consortium: Consortium }) {
  const t = useSafeTranslations('consortiums');
  const { showValues } = useQuietPrivacy();
  const { group, quota } = consortiumIdentity(c.group, c.quota);
  const text = [group && t('list.group', { group }), quota && t('list.quota', { quota })].filter(Boolean).join(' · ');
  return <p className="wrap-anywhere text-xs text-muted-foreground">{showValues ? text : maskQuietText(text)}</p>;
}

function ConsortiumProgress({ consortium: c }: { consortium: Consortium }) {
  const t = useSafeTranslations('consortiums');
  const locale = useSafeLocale();
  const value = c.totalAmount > 0 ? 100 * c.fundedAmount / c.totalAmount : 0;
  const percent = rateFmt(value, locale, 1);
  const label = t('progress.valueText', { percent, funded: currencyFmt(c.fundedAmount, locale), total: currencyFmt(c.totalAmount, locale) });
  return <QuietSensitive><div className="space-y-1">
    <QuietAmount value={c.fundedAmount} />
    <FinanceProgress value={value} label={t('quiet.progress', { description: c.description })} showHeader={false} valueText={label} />
    <p className="text-xs text-muted-foreground">{percent}% · <QuietAmount value={c.totalAmount} /></p>
  </div></QuietSensitive>;
}

export function ConsortiumTable({ rows, actions }: { rows: Consortium[]; actions: (row: Consortium) => React.ReactNode }) {
  const t = useSafeTranslations('consortiums');
  const locale = useSafeLocale();
  const { showValues } = useQuietPrivacy();
  const labels = buildStatusBadgeLabels(CONSORTIUM_STATUS_META, t);
  return <QuietTable rows={rows} rowKey={c => c.id} label={t('list.ariaLabel')} columns={[
    { key: 'name', label: t('quiet.name'), render: c => <div className="flex items-center gap-2"><Building2 className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 wrap-anywhere"><strong>{showValues ? c.description : maskQuietText(c.description)}</strong><ConsortiumIdentity consortium={c} /></div></div> },
    { key: 'status', label: t('quiet.status'), render: c => <StatusBadge status={c.status} labels={labels} /> },
    { key: 'paid', label: t('quiet.registered'), sensitive: true, render: c => <ConsortiumProgress consortium={c} /> },
    { key: 'due', label: t('quiet.next'), render: c => <NextPayment next={c.nextInstallment} /> },
    { key: 'assembly', label: t('quiet.assembly'), render: c => c.nextAssemblyDate ? formatCivilDate(c.nextAssemblyDate, locale) : t('quiet.notSet') },
    { key: 'action', label: t('quiet.action'), align: 'end', render: actions },
  ]} />;
}

export function ConsortiumRow({ consortium: c, disabled, onOpen, onEdit, onDelete }: {
  disabled?: boolean;
  consortium: Consortium; onOpen: () => void; onEdit: (event: Trigger) => void; onDelete: (event: Trigger) => void;
}) {
  const t = useSafeTranslations('consortiums');
  const { showValues } = useQuietPrivacy();
  const description = showValues ? c.description : maskQuietText(c.description);
  return <div className="quiet-actions">
    <Button id={`consortium-open-${c.id}`} data-quiet-focus={`consortium-open-${c.id}`} variant="link" className="px-0"
      aria-label={t('actions.openAriaLabel', { description })} onClick={onOpen}>{t('quiet.view')}<ChevronRight /></Button>
    <details><summary className="inline-flex min-h-11 cursor-pointer items-center px-2" aria-label={t('quiet.more', { description })}><MoreHorizontal /></summary>
      <div className="quiet-actions">
        <Button variant="ghost" aria-disabled={disabled} className="aria-disabled:opacity-50" data-quiet-focus={`consortium-edit-${c.id}`}
          aria-label={t('actions.editAriaLabel', { description })} onClick={event => { if (!disabled) onEdit(event); }}><Pencil />{t('actions.edit')}</Button>
        <Button variant="ghost" disabled={disabled} className="text-destructive" data-quiet-focus={`consortium-delete-${c.id}`} aria-label={t('actions.deleteAriaLabel', { description })} onClick={onDelete}><Trash2 />{t('actions.delete')}</Button>
      </div>
    </details>
  </div>;
}

export function ConsortiumDetail({ consortium: c, installments, installmentLoad = 'ready', onPay, childId, focus, busy, onRetry }: {
  consortium: Consortium; installments: ConsortiumInstallment[]; installmentLoad?: Load; childId?: string; busy?: boolean;
  focus?: (node: HTMLElement | null) => void; onRetry?: () => void; onPay: (row: ConsortiumInstallment, event: Trigger) => void;
}) {
  const t = useSafeTranslations('consortiums');
  const locale = useSafeLocale();
  const [filter, setFilter] = useState('ALL');
  const jump = useRef(false);
  const ready = installmentLoad === 'ready' && installments.every(row => row.consortiumId === c.id);
  const rows = ready ? installments : [];
  const next = firstOpen(rows, c.nextInstallment);
  const selected = childId != null ? rows.find(row => row.id === childId) : c.nextInstallment === null ? undefined : next;
  const paid = rows.filter(r => r.status === 'PAID');
  const amount = paid.reduce((sum, row) => sum + row.amount, 0);
  const filtered = filter === 'PAID' ? paid : filter === 'PENDING' ? rows.filter(r => r.status !== 'PAID') : rows;
  const labels = buildStatusBadgeLabels(CONSORTIUM_INSTALLMENT_STATUS_META,t);
  useEffect(() => {
    if (jump.current && next) { jump.current = false; document.getElementById(`group-entry-${next.id}`)?.focus(); }
  }, [filter, next]);
  return <>
    <StatusBadge status={c.status} labels={buildStatusBadgeLabels(CONSORTIUM_STATUS_META,t)} />
    <QuietStrip label={t('detail.summaryAriaLabel')}>
      <div className="quiet-metric"><dt>{t('quiet.registered')}</dt><dd><ConsortiumProgress consortium={c} /></dd></div>
      <FinanceMetric variant="compact" kind="currency" label={t('quiet.paid')} value={ready ? currencyFmt(amount, locale) : '—'} />
      <div className="quiet-metric"><dt>{t('detail.paidInstallments')}</dt><dd className="font-mono">{c.paidInstallments}/{c.installmentCount}</dd></div>
      <FinanceMetric variant="compact" kind="currency" label={t('detail.monthlyPayment')} value={currencyFmt(c.monthlyPayment, locale)} />
    </QuietStrip>
    {ready && Math.round(amount * 100) !== Math.round(c.fundedAmount * 100) && <QuietSensitive fallback={null}>
      <p className="text-sm text-muted-foreground">{t('quiet.mismatch')} <QuietAmount value={c.fundedAmount - amount} signed /></p>
    </QuietSensitive>}
    <dl className="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2">
      <div><dt>{t('detail.nextAssembly')}</dt><dd>{c.nextAssemblyDate ? formatCivilDate(c.nextAssemblyDate,locale) : t('quiet.notSet')}</dd></div>
      <div><dt>{t('detail.assembliesAttended')}</dt><dd>{numberFmt(c.assembliesAttended,locale)}</dd></div>
      <div><dt>{t('detail.administrator')}</dt><dd className="wrap-anywhere"><QuietSensitive>{c.administrator || '—'}</QuietSensitive></dd></div>
      <div><dt>{t('detail.startDate')}</dt><dd>{dateFmt(c.startDate,locale)}</dd></div>
    </dl>
    {!ready ? installmentLoad === 'loading' ? <p role="status">{t('loadingInstallments')}</p> :
      <div role="alert">{t('errors.loadInstallments')}{!busy && onRetry && <Button variant="link" onClick={onRetry}>{t('actions.retry')}</Button>}</div> : <>
      <SelectedPayment childId={childId} count={c.installmentCount} row={selected} focus={focus} disabled={busy} onPay={event => selected && onPay(selected,event)} />
      <details><summary className="cursor-pointer py-3 font-medium">{t('quiet.agenda')}</summary>
        <div role="group" aria-label={t('detail.installmentFilters.ariaLabel')} className="quiet-actions py-2">
          {(['ALL','PENDING','PAID'] as const).map(tab => <Button key={tab} aria-pressed={filter === tab} variant={filter === tab ? 'secondary' : 'ghost'}
            onClick={() => setFilter(tab)}>{t(`detail.installmentFilters.${tab}`)}</Button>)}
          <Button disabled={!next} variant="outline" onClick={() => {
            if (filter === 'ALL') document.getElementById(`group-entry-${next?.id}`)?.focus();
            else { jump.current = true; setFilter('ALL'); }
          }}>{t('actions.jumpToNextPending')}</Button>
        </div>
        <p className="text-sm text-muted-foreground">{t('detail.paidOf', { paid: paid.length, total: c.installmentCount })}</p>
        {!filtered.length && <p>{t(rows.length ? 'detail.emptyFilteredInstallments' : 'detail.emptyInstallments')}</p>}
        <ul aria-label={t('detail.installmentsAriaLabel')} className="divide-y rounded-xl border bg-card">{filtered.map(row => {
          const days = dueDay(new Date(row.dueDate)) - localDay(new Date());
          const active = c.isActive && ['ACTIVE','CONTEMPLATED'].includes(c.status);
          const status = row.status === 'PAID' ? 'PAID' : active && days < 0 ? 'OVERDUE' : 'PENDING';
          return <li key={row.id} tabIndex={-1} id={`group-entry-${row.id}`} className="quiet-row flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
            <div className="min-w-0 wrap-anywhere"><strong>{t('detail.installmentLabel',{ number: row.number })}</strong>
              <p>{t('detail.dueDate', { date: dateFmt(row.dueDate,locale) })}</p>
              {row.paidDate && <p>{t('detail.paidOn', { date: dateFmt(row.paidDate,locale) })}</p>}
              {row.assemblyDate && <p>{t('payment.assemblyDateLabel')}: {dateFmt(row.assemblyDate,locale)}</p>}
              <QuietSensitive fallback={null}>{row.notes && <p>{row.notes}</p>}{row.assemblyResult && <p>{row.assemblyResult}</p>}</QuietSensitive></div>
            {status === 'PENDING' && active && days === 0 ? t('quiet.today') : <StatusBadge status={status} labels={labels} />}
            <QuietAmount value={row.amount} />
            {status !== 'PAID' && childId == null && <Button variant="outline" disabled={busy} data-quiet-focus={`consortium-pay-${row.id}`}
              aria-label={t('actions.markPaidAriaLabel', { number: row.number })} onClick={event => onPay(row,event)}>{t('actions.markPaid')}</Button>}
          </li>;
        })}</ul>
      </details>
    </>}
  </>;
}
