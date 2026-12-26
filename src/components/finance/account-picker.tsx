'use client';

import { useRef } from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, type QuietStatus } from '@/components/shared/quiet-feedback';
import { Button } from '@/components/ui/button';
import { useSafeTranslations } from '@/i18n/provider';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';

export interface AccountPickerAccount {
  id: string;
  name: string;
}

interface AccountPickerProps<T extends AccountPickerAccount> {
  open: boolean;
  loading: boolean;
  loadFailed: boolean;
  recovery?: QuietStatus;
  accounts: readonly T[];
  onRetry: () => void;
  onCreateAccount: () => void;
  onSelectAccount: (account: T) => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** Modal account selector for launching a new transaction from global shortcuts. */
export function AccountPicker<T extends AccountPickerAccount>({
  open,
  loading,
  loadFailed,
  recovery,
  accounts,
  onRetry,
  onCreateAccount,
  onSelectAccount,
  onClose,
  onCloseAutoFocus,
}: AccountPickerProps<T>) {
  const t = createFallbackTranslator(useSafeTranslations('accounts'), PT_OPERATIONS_MESSAGES.accounts);
  const shared = useSafeTranslations('shared');
  const cancel = useRef<HTMLButtonElement>(null);
  const retry = () => {
    // O controle de recuperação sai do DOM durante a consulta; o rodapé permanece.
    cancel.current?.focus();
    onRetry();
  };

  return (
    <FinanceFormDialogShell
      open={open}
      title={t('picker.title')}
      description={t('picker.description')}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('actions.closeDialog')}
      footer={<Button ref={cancel} variant="outline" onClick={onClose}>{t('picker.cancel')}</Button>}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
        {recovery && recovery !== 'readback' ? (
          <QuietFeedback status={recovery} onReadback={retry} />
        ) : loading ? (
          <p role="status" className="text-sm text-muted-foreground">{t('picker.loading')}</p>
        ) : loadFailed || recovery === 'readback' ? (
          <div className="space-y-2 text-sm">
            <p role="alert">{recovery === 'readback' ? shared('feedback.readback') : t('picker.loadFailed')}</p>
            <Button variant="outline" onClick={retry}>
              {t('picker.retry')}
            </Button>
          </div>
        ) : accounts.length === 0 ? (
          <div className="space-y-2 text-sm">
            <p>{t('picker.noAccounts')}</p>
            <Button onClick={onCreateAccount}>{t('picker.createAccount')}</Button>
          </div>
        ) : (
          <ul className="space-y-1" aria-label={t('picker.availableAria')}>
            {accounts.map((account) => (
              <li key={account.id}>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 w-full justify-start whitespace-normal text-left"
                  onClick={() => onSelectAccount(account)}
                >
                  <span className="min-w-0 wrap-anywhere">{account.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
    </FinanceFormDialogShell>
  );
}
