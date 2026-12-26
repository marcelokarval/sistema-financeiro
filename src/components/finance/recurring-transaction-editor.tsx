'use client';

import { useId, type ReactNode } from 'react';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt, dateFmt } from '@/lib/helpers';
import { parseQuietAmount } from '@/lib/quiet-format';
import { cn } from '@/lib/utils';
import { RECURRING_FREQUENCY_KEYS, RECURRING_TYPE_KEYS } from './portfolio-i18n';

const focusClass =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ds-focus)] motion-reduce:transition-none';

export interface RecurringTransactionDraft {
  description: string;
  amount: string;
  type: string;
  frequency: string;
  nextDate: string;
  categoryId: string;
  accountId: string;
  cardId: string;
}

export interface RecurringCategoryOption {
  id: string;
  name: string;
  type: string;
}

export interface RecurringAccountOption {
  id: string;
  name: string;
}

export interface RecurringCardOption {
  id: string;
  name: string;
  lastFourDigits: string;
}

export interface RecurringTransactionEditorProps {
  validation?: boolean;
  blocked?: boolean;
  rejected?: boolean;
  feedback?: ReactNode;
  mode: 'create' | 'edit';
  open: boolean;
  submitting: boolean;
  form: RecurringTransactionDraft;
  categories: readonly RecurringCategoryOption[];
  accounts: readonly RecurringAccountOption[];
  cards: readonly RecurringCardOption[];
  onFieldChange: (field: keyof RecurringTransactionDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSave: () => Promise<void> | void;
}

/** Form dialog for creating or editing a recurring transaction. */
export function RecurringTransactionEditor({
  mode,
  open,
  submitting,
  form,
  categories,
  accounts,
  cards,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onSave,
  validation, blocked, rejected, feedback,
}: RecurringTransactionEditorProps) {
  const t = useSafeTranslations('recurring');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const amount = parseQuietAmount(form.amount, locale);
  const optional = (key: 'accountId' | 'categoryId' | 'cardId') => ({
    value: form[key] || '__none__',
    onValueChange: (value: string) => onFieldChange(key, value === '__none__' ? '' : value),
  });
  const formId = useId();
  const isEditing = mode === 'edit';

  return (
    <FinanceFormDialogShell
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      pending={submitting}
      rejected={rejected}
      contentClassName="sm:max-w-2xl motion-reduce:animate-none"
      title={
        isEditing
          ? t('editor.editTitle')
          : t('editor.createTitle')
      }
      description={
        isEditing
          ? t('editor.editDescription')
          : t('editor.createDescription')
      }
      footer={
        <>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              className={focusClass}
            >
              {t('editor.cancel')}
            </Button>
          </DialogClose>
          <Button
            type="button"
            onClick={onSave}
            disabled={submitting || blocked}
            className={focusClass}
          >
            {submitting ? t('editor.saving') : isEditing ? t('editor.save') : t('editor.create')}
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 [&>div]:min-w-0 [&_label]:mb-2">
        {validation && <p id={`${formId}-error`} role="alert" className="text-sm text-destructive sm:col-span-2">{t('errors.validation')}</p>}
        {feedback}
        <div>
          <Label htmlFor={`${formId}-type`}>{t('editor.typeLabel')}</Label>
          <Select
            value={form.type}
            onValueChange={(v) => onFieldChange('type', v)}
          >
            <SelectTrigger id={`${formId}-type`} className={cn('w-full', focusClass)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RECURRING_TYPE_KEYS.map((key) => (
                <SelectItem key={key} value={key}>{t(`types.${key}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${formId}-description`}>{t('editor.descriptionLabel')}</Label>
          <Input
            id={`${formId}-description`}
            aria-invalid={validation && !form.description.trim()}
            aria-describedby={validation ? `${formId}-error` : undefined}
            value={form.description}
            onChange={(e) => onFieldChange('description', e.target.value)}
            placeholder={t('editor.descriptionPlaceholder')}
          />
        </div>
        <div>
          <Label htmlFor={`${formId}-amount`}>{t('editor.amountLabel')}</Label>
          <Input
            id={`${formId}-amount`}
            inputMode="decimal"
            aria-invalid={validation && !amount}
            aria-describedby={validation ? `${formId}-error` : undefined}
            value={form.amount}
            onChange={(e) => onFieldChange('amount', e.target.value)}
            placeholder={t('editor.amountPlaceholder')}
          />
        </div>
        <div>
          <Label htmlFor={`${formId}-frequency`}>{t('editor.frequencyLabel')}</Label>
          <Select
            value={form.frequency}
            onValueChange={(v) => onFieldChange('frequency', v)}
          >
            <SelectTrigger id={`${formId}-frequency`} className={cn('w-full', focusClass)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RECURRING_FREQUENCY_KEYS.map((key) => (
                <SelectItem key={key} value={key}>{t(`frequencies.${key}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${formId}-next-date`}>{t('editor.nextDateLabel')}</Label>
          <Input
            id={`${formId}-next-date`}
            type="date"
            aria-invalid={validation && !form.nextDate}
            aria-describedby={validation ? `${formId}-error` : undefined}
            value={form.nextDate}
            onChange={(e) => onFieldChange('nextDate', e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor={`${formId}-category`}>{t('editor.categoryLabel')}</Label>
          <Select {...optional('categoryId')}>
            <SelectTrigger id={`${formId}-category`} className={cn('w-full', focusClass)}>
              <SelectValue placeholder={t('editor.selectPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{shared('noneOption')}</SelectItem>
              {categories
                .filter((c) => c.type === form.type)
                .map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${formId}-account`}>{t('editor.accountLabel')}</Label>
          <Select {...optional('accountId')}>
            <SelectTrigger id={`${formId}-account`} className={cn('w-full', focusClass)}>
              <SelectValue placeholder={t('editor.selectPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{shared('noneOption')}</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${formId}-card`}>{t('editor.cardLabel')}</Label>
          <Select {...optional('cardId')}>
            <SelectTrigger id={`${formId}-card`} className={cn('w-full', focusClass)}>
              <SelectValue placeholder={t('editor.selectPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{shared('noneOption')}</SelectItem>
              {cards.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} ****{c.lastFourDigits}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 rounded-lg border bg-card p-3 text-sm sm:col-span-2">
          <div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{t(`types.${form.type === 'INCOME' ? 'INCOME' : 'EXPENSE'}`)} · {dateFmt(form.nextDate, locale)}</span>
            <span className="quiet-amount">{amount ? currencyFmt(amount, locale) : '—'}</span></div>
          <p className="text-muted-foreground">{t('editor.effect')}</p>
        </div>
      </div>
    </FinanceFormDialogShell>
  );
}

export function RecurringRemoval({ open, record, pending, rejected, feedback, onOpenChange, onCloseAutoFocus, onConfirm }: {
  open: boolean; record?: string; pending?: boolean; rejected?: boolean; feedback?: ReactNode;
  onOpenChange: (open: boolean) => void; onCloseAutoFocus: (event: Event) => void; onConfirm: () => void;
}) {
  const t = useSafeTranslations('recurring');
  return <FinanceConfirmationDialogShell open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus}
    pending={pending} rejected={rejected} title={t('delete.title')}
    description={<><strong className="block wrap-anywhere text-foreground">{record}</strong>{t('delete.description')}</>}
    footer={<>
      <AlertDialogCancel>{t('delete.cancel')}</AlertDialogCancel>
      {feedback ?? <AlertDialogAction disabled={pending} onClick={event => { event.preventDefault(); return onConfirm(); }}
        className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline">{t('delete.confirm')}</AlertDialogAction>}
    </>} />;
}
