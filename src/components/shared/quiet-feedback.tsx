'use client';

import { memo, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { CircleAlert, CircleCheck, RefreshCw } from 'lucide-react';
import { createStore, useStore } from 'zustand';
import { AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { FinanceConfirmationDialogShell } from './finance-dialog-shell';

const valuesVisible = () => useAppStore.getState().showValues;

export function useQuietPrivacy() {
  const showValues = useSyncExternalStore(useAppStore.subscribe, valuesVisible, valuesVisible);
  return { showValues, guard: useAppStore.getState().guard };
}

/** Omitir a subárvore inteira protege também title, texto alternativo e portais. */
export const QuietSensitive = memo(function QuietSensitive({ children, fallback }: {
  children: ReactNode | ((visible: boolean) => ReactNode);
  fallback?: ReactNode;
}) {
  const { showValues } = useQuietPrivacy();
  const t = useSafeTranslations('shared');
  if (typeof children === 'function') return children(showValues);
  return showValues ? children : fallback === undefined ? t('maskedValue') : fallback;
});

/** Montar uma vez na raiz. A decisão é vinculada à solicitação que abriu o diálogo. */
export function QuietPrivacyDialog() {
  const request = useAppStore(s => s.revealRequest);
  const resolve = useAppStore(s => s.resolveReveal);
  const t = useSafeTranslations('shared');
  if (!request) return null;
  return (
    <FinanceConfirmationDialogShell
      open
      title={t('privacy.title')}
      description={t('privacy.description')}
      onOpenChange={open => { if (!open) resolve(request, false); }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        if (useAppStore.getState().showValues && document.activeElement !== document.body) return;
        const origin = request.origin;
        if (origin?.isConnected && origin !== document.body && !origin.matches(':disabled')) origin.focus();
        else document.querySelector<HTMLElement>('main h1[tabindex]')?.focus();
      }}
      footer={<>
        <AlertDialogCancel type="button">{t('cancel')}</AlertDialogCancel>
        <Button type="button" onClick={() => resolve(request, true)}>{t('privacy.reveal')}</Button>
      </>}
    />
  );
}

export type QuietStatus = 'idle' | 'pending' | 'rejected' | 'uncertain' | 'checking' | 'checked'
  | 'refreshing' | 'readback' | 'saved';

export interface QuietSubmission {
  write: () => Promise<Response>;
  /** Retornar true só após aplicar a nova leitura do recurso. Nunca reenviar aqui. */
  read: () => Promise<boolean>;
  /** Comparar identidade e geração da abertura, inclusive para o mesmo registro. */
  isCurrent: () => boolean;
  onConfirmed?: (response: Response) => void;
}

export interface QuietAction {
  status: QuietStatus;
  submit: (operation: QuietSubmission) => Promise<void>;
  onReadback: () => Promise<void>;
  reset: () => void;
}

/** Uma instância por recurso/operação, mantida pelo dono da lista, fora do editor. */
export function createQuietAction() {
  let read: QuietSubmission['read'] | undefined;
  return createStore<QuietAction>((set, get) => {
    const blocked = () => ['pending', 'refreshing', 'readback', 'uncertain', 'checking'].includes(get().status);
    async function reread(confirmed: boolean) {
      if (!read) return;
      set({ status: confirmed ? 'refreshing' : 'checking' });
      let ok = false;
      try {
        ok = await read();
      } catch {
        // Uma falha do GET não altera o resultado da gravação.
      }
      if (ok) read = undefined;
      set({ status: confirmed ? (ok ? 'saved' : 'readback') : (ok ? 'checked' : 'uncertain') });
    }
    return {
      status: 'idle',
      reset() { if (!blocked()) set({ status: 'idle' }); },
      async submit({ write, read: load, isCurrent, onConfirmed }) {
        if (blocked() || !isCurrent()) return;
        set({ status: 'pending' });
        let response: Response;
        try {
          response = await write();
        } catch {
          read = load;
          set({ status: 'uncertain' });
          return;
        }
        // Uma recusa do cliente permite corrigir o rascunho. Timeout, falha do
        // intermediário ou mero aceite assíncrono não provam o resultado da escrita.
        if (response.status >= 400 && response.status < 500 && response.status !== 408) {
          set({ status: 'rejected' });
          return;
        }
        read = load;
        if (!response.ok || response.status === 202) {
          set({ status: 'uncertain' });
          return;
        }
        try {
          if (isCurrent()) onConfirmed?.(response);
        } finally {
          await reread(true);
        }
      },
      async onReadback() {
        const { status } = get();
        if (status === 'readback' || status === 'uncertain') await reread(status === 'readback');
      },
    };
  });
}

export function useQuietAction(): QuietAction {
  const [action] = useState(createQuietAction);
  return useStore(action);
}

/** Pré-condição de uma nova escrita. Nunca usar como conferência de um envio incerto. */
export function useDialogListFeedback(failed: boolean, unavailable: boolean, reading: boolean, retry: () => Promise<unknown>) {
  const t = useSafeTranslations('shared');
  if (!failed && !unavailable) return null;
  if (reading) return <p role="status" className="text-sm">{t('feedback.checking')}</p>;
  return <div role="alert" className="quiet-actions mb-3 text-sm text-destructive">
    <p>{t(failed ? 'feedback.listFailed' : 'feedback.recordUnavailable')}</p>
    <Button type="button" variant="outline" onClick={event => {
      // O botão de consulta sai do DOM. Conservar o foco no portal, sem acionar a confirmação.
      const dialog = event?.currentTarget.closest('[role="dialog"], [role="alertdialog"]');
      dialog?.querySelector<HTMLElement>('[data-dialog-cancel]')?.focus();
      return retry();
    }}>{t('queryPanel.retry')}</Button>
  </div>;
}

export interface QuietFeedbackProps {
  status: QuietStatus;
  onReadback?: () => void;
  readbackRef?: Ref<HTMLButtonElement>;
  /** Detalhe opcional do domínio; nunca substitui a distinção entre gravação e leitura. */
  detail?: ReactNode;
  lastReading?: boolean;
}

export function QuietFeedback({ status, onReadback, readbackRef, detail, lastReading }: QuietFeedbackProps) {
  const t = useSafeTranslations('shared');
  const { showValues } = useQuietPrivacy();
  if (status === 'idle') return null;
  const failed = status === 'rejected';
  const busy = status === 'pending' || status === 'refreshing' || status === 'checking';
  const Icon = busy ? RefreshCw : status === 'saved' ? CircleCheck : CircleAlert;
  return (
    <div className={cn('quiet-feedback', failed && 'text-destructive',
      status === 'saved' && 'text-[var(--ds-accent-positive)]',
      !busy && !failed && status !== 'saved' && 'text-[var(--ds-accent-warning)]')}>
      <Icon aria-hidden="true" size={18} className="shrink-0" />
      <div role={failed ? 'alert' : 'status'} className="min-w-0 flex-1">
        <strong>{t(`feedback.${status}`)}</strong>
        {status === 'readback' && lastReading && <p>{t('feedback.lastReading')}</p>}
        {showValues && detail}
      </div>
      {onReadback && (status === 'readback' || status === 'uncertain') && (
        <Button ref={readbackRef} type="button" variant="link" onClick={onReadback}>
          <RefreshCw aria-hidden="true" />
          {t(status === 'readback' ? 'feedback.refresh' : 'feedback.check')}
        </Button>
      )}
    </div>
  );
}
