'use client';

import { Toaster } from '@/components/ui/sonner';
import { useSafeTranslations } from '@/i18n/provider';

export function FinanceToaster() {
  const t = useSafeTranslations('common');
  return (
    <Toaster position="top-right" richColors closeButton
      containerAriaLabel={t('toastRegion')}
      toastOptions={{ closeButtonAriaLabel: t('toastClose') }}
    />
  );
}
