'use client';

import { AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { useSafeTranslations } from '@/i18n/provider';

interface InvestmentDeleteConfirmationProps {
  open: boolean;
  deleting: boolean;
  blocked?: boolean;
  rejected?: boolean;
  feedback?: React.ReactNode;
  investmentName?: string;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onConfirm: () => Promise<void> | undefined;
}

export function InvestmentDeleteConfirmation({
  open, deleting, blocked, rejected, feedback, investmentName, onOpenChange, onCloseAutoFocus, onConfirm,
}: InvestmentDeleteConfirmationProps) {
  const t = useSafeTranslations('investments');
  return (
    <FinanceConfirmationDialogShell
      open={open}
      pending={deleting}
      rejected={rejected}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      contentClassName="motion-reduce:animate-none"
      title={t('delete.title')}
      description={
        investmentName === undefined
          ? t('delete.descriptionGeneric')
          : t.rich('delete.descriptionNamed', {
              name: investmentName,
              strong: (chunks) => <strong>{chunks}</strong>,
            })
      }
      footer={
        <>
          {feedback}
          <AlertDialogCancel disabled={deleting}>{t('delete.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting || blocked}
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
