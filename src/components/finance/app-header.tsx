'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { Bell, Eye, EyeOff, Moon, Plus, Search, Sun, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LanguageSwitcher } from '@/components/finance/language-switcher';
import { NotificationPanel } from '@/components/finance/notification-panel';
import { QuickActions } from '@/components/finance/quick-actions';
import { Brand } from '@/components/finance/sidebar';
import { useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore, type ViewType } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface AppHeaderProps {
  currentView: ViewType;
  isConnected: boolean;
  darkTheme: boolean;
  onToggleTheme: () => void;
  searchButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenSearch: (origin: HTMLElement) => void;
  advisorButtonRef?: RefObject<HTMLButtonElement | null>;
  aiAssistantVisible?: boolean;
  toolsOrigin?: RefObject<HTMLElement | null>;
  toolsOpen?: boolean;
  onToolsChange?: (open: boolean) => void;
  onPreferences?: () => void;
  onOpenAdvisor: () => void;
  notificationButtonRef: RefObject<HTMLButtonElement | null>;
  showNotifications: boolean;
  onToggleNotifications: () => void;
  onCloseNotifications: () => void;
  onDismissNotifications: () => void;
  onQuickNavigate: (view: ViewType, origin: HTMLElement | null) => void;
  onNewGoal: () => void;
  onExport: () => void;
  newEntryButtonRef: RefObject<HTMLButtonElement | null>;
  onNewEntry: (origin: HTMLElement) => void;
}

/** A visão ativa é dona do H1; a barra contém apenas utilidades globais. */
export function AppHeader({
  currentView,
  isConnected,
  darkTheme,
  onToggleTheme,
  searchButtonRef,
  onOpenSearch,
  toolsOrigin,
  toolsOpen,
  onToolsChange,
  onPreferences,
  onOpenAdvisor,
  notificationButtonRef,
  showNotifications,
  onToggleNotifications,
  onCloseNotifications,
  onDismissNotifications,
  onQuickNavigate,
  onNewGoal,
  onExport,
  newEntryButtonRef,
  onNewEntry,
}: AppHeaderProps) {
  const t = useSafeTranslations('shell.header');
  const { showValues } = useQuietPrivacy();
  const togglePrivacy = useAppStore(state => state.toggleShowValues);
  const navigateTo = useAppStore(state => state.navigateTo);
  const notificationsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showNotifications) return;
    const handlePointerDown = (event: PointerEvent) => {
      const container = notificationsContainerRef.current;
      if (!container) return;
      if (event.target instanceof Node && !container.contains(event.target)) {
        onCloseNotifications();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [showNotifications, onCloseNotifications]);

  const iconClass = 'size-11 rounded-(--ds-radius-control) min-[901px]:size-[39px] [&_svg]:size-[19px] [&_svg]:stroke-[1.75]';

  return (
    <header className="relative z-30 flex h-[62px] shrink-0 items-center gap-1 border-b border-border bg-card px-(--ds-shell-pad) min-[901px]:h-[68px] min-[901px]:gap-3.5">
      <div className="relative mr-auto min-[901px]:hidden">
        <Brand onNavigate={view => navigateTo({ view })} />
        {!isConnected && <span className="pointer-events-none absolute bottom-0.5 left-5 grid size-[18px] place-items-center rounded-full bg-card text-muted-foreground">
          <WifiOff aria-hidden="true" className="size-3" />
          <span className="sr-only">{t('realtimeUnavailable')}</span>
        </span>}
      </div>
      <Button
        ref={searchButtonRef}
        variant="ghost"
        className="size-11 rounded-(--ds-radius-control) px-0 font-normal text-muted-foreground has-[>svg]:px-0 min-[781px]:w-[34%] min-[781px]:max-w-[350px] min-[781px]:shrink min-[781px]:justify-start min-[781px]:border min-[781px]:bg-background min-[781px]:has-[>svg]:px-3 min-[901px]:h-[39px]"
        aria-label={t('searchButton')}
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        onClick={(event) => onOpenSearch(event.currentTarget)}
      >
        <Search aria-hidden="true" className="size-[18px]" />
        <span className="hidden min-[781px]:inline">{t('searchButton')}</span>
        <kbd aria-hidden="true" className="ml-auto hidden rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[.72rem] min-[1051px]:inline">{t('shortcutHint')}</kbd>
      </Button>
      <div className="flex shrink-0 items-center gap-0.5 min-[781px]:ml-auto min-[901px]:gap-2">
        <QuickActions
          originRef={toolsOrigin} open={toolsOpen} onPreferences={onPreferences} onSearch={onOpenSearch} onAdvisor={onOpenAdvisor}
          onOpenChange={open => { if (open) onDismissNotifications(); onToolsChange?.(open); }}
          onNavigate={onQuickNavigate} onNewGoal={onNewGoal} onExport={onExport}
        />
        <LanguageSwitcher variant="compact" className="hidden min-[901px]:inline-flex" />
        <Button variant="ghost" size="icon" className={iconClass} aria-keyshortcuts="V"
          aria-label={showValues ? t('hideValues') : t('showValues')} onClick={togglePrivacy}>
          {showValues ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </Button>
        <Button variant="ghost" size="icon" className={iconClass}
          aria-label={darkTheme ? t('useLightTheme') : t('useDarkTheme')} onClick={onToggleTheme}>
          {darkTheme ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </Button>

        <div
          ref={notificationsContainerRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && showNotifications) onCloseNotifications();
          }}
          onBlur={event => {
            if (showNotifications && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onDismissNotifications();
          }}
        >
          <Button
            ref={notificationButtonRef}
            variant="ghost"
            size="icon"
            className={iconClass}
            aria-label={t('notifications')}
            aria-expanded={showNotifications}
            onClick={onToggleNotifications}
          >
            <Bell aria-hidden="true" />
          </Button>
          <NotificationPanel isOpen={showNotifications} onClose={onCloseNotifications} />
        </div>

        <span aria-hidden="true" className="mx-1.5 hidden h-[22px] w-px bg-border min-[901px]:block" />
        <Button
          ref={newEntryButtonRef}
          variant={currentView === 'dashboard' ? 'default' : 'secondary'}
          aria-keyshortcuts="N"
          className={cn('size-11 rounded-(--ds-radius-control) px-0 has-[>svg]:px-0 min-[781px]:w-auto min-[781px]:has-[>svg]:px-[13px] min-[901px]:h-[39px]',
            currentView === 'dashboard' ? 'font-semibold' : 'border border-border')}
          aria-label={t('newEntry')}
          aria-haspopup="dialog"
          onClick={(event) => onNewEntry(event.currentTarget)}
        >
          <Plus aria-hidden="true" />
          <span className="hidden min-[781px]:inline">{t('newEntry')}</span>
        </Button>
      </div>
    </header>
  );
}
