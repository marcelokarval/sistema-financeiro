'use client';

import { useRef, type ReactNode } from 'react';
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
import { QuietFeedback, type QuietStatus } from '@/components/shared/quiet-feedback';
import { useSafeLocale, useSafeTranslations } from '@/i18n/provider';
import { currencyFmt } from '@/lib/helpers';
import { parseQuietAmount } from '@/lib/quiet-format';
import { MONTH_NUMBER_KEYS } from './analytics-i18n';

export interface MonthlyBudgetDraft {
  categoryId: string;
  amount: string;
  month: string;
  year: string;
}

export interface MonthlyBudgetCategoryOption {
  id: string;
  name: string;
  color: string;
  icon: string;
}

export type BudgetDestinationStatus = Extract<QuietStatus, 'pending' | 'uncertain' | 'checking' | 'refreshing' | 'readback'>;

export interface MonthlyBudgetEditorProps {
  mode: 'create' | 'edit';
  open: boolean;
  submitting: boolean;
  status?: QuietStatus;
  detail?: ReactNode;
  loadingCategories?: boolean;
  onReadback?: () => void;
  categoryError?: boolean;
  retryCategories?: () => void;
  destinationDeletion?: { status: BudgetDestinationStatus; recover: (beforeRead: () => void) => Promise<void> | void };
  fieldId: string;
  form: MonthlyBudgetDraft;
  categories: readonly MonthlyBudgetCategoryOption[];
  years: readonly string[];
  onFieldChange: (field: keyof MonthlyBudgetDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onSubmit: () => Promise<void> | void;
}

const defaultCloseAutoFocus = () => {};

/** Form dialog for creating or editing a monthly category budget limit. */
export function MonthlyBudgetEditor({
  mode,
  open,
  submitting,
  status = 'idle',
  detail,
  loadingCategories,
  onReadback,
  categoryError,
  retryCategories,
  destinationDeletion,
  fieldId,
  form,
  categories,
  years,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus = defaultCloseAutoFocus,
  onSubmit,
}: MonthlyBudgetEditorProps) {
  const t = useSafeTranslations('goals');
  const shared = useSafeTranslations('shared');
  const locale = useSafeLocale();
  const monthTrigger = useRef<HTMLButtonElement>(null);
  const isEditing = mode === 'edit';
  const amount = parseQuietAmount(form.amount, locale);
  const invalid = amount == null || amount <= 0;
  const locked = submitting || status === 'uncertain' || status === 'checking' || status === 'checked';
  const blockedDestination = isEditing ? undefined : destinationDeletion;
  const destinationNoticeId = `${fieldId}-destination-deletion`;
  const monthKey = MONTH_NUMBER_KEYS.find(month => month === form.month);
  const destinationMonth = monthKey ? t(`months.${monthKey}`) : form.month;

  return (
    <FinanceFormDialogShell
      open={open}
      pending={submitting}
      rejected={status === 'rejected'}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('monthlyBudget.editor.closeLabel')}
      contentClassName="sm:max-w-[420px]"
      title={isEditing ? t('monthlyBudget.editor.editTitle') : t('monthlyBudget.editor.createTitle')}
      description={t(isEditing ? 'monthlyBudget.editor.editDescription' : 'monthlyBudget.editor.description')}
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            {t('monthlyBudget.editor.cancel')}
          </Button>
          <Button
            onClick={onSubmit}
            disabled={locked || !!blockedDestination || !form.categoryId || invalid || (!isEditing && !!categoryError)}
            aria-describedby={blockedDestination && !locked ? destinationNoticeId : undefined}
          >
            {submitting
              ? t('monthlyBudget.editor.saving')
              : isEditing
                ? t('monthlyBudget.editor.update')
                : t('monthlyBudget.editor.create')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 py-2">
        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-category`}>{t('monthlyBudget.editor.category')}</Label>
          <Select
            disabled={isEditing || locked || categoryError}
            value={form.categoryId}
            onValueChange={(value) => onFieldChange('categoryId', value)}
          >
            <SelectTrigger id={`${fieldId}-category`} className="w-full">
              <SelectValue placeholder={t('monthlyBudget.editor.categoryPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  <span className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!isEditing && categoryError && <p role="alert" className="text-sm text-destructive">{t('monthlyBudget.editor.categoryError')} <Button variant="link" onClick={retryCategories}>{t('common.retry')}</Button></p>}
          {!isEditing && !categoryError && !categories.length && <p role="status" className="text-sm text-muted-foreground">{t(loadingCategories ? 'monthlyBudget.editor.loadingCategories' : 'monthlyBudget.editor.noCategories')}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-amount`}>{t('monthlyBudget.editor.limitAmount')}</Label>
          <Input
            id={`${fieldId}-amount`}
            inputMode="decimal"
            disabled={locked}
            aria-invalid={!!form.amount && invalid}
            aria-describedby={`${fieldId}-preview`}
            placeholder={t('monthlyBudget.editor.amountPlaceholder')}
            value={form.amount}
            onChange={(e) => onFieldChange('amount', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-month`}>{t('monthlyBudget.editor.month')}</Label>
            <Select
              disabled={isEditing || locked}
              value={form.month}
              onValueChange={(value) => onFieldChange('month', value)}
            >
              <SelectTrigger id={`${fieldId}-month`} className="w-full" ref={monthTrigger}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NUMBER_KEYS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {t(`months.${m}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-year`}>{t('monthlyBudget.editor.year')}</Label>
            <Select
              disabled={isEditing || locked}
              value={form.year}
              onValueChange={(value) => onFieldChange('year', value)}
            >
              <SelectTrigger id={`${fieldId}-year`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {blockedDestination && !locked && <div className="space-y-1 text-sm">
          <p id={destinationNoticeId} role="status" aria-atomic="true">
            {t(`monthlyBudget.editor.destinationDeletion.${blockedDestination.status}`, { month: destinationMonth, year: form.year })}
          </p>
          {(blockedDestination.status === 'uncertain' || blockedDestination.status === 'readback') &&
            <Button type="button" variant="link" onClick={event => blockedDestination.recover(() => {
              // O controle de recuperação some durante o GET. A escolha do período continua disponível.
              if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) monthTrigger.current?.focus();
            })}>{shared(blockedDestination.status === 'uncertain' ? 'feedback.check' : 'feedback.refresh')}</Button>}
        </div>}
        <p id={`${fieldId}-preview`} aria-live="polite" className="text-sm text-muted-foreground">
          {invalid ? form.amount && t('monthlyBudget.toasts.invalidFields') : t('monthlyBudget.editor.preview', { amount: currencyFmt(amount, locale) })}
        </p>
        {status !== 'rejected' && !submitting && <QuietFeedback status={status} detail={detail} onReadback={onReadback} />}
      </div>
    </FinanceFormDialogShell>
  );
}
