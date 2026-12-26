'use client';

import { useRef, type RefObject } from 'react';
import { Calculator, CalendarDays, ChartColumn, Download, Eye, Keyboard, Plus, ReceiptText,
  Repeat2, Search, Settings, ShoppingBag, Sparkles, Target, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore, type ViewType } from '@/lib/store';

const tools = [
  ['calendar', CalendarDays], ['recurring', Repeat2], ['reports', ChartColumn],
  ['receipts', ReceiptText], ['projection', Calculator], ['advisor', Sparkles],
] as const;

export function shellShortcut(event: KeyboardEvent, editing: boolean, modal: boolean) {
  if (modal || event.defaultPrevented || event.repeat || event.isComposing || event.altKey) return;
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) return key === 'k' ? 'search' : undefined;
  if (editing) return;
  if (key === 'n') return 'transaction';
  if (key === 'v') return 'privacy';
  if (key === '?') return 'tools';
}

type QuickActionKey = 'newTransaction' | 'goToPurchases' | 'newGoal' | 'exportData';

type QuickAction = { labelKey: QuickActionKey; icon: LucideIcon } & (
  | { view: ViewType; action?: never }
  | { action: 'export' | 'goal'; view?: never }
);

const actions: QuickAction[] = [
  { labelKey: 'newTransaction', icon: Plus, view: 'accounts' },
  { labelKey: 'goToPurchases', icon: ShoppingBag, view: 'purchases' },
  { labelKey: 'newGoal', icon: Target, action: 'goal' },
  { labelKey: 'exportData', icon: Download, action: 'export' },
];

export interface QuickActionsProps {
  onNavigate?: (view: ViewType, origin: HTMLElement | null) => void;
  onExport?: () => void;
  onNewGoal?: () => void;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  originRef?: RefObject<HTMLElement | null>;
  onPreferences?: () => void;
  onSearch?: (origin: HTMLElement) => void;
  onAdvisor?: () => void;
}

export function QuickActions({ onNavigate, onExport, onNewGoal, onOpenChange, open, originRef, onPreferences, onSearch, onAdvisor }: QuickActionsProps) {
  const navigateTo = useAppStore(s => s.navigateTo);
  const toggleShowValues = useAppStore(s => s.toggleShowValues);
  const t = useSafeTranslations('shell.quickActions');
  const header = useSafeTranslations('shell.header');
  const trigger = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const source = () => originRef?.current?.isConnected ? originRef.current : trigger.current;
  const leave = (action: () => void) => {
    moved.current = true;
    source()?.focus();
    action();
  };

  const handleAction = (action: QuickAction) => {
    if (action.action === 'export') {
      leave(() => { onExport?.(); });
    } else if (action.action === 'goal') {
      leave(() => { onNewGoal?.(); });
    } else if (action.view) {
      if (onNavigate) {
        leave(() => onNavigate(action.view, source()));
      } else {
        navigateTo({ view: action.view });
      }
    }
  };

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={next => {
      if (next && originRef) originRef.current = trigger.current;
      onOpenChange?.(next);
    }}>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="ghost" size="icon" className="size-[39px] text-muted-foreground max-[901px]:invisible max-[901px]:absolute max-[901px]:right-4 min-[1211px]:w-auto min-[1211px]:px-3" aria-label={t('label')}>
          <Keyboard aria-hidden="true" className="size-[18px]" />
          <span className="hidden min-[1211px]:inline">{t('shortcuts')}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="max-h-[min(80dvh,var(--radix-dropdown-menu-content-available-height))] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-(--ds-radius-overlay) bg-(--ds-overlay) p-2 motion-reduce:animate-none [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:rounded-(--ds-radius-control)"
        onCloseAutoFocus={(event) => {
          if (moved.current || originRef?.current) {
            event.preventDefault();
            if (!moved.current) source()?.focus();
            moved.current = false;
          }
        }}
      >
        {tools.map(([tool, Icon]) => (
          <DropdownMenuItem key={tool} onSelect={() => leave(() => {
            if (tool === 'advisor' && onAdvisor) onAdvisor();
            else navigateTo({ view: 'dashboard', tool });
          })}>
            <Icon aria-hidden="true" />{t(tool)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {actions.map((action) => (
          <DropdownMenuItem key={action.labelKey} onSelect={() => handleAction(action)}>
            <action.icon aria-hidden="true" />
            {action.action === 'export' ? t('transactionCsv') : t(action.labelKey)}
            {action.labelKey === 'newTransaction' && <kbd className="ml-auto">N</kbd>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => leave(() => {
          const button = source();
          if (button) onSearch?.(button);
        })}><Search aria-hidden="true" />{header('searchButton')}<kbd className="ml-auto">{header('shortcutHint')}</kbd></DropdownMenuItem>
        <DropdownMenuItem onSelect={toggleShowValues}><Eye aria-hidden="true" />{t('privacy')}<kbd className="ml-auto">V</kbd></DropdownMenuItem>
        <DropdownMenuItem onSelect={() => leave(() => onPreferences?.())}><Settings aria-hidden="true" />{t('preferences')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
