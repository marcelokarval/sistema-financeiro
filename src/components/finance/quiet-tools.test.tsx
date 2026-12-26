/// <reference types="bun-types" />

import { afterEach, expect, test } from 'bun:test';
import React from 'react';
import { toast } from 'sonner';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { Button } from '@/components/ui/button';
import { Tabs } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { getMessagesForLocale } from '@/i18n/messages';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { BalanceProjection, BalanceProjectionTooltip } from './balance-projection';
import { FinancialCalendar, FinancialCalendarContent } from './financial-calendar';
import { FinancialReportsWidget } from './financial-reports';
import { ReceiptGenerator, ReceiptWorkspace } from './receipt-generator';
import { RecurringPanel, RecurringTransactionsWidget } from './recurring-transactions';
import { RecurringTransactionEditor } from './recurring-transaction-editor';
import { SmartInsights } from './smart-insights';
import { CashFlowForecast } from './cash-flow-forecast';
import { SpendingTimeline } from './spending-timeline';
import { SavingsChallenge } from './savings-challenge';
import { ExpenseBreakdown } from './expense-breakdown';
import { NetworthEvolution } from './networth-evolution';
import { DebtOverview } from './debt-overview';
import { TransactionAnalytics } from './transaction-analytics';
import { GoalsDashboard, GoalsDashboardContent } from './goals-dashboard';
import { AchievementBadges, AchievementRow } from './achievement-badges';
import { FinancialHealthScore } from './financial-health-score';
import { DashboardContent } from './dashboard-view';
import { BudgetGoalsContent, BudgetGoalsWidget } from './budget-goals';
import { SavingsGoalRow, SavingsGoalTable, SavingsView } from './savings-view';
import { SavingsGoalEditor } from './savings-goal-editor';

const original = useAppStore.getState();
const originalFetch = globalThis.fetch;
const cleanups: Array<() => void> = [];
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  useAppStore.setState(original);
  globalThis.fetch = originalFetch;
});

function replaceGlobal(name: string, value: unknown) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  cleanups.push(() => saved ? Object.defineProperty(globalThis, name, saved) : Reflect.deleteProperty(globalThis, name));
}

// Mesmo padrão dos testes do Resumo: hooks reais do consumidor, fronteiras HTTP e DOM sintéticas.
function mount<T>(component: () => T, context: unknown = null) {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const slots: unknown[] = [];
  const disposers = new Map<number, () => void>();
  const unmount = () => { disposers.forEach(dispose => dispose()); disposers.clear(); };
  cleanups.push(unmount);
  const render = () => {
    const previous = react.H;
    let i = 0;
    const effects: Array<() => void> = [];
    function effect(fn: () => void | (() => void), deps: unknown[]) {
      const index = i++;
      const old = slots[index] as unknown[] | undefined;
      slots[index] = deps;
      if (!old || !deps || deps.some((value, j) => !Object.is(value, old[j]))) effects.push(() => {
        disposers.get(index)?.();
        const dispose = fn();
        if (dispose) disposers.set(index, dispose);
      });
    }
    function memo(fn: () => unknown, deps: unknown[]) {
      const key = i++;
      const old = slots[key] as { deps: unknown[]; value: unknown } | undefined;
      if (old && deps && deps.every((value, j) => Object.is(value, old.deps[j]))) return old.value;
      const value = fn();
      slots[key] = { deps, value };
      return value;
    }
    react.H = {
      useState(initial: unknown) {
        const index = i++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (value: unknown) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
      },
      useRef: (current: unknown) => (slots[i++] ??= { current }),
      useMemo: memo, useCallback: (fn: unknown, deps: unknown[]) => memo(() => fn, deps),
      useContext: () => typeof context === 'function' ? context() : context, useId: () => 'field', useDebugValue() {},
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useLayoutEffect: effect, useEffect: effect,
    };
    try {
      const tree = component();
      for (const run of effects) run();
      return tree;
    } finally { react.H = previous; }
  };
  return Object.assign(render, { unmount });
}

function find<T extends React.ElementType>(node: React.ReactNode, type: T): React.ComponentProps<T> | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) continue;
    if (child.type === type) return child.props as React.ComponentProps<T>;
    const nested = find(child.props.children, type);
    if (nested) return nested;
  }
}

const purchase = {
  receiptType: 'purchase' as const, receiptNumber: 'PRC-ANTIGO', issuedAt: '2026-12-14T12:00:00Z',
  data: { id: 'compra&21', merchant: 'Loja R$ 9623', date: '07/11/2026', totalAmountRaw: 125.75,
    totalAmount: 'R$ 987,51', category: 'Presentes 8562', categoryColor: 'blue', card: null, notes: 'R$ 4195',
    itemsCount: 1, items: [{ name: 'Kit 3749', quantity: 1, unitPrice: 'R$ 125,75', totalPriceRaw: 125.75, totalPrice: 'R$ 987,51' }] },
};
const receiptTarget: QuietTarget = { view: 'dashboard', tool: 'receipts', receiptType: 'purchase', id: purchase.data.id };
const recurring = ['a', 'b'].map((id, i) => ({ id, description: `Mensalidade R$ ${8162 + i}`, amount: 253.4,
  nextDate: '2026-11-07T00:00:00.000Z', type: 'EXPENSE', frequency: 'YEARLY', isActive: true,
  categoryId: null, accountId: null, cardId: null, category: null, account: null, card: null }));

test('o renderer abre só a ferramenta solicitada, devolve foco e deixa assistente e agenda para seus donos', async () => {
  const { QuietTools } = await import('./quiet-tools');
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => { calls.push(url); return Response.json([]); }) as typeof fetch;
  const focus = () => calls.push('focus');
  const activeElement = { isConnected: true, focus, matches: () => false };
  replaceGlobal('document', { activeElement, body: {}, querySelector: () => null });
  for (const tool of [undefined, 'advisor', 'agenda', 'budget', 'activity'] as const) {
    original.navigateTo({ view: 'dashboard', tool });
    expect(mount(() => QuietTools())()).toBeNull();
  }
  for (const [tool, widget] of [['calendar', FinancialCalendar], ['reports', FinancialReportsWidget],
    ['projection', BalanceProjection], ['recurring', RecurringTransactionsWidget], ['receipts', ReceiptGenerator]] as const) {
    original.navigateTo({ view: 'dashboard', tool });
    const render = mount(() => QuietTools());
    const dialog = find(render(), FinanceFormDialogShell)!;
    expect(dialog.open).toBe(true);
    expect(find(dialog.children, widget)).toBeDefined();
    expect(React.Children.count(dialog.children)).toBe(1);
    dialog.onOpenChange(false);
    dialog.onCloseAutoFocus(new Event('close'));
  }
  expect(calls).toEqual(Array(5).fill('focus'));
});

test('compra fora dos vinte recentes: usa ID codificado, data civil e o mesmo total na prévia, cópia e TXT', async () => {
  const calls: string[] = [];
  const recent = Array.from({ length: 20 }, (_, i) => ({ id: `novo-${i}`, merchant: 'Nova', totalAmount: 200 }));
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return Response.json(url === '/api/purchases' ? recent : purchase);
  }) as typeof fetch;
  original.navigateTo(receiptTarget);
  const render = mount(() => ReceiptGenerator({ target: receiptTarget }));
  const viewProps = render().props;
  mount(() => ReceiptWorkspace(viewProps))(); await flush();
  expect(calls).toContain('/api/receipt?type=purchase&id=compra%2621');
  expect(calls).toContain('/api/purchases');
  const view = render();
  const html = renderWithIntl(view, 'pt');
  expect(html).toContain('07/11/2026');
  expect(html).toContain('R$ 125,75');
  let copy = '', download: Blob | undefined;
  const create = URL.createObjectURL;
  cleanups.push(() => { URL.createObjectURL = create; });
  URL.createObjectURL = blob => { download = blob as Blob; return 'blob:teste'; };
  replaceGlobal('document', { body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() {} }) });
  replaceGlobal('navigator', { clipboard: { writeText: async (text: string) => { copy = text; } } });
  await view.props.handleCopy();
  view.props.handleDownload();
  expect(copy).toContain('VALOR TOTAL:  R$ 125,75');
  expect(copy).not.toContain('987,51');
  expect(await download?.text()).toBe(copy);
  view.props.setReceiptId('outro');
  expect(render().props.receiptData).toBeNull();
});

test('recibo de transação: rejeita leitura de outro ID, permite tentar novamente e informa clipboard recusado', async () => {
  const target: QuietTarget = { view: 'dashboard', tool: 'receipts', receiptType: 'transaction', id: 't1' };
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return Response.json({ receiptType: 'transaction', receiptNumber: 'TXN-T1', issuedAt: purchase.issuedAt,
      data: { id: calls.length === 1 ? 't2' : 't1', description: 'Conta', rawType: 'EXPENSE', type: 'Despesa', amount: 'R$ 11,00',
        amountRaw: 11, date: '12/11/2026', category: 'Teste', categoryColor: 'red', notes: null, card: null } });
  }) as typeof fetch;
  const render = mount(() => ReceiptGenerator({ target }));
  render(); await flush();
  expect(render().props.receiptData).toBeNull();
  expect(renderWithIntl(render(), 'pt')).toContain('role="alert"');
  await render().props.generateReceipt();
  expect(calls).toEqual(Array(2).fill('/api/receipt?type=transaction&id=t1'));
  expect(render().props.receiptData?.data.id).toBe('t1');
  replaceGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied'); } } });
  const errors: unknown[] = [];
  const error = toast.error;
  cleanups.push(() => { toast.error = error; });
  toast.error = (message => errors.push(message)) as typeof toast.error;
  await render().props.handleCopy();
  expect(errors).toEqual(['Erro ao copiar recibo.']);
  expect(render().props.copied).toBe(false);
});

test('privacidade protege campos livres, tooltip, identificador digitado e saídas integrais', () => {
  const noop = () => {};
  for (const locale of ['pt', 'es', 'en'] as const) {
    const html = renderWithIntl(<>
      <BalanceProjectionTooltip active showValues={false} label="R$ 9263" payload={[{ name: 'Conta 6185', value: 315.12 }]} />
      <RecurringPanel recurring={recurring} loading={false} processing={false} activeCount={2} inactiveCount={0}
        monthlyIncome={0} monthlyTotal={506.8} showValues={false} openNew={noop} openEdit={noop} requestDelete={noop} toggleActive={noop} processRecurring={noop} />
      <ReceiptWorkspace receiptType="purchase" receiptId="R$ 9837" receiptData={purchase} isLoading={false} error={null}
        showValues={false} copied={false} setReceiptType={noop} setReceiptId={noop} generateReceipt={noop} handleCopy={noop} handlePrint={noop} handleDownload={noop} />
    </>, locale);
    expect(html).not.toMatch(/9263|6185|816[23]|9837|9623|8562|4195|3749|\.txt|125[,.]75|MISSING_MESSAGE/);
  }
});

test('recorrência por ID foca a segunda linha e não substitui o registro ausente nem consome intenção posterior', async () => {
  const { QuietTools } = await import('./quiet-tools');
  const pending = Promise.withResolvers<Response>();
  globalThis.fetch = (async (url: string) => url === '/api/recurring' ? pending.promise : Response.json([])) as typeof fetch;
  original.navigateTo({ view: 'dashboard', tool: 'recurring', id: 'b' });
  const dialog = mount(() => QuietTools());
  const props = find(dialog(), RecurringTransactionsWidget)!;
  const widget = mount(() => RecurringTransactionsWidget(props));
  widget();
  expect(useAppStore.getState().target?.id).toBe('b');
  pending.resolve(Response.json(recurring)); await flush();
  const panel = find(widget(), RecurringPanel)!;
  const list = mount(() => RecurringPanel(panel))();
  const rows = React.Children.toArray(find(list, 'ul')?.children) as React.ReactElement<React.ComponentProps<'li'>>[];
  expect(rows.map(row => row.props['aria-current'])).toEqual([undefined, true]);
  const focused: string[] = [];
  for (const row of rows) if (typeof row.props.ref === 'function') row.props.ref({ focus: () => focused.push(String(row.key)), scrollIntoView() {} } as unknown as HTMLLIElement);
  expect(focused).toEqual([String(rows[1].key)]);
  expect(useAppStore.getState().target).toBeNull();
  original.navigateTo(receiptTarget);
  props.onResolved?.();
  expect(useAppStore.getState().target).toEqual(receiptTarget);
  const missing = mount(() => RecurringTransactionsWidget({ target: { view: 'dashboard', tool: 'recurring', id: 'inexistente' } }));
  missing(); await flush();
  const html = renderWithIntl(missing(), 'pt');
  expect(html).toContain('role="alert"');
  expect(html).not.toContain('aria-current="true"');
});

test('recorrência: 202 exige conferência sem reenvio; valor local e data civil chegam ao POST', async () => {
  const calls: string[] = [];
  let body;
  globalThis.fetch = (async (_: string, init?: RequestInit) => {
    if (init?.method) { calls.push(init.method); body = JSON.parse(String(init.body)); return new Response(null, { status: 202 }); }
    calls.push('GET'); return Response.json([]);
  }) as typeof fetch;
  const widget = mount(() => RecurringTransactionsWidget());
  widget(); await flush(); calls.length = 0;
  find(widget(), RecurringPanel)!.openNew({ currentTarget: null } as unknown as React.MouseEvent<HTMLButtonElement>);
  const editor = () => find(widget(), RecurringTransactionEditor)!;
  editor().onFieldChange('description', 'Academia');
  editor().onFieldChange('amount', '1.234,56');
  editor().onFieldChange('nextDate', '2026-12-03');
  await editor().onSave(); await editor().onSave();
  expect(calls).toEqual(['POST']);
  expect(body).toMatchObject({ amount: 1234.56, nextDate: '2026-12-03' });
  expect(editor().open).toBe(true);
  const feedback = find(editor().feedback, QuietFeedback) ?? find(widget(), QuietFeedback);
  expect(feedback?.status).toBe('uncertain');
  await feedback?.onReadback?.();
  expect(editor().blocked).toBe(true);
  await editor().onSave();
  expect(calls).toEqual(['POST', 'GET']);
});

test('uma resposta tardia não publica recibo após trocar o tipo ou cancelar a revelação', async () => {
  const deferred = Promise.withResolvers<Response>();
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => { calls.push(url); return deferred.promise; }) as typeof fetch;
  original.setShowValues(false);
  const render = mount(() => ReceiptGenerator({ target: receiptTarget, showValues: useAppStore.getState().showValues }));
  render(); await flush();
  expect(calls).toEqual([]);
  original.setShowValues(true);
  render(); await flush();
  expect(calls).toEqual(['/api/receipt?type=purchase&id=compra%2621']);
  render().props.setReceiptType('transaction');
  deferred.resolve(Response.json(purchase)); await flush();
  expect(render().props.receiptData).toBeNull();
  expect(render().props.receiptId).toBe('');
});

test('falha de leitura de recorrências mantém intenção até retry e diferencia vazio de erro', async () => {
  const target: QuietTarget = { view: 'dashboard', tool: 'recurring', id: 'b' };
  let loaded = false;
  let resolved = 0;
  globalThis.fetch = (async (url: string) => {
    if (url === '/api/recurring' && !loaded) throw new Error('offline');
    return Response.json(url === '/api/recurring' ? recurring : []);
  }) as typeof fetch;
  const render = mount(() => RecurringTransactionsWidget({ target, onResolved: () => { resolved++; } }));
  render(); await flush();
  const panel = find(render(), RecurringPanel)!;
  expect(panel.error).toBe(true);
  expect(resolved).toBe(0);
  loaded = true; panel.onRetry?.(); await flush();
  const html = renderWithIntl(render(), 'pt');
  expect(html).toContain('aria-current="true"');
  expect(html).toContain('07/11/2026');
  expect(resolved).toBe(1);
});

test.each([200, 503])('R3 AC-READBACK: PUT %i oculto e GET 503 ao revelar não inventam uma lista vazia', async status => {
  const held = Promise.withResolvers<Response>();
  const goals = Array.from({ length: 6 }, (_, index) => ({
    id: `goal-${index}`, name: `Reserva ${8765 + index}`, description: 'Privada', isCompleted: index === 1,
    targetAmount: 1000, currentAmount: 123.45, categoryId: null, category: null, startDate: '2026-12-01', endDate: null,
  }));
  const calls: string[] = [];
  let read: 'ok' | 'failed' | 'empty' = 'ok';
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/categories') return Response.json([]);
    if (url !== '/api/budgets') throw new Error(url);
    calls.push(init?.method ?? 'GET');
    if (init?.method) return held.promise;
    if (read === 'failed') return new Response(null, { status: 503 });
    return Response.json(read === 'empty' ? [] : goals);
  }) as typeof fetch;
  const dashboard = mount(() => DashboardContent({ query: { status: 'loading' }, showValues: useAppStore.getState().showValues, retry() {} }));
  const reveal = async () => {
    original.setShowValues(true);
    const props = find(dashboard(), BudgetGoalsWidget)!;
    const widget = mount(() => BudgetGoalsWidget(props));
    widget(); await flush();
    return widget;
  };
  const initial = await reveal();
  const panel = find(initial(), BudgetGoalsContent)!;
  expect(panel.goals).toHaveLength(6);
  const sending = panel.onToggle(panel.goals[0]);
  original.setShowValues(false);
  initial.unmount();
  expect(renderWithIntl(dashboard(), 'pt')).not.toMatch(/quiet-budget-goals|Reserva 8765|123,45/);
  held.resolve(new Response(null, { status }));
  await sending;
  expect(calls).toEqual(['GET', 'PUT']);
  goals[0].isCompleted = true;
  read = 'failed';
  const current = await reveal();
  const html = () => renderWithIntl(current(), 'pt');
  const unavailable = html();
  expect(unavailable).not.toMatch(/Nenhuma meta cadastrada|0 ativas|0 concluídas|Nova Meta|Criar Meta|Reserva 8765|123,45/);
  expect(unavailable).toContain('Não foi possível carregar as metas de orçamento.');
  expect(unavailable).toContain(status === 200 ? 'Atualizar lista' : 'Conferir registro');
  expect(unavailable.match(/<button\b/g)).toHaveLength(1);
  const retry = find(current(), QuietFeedback)!.onReadback!;
  read = 'ok';
  await Promise.all([retry(), retry()]);
  expect(calls).toEqual(['GET', 'PUT', 'GET', 'GET']);
  expect(html().match(/<li\b/g)).toHaveLength(6);
  expect(html()).toContain('4 ativas · 2 concluídas');
  expect(find(current(), BudgetGoalsContent)?.blocked).toBe(false);
  read = 'empty';
  current.unmount();
  const empty = await reveal();
  const verified = renderWithIntl(empty(), 'pt');
  expect(verified).toContain('Nenhuma meta cadastrada');
  expect(verified).toContain('Criar Meta');
  expect(verified).not.toMatch(/Atualizar lista|Conferir registro|Não foi possível carregar/);
});

for (const method of ['PUT', 'DELETE'] as const) {
  for (const scenario of ['pendente', 'confirmada oculta', '503 oculta', 'GET falhou'] as const) {
    test(`R2 F2 ${method} ${scenario}: máscara remove a lista mas preserva trava e recuperação na instância atual`, async () => {
      const held = Promise.withResolvers<Response>();
      const goal = { id: 'invest', name: 'Investimento 8765', description: 'Reserva', isCompleted: false,
        targetAmount: 1000, currentAmount: 123.45, categoryId: null, category: null, startDate: '2026-12-01', endDate: null };
      const calls: string[] = [];
      let settled = false;
      let failRead = false;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        if (url === '/api/categories') return Response.json([]);
        if (url !== '/api/budgets') throw new Error(`Consulta inesperada: ${url}`);
        calls.push(init?.method ?? 'GET');
        if (init?.method) return held.promise;
        if (failRead) return new Response(null, { status: 503 });
        return Response.json(settled && method === 'DELETE' ? [] : [{ ...goal, isCompleted: settled }]);
      }) as typeof fetch;
      replaceGlobal('requestAnimationFrame', () => 1);
      replaceGlobal('cancelAnimationFrame', () => {});
      const dashboard = mount(() => DashboardContent({ query: { status: 'loading' }, showValues: useAppStore.getState().showValues, retry() {} }));
      const reveal = async () => {
        original.setShowValues(true);
        const props = find(dashboard(), BudgetGoalsWidget)!;
        const mounted = mount(() => BudgetGoalsWidget(props));
        mounted(); await flush();
        return mounted;
      };
      let widget = await reveal();
      const panel = () => find(widget(), BudgetGoalsContent)!;
      const feedback = () => find(widget(), QuietFeedback)!;
      const invoke = () => method === 'PUT' ? panel().onToggle(goal) : panel().onDelete(goal);
      const hide = () => {
        original.setShowValues(false);
        const hidden = dashboard();
        expect(find(hidden, BudgetGoalsWidget)).toBeUndefined();
        expect(renderWithIntl(hidden, 'pt')).not.toMatch(/quiet-budget-goals|8765|123,45|goal-target/);
        widget.unmount();
      };
      const sending = invoke();
      expect(panel().blocked).toBe(true);
      hide();
      const whileHidden = scenario.endsWith('oculta');
      if (!whileHidden) {
        widget = await reveal();
        expect(panel().goals[0]?.isCompleted).toBe(false);
        expect(panel().blocked).toBe(true);
        expect(feedback().status).toBe('pending');
        expect(renderWithIntl(widget(), 'pt')).toMatch(/aria-disabled="true"[^>]*>Marcar como concluída/);
        void invoke();
        expect(calls.filter(c => c !== 'GET')).toEqual([method]);
      }
      settled = true;
      failRead = scenario === 'GET falhou';
      const before = calls.length;
      held.resolve(new Response(null, { status: scenario === '503 oculta' ? 503 : 200 }));
      await sending;
      if (whileHidden) {
        expect(calls).toHaveLength(before);
        widget = await reveal();
      }
      if (scenario === '503 oculta' || failRead) {
        expect(feedback().status).toBe(failRead ? 'readback' : 'uncertain');
        expect(panel().blocked).toBe(true);
        void invoke();
        failRead = false;
        const start = calls.length;
        await feedback().onReadback?.();
        expect(calls.slice(start)).toEqual(['GET']);
      }
      expect(feedback().status).toBe(scenario === '503 oculta' ? 'checked' : 'saved');
      expect(panel().blocked).toBe(false);
      expect(panel().goals).toEqual(method === 'PUT' ? [{ ...goal, isCompleted: true }] : []);
      expect(calls.filter(c => c !== 'GET')).toEqual([method]);
    });
  }
}

type CombinedRowProps = { goal: { id: string; name: string }; isExpanded: boolean; children?: React.ReactNode };
function combinedRow(node: React.ReactNode, id: string, name?: string): React.ReactElement<CombinedRowProps> | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<CombinedRowProps>(child)) continue;
    if (child.props.goal?.id === id && (name === undefined || child.props.goal.name === name)) return child;
    const found = combinedRow(child.props.children, id, name);
    if (found) return found;
  }
}

function goalButton(row: React.ReactElement<CombinedRowProps>) {
  const rendered = mount(() => (row.type as React.FunctionComponent<CombinedRowProps>)(row.props))();
  return find(rendered as React.ReactNode, Button)!;
}

test.each(['investments', 'goals'])('R2 F3 Central conserva aba %s e expansão por registro durante recarga e evento', async tab => {
  const goal = { id: 'a', name: 'Viagem', currentAmount: 50, targetAmount: 100, progress: 50, isCompleted: false,
    startDate: '2026-01-01', endDate: null, categoryName: null, categoryColor: null };
  const summary = { totalGoals: 1, completedGoals: 0, inProgressGoals: 1, totalTargetAmount: 100,
    totalCurrentAmount: 50, overallProgress: 50, estimatedCompletion: null };
  const data = { summary, budgetGoals: [goal], savingsGoals: [], investments: [] };
  const slow = Promise.withResolvers<Response>();
  const next = Promise.withResolvers<Response>();
  const responses = [Promise.resolve(Response.json(data)), slow.promise, next.promise,
    Promise.resolve(Response.json({ ...data, budgetGoals: [], savingsGoals: [{ ...goal, type: 'SAVINGS', name: 'Outra origem' }] }))];
  globalThis.fetch = (async (url: string) => {
    if (url !== '/api/goals-dashboard') throw new Error(url);
    return responses.shift()!;
  }) as typeof fetch;
  const panel = mount(() => GoalsDashboard({ refreshCounter: useAppStore.getState().refreshVersion }));
  const render = mount(() => GoalsDashboardContent(panel().props));
  const tabs = () => find(render(), Tabs)!;
  const row = (node: React.ReactNode) => combinedRow(node, 'a');
  render(); await flush();
  tabs().onValueChange?.('goals');
  goalButton(row(render())!).onClick!({} as React.MouseEvent<HTMLButtonElement>);
  expect(row(render())!.props.isExpanded).toBe(true);
  tabs().onValueChange?.(tab);
  original.refresh();
  expect(render().props['aria-busy']).toBeTruthy();
  expect(tabs()?.value).toBe(tab);
  expect(row(render())?.props.isExpanded).toBe(true);
  original.refresh(); render();
  next.resolve(Response.json({ ...data, budgetGoals: [{ ...goal, name: 'Viagem atualizada' }] })); await flush();
  expect(tabs().value).toBe(tab);
  expect(row(render())?.props).toMatchObject({ goal: { name: 'Viagem atualizada' }, isExpanded: true });
  slow.resolve(Response.json(data)); await flush();
  expect(row(render())?.props.goal.name).toBe('Viagem atualizada');
  original.refresh(); render(); await flush();
  expect(row(render())?.props).toMatchObject({ goal: { name: 'Outra origem' }, isExpanded: false });
  expect(tabs().value).toBe(tab);
});

test('R2 F3 uma meta removida não transfere a expansão para Caixinha de mesmo ID', async () => {
  const goal = { id: 'x', name: 'Reserva', progress: 10, currentAmount: 10, targetAmount: 100, isCompleted: false };
  let removed = false;
  globalThis.fetch = Object.assign(async () => Response.json({
    summary: { totalGoals: 1, completedGoals: 0, inProgressGoals: 1, totalCurrentAmount: 10, totalTargetAmount: 100, overallProgress: 10 },
    budgetGoals: removed ? [] : [goal], savingsGoals: removed ? [{ ...goal, type: 'SAVINGS', name: 'Outra' }] : [], investments: [],
  }), { preconnect() {} });
  const panel = mount(() => GoalsDashboard({ refreshCounter: useAppStore.getState().refreshVersion }));
  const render = mount(() => GoalsDashboardContent(panel().props));
  const current = () => goalButton(combinedRow(render(), 'x')!);
  render(); await flush();
  current().onClick!({} as React.MouseEvent<HTMLButtonElement>);
  expect(current()['aria-expanded']).toBe(true);
  removed = true; original.refresh(); render(); await flush();
  expect(current()['aria-expanded']).toBe(false);
});

const achievedSavings = {
  id: 'same', name: 'Caixinha de prova', type: 'SAVINGS', currentAmount: 100, targetAmount: 100,
  progress: 100, isCompleted: true, monthlyContribution: 25, color: '#22c55e', yieldRate: 0,
  startDate: '2026-01-01', targetDate: null,
};
const savingsDashboard = {
  summary: { totalGoals: 2, completedGoals: 1, inProgressGoals: 1, totalCurrentAmount: 180,
    totalTargetAmount: 300, overallProgress: 60, estimatedCompletion: null },
  savingsGoals: [achievedSavings], investments: [],
  budgetGoals: [{ id: 'same', name: 'Orçamento sentinela', currentAmount: 80, targetAmount: 200,
    progress: 40, isCompleted: false, startDate: '2026-01-01', endDate: null, categoryName: null, categoryColor: null }],
};

test('Central ordena lista mista pelo avanço bruto sem alterar Metas recentes ou agregado', () => {
  const budget = savingsDashboard.budgetGoals[0];
  const data = {
    ...savingsDashboard,
    budgetGoals: [
      { ...budget, name: 'Orçamento 99,96', currentAmount: 99.96, targetAmount: 100, progress: 100 },
      { ...budget, id: 'invalid', name: 'Alvo inválido', currentAmount: 50, targetAmount: 0, progress: 0 },
      { ...budget, id: 'tie', name: 'Orçamento empatado', currentAmount: 99.99, targetAmount: 100, progress: 100 },
    ],
    savingsGoals: [{ ...achievedSavings, name: 'Caixinha 99,99', currentAmount: 99.99, isCompleted: false }],
  };
  const render = mount(() => GoalsDashboardContent({ data, loading: false, expandedGoal: null,
    onToggleExpand() {}, onRetry() {} }));
  const overview = renderWithIntl(render(), 'pt');
  expect(overview.indexOf('Orçamento 99,96')).toBeLessThan(overview.indexOf('Alvo inválido'));
  expect(overview).not.toContain('Caixinha 99,99');
  expect(overview).toContain('aria-valuenow="60"');
  find(render(), Tabs)!.onValueChange?.('goals');
  const html = renderWithIntl(render(), 'pt');
  expect(html.indexOf('Alvo inválido')).toBeGreaterThan(-1);
  expect(html.indexOf('Alvo inválido')).toBeLessThan(html.indexOf('Orçamento 99,96'));
  expect(html.indexOf('Orçamento 99,96')).toBeLessThan(html.indexOf('Orçamento empatado'));
  expect(html.indexOf('Orçamento empatado')).toBeLessThan(html.indexOf('Caixinha 99,99'));
  expect(renderWithIntl(combinedRow(render(), budget.id, 'Orçamento 99,96')!, 'pt')).toContain('aria-valuetext="100%"');
});

test('Central conserva expansão somente como última leitura quando GET vigente falha', async () => {
  const late = Promise.withResolvers<Response>();
  const failed = Promise.withResolvers<Response>();
  let saved = { ...achievedSavings, accountId: null, account: null, description: '', createdAt: '2026-01-01' };
  const freshSummary = { ...savingsDashboard.summary, totalTargetAmount: 400, overallProgress: 45,
    completedGoals: 0, inProgressGoals: 2 };
  let dashboardReads = 0;
  const calls: string[] = [];
  const writes: object[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url}`);
    if (url === '/api/accounts' && method === 'GET') return Response.json([]);
    if (url === '/api/savings' && method === 'GET') return Response.json([saved]);
    if (url === '/api/savings' && method === 'PUT') {
      writes.push(JSON.parse(String(init?.body)));
      saved = { ...saved, targetAmount: 200, progress: 50, isCompleted: false };
      return Response.json(saved);
    }
    if (url !== '/api/goals-dashboard' || method !== 'GET') throw new Error(`${method} ${url}`);
    if (++dashboardReads === 1) return Response.json(savingsDashboard);
    if (dashboardReads === 2) return late.promise;
    if (dashboardReads === 3) return failed.promise;
    return Response.json({ ...savingsDashboard, summary: freshSummary, savingsGoals: [saved] });
  }) as typeof fetch;
  const panel = mount(() => GoalsDashboard({ refreshCounter: useAppStore.getState().refreshVersion }));
  const render = mount(() => GoalsDashboardContent(panel().props));
  const savings = mount(SavingsView);
  const tabs = () => find(render(), Tabs);
  const row = () => combinedRow(render(), 'same', 'Caixinha de prova');
  render(); savings(); await flush();
  tabs()!.onValueChange?.('goals');
  goalButton(row()!).onClick!({} as React.MouseEvent<HTMLButtonElement>);
  expect(row()?.props.isExpanded).toBe(true);
  const table = find(savings(), SavingsGoalTable)!;
  const actions = table.actions(table.rows[0]);
  const edit = find(actions, SavingsGoalRow)!;
  edit.onEdit(null);
  find(savings(), SavingsGoalEditor)!.onFieldChange('targetAmount', '200');
  await find(savings(), SavingsGoalEditor)!.onSubmit();
  expect(writes).toEqual([{ id: 'same', targetAmount: 200 }]);
  expect(find(savings(), SavingsGoalTable)!.rows[0]).toMatchObject({ id: 'same', targetAmount: 200, isCompleted: false });
  // A fronteira simulada entrega ao store o evento de atualização após o PUT real da interface.
  original.refresh(); render();
  original.refresh(); render();
  failed.resolve(new Response(null, { status: 503 })); await flush();
  expect(tabs()?.value).toBe('goals');
  expect(row()?.props.isExpanded).toBe(true);
  expect(renderWithIntl(render(), 'pt')).toContain('role="alert"');
  expect(renderWithIntl(render(), 'pt')).toContain(getMessagesForLocale('pt').shared.feedback.lastReading);
  expect(panel().props.data).toBeNull();
  late.resolve(Response.json({ ...savingsDashboard, savingsGoals: [] })); await flush();
  expect(row()?.props.isExpanded).toBe(true);
  expect(renderWithIntl(render(), 'pt')).toContain('role="alert"');
  const previous = calls.length;
  panel().props.onRetry(); render(); await flush();
  expect(calls.slice(previous)).toEqual(['GET /api/goals-dashboard']);
  expect(row()?.props).toMatchObject({ isExpanded: true, goal: { targetAmount: 200, isCompleted: false } });
  expect(panel().props.data?.summary).toEqual(freshSummary);
  expect(panel().props.data?.budgetGoals).toEqual(savingsDashboard.budgetGoals);
  expect(calls.filter(call => !call.startsWith('GET '))).toEqual(['PUT /api/savings']);
  expect(combinedRow(render(), 'same', 'Orçamento sentinela')?.props.isExpanded).toBe(false);
  expect(renderWithIntl(render(), 'pt')).not.toContain('role="alert"');
});

test.each(['es', 'en'] as const)('Central apresenta o rótulo subcentavo no detalhe em %s', locale => {
  const data = { ...savingsDashboard, savingsGoals: [{ ...achievedSavings, currentAmount: 99.999, isCompleted: false }] };
  const render = mount(() => GoalsDashboardContent({ data, loading: false, expandedGoal: 'savings:same',
    onToggleExpand() {}, onRetry() {} }));
  find(render(), Tabs)!.onValueChange?.('goals');
  const html = renderWithIntl(combinedRow(render(), 'same', achievedSavings.name)!, locale);
  expect(html).toMatch(locale === 'es' ? /Menos de [^<]*0,01/ : /Less than [^<]*0\.01/);
});

test('Central mantém progresso inferior a 100% em Metas recentes para Caixinha aberta', () => {
  const open = { ...achievedSavings, currentAmount: 99.999, isCompleted: false, id: 'subcentavo' };
  const data = { ...savingsDashboard, savingsGoals: [open, { ...achievedSavings, name: 'Controle alcançado' }] };
  const tree = (showValues: boolean) => <GoalsDashboardContent data={data} loading={false}
    expandedGoal={null} onToggleExpand={() => {}} onRetry={() => {}} showValues={showValues} />;
  const visible = renderWithIntl(tree(true), 'pt');
  expect(visible).toMatch(/Caixinha de prova.*?99,9%/);
  expect(visible).toMatch(/Controle alcançado.*?100%/);
  expect(visible).toMatch(/Orçamento sentinela.*?40%/);
  original.setShowValues(false);
  const masked = renderWithIntl(tree(false), 'pt');
  expect(masked.replace(/<[^>]+>/g, ' ')).not.toMatch(/99,9%|100%|40%|R\$\s*\d/);
  expect(masked).not.toMatch(/aria-valuenow|aria-valuetext|progress-indicator/);
});

test.each([
  { current: 99.999, target: 100, progress: 100, aria: 99.9, visible: '99,9%', remaining: 'Menos de R$ 0,01' },
  { current: 99.99, target: 100, progress: 100, aria: 99.9, visible: '99,9%', remaining: 'R$ 0,01' },
  { current: 0.28, target: 0.29, progress: 96.6, aria: 96.6, visible: '97%', remaining: 'R$ 0,01' },
  { current: 100, target: 100, progress: 100, aria: 100, visible: '100%', remaining: 'R$ 0,00' },
])('Central preserva precisão nas linhas e detalhes de $current/$target', ({ current, target, progress, aria, visible, remaining }) => {
  const goal = { ...achievedSavings, currentAmount: current, targetAmount: target, progress, isCompleted: current === target };
  const data = { ...savingsDashboard, savingsGoals: [goal] };
  const mountContent = mount(() => GoalsDashboardContent({ data, loading: false, expandedGoal: 'savings:same',
    onToggleExpand() {}, onRetry() {}, showValues: useAppStore.getState().showValues }));
  find(mountContent(), Tabs)!.onValueChange?.('goals');
  const row = () => combinedRow(mountContent(), 'same', goal.name)!;
  const html = renderWithIntl(row(), 'pt');
  expect(html).toContain(`aria-valuenow="${aria}"`);
  expect(html).toContain(`aria-valuetext="${visible}"`);
  expect(html).toContain(`>${visible}<`);
  expect(html).toContain(`>${remaining}<`);
  const fill = /translateX\((-?[\d.]+)%\)/.exec(html);
  expect(Number(fill?.[1])).toBeCloseTo(aria - 100);
  original.setShowValues(false);
  expect(renderWithIntl(row(), 'pt')).not.toMatch(/aria-valuenow|aria-valuetext|progress-indicator|R\$\s*\d/);
});

test('Central não reutiliza respostas de idioma anterior nem inventa um primeiro resumo', async () => {
  let locale: 'pt' | 'es' = 'pt';
  const context = () => ({ locale, messages: getMessagesForLocale(locale) });
  const spanish = Promise.withResolvers<Response>();
  const portuguese = Promise.withResolvers<Response>();
  const responses = [Promise.resolve(Response.json(savingsDashboard)), spanish.promise, portuguese.promise];
  globalThis.fetch = Object.assign(async () => responses.shift()!, { preconnect() {} });
  const panel = mount(() => GoalsDashboard(), context);
  const render = mount(() => GoalsDashboardContent(panel().props), context);
  render(); await flush(); render();
  expect(find(render(), Tabs)).toBeDefined();
  locale = 'es';
  expect(find(render(), Tabs)).toBeUndefined();
  locale = 'pt';
  expect(find(render(), Tabs)).toBeUndefined();
  spanish.resolve(Response.json(savingsDashboard)); await flush();
  expect(find(render(), Tabs)).toBeUndefined();
  portuguese.resolve(new Response(null, { status: 503 })); await flush();
  expect(find(render(), Tabs)).toBeUndefined();
  expect(renderWithIntl(render(), 'pt')).toContain('role="alert"');
  expect(renderWithIntl(render(), 'pt')).not.toContain(getMessagesForLocale('pt').shared.feedback.lastReading);
});

test('F3 Saúde: a identidade do painel permanece quando a versão de leitura muda', () => {
  const score = (refreshCounter: number) => {
    const tree = mount(() => DashboardContent({ query: { status: 'loading' }, showValues: true, retry() {}, refreshCounter }))();
    const keys: Array<string | null> = [];
    function visit(node: React.ReactNode) {
      React.Children.forEach(node, child => {
        if (!React.isValidElement<{ children?: React.ReactNode }>(child)) return;
        if (child.type === FinancialHealthScore) keys.push(child.key);
        visit(child.props.children);
      });
    }
    visit(tree);
    expect(keys).toHaveLength(1);
    expect(find(tree, FinancialHealthScore)?.refreshCounter).toBe(refreshCounter);
    return keys[0];
  };
  expect(score(2)).toBe(score(1));
});

for (const [widget, url] of [
  [SmartInsights, '/api/insights'], [CashFlowForecast, '/api/forecast?months=3'],
  [SpendingTimeline, '/api/timeline?days=30'], [SavingsChallenge, '/api/savings-challenge'],
  [ExpenseBreakdown, '/api/expense-breakdown?months=6'], [NetworthEvolution, '/api/networth?months=6'],
  [DebtOverview, '/api/debts'], [TransactionAnalytics, '/api/transaction-analytics?months=6'],
  [GoalsDashboard, '/api/goals-dashboard'], [AchievementBadges, '/api/achievements'], [FinancialHealthScore, '/api/dashboard'],
] as const) {
  test(`F3 ${widget.name}: evento atualiza dados e descarta resposta tardia`, async () => {
    const stale = Promise.withResolvers<Response>();
    const calls: string[] = [];
    const reading = (amount: number) => {
      const item = { amount, totalBalance: amount, totalExpense: amount, categories: [] };
      if (widget === SmartInsights || widget === SpendingTimeline) return Response.json([item]);
      if (widget === AchievementBadges) return Response.json({ achievements: [item] });
      return Response.json(item);
    };
    globalThis.fetch = (async (path: string) => {
      calls.push(path);
      return calls.length === 2 ? stale.promise : reading(calls.length === 1 ? 100 : 300);
    }) as typeof fetch;
    const render = mount(() => {
      const props = { showValues: true, refreshCounter: useAppStore.getState().refreshVersion };
      return widget(props);
    });
    const amount = () => {
      const tree = render();
      if (widget === ExpenseBreakdown) return Number(/(\d+),00/.exec(renderWithIntl(tree, 'pt'))?.[1]);
      const { data, insights, achievements } = tree.props;
      return (insights ?? achievements ?? data)?.[0]?.amount ?? data?.totalBalance;
    };
    render(); await flush();
    expect(amount()).toBe(100);
    original.refresh(); render();
    original.refresh(); render(); await flush();
    expect(calls).toEqual([url, url, url]);
    expect(amount()).toBe(300);
    stale.resolve(reading(200)); await flush();
    expect(amount()).toBe(300);
  });
}

test.each([
  { locale: 'pt', title: 'Meta Conquistada', unlocked: 'Desbloqueada', locked: 'Bloqueada', dated: 'Desbloqueada em' },
  { locale: 'es', title: 'Meta Alcanzada', unlocked: 'Desbloqueado', locked: 'Bloqueado', dated: 'Desbloqueado el' },
  { locale: 'en', title: 'Goal Achieved', unlocked: 'Unlocked', locked: 'Locked', dated: 'Unlocked on' },
] as const)('AC-SAV-LEGACY $locale: data nula não esconde o desbloqueio nem fabrica uma data', ({ locale, title, unlocked, locked, dated }) => {
  const achievement = { id: 'meta-conquistada', title, description: 'Meta', icon: 'Award', category: 'poupanca',
    unlocked: true, progress: 100, currentValue: 1, targetValue: 1, unlockedAt: null } as const;
  const legacy = renderWithIntl(<AchievementRow achievement={achievement} />, locale);
  expect(legacy).toContain(title);
  expect(legacy).toContain(`>${unlocked}<`);
  expect(legacy).not.toContain(dated);
  expect(legacy).not.toContain('role="progressbar"');

  const native = renderWithIntl(<AchievementRow achievement={{ ...achievement, unlockedAt: '2026-12-15T12:00:00Z' }} />, locale);
  expect(native).toContain(dated);
  expect(native).toContain('2026');
  const pending = renderWithIntl(<AchievementRow achievement={{ ...achievement, unlocked: false, currentValue: 0, progress: 0 }} />, locale);
  expect(pending).toContain(`>${locked}<`);
  expect(pending).toContain('role="progressbar"');
});

test('F3 processar recorrência relê o intervalo e mantém a expansão da linha do tempo', async () => {
  let expense = 25;
  globalThis.fetch = (async (url: string) => {
    if (url === '/api/recurring/process') { expense = 80; return Response.json({ processed: 1 }); }
    if (url === '/api/timeline?days=7') return Response.json([{ date: '2026-12-14', expense }]);
    return Response.json(url === '/api/recurring' ? recurring : []);
  }) as typeof fetch;
  const timeline = mount(() => {
    const props = { showValues: true, refreshCounter: useAppStore.getState().refreshVersion };
    return SpendingTimeline(props).props;
  });
  const render = mount(() => RecurringTransactionsWidget());
  render(); timeline().onSelectDays(7); timeline(); await flush();
  timeline().onToggleDay('2026-12-14');
  expect(timeline().data[0].expense).toBe(25);
  find(render(), RecurringPanel)!.processRecurring();
  const confirm = find(find(render(), FinanceConfirmationDialogShell)!.footer, Button)!;
  await confirm.onClick!({} as React.MouseEvent<HTMLButtonElement>);
  timeline(); await flush();
  expect(timeline()).toMatchObject({ activeDays: 7, expandedDay: '2026-12-14', data: [{ date: '2026-12-14', expense: 80 }] });
});

test('processamento exige revelação e confirmação do efeito antes de gerar lançamentos', async () => {
  const requests: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method) requests.push(`${init.method} ${url}`);
    return Response.json(url === '/api/recurring' ? recurring : []);
  }) as typeof fetch;
  original.setShowValues(false);
  const render = mount(() => RecurringTransactionsWidget({ showValues: useAppStore.getState().showValues }));
  render(); await flush();
  find(render(), RecurringPanel)!.processRecurring();
  expect(requests).toEqual([]);
  const decision = useAppStore.getState().revealRequest;
  expect(decision).not.toBeNull();
  original.resolveReveal(decision!, true);
  const confirmation = find(render(), FinanceConfirmationDialogShell)!;
  expect(confirmation.open).toBe(true);
  expect(renderWithIntl(<>{confirmation.description}</>, 'pt')).toContain('saldo');
  confirmation.onOpenChange(false);
  expect(requests).toEqual([]);
  find(render(), RecurringPanel)!.processRecurring();
  const confirm = find(find(render(), FinanceConfirmationDialogShell)!.footer, Button)!;
  const click = () => confirm.onClick!({} as React.MouseEvent<HTMLButtonElement>);
  await Promise.all([click(), click()]);
  expect(requests).toEqual(['POST /api/recurring/process']);
  expect(find(render(), FinanceConfirmationDialogShell)!.open).toBe(false);
});

for (const [locale, message] of [
  ['pt', '0 lançamentos registrados.'],
  ['es', '0 movimientos registrados.'],
  ['en', '0 entries recorded.'],
] as const) {
  test(`recorrências (${locale}): processar zero informa a contagem registrada, sem inferir pendências`, async () => {
    const messages: unknown[] = [];
    const success = toast.success;
    cleanups.push(() => { toast.success = success; });
    toast.success = (text => messages.push(text)) as typeof toast.success;
    globalThis.fetch = Object.assign(async (url: unknown) => Response.json(
      url === '/api/recurring/process' ? { processed: 0 } : url === '/api/recurring' ? recurring : [],
    ), { preconnect() {} });
    original.setShowValues(true);
    const render = mount(() => RecurringTransactionsWidget(), { locale, messages: getMessagesForLocale(locale) });
    render(); await flush();
    find(render(), RecurringPanel)!.processRecurring();
    const confirmation = find(render(), FinanceConfirmationDialogShell)!;
    await find(confirmation.footer, Button)!.onClick!({} as React.MouseEvent<HTMLButtonElement>);
    await flush();
    expect(messages).toEqual([message]);
  });
}

test('a máscara exige revelação antes de montar arquivos e gráficos interativos', async () => {
  const { QuietTools } = await import('./quiet-tools');
  original.setShowValues(false);
  for (const tool of ['receipts', 'reports', 'projection'] as const) {
    original.navigateTo({ view: 'dashboard', tool });
    const renderer = mount(() => QuietTools());
    const dialog = find(renderer(), FinanceFormDialogShell)!;
    expect(renderWithIntl(<>{dialog.children}</>, 'pt')).toContain('Mostrar valores');
    expect(find(dialog.children, ReceiptGenerator)).toBeUndefined();
    expect(find(dialog.children, BalanceProjection)).toBeUndefined();
    expect(find(dialog.children, FinancialReportsWidget)).toBeUndefined();
  }
});

test('confirmação seguida de falha no GET oferece só releitura, sem perder o bloqueio no retry', async () => {
  const calls: string[] = [];
  let loaded = true;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url !== '/api/recurring') return Response.json([]);
    calls.push(init?.method ?? 'GET');
    if (init?.method) return Response.json({ ...recurring[1], isActive: false });
    return loaded ? Response.json(recurring) : new Response(null, { status: 503 });
  }) as typeof fetch;
  const render = mount(() => RecurringTransactionsWidget());
  render(); await flush();
  const toggle = find(render(), RecurringPanel)!.toggleActive;
  loaded = false;
  await toggle(recurring[1]);
  const feedback = find(render(), QuietFeedback)!;
  expect(feedback.status).toBe('readback');
  expect(find(render(), RecurringPanel)!.blocked).toBe(true);
  await toggle(recurring[1]);
  loaded = true;
  await feedback.onReadback?.();
  expect(calls).toEqual(['GET', 'PUT', 'GET', 'GET']);
  expect(find(render(), QuietFeedback)?.status).toBe('saved');
});

test('uma abertura posterior já consumida não recebe o foco de fechamento da anterior', async () => {
  const { QuietTools } = await import('./quiet-tools');
  let focused = false;
  replaceGlobal('document', { activeElement: { isConnected: true, focus: () => { focused = true; }, matches: () => false },
    body: {}, querySelector: () => null });
  original.navigateTo({ view: 'dashboard', tool: 'calendar' });
  const render = mount(() => QuietTools());
  const previous = find(render(), FinanceFormDialogShell)!;
  previous.onOpenChange(false);
  original.navigateTo({ view: 'dashboard', tool: 'reports' });
  render(); render();
  expect(useAppStore.getState().target).toBeNull();
  previous.onCloseAutoFocus(new Event('close'));
  expect(focused).toBe(false);
});

test('ação antiga não copia, imprime nem baixa após ocultar os valores', async () => {
  globalThis.fetch = Object.assign(async () => Response.json(purchase), { preconnect() {} });
  const render = mount(() => ReceiptGenerator({ target: receiptTarget }));
  render(); await flush();
  const receipt = render().props;
  expect(receipt.receiptData).toBeTruthy();
  const outputs: string[] = [];
  replaceGlobal('window', { open() { outputs.push('print'); } });
  replaceGlobal('navigator', { clipboard: { writeText: async () => { outputs.push('copy'); } } });
  replaceGlobal('document', { createElement() { outputs.push('txt'); } });
  original.setShowValues(false);
  await receipt.handleCopy(); receipt.handleDownload(); receipt.handlePrint();
  expect(outputs).toEqual([]);
});

test('a própria atualização não solicita a mesma lista duas vezes, mas o socket atualiza e preserva o rascunho', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url !== '/api/recurring') return Response.json([]);
    calls.push(init?.method ?? 'GET');
    return Response.json(init?.method ? {} : recurring);
  }) as typeof fetch;
  const render = mount(() => RecurringTransactionsWidget({ refreshCounter: useAppStore.getState().refreshVersion }));
  render(); await flush();
  await find(render(), RecurringPanel)!.toggleActive(recurring[0]);
  render(); await flush();
  expect(calls).toEqual(['GET', 'PUT', 'GET']);
  find(render(), RecurringPanel)!.openEdit(recurring[1], { currentTarget: null } as unknown as React.MouseEvent<HTMLButtonElement>);
  const editor = () => find(render(), RecurringTransactionEditor)!;
  expect(editor().form.nextDate).toBe('2026-11-07');
  editor().onFieldChange('description', 'novo título');
  original.refresh(); render(); await flush();
  expect(calls).toEqual(['GET', 'PUT', 'GET', 'GET']);
  expect(editor().form.description).toBe('novo título');
});

test('navegar sem intenção explícita não reabre ferramenta antiga ao voltar ao Resumo', async () => {
  const { QuietTools } = await import('./quiet-tools');
  original.navigateTo({ view: 'dashboard', tool: 'calendar' });
  const render = mount(() => QuietTools());
  expect(find(render(), FinancialCalendar)).toBeDefined();
  original.setCurrentView('accounts');
  expect(render()).toBeNull();
  original.setCurrentView('dashboard');
  expect(render()).toBeNull();
});

for (const editSchedule of [false, true]) {
  test(`PUT parcial: ${editSchedule ? 'envia data civil e valor alterados' : 'renomear preserva precisão e avanço concorrente'}`, async () => {
    const first = { ...recurring[1], amount: 70.125, accountId: 'conta', categoryId: 'anterior' };
    let server = first;
    const writes: unknown[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url !== '/api/recurring') return Response.json([]);
      if (!init?.method) return Response.json([server]);
      const patch = JSON.parse(String(init.body));
      writes.push([init.method, patch]);
      server = { ...server, ...patch };
      return Response.json(server);
    }) as typeof fetch;
    const render = mount(() => RecurringTransactionsWidget({ refreshCounter: useAppStore.getState().refreshVersion }));
    render(); await flush();
    const panel = () => find(render(), RecurringPanel)!;
    const editor = () => find(render(), RecurringTransactionEditor)!;
    panel().openEdit(first, { currentTarget: null } as unknown as React.MouseEvent<HTMLButtonElement>);
    if (editSchedule) {
      editor().onFieldChange('nextDate', '2027-01-01');
      editor().onFieldChange('amount', '1.234,56');
      editor().onFieldChange('accountId', '');
    } else {
      editor().onFieldChange('description', 'Nome corrigido');
    }
    server = { ...server, nextDate: '2027-11-07T03:00:00Z', categoryId: 'atual' };
    original.refresh(); render(); await flush();
    expect(panel().recurring[0].nextDate).toBe('2027-11-07T03:00:00Z');
    await editor().onSave();
    expect(writes).toEqual([['PUT', editSchedule
      ? { id: 'b', nextDate: '2027-01-01', amount: 1234.56, accountId: null }
      : { id: 'b', description: 'Nome corrigido' }]]);
    expect(panel().recurring[0]).toMatchObject({ categoryId: 'atual',
      amount: editSchedule ? 1234.56 : 70.125, nextDate: editSchedule ? '2027-01-01' : '2027-11-07T03:00:00Z' });
  });
}

for (const response of [200, 503]) {
  test(`pausa PUT ${response}: fechar, voltar e remontar preserva a trava e a conferência na lista atual`, async () => {
    const { QuietTools } = await import('./quiet-tools');
    const result = Promise.withResolvers<Response>();
    const calls: string[] = [];
    let active = true;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url !== '/api/recurring') return Response.json([]);
      calls.push(init?.method ?? 'GET');
      if (init?.method) return result.promise;
      return Response.json([{ ...recurring[0], isActive: active }]);
    }) as typeof fetch;
    const shell = mount(() => QuietTools());
    const reopen = async () => {
      original.navigateTo({ view: 'dashboard', tool: 'recurring' });
      shell();
      const props = find(shell(), RecurringTransactionsWidget)!;
      const render = mount(() => RecurringTransactionsWidget(props));
      render(); await flush();
      return render;
    };
    let widget = await reopen();
    const panel = () => find(widget(), RecurringPanel)!;
    const feedback = () => find(widget(), QuietFeedback)!;
    const write = panel().toggleActive(recurring[0]);
    find(shell(), FinanceFormDialogShell)!.onOpenChange(false);
    widget.unmount();
    expect(shell()).toBeNull();
    widget = await reopen();
    expect(feedback().status).toBe('pending');
    expect(panel().blocked).toBe(true);
    void panel().toggleActive(recurring[0]);
    expect(calls.filter(c => c === 'PUT')).toHaveLength(1);
    active = false;
    result.resolve(new Response(null, { status: response }));
    await write;
    if (response === 503) {
      expect(feedback().status).toBe('uncertain');
      original.navigateTo({ view: 'accounts' });
      shell(); expect(shell()).toBeNull(); widget.unmount();
      active = true;
      widget = await reopen();
      expect(feedback().status).toBe('uncertain');
      expect(panel().blocked).toBe(true);
      await panel().toggleActive(recurring[0]);
      active = false;
      const before = calls.length;
      await feedback().onReadback?.();
      expect(calls.slice(before)).toEqual(['GET']);
    }
    expect(calls.filter(c => c === 'PUT')).toHaveLength(1);
    expect(panel().recurring[0].isActive).toBe(false);
    expect(feedback().status).toBe(response === 503 ? 'checked' : 'saved');
  });
}

// O shell persiste; a cada abertura a lista tem estado e ciclo de efeitos próprios.
// O transporte ignora cancelamento para testar também respostas entregues fora de ordem.
async function recurringSession(empty = false) {
  const { QuietTools } = await import('./quiet-tools');
  const calls: string[] = [];
  const reads: ReturnType<typeof Promise.withResolvers<Response>>[] = [];
  const write = Promise.withResolvers<Response>();
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method) {
      calls.push(`${init.method} ${url}`);
      return write.promise;
    }
    if (url !== '/api/recurring') return Response.json([]);
    calls.push('GET');
    if (calls.length === 1) return Response.json(empty ? [] : recurring);
    const response = Promise.withResolvers<Response>();
    reads.push(response);
    return response.promise;
  }) as typeof fetch;
  const shell = mount(() => QuietTools());
  function open() {
    original.navigateTo({ view: 'dashboard', tool: 'recurring' });
    shell();
    const props = find(shell(), RecurringTransactionsWidget)!;
    const render = mount(() => RecurringTransactionsWidget({ ...props, refreshCounter: useAppStore.getState().refreshVersion }));
    render();
    return render;
  }
  let render = open();
  await flush();
  function close() {
    find(shell(), FinanceFormDialogShell)!.onOpenChange(false);
    render.unmount();
    original.navigateTo({ view: 'accounts' });
    expect(shell()).toBeNull();
  }
  const panel = () => find(render(), RecurringPanel)!;
  return {
    calls, write, reads, panel, close, open: () => { render = open(); },
    reload() { original.refresh(); render(); },
    html: () => renderWithIntl(render(), 'pt'),
    feedback: () => find(render(), QuietFeedback)!,
    editor: () => find(render(), RecurringTransactionEditor)!,
    toggle: () => panel().toggleActive(recurring[0]),
  };
}

const paused = { ...recurring[0], isActive: false, description: 'Assinatura pausada' };
const unavailable = () => new Response(null, { status: 503 });

for (const reopen of [true, false]) {
  const source = reopen ? 'reabertura' : 'recarga';
  test(`R14 Recorrências: ${source} expira o sucesso anterior antes do GET 503`, async () => {
    const session = await recurringSession();
    session.write.resolve(Response.json(paused));
    const saving = session.toggle(); await flush();
    session.reads[0].resolve(Response.json([paused])); await saving;
    expect(session.html()).toContain('Gravado. Lista atualizada.');
    if (reopen) { session.close(); session.open(); } else session.reload();
    expect(session.html()).not.toContain('Gravado. Lista atualizada.');
    session.reads[1].resolve(unavailable()); await flush();
    expect(session.html()).toContain('Não foi possível carregar');
    expect(session.html()).not.toContain('Lista atualizada.');
    session.panel().onRetry!();
    session.reads[2].resolve(Response.json([paused])); await flush();
    expect(session.panel().recurring).toEqual([paused]);
    expect(session.calls).toEqual(['GET', 'PUT /api/recurring', 'GET', 'GET', 'GET']);
  });

  for (const ok of [true, false]) for (const oldFirst of [true, false]) {
    test(`R14 Recorrências: ${source} ${ok ? 200 : 503}, GET antigo chega ${oldFirst ? 'antes' : 'depois'}`, async () => {
      const session = await recurringSession();
      session.write.resolve(Response.json(paused));
      void session.toggle(); await flush();
      if (reopen) { session.close(); await flush(); session.open(); } else session.reload();
      const [old, current] = session.reads;
      const stale = () => old.resolve(ok ? unavailable() : Response.json(recurring));
      if (oldFirst) stale();
      await flush();
      expect(session.feedback().status).toBe('refreshing');
      expect(session.panel().blocked).toBe(true);
      expect(session.html()).not.toMatch(/Atualizar lista|Tentar novamente|Não foi possível|Lista atualizada/);
      await session.toggle();
      current.resolve(ok ? Response.json([paused]) : unavailable()); await flush();
      const check = () => {
        expect(session.panel().loading).toBe(false);
        expect(session.panel().error).toBe(!ok);
        expect(session.panel().blocked).toBe(!ok);
        if (ok) {
          expect(session.panel().recurring).toEqual([paused]);
          expect(session.html()).not.toMatch(/Atualizar lista|Tentar novamente|Atualizando|Não foi possível/);
        } else {
          expect(session.html()).toContain('Gravado. Não foi possível atualizar');
          expect(session.html().match(/Atualizar lista|Tentar novamente/g)).toEqual(['Atualizar lista']);
        }
      };
      check();
      if (!oldFirst) { stale(); await flush(); check(); }
      if (!ok) {
        void session.feedback().onReadback!();
        session.reads[2].resolve(Response.json([paused])); await flush();
        expect(session.panel().blocked).toBe(false);
        expect(session.panel().recurring).toEqual([paused]);
      }
      expect(session.calls).toEqual(['GET', 'PUT /api/recurring', 'GET', 'GET', ...ok ? [] : ['GET']]);
    });
  }
}

test('R14 Recorrências: primeiro POST retira o vazio durante a releitura, falha e recuperação', async () => {
  const session = await recurringSession(true);
  const created = { ...recurring[0], description: 'Academia', amount: 35, frequency: 'MONTHLY' };
  expect(session.html()).toContain('Nenhuma transação recorrente');
  expect(session.panel().blocked).toBe(false);
  session.panel().openNew({ currentTarget: null } as unknown as React.MouseEvent<HTMLButtonElement>);
  session.editor().onFieldChange('description', created.description);
  session.editor().onFieldChange('amount', '35,00');
  const save = session.editor().onSave;
  void save(); await save();
  session.write.resolve(Response.json(created, { status: 201 })); await flush();
  const noEmpty = () => expect(session.html()).not.toMatch(/Nenhuma transação recorrente|Nova transação recorrente|0 registros|0 \/ 0|R\$\s*0,00/);
  expect(session.html()).toContain('Gravado. Atualizando'); noEmpty();
  session.reads[0].resolve(unavailable()); await flush();
  expect(session.html()).toContain('Atualizar lista'); noEmpty();
  const retry = session.feedback().onReadback!;
  void retry(); await retry(); noEmpty();
  session.reads[1].resolve(Response.json([created])); await flush();
  expect(session.html()).toContain('Academia');
  expect(session.panel().blocked).toBe(false);
  expect(session.calls).toEqual(['GET', 'POST /api/recurring', 'GET', 'GET']);
});

test('R14 Recorrências: confirmação com ferramenta fechada retoma a atualização apenas na nova lista', async () => {
  const session = await recurringSession();
  const saving = session.toggle(); session.close();
  session.write.resolve(Response.json(paused)); await saving;
  expect(session.calls).toEqual(['GET', 'PUT /api/recurring']);
  session.open();
  expect(session.feedback().status).toBe('refreshing');
  session.reads[0].resolve(Response.json([paused])); await flush();
  expect(session.panel().blocked).toBe(false);
  expect(session.panel().recurring).toEqual([paused]);
  expect(session.calls).toEqual(['GET', 'PUT /api/recurring', 'GET']);
});

test('R14 Recorrências: recarga não confere POST incerto nem libera o rascunho já conferido', async () => {
  const session = await recurringSession(true);
  session.panel().openNew({ currentTarget: null } as unknown as React.MouseEvent<HTMLButtonElement>);
  session.editor().onFieldChange('description', 'Academia');
  session.editor().onFieldChange('amount', '35,00');
  void session.editor().onSave(); session.reload();
  session.reads[0].resolve(Response.json([])); await flush();
  expect(session.feedback().status).toBe('pending');
  session.write.resolve(unavailable()); await flush();
  session.reload(); session.reads[1].resolve(Response.json(recurring)); await flush();
  expect(session.html()).toContain('Conferir registro');
  expect(session.editor().blocked).toBe(true);
  void session.feedback().onReadback!();
  session.reads[2].resolve(Response.json(recurring)); await flush();
  expect(session.feedback().status).toBe('checked');
  session.reload(); session.reads[3].resolve(unavailable()); await flush();
  expect(session.html()).not.toContain('Lista atualizada.');
  expect(session.editor().blocked).toBe(true);
  await session.editor().onSave();
  expect(session.calls).toEqual(['GET', 'POST /api/recurring', 'GET', 'GET', 'GET', 'GET']);
});

test('recibo foca na abertura e na geração explícita, sem roubar o foco durante refresh ou resposta tardia', async () => {
  let refreshCounter = 0;
  let request = Promise.withResolvers<Response>();
  const id = {}, picker = {}, preview = { focus() { doc.activeElement = preview; } };
  const doc = { activeElement: id };
  replaceGlobal('document', doc);
  globalThis.fetch = Object.assign(async () => request.promise, { preconnect() {} });
  const render = mount(() => ReceiptGenerator({ target: receiptTarget, refreshCounter }));
  render().props.receiptRef.current = preview;
  request.resolve(Response.json(purchase)); await flush(); render();
  expect(doc.activeElement).toBe(preview);
  doc.activeElement = picker;
  request = Promise.withResolvers<Response>();
  refreshCounter++; render();
  request.resolve(Response.json({ ...purchase, receiptNumber: 'NOVA-LEITURA' })); await flush();
  expect(render().props.receiptData.receiptNumber).toBe('NOVA-LEITURA');
  expect(doc.activeElement).toBe(picker);
  request = Promise.withResolvers<Response>();
  const slow = render().props.generateReceipt(); render();
  doc.activeElement = id;
  request.resolve(Response.json(purchase)); await slow; render();
  expect(doc.activeElement).toBe(id);
  request = Promise.withResolvers<Response>();
  const manual = render().props.generateReceipt(); render();
  request.resolve(Response.json(purchase)); await manual; render();
  expect(doc.activeElement).toBe(preview);
});

test('refresh durante a abertura do recibo não adota o seletor recém-focado como origem', async () => {
  let refreshCounter = 0;
  const first = Promise.withResolvers<Response>();
  const next = Promise.withResolvers<Response>();
  const picker = {}, doc = { activeElement: {} };
  replaceGlobal('document', doc);
  globalThis.fetch = Object.assign(async () => refreshCounter ? next.promise : first.promise, { preconnect() {} });
  const render = mount(() => ReceiptGenerator({ target: receiptTarget, refreshCounter }));
  render().props.receiptRef.current = { focus() { doc.activeElement = {}; } };
  doc.activeElement = picker;
  refreshCounter++; render();
  next.resolve(Response.json(purchase)); await flush(); render();
  first.resolve(Response.json({ ...purchase, receiptNumber: 'ANTIGO' })); await flush();
  expect(render().props.receiptData.receiptNumber).toBe('PRC-ANTIGO');
  expect(doc.activeElement).toBe(picker);
});

function recentPicker(tree: React.ReactNode) {
  function locate(node: React.ReactNode): React.ComponentProps<typeof Select> | undefined {
    for (const el of React.Children.toArray(node)) {
      if (!React.isValidElement<React.ComponentProps<typeof Select>>(el)) continue;
      if (el.type === Select && find(el.props.children, SelectTrigger)?.id?.endsWith('-receipt-picker')) return el.props;
      const match = locate(el.props.children);
      if (match) return match;
    }
  }
  const picker = locate(tree)!;
  const trigger = find(picker?.children, SelectTrigger);
  const items = React.Children.toArray(find(picker?.children, SelectContent)?.children)
    .filter((el): el is React.ReactElement<React.ComponentProps<typeof SelectItem>> =>
      React.isValidElement<React.ComponentProps<typeof SelectItem>>(el) && el.type === SelectItem && !el.props.disabled);
  return { picker, trigger, items, content: find(picker?.children, SelectContent) };
}

// O portal não monta no SSR. Executar o handler de teclado do item Radix instalado
// com os callbacks do seletor real; a prova de foco DOM pertence à integração.
function pressEnter(item: React.ComponentProps<typeof SelectItem>, picker: React.ComponentProps<typeof Select>) {
  const primitive = SelectItem(item);
  const component = primitive.type as unknown as { render: (props: unknown, ref: null) => React.ReactNode };
  const tree = mount(() => component.render(primitive.props, null), { ...picker, searchRef: { current: '' } })();
  function activate(node: React.ReactNode): boolean {
    for (const child of React.Children.toArray(node)) {
      if (!React.isValidElement<React.ComponentProps<'div'>>(child)) continue;
      if (child.props.role === 'option' && child.props.onKeyDown) {
        child.props.onKeyDown({ key: 'Enter', defaultPrevented: false } as React.KeyboardEvent<HTMLDivElement>);
        return true;
      }
      if (activate(child.props.children)) return true;
    }
    return false;
  }
  expect(activate(tree)).toBe(true);
}

const recentRows = [
  { id: 'a', description: 'Conta A', amount: 51 },
  { id: 'b', description: 'Conta B', amount: 72 },
];

async function openRecentPicker(receiptId = '') {
  let refreshCounter = 0, receiptType = 'transaction', showValues = true;
  const selected: string[] = [];
  const noop = () => {};
  let request = Promise.withResolvers<Response>();
  globalThis.fetch = Object.assign(async () => request.promise, { preconnect() {} });
  const render = mount(() => ReceiptWorkspace({ receiptType, refreshCounter, showValues, receiptId,
    setReceiptType: noop, setReceiptId: value => selected.push(value), receiptData: null, isLoading: false,
    error: null, copied: false, generateReceipt: noop, handleCopy: noop, handleDownload: noop, handlePrint: noop }));
  render(); request.resolve(Response.json(recentRows)); await flush();
  recentPicker(render()).picker.onOpenChange?.(true);
  const { trigger, items } = recentPicker(render());
  const focused = items[1];
  expect(focused.props.value).toBe('b');
  focused.props.onFocus?.({} as React.FocusEvent<HTMLDivElement>);
  return { render, selected, focused, trigger,
    refresh(type = receiptType) {
      request = Promise.withResolvers<Response>();
      receiptType = type; refreshCounter++;
      return recentPicker(render());
    },
    async finish(rows: unknown[]) { request.resolve(Response.json(rows)); await flush(); return recentPicker(render()); },
    mask() { showValues = false; return render(); },
  };
}

test('recibos: o GET da mesma origem conserva a segunda opção focada e Enter escolhe seu ID', async () => {
  const ui = await openRecentPicker();
  const pending = ui.refresh();
  expect(pending.items.map(item => item.props.value)).toEqual(['a', 'b']);
  expect(pending.items[1].key).toBe(ui.focused.key);
  expect(pending.picker.open).toBe(true);
  const fresh = await ui.finish([recentRows[1], recentRows[0]]);
  expect(fresh.picker.open).toBe(true);
  expect(fresh.items[1].key).toBe(ui.focused.key);
  expect(fresh.items[1].props.children).toContain('Conta B');
  pressEnter(fresh.items[1].props, fresh.picker);
  expect(ui.selected).toEqual(['b']);
  const closed = recentPicker(ui.render());
  expect(closed.picker.open).toBe(false);
  expect(closed.items.map(item => item.props.value)).toEqual(['b', 'a']);
});

for (const target of ['listbox', 'dialog', 'item selecionado'] as const) {
test(`recibos: restaura B visível após o Radix focar o ${target} na atualização, e Enter escolhe B`, async () => {
  const frames = new Map<number, FrameRequestCallback>();
  replaceGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(1, fn); return 1; });
  replaceGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const doc: { activeElement: unknown; body: object } = { activeElement: null, body: {} };
  replaceGlobal('document', doc);
  const ui = await openRecentPicker('a');
  const dialog = { matches: () => false };
  const checked = { matches: () => true };
  const option = {
    isConnected: true, visible: false,
    scrollIntoView() { this.visible = true; },
    focus(options?: FocusOptions) { doc.activeElement = option; if (!options?.preventScroll) this.visible = true; },
  };
  const content = { isConnected: true, ownerDocument: doc, querySelector: () => option, contains: (node: unknown) => node === checked };
  const before = recentPicker(ui.render());
  expect(before.picker.value).toBe('a');
  const ref = before.content?.ref;
  if (ref && typeof ref !== 'function') ref.current = content as unknown as HTMLDivElement;
  const trigger = before.trigger?.ref;
  if (trigger && typeof trigger !== 'function') trigger.current = { closest: () => dialog } as unknown as HTMLButtonElement;
  doc.activeElement = option;
  ui.refresh();
  const fresh = await ui.finish(target === 'listbox' ? [recentRows[1]] : target === 'dialog'
    ? [recentRows[0], { ...recentRows[1], description: 'Zebra' }]
    : [{ ...recentRows[0], description: 'Xisto' }, recentRows[1]]);
  expect(fresh.picker.open).toBe(true);
  expect(fresh.picker.value).toBe(target === 'listbox' ? '' : 'a');
  doc.activeElement = target === 'listbox' ? content : target === 'dialog' ? dialog : checked;
  frames.forEach(fn => fn(0));
  expect(doc.activeElement).toBe(option);
  expect(option.visible).toBe(true);
  const focused = fresh.items.find(item => 'data-receipt-focus' in item.props && item.props['data-receipt-focus'] === '')!;
  expect(focused.props.value).toBe('b');
  pressEnter(focused.props, fresh.picker);
  expect(ui.selected).toEqual(['b']);
});
}

test('recibos: o índice de typeahead do Radix usa a descrição nova e descarta o prefixo antigo', async () => {
  const ui = await openRecentPicker('a');
  let item = ui.focused;
  function mountItem() {
    return mount(() => {
      const primitive = SelectItem(item.props);
      const component = primitive.type as unknown as { render: (props: unknown, ref: null) => React.ReactElement<{
        onItemTextChange: (node: { textContent: string }) => void;
        children: React.ReactElement<{ value: string; textValue: string }>;
      }> };
      return component.render(primitive.props, null).props;
    }, { value: 'a' });
  }
  let renderItem = mountItem();
  renderItem().onItemTextChange({ textContent: String(item.props.children) });
  expect(renderItem().children.props.textValue).toStartWith('Conta B');
  ui.refresh();
  const fresh = await ui.finish([recentRows[0], { ...recentRows[1], description: 'Zebra' }]);
  item = fresh.items[1];
  expect(item.props.children).toContain('Zebra');
  if (item.key !== ui.focused.key) renderItem = mountItem();
  renderItem().onItemTextChange({ textContent: String(item.props.children) });
  const registration = renderItem().children.props;
  expect(registration.value).toBe('b');
  expect(registration.textValue).toStartWith('Zebra');
  expect(registration.textValue).not.toStartWith('Conta B');
});

test('recibos: ausência da opção focada fecha o seletor sobre o mesmo acionador, sem escolher outro ID', async () => {
  const ui = await openRecentPicker();
  ui.refresh();
  const fresh = await ui.finish([recentRows[0]]);
  expect(fresh.picker.open).toBe(false);
  expect(fresh.trigger?.id).toBe(ui.trigger?.id);
  expect(fresh.trigger?.disabled).not.toBe(true);
  expect(fresh.items.map(item => item.props.value)).toEqual(['a']);
  expect(ui.selected).toEqual([]);
});

test('recibos: trocar a origem descarta opções antigas mesmo com IDs iguais; a máscara desmonta o seletor', async () => {
  const ui = await openRecentPicker();
  expect(ui.refresh('purchase').items).toHaveLength(0);
  const fresh = await ui.finish([{ id: 'b', merchant: 'Loja 9876', totalAmount: 9876 }]);
  expect(fresh.picker.open).toBe(false);
  expect(fresh.items[0].props.children).toContain('Loja 9876');
  fresh.picker.onOpenChange?.(true);
  const hidden = ui.mask();
  expect(find(hidden, Select)).toBeUndefined();
  expect(renderWithIntl(hidden, 'pt')).not.toContain('9876');
});

test('calendário: uma compra registrada é evento de saída, sem obrigação ou pagamento inferido', () => {
  const noop = () => {};
  const date = '2026-11-19';
  const data = {
    days: [{ date, dayOfWeek: 'qui', income: 0, expense: 125.75, events: [
      { id: 'compra', type: 'purchase' as const, description: 'Mercado', amount: -125.75, isRecurring: false },
    ] }],
    summary: { totalUpcoming: 1, totalBills: 1, totalIncome: 0, totalExpense: 125.75,
      nextPaymentDate: date, upcomingBiggestExpense: { description: 'Mercado', amount: 125.75, date } },
  };
  for (const [locale, count, first, formatted] of [
    ['pt', 'Eventos de saída', 'Próxima saída', '19/11/2026'],
    ['es', 'Eventos de salida', 'Próxima salida', '19/11/2026'],
    ['en', 'Outflow events', 'Next outflow', '11/19/2026'],
  ] as const) {
    const render = () => renderWithIntl(<FinancialCalendarContent data={data} loading={false} activeDays={30}
      currentMonth={new Date(2026, 10, 11)} selectedDate={date} onSelectDays={noop} onSelectDate={noop}
      setCurrentMonth={noop} onToday={noop} fetchData={noop} showValues={useAppStore.getState().showValues} />, locale);
    original.setShowValues(true);
    const html = render();
    expect(html).toContain('Mercado');
    expect(html).not.toMatch(/contas a pagar|pagamento|cuentas por pagar|próximos? pagos?|bills to pay|payment/i);
    expect(html).toContain(count);
    expect(html).toContain(first);
    original.setShowValues(false);
    const hidden = render();
    expect(hidden).toContain(`${count}</dt>`);
    expect(hidden).toMatch(/<dd[^>]*>1<\/dd>/);
    expect(hidden).toContain(formatted);
    expect(hidden).not.toMatch(/125[,.]75/);
  }
});
