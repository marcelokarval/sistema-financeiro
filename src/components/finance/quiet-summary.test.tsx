/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import React from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { MonthlyBudgetEditor } from './monthly-budget-editor';
import { DashboardContent, DashboardView } from './dashboard-view';
import { QuietFlow } from './quiet-flow';
import { QuietActivity } from './quiet-activity';
import * as dashboard from './dashboard-query';
import * as agenda from './upcoming-bills';
import * as budget from './monthly-budget-tracker';

const range = { from: '2026-11-16', to: '2026-12-14' };
const transaction = { id: 'txn', accountId: 'conta', account: { name: 'Banco' }, type: 'EXPENSE', description: 'Saída 8131', date: '2026-12-05', amount: 80 };
const purchase = { id: 'nota', merchant: 'Loja 8111', date: '2026-12-06', totalAmount: 20, items: [] };
const data = {
  totalBalance: 18240, totalCardBalance: 125, totalCardLimit: 1000,
  monthIncome: 200, monthExpense: 100, expenseTransactions: 80, expensePurchases: 20,
  accountBalances: [{ accountId: 'conta', accountName: 'Banco 8754', balance: 18240, accountColor: 'blue' }],
  recentTransactions: [transaction], recentPurchases: [purchase], expenseByCategory: [],
  monthlyTrend: [{ month: 'dez.', monthKey: '2026-12', income: 200, expense: 100 }],
};
const long = { ...data, monthlyTrend: [{ month: 'nov.', monthKey: '2026-11', income: 710, expense: 201 }, ...data.monthlyTrend] };
const summary = (fixture = data, visible = true) => renderWithIntl(
  <DashboardContent query={{ status: 'ready', data: fixture }} range={fixture === data ? { ...range, from: '2026-12-01' } : range} showValues={visible} retry={() => {}} />,
  'pt',
);

test('atalhos focáveis antes da posição e agenda antes da análise no fluxo de leitura móvel', () => {
  const html = renderWithIntl(<DashboardView />, 'pt');
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  for (const id of ['activity', 'budget', 'agenda']) expect(html.indexOf(`aria-controls="${id}"`)).toBeGreaterThan(0);
  const labels = ['Agora', 'A pagar', 'No período', 'Atividade do período', 'Ferramentas'];
  const positions = labels.map(label => html.indexOf(`>${label}<`));
  expect(positions.every((index, i) => index > (positions[i - 1] ?? 0))).toBe(true);
});

test('um mês compara barras monetárias na mesma escala e informa composição e escopo', () => {
  const html = summary();
  expect(html.match(/role="progressbar"/g)).toHaveLength(2);
  expect(html).toContain('aria-valuetext="R$ 100,00"');
  expect(html).toContain('aria-valuemax="200"');
  expect(html).toContain('Saldo atual em contas ativas');
  expect(html).toContain('Transações de saída e compras');
  expect(html).not.toContain('<polyline');
});

test('intervalo parcial separa o início mensal do recorte dos totais e da amostra', () => {
  const html = summary(long);
  expect(html.match(/<polyline/g)).toHaveLength(2);
  expect(html).toContain('stroke-dasharray');
  expect(html).toContain('<table');
  expect(html).toContain('01/11/2026');
  expect(html).toContain('16/11/2026');
  expect(html).toContain('R$ 710,00');
  expect(html).toContain('+R$ 100,00');
  expect(html).toContain('Amostra');
  expect(html.indexOf('Loja 8111')).toBeLessThan(html.indexOf('Saída 8131'));
  expect(html).toContain('data-quiet-focus="activity-transaction-txn"');
});

test('máscara remove dados livres, gráficos, tabela, percentuais e títulos financeiros', () => {
  for (const fixture of [data, long]) {
    const html = summary(fixture, false);
    expect(html).not.toMatch(/8131|8111|8754|18\.240|<polyline|role="progressbar"|<table|\d+%|tooltip/i);
    expect(html).toContain('data-quiet-focus="activity-transaction-txn"');
  }
});

test('limite calcula consumo real com barra limitada, folga e nome protegido', () => {
  expect(budget).toHaveProperty('BudgetRow');
  const render = (spent: number, showValues: boolean) => renderWithIntl(<budget.BudgetRow
    budget={{ id: 'limite', categoryId: 'cat', categoryName: 'Cultura 9021', categoryColor: '', categoryIcon: '', amount: 500,
      spent, remaining: 500 - spent, percentage: spent > 500 ? 100 : 20, isOverBudget: spent > 500 }}
    showValues={showValues} onEdit={() => {}} onDelete={() => {}} />, 'pt');
  const excess = render(1299, true);
  expect(excess).toContain('260% utilizado');
  expect(excess).toContain('R$ 799,00 acima do limite');
  expect(excess).toContain('aria-valuenow="100"');
  expect(excess).toContain('aria-valuetext="260%');
  expect(render(100, true)).toContain('R$ 400,00 de folga');
  expect(render(1299, false)).not.toMatch(/9021|1\.299|799|260|progressbar/);
});

const bill = { id: 'filho', recordId: 'pai', childId: 'filho', type: 'installment' as const, installmentNumber: 7, installmentCount: 10,
  dueDate: '2026-12-12T00:00:00.000Z', daysUntilDue: -1, status: 'overdue' as const, source: 'Plano', title: 'Casa 8754', amount: 1250 };

test('aviso de atraso precede os detalhes, distingue hoje e preserva o dia civil e a máscara', () => {
  const bills = [bill, { ...bill, id: 'outro', childId: 'outro', daysUntilDue: 0, status: 'urgent' as const, dueDate: '2026-12-13', title: 'Outro' }];
  const render = (visible: boolean) => renderWithIntl(<agenda.UpcomingBillsPanel query={{ status: 'ready', data: {
    bills, summary: { thisWeek: { count: 2, amount: 2500 }, thisMonth: { count: 2, amount: 2500 }, totalAmount: 2500 },
  } }} showValues={visible} refresh={() => {}} />, 'pt');
  const html = render(true);
  expect(html).toContain('1 em atraso');
  expect(html.indexOf('1 em atraso')).toBeLessThan(html.indexOf('Casa 8754'));
  expect(html).toContain('Hoje');
  expect(html).toContain('12/12/2026');
  expect(html).toContain('7/10');
  expect(render(false)).not.toMatch(/8754|1\.250|2\.500/);
});

test('roteamento só abre a parcela correspondente e usa o ID real do cartão e da recorrência', () => {
  expect(agenda).toHaveProperty('billTarget');
  expect(agenda.billTarget(bill)).toEqual({ view: 'installments', id: 'pai', childId: 'filho' });
  expect(agenda.billTarget({ ...bill, type: 'consortium' })).toEqual({ view: 'consortiums', id: 'pai', childId: 'filho' });
  expect(agenda.billTarget({ ...bill, childId: undefined })).toBeNull();
  expect(agenda.billTarget({ ...bill, recordId: undefined })).toBeNull();
  expect(agenda.billTarget({ ...bill, type: 'card', id: 'card-c', recordId: 'c' })).toEqual({ view: 'cards', id: 'c' });
  expect(agenda.billTarget({ ...bill, type: 'recurring', recordId: 'r' })).toEqual({ view: 'dashboard', tool: 'recurring', id: 'r' });
});

test.each([
  ['pt', 'Empréstimo', 'Financiamento', 'Ativo', 'Contemplado', 'Em atraso'],
  ['es', 'Préstamo', 'Financiamiento', 'Activo', 'Adjudicado', 'Con atraso'],
  ['en', 'Loan', 'Financing', 'Active', 'Awarded', 'Overdue'],
] as const)('agenda %s traduz tipo e estado cadastrado do pai sem confundi-los com atraso da parcela', (locale, loan, financing, active, awarded, late) => {
  const bills = [
    { ...bill, source: 'LOAN', parentStatus: 'ACTIVE' },
    { ...bill, id: 'f', childId: 'f', source: 'FINANCING', parentStatus: 'ACTIVE' },
    { ...bill, type: 'consortium' as const, source: 'Consórcio', parentStatus: 'CONTEMPLATED' },
  ];
  const html = renderWithIntl(<agenda.AgendaDetails data={{ bills, summary: { thisWeek: { count: 3, amount: 3750 }, thisMonth: { count: 3, amount: 3750 }, totalAmount: 3750 } }}
    navigate={() => {}} showValues={false} />, locale);
  expect(html).not.toMatch(/LOAN|FINANCING|ACTIVE|CONTEMPLATED|8754/);
  for (const label of [loan, financing, active, awarded, late]) expect(html).toContain(label);
});

test('intenção de compras aceita só intervalos civis completos e ordenados', () => {
  expect(dashboard).toHaveProperty('isPurchaseRangeTarget');
  const intent = { view: 'purchases' as const, ...range };
  expect(dashboard.isPurchaseRangeTarget(intent)).toBe(true);
  for (const invalid of [null, { view: 'purchases' }, { ...intent, view: 'accounts' }, { ...intent, to: '2026-02-30' },
    { ...intent, to: '2026-10-30' }, { ...intent, from: '2026-01-01T23:59:00Z' }, { ...intent, from: 3 }]) {
    expect(dashboard.isPurchaseRangeTarget(invalid)).toBe(false);
  }
});

test('consulta completa não usa os dez recentes nem inclui compras de outro intervalo ou disfarça fonte indisponível', async () => {
  expect(dashboard).toHaveProperty('fetchActivity');
  const signal = new AbortController().signal;
  const fetcher = Object.assign(async (url: RequestInfo | URL) => {
    if (String(url) === '/api/purchases?from=2026-11-16&to=2026-12-14') return Response.json([purchase]);
    expect(String(url)).toBe('/api/transactions?from=2026-11-16&to=2026-12-14');
    return Response.json(Array.from({ length: 12 }, (_, i) => ({ ...transaction, id: `t${i}` })));
  }, { preconnect() {} });
  const rows = await dashboard.fetchActivity(range, signal, fetcher);
  expect(rows).toHaveLength(13);
  expect(rows[0].target).toEqual({ view: 'purchases', id: 'nota' });
  expect(rows.at(-1)?.target).toEqual({ view: 'accounts', id: 'conta', childId: 't11' });
  const broken = Object.assign(async (url: RequestInfo | URL) => String(url) === '/api/purchases?from=2026-11-16&to=2026-12-14' ? new Response('', { status: 503 }) : Response.json([transaction]), { preconnect() {} });
  await expect(dashboard.fetchActivity(range, signal, broken)).rejects.toThrow();
});

function summaryHarness() {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const slots: unknown[] = [];
  const cleanups: Array<() => void> = [];
  function render(component: () => React.ReactNode) {
    const saved = react.H;
    let i = 0;
    const effects: Array<() => void | (() => void)> = [];
    react.H = {
      useState(initial: unknown) {
        const key = i++;
        if (!(key in slots)) slots[key] = typeof initial === 'function' ? initial() : initial;
        return [slots[key], (value: unknown) => { slots[key] = typeof value === 'function' ? value(slots[key]) : value; }];
      },
      useRef: (current: unknown) => (slots[i++] ??= { current }),
      useMemo: (fn: () => unknown) => fn(), useCallback: (fn: unknown) => fn,
      useContext: () => null, useId: () => 'field', useDebugValue() {},
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useEffect(fn: () => void, deps: unknown[]) {
        const previous = slots[i] as unknown[] | undefined;
        slots[i++] = deps;
        if (!previous || deps.some((value, j) => value !== previous[j])) effects.push(fn);
      },
    };
    try {
      const tree = component();
      for (const effect of effects) { const dispose = effect(); if (dispose) cleanups.push(dispose); }
      function find<T extends React.ElementType>(type: T, node: React.ReactNode = tree): React.ComponentProps<T> | undefined {
        for (const child of React.Children.toArray(node)) {
          if (!React.isValidElement<{ children?: React.ReactNode }>(child)) continue;
          if (child.type === type) return child.props as React.ComponentProps<T>;
          if (child.props.children) { const nested = find(type, child.props.children); if (nested) return nested; }
        }
      }
      return { tree, find, header: find(budget.BudgetHeader)!, editor: find(MonthlyBudgetEditor)!, feedback: find(QuietFeedback) };
    } finally { react.H = saved; }
  }
  return { render, dispose: () => cleanups.forEach(dispose => dispose()) };
}

type Element = React.ReactElement<Record<string, any>>;
function findNode(node: React.ReactNode, predicate: (el: Element) => boolean): Element | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Element['props']>(child)) continue;
    if (predicate(child)) return child;
    const nested = findNode(child.props.children, predicate);
    if (nested) return nested;
  }
}

for (const supersede of [false, true]) {
  test(`composição em fechamento sobrevive à releitura sem reutilizar totais; outra intenção: ${supersede}`, () => {
    const dashboardUI = summaryHarness();
    const flowUI = summaryHarness();
    const previous = useAppStore.getState();
    const calls: (string | QuietTarget)[] = [];
    const trigger = { isConnected: true, focus: () => calls.push('focus') };
    const render = (query: dashboard.QueryResult<dashboard.DashboardData>, period = range) => {
      const page = dashboardUI.render(() => DashboardContent({
        query, range: period, retry() {}, showValues: true, refreshCounter: useAppStore.getState().refreshVersion,
      }));
      const props = page.find(QuietFlow);
      if (!props) {
        // A desmontagem real desconecta o acionador e executa o cleanup do efeito.
        trigger.isConnected = false;
        flowUI.dispose();
        return null;
      }
      return flowUI.render(() => QuietFlow(props));
    };
    try {
      useAppStore.setState({ currentView: 'dashboard', target: null, navigateTo: target => { calls.push(target); } });
      const ready = { status: 'ready' as const, data };
      const opener = findNode(render(ready)!.tree, el => el.props['data-quiet-focus'] === 'summary-expenses')!;
      opener.props.ref.current = trigger;
      opener.props.onClick();
      const dialog = render(ready)!.find(FinanceFormDialogShell)!;
      expect(dialog.open).toBe(true);
      (dialog.footer as Element).props.onClick();
      const closing = render(ready)!.find(FinanceFormDialogShell)!;
      expect(closing.open).toBe(false);
      previous.refresh();
      const updating = render({ status: 'loading' }, { from: '2026-12-01', to: '2026-12-31' });
      if (supersede) {
        previous.navigateTo({ view: 'dashboard', tool: 'agenda' });
        previous.clearTarget();
      }
      expect(calls).toEqual([]);
      const close = updating?.find(FinanceFormDialogShell) ?? closing;
      close.onCloseAutoFocus({ preventDefault() {} } as Event);
      close.onCloseAutoFocus({ preventDefault() {} } as Event);
      expect(calls).toEqual(supersede ? [] : ['focus', { view: 'purchases', ...range }]);
      const source = findNode(updating?.tree, el => el.props['data-quiet-focus'] === 'summary-expenses');
      expect(source?.props.ref).toBe(opener.props.ref);
      expect(source?.props.disabled).not.toBe(true);
      const pending = renderWithIntl(<>{updating?.tree}{close.children}</>, 'pt');
      expect(pending).toContain('Carregando resumo');
      expect(pending).not.toMatch(/R\$|progressbar|polyline/);
    } finally {
      dashboardUI.dispose(); flowUI.dispose(); useAppStore.setState(previous, true);
    }
  });
}

test.each([['2026-12-01', '01/12/2026'], ['2026-11-30', '30/11/2026']] as const)(
  'R2 F4 atividade completa exibe o dia %s do servidor sem deslocar Compra', async (civilDay, label) => {
    const fixture = summaryHarness();
    const original = globalThis.fetch;
    const date = '2026-12-01T00:00:00.000Z';
    const component = () => QuietActivity({ range, refreshCounter: 0, showValues: true, query: { status: 'ready', data } });
    try {
      globalThis.fetch = (async (url: string) => Response.json(url.startsWith('/api/purchases')
        ? [{ ...purchase, date }] : [{ ...transaction, date, civilDay, type: 'TRANSFER' }])) as typeof fetch;
      const opener = findNode(fixture.render(component).tree, el => el.type === 'button' && el.props.ref)!;
      opener.props.onClick();
      fixture.render(component);
      await new Promise(resolve => setTimeout(resolve, 0));
      const dialog = fixture.render(component).find(FinanceFormDialogShell)!;
      expect(dialog.open).toBe(true);
      const html = renderWithIntl(<>{dialog.children}</>, 'pt');
      expect(html).toContain(`${label} · Transferência`);
      expect(html).toContain('01/12/2026 · Compra');
    } finally { fixture.dispose(); globalThis.fetch = original; }
  });

for (const surface of ['agenda', 'activity', 'composition'] as const) {
  for (const supersede of [false, true]) {
    test(`${surface}: fecha portal antes de focar e navegar, intenção superada: ${supersede}`, async () => {
      const fixture = summaryHarness();
      const list = summaryHarness();
      const previous = useAppStore.getState();
      const original = globalThis.fetch;
      const documentBefore = Object.getOwnPropertyDescriptor(globalThis, 'document');
      const elementBefore = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
      const calls: (string | QuietTarget)[] = [];
      const button = { isConnected: true, focus: () => calls.push('focus'), matches: () => false };
      const component = () => surface === 'composition' ? QuietFlow({ data, range, showValues: true })
        : surface === 'activity' ? QuietActivity({ range, refreshCounter: 0, showValues: true, query: { status: 'ready', data } })
          : agenda.UpcomingBillsPanel({ showValues: true, refresh() {}, query: { status: 'ready', data: { bills: [bill],
            summary: { thisWeek: { count: 1, amount: 1250 }, thisMonth: { count: 1, amount: 1250 }, totalAmount: 1250 } } } });
      try {
        useAppStore.setState({ currentView: 'dashboard', target: null, navigateTo: target => { calls.push(target); } });
        globalThis.fetch = (async (url: string) => Response.json(url.startsWith('/api/purchases') ? [purchase] : [])) as typeof fetch;
        const opener = findNode(fixture.render(component).tree, el => el.type === 'button' && el.props.ref)!;
        opener.props.ref.current = button;
        Object.defineProperty(globalThis, 'document', { value: { activeElement: button }, configurable: true });
        Object.defineProperty(globalThis, 'HTMLElement', { value: Object, configurable: true });
        opener.props.onClick({ currentTarget: button });
        fixture.render(component);
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        const dialog = fixture.render(component).find(FinanceFormDialogShell)!;
        expect(dialog.open).toBe(true);
        if (surface === 'composition') (dialog.footer as Element).props.onClick();
        else if (surface === 'agenda') {
          const details = findNode(dialog.children, el => el.type === agenda.AgendaDetails)!;
          details.props.navigate({ view: 'installments', id: 'pai', childId: 'filho' });
        } else {
          const items = findNode(dialog.children, el => el.props.rows)!;
          const rendered = list.render(() => (items.type as React.FunctionComponent)(items.props) as React.ReactNode);
          const row = findNode(rendered.tree, el => el.props.safeSlots)!;
          row.props.safeSlots.actions.props.onClick();
        }
        expect(calls).toEqual([]);
        const closing = fixture.render(component).find(FinanceFormDialogShell)!;
        expect(closing.open).toBe(false);
        if (supersede) {
          previous.navigateTo({ view: 'dashboard', tool: 'budget' });
          previous.clearTarget();
        }
        closing.onCloseAutoFocus({ preventDefault() {} } as Event);
        closing.onCloseAutoFocus({ preventDefault() {} } as Event);
        const target: QuietTarget | dashboard.PurchaseRangeTarget = surface === 'composition' ? { view: 'purchases', ...range } : surface === 'activity'
          ? { view: 'purchases', id: 'nota' } : { view: 'installments', id: 'pai', childId: 'filho' };
        expect(calls).toEqual(supersede ? [] : ['focus', target]);
      } finally {
        if (documentBefore) Object.defineProperty(globalThis, 'document', documentBefore); else Reflect.deleteProperty(globalThis, 'document');
        if (elementBefore) Object.defineProperty(globalThis, 'HTMLElement', elementBefore); else Reflect.deleteProperty(globalThis, 'HTMLElement');
        fixture.dispose(); list.dispose(); globalThis.fetch = original; useAppStore.setState(previous, true);
      }
    });
  }
}

test.each([201, 202, 408, 503])('limite local bloqueia duplo envio e separa gravação de conferência após HTTP %i', async status => {
  const original = globalThis.fetch;
  const fixture = summaryHarness();
  const render = () => fixture.render(() => budget.MonthlyBudgetTracker());
  const writes: unknown[] = [];
  const save = Promise.withResolvers<Response>();
  let reads = 0;
  try {
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url === '/api/categories') return Response.json([{ id: 'cat', name: 'Casa', type: 'EXPENSE' }]);
      if (init?.method === 'POST') { writes.push(JSON.parse(String(init.body))); return save.promise; }
      return ++reads === 2 ? new Response('', { status: 503 }) : Response.json({ budgets: [] });
    }) as typeof fetch;
    render();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    render().header.openCreateDialog();
    const draft = render().editor;
    draft.onFieldChange('categoryId', 'cat');
    draft.onFieldChange('amount', '1.299,50');
    const { onSubmit } = render().editor;
    const requests = [onSubmit(), onSubmit()];
    save.resolve(Response.json({ id: 'created' }, { status }));
    await Promise.all(requests);
    expect(writes).toEqual([expect.objectContaining({ categoryId: 'cat', amount: 1299.5 })]);
    if (status === 201) {
      expect(render().feedback?.status).toBe('readback');
      await render().feedback?.onReadback?.();
      expect(render().feedback?.status).toBe('saved');
    } else {
      expect(render().editor.status).toBe('uncertain');
      expect(reads).toBe(1);
      await render().editor.onSubmit();
      await render().editor.onReadback?.();
      expect(render().editor.status).toBe('uncertain');
      await render().editor.onReadback?.();
      expect(render().editor.status).toBe('checked');
      await render().editor.onSubmit();
    }
    expect(reads).toBe(3);
    expect(writes).toHaveLength(1);
  } finally { fixture.dispose(); globalThis.fetch = original; }
});
