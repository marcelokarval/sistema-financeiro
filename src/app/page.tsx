'use client';

import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { Sidebar, bindQuietHistory, navigationItems, QuietEntryContext, type QuietEntry } from '@/components/finance/sidebar';
import { QuietPreferences } from '@/components/finance/quiet-preferences';
import { shellShortcut } from '@/components/finance/quick-actions';
import { QuietPrivacyDialog, useQuietPrivacy } from '@/components/shared/quiet-feedback';
import { DashboardView } from '@/components/finance/dashboard-view';
import { createBudgetGoalOperations, type BudgetGoalOperations } from '@/components/finance/budget-goals';
import { AccountsView } from '@/components/finance/accounts-view';
import { CardsView } from '@/components/finance/cards-view';
import { PurchasesView } from '@/components/finance/purchases-view';
import { CategoriesView } from '@/components/finance/categories-view';
import { InvestmentsView } from '@/components/finance/investments-view';
import { InstallmentsView } from '@/components/finance/installments-view';
import { ConsortiumsView } from '@/components/finance/consortiums-view';
import { SavingsView } from '@/components/finance/savings-view';
import { searchDestination, type SearchResultType } from '@/components/finance/global-search';
import { MobileNav } from '@/components/finance/mobile-nav';
import { CashFlowForecast } from '@/components/finance/cash-flow-forecast';
import { SmartInsights } from '@/components/finance/smart-insights';
import { SpendingTimeline } from '@/components/finance/spending-timeline';
import { SavingsChallenge } from '@/components/finance/savings-challenge';
import { ExpenseBreakdown } from '@/components/finance/expense-breakdown';
import { QuietTools } from '@/components/finance/quiet-tools';
import { NetworthEvolution } from '@/components/finance/networth-evolution';
import { DebtOverview } from '@/components/finance/debt-overview';
import { TransactionAnalytics } from '@/components/finance/transaction-analytics';
import { AchievementBadges } from '@/components/finance/achievement-badges';
import { GoalsDashboard } from '@/components/finance/goals-dashboard';
import { QuickStatsOverview } from '@/components/finance/quick-stats-overview';
import { AppHeader } from '@/components/finance/app-header';
import { AppOverlays } from '@/components/finance/app-overlays';
import { AppIntlBridgeContext, AppIntlProvider, useSafeTranslations } from '@/i18n/provider';
import { useAppStore, type QuietTarget, type ViewType } from '@/lib/store';
import { useRealtime } from '@/hooks/use-realtime';

export interface SearchSelectionActions {
  navigateTo: (target: QuietTarget) => void;
  setSelectedAccountId: (id: string | null) => void;
  setSelectedCardId: (id: string | null) => void;
  setSelectedPurchaseId: (id: string | null) => void;
  setSelectedInvestmentId: (id: string | null) => void;
  setSelectedInstallmentPlanId: (id: string | null) => void;
  setSelectedConsortiumId: (id: string | null) => void;
}

/** Maps a global search selection to its destination view and direct item selector when applicable. */
export function applySearchSelection(
  type: SearchResultType | string,
  id: string,
  meta?: { accountId?: string },
  actions: SearchSelectionActions = useAppStore.getState(),
  resolveDestination: (type: string) => ViewType | undefined = searchDestination,
) {
  if (type === 'destinations') {
    const item = navigationItems.find(({ view }) => view === id);
    if (item) actions.navigateTo({ view: item.view });
    return;
  }
  const destination = resolveDestination(type);
  if (!destination) return;
  if (!id.trim() || (type === 'transactions' && !meta?.accountId?.trim())) {
    actions.navigateTo({ view: destination });
    return;
  }
  if (type === 'recurring') actions.navigateTo({ view: 'dashboard', tool: 'recurring', id });
  else if (type === 'transactions') actions.navigateTo({ view: 'accounts', id: meta?.accountId, childId: id });
  else actions.navigateTo({ view: destination, id });
  // Compatibilidade durante a migração das telas: navigateTo limpa seleções anteriores.
  if (type === 'accounts') actions.setSelectedAccountId(id);
  else if (type === 'transactions' && meta?.accountId) actions.setSelectedAccountId(meta.accountId);
  else if (type === 'cards') actions.setSelectedCardId(id);
  else if (type === 'purchases') actions.setSelectedPurchaseId(id);
  else if (destination === 'investments') actions.setSelectedInvestmentId(id);
  else if (destination === 'installments') actions.setSelectedInstallmentPlanId(id);
  else if (destination === 'consortiums') actions.setSelectedConsortiumId(id);
}

function DashboardWithWidgets({ refreshCounter, budgetOperations }: {
  refreshCounter: number; budgetOperations: BudgetGoalOperations;
}) {
  const showValues = useAppStore((state) => state.showValues);
  return (
    <DashboardView refreshCounter={refreshCounter} budgetOperations={budgetOperations}>
      <div className="min-w-0 space-y-4">
        <QuickStatsOverview refreshCounter={refreshCounter} showValues={showValues} />
        <SmartInsights refreshCounter={refreshCounter} showValues={showValues} />
        <CashFlowForecast refreshCounter={refreshCounter} showValues={showValues} />
        <SpendingTimeline refreshCounter={refreshCounter} showValues={showValues} />
        <SavingsChallenge refreshCounter={refreshCounter} showValues={showValues} />
        <ExpenseBreakdown refreshCounter={refreshCounter} showValues={showValues} />
        <NetworthEvolution refreshCounter={refreshCounter} showValues={showValues} />
        <DebtOverview refreshCounter={refreshCounter} showValues={showValues} />
        <TransactionAnalytics refreshCounter={refreshCounter} showValues={showValues} />
        <GoalsDashboard refreshCounter={refreshCounter} showValues={showValues} />
        <AchievementBadges refreshCounter={refreshCounter} showValues={showValues} />
      </div>
    </DashboardView>
  );
}

function PageContent() {
  const currentView = useAppStore((state) => state.currentView);
  const navigateTo = useAppStore(state => state.navigateTo);
  const target = useAppStore(state => state.target);
  const compact = useAppStore(state => state.compact);
  const refreshCounter = useAppStore(state => state.refreshVersion);
  const refresh = useAppStore(state => state.refresh);
  const { guard, showValues } = useQuietPrivacy();
  const requestNewTransaction = useAppStore((state) => state.requestNewTransaction);
  const requestNewGoal = useAppStore((state) => state.requestNewGoal);
  const aiAssistantVisible = useAppStore((state) => state.aiAssistantVisible);
  const setAiAssistantVisible = useAppStore((state) => state.setAiAssistantVisible);
  const { resolvedTheme, setTheme } = useTheme();
  const tLoading = useSafeTranslations('loading');
  const nav = useSafeTranslations('shell.navigation');
  const [budgetOperations] = useState(createBudgetGoalOperations);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const advisorDialog = useRef<HTMLDialogElement>(null);
  const toolsOrigin = useRef<HTMLElement | null>(null);
  const preferencesOrigin = useRef<HTMLElement | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [advisorOpened, setAdvisorOpened] = useState(false);
  const notificationButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const newEntryButton = useRef<HTMLButtonElement>(null);
  const launchOrigin = useRef<HTMLElement | null>(null);
  const searchOrigin = useRef<HTMLElement | null>(null);
  const main = useRef<HTMLElement>(null);
  const [entry, setEntry] = useState<QuietEntry | null>(null);
  const selectedSearch = useRef(false);
  const { isConnected } = useRealtime({ onEvent: refresh });

  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);

  const activeControl = () => document.activeElement instanceof HTMLElement && document.activeElement !== document.body
    ? document.activeElement : null;
  const restore = (origin: HTMLElement | null, fallback: HTMLElement | null) => {
    if (origin?.isConnected && origin !== document.body) origin.focus();
    if (!origin || origin === document.body || document.activeElement !== origin) fallback?.focus();
  };
  const openTools = () => {
    toolsOrigin.current = activeControl();
    setShowNotifications(false);
    setToolsOpen(true);
  };
  const openSearch = (origin: HTMLElement | null) => {
    searchOrigin.current = origin;
    selectedSearch.current = false;
    setShowNotifications(false);
    setShowSearch(true);
  };
  const startLaunch = (origin: HTMLElement | null) => {
    launchOrigin.current = origin;
    setShowNotifications(false);
    guard(() => requestNewTransaction());
  };

  useLayoutEffect(() => bindQuietHistory(window, (next, returning) => {
    if (returning) {
      setShowSearch(false);
      setToolsOpen(false);
      setShowNotifications(false);
      setPreferencesOpen(false);
      setAiAssistantVisible(false);
    }
    setEntry(next);
  }), [setAiAssistantVisible]);

  useLayoutEffect(() => {
    document.documentElement.dataset.density = compact ? 'compact' : 'comfortable';
    return () => { delete document.documentElement.dataset.density; };
  }, [compact]);

  useEffect(() => { document.title = `${nav(`items.${currentView}`)} · ${nav('brandName')}`; }, [nav, currentView]);

  useLayoutEffect(() => {
    const region = main.current;
    if (!region || !entry || !mounted) return;
    const { top, focus } = entry;
    const modal = () => document.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="alertdialog"]');
    region.scrollTop = top;
    if (modal()) return;
    const fallback = () => region.scrollTop > 0 ? region : region.querySelector<HTMLElement>('h1[tabindex]') ?? region;
    let owned = fallback();
    owned.focus({ preventScroll: true });
    if (!focus && !top) return;

    // A altura da lista e o controle podem voltar em leituras diferentes. Se o nó
    // focado desmontou, o navegador devolve o foco ao body, não a outra linha.
    const selector = focus && `[data-quiet-focus="${CSS.escape(focus)}"]`;
    const events = new AbortController();
    let truncated = region.scrollTop < top;
    function stop() {
      observer.disconnect();
      events.abort();
    }
    const recover = () => {
      const lost = !owned.isConnected && document.activeElement === document.body;
      if (modal() || (!lost && document.activeElement !== owned)) return stop();
      const control = selector ? region.querySelector<HTMLElement>(selector) : null;
      if (control === owned && !lost && !truncated) return;
      region.scrollTop = top;
      truncated = region.scrollTop < top;
      owned = control && !control.matches(':disabled') ? control : fallback();
      if (owned !== document.activeElement) owned.focus({ preventScroll: true });
      if (owned === control) {
        const box = control.getBoundingClientRect();
        const viewport = region.getBoundingClientRect();
        // scroll-padding não deve deslocar uma origem que já está inteira à vista.
        if (box.top < viewport.top || box.bottom > viewport.bottom) control.scrollIntoView({ block: 'nearest' });
      }
      if (!selector && !truncated) stop();
    };
    const observer = new MutationObserver(recover);
    for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
      document.addEventListener(event, stop, { capture: true, passive: true, signal: events.signal });
    }
    observer.observe(region, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    recover();
    return stop;
  }, [entry, mounted]);

  useEffect(() => {
    if (target?.view !== 'dashboard' || target.tool !== 'advisor') return;
    useAppStore.getState().clearTarget();
    guard(() => { setAdvisorOpened(true); setAiAssistantVisible(true); });
  }, [target, guard, setAiAssistantVisible]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const origin = activeControl();
      const editing = Boolean(origin?.isContentEditable || origin?.closest('input, textarea, select, [role="textbox"], [role="combobox"]'));
      const modal = Boolean(document.querySelector('dialog[open], [data-state="open"]:is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])'));
      const action = shellShortcut(event, editing, modal);
      if (!action) return;
      event.preventDefault();
      if (action === 'search') openSearch(origin);
      if (action === 'transaction') startLaunch(origin);
      if (action === 'tools') openTools();
      if (action === 'privacy') useAppStore.getState().toggleShowValues();
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  });

  useEffect(() => {
    const dialog = advisorDialog.current;
    if (!dialog) return;
    if (aiAssistantVisible && showValues && !dialog.open) dialog.showModal();
    if ((!aiAssistantVisible || !showValues) && dialog.open) dialog.close();
    if (aiAssistantVisible && !showValues) setAiAssistantVisible(false);
  }, [aiAssistantVisible, mounted, showValues, setAiAssistantVisible]);

  if (!mounted) {
    return (
      <div role="status" className="flex h-dvh min-w-0 items-center justify-center bg-background text-sm text-muted-foreground">
        <span>{tLoading('app')}</span>
      </div>
    );
  }

  const openPreferences = () => {
    preferencesOrigin.current = activeControl();
    setShowNotifications(false);
    setPreferencesOpen(true);
  };

  const restoreLaunchFocus = () => {
    restore(launchOrigin.current, newEntryButton.current);
    launchOrigin.current = null;
  };

  const closeNotifications = () => {
    setShowNotifications(false);
    notificationButton.current?.focus();
  };

  const restoreSearchFocus = () => {
    const origin = searchOrigin.current;
    searchOrigin.current = null;
    if (selectedSearch.current) {
      const region = main.current;
      if (!region?.contains(document.activeElement) && !document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"]')) {
        (region?.querySelector<HTMLElement>('h1[tabindex]') ?? region)?.focus({ preventScroll: true });
      }
      return;
    }
    restore(origin, searchButton.current);
  };

  const handleSearchSelect = (type: SearchResultType, id: string, meta?: { accountId?: string }) => {
    selectedSearch.current = true;
    applySearchSelection(type, id, meta);
  };

  const renderView = () => {
    switch (currentView) {
      case 'dashboard': return <DashboardWithWidgets refreshCounter={refreshCounter} budgetOperations={budgetOperations} />;
      case 'accounts': return <AccountsView refreshCounter={refreshCounter} onLaunchClose={restoreLaunchFocus} />;
      case 'cards': return <CardsView />;
      case 'purchases': return <PurchasesView />;
      case 'categories': return <CategoriesView />;
      case 'investments': return <InvestmentsView />;
      case 'installments': return <InstallmentsView />;
      case 'consortiums': return <ConsortiumsView />;
      case 'savings': return <SavingsView />;
    }
  };

  const darkTheme = resolvedTheme === 'dark';

  return (
    <div className="flex h-dvh min-w-0 overflow-hidden bg-background [--ds-shell-pad:10px] min-[366px]:[--ds-shell-pad:14px] min-[541px]:[--ds-shell-pad:18px] min-[901px]:[--ds-shell-pad:23px] min-[1211px]:[--ds-shell-pad:38px]">
      <button className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:not-sr-only focus:rounded-lg focus:bg-card focus:p-3" onClick={() => main.current?.focus()}>{nav('skip')}</button>
      <Sidebar
        collapsed={sidebarCollapsed}
        isConnected={isConnected}
        onToggle={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onNavigate={view => navigateTo({ view })}
        onTools={openTools}
        onPreferences={openPreferences}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          currentView={currentView}
          isConnected={isConnected}
          darkTheme={darkTheme}
          onToggleTheme={() => setTheme(darkTheme ? 'light' : 'dark')}
          searchButtonRef={searchButton}
          onOpenSearch={openSearch}
          toolsOpen={toolsOpen}
          toolsOrigin={toolsOrigin}
          onToolsChange={setToolsOpen}
          onPreferences={openPreferences}
          onOpenAdvisor={() => guard(() => navigateTo({ view: 'dashboard', tool: 'advisor' }))}
          notificationButtonRef={notificationButton}
          showNotifications={showNotifications}
          onToggleNotifications={() => setShowNotifications((open) => !open)}
          onCloseNotifications={closeNotifications}
          onDismissNotifications={() => setShowNotifications(false)}
          onQuickNavigate={(view, origin) => {
            if (view === 'accounts') {
              startLaunch(origin);
            } else {
              navigateTo({ view });
            }
          }}
          onNewGoal={() => {
            setShowNotifications(false);
            guard(() => requestNewGoal());
          }}
          onExport={() => guard(() => { window.open('/api/export?type=transactions&format=csv', '_blank', 'noopener'); })}
          newEntryButtonRef={newEntryButton}
          onNewEntry={startLaunch}
        />

        <main ref={main} tabIndex={-1} aria-label={nav(`items.${currentView}`)} data-refresh-request={`${currentView}-${refreshCounter}`}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto px-(--ds-shell-pad) pt-[22px] pb-[54px] min-[901px]:pt-[30px]">
          <div className="mx-auto min-w-0 max-w-[1440px]">
            <QuietEntryContext.Provider value={entry}>
              {renderView()}
              <QuietTools />
            </QuietEntryContext.Provider>
          </div>
        </main>
        <MobileNav entry={entry} onTools={openTools} onPreferences={openPreferences} />
      </div>

      <QuietPrivacyDialog />
      <QuietPreferences open={preferencesOpen} dark={darkTheme} onTheme={setTheme}
        onClose={() => setPreferencesOpen(false)} onRestoreFocus={() => restore(preferencesOrigin.current, searchButton.current)} />
      <AppOverlays
        advisorDialogRef={advisorDialog}
        aiAssistantVisible={aiAssistantVisible}
        advisorOpened={advisorOpened}
        onCloseAdvisor={() => setAiAssistantVisible(false)}
        onAdvisorDialogClose={() => restore(toolsOrigin.current, searchButton.current)}
        showSearch={showSearch}
        onCloseSearch={() => setShowSearch(false)}
        onRestoreSearchFocus={restoreSearchFocus}
        onSelectSearch={handleSearchSelect}
      />
    </div>
  );
}

export default function Page() {
  const intlContext = useContext(AppIntlBridgeContext);
  if (intlContext) {
    return <PageContent />;
  }
  return (
    <AppIntlProvider>
      <PageContent />
    </AppIntlProvider>
  );
}
