/// <reference types="bun-types" />

import { afterEach, expect, test } from 'bun:test';
import { applySearchSelection } from '@/app/page';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { buildSearchResults, requestGlobalSearch, type GlobalSearchStatus } from './global-search';
import { NotificationList } from './notification-panel';
import * as navigation from './sidebar';
import * as shortcuts from './quick-actions';

afterEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

test.each([['pt', 'Grupo 1234 · Cota 015'], ['es', 'Grupo 1234 · Cuota 015'], ['en', 'Group 1234 · Quota 015']] as const)(
  'F7 busca de consórcio em %s usa um prefixo localizado por campo, inclusive no legado', (locale, identity) => {
    for (const [group, quota] of [['Grupo 1234', 'Cota 015'], ['1234', '015'], ['Group Grupo 1234', 'Cuota Quota 015']]) {
      const data = { consortiums: [{ id: 'con', description: 'Auto', group, quota, totalAmount: 700 }] };
      const [result] = buildSearchResults(data, 'auto', { locale });
      expect(result.secondary.split(' · ').slice(1).join(' · ')).toBe(identity);
      expect(buildSearchResults(data, 'auto', { locale, showValues: false })[0].secondary).not.toMatch(/1234|015|700/);
    }
  });

test.each([['2026-12-01', '01/12/2026'], ['2026-11-30', '30/11/2026']] as const)(
  'R2 F4 busca após validação HTTP exibe e encontra o dia do servidor %s', async (civilDay, label) => {
    const date = '2026-12-01T00:00:00.000Z';
    const seen: GlobalSearchStatus[] = [];
    await requestGlobalSearch(new AbortController().signal, status => seen.push(status), async url => {
      if (url === '/api/transactions') return Response.json([{ id: 't', type: 'TRANSFER', description: 'Reserva', date, civilDay, amount: 15 }]);
      if (url === '/api/purchases') return Response.json([{ id: 'p', merchant: 'Loja', totalAmount: 15, date }]);
      return Response.json([]);
    });
    const rows = buildSearchResults(seen[0].rawData, '', { locale: 'pt' });
    expect(rows.find(item => item.id === 'p')?.secondary).toContain('01/12/2026');
    expect(rows.find(item => item.id === 't')?.secondary).toContain(label);
    expect(buildSearchResults(seen[0].rawData, label, { locale: 'pt' }).some(item => item.id === 't')).toBe(true);
  });

test('F4 busca usa dia local para transferência histórica e mantém o dia civil da compra', () => {
  const date = '2026-11-01T00:00:00.000Z';
  const results = buildSearchResults({
    transactions: [{ id: 't', description: 'Reserva', type: 'TRANSFER', amount: 15, date }],
    purchases: [{ id: 'p', merchant: 'Loja', totalAmount: 15, date }],
  }, '', { locale: 'pt' });
  expect(results.find(r => r.id === 'p')?.secondary).toContain('01/11/2026');
  expect(results.find(r => r.id === 't')?.secondary).toContain(new Date(date).getDate() === 1 ? '01/11/2026' : '31/10/2026');
});

test.each([
  ['pt', 'Ações', 'Renda Fixa', 'Despesa', 'Financiamento', 'Porquinho', 'Semanal'],
  ['es', 'Acciones', 'Renta Fija', 'Gasto', 'Financiamiento', 'Alcancía', 'Semanal'],
  ['en', 'Stocks', 'Fixed Income', 'Expense', 'Financing', 'Piggy Bank', 'Weekly'],
] as const)('R1 busca em %s exibe e indexa tipos do produto, inclusive sem acentos', (locale, stock, bond, expense, plan, savings, frequency) => {
  const data = {
    investments: [{ id: 's', name: 'XP', type: 'STOCK' }, { id: 'b', name: 'ABC', type: 'BOND' }],
    transactions: [{ id: 't', description: 'ABC', type: 'EXPENSE', amount: 12, date: '2026-11-08' }],
    recurring: [{ id: 'r', description: 'ABC', type: 'EXPENSE', frequency: 'WEEKLY', amount: 12, nextDate: '2026-11-08' }],
    installments: [{ id: 'i', description: 'ABC', type: 'FINANCING', status: 'ACTIVE' }],
    savings: [{ id: 'p', name: 'ABC', type: 'PIGGY_BANK' }],
  };
  for (const [term, id] of [[stock, 's'], [bond, 'b'], [expense, 't'], [expense, 'r'], [plan, 'i'], [savings, 'p'], [frequency, 'r']]) {
    const query = term.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const match = buildSearchResults(data, query, { locale }).find(record => record.id === id);
    expect(match?.secondary).toContain(term);
  }
  expect(buildSearchResults(data, '', { locale }).map(item => item.secondary).join(' ')).not.toMatch(/STOCK|BOND|EXPENSE|FINANCING|PIGGY_BANK|WEEKLY/);
});

test.each([true, false])('R1 projeção parcial preserva fontes válidas com relações e campos inválidos (visível: %s)', async showValues => {
  useAppStore.getState().setShowValues(showValues);
  const bad = {
    purchases: [{ id: 'p', merchant: 'Loja', date: '2026-12-14', card: {} }],
    accounts: [{ id: 'a', name: { raw: 'nome' } }],
    transactions: [{ id: 't', date: '2026-12-14', type: 'INCOME', description: 'X', accountId: 5 }],
    investments: [{ id: 'i', name: 'ABC', ticker: [123] }],
    installments: [{ id: 'x', description: 'XYZ', paidInstallments: 'valor' }],
  };
  const results: GlobalSearchStatus[] = [];
  await requestGlobalSearch(new AbortController().signal, data => results.push(data), async url => {
    if (url === '/api/savings') return Response.json([{ id: 'm', name: 'Viagem', currentAmount: 9234 }]);
    return Response.json(bad[url.slice(5) as keyof typeof bad] ?? []);
  });
  expect(results[0].unavailable).toEqual(['transactions', 'purchases', 'accounts', 'investments', 'installments']);
  const usable = buildSearchResults(results[0].rawData, 'viag');
  expect(usable.map(result => result.id)).toEqual(['m']);
  expect(usable[0].secondary.includes('234')).toBe(showValues);
  expect(buildSearchResults(results[0].rawData, '')).toHaveLength(1);
});

test.each([true, false])('R2 tipo ausente ou inválido não gera despesa na projeção (valores visíveis: %s)', async showValues => {
  useAppStore.getState().setShowValues(showValues);
  const tx = { id: 't', date: '2026-12-14', description: 'Movimento', accountId: 'a', amount: 8245 };
  const accounts = [{ id: 'a', name: 'Corrente', type: 'BANK', balance: 8245 }];
  for (const invalid of [{ type: 'INVALID' }, {}, { type: null }, { type: '' }]) {
    const transactions = [{ ...tx, ...invalid }];
    const statuses: GlobalSearchStatus[] = [];
    await requestGlobalSearch(new AbortController().signal, result => statuses.push(result), async url =>
      Response.json(url === '/api/transactions' ? transactions : url === '/api/accounts' ? accounts : []));
    expect(statuses[0]).toMatchObject({ unavailable: ['transactions'], error: true, rawData: { transactions: [] } });
    for (const data of [statuses[0].rawData, { transactions, accounts }]) {
      const rows = buildSearchResults(data, '', { showValues });
      expect(rows.map(row => row.id)).toEqual(['a']);
      expect(rows[0].secondary.includes('245')).toBe(showValues);
    }
  }
  const valid = ['INCOME', 'EXPENSE', 'TRANSFER'].map(type => ({ ...tx, id: type, type }));
  const accepted: GlobalSearchStatus[] = [];
  await requestGlobalSearch(new AbortController().signal, result => accepted.push(result), async url =>
    Response.json(url === '/api/transactions' ? valid : []));
  expect(accepted[0].unavailable).toEqual([]);
  const [income, expense, transfer] = buildSearchResults(accepted[0].rawData, '', { showValues });
  expect(income.secondary).toMatch(/^\+/);
  expect(expense.secondary).toMatch(/^-/);
  expect(transfer.secondary).not.toMatch(/^[+-]/);
});

test('R1 uma identidade malformada não pode ser transformada no ID de outro registro', async () => {
  const results: GlobalSearchStatus[] = [];
  await requestGlobalSearch(new AbortController().signal, data => results.push(data), async url =>
    Response.json(url === '/api/accounts' ? [{ id: ' outro ', name: 'Registro inválido' }] : []));
  expect(results[0].unavailable).toEqual(['accounts']);
  expect(buildSearchResults(results[0].rawData, '')).toEqual([]);
});

test('a busca substitui seleções antigas, distingue filho e pai e não inventa conta', () => {
  const app = useAppStore.getState();
  app.setSelectedCardId('anterior');
  applySearchSelection('transactions', 'tx', { accountId: 'conta' });
  expect(useAppStore.getState()).toMatchObject({ selectedCardId: null, selectedAccountId: 'conta',
    target: { view: 'accounts', id: 'conta', childId: 'tx' } });
  applySearchSelection('transactions', 'sem-conta');
  expect(useAppStore.getState().target).toEqual({ view: 'accounts' });
  expect(useAppStore.getState().selectedAccountId).toBeNull();
  applySearchSelection('categories', 'categoria');
  expect(useAppStore.getState().target).toEqual({ view: 'categories', id: 'categoria' });
  applySearchSelection('savings', 'meta');
  expect(useAppStore.getState().target).toEqual({ view: 'savings', id: 'meta' });
  applySearchSelection('recurring', 'assinatura');
  expect(useAppStore.getState().target).toEqual({ view: 'dashboard', tool: 'recurring', id: 'assinatura' });
  applySearchSelection('destinations', 'purchases');
  expect(useAppStore.getState().target).toEqual({ view: 'purchases' });
  applySearchSelection('destinations', '__proto__');
  expect(useAppStore.getState().currentView).toBe('purchases');
});

test('busca parcial identifica fontes HTTP e JSON inválido, preserva metas e recorrências e descarta cancelamento', async () => {
  const seen: GlobalSearchStatus[] = [];
  const controller = new AbortController();
  const fetcher = async (url: string) => {
    if (url === '/api/categories') return new Response(null, { status: 503 });
    if (url === '/api/cards') return Response.json({ error: 'inválido' });
    if (url === '/api/purchases') return Response.json([{ id: 'p', merchant: 'Loja', date: 'inválida', totalAmount: 99 }]);
    if (url === '/api/savings') return Response.json([{ id: 'm', name: 'Viagem', currentAmount: 50 }]);
    if (url === '/api/recurring') return Response.json([{ id: 'r', description: 'Aluguel', amount: 100, nextDate: '2026-06-10' }]);
    return Response.json([]);
  };
  await requestGlobalSearch(controller.signal, result => seen.push(result), fetcher);
  expect(seen[0]).toMatchObject({ error: true, unavailable: ['purchases', 'cards', 'categories'] });
  expect(buildSearchResults(seen[0].rawData, 'viag')).toMatchObject([{ id: 'm', type: 'savings' }]);
  expect(buildSearchResults(seen[0].rawData, 'alug')).toMatchObject([{ id: 'r', type: 'recurring' }]);
  const pending = requestGlobalSearch(controller.signal, result => seen.push(result), fetcher);
  controller.abort();
  await pending;
  expect(seen).toHaveLength(1);
});

test.each(['pt', 'es', 'en'] as const)('AC-HIDE em %s remove números de texto livre, saldos, índices, avisos e mantém nomes pesquisáveis', locale => {
  const data = {
    accounts: [{ id: 'a', name: 'Banco', type: 'BANK', balance: 7912.34 }],
    purchases: [{ id: 'p', merchant: 'Loja', items: [{ name: 'Pão' }], date: '2026-11-19', totalAmount: 7912.34 }],
    transactions: [{ id: 't', description: 'Luz 7912', amount: 7912.34, type: 'TRANSFER', date: '2026-11-19' }],
    cards: [{ id: 'c', name: 'Cartão', type: 'CREDIT', currentBalance: 7912.34 }],
    investments: [{ id: 'i', name: 'Fundo', currentBalance: 7912.34 }],
    categories: [{ id: 'cat', name: 'Casa 7912', type: 'EXPENSE' }],
    savings: [{ id: 's', name: 'Meta 7912', currentAmount: 7912.34 }],
    recurring: [{ id: 'r', description: 'Internet', amount: 7912.34, nextDate: '2026-11-19' }],
    installments: [{ id: 'ins', description: 'Notebook', monthlyValue: 7912.34 }],
    consortiums: [{ id: 'con', description: 'Auto', totalAmount: 7912.34 }],
  };
  useAppStore.getState().setShowValues(false);
  const hidden = { locale, showValues: false };
  expect(buildSearchResults(data, '912', hidden)).toEqual([]);
  expect(buildSearchResults(data, '912', { locale, showValues: true })).toEqual([]);
  const results = buildSearchResults(data, '', hidden);
  expect(results).toHaveLength(10);
  expect(JSON.stringify(results)).not.toMatch(/7[.,]?912/);
  expect(buildSearchResults(data, 'pao', hidden)).toMatchObject([{ id: 'p' }]);
  expect(buildSearchResults(data, 'casa', hidden)).toMatchObject([{ id: 'cat' }]);
  const list = <NotificationList notifications={[{ id: 't', kind: 'income', description: 'Luz 7912', amount: 7912.34, date: '2026-11-19' }]} />;
  expect(renderWithIntl(list, locale)).not.toMatch(/7[.,]?912/);
  useAppStore.getState().setShowValues(true);
  expect(renderWithIntl(list, locale)).toMatch(/7[.,]?912[.,]34/);
  expect(buildSearchResults(data, '912', { locale }).some(item => item.id === 'a')).toBe(true);
});

test('Ctrl/⌘ K, N, V e ? respeitam o editor, composição e diálogos', () => {
  const key = (key: string, modifiers = {}, editing = false, modal = false) => shortcuts.shellShortcut(
    { key, ...modifiers } as KeyboardEvent, editing, modal,
  );
  expect(key('K', { ctrlKey: true })).toBe('search');
  expect(key('k', { metaKey: true })).toBe('search');
  expect(key('k', { ctrlKey: true }, false, true)).toBeUndefined();
  expect(key('n')).toBe('transaction');
  expect(key('v')).toBe('privacy');
  expect(key('?')).toBe('tools');
  for (const letter of ['n', 'v', '?']) {
    expect(key(letter, {}, true)).toBeUndefined();
    expect(key(letter, { isComposing: true })).toBeUndefined();
    expect(key(letter, { repeat: true })).toBeUndefined();
  }
});

test('voltar e avançar restauram a intenção e filtros em memória sem publicar dados ou duplicar entradas', () => {
  const events = new EventTarget();
  const location = { hash: '#compras' };
  const stack: { state: unknown; hash: string }[] = [];
  const history = {
    state: {} as unknown,
    replaceState(state: unknown, _: string, hash: string) {
      this.state = state;
      location.hash = hash;
      stack[Math.max(stack.length - 1, 0)] = { state, hash };
    },
    pushState(state: unknown, _: string, hash: string) {
      this.state = state;
      location.hash = hash;
      stack.push({ state, hash });
    },
  };
  const host = Object.assign(events, { history, location });
  const visit = (index: number) => {
    history.state = stack[index].state;
    location.hash = stack[index].hash;
    events.dispatchEvent(new Event('popstate'));
    events.dispatchEvent(new Event('hashchange'));
  };
  let entry!: navigation.QuietEntry;
  const dispose = navigation.bindQuietHistory(host as unknown as Window, value => { entry = value; });
  try {
    const app = useAppStore.getState();
    expect(app.currentView).toBe('purchases');
    app.navigateTo({ view: 'purchases' });
    expect(stack).toHaveLength(1);
    entry.filters.set('search', 'privado');
    function SearchFilter() {
      const [query] = navigation.useQuietHistoryState('search', '');
      return <input readOnly value={query} />;
    }
    const filter = () => renderWithIntl(<navigation.QuietEntryContext.Provider value={entry}><SearchFilter /></navigation.QuietEntryContext.Provider>);
    const first = entry;
    app.refresh();
    expect(entry).toBe(first);
    expect(filter()).toContain('value="privado"');
    history.state = { __NA: true };
    app.navigateTo({ view: 'accounts', id: 'sigiloso', childId: 'filho' });
    expect(stack[0].state).toMatchObject({ __NA: true });
    expect(filter()).toContain('value=""');
    app.clearTarget();
    app.navigateTo({ view: 'accounts', id: 'sigiloso', childId: 'outro' });
    expect(stack.map(item => item.hash)).toEqual(['#compras', '#contas', '#contas']);
    expect(JSON.stringify(stack)).not.toMatch(/privado|sigiloso|filho|outro/);
    visit(1);
    expect(useAppStore.getState().target).toEqual({ view: 'accounts', id: 'sigiloso', childId: 'filho' });
    visit(0);
    expect(entry.filters.get('search')).toBe('privado');
    expect(filter()).toContain('value="privado"');
    visit(2);
    expect(useAppStore.getState().target?.childId).toBe('outro');
    expect(stack).toHaveLength(3);
  } finally { dispose(); }
});
