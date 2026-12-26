/// <reference types="bun-types" />

import { describe, expect, test } from 'bun:test';
import React, { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Wallet, ArrowLeftRight, TrendingUp, CalendarClock, Building2 } from 'lucide-react';
import { Sidebar, bindQuietHistory, type QuietEntry } from './sidebar';
import { MobileNav } from './mobile-nav';
import { QuickStatsOverview } from './quick-stats-overview';
import { AppHeader } from './app-header';
import { AppOverlays } from './app-overlays';
import { NotificationList, NotificationPanel } from './notification-panel';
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
import { QuietPrivacyDialog } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietPreferences } from './quiet-preferences';

const noop = () => {};

function installDocument(value: object) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value });
  return () => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  };
}

const transferPair = [
  { id: 'tx-a', accountId: 'a', account: { name: 'Corrente 9034' } },
  { id: 'tx-b', accountId: 'b', account: { name: 'Poupança 9034' } },
].map(tx => ({ ...tx, description: 'Reserva', type: 'TRANSFER', amount: 9034, date: '2026-12-14', createdAt: '2026-12-10' }));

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
    useEffect: noop, useDebugValue: noop, useId: () => 'quiet-filter',
    useLayoutEffect: (effect: () => void | (() => void)) => lifecycle?.effects.push(effect),
    useRef: (current: unknown) => lifecycle ? (lifecycle.refs[refIndex++] ??= { current }) : { current },
    useCallback: (cb: unknown) => cb, useMemo: (cb: () => unknown) => cb(),
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
  try { return nodes(create()); } finally { react.H = previous; }
}

test.each([
  ['pt', 'Buscar por estabelecimento ou cartão', 'Estabelecimento ou cartão', 'Buscar'],
  ['es', 'Buscar por comercio o tarjeta', 'Comercio o tarjeta', 'Buscar'],
  ['en', 'Search by merchant or card', 'Merchant or card', 'Search'],
] as const)('3.1 %s: dica curta no celular, nome completo e digitação preservados ao alargar', (locale, label, placeholder, short) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let width = 320;
  const host = {
    get innerWidth() { return width; },
    matchMedia: (query: string) => ({ matches: width <= Number(query.match(/max-width:\s*(\d+)px/)?.[1]) }),
  };
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: host });
    let search = '';
    const field = (hint?: string) => renderControl(locale, () => QuietFilters({
      label, placeholder: hint, search, onSearchChange: value => { search = value; }, onClear: noop,
    })).find(node => node.props.type === 'search')!.props;
    for (width of [320, 390]) {
      expect(field(placeholder)).toMatchObject({ 'aria-label': label, placeholder: short });
      expect(field()).toMatchObject({ 'aria-label': label, placeholder: short });
    }
    (field().onChange as (event: unknown) => void)({ currentTarget: { value: 'café' } });
    width = 1440;
    expect(field(placeholder)).toMatchObject({ 'aria-label': label, placeholder, value: 'café' });
    expect(field()).toMatchObject({ 'aria-label': label, placeholder: label, value: 'café' });
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test.each([
  ['pt', 'Tempo real indisponível'], ['es', 'Tiempo real no disponible'], ['en', 'Real-time unavailable'],
] as const)('3.1 %s: sinal offline na marca móvel sem duplicar a navegação ou criar outro alvo', (locale, message) => {
  const header = (isConnected: boolean) => renderWithIntl(<AppHeader currentView="dashboard" isConnected={isConnected}
    darkTheme={false} onToggleTheme={noop} searchButtonRef={createRef()} onOpenSearch={noop} onOpenAdvisor={noop}
    notificationButtonRef={createRef()} showNotifications={false} onToggleNotifications={noop}
    onCloseNotifications={noop} onDismissNotifications={noop} onQuickNavigate={noop}
    onNewGoal={noop} onExport={noop} newEntryButtonRef={createRef()} onNewEntry={noop} />, locale);
  const offline = header(false);
  const brand = offline.match(/<header\b[^>]*>(<div\b.*?<\/div>)/)?.[1] ?? '';
  expect(brand).toContain('min-[901px]:hidden');
  expect(brand).toContain('aria-label="FinanceApp"');
  expect(brand).toContain(message);
  expect(brand).toContain('lucide-wifi-off');
  expect(offline.replace(brand, '')).not.toContain(message);
  const online = header(true);
  expect(online).not.toContain(message);
  expect(offline.match(/<button\b/g)?.length).toBe(online.match(/<button\b/g)?.length);
});

test('R1 Mais: Voltar e Avançar no mesmo hash fecham o diálogo e invalidam a ação atrasada', () => {
  const initial = useAppStore.getState();
  const focused: string[] = [];
  const body = {};
  const doc = { body, activeElement: body, querySelector: (selector: string) => ({ focus: () => focused.push(selector) }) };
  const events = new EventTarget();
  const location = { hash: '#contas' };
  const history = {
    state: null as unknown,
    replaceState(state: unknown) { this.state = state; },
    pushState(state: unknown) { this.state = state; },
  };
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const states: unknown[] = [];
  let entry!: QuietEntry;
  const dispose = bindQuietHistory(Object.assign(events, { history, location }) as unknown as Window, value => { entry = value; });
  const render = () => {
    lifecycle.effects.length = 0;
    return renderControl('pt', () => MobileNav({ entry }), states, lifecycle);
  };
  const dialog = () => render().find(node => typeof node.props.onOpenChange === 'function')!;
  const restoreDocument = installDocument(doc);
  try {
    const first = history.state;
    initial.navigateTo({ view: 'accounts', id: 'outra' });
    const second = history.state;
    for (const [state, pending] of [[first, false], [second, true]] as const) {
      (dialog().props.onOpenChange as (open: boolean) => void)(true);
      expect(dialog().props.open).toBe(true);
      const before = render();
      if (pending) (before.find(node => node.props['data-quiet-destination'] === 'cards')!.props.onClick as () => void)();
      history.state = state;
      events.dispatchEvent(new Event('popstate'));
      render();
      lifecycle.effects.forEach(effect => effect());
      expect(dialog().props.open).toBe(false);
      let prevented = false;
      (before.find(node => node.props.onCloseAutoFocus)!.props.onCloseAutoFocus as (event: unknown) => void)({ preventDefault() { prevented = true; } });
      expect(prevented).toBe(true);
      expect(useAppStore.getState().target).toEqual(pending ? { view: 'accounts', id: 'outra' } : { view: 'accounts' });
    }
    expect(focused).toEqual(['main h1[tabindex]', 'main h1[tabindex]']);
  } finally {
    restoreDocument();
    dispose();
    useAppStore.setState(initial, true);
  }
});

test.each([true, false])('R1 duas pontas de Reserva: anúncio, Enter e clique usam a conta certa (visível: %s)', visible => {
  const initial = useAppStore.getState();
  try {
    initial.setShowValues(visible);
    const raw = { transactions: transferPair };
    const states = ['reserva', false, [], raw];
    const render = () => renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop, onSelect: pageModule.applySearchSelection }), states);
    const press = (key: string) => (render().find(node => node.props.value === 'reserva')!.props.onKeyDown as (e: unknown) => void)({ key, preventDefault: noop });
    const announcement = () => String(render().find(node => node.props.role === 'status')!.props.children);
    expect(announcement()).toContain('Corrente');
    press('ArrowDown');
    expect(announcement()).toContain('Poupança');
    if (!visible) expect(announcement()).not.toContain('9034');
    press('Enter');
    expect(useAppStore.getState().target).toEqual({ view: 'accounts', id: 'b', childId: 'tx-b' });
    const matches = globalSearchModule.buildSearchResults(raw, 'corrente');
    expect(matches).toHaveLength(1);
    expect(matches[0].secondary).not.toMatch(/^[+-]/);
    const row = renderControl('pt', () => GlobalSearchResult({ result: matches[0], index: 0, active: true, onSelect: pageModule.applySearchSelection, onActivate: noop }));
    (row.find(node => node.type === 'button')!.props.onClick as () => void)();
    expect(useAppStore.getState().target).toEqual({ view: 'accounts', id: 'a', childId: 'tx-a' });
  } finally { useAppStore.setState(initial, true); }
});

test('R1 refresh reordena, remove ou troca o tipo do resultado sem deixar Enter escolher outro registro', async () => {
  const initial = useAppStore.getState();
  const originalFetch = globalThis.fetch;
  const states: unknown[] = [];
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const selected: string[] = [];
  const render = () => {
    lifecycle.effects.length = 0;
    return renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop, onSelect: (type, id) => selected.push(`${type}:${id}`) }), states, lifecycle);
  };
  const input = () => render().find(node => node.props['aria-label'] === 'Buscar nas finanças')!.props;
  const press = (key: string) => (input().onKeyDown as (event: unknown) => void)({ key, preventDefault: noop });
  const announcement = () => render().find(node => node.props.role === 'status')!.props.children;
  let accounts = ['Alfa', 'Beta'];
  const load = async () => {
    initial.refresh();
    render();
    lifecycle.effects[0]();
    expect(announcement()).toBe('');
    press('Enter');
    await new Promise(resolve => setTimeout(resolve, 0));
    render();
    lifecycle.effects.slice(1).forEach(effect => effect());
  };
  try {
    globalThis.fetch = (async (url: string) => Response.json(url === '/api/accounts'
      ? accounts.map(name => ({ id: name, name: `Item ${name}`, type: 'BANK' }))
      : url === '/api/savings' ? [{ id: 'Beta', name: 'Item Caixa' }] : [])) as typeof fetch;
    await load();
    (input().onChange as (event: unknown) => void)({ target: { value: 'item' } });
    press('ArrowDown');
    expect(announcement()).toContain('Item Beta');
    accounts = ['Gama', 'Alfa', 'Beta'];
    await load();
    expect(announcement()).toBe('Resultado 3 de 4: Item Beta');
    press('Enter');
    expect(selected).toEqual(['accounts:Beta']);
    accounts = ['Gama', 'Alfa'];
    await load();
    press('Enter');
    expect(selected).toEqual(['accounts:Beta']);
    expect(announcement()).toContain('Escolha outro');
    accounts.push('Beta');
    await load();
    press('Enter');
    expect(selected).toEqual(['accounts:Beta']);
    press('ArrowDown');
    press('Enter');
    expect(selected).toEqual(['accounts:Beta', 'accounts:Gama']);
  } finally { globalThis.fetch = originalFetch; useAppStore.setState(initial, true); }
});

test.each(['antes', 'reordenado', 'removido'])('R2 Tab em Beta e ponteiro em Alfa preservam o alvo do Enter: %s', async scenario => {
  const initial = useAppStore.getState();
  const originalFetch = globalThis.fetch;
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const accounts = ['Alfa', 'Beta'].map(name => ({ id: name, name, type: 'BANK', balance: 12 }));
  const states: unknown[] = ['banco', false, [], { accounts }];
  const selected: string[] = [];
  const render = () => {
    lifecycle.effects.length = 0;
    return renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop,
      onSelect: (type, id) => selected.push(`${type}:${id}`) }), states, lifecycle);
  };
  const buttons = () => {
    const list = render().find(node => node.type === SearchResults);
    if (!React.isValidElement<React.ComponentProps<typeof SearchResults>>(list)) throw new Error('Lista ausente');
    const rows = renderControl('pt', () => SearchResults(list.props)).filter(node => node.type === GlobalSearchResult);
    return rows.map(row => {
      if (!React.isValidElement<React.ComponentProps<typeof GlobalSearchResult>>(row)) throw new Error('Resultado ausente');
      return renderControl('pt', () => GlobalSearchResult(row.props))
        .find(node => node.type === 'button')!.props as React.ComponentProps<'button'>;
    });
  };
  const input = () => render().find(node => node.props.value === 'banco')!.props;
  const enter = () => (input().onKeyDown as (event: unknown) => void)({ key: 'Enter', preventDefault: noop });
  const announcement = () => render().find(node => node.props.role === 'status')!.props.children;
  const beta = { id: 'Beta' };
  const field = { focus() { doc.activeElement = field; } };
  const doc = { activeElement: beta as unknown };
  const restoreDocument = installDocument(doc);
  try {
    (input().ref as { current: unknown }).current = field;
    const list = render().find(node => node.type === 'div' && node.props.ref)!;
    (list.props.ref as { current: unknown }).current = { contains: (element: unknown) => element === beta };
    buttons()[1].onFocus!({ currentTarget: beta } as unknown as React.FocusEvent<HTMLButtonElement>);
    expect(announcement()).toBe('Resultado 2 de 2: Beta');
    buttons()[0].onMouseMove?.({ currentTarget: { ownerDocument: doc } } as unknown as React.MouseEvent<HTMLButtonElement>);
    const hovered = announcement();
    expect(doc.activeElement).toBe(beta);
    if (scenario === 'antes') {
      buttons()[1].onClick!({} as React.MouseEvent<HTMLButtonElement>);
    } else {
      const next = scenario === 'removido' ? [accounts[0]] : [accounts[1], accounts[0]];
      globalThis.fetch = (async (url: string) => Response.json(url === '/api/accounts' ? next : [])) as typeof fetch;
      initial.refresh();
      render();
      lifecycle.effects[0]();
      expect(doc.activeElement).toBe(field);
      enter();
      expect(selected).toEqual([]);
      await new Promise(resolve => setTimeout(resolve, 0));
      render();
      lifecycle.effects.slice(1).forEach(effect => effect());
      enter();
      expect(selected).toEqual(scenario === 'removido' ? [] : ['accounts:Beta']);
      if (scenario === 'removido') expect(announcement()).toContain('Escolha outro');
      else expect(announcement()).toBe('Resultado 1 de 2: Beta');
    }
    expect(hovered).toBe('Resultado 2 de 2: Beta');
    if (scenario === 'antes') expect(selected).toEqual(['accounts:Beta']);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
    useAppStore.setState(initial, true);
  }
});

test('R1 refresh com foco por Tab em resultado move foco ao campo sobrevivente antes da carga', async () => {
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const originalFetch = globalThis.fetch;
  let focused = false;
  const button = {};
  const restoreDocument = installDocument({ activeElement: button });
  try {
    globalThis.fetch = (async () => Response.json([])) as unknown as typeof fetch;
    const tree = renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop }), ['reserva', false, [], { transactions: transferPair }], lifecycle);
    (tree.find(node => node.props.value === 'reserva')!.props.ref as { current: unknown }).current = { focus() { focused = true; } };
    (tree.find(node => node.type === 'div' && node.props.ref)!.props.ref as { current: unknown }).current = { contains: (element: unknown) => element === button };
    const cleanup = lifecycle.effects[0]();
    cleanup?.();
    expect(focused).toBe(true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test('R1 atividade distingue contas sob máscara e decide leitura por criação, sem supor direção', async () => {
  const initial = useAppStore.getState();
  const originalFetch = globalThis.fetch;
  const lifecycle: NonNullable<Parameters<typeof renderControl>[3]> = { refs: [], effects: [] };
  const states = [[], true, false, '2026-12-11'];
  const render = () => renderControl('pt', () => NotificationPanel({ isOpen: true, onClose: noop }), states, lifecycle);
  try {
    initial.setShowValues(false);
    globalThis.fetch = (async (url: string) => Response.json(url === '/api/transactions' ? transferPair : [
      { id: 'retro', date: '2026-11-05', createdAt: '2026-12-12', merchant: 'Loja', totalAmount: 9034 },
    ])) as typeof fetch;
    render();
    const cleanup = lifecycle.effects[0]();
    await new Promise(resolve => setTimeout(resolve, 0));
    const tree = render();
    cleanup?.();
    const subtitle = tree.find(node => node.props.subtitle)!.props.subtitle as React.ReactElement;
    expect(renderToStaticMarkup(subtitle)).toContain('1 nova');
    const list = tree.find(node => node.type === NotificationList)!;
    const html = renderToStaticMarkup(list);
    expect(html).toContain('Corrente');
    expect(html).toContain('Poupança');
    expect(html).not.toMatch(/9\.?034|Despesa|Receita/);
    const buttons = renderControl('pt', () => NotificationList(list.props as React.ComponentProps<typeof NotificationList>)).filter(node => node.type === 'button');
    (buttons[1].props.onClick as () => void)();
    expect(useAppStore.getState().target).toEqual({ view: 'accounts', id: 'b', childId: 'tx-b' });
  } finally { globalThis.fetch = originalFetch; useAppStore.setState(initial, true); }
});

test('R1 controles de retry e fechamento do assistente oferecem alvo móvel de 44 px', () => {
  const search = renderControl('pt', () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop }), ['', false, ['cards'], {}]);
  const retry = search.find(node => node.props.children === 'Tentar novamente');
  const overlay = renderControl('pt', () => AppOverlays({ advisorDialogRef: createRef(), aiAssistantVisible: true,
    advisorOpened: true, onCloseAdvisor: noop, onAdvisorDialogClose: noop, showSearch: false, onCloseSearch: noop, onSelectSearch: noop }));
  const close = overlay.find(node => node.props['aria-label'] === 'Fechar assistente financeiro');
  for (const control of [retry, close]) expect(control?.props.className).toMatch(/\b(size-11|min-h-11)\b/);
});

test('refresh mantém o caminho React do editor e exportação e lançamento só prosseguem após revelar', () => {
  const initial = useAppStore.getState();
  const original = globalThis.window;
  const exports: string[] = [];
  try {
    globalThis.window = { open: (url: string) => exports.push(url) } as unknown as typeof window;
    initial.navigateTo({ view: 'purchases', cardId: 'meu-cartao' });
    initial.setShowValues(false);
    const page = renderControl('pt', pageModule.default)[0].type as () => React.ReactNode;
    const render = () => renderControl('pt', page);
    const path = () => {
      const tree = render();
      const start = tree.findIndex(node => node.type === 'main');
      return tree.slice(start, tree.findIndex(node => node.type === MobileNav)).map(node => [node.type, node.key]);
    };
    const first = path();
    expect(first.length).toBeGreaterThan(1);
    initial.refresh();
    expect(path()).toEqual(first);
    expect(render().filter(node => node.type === QuietPrivacyDialog)).toHaveLength(1);
    const header = render().find(node => node.type === AppHeader)!.props;
    (header.onExport as () => void)();
    expect(exports).toEqual([]);
    initial.resolveReveal(useAppStore.getState().revealRequest!, false);
    expect(exports).toEqual([]);
    (header.onNewEntry as (origin: null) => void)(null);
    expect(useAppStore.getState().newTransactionRequested).toBe(false);
    initial.resolveReveal(useAppStore.getState().revealRequest!, true);
    expect(useAppStore.getState()).toMatchObject({ currentView: 'accounts', newTransactionRequested: true, selectedAccountId: null });
    (header.onExport as () => void)();
    expect(exports).toEqual(['/api/export?type=transactions&format=csv']);
  } finally {
    useAppStore.setState(initial, true);
    if (original) globalThis.window = original;
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Escape na busca devolve foco à origem conectada ou ao botão da busca, nunca a body', () => {
  const calls: string[] = [];
  const doc = { activeElement: null as unknown, body: { isConnected: true, focus: () => calls.push('body') } };
  const element = (name: string) => ({ isConnected: true, focus() { doc.activeElement = this; calls.push(name); } });
  const restoreDocument = installDocument(doc);
  try {
    const page = renderControl('pt', pageModule.default)[0].type as () => React.ReactNode;
    const tree = renderControl('pt', page);
    const header = tree.find(node => node.type === AppHeader)!.props;
    const overlays = tree.find(node => node.type === AppOverlays)!.props;
    (header.searchButtonRef as { current: unknown }).current = element('busca');
    for (const source of [element('origem'), { ...element('removido'), isConnected: false }, doc.body]) {
      (header.onOpenSearch as (origin: unknown) => void)(source);
      (overlays.onCloseSearch as () => void)();
      (overlays.onRestoreSearchFocus as () => void)();
    }
    expect(calls).toEqual(['origem', 'busca', 'busca']);
  } finally {
    restoreDocument();
  }
});

test('atalhos emitem ferramentas do Resumo e preferências alteram densidade, tema e privacidade', () => {
  const initial = useAppStore.getState();
  try {
    const menu = renderControl('pt', () => QuickActions({}));
    for (const [label, tool] of [['Calendário', 'calendar'], ['Recorrências', 'recurring'], ['Relatórios', 'reports'], ['Recibos', 'receipts'], ['Projeções', 'projection']] as const) {
      const item = menu.find(node => Array.isArray(node.props.children) && node.props.children.includes(label));
      (item!.props.onSelect as () => void)();
      expect(useAppStore.getState().target).toEqual({ view: 'dashboard', tool });
    }
    const themes: string[] = [];
    const prefs = () => renderControl('pt', () => QuietPreferences({ open: true, dark: false, onTheme: theme => themes.push(theme), onClose: noop, onRestoreFocus: noop }));
    const click = (label: string) => {
      const item = prefs().find(node => Array.isArray(node.props.children) && node.props.children.includes(label));
      (item!.props.onClick as () => void)();
    };
    click('Escuro');
    click('Confortável');
    click('Ocultar valores');
    expect(themes).toEqual(['dark']);
    expect(useAppStore.getState()).toMatchObject({ compact: true, showValues: false });
    click('Compacta');
    click('Mostrar valores');
    expect(useAppStore.getState()).toMatchObject({ compact: false, showValues: true });
  } finally { useAppStore.setState(initial, true); }
});

test.each(searchControls)('Busca %s anuncia seleção por seta antes de Enter, não captura Tab e tem X específico', (locale, close, announcement) => {
  const selected: string[] = [];
  const states = [locale === 'en' ? 'bank' : 'banco', false, [], { accounts: [{ id: 'a', name: 'Alfa', type: 'BANK', balance: 0 }, { id: 'b', name: 'Beta', type: 'BANK', balance: 0 }] }, 0];
  const render = () => renderControl(locale, () => globalSearchModule.GlobalSearch({ isOpen: true, onClose: noop, onSelect: (_type, id) => selected.push(id) }), states);
  const press = (key: string) => {
    let prevented = false;
    (render().find(({ props }) => props.value === states[0])?.props.onKeyDown as (event: unknown) => void)({ key, preventDefault: () => { prevented = true; } });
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
  const typeQuery = (text: string) => {
    const input = render().find(({ props }) => props['aria-label'] === 'Buscar nas finanças')!;
    (input.props.onChange as (event: unknown) => void)({ target: { value: text } });
  };
  const announcement = (tree: ReturnType<typeof render>) => tree.find(({ props }) => props.role === 'status')?.props.children;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  try {
    globalThis.fetch = (async (url: string) => url !== '/api/accounts' ? Response.json([]) : pending ?? Response.json([{ id: 'old', name: 'Conta antiga', type: 'BANK' }])) as typeof fetch;
    transition(true);
    await settle();
    expect(announcement(render())).toBe('Resultado 1 de 9: Resumo');
    typeQuery('antiga');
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
    typeQuery('banco');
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
  expect(nav.filter(({ props }) => props['data-quiet-destination'])).toHaveLength(9);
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
    expect(renderWithIntl(<NotificationPanel isOpen onClose={noop} />, 'es')).toContain('Actividad reciente');
    expect(renderWithIntl(<NotificationPanel isOpen onClose={noop} />, 'en')).toContain('Recent activity');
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

    expect(html).not.toMatch(/<h1|Acompanhe cartões e faturas/);
    expect(html).toContain('aria-label="Ocultar valores"');
    expect(html).toContain('Tempo real indisponível');
    expect(html).toContain('aria-label="Buscar em tudo"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-label="Usar tema escuro"');
    expect(html).toContain('aria-label="Atividade recente"');
    expect(html).toContain('aria-label="Ações rápidas"');
    expect(html).toContain('aria-label="Nova transação"');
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
        target: { view: 'categories', id: 'cat-1' },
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
    expect(contract).toMatch(/Na busca global,[^\n]*Categorias/);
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

  test('searchDestination e searchGroupMeta cobrem as dez fontes preservando singular e __proto__', () => {
    const expectedDestinations: Record<string, ViewType> = {
      transactions: 'accounts',
      purchases: 'purchases',
      accounts: 'accounts',
      cards: 'cards',
      categories: 'categories',
      investments: 'investments',
      installments: 'installments',
      consortiums: 'consortiums',
      savings: 'savings',
      recurring: 'dashboard',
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

  test('requestGlobalSearch consulta os 10 endpoints, descarta abortados e indexa os domínios e TRANSFER neutro', async () => {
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
      '/api/savings',
      '/api/recurring',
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
    expect(enHeader).not.toMatch(/<h1|Track cards and statements/);
    expect(enHeader).toContain('aria-label="Hide amounts"');
    expect(enHeader).toContain('aria-label="Search everything"');
    expect(enHeader).toContain('aria-label="New transaction"');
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
    expect(card?.secondary).toContain('Reported balance:');
    expect(card?.secondary).not.toContain('Statement:');
  });

  test('#7, #8, #9 e #10: header mobile compacto, GlobalSearch closeLabel, busca NFD e dismiss externo em Notificações/AppOverlays', () => {
    // #7 AppHeader mantém aria-label completo e classes compactas mobile nos 3 idiomas
    const expectedNewEntry = { pt: 'Nova transação', es: 'Nueva transacción', en: 'New transaction' } as const;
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
      expect(html).toMatch(/<span class="hidden min-\[781px\]:inline">(Nova transação|Nueva transacción|New transaction)<\/span>/);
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
