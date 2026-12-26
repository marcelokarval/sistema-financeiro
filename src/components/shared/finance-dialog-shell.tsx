'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useSafeTranslations } from '@/i18n/provider';
import { cn } from '@/lib/utils';

/** Referências estáveis: uma atualização de campos ou idioma não deve roubar o foco. */
function focusPending(node: HTMLParagraphElement | null) {
  node?.focus();
}

function focusRejection(node: HTMLParagraphElement | null) {
  node?.focus();
}

function restoreDialogControl(node: HTMLParagraphElement | null) {
  if (!node || node.ownerDocument.activeElement !== node) return;
  const dialog = node.closest('[role="dialog"], [role="alertdialog"]');
  const target = dialog?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled')
    ?? dialog?.querySelector<HTMLElement>('input:enabled, textarea:enabled, select:enabled, button:enabled');
  target?.focus();
}

function useDialogStatus(open: boolean, pending: boolean, rejected: boolean) {
  const t = useSafeTranslations('shared');
  const error = rejected && !pending;
  const focus = pending ? focusPending : error ? focusRejection : restoreDialogControl;
  return (
    <p role={error ? 'alert' : 'status'} aria-atomic="true" tabIndex={pending ? 0 : -1}
      ref={open ? focus : undefined}
      className={cn('shrink-0 px-4 py-2 text-sm', error && 'text-destructive', !pending && !error && 'sr-only')}>
      {pending ? t('feedback.pending') : error ? t('feedback.rejected') : null}
    </p>
  );
}

export interface FinanceFormDialogShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  closeLabel?: string;
  pending?: boolean;
  rejected?: boolean;
  bodyClassName?: string;
  contentClassName?: string;
}

/** Shared modal shell for finance form dialogs (`role="dialog"`). */
export function FinanceFormDialogShell({
  open,
  onOpenChange,
  onCloseAutoFocus,
  title,
  description,
  children,
  footer,
  closeLabel: closeLabelProp,
  pending = false,
  rejected = false,
  bodyClassName,
  contentClassName,
}: FinanceFormDialogShellProps) {
  const tShared = useSafeTranslations('shared');
  const status = useDialogStatus(open, pending, rejected);
  const closeLabel =
    closeLabelProp ??
    (tShared.has('dialogCloseLabel') ? tShared('dialogCloseLabel') : 'Fechar formulário');

  return (
    <Dialog open={open} onOpenChange={pending ? () => {} : onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
        onPointerDownOutside={open && pending ? event => {
          // Impedir a dispensa do Radix não impede que o ponteiro tire o foco do anúncio.
          event.detail.originalEvent.preventDefault();
          event.preventDefault();
        } : undefined}
        className={cn('quiet-dialog', contentClassName)}
      >
        <DialogHeader className="relative pr-10 text-left">
          <DialogClose asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={closeLabel}
              disabled={pending}
              className="absolute right-2 top-2"
            >
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div data-slot="finance-dialog-body" aria-busy={pending || undefined} inert={pending} className={cn('min-h-0 overflow-y-auto', bodyClassName)}>
          {children}
        </div>
        {status}
        <DialogFooter aria-busy={pending || undefined} inert={pending}>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface FinanceConfirmationDialogShellProps {
  pending?: boolean;
  rejected?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  title: ReactNode;
  description: ReactNode;
  footer: ReactNode;
  contentClassName?: string;
}

/** Shared confirmation shell for finance alerts (`role="alertdialog"`). */
export function FinanceConfirmationDialogShell({
  open,
  pending = false,
  rejected = false,
  onOpenChange,
  onCloseAutoFocus,
  title,
  description,
  footer,
  contentClassName,
}: FinanceConfirmationDialogShellProps) {
  const status = useDialogStatus(open, pending, rejected);
  return (
    <AlertDialog open={open} onOpenChange={pending ? () => {} : onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus} className={cn('quiet-confirmation', contentClassName)}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {status}
        <AlertDialogFooter aria-busy={pending || undefined} inert={pending}>{footer}</AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
