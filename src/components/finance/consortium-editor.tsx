'use client';

import { cloneElement, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactElement, type RefObject, type SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback, type QuietAction, type QuietFeedbackProps } from '@/components/shared/quiet-feedback';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { locked, type useObligationWrites } from './consortium-installment-payment';
import { QuietEntryContext } from './sidebar';

export interface ConsortiumDraft {
  description?: string;
  group?: string;
  quota?: string;
  administrator?: string;
  nextAssemblyDate: string;
  assembliesAttended: string;
}

type PortfolioDialog = { kind: 'create' | 'edit' | 'delete' | 'pay'; key: string | symbol };
type EditOrigin = { dialog: PortfolioDialog; button: HTMLButtonElement };
const openModal = 'dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';

/** A abertura e seu acionador sobrevivem ao portal; a carteira continua dona das leituras e gravações. */
export function useConsortiumEditFocus(
  { actions, busy }: Pick<ReturnType<typeof useObligationWrites>, 'actions' | 'busy'>,
  dialog: PortfolioDialog | null, active: RefObject<PortfolioDialog | null>,
  opening: object | null, currentOpening: RefObject<object | null>,
) {
  const visit = useContext(QuietEntryContext);
  const [scope, setScope] = useState(() => ({ visit, opening }));
  if (scope.visit !== visit || scope.opening !== opening) setScope({ visit, opening });
  const [generation, setGeneration] = useState(0);
  const liveGeneration = useRef(0);
  const live = useRef({ scope, actions, refreshVersion: -1 });
  const origin = useRef<EditOrigin | null>(null);
  const buttons = useRef(new Map<PortfolioDialog['key'], HTMLButtonElement>());
  const recovery = useRef<{ origin: EditOrigin; source: HTMLButtonElement; listeners: AbortController } | null>(null);
  const submissions = useRef(new Map<PortfolioDialog['key'], QuietAction | undefined>());
  const editReads = useRef(new WeakSet<QuietAction['onReadback']>());
  const used = useRef(new WeakSet<QuietAction>());
  const mounted = useRef(true);

  const forgetFocus = useCallback(() => {
    origin.current = null;
    recovery.current?.listeners.abort();
    recovery.current = null;
  }, []);
  const invalidate = useCallback(() => {
    forgetFocus();
    setGeneration(++liveGeneration.current);
  }, [forgetFocus]);
  const sameScope = () => mounted.current && live.current.scope === scope && currentOpening.current === scope.opening;
  const isCurrent = () => sameScope() && liveGeneration.current === generation;

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = useAppStore.subscribe((state, previous) => {
      if (state.currentView !== previous.currentView || (state.target && state.target !== previous.target)
        || (state.selectedConsortiumId && state.selectedConsortiumId !== previous.selectedConsortiumId)) invalidate();
      else if (state.showValues !== previous.showValues) forgetFocus();
    });
    return () => { mounted.current = false; unsubscribe(); forgetFocus(); };
  }, [forgetFocus, invalidate]);

  function focus(target: EditOrigin) {
    if (origin.current !== target || !sameScope() || active.current || !useAppStore.getState().showValues) return;
    const { button } = target;
    const doc = button.ownerDocument;
    if (button.isConnected && doc.activeElement === doc.body && !doc.querySelector(openModal)) button.focus();
  }

  useLayoutEffect(() => {
    if (live.current.scope !== scope) forgetFocus();
    live.current = { scope, actions, refreshVersion: useAppStore.getState().refreshVersion };
    for (const [key, previous] of submissions.current) {
      const action = actions.get(key);
      if (action && action !== previous) {
        editReads.current.add(action.onReadback);
        submissions.current.delete(key);
      } else if (!action && !busy(key)) submissions.current.delete(key);
    }
    const pending = recovery.current;
    if (!pending) return;
    const action = actions.get(pending.origin.dialog.key);
    if (action?.status === 'checking' || action?.status === 'refreshing') return;
    const shouldRestore = !action && !pending.source.isConnected && !pending.listeners.signal.aborted;
    recovery.current = null;
    pending.listeners.abort();
    // A trava só some quando a releitura pertinente da operação conclui com sucesso.
    if (shouldRestore) focus(pending.origin);
  });

  function canOpen(key: PortfolioDialog['key'], button: HTMLButtonElement | null) {
    return isCurrent() && !busy(key) && button?.isConnected !== false;
  }
  function open(next: PortfolioDialog, button: HTMLButtonElement | null, available: () => boolean, show: () => void) {
    const edit = next.kind === 'edit';
    if (edit && (!available() || !canOpen(next.key, button))) return;
    useAppStore.getState().guard(() => {
      if (!available() || (edit && !canOpen(next.key, button))) return;
      invalidate();
      if (edit && button) origin.current = { dialog: next, button };
      if (!edit && !busy(next.key)) submissions.current.delete(next.key);
      show();
    });
  }
  function submitted(key: string) {
    if (!busy(key)) submissions.current.set(key, live.current.actions.get(key));
  }
  function fieldChange(setDraft: Dispatch<SetStateAction<ConsortiumDraft>>): ConsortiumEditorProps['onFieldChange'] {
    return (field, value) => {
      if (dialog?.kind !== 'edit' || active.current !== dialog || !isCurrent() || !useAppStore.getState().showValues) return;
      setDraft(previous => ({ ...previous, [field]: value }));
    };
  }
  function restore(event: Event) {
    event.preventDefault();
    const target = origin.current;
    if (target && target.dialog === dialog) focus(target);
  }

  function read(key: PortfolioDialog['key'], action: QuietAction, fromEditor: boolean) {
    if (!fromEditor && !editReads.current.has(action.onReadback)) return action.onReadback();
    if (!isCurrent() || active.current !== dialog || live.current.actions.get(key) !== action || used.current.has(action)
      || live.current.refreshVersion !== useAppStore.getState().refreshVersion) return;
    used.current.add(action);
    const target = origin.current;
    const source = buttons.current.get(key);
    if (!fromEditor && !dialog && target?.dialog.key === key && source && source.ownerDocument.activeElement === source) {
      const listeners = new AbortController();
      const doc = source.ownerDocument;
      const stop = () => listeners.abort();
      const watch = { signal: listeners.signal, capture: true };
      doc.addEventListener('focusin', () => { if (doc.activeElement !== doc.body && doc.activeElement !== source) stop(); }, watch);
      doc.addEventListener('pointerdown', stop, watch);
      recovery.current = { origin: target, source, listeners };
    }
    return action.onReadback();
  }

  function editorAction(action?: QuietAction): QuietAction | undefined {
    if (!dialog || !action) return action;
    return { ...action, onReadback: async () => { await read(dialog.key, action, true); } };
  }
  function feedback(items: (ReactElement<QuietFeedbackProps> | null)[]) {
    if (!items.length) return items;
    const byReadback = new Map<() => void, { key: PortfolioDialog['key']; action: QuietAction }>(
      Array.from(actions, ([key, action]) => [action.onReadback, { key, action }]),
    );
    return items.map(item => {
      const entry = item?.props.onReadback && byReadback.get(item.props.onReadback);
      if (!item || !entry) return item;
      const { key, action } = entry;
      return cloneElement(item, {
        onReadback: () => read(key, action, false),
        readbackRef: button => {
          if (button) buttons.current.set(key, button);
          else buttons.current.delete(key);
        },
      });
    });
  }
  return { open, isCurrent, submitted, fieldChange, invalidate, restore, feedback, editorAction };
}

interface ConsortiumEditorProps {
  action?: QuietAction;
  origin: 'list' | 'detail';
  open: boolean;
  draft: ConsortiumDraft;
  saving: boolean;
  onFieldChange: (field: keyof ConsortiumDraft, value: string) => void;
  onCancel: () => void;
  onSave: () => Promise<void>;
  onCloseAutoFocus: (event: Event) => void;
}

export function ConsortiumEditor({ action, origin, open, draft, saving, onFieldChange, onCancel, onSave, onCloseAutoFocus }: ConsortiumEditorProps) {
  const t = useSafeTranslations('consortiums');
  const fieldPrefix = `consortium-${origin}`;
  return (
    <FinanceFormDialogShell
      open={open}
      pending={saving}
      rejected={action?.status === 'rejected'}
      onOpenChange={(nextOpen) => { if (!nextOpen) onCancel(); }}
      onCloseAutoFocus={onCloseAutoFocus}
      closeLabel={t('editor.closeLabel')}
      contentClassName="max-h-[85dvh]"
      title={t('editor.title')}
      description={t('quiet.editHint')}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            {t('editor.cancel')}
          </Button>
          <Button onClick={onSave} disabled={saving || locked(action)}>{t('editor.save')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {action && !saving && <QuietFeedback {...action} />}
        {(['description', 'group', 'quota', 'administrator'] as const).map(field => <div key={field}>
          <Label htmlFor={`${fieldPrefix}-${field}`}>{t(`createDialog.${field}Label`)}</Label>
          <Input id={`${fieldPrefix}-${field}`} value={draft[field] ?? ''} onChange={e => onFieldChange(field, e.target.value)} />
        </div>)}
        <div>
          <Label htmlFor={`${fieldPrefix}-next-assembly`}>{t('editor.nextAssemblyLabel')}</Label>
          <Input id={`${fieldPrefix}-next-assembly`}
            type="date"
            value={draft.nextAssemblyDate}
            onChange={(e) =>
              onFieldChange('nextAssemblyDate', e.target.value)
            }
          />
        </div>
        <div>
          <Label htmlFor={`${fieldPrefix}-assemblies-attended`}>{t('editor.assembliesAttendedLabel')}</Label>
          <Input id={`${fieldPrefix}-assemblies-attended`}
            type="number" min={0} step={1} max={2147483647}
            value={draft.assembliesAttended}
            onChange={(e) =>
              onFieldChange('assembliesAttended', e.target.value)
            }
          />
        </div>
      </div>
    </FinanceFormDialogShell>
  );
}
