'use client';

import type { MouseEvent } from 'react';
import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, type QuietAction } from '@/components/shared/quiet-feedback';
import { locked } from './consortium-installment-payment';
import { useSafeTranslations } from '@/i18n/provider';

interface ConsortiumDeleteConfirmationProps {
  context: { origin: 'list' | 'detail'; description: string };
  action?: QuietAction;
  listFeedback?: React.ReactNode;
  open: boolean;
  deleting: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (event: MouseEvent<HTMLButtonElement>) => Promise<void>;
  onCloseAutoFocus: (event: Event) => void;
}

export function ConsortiumDeleteConfirmation({ context, action, listFeedback, open, deleting, onOpenChange, onConfirm, onCloseAutoFocus }: ConsortiumDeleteConfirmationProps) {
  const t = useSafeTranslations('consortiums');
  return (
    <FinanceConfirmationDialogShell
      open={open}
      pending={deleting}
      rejected={action?.status === 'rejected'}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title={t('delete.title')}
      description={
        <span className="block max-h-[35dvh] overflow-y-auto wrap-anywhere">{t('delete.descriptionDetail', { description: context.description })} {t('quiet.remove')}</span>
      }
      footer={
        <>
          {action && !deleting && <QuietFeedback {...action} />}
          {listFeedback}
          <AlertDialogCancel data-dialog-cancel disabled={deleting}>{t('delete.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline"
            disabled={deleting || locked(action) || !!listFeedback} onClick={onConfirm}
          >
            {t('delete.confirm')}
          </AlertDialogAction>
        </>
      }
    />
  );
}
