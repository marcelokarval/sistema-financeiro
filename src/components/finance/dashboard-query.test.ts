/// <reference types="bun-types" />

import { expect, test } from 'bun:test';

// A consulta só usa a assinatura chamável de fetch, não métodos do runtime Bun.
const preconnect = () => {};

const previous = { from: '2026-01-01', to: '2026-01-31' };
const next = { from: '2026-02-01', to: '2026-02-28' };
const empty = { totalBalance: 0, totalCardBalance: 0, totalCardLimit: 0, monthIncome: 0, monthExpense: 0, accountBalances: [], recentTransactions: [], recentPurchases: [], expenseByCategory: [], monthlyTrend: [] };

test('envia o mesmo contrato de datas e preserva zeros do payload', async () => {
  const { fetchDashboard } = await import('./dashboard-query');
  const signal = new AbortController().signal;
  const fetcher: typeof fetch = Object.assign(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    expect(input).toBe('/api/dashboard?from=2026-01-01&to=2026-01-31');
    expect(init?.signal).toBe(signal);
    return Response.json(empty);
  }, { preconnect });
  expect(await fetchDashboard(previous, signal, fetcher)).toEqual(empty);
});

test('não transforma HTTP, conexão ou conteúdo inválido em números zerados', async () => {
  const { fetchDashboard } = await import('./dashboard-query');
  const signal = new AbortController().signal;
  const unavailable = Object.assign(async () => new Response('erro', { status: 503 }), { preconnect });
  const disconnected = Object.assign(async () => { throw new TypeError('offline'); }, { preconnect });
  const invalid = Object.assign(async () => Response.json({}), { preconnect });
  await expect(fetchDashboard(previous, signal, unavailable)).rejects.toThrow();
  await expect(fetchDashboard(previous, signal, disconnected)).rejects.toThrow();
  await expect(fetchDashboard(previous, signal, invalid)).rejects.toThrow();
});

test('a leitura conserva o mês efetivo, a composição das saídas e os IDs da origem', async () => {
  const { fetchDashboard, activityRows } = await import('./dashboard-query');
  const payload = { ...empty, expenseTransactions: 80, expensePurchases: 20, monthExpense: 100,
    monthlyTrend: [{ month: 'jan.', monthKey: '2026-01', expense: 100, income: 0 }],
    recentTransactions: [{ id: 't-1', accountId: 'a-1', account: { name: 'Conta' }, type: 'EXPENSE', description: 'Transporte', date: '2026-01-12', amount: 80 }],
  };
  const result = await fetchDashboard(previous, new AbortController().signal, Object.assign(async () => Response.json(payload), { preconnect }));
  expect(result).toEqual(payload);
  expect(activityRows(result.recentTransactions, [])[0].target).toEqual({ view: 'accounts', id: 'a-1', childId: 't-1' });
  expect(activityRows([{ ...payload.recentTransactions[0], accountId: null }], [])[0].target).toBeNull();
});

test('R2 F4 ambas as leituras de atividade conservam dia e instante, com ordenação pelo instante', async () => {
  const { fetchDashboard, fetchActivity, activityRows } = await import('./dashboard-query');
  const range = { from: '2026-11-30', to: '2026-12-01' };
  const signal = new AbortController().signal;
  const transactions = [
    { id: 'a', type: 'TRANSFER', description: 'Histórica', date: '2026-12-01T00:00:00.000Z', civilDay: '2026-11-30', amount: 12 },
    { id: 'b', type: 'TRANSFER', description: 'Nova', date: '2026-12-01T03:00:00.000Z', civilDay: '2026-12-01', amount: 13 },
  ];
  const fetcher = Object.assign(async (url: Parameters<typeof fetch>[0]) => Response.json(
    String(url).startsWith('/api/dashboard') ? { ...empty, recentTransactions: transactions }
      : String(url).startsWith('/api/transactions') ? transactions : [],
  ), { preconnect });
  const summary = await fetchDashboard(range, signal, fetcher);
  const full = await fetchActivity(range, signal, fetcher);
  for (const rows of [activityRows(summary.recentTransactions, []), full]) {
    expect(rows).toMatchObject([
      { id: 'b', date: '2026-12-01T03:00:00.000Z', civilDay: '2026-12-01' },
      { id: 'a', date: '2026-12-01T00:00:00.000Z', civilDay: '2026-11-30' },
    ]);
  }
});

test('suprime sucesso e falha atrasados mesmo quando o transporte ignora cancelamento', async () => {
  const { observeQuery } = await import('./dashboard-query');
  const staleSuccess = Promise.withResolvers<string>();
  const staleFailure = Promise.withResolvers<string>();
  const newResult = Promise.withResolvers<string>();
  const events: string[] = [];
  const load = (range: typeof previous, promise: Promise<string>) => observeQuery(
    () => promise,
    (result) => events.push(`${range.from} ${result.status}${result.status === 'ready' ? ` ${result.data}` : ''}`),
  );
  const cancelSuccess = load(previous, staleSuccess.promise);
  cancelSuccess();
  const cancelFailure = load(previous, staleFailure.promise);
  cancelFailure();
  load(next, newResult.promise);
  newResult.resolve('fevereiro');
  await newResult.promise;
  staleSuccess.resolve('janeiro');
  staleFailure.reject(new Error('falha de janeiro'));
  await Promise.allSettled([staleSuccess.promise, staleFailure.promise]);
  expect(events).toEqual(['2026-02-01 ready fevereiro']);
});

test('só expõe a resposta se ela for da solicitação ativa, inclusive voltando ao mesmo intervalo', async () => {
  const { currentDashboardResult } = await import('./dashboard-query');
  const oldRequest = { range: previous };
  const settled = { request: oldRequest, refreshCounter: 0, result: { status: 'ready' as const, data: empty } };
  expect(currentDashboardResult(oldRequest, settled, 0)).toEqual(settled.result);
  expect(currentDashboardResult({ range: next }, settled, 0)).toEqual({ status: 'loading' });
  expect(currentDashboardResult({ range: previous }, settled, 0)).toEqual({ status: 'loading' });
});

test('invalida o resultado do mesmo intervalo quando o contador externo avança', async () => {
  const { currentDashboardResult } = await import('./dashboard-query');
  const request = { range: previous };
  const result = { status: 'ready' as const, data: empty };
  const settled = { request, refreshCounter: 2, result };
  expect(currentDashboardResult(request, settled, 2)).toEqual(result);
  expect(currentDashboardResult(request, settled, 3)).toEqual({ status: 'loading' });
});

test('QUICK_FILTERS expõe chaves estáveis independentes do idioma', async () => {
  const { QUICK_FILTERS } = await import('./dashboard-query');
  expect(QUICK_FILTERS.map((item) => item.key)).toEqual(['month', 'quarter', 'halfyear', 'year', 'all']);
});

test('#12: quickRange("all") preserva início em 2000-01-01 e fim na data civil local', async () => {
  const { quickRange } = await import('./dashboard-query');
  const range = quickRange('all');
  expect(range.from).toBe('2000-01-01');
  expect(range.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(range.to >= '2026-01-01').toBe(true);
});
