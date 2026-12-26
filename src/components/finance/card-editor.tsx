'use client';

import type { ReactNode } from 'react';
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
import { useSafeTranslations } from '@/i18n/provider';
import { parseQuietAmount } from '@/lib/quiet-format';
import {
  CARD_BRAND_KEYS,
  CARD_COLORS,
  CARD_TYPE_KEYS,
  createFallbackTranslator,
  PT_OPERATIONS_MESSAGES,
} from './operations-i18n';

export interface CardFormDraft {
  name: string;
  type: string;
  brand: string;
  lastFourDigits: string;
  creditLimit: string;
  currentBalance?: string;
  closingDay: string;
  dueDay: string;
  color: string;
  flag: string;
}

export const emptyCardForm: CardFormDraft = {
  name: '',
  type: 'CREDIT',
  brand: 'VISA',
  lastFourDigits: '',
  creditLimit: '0',
  currentBalance: '0',
  closingDay: '1',
  dueDay: '10',
  color: CARD_COLORS[0].value,
  flag: '',
};

export interface CardSubmissionPayload {
  name: string;
  type: string;
  brand: string;
  lastFourDigits: string;
  creditLimit?: number;
  currentBalance?: number;
  closingDay?: number;
  dueDay?: number;
  color: string;
  flag: string;
}

/** Validates card draft fields and returns a normalized API payload or localized error key message. */
export function validateCardDraft(
  form: CardFormDraft,
  t: (key: string) => string,
  locale = 'pt',
  initial?: CardFormDraft,
): { ok: true; payload: CardSubmissionPayload } | { ok: false; error: string; field: string } {
  const name = form.name.trim();
  if (!name) return { ok: false, field: 'name', error: t('errors.nameRequired') };
  const lastFourDigits = form.lastFourDigits.trim();
  if (!/^\d{4}$/.test(lastFourDigits)) return { ok: false, field: 'digits', error: t('errors.lastFourInvalid') };
  const { type, brand, color, flag } = form;
  const base = { name, type, brand, color, flag, lastFourDigits };

  if (form.type === 'CREDIT') {
    // Não reinterpretar o Float lido como uma nova entrada em centavos no PUT nominal.
    const creditLimit = initial?.creditLimit === form.creditLimit ? undefined : parseQuietAmount(form.creditLimit, locale);
    if (creditLimit === null) return { ok: false, field: 'limit', error: t('errors.invalidLimit') };
    const balance = initial?.currentBalance === form.currentBalance ? undefined : form.currentBalance?.trim();
    const absolute = balance ? parseQuietAmount(balance.replace(/^-/, ''), locale) : 0;
    if (absolute === null) return { ok: false, field: 'balance', error: t('errors.invalidBalance') };
    const currentBalance = balance?.startsWith('-') ? -absolute : absolute;
    const closingRaw = form.closingDay.trim();
    const closingDay = closingRaw === '' ? NaN : Number(closingRaw);
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
      return { ok: false, field: 'close-day', error: t('errors.invalidClosingDay') };
    }
    const dueRaw = form.dueDay.trim();
    const dueDay = dueRaw === '' ? NaN : Number(dueRaw);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      return { ok: false, field: 'due-day', error: t('errors.invalidDueDay') };
    }
    return {
      ok: true,
      payload: { ...base, ...(creditLimit !== undefined && { creditLimit }), ...(balance && { currentBalance }), closingDay, dueDay },
    };
  }

  return { ok: true, payload: base };
}

export interface CardEditorProps {
  mode: 'create' | 'edit';
  open: boolean;
  pending: boolean;
  blocked?: boolean;
  rejected?: boolean;
  feedback?: ReactNode;
  invalid?: { field: string; error: string } | null;
  form: CardFormDraft;
  onFieldChange: (field: keyof CardFormDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSubmit: () => void | Promise<void>;
}

/** Modal form dialog for creating or editing a payment card. */
export function CardEditor({
  mode,
  open,
  pending,
  blocked = pending, rejected, feedback, invalid,
  form,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
}: CardEditorProps) {
  const t = createFallbackTranslator(useSafeTranslations('cards'), PT_OPERATIONS_MESSAGES.cards);
  const isEditing = mode === 'edit';
  const errorProps = (field: string) => invalid?.field === field
    ? { 'aria-invalid': true, 'aria-describedby': 'card-error' } as const : {};

  return (
    <FinanceFormDialogShell
      open={open}
      pending={pending} rejected={rejected}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      title={isEditing ? t('editor.editTitle') : t('editor.createTitle')}
      description={isEditing ? t('editor.editDescription') : t('editor.createDescription')}
      footer={
        <>
          {feedback}
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t('editor.cancel')}
          </Button>
          <Button aria-disabled={blocked} disabled={blocked} onClick={onSubmit}>
            {isEditing ? t('editor.update') : t('editor.add')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 [&_label]:mb-2 [&_[data-slot=select-trigger]]:w-full">
        <div>
          <Label htmlFor="card-name">{t('editor.nameLabel')}</Label>
          <Input
            id="card-name"
            {...errorProps('name')}
            value={form.name}
            onChange={(e) => onFieldChange('name', e.target.value)}
            placeholder={t('editor.namePlaceholder')}
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="card-type">{t('editor.typeLabel')}</Label>
            <Select value={form.type} onValueChange={(v) => onFieldChange('type', v)}>
              <SelectTrigger id="card-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CARD_TYPE_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>{t(`types.${key}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="card-brand">{t('editor.brandLabel')}</Label>
            <Select value={form.brand} onValueChange={(v) => onFieldChange('brand', v)}>
              <SelectTrigger id="card-brand">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CARD_BRAND_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>{t(`brands.${key}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="card-digits">{t('editor.digitsLabel')}</Label>
            <Input
              id="card-digits"
              inputMode="numeric" {...errorProps('digits')}
              value={form.lastFourDigits}
              onChange={(e) => onFieldChange('lastFourDigits', e.target.value.slice(0, 4))}
              placeholder={t('editor.digitsPlaceholder')}
              maxLength={4}
            />
          </div>
          <div>
            <Label htmlFor="card-flag">{t('editor.flagLabel')}</Label>
            <Input
              id="card-flag"
              value={form.flag}
              onChange={(e) => onFieldChange('flag', e.target.value)}
              placeholder={t('editor.flagPlaceholder')}
            />
          </div>
        </div>
        {form.type === 'CREDIT' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
              <Label htmlFor="card-limit">{t('editor.limitLabel')}</Label>
              <Input
                id="card-limit"
                inputMode="decimal" {...errorProps('limit')}
                value={form.creditLimit}
                onChange={(e) => onFieldChange('creditLimit', e.target.value)}
              />
              </div>
              <div>
                <Label htmlFor="card-balance">{t('editor.balance')}</Label>
                <Input id="card-balance" inputMode="decimal" value={form.currentBalance ?? '0'} {...errorProps('balance')}
                  onChange={e => onFieldChange('currentBalance', e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="card-close-day">{t('editor.closingDayLabel')}</Label>
                <Input
                  id="card-close-day"
                  {...errorProps('close-day')}
                  type="number"
                  min="1"
                  max="31"
                  value={form.closingDay}
                  onChange={(e) => onFieldChange('closingDay', e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="card-due-day">{t('editor.dueDayLabel')}</Label>
                <Input
                  id="card-due-day"
                  {...errorProps('due-day')}
                  type="number"
                  min="1"
                  max="31"
                  value={form.dueDay}
                  onChange={(e) => onFieldChange('dueDay', e.target.value)}
                />
              </div>
            </div>
          </>
        )}
        <div>
          <p id="card-color" className="text-sm font-medium">
            {t('editor.colorLabel')}
          </p>
          <div role="group" aria-labelledby="card-color" className="mt-2 flex flex-wrap gap-2">
            {CARD_COLORS.map(({ value, key }) => (
              <button
                key={value}
                type="button"
                aria-label={t(`editor.colors.${key}`)}
                aria-pressed={form.color === value}
                className="size-11 rounded-full border border-border aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-foreground focus-visible:outline-ring"
                style={{ backgroundColor: value }}
                onClick={() => onFieldChange('color', value)}
              />
            ))}
          </div>
        </div>
        <p className="rounded-lg bg-muted p-3 text-sm">{t(form.type === 'DEBIT' ? 'editor.debit' : 'editor.credit')}</p>
        {invalid && <p role="alert" id="card-error" className="text-sm text-destructive">{invalid.error}</p>}
      </div>
    </FinanceFormDialogShell>
  );
}
