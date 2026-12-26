'use client';

import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, type QuietAction } from '@/components/shared/quiet-feedback';
import { useSafeTranslations } from '@/i18n/provider';

export interface InstallmentDeleteConfirmationProps {
  action?: QuietAction;
  open: boolean;
  deleting: boolean;
  planDescription?: string;
  actionDisabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => Promise<void> | undefined | void;
}

/** Confirmation alert dialog for deleting an installment plan. */
export function InstallmentDeleteConfirmation({
  action,
  open,
  deleting,
  planDescription,
  actionDisabled,
  onOpenChange,
  onCloseAutoFocus,
  onConfirm,
}: InstallmentDeleteConfirmationProps) {
  const t = useSafeTranslations('installments');

  return (
    <FinanceConfirmationDialogShell
      open={open}
      pending={deleting}
      rejected={action?.status === 'rejected'}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      contentClassName="motion-reduce:animate-none"
      title={t('delete.title')}
      description={
        planDescription === undefined
          ? t('delete.descriptionGeneric')
          : <span className="block max-h-[35dvh] overflow-y-auto wrap-anywhere">{t('delete.descriptionNamed', { description: planDescription })} {t('quiet.remove')}</span>
      }
      footer={
        <>
          {action && !deleting && <QuietFeedback {...action} />}
          <AlertDialogCancel disabled={deleting}>{t('delete.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting}
            aria-disabled={actionDisabled}
            onClick={(event) => {
              event.preventDefault();
              return onConfirm();
            }}
            className="bg-destructive text-[var(--ds-destructive-fg)] hover:bg-destructive hover:underline"
          >
            {t('delete.confirm')}
          </AlertDialogAction>
        </>
      }
    />
  );
}
