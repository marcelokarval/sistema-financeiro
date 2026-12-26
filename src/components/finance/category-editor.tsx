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
import { cn } from '@/lib/utils';
import { CategoryIconColorPicker } from './category-icon-color-picker';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';

const focusStyle = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export interface CategoryFormDraft {
  name: string;
  icon: string;
  type: string;
  color: string;
}

export interface CategoryEditorProps {
  mode: 'create' | 'edit';
  open: boolean;
  form: CategoryFormDraft;
  typeLocked?: boolean;
  links?: ReactNode;
  feedback?: ReactNode;
  pending?: boolean;
  rejected?: boolean;
  blocked?: boolean;
  invalidName?: boolean;
  onFieldChange: (field: keyof CategoryFormDraft, value: string) => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onCancel: () => void;
  onSubmit: () => void | Promise<void>;
}

/** Modal form dialog for creating or editing a category with icon and color selection. */
export function CategoryEditor({
  mode,
  open,
  form,
  typeLocked, links, feedback, pending, rejected, blocked, invalidName,
  onFieldChange,
  onOpenChange,
  onCloseAutoFocus,
  onCancel,
  onSubmit,
}: CategoryEditorProps) {
  const t = createFallbackTranslator(useSafeTranslations('categories'), PT_OPERATIONS_MESSAGES.categories);
  const isEditing = mode === 'edit';

  return (
    <FinanceFormDialogShell
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      pending={pending}
      rejected={rejected}
      contentClassName="motion-reduce:animate-none sm:max-w-lg"
      title={isEditing ? t('editor.editTitle') : t('editor.createTitle')}
      description={isEditing ? t('editor.editDescription') : t('editor.createDescription')}
      footer={
        <>
          <Button variant="outline" className={focusStyle} disabled={pending} onClick={onCancel}>
            {t('editor.cancel')}
          </Button>
          <Button className={focusStyle} disabled={blocked || pending} onClick={onSubmit}>
            {isEditing ? t('editor.update') : t('editor.create')}
          </Button>
        </>
      }
    >
      <div className="min-w-0 space-y-5 max-[430px]:[&_fieldset>.grid]:grid-cols-1">
        {feedback}
        <div className="space-y-1.5">
          <Label htmlFor="category-name">{t('editor.nameLabel')}</Label>
          <Input
            id="category-name"
            aria-invalid={invalidName || undefined}
            aria-describedby={invalidName ? 'category-name-error' : undefined}
            required
            className={focusStyle}
            value={form.name}
            onChange={(e) => onFieldChange('name', e.target.value)}
            placeholder={t('editor.namePlaceholder')}
          />
          {invalidName && <p id="category-name-error" role="alert" className="text-sm text-destructive">{t('errors.nameRequired')}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="category-type">{t('editor.typeLabel')}</Label>
          <Select value={form.type} disabled={typeLocked} onValueChange={(v) => onFieldChange('type', v)}>
            <SelectTrigger id="category-type" aria-describedby={links ? 'category-links' : undefined} className={cn('w-full', focusStyle)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="EXPENSE">{t('types.EXPENSE')}</SelectItem>
              <SelectItem value="INCOME">{t('types.INCOME')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {links && <div id="category-links" className="space-y-2 text-sm">{links}</div>}

        <CategoryIconColorPicker
          name={form.name}
          type={form.type}
          icon={form.icon}
          color={form.color}
          onIconChange={(value) => onFieldChange('icon', value)}
          onColorChange={(value) => onFieldChange('color', value)}
        />
      </div>
    </FinanceFormDialogShell>
  );
}
