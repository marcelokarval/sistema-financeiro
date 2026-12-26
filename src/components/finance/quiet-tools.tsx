'use client';

import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { Button } from '@/components/ui/button';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { cn } from '@/lib/utils';
import { BalanceProjection } from './balance-projection';
import { FinancialCalendar } from './financial-calendar';
import { FinancialReportsWidget } from './financial-reports';
import { ReceiptGenerator } from './receipt-generator';
import { createRecurringOperations, RecurringTransactionsWidget } from './recurring-transactions';
import { QuietEntryContext } from './sidebar';

function resolve(target: QuietTarget) {
  const store = useAppStore.getState();
  if (store.target === target) store.clearTarget();
}

/** A entrada conserva a abertura após consumir a intenção; o histórico conserva a origem. */
export function QuietTools() {
  const entry = useContext(QuietEntryContext);
  const intent = useAppStore(state => state.target);
  const view = useAppStore(state => state.currentView);
  const refreshCounter = useAppStore(state => state.refreshVersion);
  const { guard, showValues } = useQuietPrivacy();
  const t = useSafeTranslations('shell.quickActions');
  const shared = useSafeTranslations('shared');
  const tools = useSafeTranslations('analytics.tools');
  const [recurringOperations] = useState(createRecurringOperations);
  const [opening, setOpening] = useState({ target: intent, serial: 0 });
  if (intent && intent !== opening.target) setOpening({ target: intent, serial: opening.serial + 1 });
  else if (!intent && opening.target && view !== opening.target.view) setOpening({ target: null, serial: opening.serial });
  const { target } = opening;
  const tool = target?.tool;
  const origin = useRef<Element | null>(null);
  const closing = useRef<QuietTarget | null>(null);
  const firstEntry = useRef(entry);
  const restoreAfterBack = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const control = restoreAfterBack.current;
    restoreAfterBack.current = null;
    if (!control) return;
    // O shell restaura controles de main. O acionador de Atalhos pode estar no cabeçalho.
    queueMicrotask(() => {
      if (control.isConnected && document.activeElement?.matches('main, main h1[tabindex]')) control.focus();
    });
  }, [entry]);
  useLayoutEffect(() => {
    if (!firstEntry.current) firstEntry.current = entry;
    if (target) closing.current = null;
    if (!target || target.view !== 'dashboard' || !tool) return;
    origin.current = typeof document !== 'undefined' ? document.activeElement : null;
    if (tool === 'reports' || tool === 'projection' || tool === 'calendar' ||
      ((tool === 'recurring' || tool === 'receipts') && target.id === undefined)) resolve(target);
  }, [target, tool, entry]);

  if (view !== 'dashboard' || target?.view !== 'dashboard' ||
    !(tool === 'calendar' || tool === 'reports' || tool === 'projection' || tool === 'receipts' || tool === 'recurring')) return null;

  const props = { showValues, refreshCounter, target, onResolved: () => resolve(target) };
  function content() {
    // Não montar gráficos, seletores ou prévias integrais sob a máscara, nem nos portais.
    if (!showValues && (tool === 'projection' || tool === 'reports' || tool === 'receipts')) {
      return <div className="space-y-3"><p>{shared('privacy.title')}</p>
        <Button onClick={() => guard(() => {})}>{shared('privacy.reveal')}</Button></div>;
    }
    switch (tool) {
      case 'calendar': return <FinancialCalendar showValues={showValues} refreshCounter={refreshCounter} />;
      case 'reports': return <FinancialReportsWidget refreshCounter={refreshCounter} />;
      case 'projection': return <BalanceProjection refreshCounter={refreshCounter} />;
      case 'receipts': return <ReceiptGenerator {...props} />;
      case 'recurring': return <RecurringTransactionsWidget {...props} operations={recurringOperations} />;
    }
  }
  return <FinanceFormDialogShell key={opening.serial} open title={t(tool)} closeLabel={tools('close')}
    description={<span className="sr-only">{tools('description')}</span>} footer={null}
    contentClassName={cn('sm:max-w-5xl [&_[data-slot=dialog-footer]]:hidden', tool === 'calendar' && 'max-[420px]:max-w-full!')}
    bodyClassName={cn('min-w-0', tool === 'calendar' && 'max-[420px]:px-0!')}
    onOpenChange={open => {
      if (open) return;
      closing.current = target;
      resolve(target);
      setOpening({ target: null, serial: opening.serial });
    }}
    onCloseAutoFocus={event => {
      event.preventDefault();
      if (closing.current !== target || useAppStore.getState().target) return;
      closing.current = null;
      const control = origin.current as HTMLElement | null;
      if (entry && entry !== firstEntry.current && entry.target.tool === tool) {
        if (control?.isConnected && control !== document.body && !control.closest('main, [role="dialog"]')) restoreAfterBack.current = control;
        window.history.back();
      }
      if (control?.isConnected && control !== document.body && !control.matches(':disabled')) control.focus();
      else (document.querySelector<HTMLElement>(`[data-quiet-focus="summary-${tool}"]`) ?? document.querySelector<HTMLElement>('main h1[tabindex]'))?.focus();
    }}>
    {content()}
  </FinanceFormDialogShell>;
}
