/// <reference types="bun-types" />

import { describe, expect, test } from 'bun:test';
import React, { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Wallet, ArrowLeftRight, TrendingUp, CalendarClock, Building2 } from 'lucide-react';
import { Sidebar } from './sidebar';
import { MobileNav } from './mobile-nav';
import { QuickStatsOverview } from './quick-stats-overview';
import { AppHeader } from './app-header';
import { AppOverlays } from './app-overlays';
import { NotificationPanel } from './notification-panel';
import { GlobalSearchResult, SearchResults, searchGroupMeta } from './global-search-result';
import { readFileSync } from 'node:fs';
import { useAppStore, type ViewType } from '@/lib/store';
import * as globalSearchModule from './global-search';
import { searchDestination, type SearchResultType } from './global-search';
import { QuickActions } from './quick-actions';
import * as pageModule from '@/app/page';
import { getServerSnapshot } from '@/hooks/use-realtime';
import { renderWithIntl } from '@/test-utils/intl';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';

const noop = () => {};

function nodes(tree: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!React.isValidElement<Record<string, unknown>>(tree)) return [];
  return [tree, ...nodes(tree.props.children as React.ReactNode)];
}

const searchControls = [
  ['pt', 'Fechar busca', 'Resultado 2 de 2: Beta', 'Buscar em tudo', 'Fechar menu Mais', 'Ir para Compras'],
  ['es', 'Cerrar búsqueda', 'Resultado 2 de 2: Beta', 'Buscar en todo', 'Cerrar menú Más', 'Ir a Compras'],
  ['en', 'Close search', 'Result 2 of 2: Beta', 'Search everything', 'Close More menu', 'Go to Purchases'],
] as const;

function renderControl(locale: typeof searchControls[number][0], create: () => React.ReactNode, initial: unknown[] = [], lifecycle?: { refs: { current: unknown }[]; effects: (() => void | (() => void))[] }) {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = react.H;
  let i = 0, refIndex = 0;
  react.H = {
    useContext: (context: React.Context<unknown>) => context === AppIntlBridgeContext
      ? { locale, messages: getMessagesForLocale(locale) }
      : (context as unknown as { _currentValue?: unknown })._currentValue,
    useState: (fallback: unknown) => {
      const index = i++;
      if (!(index in initial)) initial[index] = fallback;
      return [initial[index], (value: unknown) => { initial[index] = typeof value === 'function' ? value(initial[index]) : value; }];
    },
    useEffect: noop, useDebugValue: noop,
    useLayoutEffect: (effect: () => void | (() => void)) => lifecycle?.effects.push(effect),
    useRef: (current: unknown) => lifecycle ? (lifecycle.refs[refIndex++] ??= { current }) : { current },
    useCallback: (cb: unknown) => cb, useMemo: (cb: () => unknown) => cb(),
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
  try { return nodes(create()); } finally { react.H = previous; }
}

test.each(searchControls)('Busca %s anuncia seleção por seta antes de Enter, não captura Tab e tem X específico', (locale, close, announcement) => {
  const selected: string[] = [];
  const states = ['a', false, false, { accounts: [{ id: 'a', name: 'Alfa', type: 'BANK', balance: 0 }, { id: 'b', name: 'Beta', type: 'BANK', balance: 0 }] }, 0];
  const render = () => renderControl(locale, () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop, onSelect: (_type, id) => selected.push(id) }), states);
  const press = (key: string) => {
    let prevented = false;
    (render().find(({ props }) => props.value === 'a')?.props.onKeyDown as (event: unknown) => void)({ key, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  expect(press('ArrowDown')).toBe(true);
  expect(selected).toEqual([]);
  const tree = render();
  expect(tree.find(({ props }) => props.role === 'status')?.props.children).toBe(announcement);
  expect(tree.filter(({ props }) => props['aria-label'] === close)).toHaveLength(1);
  expect(press('Tab')).toBe(false);
  expect(press('Enter')).toBe(true);
  expect(selected).toEqual(['b']);
});

test('Busca reaberta sincroniza itens, contagem, anúncio e teclado com a recarga', async () => {
  const selected: string[] = [];
  const states: unknown[] = [];
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const originalFetch = globalThis.fetch;
  let open = true;
  let pending: Promise<Response> | undefined;
  const mounted: { cleanup?: () => void } = {};
  const render = () => renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: open, onClose: noop, onSelect: (_type, id) => selected.push(id) }), states, lifecycle);
  const transition = (next: boolean) => {
    mounted.cleanup?.();
    open = next;
    lifecycle.effects.length = 0;
    render();
    mounted.cleanup = lifecycle.effects[0]?.() || undefined;
    return render();
  };
  const press = (tree: ReturnType<typeof render>, key: string) => {
    let prevented = false;
    const handler = tree.find(({ props }) => props['aria-label'] === 'Buscar nas finanças')?.props.onKeyDown as (event: unknown) => void;
    handler({ key, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  const list = (tree: ReturnType<typeof render>) => tree.find(({ type }) => type === SearchResults)?.props;
  const announcement = (tree: ReturnType<typeof render>) => tree.find(({ props }) => props.role === 'status')?.props.children;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  try {
    globalThis.fetch = (async (url: string) => url !== '/api/accounts' ? Response.json([]) : pending ?? Response.json([{ id: 'old', name: 'Conta antiga', type: 'BANK' }])) as typeof fetch;
    transition(true);
    await settle();
    expect(announcement(render())).toBe('Resultado 1 de 1: Conta antiga');
    transition(false);
    let finish!: (response: Response) => void;
    pending = new Promise<Response>((resolve) => { finish = resolve; });
    const waiting = transition(true);
    expect(press(waiting, 'Enter')).toBe(false);
    expect(press(waiting, 'Tab')).toBe(false);
    expect(selected).toEqual([]);
    expect(announcement(waiting)).toBe('');
    expect(waiting.some(({ type }) => type === 'footer')).toBe(false);
    expect(list(waiting)).toMatchObject({ loading: true, groups: [] });
    finish(Response.json([{ id: 'new-a', name: 'Alfa', type: 'BANK' }, { id: 'new-b', name: 'Beta', type: 'BANK' }]));
    await settle();
    expect(press(render(), 'ArrowDown')).toBe(true);
    expect(announcement(render())).toBe('Resultado 2 de 2: Beta');
    expect(list(render())).toMatchObject({ loading: false, groups: [{ key: 'accounts', results: [{ id: 'new-a' }, { id: 'new-b' }] }] });
    expect(render().some(({ type }) => type === 'footer')).toBe(true);
    expect(press(render(), 'Tab')).toBe(false);
    expect(press(render(), 'Enter')).toBe(true);
    expect(selected).toEqual(['new-b']);
  } finally {
    mounted.cleanup?.();
    globalThis.fetch = originalFetch;
  }
});

test.each(searchControls)('Busca %s não anuncia fatura para débito e mantém crédito', (locale) => {
  const cards = ['DEBIT', 'CREDIT'].map((type) => ({ id: type, name: 'Teste', type, brand: 'VISA', currentBalance: 42 }));
  const [debit, credit] = globalSearchModule.buildSearchResults({ cards }, 'teste', { locale });
  expect(debit.secondary).toMatch(/VISA$/);
  expect(credit.secondary).toMatch(/VISA · .+42/);
});

test.each(searchControls)('Shell %s: único X nomeado e ação de compras só navega', (locale, _close, _announcement, _search, moreClose, purchases) => {
  const nav = renderControl(locale, MobileNav, [true]);
  expect(nav.filter(({ props }) => props['aria-label'] === moreClose)).toHaveLength(1);
  expect(nav.some(({ props }) => typeof props.className === 'string' && props.className.includes('bottom-0 z-50'))).toBe(true);
  const events: string[] = [];
  const menu = renderControl(locale, () => QuickActions({ onNavigate: (view) => events.push(view) }));
  const action = menu.find(({ props }) => Array.isArray(props.children) && props.children.includes(purchases));
  expect(action).toBeDefined();
  (action?.props.onSelect as () => void)();
  expect(events).toEqual(['purchases']);
});

test.each([
  ['pt', 'Avisos do aplicativo', 'Fechar aviso'], ['es', 'Avisos de la aplicación', 'Cerrar aviso'], ['en', 'App alerts', 'Close alert'],
] as const)('Sonner %s recebe nomes localizados de região e botão de fechar', async (locale, region, close) => {
  // O layout server injeta o mesmo componente sob o provider, sem tocar no Sonner gerado.
  const { FinanceToaster } = await import('./finance-toaster');
  const [toaster] = renderControl(locale, FinanceToaster);
  expect(toaster.props).toMatchObject({ containerAriaLabel: region, closeButton: true, toastOptions: { closeButtonAriaLabel: close } });
});

test('Notificações PT nomeia a ação de marcar todas como lidas', () => {
  const panel = renderControl('pt', () => NotificationPanel({ isOpen: true, onClose: noop }), [[{ id: 'n', kind: 'income', date: '2026-01-01' }], false, false, null]);
  expect(panel.some(({ props }) => Array.isArray(props.children) && props.children.includes('Marcar todas como lidas'))).toBe(true);
});

describe('navegação e shell transversal Quiet Financial OS', () => {
  test('Sidebar renderiza grupos, indicador SSE e botão Recarregar nos modos expandido e colapsado', () => {
    const expanded = renderToStaticMarkup(
      <Sidebar collapsed={false} isConnected={true} onToggle={noop} onNavigate={noop} />,
    );
    const collapsed = renderToStaticMarkup(
      <Sidebar collapsed={true} isConnected={false} onToggle={noop} onNavigate={noop} />,
    );

    for (const group of ['Visão', 'Movimentação', 'Patrimônio']) {
      expect(expanded).toContain(group);
    }
    expect(expanded).toContain('aria-current="page"');
    expect(expanded).toContain('bg-[var(--ds-accent-positive)]');
    expect(expanded).toContain('aria-label="Recarregar"');
    expect(collapsed).toContain('aria-label="Recarregar"');
    expect(expanded).not.toMatch(/bg-gradient|glass-card|card-glow/);

    const navStartExpanded = expanded.indexOf('<nav');
    const navStartCollapsed = collapsed.indexOf('<nav');
    expect(expanded.indexOf('aria-label="Recarregar"')).toBeLessThan(navStartExpanded);
    expect(expanded.indexOf('aria-label="Recolher navegação"')).toBeLessThan(navStartExpanded);
    expect(collapsed.indexOf('aria-label="Recarregar"')).toBeLessThan(navStartCollapsed);
    expect(collapsed.indexOf('aria-label="Expandir navegação"')).toBeLessThan(navStartCollapsed);
    expect(collapsed.indexOf('Tempo real indisponível')).toBeGreaterThan(navStartCollapsed);
  });

  test('useRealtime getServerSnapshot devolve referência cacheada e estável entre chamadas', () => {
    const first = getServerSnapshot();
    const second = getServerSnapshot();
    expect(first).toBe(second);
    expect(first).toEqual({
      isConnected: false,
      refreshCounter: 0,
      lastEvent: null,
    });
  });

  test('MobileNav renderiza 4 atalhos principais e botão Mais', () => {
    const html = renderToStaticMarkup(<MobileNav />);
    for (const label of ['Resumo', 'Contas', 'Cartões', 'Compras', 'Mais']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('aria-current="page"');
    expect(html).not.toMatch(/bg-gradient|glass-card|card-glow/);
  });

  test('QuickStatsOverview aceita refreshCounter e oferece retry no estado de erro', () => {
    const quickStatsSrc = readFileSync(new URL('./quick-stats-overview.tsx', import.meta.url), 'utf8');
    expect(quickStatsSrc).toContain('refreshCounter');
    expect(quickStatsSrc).toContain("t('retry')");
    const html = renderWithIntl(<QuickStatsOverview refreshCounter={1} />, 'pt');
    expect(html).toContain('Resumo rápido');
    expect(renderWithIntl(<QuickStatsOverview refreshCounter={1} />, 'es')).toContain('Resumen rápido');
    expect(renderWithIntl(<QuickStatsOverview refreshCounter={1} />, 'en')).toContain('Quick stats');
  });

  test('GlobalSearch e NotificationPanel possuem tratamento de erro com retry e persistência/data civil', () => {
    const searchSrc = readFileSync(new URL('./global-search.tsx', import.meta.url), 'utf8');
    const notifSrc = readFileSync(new URL('./notification-panel.tsx', import.meta.url), 'utf8');
    expect(searchSrc).toContain("t('retry')");
    expect(searchSrc).toContain("formatPurchaseDate(tx.date, 'date', locale)");
    expect(notifSrc).toContain("t('retry')");
    expect(notifSrc).toContain('localStorage');
    expect(notifSrc).toContain('QueryPanel');
    expect(renderWithIntl(<NotificationPanel isOpen onClose={noop} />, 'es')).toContain('Notificaciones');
    expect(renderWithIntl(<NotificationPanel isOpen onClose={noop} />, 'en')).toContain('Notifications');
  });

  test('AppHeader separa o cabeçalho com ações globais, notificação sem papel de dialog e indicador offline', () => {
    const html = renderToStaticMarkup(
      <AppHeader
        currentView="cards"
        isConnected={false}
        darkTheme={false}
        onToggleTheme={noop}
        searchButtonRef={createRef()}
        onOpenSearch={noop}
        advisorButtonRef={createRef()}
        aiAssistantVisible={false}
        onOpenAdvisor={noop}
        notificationButtonRef={createRef()}
        showNotifications={true}
        onToggleNotifications={noop}
        onCloseNotifications={noop}
        onDismissNotifications={noop}
        onQuickNavigate={noop}
        onNewGoal={noop}
        onExport={noop}
        newEntryButtonRef={createRef()}
        onNewEntry={noop}
      />,
    );

    expect(html).toContain('Cartões');
    expect(html).toContain('Acompanhe cartões e faturas');
    expect(html).toContain('Tempo real indisponível');
    expect(html).toContain('aria-label="Buscar em tudo"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-label="Usar tema escuro"');
    expect(html).toContain('aria-label="Abrir assistente financeiro IA"');
    expect(html).toContain('aria-label="Notificações"');
    expect(html).toContain('aria-label="Ações rápidas"');
    expect(html).toContain('aria-label="Novo lançamento"');
    expect(html).toContain('data-quiet-notifications');
    expect(html).not.toMatch(/data-quiet-notifications[^>]*role="dialog"/);
  });

  test('AppOverlays monta AIAdvisor sob demanda em dialog nativo e preserva inert quando fechado', () => {
    const closedHtml = renderToStaticMarkup(
      <AppOverlays
        advisorDialogRef={createRef()}
        aiAssistantVisible={false}
        advisorOpened={false}
        onCloseAdvisor={noop}
        onAdvisorDialogClose={noop}
        showSearch={false}
        onCloseSearch={noop}
        onSelectSearch={noop}
      />,
    );
    expect(closedHtml).toContain('<dialog');
    expect(closedHtml).toContain('inert=""');
    expect(closedHtml).not.toContain('data-quiet-advisor');

    const demandHtml = renderToStaticMarkup(
      <AppOverlays
        advisorDialogRef={createRef()}
        aiAssistantVisible={true}
        advisorOpened={true}
        onCloseAdvisor={noop}
        onAdvisorDialogClose={noop}
        showSearch={false}
        onCloseSearch={noop}
        onSelectSearch={noop}
      />,
    );
    expect(demandHtml).toContain('data-quiet-advisor');
    expect(demandHtml).toContain('aria-label="Fechar assistente financeiro"');
  });

  test('GlobalSearchResult e SearchResults preservam marcação tabular fora de categorias e estado ativo', () => {
    const itemHtml = renderToStaticMarkup(
      <ul>
        <GlobalSearchResult
          result={{ id: 'acc-1', type: 'accounts', label: 'Conta Principal', secondary: 'R$ 100,00 · Banco', icon: Wallet }}
          index={0}
          active={true}
          onActivate={noop}
          onSelect={noop}
        />
        <GlobalSearchResult
          result={{ id: 'cat-1', type: 'categories', label: 'Mercado', secondary: 'Despesa', icon: Wallet }}
          index={1}
          active={false}
          onActivate={noop}
          onSelect={noop}
        />
      </ul>,
    );
    expect(itemHtml).toContain('data-result-index="0"');
    expect(itemHtml).toContain('data-active="true"');
    expect(itemHtml).toContain('font-mono tabular-nums');
    expect(itemHtml).toContain('Mercado');

    const statusHtml = renderToStaticMarkup(
      <SearchResults groups={[]} query="" loading={false} activeIndex={0} onActivate={noop} onSelect={noop} />,
    );
    expect(statusHtml).toContain('Comece a digitar para buscar');
  });
});


test('a solicitação de lançamento navega para Contas sem escolher conta e pode ser cancelada', () => {
  const initial = useAppStore.getState();
  try {
    useAppStore.setState({ currentView: 'dashboard', selectedAccountId: null, newTransactionRequested: false });
    useAppStore.getState().requestNewTransaction();
    expect(useAppStore.getState()).toMatchObject({
      currentView: 'accounts', selectedAccountId: null, newTransactionRequested: true,
    });
    useAppStore.getState().clearNewTransactionRequest();
    expect(useAppStore.getState()).toMatchObject({
      currentView: 'accounts', selectedAccountId: null, newTransactionRequested: false,
    });
    useAppStore.getState().requestNewTransaction();
    useAppStore.getState().setCurrentView('purchases');
    expect(useAppStore.getState()).toMatchObject({ currentView: 'purchases', newTransactionRequested: false });
  } finally {
    useAppStore.setState(initial, true);
  }
});

describe('contrato alinhado da Busca Global (Alternativa A)', () => {
  test('applySearchSelection encaminha destino, seleciona registros por domínio e ignora transação sem accountId', () => {
    const initial = useAppStore.getState();
    const applySearchSelection = (pageModule as {
      applySearchSelection?: (
        type: SearchResultType | string,
        id: string,
        meta?: { accountId?: string },
        actions?: ReturnType<typeof useAppStore.getState>,
        resolveDestination?: (type: string) => ViewType | undefined,
      ) => void;
    }).applySearchSelection;

    expect(typeof applySearchSelection).toBe('function');

    const emptySelections = {
      selectedAccountId: null,
      selectedCardId: null,
      selectedPurchaseId: null,
      selectedInvestmentId: null,
      selectedInstallmentPlanId: null,
      selectedConsortiumId: null,
    };

    const resetStore = () => {
      useAppStore.setState({
        currentView: 'dashboard',
        ...emptySelections,
      });
    };

    try {
      resetStore();
      applySearchSelection!('accounts', 'acc-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'accounts',
        selectedAccountId: 'acc-1',
      });

      resetStore();
      applySearchSelection!('transactions', 'tx-1', { accountId: 'acc-9' });
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'accounts',
        selectedAccountId: 'acc-9',
      });

      resetStore();
      applySearchSelection!('transactions', 'tx-2');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'accounts',
      });

      resetStore();
      applySearchSelection!('cards', 'card-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'cards',
        selectedCardId: 'card-1',
      });

      resetStore();
      applySearchSelection!('purchases', 'pur-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'purchases',
        selectedPurchaseId: 'pur-1',
      });

      resetStore();
      applySearchSelection!('categories', 'cat-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'categories',
      });

      resetStore();
      applySearchSelection!('investments', 'inv-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'investments',
        selectedInvestmentId: 'inv-1',
      });

      resetStore();
      applySearchSelection!('installments', 'ins-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'installments',
        selectedInstallmentPlanId: 'ins-1',
      });

      resetStore();
      applySearchSelection!('consortiums', 'con-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'consortiums',
        selectedConsortiumId: 'con-1',
      });

      resetStore();
      applySearchSelection!('desconhecido', 'x-1');
      expect(useAppStore.getState()).toMatchObject({
        ...emptySelections,
        currentView: 'dashboard',
      });
    } finally {
      useAppStore.setState(initial, true);
    }
  });

  test('docs/reference/design-system.contract.md ratifica abertura/expansão direta com fallback seguro e retorno de foco no Escape', () => {
    const contract = readFileSync(new URL('../../../docs/reference/design-system.contract.md', import.meta.url), 'utf8');
    expect(contract).not.toContain('sem abrir automaticamente o registro');
    expect(contract).toMatch(/Na busca global,[\s\S]*abertura ou expansão direta[\s\S]*quando o ID existir/);
    expect(contract).toMatch(/Na busca global,[\s\S]*Categorias apenas navega/);
    expect(contract).toMatch(/Na busca global,[\s\S]*ID inexistente[\s\S]*sem abrir nem expandir outro registro/);
    expect(contract).toMatch(/Na busca global,[\s\S]*Escape devolve o foco/);
  });

  test('quiet-search-parity.qa.mjs remove historicalAutoOpenDeviation mantendo os cenários da busca', () => {
    const qaScript = readFileSync(new URL('./quiet-search-parity.qa.mjs', import.meta.url), 'utf8');
    expect(qaScript).not.toContain('historicalAutoOpenDeviation');
    for (const scenario of [
      'busca-accounts-existente',
      'busca-transactions-accountId-valido',
      'busca-cards-existente',
      'busca-purchases-existente',
    ]) {
      expect(qaScript).toContain(scenario);
    }
  });

  test('docs/reference/frontend-componentization-coverage.md (Seção 5.1) ratifica a Busca Global conforme Alternativa A sem historicalAutoOpenDeviation', () => {
    const coverage = readFileSync(
      new URL('../../../docs/reference/frontend-componentization-coverage.md', import.meta.url),
      'utf8',
    );
    const sec51Match = coverage.match(/### 5\.1[\s\S]*?(?=### 5\.2)/);
    expect(sec51Match).not.toBeNull();
    const sec51 = sec51Match![0];
    const searchRow = sec51.split('\n').find((line) => line.includes('**Busca Global**'));
    expect(searchRow).toBeDefined();
    expect(searchRow).not.toContain('historicalAutoOpenDeviation');
    expect(searchRow).not.toContain('Não afirma conformidade Quiet');
    expect(searchRow).toMatch(/Alternativa A/i);
    expect(searchRow).toMatch(/Conforme Quiet/i);
  });

  test('Task 1.2: searchDestination e searchGroupMeta cobrem os 8 domínios da Alternativa A preservando singular e __proto__', () => {
    const expectedDestinations: Record<string, ViewType> = {
      transactions: 'accounts',
      purchases: 'purchases',
      accounts: 'accounts',
      cards: 'cards',
      categories: 'categories',
      investments: 'investments',
      installments: 'installments',
      consortiums: 'consortiums',
    };
    for (const [key, view] of Object.entries(expectedDestinations)) {
      expect(searchDestination(key)).toBe(view);
      expect(searchGroupMeta[key]).toBeDefined();
    }
    expect(searchGroupMeta.investments?.icon).toBe(TrendingUp);
    expect(searchGroupMeta.installments?.icon).toBe(CalendarClock);
    expect(searchGroupMeta.consortiums?.icon).toBe(Building2);
    expect(searchDestination('investment')).toBeUndefined();
    expect(searchDestination('__proto__')).toBeUndefined();
  });

  test('Task 1.2: requestGlobalSearch consulta os 8 endpoints, descarta abortados e buildSearchResults indexa novos domínios e TRANSFER neutro', async () => {
    const requestGlobalSearch = (globalSearchModule as Record<string, any>).requestGlobalSearch;
    const buildSearchResults = (globalSearchModule as Record<string, any>).buildSearchResults;
    expect(typeof requestGlobalSearch).toBe('function');
    expect(typeof buildSearchResults).toBe('function');

    const requested: Array<{ url: string; signal?: AbortSignal | null }> = [];
    const published: Array<Record<string, any>> = [];
    const controller = new AbortController();

    await requestGlobalSearch(
      controller.signal,
      (res: Record<string, any>) => published.push(res),
      async (url: string, init?: RequestInit) => {
        requested.push({ url, signal: init?.signal });
        if (url === '/api/investments') {
          return Response.json([{ id: 'inv-1', name: 'Tesouro Selic', ticker: 'SELIC', type: 'RENDA_FIXA', brokerage: 'XP', currentBalance: 5000 }]);
        }
        if (url === '/api/installments') {
          return Response.json([{ id: 'ins-1', description: 'Notebook Parcelado', monthlyValue: 350, installmentCount: 10, paidInstallments: 4, type: 'CARD_INSTALLMENT', status: 'ACTIVE', card: { name: 'Nubank' } }]);
        }
        if (url === '/api/consortiums') {
          return Response.json([{ id: 'con-1', description: 'Consórcio Imóvel', totalAmount: 200000, group: '101', quota: '22', administrator: 'Porto', status: 'ACTIVE' }]);
        }
        return Response.json([]);
      },
    );

    expect(requested.map((r) => r.url)).toEqual([
      '/api/transactions',
      '/api/purchases',
      '/api/accounts',
      '/api/cards',
      '/api/categories',
      '/api/investments',
      '/api/installments',
      '/api/consortiums',
    ]);
    expect(requested.every((r) => r.signal === controller.signal)).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0].error).toBe(false);

    // AbortController deve descartar publicação tardia mesmo em falha
    const abortedController = new AbortController();
    const abortedPublished: Array<Record<string, any>> = [];
    abortedController.abort();
    await requestGlobalSearch(
      abortedController.signal,
      (res: Record<string, any>) => abortedPublished.push(res),
      async () => new Response(null, { status: 503 }),
    );
    expect(abortedPublished).toEqual([]);

    const built = buildSearchResults(
      {
        ...published[0].rawData,
        transactions: [
          { id: 'tx-t', description: 'Transferência Reserva', amount: 300, type: 'TRANSFER', date: '2026-11-10', accountId: 'acc-1' },
          { id: 'tx-e', description: 'Mercado', amount: 120, type: 'EXPENSE', date: '2026-11-10', accountId: 'acc-1' },
        ],
      },
      '',
    );

    const transfer = built.find((item: any) => item.id === 'tx-t');
    expect(transfer).toBeDefined();
    expect(transfer.icon).toBe(ArrowLeftRight);
    expect(transfer.iconTone).toBe('text-muted-foreground');
    expect(transfer.secondary).not.toMatch(/^-/);
    expect(transfer.secondary).toContain('Transferência');

    const transferHtml = renderToStaticMarkup(
      <ul>
        <GlobalSearchResult result={transfer} index={0} active={false} onActivate={noop} onSelect={noop} />
      </ul>,
    );
    expect(transferHtml).not.toContain('text-(--ds-accent-danger)');
    expect(transferHtml).toContain('text-muted-foreground');

    const expense = built.find((item: any) => item.id === 'tx-e');
    expect(expense.iconTone).toBe('text-(--ds-accent-danger)');
    expect(expense.secondary).toMatch(/^-/);

    expect(built.some((item: any) => item.type === 'investments' && item.id === 'inv-1' && item.label === 'Tesouro Selic')).toBe(true);
    expect(built.some((item: any) => item.type === 'installments' && item.id === 'ins-1' && item.label === 'Notebook Parcelado')).toBe(true);
    expect(built.some((item: any) => item.type === 'consortiums' && item.id === 'con-1' && item.label === 'Consórcio Imóvel')).toBe(true);
  });
});

describe('internacionalização do shell em pt, es e en', () => {
  test('Sidebar, MobileNav, QuickActions, AppHeader e AppOverlays traduzem rótulos em es e en com LanguageSwitcher integrado', () => {
    const esSidebar = renderWithIntl(
      <Sidebar collapsed={false} isConnected={true} onToggle={noop} onNavigate={noop} />,
      'es',
    );
    expect(esSidebar).toContain('Patrimonio personal');
    expect(esSidebar).toContain('Cuentas');
    expect(esSidebar).toContain('Tarjetas');
    expect(esSidebar).toContain('aria-label="Recargar"');

    const enSidebar = renderWithIntl(
      <Sidebar collapsed={false} isConnected={false} onToggle={noop} onNavigate={noop} />,
      'en',
    );
    expect(enSidebar).toContain('Personal wealth');
    expect(enSidebar).toContain('Accounts');
    expect(enSidebar).toContain('Cards');
    expect(enSidebar).toContain('Real-time unavailable');
    expect(enSidebar).toContain('aria-label="Reload"');

    const enMobileNav = renderWithIntl(<MobileNav />, 'en');
    expect(enMobileNav).toContain('aria-label="Mobile navigation"');
    expect(enMobileNav).toContain('Overview');
    expect(enMobileNav).toContain('Accounts');
    expect(enMobileNav).toContain('More');

    const esQuickActions = renderWithIntl(<QuickActions />, 'es');
    expect(esQuickActions).toContain('Acciones rápidas');
    const enQuickActions = renderWithIntl(<QuickActions />, 'en');
    expect(enQuickActions).toContain('Quick actions');

    const enHeader = renderWithIntl(
      <AppHeader
        currentView="cards"
        isConnected={false}
        darkTheme={false}
        onToggleTheme={noop}
        searchButtonRef={createRef()}
        onOpenSearch={noop}
        advisorButtonRef={createRef()}
        aiAssistantVisible={false}
        onOpenAdvisor={noop}
        notificationButtonRef={createRef()}
        showNotifications={false}
        onToggleNotifications={noop}
        onCloseNotifications={noop}
        onDismissNotifications={noop}
        onQuickNavigate={noop}
        onNewGoal={noop}
        onExport={noop}
        newEntryButtonRef={createRef()}
        onNewEntry={noop}
      />,
      'en',
    );
    expect(enHeader).toContain('Track cards and statements');
    expect(enHeader).toContain('aria-label="Search everything"');
    expect(enHeader).toContain('aria-label="New entry"');
    expect(enHeader).toContain('data-language-switcher="compact"');
    expect(enHeader).toContain('src="/locale-flags/en.svg"');

    const esOverlays = renderWithIntl(
      <AppOverlays
        advisorDialogRef={createRef()}
        aiAssistantVisible={true}
        advisorOpened={true}
        onCloseAdvisor={noop}
        onAdvisorDialogClose={noop}
        showSearch={false}
        onCloseSearch={noop}
        onSelectSearch={noop}
      />,
      'es',
    );
    expect(esOverlays).toContain('Asistente financiero IA');
    expect(esOverlays).toContain('aria-label="Cerrar asistente financiero"');
  });

  test('SearchResults e buildSearchResults respeitam locale na formatação e rótulos', () => {
    const enStatusHtml = renderWithIntl(
      <SearchResults groups={[]} query="" loading={false} activeIndex={0} onActivate={noop} onSelect={noop} />,
      'en',
    );
    expect(enStatusHtml).toContain('Start typing to search');

    const esLoadingHtml = renderWithIntl(
      <SearchResults groups={[]} query="abc" loading={false} activeIndex={0} onActivate={noop} onSelect={noop} />,
      'es',
    );
    expect(esLoadingHtml).toContain('No se encontraron resultados');

    const buildSearchResults = (globalSearchModule as {
      buildSearchResults: (
        rawData: Record<string, any[]>,
        query: string,
        options?: { locale?: string },
      ) => Array<{ id: string; secondary: string }>;
    }).buildSearchResults;

    const enResults = buildSearchResults(
      {
        transactions: [
          { id: 'tx-1', description: 'Transfer', amount: 300, type: 'TRANSFER', date: '2026-11-19', accountId: 'acc-1' },
        ],
        cards: [
          { id: 'card-1', name: 'Main Card', type: 'CREDIT', brand: 'VISA', lastFourDigits: '1234', currentBalance: 250 },
        ],
      },
      '',
      { locale: 'en' },
    );

    const tx = enResults.find((item) => item.id === 'tx-1');
    expect(tx?.secondary).toContain('Transfer');
    expect(tx?.secondary).toContain('11/19/2026');
    expect(tx?.secondary).toContain('R$');

    const card = enResults.find((item) => item.id === 'card-1');
    expect(card?.secondary).toContain('Credit');
    expect(card?.secondary).toContain('Statement:');
  });

  test('#7, #8, #9 e #10: header mobile compacto, GlobalSearch closeLabel, busca NFD e dismiss externo em Notificações/AppOverlays', () => {
    // #7 AppHeader mantém aria-label completo e classes compactas mobile nos 3 idiomas
    const expectedNewEntry = { pt: 'Novo lançamento', es: 'Nuevo movimiento', en: 'New entry' } as const;
    for (const locale of ['pt', 'es', 'en'] as const) {
      const html = renderWithIntl(
        <AppHeader
          currentView="dashboard"
          isConnected={true}
          darkTheme={false}
          onToggleTheme={noop}
          searchButtonRef={createRef()}
          onOpenSearch={noop}
          advisorButtonRef={createRef()}
          aiAssistantVisible={false}
          onOpenAdvisor={noop}
          notificationButtonRef={createRef()}
          showNotifications={false}
          onToggleNotifications={noop}
          onCloseNotifications={noop}
          onDismissNotifications={noop}
          onQuickNavigate={noop}
          onNewGoal={noop}
          onExport={noop}
          newEntryButtonRef={createRef()}
          onNewEntry={noop}
        />,
        locale,
      );
      expect(html).toContain(`aria-label="${expectedNewEntry[locale]}"`);
      expect(html).toContain(`aria-label="${searchControls.find(([key]) => key === locale)?.[3]}"`);
      expect(html).toContain('class="hidden sm:inline"');
    }

    // #8 GlobalSearch mantém um único DialogClose localizado pelo catálogo da busca
    const globalSearchSrc = readFileSync(new URL('./global-search.tsx', import.meta.url), 'utf8');
    expect(globalSearchSrc).toContain('showCloseButton={false}');
    expect(globalSearchSrc).toContain('<DialogClose asChild>');
    expect(globalSearchSrc).toContain("aria-label={t('closeSearch')}");

    // #9 buildSearchResults encontra registros acentuados via consulta sem acento
    const buildSearchResults = (globalSearchModule as {
      buildSearchResults: (rawData: Record<string, any[]>, query: string, options?: { locale?: string }) => Array<{ id: string; label: string }>;
    }).buildSearchResults;
    const nfdMatches = buildSearchResults(
      {
        categories: [{ id: 'cat-s', name: 'Saúde', type: 'EXPENSE' }],
        purchases: [{ id: 'pur-f', merchant: 'Farmácia Raia', totalAmount: 80, date: '2026-11-19' }],
      },
      'saude',
      { locale: 'pt' },
    );
    expect(nfdMatches.some((item) => item.id === 'cat-s' && item.label === 'Saúde')).toBe(true);
    const farmMatches = buildSearchResults(
      {
        purchases: [{ id: 'pur-f', merchant: 'Farmácia Raia', totalAmount: 80, date: '2026-11-19' }],
      },
      'farmacia',
      { locale: 'pt' },
    );
    expect(farmMatches.some((item) => item.id === 'pur-f')).toBe(true);

    // #10 AppOverlays: <dialog> com p-0, wrapper interno p-4 e fechamento em clique no backdrop (target === currentTarget)
    let advisorClosed = 0;
    const internals = (React as unknown as {
      __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
    }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const previousH = internals.H;
    internals.H = {
      useContext: (ctx: React.Context<unknown>) => (ctx as unknown as { _currentValue?: unknown })._currentValue,
      useMemo: (f: () => unknown) => f(),
      useCallback: (cb: unknown) => cb,
    };
    let overlayTree: React.ReactElement<Record<string, any>>;
    try {
      overlayTree = AppOverlays({
        advisorDialogRef: createRef(),
        aiAssistantVisible: true,
        advisorOpened: true,
        onCloseAdvisor: () => { advisorClosed++; },
        onAdvisorDialogClose: noop,
        showSearch: false,
        onCloseSearch: noop,
        onSelectSearch: noop,
      });
    } finally {
      internals.H = previousH;
    }
    const dialogNode = React.Children.toArray(overlayTree.props.children).find(
      (child): child is React.ReactElement<Record<string, any>> => React.isValidElement(child) && child.type === 'dialog',
    )!;
    expect(dialogNode.props.className).toContain('p-0');
    const innerWrapper = React.Children.only(dialogNode.props.children) as React.ReactElement<Record<string, any>>;
    expect(innerWrapper.props.className).toContain('p-4');

    // Clique interno (target !== currentTarget) não fecha; clique no backdrop (target === currentTarget) fecha
    dialogNode.props.onClick({ target: {}, currentTarget: dialogNode });
    expect(advisorClosed).toBe(0);
    const sameEl = {};
    dialogNode.props.onClick({ target: sameEl, currentTarget: sameEl });
    expect(advisorClosed).toBe(1);

    // #10 AppHeader registra pointerdown no document para fechar NotificationPanel em cliques externos
    const headerSrc = readFileSync(new URL('./app-header.tsx', import.meta.url), 'utf8');
    expect(headerSrc).toContain("document.addEventListener('pointerdown', handlePointerDown)");
    expect(headerSrc).toContain('!container.contains(event.target)');
  });
});
