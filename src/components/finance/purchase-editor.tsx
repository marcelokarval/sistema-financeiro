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
import { QuietAmount } from '@/components/shared/quiet-layout';
import { useSafeTranslations } from '@/i18n/provider';
import { cn } from '@/lib/utils';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import { PurchaseItemsEditor, type ItemError, type PurchaseItemDraft } from './purchase-items-editor';

const focusStyle = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export interface PurchaseFormDraft {
  merchant: string;
  cardId: string;
  categoryId: string;
  date: string;
  notes: string;
}

export interface PurchaseCardOption {
  id: string;
  name: string;
  lastFourDigits: string;
}

export interface PurchaseCategoryOption {
  id: string;
  name: string;
  type?: string;
}

export interface PurchaseEditorProps {
  mode: 'create' | 'edit';
  open: boolean;
  form: PurchaseFormDraft;
  items: readonly PurchaseItemDraft[];
  cards: readonly PurchaseCardOption[];
  categories: readonly PurchaseCategoryOption[];
  totalAmount: number;
  errors?: ItemError[];
  inputLocale?: string;
  invalid?: string;
  pending?: boolean;
  rejected?: boolean;
  blocked?: boolean;
  feedback?: ReactNode;
  onFieldChange: (field: keyof PurchaseFormDraft, value: string) => void;
  onItemChange: (index: number, field: keyof PurchaseItemDraft, value: string | number) => void;
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onCancel: () => void;
  onSubmit: () => void | Promise<void>;
}

/** Modal form dialog for creating or editing a detailed purchase with items. */
export function PurchaseEditor({
  mode,
  open,
  form,
  items,
  cards,
  categories,
  totalAmount,
  errors, inputLocale, invalid, pending, rejected, blocked, feedback,
  onFieldChange,
  onItemChange,
  onAddItem,
  onRemoveItem,
  onOpenChange,
  onCloseAutoFocus,
  onCancel,
  onSubmit,
}: PurchaseEditorProps) {
  const shared = useSafeTranslations('shared');
  const t = createFallbackTranslator(useSafeTranslations('purchases'), PT_OPERATIONS_MESSAGES.purchases);
  const isEditing = mode === 'edit';

  return (
    <FinanceFormDialogShell
      open={open}
      pending={pending} rejected={rejected}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      contentClassName="sm:max-w-[44.375rem]"
      title={isEditing ? t('editor.editTitle') : t('editor.createTitle')}
      description={<span className="sr-only">{t('editor.description')}</span>}
      footer={
        <>
          <div role="status" className="mr-auto flex flex-wrap items-center justify-between gap-x-3 text-sm max-sm:w-full">
            <span>{t('records.total')}</span><QuietAmount value={totalAmount} className="text-base font-semibold" />
          </div>
            <Button variant="ghost" disabled={pending} className={focusStyle} onClick={onCancel}>
              {t('editor.cancel')}
            </Button>
            <Button className={focusStyle} disabled={blocked} onClick={onSubmit}>
              {isEditing ? t('editor.update') : t('editor.register')}
            </Button>
        </>
      }
    >
      <div className="min-w-0">
        <div className="space-y-4 [&_label]:mb-2 [&_label]:text-xs [&_input]:h-11 [&_[data-slot=select-trigger]]:h-11">
          {feedback}
          <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="purchase-merchant">{t('editor.merchantLabel')}</Label>
            <Input
              className={focusStyle}
              id="purchase-merchant"
              aria-invalid={invalid === 'merchant'}
              value={form.merchant}
              onChange={(e) => onFieldChange('merchant', e.target.value)}
              placeholder={t('editor.merchantPlaceholder')}
            />
          </div>
          <div>
            <Label htmlFor="purchase-date">{t('editor.dateLabel')}</Label>
            <Input className={focusStyle} id="purchase-date" type="date" aria-invalid={invalid === 'date'}
              value={form.date} onChange={e => onFieldChange('date', e.target.value)} />
          </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="purchase-card">{t('editor.cardLabel')}</Label>
              <Select
                value={form.cardId || '__none__'}
                onValueChange={(v) => onFieldChange('cardId', v === '__none__' ? '' : v)}
              >
                <SelectTrigger id="purchase-card" className={cn('w-full', focusStyle)}>
                  <SelectValue placeholder={t('editor.selectPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{shared('noneOption')}</SelectItem>
                  {cards.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} •••• {c.lastFourDigits}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="purchase-category">{t('editor.categoryLabel')}</Label>
              <Select
                value={form.categoryId || '__none__'}
                onValueChange={(v) => onFieldChange('categoryId', v === '__none__' ? '' : v)}
              >
                <SelectTrigger id="purchase-category" className={cn('w-full', focusStyle)}>
                  <SelectValue placeholder={t('editor.selectPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{shared('noneOption')}</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {isEditing && items.length === 0 ? <p className="rounded-lg bg-muted p-3 text-sm">{t('editor.legacy')}</p> : <PurchaseItemsEditor
            items={items}
            inputLocale={inputLocale} errors={errors}
            onItemChange={onItemChange}
            onAddItem={onAddItem}
            onRemoveItem={onRemoveItem}
          />}

          <div>
            <Label htmlFor="purchase-notes">{t('editor.notesLabel')}</Label>
            <textarea
              className={cn('min-h-20 w-full border p-3 text-sm', focusStyle)}
              id="purchase-notes"
              value={form.notes}
              onChange={(e) => onFieldChange('notes', e.target.value)}
              placeholder={t('editor.notesPlaceholder')}
            />
          </div>
          <p className="rounded-lg bg-muted p-3 text-sm">{t('editor.effect')}</p>
        </div>
      </div>
    </FinanceFormDialogShell>
  );
}
