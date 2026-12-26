/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import React from 'react';
import Page, { applySearchSelection } from '@/app/page';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading, QuietTable } from '@/components/shared/quiet-layout';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { AccountsView } from './accounts-view';
import { BudgetGoalEditor } from './budget-goal-editor';
import { BudgetGoalsContent, BudgetGoalsWidget } from './budget-goals';
import { CardsView } from './cards-view';
import { CategoriesView } from './categories-view';
import { ConsortiumDetail, ConsortiumTable, ConsortiumsView } from './consortiums-view';
import { DashboardContent, DashboardView } from './dashboard-view';
import { InstallmentEntries, InstallmentPortfolio, InstallmentsView } from './installments-view';
import { InvestmentPortfolio, InvestmentsView } from './investments-view';
import { PurchasesView } from './purchases-view';
import { QuietPurchaseDetail } from './quiet-purchase-detail';
import { SavingsView } from './savings-view';
import { bindQuietHistory, QuietEntryContext, Sidebar, type QuietEntry } from './sidebar';

type Node = React.ReactElement<Record<string, any>>;
function find(tree: React.ReactNode, match: (node: Node) => boolean): Node | undefined {
  for (const node of React.Children.toArray(tree)) {
    if (!React.isValidElement<Node['props']>(node)) continue;
    if (match(node)) return node;
    const found = find(node.props.children, match);
    if (found) return found;
  }
}

// Como nas suítes de domínio, executar os hooks da própria tela. O shell só precisa dos
// efeitos de layout (navegação, densidade e foco); não iniciar o socket no teste.
function mount(shell: boolean | 'composition' = false) {
  const hooks: any[] = [];
  const cleanup = new Map<number, () => void>();
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function render<T>(create: () => T, entry?: QuietEntry) {
    const saved = react.H;
    const effects: (() => void)[] = [];
    let i = 0;
    const changed = (deps?: unknown[]) => {
      const previous = hooks[i];
      hooks[i++] = deps;
      return !previous || !deps || deps.some((value, index) => value !== previous[index]);
    };
    const effect = (fn: () => void | (() => void), deps?: unknown[]) => {
      const key = i;
      if (changed(deps)) effects.push(() => {
        cleanup.get(key)?.(); cleanup.delete(key);
        const dispose = fn();
        if (dispose) cleanup.set(key, dispose);
      });
    };
    react.H = {
      useContext: (ctx: unknown) => ctx === AppIntlBridgeContext ? { locale: 'pt', messages: getMessagesForLocale('pt') }
        : ctx === QuietEntryContext ? entry : (ctx as { _currentValue: unknown })._currentValue,
      useState(initial: unknown) {
        const key = i++;
        if (!(key in hooks)) hooks[key] = typeof initial === 'function' ? initial() : initial;
        return [hooks[key], (next: unknown) => { hooks[key] = typeof next === 'function' ? next(hooks[key]) : next; }];
      },
      useRef: (current: unknown) => (hooks[i++] ??= { current }),
      useCallback(fn: unknown, deps: unknown[]) { if (changed(deps)) hooks[i] = fn; return hooks[i++]; },
      useMemo: (fn: () => unknown) => fn(), useDebugValue() {},
      useSyncExternalStore: (_: unknown, snapshot: () => unknown) => snapshot(),
      useLayoutEffect: shell === 'composition' ? () => {} : effect, useEffect: shell ? () => {} : effect,
    };
    try {
      const result = create();
      effects.forEach(run => run());
      return result;
    } finally { react.H = saved; }
  }
  return { render, unmount() { cleanup.forEach(dispose => dispose()); cleanup.clear(); } };
}

const destinations = {
  accounts: () => AccountsView({ refreshCounter: useAppStore.getState().refreshVersion, onLaunchClose() {} }),
  installments: InstallmentsView, consortiums: ConsortiumsView, investments: InvestmentsView,
  purchases: PurchasesView, categories: CategoriesView, savings: SavingsView,
};

test('R13 Resumo: desmonta conteúdo sensível, limpa a medição externa e restaura ao revelar', () => {
  const saved = useAppStore.getState();
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const span = { textContent: '-R$ 378k' };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    getElementById: (id: string) => id === 'recharts_measurement_span' ? span : null,
  } });
  const view = mount(true);
  const child = <figure className="recharts-wrapper" aria-label="Saldo 98765" title="Saldo 98765">
    <figcaption>Saldo 98765</figcaption><span aria-valuetext="98765">R$ 98765</span>
  </figure>;
  const render = (visible: boolean) => {
    saved.setShowValues(visible);
    const tree = view.render(() => DashboardView({ children: child }));
    return renderWithIntl(tree, 'pt');
  };
  try {
    expect(render(true)).toContain('aria-label="Saldo 98765"');
    expect(span.textContent).toBe('-R$ 378k');
    const hidden = render(false);
    expect(hidden).not.toMatch(/98765|recharts-wrapper/);
    expect(hidden).toContain('Mostrar valores');
    expect(span.textContent).toBe('');
    expect(render(true)).toContain('aria-valuetext="98765"');
  } finally {
    view.unmount(); useAppStore.setState(saved, true);
    if (doc) Object.defineProperty(globalThis, 'document', doc); else Reflect.deleteProperty(globalThis, 'document');
  }
});
type Destination = keyof typeof destinations;
const holdings = ['a', 'b'].map(id => ({
  id, description: `Plano ${id}`, type: 'LOAN', totalAmount: 500, monthlyValue: 500, installmentCount: 1,
  paidInstallments: 0, interestRate: 0, status: 'ACTIVE', isActive: true, startDate: '2026-01-01',
  cardId: null, categoryId: null, metrics: { paidAmount: 0, remainingAmount: 500, overdueCount: 0 },
  nextInstallment: { id: `${id}1`, installmentNumber: 1, dueDate: '2027-01-01', amount: 500 },
}));
const collections = {
  accounts: ['a', 'b'].map(id => ({ id, name: `Conta ${id}`, type: 'BANK', balance: 500, isActive: true, color: 'blue', icon: 'wallet' })),
  installments: holdings,
  consortiums: holdings.map(plan => ({ ...plan, group: 'Grupo 1', quota: 'Cota 1', administrator: 'Adm',
    accountId: null, nextAssemblyDate: null, assembliesAttended: 0, fundedAmount: 0, monthlyPayment: 500 })),
  investments: holdings.map(({ id, description }) => ({ id, name: description, type: 'CDB', investedAmount: 200, currentBalance: 300, yieldRate: 0 })),
  purchases: [{ id: 'a', merchant: 'Feira', totalAmount: 42, date: '2026-12-01', cardId: 'c', card: { id: 'c', name: 'Azul' }, notes: '', items: [] }],
  categories: [{ id: 'a', name: 'Casa', type: 'EXPENSE', icon: 'tag', color: 'blue', isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', _count: { purchases: 1, transactions: 0,
      monthlyBudgets: 0, recurringTransactions: 0, investments: 0, installmentPlans: 0, consortiums: 0, budgetGoals: 0 } }],
  savings: [{ id: 'a', name: 'Viagem', type: 'SAVINGS', targetAmount: 500, currentAmount: 200, monthlyContribution: 45,
    yieldRate: 0, description: '', targetDate: null, account: null, accountId: null, color: 'green', isCompleted: false, createdAt: '2026-01-01' }],
};

const statementRows = [
  { id: 'a1', accountId: 'a', description: 'Salário Mensal' },
  { id: 'b1', accountId: 'b', description: 'Salário Mensal' },
  { id: 'a2', accountId: 'a', description: 'Bônus' },
].map(row => ({ ...row, account: collections.accounts.find(a => a.id === row.accountId),
  date: '2026-12-01', amount: 100, type: 'INCOME', notes: null, category: null, categoryId: null }));

// Só o navegador e o transporte são sintéticos. A entrada sobrevive à desmontagem da tela.
function visit(view: Destination) {
  const original = useAppStore.getState();
  const oldFetch = globalThis.fetch;
  const doc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null } });
  const history = {
    state: {}, hash: '#resumo',
    replaceState(state: object, _: string, hash: string) { this.state = state; this.hash = hash; },
    pushState(state: object, _: string, hash: string) { this.replaceState(state, _, hash); },
  };
  const host = Object.assign(new EventTarget(), { location: history, history });
  let entry!: QuietEntry;
  let screen = mount();
  const dispose = bindQuietHistory(host as unknown as Window, value => { entry = value; });
  const calls: string[] = [];
  let held: Promise<Response> | undefined;
  let heldDetail: Promise<Response> | undefined;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === `/api/${view}`) return held ?? Response.json(collections[view]);
    if (view === 'accounts' && url.startsWith('/api/transactions') && !url.includes('?from=')) {
      const id = new URL(url, 'http://localhost').searchParams.get('accountId');
      return heldDetail ?? Response.json(statementRows.filter(row => !id || row.accountId === id));
    }
    if (url.startsWith('/api/installments?') || url.startsWith('/api/consortiums/installments?')) {
      const id = url.split('=').at(-1)!;
      const rows = [{ id: `${id}1`, [view === 'installments' ? 'installmentPlanId' : 'consortiumId']: id, number: 1,
        amount: 500, dueDate: '2027-01-01', paidDate: null, status: 'PENDING', notes: '', assemblyDate: null, assemblyResult: '' }];
      return Response.json(view === 'installments' ? { ...holdings.find(row => row.id === id), installments: rows } : rows);
    }
    return Response.json([]);
  }) as typeof fetch;
  const render = () => screen.render(destinations[view], entry);
  const settle = async () => {
    render(); await new Promise(resolve => setTimeout(resolve, 0));
    render(); await new Promise(resolve => setTimeout(resolve, 0));
    return render();
  };
  const snapshot = () => ({ state: history.state, hash: history.hash });
  const restore = (saved: ReturnType<typeof snapshot>) => {
    Object.assign(history, saved);
    host.dispatchEvent(new Event('popstate'));
    host.dispatchEvent(new Event('hashchange'));
  };
  const leave = () => {
    if (useAppStore.getState().currentView !== 'dashboard') useAppStore.getState().navigateTo({ view: 'dashboard' });
    screen.unmount(); screen = mount();
  };
  return { calls, snapshot, restore, leave, render, settle,
    hold(response?: Promise<Response>) { held = response; },
    holdDetail(response?: Promise<Response>) { heldDetail = response; },
    dispose() {
      screen.unmount(); dispose(); globalThis.fetch = oldFetch; useAppStore.setState(original, true);
      if (doc) Object.defineProperty(globalThis, 'document', doc); else Reflect.deleteProperty(globalThis, 'document');
    },
  };
}

function statementState(tree: React.ReactElement) {
  const filters = find(tree, node => node.type === QuietFilters)?.props;
  const html = renderWithIntl(tree);
  return {
    title: find(tree, node => node.type === QuietHeading)?.props.title,
    search: filters?.search,
    ids: Array.from(html.matchAll(/data-quiet-focus="transaction-([^"]+)"/g), match => match[1]),
  };
}

function focusedTransaction(tree: React.ReactElement) {
  const focused: string[] = [];
  const list = find(tree, n => n.props['aria-labelledby'] === 'account-transactions');
  React.Children.forEach(list?.props.children, row => {
    const trigger = row.props.description.props;
    trigger.ref({ focus() { focused.push(trigger['data-quiet-focus']); } });
  });
  return focused;
}

function chooseStatement(tree: React.ReactElement, id: 'a' | 'b' | 'all') {
  if (id === 'all') {
    const controls = find(tree, node => node.props.titleId === 'account-list')!.props.controls;
    find(controls, node => node.props.children === 'Extrato de todas as contas')!.props.onClick();
  } else {
    const table = find(tree, node => node.type === QuietTable)!.props;
    const actions = table.columns.find((col: { key: string }) => col.key === 'actions');
    const row = table.rows.find((account: { id: string }) => account.id === id);
    find(actions.render(row), node => node.props['data-account-detail'] === id)!.props.onClick();
  }
}

for (const scope of ['a', 'all'] as const) {
  for (const delayed of [false, true]) {
    test(`R12 Contas pela navegação → extrato ${scope} → Resumo → Voltar (GET retido: ${delayed})`, async () => {
      const ui = visit('accounts');
      const gate = Promise.withResolvers<Response>();
      const expected = { title: 'Extrato', search: 'Salário Mensal', ids: scope === 'a' ? ['a1'] : ['a1', 'b1'] };
      try {
        useAppStore.getState().navigateTo({ view: 'accounts' });
        chooseStatement(await ui.settle(), scope);
        find(await ui.settle(), node => node.type === QuietFilters)!.props.onSearchChange('Salário Mensal');
        expect(statementState(ui.render())).toEqual(expected);
        const saved = ui.snapshot();
        expect(Object.keys(saved.state)).toEqual(['quietEntry']);
        ui.leave();
        if (delayed) ui.hold(gate.promise);
        ui.restore(saved);
        if (delayed) {
          expect(statementState(await ui.settle()).ids).toEqual([]);
          gate.resolve(Response.json(collections.accounts));
        }
        expect(statementState(await ui.settle())).toEqual(expected);
        expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
      } finally { ui.dispose(); }
    });
  }
}

test('R12 Voltar ao extrato individual sem a conta exibe aviso e lista, sem trocar o ID', async () => {
  const ui = visit('accounts');
  try {
    useAppStore.getState().navigateTo({ view: 'accounts' });
    chooseStatement(await ui.settle(), 'a');
    await ui.settle();
    const saved = ui.snapshot(); ui.leave();
    ui.hold(Promise.resolve(Response.json(collections.accounts.slice(1))));
    ui.restore(saved);
    const restored = await ui.settle();
    expect(statementState(restored)).toEqual({ title: 'Contas', search: '', ids: [] });
    expect(find(restored, n => n.props.role === 'alert')?.props.children).toContain('Registro indisponível');
  } finally { ui.dispose(); }
});

test('R12 extrato manual: nova seleção de lista na mesma tela prevalece mesmo durante o retorno', async () => {
  const ui = visit('accounts');
  const gate = Promise.withResolvers<Response>();
  try {
    useAppStore.getState().navigateTo({ view: 'accounts' });
    chooseStatement(await ui.settle(), 'all');
    await ui.settle();
    const saved = ui.snapshot(); ui.leave();
    ui.hold(gate.promise); ui.restore(saved); await ui.settle();
    applySearchSelection('destinations', 'accounts');
    expect(statementState(await ui.settle()).title).toBe('Contas');
    gate.resolve(Response.json(collections.accounts));
    expect(statementState(await ui.settle())).toEqual({ title: 'Contas', search: '', ids: [] });
    expect(useAppStore.getState().target).toBeNull();
    expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
  } finally { ui.dispose(); }
});

test('R12 retirar a conta enquanto o filho está pendente mantém o extrato geral também no retorno', async () => {
  const ui = visit('accounts');
  const old = Promise.withResolvers<Response>();
  try {
    ui.holdDetail(old.promise);
    applySearchSelection('transactions', 'a2', { accountId: 'a' });
    const pending = await ui.settle();
    const filters = find(pending, n => n.type === QuietFilters)!.props;
    ui.holdDetail();
    filters.chips.find((chip: { key: string }) => chip.key === 'account').onRemove();
    const expected = { title: 'Extrato', search: '', ids: ['a1', 'b1', 'a2'] };
    expect(statementState(await ui.settle())).toEqual(expected);
    const saved = ui.snapshot(); ui.leave(); ui.restore(saved);
    old.resolve(Response.json([]));
    await ui.settle();
    expect(statementState(await ui.settle())).toEqual(expected);
    expect(useAppStore.getState().target).toBeNull();
    expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
  } finally { ui.dispose(); }
});

for (const scope of ['a', 'all'] as const) for (const status of [200, 503]) {
  test(`R12 Voltar ao extrato ${scope} → nova busca B: relê sem depender do GET anterior (${status})`, async () => {
    const ui = visit('accounts');
    const old = Promise.withResolvers<Response>();
    try {
      useAppStore.getState().navigateTo({ view: 'accounts' });
      chooseStatement(await ui.settle(), scope);
      find(await ui.settle(), n => n.type === QuietFilters)!.props.onSearchChange('Salário');
      expect(statementState(ui.render()).ids).toEqual(scope === 'a' ? ['a1'] : ['a1', 'b1']);
      const saved = ui.snapshot(); ui.leave();
      ui.hold(old.promise); ui.restore(saved); await ui.settle();
      ui.hold();
      applySearchSelection('transactions', 'b1', { accountId: 'b' });
      await ui.settle();
      const fresh = await ui.settle();
      const expected = { title: 'Extrato', search: '', ids: ['b1'] };
      expect(statementState(fresh)).toEqual(expected);
      expect(focusedTransaction(fresh)).toEqual(['transaction-b1']);
      old.resolve(Response.json(collections.accounts.slice(0, 1), { status }));
      const after = await ui.settle();
      expect(statementState(after)).toEqual(expected);
      expect(find(after, n => n.props.role === 'alert')).toBeUndefined();
      expect(useAppStore.getState().target).toBeNull();
      expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
    } finally { ui.dispose(); }
  });
}

test('R12 Voltar: a consulta de contas anterior não invalida a nova escolha na mesma tela', async () => {
  const ui = visit('accounts');
  const old = Promise.withResolvers<Response>();
  try {
    useAppStore.getState().navigateTo({ view: 'accounts' });
    chooseStatement(await ui.settle(), 'a');
    await ui.settle();
    const saved = ui.snapshot(); ui.leave();
    ui.hold(old.promise); ui.restore(saved); await ui.settle();
    applySearchSelection('accounts', 'b');
    ui.hold(); useAppStore.getState().refresh();
    await ui.settle();
    const expected = { title: 'Extrato', search: '', ids: ['b1'] };
    expect(statementState(await ui.settle())).toEqual(expected);
    old.resolve(Response.json(collections.accounts.slice(0, 1)));
    expect(statementState(await ui.settle())).toEqual(expected);
    expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
  } finally { ui.dispose(); }
});

test('R12 extrato: consulta substituída não desfaz busca nova; o recibo volta ao recorte de origem', async () => {
  const ui = visit('accounts');
  const old = Promise.withResolvers<Response>();
  try {
    useAppStore.getState().navigateTo({ view: 'accounts' });
    chooseStatement(await ui.settle(), 'a');
    await ui.settle();
    const first = ui.snapshot(); ui.leave();
    ui.holdDetail(old.promise); ui.restore(first); await ui.settle();
    ui.holdDetail();
    applySearchSelection('transactions', 'b1', { accountId: 'b' });
    await ui.settle();
    const expected = { title: 'Extrato', search: 'Mensal', ids: ['b1'] };
    find(await ui.settle(), n => n.type === QuietFilters)!.props.onSearchChange('Mensal');
    expect(statementState(ui.render())).toEqual(expected);
    old.resolve(Response.json(statementRows.filter(row => row.accountId === 'a')));
    const tree = await ui.settle();
    expect(statementState(tree)).toEqual(expected);
    const saved = ui.snapshot();
    find(tree, n => n.props['data-quiet-focus'] === 'receipt-b1')!.props.onClick();
    expect(useAppStore.getState().target).toEqual({ view: 'dashboard', tool: 'receipts', receiptType: 'transaction', id: 'b1' });
    ui.leave(); ui.restore(saved);
    expect(statementState(await ui.settle())).toEqual(expected);
    expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
  } finally { ui.dispose(); }
});

for (const choice of ['pendente', 'lista', 'b'] as const) {
  test(`R12 busca de transação em A antes do GET: Voltar respeita a seleção ${choice}`, async () => {
    const ui = visit('accounts');
    const old = Promise.withResolvers<Response>();
    try {
      ui.holdDetail(old.promise);
      applySearchSelection('transactions', 'a2', { accountId: 'a' });
      const pending = await ui.settle();
      expect(useAppStore.getState().target?.childId).toBe('a2');
      if (choice !== 'pendente') {
        find(pending, n => n.props.onClick && React.Children.toArray(n.props.children).includes('Voltar para contas'))!.props.onClick();
        expect(statementState(ui.render()).title).toBe('Contas');
        if (choice === 'b') {
          ui.holdDetail();
          chooseStatement(ui.render(), 'b');
          expect(statementState(await ui.settle()).ids).toEqual(['b1']);
        }
      }
      const saved = ui.snapshot(); ui.leave(); ui.holdDetail(); ui.restore(saved);
      await ui.settle();
      old.resolve(Response.json([]));
      const restored = await ui.settle();
      expect(statementState(restored)).toEqual(choice === 'lista' ? { title: 'Contas', search: '', ids: [] }
        : { title: 'Extrato', search: '', ids: choice === 'b' ? ['b1'] : ['a1', 'a2'] });
      if (choice === 'pendente') expect(focusedTransaction(restored)).toEqual(['transaction-a2']);
      expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
    } finally { ui.dispose(); }
  });
}

for (const view of ['installments', 'consortiums', 'investments'] as const) {
  const portfolio = view === 'installments' ? InstallmentPortfolio : view === 'consortiums' ? ConsortiumTable : InvestmentPortfolio;
  const title = (tree: React.ReactNode) => find(tree, n => n.type === QuietHeading && n.props.id?.endsWith('-detail-title'))?.props.title;
  const back = (tree: React.ReactNode) => find(tree, n => n.props.onClick && React.Children.toArray(n.props.children)
    .some(text => typeof text === 'string' && text.startsWith('Voltar a')))!.props.onClick();
  const chooseB = (tree: React.ReactNode) => {
    const list = find(tree, n => n.type === portfolio)!.props;
    const b = (list.records ?? list.rows).find((item: { id: string }) => item.id === 'b');
    if (view === 'consortiums') list.actions(b).props.onOpen(); else list.onOpen(b);
  };
  test(`R11 ${view}: escolha manual durante GET vence a intenção anterior, inclusive ao retornar`, async () => {
    const ui = visit(view);
    const gate = Promise.withResolvers<Response>();
    try {
      useAppStore.getState().navigateTo({ view });
      await ui.settle();
      ui.hold(gate.promise);
      useAppStore.getState().refresh(); ui.render();
      applySearchSelection(view, 'a');
      const saved = ui.snapshot();
      chooseB(ui.render());
      expect(title(await ui.settle())).toBe('Plano b');
      gate.resolve(Response.json(collections[view]));
      expect(title(await ui.settle())).toBe('Plano b');
      ui.hold(); ui.leave(); ui.restore(saved);
      expect(title(await ui.settle())).toBe('Plano b');
      expect(ui.calls.some(call => call.endsWith('=a'))).toBe(false);
    } finally { ui.dispose(); }
  });
  for (const mode of ['lista', 'B', 'GET tardio', 'B ausente'] as const) {
    test(`R11 ${view}: busca A → ${mode} → Resumo → Voltar`, async () => {
      const ui = visit(view);
      try {
        applySearchSelection(view, 'a');
        const saved = ui.snapshot();
        expect(Object.keys(saved.state)).toEqual(['quietEntry']);
        const first = await ui.settle();
        expect(title(first)).toBe('Plano a');
        back(first);
        if (mode !== 'lista') {
          chooseB(ui.render());
          expect(title(await ui.settle())).toBe('Plano b');
        }
        ui.leave();
        const start = ui.calls.length;
        const gate = Promise.withResolvers<Response>();
        if (mode === 'GET tardio' || mode === 'B ausente') ui.hold(gate.promise);
        ui.restore(saved);
        if (mode === 'GET tardio' || mode === 'B ausente') {
          expect(title(await ui.settle())).toBeUndefined();
          expect(ui.calls.slice(start).some(url => url.includes('?'))).toBe(false);
          gate.resolve(Response.json(mode === 'B ausente' ? collections[view].slice(0, 1) : collections[view]));
        }
        const restored = await ui.settle();
        if (mode === 'lista' || mode === 'B ausente') {
          expect(title(restored)).toBeUndefined();
          expect(find(restored, n => n.type === portfolio)).toBeDefined();
          expect(!!find(restored, n => n.props.role === 'alert' && /não encontrado/.test(n.props.children))).toBe(mode === 'B ausente');
        } else expect(title(restored)).toBe('Plano b');
        expect(ui.calls.slice(start).filter(url => url.includes('?')).map(url => url.split('=').at(-1)))
          .toEqual(mode === 'lista' || mode === 'B ausente' ? [] : ['b']);
        expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
        applySearchSelection(view, 'a');
        expect(title(await ui.settle())).toBe('Plano a');
        ui.restore(saved);
        expect(title(await ui.settle())).toBe(mode === 'lista' || mode === 'B ausente' ? undefined : 'Plano b');
      } finally { ui.dispose(); }
    });
  }

  if (view !== 'investments') test(`R11 ${view}: sair antes do GET preserva pai e filho; uma nova busca do mesmo pai não herda o filho`, async () => {
    const ui = visit(view);
    const gate = Promise.withResolvers<Response>();
    const detail = (tree: React.ReactNode) => find(tree, n => n.type === (view === 'installments' ? InstallmentEntries : ConsortiumDetail))?.props;
    try {
      ui.hold(gate.promise);
      useAppStore.getState().navigateTo({ view, id: 'a', childId: 'a1' });
      const saved = ui.snapshot(); ui.render(); ui.leave();
      ui.hold(); ui.restore(saved);
      expect(detail(await ui.settle())?.childId).toBe('a1');
      applySearchSelection(view, 'a');
      gate.resolve(Response.json([]));
      const fresh = await ui.settle();
      expect(title(fresh)).toBe('Plano a');
      expect(detail(fresh)?.childId).toBeUndefined();
      ui.restore(saved);
      const restored = await ui.settle();
      expect(detail(restored)?.childId).toBe('a1');
      back(restored); chooseB(ui.render());
      ui.leave(); ui.restore(saved);
      const changed = await ui.settle();
      expect(title(changed)).toBe('Plano b');
      expect(detail(changed)?.childId).toBeUndefined();
    } finally { ui.dispose(); }
  });
}

for (const view of ['categories', 'purchases', 'savings'] as const) {
  test(`R11 ${view}: Voltar respeita detalhe fechado e outra busca por A abre de novo`, async () => {
    const ui = visit(view);
    const dialog = (tree: React.ReactNode) => find(tree, n => n.type === QuietPurchaseDetail || (n.type === FinanceFormDialogShell && n.props.open));
    try {
      applySearchSelection(view, 'a');
      const saved = ui.snapshot();
      const opened = dialog(await ui.settle())!;
      expect(opened).toBeDefined();
      if (view === 'purchases') opened.props.onClose(); else opened.props.onOpenChange(false);
      expect(dialog(ui.render())).toBeUndefined();
      ui.leave(); ui.restore(saved);
      expect(!!dialog(await ui.settle())).toBe(false);
      applySearchSelection(view, 'a');
      expect(dialog(await ui.settle())).toBeDefined();
      const fresh = ui.snapshot();
      const gate = Promise.withResolvers<Response>();
      if (view === 'categories') ui.hold(gate.promise);
      ui.restore(saved);
      expect(!!dialog(await ui.settle())).toBe(false);
      gate.resolve(Response.json(collections[view])); ui.hold();
      expect(!!dialog(await ui.settle())).toBe(false);
      ui.restore(fresh);
      expect(dialog(await ui.settle())).toBeDefined();
      expect(ui.calls.every(call => call.startsWith('GET '))).toBe(true);
    } finally { ui.dispose(); }
  });
}

// A página permanece montada. A cada retorno, refazer a composição real do Resumo,
// sem inicializar socket ou DOM, e executar os efeitos de leitura da lista visível.
function budgetSession() {
  const shell = mount('composition');
  const page = () => shell.render(() => (Page().type as () => React.ReactNode)());
  const navigate = (view: 'accounts' | 'dashboard') => find(page(), n => n.type === Sidebar)!.props.onNavigate(view);
  const show = async () => {
    const owner = mount('composition');
    const composition = find(page(), n => typeof n.type === 'function' && n.type.name === 'DashboardWithWidgets')!;
    const tree = owner.render(() => (composition.type as (props: Node['props']) => React.ReactNode)(composition.props));
    const view = find(tree, n => n.type === DashboardView)!;
    const summary = mount('composition').render(() => DashboardView(view.props));
    const content = find(summary, n => n.type === DashboardContent)!;
    const details = mount('composition').render(() => DashboardContent(content.props as React.ComponentProps<typeof DashboardContent>));
    const widget = find(details, n => n.type === BudgetGoalsWidget)!;
    const instance = mount();
    const render = () => instance.render(() => BudgetGoalsWidget(widget.props));
    render(); await new Promise(resolve => setTimeout(resolve, 0));
    return {
      panel: () => find(render(), n => n.type === BudgetGoalsContent)!.props,
      feedback: () => find(render(), n => n.type === QuietFeedback)!.props,
      editor: () => find(render(), n => n.type === BudgetGoalEditor)!.props,
      html: () => renderWithIntl(render(), 'pt'),
      unmount: instance.unmount,
    };
  };
  return { navigate, page, show, unmount: shell.unmount };
}

test('R5 AC-READBACK: ao voltar de Contas, a lista visível conclui o PUT mesmo com o GET anterior retido', async () => {
  const original = useAppStore.getState();
  const previousFetch = globalThis.fetch;
  const held = Promise.withResolvers<Response>();
  const calls: string[] = [];
  const goal = { id: 'invest', name: 'Investimentos', description: '', currentAmount: 30, targetAmount: 100,
    category: null, categoryId: null, startDate: '2026-12-01', endDate: null, isCompleted: false };
  useAppStore.setState({ currentView: 'dashboard', target: null, showValues: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/categories') return Response.json([]);
    if (url !== '/api/budgets') throw new Error(url);
    calls.push(init?.method ?? 'GET');
    if (init?.method) return Response.json({ ...goal, isCompleted: true });
    if (calls.length === 3) return held.promise;
    return Response.json([{ ...goal, isCompleted: calls.length > 1 }]);
  }) as typeof fetch;
  const session = budgetSession();
  let list: Awaited<ReturnType<typeof session.show>> | undefined;
  try {
    list = await session.show();
    const sending = list.panel().onToggle(goal);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls).toEqual(['GET', 'PUT', 'GET']);
    expect(list.html()).toContain('Gravado. Atualizando a lista');
    session.navigate('accounts');
    list.unmount();
    session.navigate('dashboard');
    list = await session.show();
    expect(list.html()).toContain('Reabrir meta');
    expect(list.panel().blocked).toBe(false);
    expect(list.html()).toContain('Gravado. Lista atualizada.');
    held.resolve(new Response(null, { status: 503 }));
    await sending;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(list.html()).not.toMatch(/Atualizar lista|Não foi possível/);
    expect(list.panel().blocked).toBe(false);
    expect(calls).toEqual(['GET', 'PUT', 'GET', 'GET']);
  } finally {
    list?.unmount(); session.unmount(); globalThis.fetch = previousFetch; useAppStore.setState(original, true);
  }
});

test.each([200, 503])('R4 AC-READBACK: PUT %i resolvido não anuncia a leitura anterior ao voltar de Contas com 503', async status => {
  const original = useAppStore.getState();
  const previousFetch = globalThis.fetch;
  const calls: string[] = [];
  const goal = { id: 'invest', name: 'Investimentos', description: '', currentAmount: 30, targetAmount: 100,
    category: null, categoryId: null, startDate: '2026-12-01', endDate: null, isCompleted: false };
  let failRead = false;
  useAppStore.setState({ currentView: 'dashboard', target: null, showValues: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/categories') return Response.json([]);
    if (url !== '/api/budgets') throw new Error(url);
    calls.push(init?.method ?? 'GET');
    if (init?.method) {
      goal.isCompleted = true;
      return new Response(null, { status });
    }
    return failRead ? new Response(null, { status: 503 }) : Response.json([goal]);
  }) as typeof fetch;
  const session = budgetSession();
  let list: Awaited<ReturnType<typeof session.show>> | undefined;
  try {
    list = await session.show();
    await list.panel().onToggle(list.panel().goals[0]);
    if (status === 503) {
      expect(list.html()).toContain('Conferir registro');
      await list.feedback().onReadback();
    }
    expect(list.html()).toContain(status === 200 ? 'Gravado. Lista atualizada.' : 'Lista atualizada. Confira');
    expect(list.html()).toContain('Reabrir meta');
    session.navigate('accounts');
    expect(find(session.page(), n => n.type === AccountsView)).toBeDefined();
    list.unmount();
    failRead = true;
    session.navigate('dashboard');
    list = await session.show();
    expect(list.html()).toContain('Não foi possível carregar as metas de orçamento.');
    expect(list.html()).not.toContain('Lista atualizada.');
    expect(list.html()).toContain('Tentar novamente');
    failRead = false;
    await list.panel().onRetry();
    expect(list.html()).toContain('Reabrir meta');
    expect(list.html()).not.toMatch(/Lista atualizada|Não foi possível carregar/);
    expect(calls).toEqual(['GET', 'PUT', 'GET', 'GET', 'GET']);
  } finally {
    list?.unmount(); session.unmount(); globalThis.fetch = previousFetch; useAppStore.setState(original, true);
  }
});

for (const timing of ['em Contas', 'após voltar'] as const) {
  test.each([200, 422, 503])(`R3 AC-WRITE: Resumo → Contas → Resumo, PUT %i ${timing}, sem repetição`, async status => {
    const original = useAppStore.getState();
    const previousFetch = globalThis.fetch;
    const held = Promise.withResolvers<Response>();
    const writes: unknown[] = [];
    let reads = 0;
    let completed = false;
    const goal = { id: 'invest', name: 'Investimentos', description: '', currentAmount: 30, targetAmount: 100,
      category: null, categoryId: null, startDate: '2026-12-01', endDate: null };
    useAppStore.setState({ currentView: 'dashboard', target: null, showValues: true });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url === '/api/categories') return Response.json([]);
      if (url !== '/api/budgets') throw new Error(url);
      if (init?.method) {
        writes.push([init.method, JSON.parse(String(init.body))]);
        return held.promise;
      }
      reads++;
      return Response.json([{ ...goal, isCompleted: completed }]);
    }) as typeof fetch;
    const session = budgetSession();
    let list: Awaited<ReturnType<typeof session.show>> | undefined;
    try {
      list = await session.show();
      const first = list.panel();
      const sending = first.onToggle(first.goals[0]);
      expect(list.panel().blocked).toBe(true);
      session.navigate('accounts');
      expect(find(session.page(), n => n.type === AccountsView)).toBeDefined();
      list.unmount();
      const finish = async () => {
        completed = status === 200;
        held.resolve(new Response(null, { status }));
        await sending;
      };
      if (timing === 'em Contas') await finish();
      expect(reads).toBe(1);
      session.navigate('dashboard');
      list = await session.show();
      if (timing === 'após voltar') {
        const pending = list.panel();
        void pending.onToggle(pending.goals[0]);
        expect(writes).toEqual([['PUT', { id: goal.id, isCompleted: true }]]);
        expect(pending.blocked).toBe(true);
        expect(list.html()).toMatch(/aria-disabled="true"[^>]*>Marcar como concluída/);
        await finish();
      }
      expect(list.editor().open).toBe(false);
      expect(list.feedback().status).toBe(status === 200 ? 'saved' : status === 422 ? 'rejected' : 'uncertain');
      if (status === 503) {
        expect(list.panel().blocked).toBe(true);
        void list.panel().onToggle(list.panel().goals[0]);
        const before = reads;
        completed = true;
        await list.feedback().onReadback();
        expect(reads).toBe(before + 1);
        expect(list.feedback().status).toBe('checked');
      }
      expect(list.panel().goals[0].isCompleted).toBe(status !== 422);
      expect(list.panel().blocked).toBe(false);
      await first.onToggle(first.goals[0]);
      expect(writes).toEqual([['PUT', { id: goal.id, isCompleted: true }]]);
      await list.panel().onToggle(list.panel().goals[0]);
      expect(writes[1]).toEqual(['PUT', { id: goal.id, isCompleted: status === 422 }]);
    } finally {
      list?.unmount(); session.unmount(); globalThis.fetch = previousFetch; useAppStore.setState(original, true);
    }
  });
}

test('R3 AC-WRITE: uma segunda montagem da SPA não herda operação nem recebe a resposta da primeira', async () => {
  const original = useAppStore.getState();
  const previousFetch = globalThis.fetch;
  const held = Promise.withResolvers<Response>();
  const goal = { id: 'invest', name: 'Investimentos', description: '', currentAmount: 30, targetAmount: 100,
    category: null, categoryId: null, startDate: '2026-12-01', endDate: null, isCompleted: false };
  let reads = 0;
  useAppStore.setState({ currentView: 'dashboard', target: null, showValues: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/categories') return Response.json([]);
    if (url !== '/api/budgets') throw new Error(url);
    if (init?.method) return held.promise;
    reads++;
    return Response.json([goal]);
  }) as typeof fetch;
  const first = budgetSession(), second = budgetSession();
  let current: Awaited<ReturnType<typeof second.show>> | undefined;
  try {
    const previous = await first.show();
    const sending = previous.panel().onToggle(goal);
    expect(previous.panel().blocked).toBe(true);
    previous.unmount(); first.unmount();
    current = await second.show();
    expect(current.panel().blocked).toBe(false);
    held.resolve(new Response(null, { status: 200 }));
    await sending;
    expect(reads).toBe(2);
    expect(current.feedback().status).toBe('idle');
    expect(current.panel().goals).toEqual([goal]);
  } finally {
    current?.unmount(); second.unmount(); globalThis.fetch = previousFetch; useAppStore.setState(original, true);
  }
});

const cases = ['reordenada', 'novo título', 'removida', 'lista vazia', 'novo foco', 'rolagem manual', 'sem controle',
  'refresh após retorno', 'altura tardia', 'visível perto da borda', 'fora da área'];
test.each(cases)('Compras filtradas → cartão → Voltar com leitura tardia: %s', async scenario => {
  const original = useAppStore.getState();
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const install = (key: string, value: unknown) => {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  };
  const doc = Object.assign(new EventTarget(), {
    body: {}, activeElement: {} as unknown, documentElement: { dataset: {} },
    querySelector: (selector: string): unknown => selector === 'main' ? main : null,
  });
  const control = (quietFocus?: string) => ({
    isConnected: true, dataset: { quietFocus }, closest() { return quietFocus ? this : null; },
    focus() { doc.activeElement = this; }, matches: () => false,
    getBoundingClientRect: () => scenario === 'fora da área' ? { top: 900, bottom: 940 } : { top: 75, bottom: 115 },
    // Mesmo uma linha visível pode rolar com scrollIntoView devido ao scroll-padding de main.
    scrollIntoView() {
      if (scenario === 'visível perto da borda') top -= 60;
      if (scenario === 'fora da área') top += 140;
    },
  });
  let heading = control(), top = 0, limit = 1000;
  const buttons = new Map<string, ReturnType<typeof control>>();
  const main = Object.assign(new EventTarget(), control(), {
    contains: (node: unknown) => node !== doc.body,
    getBoundingClientRect: () => ({ top: 68, bottom: 800 }),
    querySelector: (selector: string) => selector === 'h1[tabindex]' ? heading : buttons.get(selector) ?? null,
  });
  // O navegador limita scrollTop enquanto só o cabeçalho cabe na área rolável.
  Object.defineProperty(main, 'scrollTop', { get: () => top, set: value => { top = Math.min(value, limit); } });
  const location = { hash: '#compras' };
  const history = {
    state: {} as unknown,
    replaceState(state: unknown, _: string, hash: string) { this.state = state; location.hash = hash; },
    pushState(state: unknown, _: string, hash: string) { this.state = state; location.hash = hash; },
  };
  const host = Object.assign(new EventTarget(), { document: doc, history, location });
  const observers = new Set<() => void>();
  class Observer {
    constructor(private notify: () => void) {}
    observe() { observers.add(this.notify); }
    disconnect() { observers.delete(this.notify); }
  }
  const shell = mount(true);
  let view = mount();
  const page = () => shell.render(() => {
    const content = Page().type as () => React.ReactNode;
    const tree = content();
    find(tree, node => node.type === 'main')!.props.ref.current = main;
    return find(tree, node => node.type === QuietEntryContext.Provider)!;
  });
  const card = { id: 'azul', name: 'Cartão Azul' };
  const purchase = { id: 'alvo', merchant: 'Feira', totalAmount: 42, date: '2026-12-01', card, cardId: card.id, notes: '', items: [] };
  const other = { ...purchase, id: 'vizinha', merchant: 'Feira B' };
  let response = Promise.resolve(Response.json([purchase, other, { ...purchase, id: 'fora', merchant: 'Livraria' }]));
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  try {
    install('document', doc); install('window', host); install('MutationObserver', Observer);
    install('CSS', { escape: (id: string) => id });
    install('fetch', async (url: string) => url === '/api/purchases' ? response : Response.json(url === '/api/cards' ? [card] : []));
    page();
    const origin = page().props.value;
    const saved = history.state;
    const list = () => view.render(PurchasesView, origin);
    list(); await settle();
    find(list(), node => node.type === QuietFilters)!.props.onSearchChange('feira');
    const table = find(list(), node => node.type === QuietTable)!;
    expect(table.props.rows.map((row: typeof purchase) => row.id)).toEqual(['alvo', 'vizinha']);
    const action = table.props.columns.find((column: { key: string }) => column.key === 'action');
    const trigger = action.render(purchase);
    const button = control(trigger.props['data-quiet-focus']);
    trigger.props.onClick({ currentTarget: button });
    const detail = find(list(), node => node.type === QuietPurchaseDetail)!;
    const dialog = view.render(() => QuietPurchaseDetail(detail.props as React.ComponentProps<typeof QuietPurchaseDetail>));
    top = 570;
    find(dialog, node => node.props.children === card.name)!.props.onClick();
    if (scenario === 'sem controle') button.isConnected = false;
    detail.props.onCloseAutoFocus(new Event('close'));
    expect(useAppStore.getState().target).toEqual({ view: 'cards', id: 'azul' });
    expect(find(page(), node => node.type === CardsView)).toBeDefined();
    expect(top).toBe(0);
    view.unmount(); view = mount();
    let finish!: (rows: typeof purchase[]) => void;
    response = new Promise(resolve => { finish = rows => resolve(Response.json(rows)); });
    history.state = saved; location.hash = '#compras'; limit = 0;
    host.dispatchEvent(new Event('popstate'));
    const restored = page();
    const returned = restored.props.value;
    expect(returned).toBe(origin);
    expect(find(restored, node => node.type === PurchasesView)).toBeDefined();
    const loading = view.render(PurchasesView, returned);
    expect(find(loading, node => node.type === QuietFilters)?.props.search).toBe('feira');
    expect(top).toBe(0);
    const manual = control();
    if (scenario === 'novo foco') manual.focus();
    if (scenario === 'rolagem manual') { limit = 100; top = 42; doc.dispatchEvent(new Event('wheel')); }
    if (scenario === 'novo título' || scenario === 'lista vazia') {
      heading.isConnected = false; heading = control(); doc.activeElement = doc.body;
      observers.forEach(notify => notify());
    }
    finish(scenario === 'lista vazia' ? [] : scenario === 'removida' ? [other] : [other, purchase]);
    await settle();
    const loaded = find(view.render(PurchasesView, returned), node => node.type === QuietTable);
    const rows = loaded?.props.rows ?? [];
    for (const row of rows) {
      const id = loaded!.props.columns.find((column: { key: string }) => column.key === 'action').render(row).props['data-quiet-focus'];
      buttons.set(`[data-quiet-focus="${id}"]`, control(id));
    }
    if (scenario === 'altura tardia') {
      limit = 80;
      observers.forEach(notify => notify());
      expect(top).toBe(80);
    }
    limit = rows.length ? 900 : 0;
    observers.forEach(notify => notify());
    if (scenario === 'novo foco') { expect(doc.activeElement === manual).toBe(true); expect(top).toBe(0); }
    else if (scenario === 'rolagem manual') expect(top).toBe(42);
    else {
      expect(top).toBe(scenario === 'fora da área' ? 710 : rows.length ? 570 : 0);
      if (scenario === 'lista vazia') expect(doc.activeElement === heading).toBe(true);
      else if (scenario === 'removida' || scenario === 'sem controle') expect(doc.activeElement === main).toBe(true);
      else expect((doc.activeElement as typeof button).dataset.quietFocus).toBe('purchase-alvo');
    }
    if (scenario === 'refresh após retorno') {
      (doc.activeElement as typeof button).isConnected = false;
      doc.activeElement = doc.body;
      buttons.clear(); limit = 0; top = 0;
      observers.forEach(notify => notify());
      expect(doc.activeElement === heading).toBe(true);
    }
  } finally {
    view.unmount(); shell.unmount(); useAppStore.setState(original, true);
    previous.forEach((descriptor, name) => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
});
