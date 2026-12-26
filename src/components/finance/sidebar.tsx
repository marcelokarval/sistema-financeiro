'use client';

import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';
import {
  ArrowUpRight, Boxes, Landmark, CalendarClock, PanelLeft, CreditCard, Settings,
  LayoutDashboard, PiggyBank, RefreshCw, ShoppingCart, Tags, ChartNoAxesCombined, Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useSafeTranslations } from '@/i18n/provider';
import { useAppStore, type QuietTarget, type ViewType } from '@/lib/store';
import { cn } from '@/lib/utils';

type NavGroupKey = 'overview' | 'activity' | 'wealth';
type NavItem = { view: ViewType; label: string; icon: LucideIcon };

export const navigationGroups: { key: NavGroupKey; label: string; items: NavItem[] }[] = [
  { key: 'overview', label: 'Visão', items: [{ view: 'dashboard', label: 'Resumo', icon: LayoutDashboard }] },
  { key: 'activity', label: 'Movimentação', items: [
    { view: 'accounts', label: 'Contas', icon: Wallet },
    { view: 'cards', label: 'Cartões', icon: CreditCard },
    { view: 'purchases', label: 'Compras', icon: ShoppingCart },
    { view: 'categories', label: 'Categorias', icon: Tags },
  ] },
  { key: 'wealth', label: 'Patrimônio', items: [
    { view: 'investments', label: 'Investimentos', icon: ChartNoAxesCombined },
    { view: 'installments', label: 'Parcelas', icon: CalendarClock },
    { view: 'consortiums', label: 'Consórcios', icon: Landmark },
    { view: 'savings', label: 'Caixinhas', icon: PiggyBank },
  ] },
];

export const navigationItems = navigationGroups.flatMap(({ items }) => items);

const hashes: Record<ViewType, string> = {
  dashboard: '#resumo', accounts: '#contas', cards: '#cartoes', purchases: '#compras',
  categories: '#categorias', investments: '#investimentos', installments: '#parcelas',
  consortiums: '#consorcios', savings: '#caixinhas',
};

/** Somente um índice opaco vai para history.state. Filtros e IDs vivem nesta montagem. */
export interface QuietEntry {
  target: QuietTarget;
  /** Identidade do replay na store. Outra escolha no mesmo hash é uma nova intenção. */
  restoredTarget?: QuietTarget;
  filters: Map<string, unknown>;
  top: number;
  focus?: string;
}

export const QuietEntryContext = createContext<QuietEntry | null>(null);

const selectionKey = 'navigation.selection';
function returnTarget(entry: QuietEntry) {
  return (entry.filters.get(selectionKey) as QuietTarget | undefined) ?? entry.target;
}

/** Só escolhas explícitas substituem a intenção desta visita. Nunca inferir a lista
 * de um detalhe nulo durante carregamento, troca de entrada ou desmontagem. */
export function useQuietReturnSelection(view: 'installments' | 'consortiums' | 'investments' | 'purchases' | 'categories' | 'savings') {
  const entry = useContext(QuietEntryContext);
  return useCallback((id?: string) => {
    if (!entry || entry.target.view !== view) return;
    const next = { ...entry.target };
    delete next.childId;
    if (id === undefined) delete next.id;
    else next.id = id;
    entry.filters.set(selectionKey, next);
  }, [entry, view]);
}

/** Como useState, para filtros de uma superfície. Não persistir dados de editores aqui. */
export function useQuietHistoryState<T>(key: string, initial: T | (() => T)) {
  const entry = useContext(QuietEntryContext);
  const read = () => entry?.filters.has(key) ? entry.filters.get(key) as T
    : typeof initial === 'function' ? (initial as () => T)() : initial;
  const [state, setState] = useState(() => ({ entry, value: read() }));
  if (state.entry !== entry) setState({ entry, value: read() });
  useLayoutEffect(() => { state.entry?.filters.set(key, state.value); }, [key, state]);
  const set = useCallback((next: React.SetStateAction<T>) => setState(previous => previous.entry !== entry ? previous : ({
    entry, value: typeof next === 'function' ? (next as (value: T) => T)(previous.value) : next,
  })), [entry]);
  return [state.value, set] as const;
}

export function bindQuietHistory(host: Window, activate: (entry: QuietEntry, returning: boolean) => void) {
  const entries = new Map<string, QuietEntry>();
  const { history, location } = host;
  let restoring = false;
  let current: QuietEntry;
  let currentKey: string;
  const viewFromHash = () => navigationItems.find(item => hashes[item.view] === location.hash)?.view;
  function remember() {
    const main = host.document?.querySelector('main');
    if (!main) return;
    current.top = main.scrollTop;
    const active = host.document.activeElement;
    current.focus = active && main.contains(active) ? active.closest<HTMLElement>('[data-quiet-focus]')?.dataset.quietFocus : undefined;
  }
  function create(target: QuietTarget, push: boolean) {
    current = { target, top: 0, filters: new Map() };
    currentKey = crypto.getRandomValues(new Uint32Array(4)).join('-');
    entries.set(currentKey, current);
    const state = { quietEntry: currentKey };
    if (push) history.pushState(state, '', hashes[target.view]);
    else history.replaceState({ ...history.state, ...state }, '', hashes[target.view]);
  }
  function restore() {
    const view = viewFromHash() ?? 'dashboard';
    const saved = entries.get(history.state?.quietEntry);
    if (saved && saved === current && current.target.view === view) return;
    if (current) remember();
    if (saved?.target.view === view) {
      current = saved;
      currentKey = history.state.quietEntry;
    }
    else create({ view }, false);
    restoring = true;
    try {
      activate(current, Boolean(saved));
      useAppStore.getState().navigateTo(returnTarget(current));
      if (saved) current.restoredTarget = useAppStore.getState().target ?? undefined;
    } finally { restoring = false; }
  }
  if (location.hash) restore();
  else {
    const { currentView, target } = useAppStore.getState();
    create(target ?? { view: currentView }, false);
    activate(current!, false);
  }
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (restoring || (state.currentView === previous.currentView && (!state.target || state.target === previous.target))) return;
    if (state.currentView === current.target.view && state.target && Object.keys(state.target).length === 1 && Object.keys(returnTarget(current)).length === 1) {
      const main = host.document?.querySelector('main');
      if (main) {
        main.scrollTop = 0;
        (main.querySelector<HTMLElement>('h1[tabindex]') ?? main).focus({ preventScroll: true });
      }
      return;
    }
    remember();
    // router.refresh (idioma) pode substituir os campos personalizados da entrada atual.
    if (history.state?.quietEntry !== currentKey) {
      history.replaceState({ ...history.state, quietEntry: currentKey }, '', hashes[current.target.view]);
    }
    create(state.target ?? { view: state.currentView }, true);
    activate(current, false);
  });
  host.addEventListener('popstate', restore);
  host.addEventListener('hashchange', restore);
  return () => {
    unsubscribe();
    host.removeEventListener('popstate', restore);
    host.removeEventListener('hashchange', restore);
  };
}

export function Brand({ onNavigate }: Pick<SidebarProps, 'onNavigate'>) {
  const t = useSafeTranslations('shell.navigation');
  return (
    <button type="button" className="flex min-h-11 min-w-11 items-center gap-2 rounded-lg text-[.95rem] font-semibold tracking-[-.04em] min-[901px]:text-base min-[1211px]:text-[1.1rem]"
      aria-label={t('brandName')} title={t('brandSubtitle')} onClick={() => onNavigate('dashboard')}>
      <span className="grid size-[31px] place-items-center rounded-[10px] bg-primary text-primary-foreground">
        <ArrowUpRight aria-hidden="true" className="size-[22px]" strokeWidth={2.6} />
      </span>
      <span className="max-[386px]:hidden">{t('brandName')}</span>
    </button>
  );
}

interface SidebarProps {
  collapsed: boolean;
  isConnected: boolean;
  onToggle: () => void;
  onNavigate: (view: ViewType) => void;
  onTools?: () => void;
  onPreferences?: () => void;
}

export function Sidebar({ collapsed, isConnected, onToggle, onNavigate, onTools, onPreferences }: SidebarProps) {
  const currentView = useAppStore((state) => state.currentView);
  const t = useSafeTranslations('shell.navigation');
  const collapseLabel = collapsed ? t('expandNavigation') : t('collapseNavigation');
  const connectionLabel = isConnected ? t('realtimeActive') : t('realtimeUnavailable');
  const actionControls = (
    <div className="flex items-center gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={t('reload')} onClick={() => useAppStore.getState().refresh()}>
            <RefreshCw aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{t('reload')}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={collapseLabel} onClick={onToggle}>
            <PanelLeft aria-hidden="true" className="size-[18px]" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">{collapseLabel}</TooltipContent>
      </Tooltip>
    </div>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <aside className={cn(
        'hidden h-full min-h-0 shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar pb-3.5 text-sidebar-foreground min-[901px]:flex',
        collapsed ? 'w-[74px] px-2.5' : 'w-[201px] px-2 min-[1211px]:w-[226px] min-[1211px]:px-3.5',
      )}>
        <div className={cn('flex h-[70px] shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between pl-1.5')}>
          {!collapsed && <Brand onNavigate={onNavigate} />}
          {actionControls}
        </div>
        <nav id="desktop-navigation" aria-label={t('desktopAriaLabel')} className="space-y-5 py-5">
          {navigationGroups.map((group) => (
            <div key={group.key} className="space-y-0.5">
              <p className={cn('mb-2.5 px-[13px] text-[.66rem] font-semibold uppercase tracking-[.085em] text-muted-foreground', collapsed && 'sr-only')}>
                {t(`groups.${group.key}`)}
              </p>
              {group.items.map(({ view, icon: Icon }) => {
                const label = t(`items.${view}`);
                const active = currentView === view;
                const button = (
                  <Button
                    key={view}
                    variant="ghost"
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'h-[43px] w-full gap-[13px] rounded-[10px] text-[.89rem] text-muted-foreground',
                      collapsed ? 'justify-center px-0' : 'justify-start px-[13px]',
                      active && 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground',
                      active && !collapsed && 'after:ml-auto after:size-[5px] after:rounded-full after:bg-current',
                    )}
                    onClick={() => onNavigate(view)}
                  >
                    <Icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.75} />
                    <span className={cn(collapsed && 'sr-only')}>{label}</span>
                  </Button>
                );
                return collapsed ? (
                  <Tooltip key={view}>
                    <TooltipTrigger asChild>{button}</TooltipTrigger>
                    <TooltipContent side="right">{label}</TooltipContent>
                  </Tooltip>
                ) : button;
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto pt-6">
          {([['tools', Boxes, onTools], ['preferences', Settings, onPreferences]] as const).map(([label, Icon, action]) => (
            <Button key={label} variant="ghost" className={cn('h-[44px] w-full gap-[13px] text-muted-foreground', collapsed ? 'px-0' : 'justify-start')}
              aria-label={t(label)} title={t(label)} onClick={action}>
              <Icon aria-hidden="true" className="size-[18px]" />{!collapsed && t(label)}
            </Button>
          ))}
          <div className="mx-1 mt-3 space-y-1.5 border-t border-sidebar-border pt-4 pb-2">
            {!collapsed && <p className="px-2 text-[.83rem] font-semibold">{t('personalSpace')}</p>}
            <div className={cn('flex items-center gap-2 text-xs text-muted-foreground', collapsed ? 'justify-center' : 'px-2')}>
              <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', isConnected ? 'bg-[var(--ds-accent-positive)]' : 'bg-muted-foreground')} />
              <span className={cn(collapsed && 'sr-only')}>{connectionLabel}</span>
            </div>
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
