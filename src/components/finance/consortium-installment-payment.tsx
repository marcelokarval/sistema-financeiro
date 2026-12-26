'use client';

import { useCallback, useRef, useState, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { createQuietAction, QuietFeedback, type QuietAction, type QuietSubmission } from '@/components/shared/quiet-feedback';
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt } from '@/lib/helpers';
import { todayCivil, validDay } from '@/lib/installment-selection';
import { dueDay, localDay } from '@/lib/quiet-due';
import type { ConsortiumInstallment } from '@/lib/consortium-selection';

export function locked(action?: QuietAction) {
  return !!action && ['pending', 'uncertain', 'checking', 'refreshing', 'readback'].includes(action.status);
}

/** A carteira pertence à operação; o detalhe pertence à abertura. Guardar só a
 * identidade a comprovar, nunca a promessa de uma abertura que pode ser cancelada. */
export function usePaymentProof(parent: string | undefined, rows: readonly { id: string; status: string }[] | undefined,
  loading: boolean, list: { error: boolean; reading: boolean; read: () => Promise<boolean> },
  refresh: () => Promise<boolean> | undefined, action?: QuietAction) {
  const [expected, setExpected] = useState(new Map<string, string>());
  const child = parent && expected.get(parent);
  const verified = !!child && rows?.some(row => row.id === child && row.status === 'PAID');
  const waiting = loading || list.reading;
  const blocked = !!child && (waiting || list.error || !verified);
  if (parent && child && !blocked && !locked(action)) {
    const next = new Map(expected); next.delete(parent); setExpected(next);
  }
  const confirm = (id: string, installmentId: string) => setExpected(previous => new Map(previous).set(id, installmentId));
  const feedback = blocked && !locked(action) && <QuietFeedback status={waiting ? 'refreshing' : 'readback'}
    onReadback={() => Promise.all([list.read(), refresh()])} />;
  return { confirm, blocked, feedback };
}

export function useDetailFeedback(refreshing?: boolean, retryDetail?: () => void, action?: QuietAction) {
  const t = useSafeTranslations('installments');
  // Uma gravação incerta ou já confirmada tem sua própria conferência em QuietFeedback.
  if (!refreshing || locked(action)) return null;
  if (!retryDetail) return <p role="status" className="text-sm text-muted-foreground">{t('quiet.checkingDetail')}</p>;
  return <div role="alert" className="quiet-feedback text-sm text-destructive">
    <p>{t('quiet.retryDetail')}</p>
    <Button type="button" variant="link" onClick={retryDetail}>{t('actions.retry')}</Button>
  </div>;
}

/** Uma trava por pai; o estado de conferência sobrevive ao fechamento do portal. */
export function useObligationWrites() {
  const shared = useSafeTranslations('shared');
  const locks = useRef(new Map<string | symbol, QuietAction['status']>());
  const retries = useRef(new Map<string | symbol, QuietAction['onReadback']>());
  const [actions, setActions] = useState(new Map<string | symbol, QuietAction>());
  async function send(key: string | symbol, op: QuietSubmission, failure: string) {
    if (locks.current.has(key) || !op.isCurrent()) return;
    const store = createQuietAction();
    store.subscribe(action => {
      if (action.status === 'readback') retries.current.set(key, action.onReadback);
      else retries.current.delete(key);
      if (locked(action)) locks.current.set(key, action.status);
      else locks.current.delete(key);
      setActions(previous => {
        const next = new Map(previous);
        if (locked(action) || action.status === 'rejected') next.set(key, action);
        else next.delete(key);
        return next;
      });
    });
    await store.getState().submit(op);
    const status = store.getState().status;
    if (op.isCurrent() && (status === 'rejected' || status === 'uncertain')) toast.error(status === 'uncertain' ? shared('feedback.uncertain') : failure);
    return status;
  }
  function feedback(except?: string | symbol, lastReading = false) {
    return Array.from(actions, ([key, action], i) => key !== except && locked(action)
      ? <QuietFeedback key={i} status={action.status} onReadback={action.onReadback} lastReading={lastReading} /> : null);
  }
  const retryReads = useCallback(() => {
    for (const retry of retries.current.values()) void retry();
  }, []);
  const recovering = Array.from(actions.values()).some(action => action.status === 'readback' || action.status === 'refreshing');
  const pending = useCallback((key: string | symbol) => locks.current.get(key) === 'pending', []);
  return { actions, send, feedback, retryReads, recovering, busy: (key: string | symbol) => locks.current.has(key), pending };
}

type PaymentRow = Pick<ConsortiumInstallment, 'id' | 'number' | 'amount' | 'dueDate' | 'status'>;

export function samePayment(before: PaymentRow, after?: PaymentRow) {
  return after && after.id === before.id && after.number === before.number && after.amount === before.amount
    && after.dueDate === before.dueDate && after.status !== 'PAID';
}

export function paymentDraft(): ConsortiumInstallmentPaymentDraft {
  return { paidDate: todayCivil(), notes: '', assemblyDate: '', assemblyResult: '' };
}

export function validPayment(form: ConsortiumInstallmentPaymentDraft) {
  return validDay(form.paidDate) && form.paidDate <= todayCivil() && (!form.assemblyDate || validDay(form.assemblyDate));
}

export function writeObligation(url: string, method: 'POST' | 'PUT' | 'DELETE', data: object) {
  return fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}

export function SelectedPayment({ childId, row, count, onPay, disabled, focus }: {
  childId?: string; row?: { id: string; number: number; amount: number; dueDate: string; status: string };
  count: number; disabled?: boolean; onPay: (event: MouseEvent<HTMLButtonElement>) => void;
  focus?: (node: HTMLElement | null) => void;
}) {
  const t = useSafeTranslations('installments');
  const locale = useSafeLocale();
  return <section tabIndex={-1} ref={focus} data-quiet-focus={`due-${childId ?? row?.id ?? 'empty'}`}
    aria-labelledby="selected-payment" className="quiet-panel space-y-2 rounded-xl border bg-card p-4">
    <h2 id="selected-payment" className="font-semibold">{t(childId != null ? 'quiet.selected' : 'quiet.next')}</h2>
    {row ? <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div><strong>{t('entries.label', { number: row.number, total: count })}</strong>
        <p>{t('entries.dueDate', { date: dateFmt(row.dueDate, locale) })}</p>
        {row.status !== 'PAID' && dueDay(new Date(row.dueDate)) === localDay(new Date()) && <span>{t('quiet.today')}</span>}</div>
      <QuietAmount value={row.amount} />
      {row.status === 'PAID' ? t('installmentStatus.PAID') : <Button disabled={disabled} data-quiet-focus={`register-${row.id}`}
        onClick={onPay}>{t('quiet.register')}</Button>}
    </div> : <p role="status">{t(childId != null ? 'quiet.missing' : 'quiet.noNext')}</p>}
  </section>;
}

export interface ConsortiumInstallmentPaymentDraft {
  paidDate: string;
  notes: string;
  assemblyDate: string;
  assemblyResult: string;
}

interface ConsortiumInstallmentPaymentProps {
  open: boolean;
  installment: (Pick<ConsortiumInstallment, 'number' | 'amount'> & { dueDate?: string }) | null;
  parent?: string;
  plan?: boolean;
  action?: QuietAction;
  listFeedback?: React.ReactNode;
  refreshing?: boolean;
  retryDetail?: () => void;
  form: ConsortiumInstallmentPaymentDraft;
  submitting: boolean;
  onFieldChange: (field: keyof ConsortiumInstallmentPaymentDraft, value: string) => void;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
  onCloseAutoFocus: (event: Event) => void;
}

/** Modal dialog for confirming payment of a consortium installment. */
export function ConsortiumInstallmentPayment({
  open,
  installment,
  parent,
  plan,
  action,
  listFeedback,
  refreshing,
  retryDetail,
  form,
  submitting,
  onFieldChange,
  onCancel,
  onConfirm,
  onCloseAutoFocus,
}: ConsortiumInstallmentPaymentProps) {
  const t = useSafeTranslations('consortiums');
  const locale = useSafeLocale();
  const quiet = useSafeTranslations('installments');
  const invalid = !validPayment(form);
  const detailFeedback = useDetailFeedback(refreshing, retryDetail, action);

  return (
    <FinanceFormDialogShell
      open={open}
      pending={submitting}
      rejected={action?.status === 'rejected'}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('payment.closeLabel')}
      contentClassName="max-h-[85dvh]"
      title={quiet('quiet.register')}
      description={
        installment
          ? t('payment.description', { number: installment.number, amount: currencyFmt(installment.amount, locale) })
          : undefined
      }
      footer={
        <>
          <Button data-dialog-cancel variant="outline" onClick={onCancel}>
            {t('payment.cancel')}
          </Button>
          <Button onClick={onConfirm} disabled={refreshing || submitting || locked(action) || invalid || !!listFeedback}>
            {t('payment.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {listFeedback || detailFeedback}
        <strong className="block wrap-anywhere">{parent}</strong>
        {installment?.dueDate && <p>{t('detail.dueDate', { date: dateFmt(installment.dueDate, locale) })}</p>}
        <p className="rounded-lg bg-muted p-3 text-sm">{plan ? quiet('quiet.effect') : t('quiet.effect')}</p>
        {action && action.status !== 'pending' && <QuietFeedback {...action} />}
        <div>
          <Label htmlFor="consortium-paid-date">{t('payment.paidDateLabel')}</Label>
          <Input
            id="consortium-paid-date"
            type="date"
            required max={todayCivil()} aria-invalid={invalid} aria-describedby={invalid ? 'payment-error' : undefined}
            value={form.paidDate}
            onChange={(e) => onFieldChange('paidDate', e.target.value)}
          />
          {invalid && <p role="alert" id="payment-error" className="text-sm text-destructive">{quiet('quiet.invalidDate')}</p>}
        </div>
        {!plan && <>
        <div>
          <Label htmlFor="consortium-payment-notes">{t('payment.notesLabel')}</Label>
          <Input
            id="consortium-payment-notes"
            value={form.notes}
            onChange={(e) => onFieldChange('notes', e.target.value)}
            placeholder={t('payment.notesPlaceholder')}
          />
        </div>
        <Separator />
        <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {t('payment.assemblySection')}
        </div>
        <div>
          <Label htmlFor="consortium-assembly-date">{t('payment.assemblyDateLabel')}</Label>
          <Input
            id="consortium-assembly-date"
            type="date"
            value={form.assemblyDate}
            onChange={(e) => onFieldChange('assemblyDate', e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="consortium-assembly-result">{t('payment.assemblyResultLabel')}</Label>
          <Input
            id="consortium-assembly-result"
            value={form.assemblyResult}
            onChange={(e) => onFieldChange('assemblyResult', e.target.value)}
            placeholder={t('payment.assemblyResultPlaceholder')}
          />
        </div>
        </>}
      </div>
    </FinanceFormDialogShell>
  );
}
