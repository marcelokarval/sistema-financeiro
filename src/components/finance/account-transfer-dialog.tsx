'use client';

import type { ReactNode } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import { accountAmount } from './quiet-statement';

export interface AccountTransferDraft {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  date: string;
  description: string;
}

export interface TransferAccountOption {
  id: string;
  name: string;
  balance: number;
  color: string;
}

interface AccountTransferDialogProps {
  open: boolean;
  pending: boolean;
  rejected?: boolean;
  insufficient?: boolean;
  recovery?: ReactNode;
  listFeedback?: ReactNode;
  onCreate?: () => void;
  form: AccountTransferDraft;
  accounts: readonly TransferAccountOption[];
  onFieldChange: (field: keyof AccountTransferDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSubmit: () => Promise<void>;
}

function renderTransferAccountSelect({
  id,
  label,
  placeholder,
  locale,
  value,
  excludedAccountId,
  accounts,
  onValueChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  locale: string;
  value: string;
  excludedAccountId: string;
  accounts: readonly TransferAccountOption[];
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {accounts
            .filter((acc) => acc.id !== excludedAccountId)
            .map((acc) => (
              <SelectItem key={acc.id} value={acc.id}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <div
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: acc.color }}
                  />
                  <span>{acc.name}</span>
                  <span className="text-muted-foreground text-xs ml-1 whitespace-nowrap">
                    {currencyFmt(acc.balance, locale)}
                  </span>
                </div>
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Modal dialog for transferring funds between two accounts. */
export function AccountTransferDialog({
  open,
  pending,
  rejected,
  insufficient,
  recovery,
  listFeedback,
  onCreate,
  form,
  accounts,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
}: AccountTransferDialogProps) {
  const locale = useSafeLocale();
  const t = createFallbackTranslator(useSafeTranslations('accounts'), PT_OPERATIONS_MESSAGES.accounts);
  const from = accounts.find(a => a.id === form.fromAccountId);
  const to = accounts.find(a => a.id === form.toAccountId);
  const amount = accountAmount(form.amount, locale);
  const error = insufficient || (from && amount && amount > from.balance) ? t('statement.insufficient')
    : form.amount && !amount ? t('errors.amountPositive') : '';
  const eligible = accounts.length >= 2 || !!form.fromAccountId || !!form.toAccountId;

  return (
    <FinanceFormDialogShell
      open={open}
      pending={pending}
      rejected={rejected}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('transfer.closeLabel')}
      contentClassName="sm:max-w-[33.75rem]"
      title={
        <span className="flex items-center gap-2">
          <ArrowLeftRight aria-hidden="true" className="w-5 h-5" />
          {t('transfer.title')}
        </span>
      }
      description={t('transfer.description')}
      footer={
        <>
          <Button data-dialog-cancel variant="outline" onClick={() => onOpenChange(false)}>
            {t('transfer.cancel')}
          </Button>
          {recovery ?? (!eligible ? <Button disabled={!!listFeedback} onClick={onCreate}>{t('actions.newAccount')}</Button> : <Button
            aria-disabled={pending || !!listFeedback}
            onClick={onSubmit}
            disabled={
              !from || !to || from === to || !amount || !!error || !form.date || pending || !!listFeedback
            }
          >
            {t('transfer.submit')}
          </Button>)}
        </>
      }
    >
      {listFeedback}
      {!eligible ? <p>{t('statement.needTwo')}</p> : <fieldset disabled={!!recovery} className="quiet-filter-fields [&>div]:grid [&>div]:gap-2">
        {renderTransferAccountSelect({
          id: 'transfer-from',
          label: t('transfer.fromLabel'),
          placeholder: t('transfer.selectAccountPlaceholder'),
          locale,
          value: form.fromAccountId,
          excludedAccountId: form.toAccountId,
          accounts,
          onValueChange: (v) => onFieldChange('fromAccountId', v),
        })}
        {renderTransferAccountSelect({
          id: 'transfer-to',
          label: t('transfer.toLabel'),
          placeholder: t('transfer.selectAccountPlaceholder'),
          locale,
          value: form.toAccountId,
          excludedAccountId: form.fromAccountId,
          accounts,
          onValueChange: (v) => onFieldChange('toAccountId', v),
        })}
        <div className="col-span-full">
          <Label htmlFor="transfer-amount">{t('transfer.amountLabel')}</Label>
          <Input
            id="transfer-amount"
            inputMode="decimal"
            aria-invalid={!!error}
            aria-describedby={error ? 'transfer-error' : undefined}
            value={form.amount}
            onChange={(e) => onFieldChange('amount', e.target.value)}
            placeholder={t('transfer.amountPlaceholder')}
          />
          {error && <p id="transfer-error" className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <div>
          <Label htmlFor="transfer-date">{t('transfer.dateLabel')}</Label>
          <Input
            id="transfer-date"
            type="date"
            value={form.date}
            onChange={(e) => onFieldChange('date', e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="transfer-description">{t('transfer.descriptionLabel')}</Label>
          <Input
            id="transfer-description"
            value={form.description}
            onChange={(e) => onFieldChange('description', e.target.value)}
            placeholder={t('transfer.descriptionPlaceholder')}
          />
        </div>
        {from && to && from !== to && !!amount && !error && <div aria-live="polite" className="col-span-full text-sm">
          <dl className="divide-y border-t">
            {[from, to].map(a => <div key={a.id} className="flex flex-wrap justify-between gap-2 py-3">
              <dt className="text-muted-foreground">{a.name}</dt>
              <dd className="flex flex-wrap gap-1 font-mono tabular-nums">
                <span className="whitespace-nowrap">{currencyFmt(a.balance, locale)}</span> →
                <span className="whitespace-nowrap">{currencyFmt(a.balance + (a === from ? -amount : amount), locale)}</span>
              </dd>
            </div>)}
          </dl>
          <p className="text-xs text-muted-foreground">{t('statement.estimate')}</p>
        </div>}
        <p className="col-span-full rounded-lg bg-muted p-3 text-sm">{t('statement.local')}</p>
      </fieldset>}
    </FinanceFormDialogShell>
  );
}
