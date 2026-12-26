/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import React from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading, QuietTable } from '@/components/shared/quiet-layout';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { AccountsView } from './accounts-view';
import { CardEditor, emptyCardForm } from './card-editor';
import { CardsView } from './cards-view';
import { CategoriesView } from './categories-view';
import { CategoryEditor } from './category-editor';
import { ConsortiumsView } from './consortiums-view';
import { InstallmentPlanEditor } from './installment-plan-editor';
import { InstallmentPortfolio, InstallmentsView } from './installments-view';
import { InvestmentEditor } from './investment-editor';
import { InvestmentPortfolio, InvestmentsView } from './investments-view';
import { BudgetHeader, MonthlyBudgetTracker } from './monthly-budget-tracker';
import { MonthlyBudgetEditor } from './monthly-budget-editor';
import { PurchaseEditor } from './purchase-editor';
import { PurchasesView } from './purchases-view';
import { SavingsGoalEditor } from './savings-goal-editor';
import { SavingsGoalTable, SavingsView } from './savings-view';

const name = 'Reserva 987,65';
const card = { ...emptyCardForm, id: 'card', name, lastFourDigits: '6710', creditLimit: 4500,
  currentBalance: 0, closingDay: 1, dueDay: 10, isActive: true,
  _count: { purchases: 0, transactions: 0, installmentPlans: 0, recurringTransactions: 0 } };
const screens = [
  { view: 'categories', render: CategoriesView, editor: CategoryEditor,
    row: { id: 'category', name, type: 'EXPENSE', icon: 'tag', color: 'green', _count: { transactions: 0,
      purchases: 0, monthlyBudgets: 0, budgetGoals: 0, recurringTransactions: 0, investments: 0, installmentPlans: 0, consortiums: 0 } } },
  { view: 'purchases', render: PurchasesView, editor: PurchaseEditor,
    row: { id: 'purchase', merchant: name, date: '2026-12-14', totalAmount: 15, cardId: card.id, card: { ...card, name: 'Gold' },
      categoryId: null, category: null, notes: '', items: [{ id: 'fruit', name: 'Fruta', quantity: 2, unitPrice: 7.5, totalPrice: 15 }] } },
  { view: 'cards', render: CardsView, editor: CardEditor, row: card },
  { view: 'savings', render: SavingsView, editor: SavingsGoalEditor,
    row: { id: 'goal', name, type: 'SAVINGS', targetAmount: 500, currentAmount: 0, monthlyContribution: null, yieldRate: null,
      description: null, targetDate: null, account: null, accountId: null, color: 'green', isCompleted: false, createdAt: '2026-12-14' } },
] as const;
type Screen = typeof screens[number];
type Node = React.ReactElement<Record<string, any>>;
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

// Uma coleção vazia antes do POST deixou de descrever a base confirmada.
async function firstCreation(ui: ReturnType<typeof mountView>, reads: PromiseWithResolvers<Response>[], result: Response) {
  const html = () => renderWithIntl(ui.render());
  const stale = /Nenhum cartão cadastrado|Nenhuma categoria cadastrada|Nenhuma compra registrada|Nenhuma meta de poupança cadastrada|Nenhuma conta cadastrada|Nenhum investimento cadastrado|Nenhum orçamento definido|Nenhum plano cadastrado|Nenhum consórcio cadastrado|R\$\s*0,00|última leitura/;
  const pending = () => {
    const text = html();
    expect(text).toContain('Atualizando a lista');
    expect(text.match(stale)).toBeNull();
    expect(text).not.toContain(name);
  };
  pending();
  reads[0].resolve(unavailable()); await tick();
  expect(html()).toContain('Atualizar lista');
  expect(html().match(stale)).toBeNull();
  const retry = ui.props(QuietFeedback).onReadback();
  pending();
  useAppStore.getState().setShowValues(false);
  pending();
  reads[1].resolve(result); await retry;
  expect(html()).not.toContain('987,65');
  useAppStore.getState().setShowValues(true);
  expect(html()).toContain(name);
  expect(html()).not.toMatch(/Atualizando a lista|Atualizar lista|última leitura/);
  expect(reads).toHaveLength(2);
}

// Como na jornada Quiet, manter os hooks da tela entre eventos e executar a limpeza dos efeitos.
function mountView(view: () => React.ReactElement) {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const hooks: unknown[] = [];
  const cleanup = new Map<number, () => void>();
  function render() {
    const previous = react.H;
    const effects: (() => void)[] = [];
    let i = 0;
    function changed(deps: unknown[]) {
      const before = hooks[i] as unknown[] | undefined;
      hooks[i++] = deps;
      return !before || deps.some((value, index) => !Object.is(value, before[index]));
    }
    react.H = {
      useContext: (ctx: unknown) => ctx === AppIntlBridgeContext ? { locale: 'pt', messages: getMessagesForLocale('pt') } : null,
      useState(initial: unknown) {
        const key = i++;
        if (!(key in hooks)) hooks[key] = typeof initial === 'function' ? initial() : initial;
        return [hooks[key], (next: unknown) => { hooks[key] = typeof next === 'function' ? next(hooks[key]) : next; }];
      },
      useRef: (current: unknown) => (hooks[i++] ??= { current }),
      useCallback(fn: unknown, deps: unknown[]) { if (changed(deps)) hooks[i] = fn; return hooks[i++]; },
      useMemo: (fn: () => unknown) => fn(), useDebugValue() {}, useId: () => 'field',
      useLayoutEffect(fn: () => void, deps?: unknown[]) { if (!deps) effects.push(fn); },
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useEffect(fn: () => void | (() => void), deps: unknown[]) {
        const key = i;
        if (changed(deps)) effects.push(() => {
          cleanup.get(key)?.(); cleanup.delete(key);
          const dispose = fn();
          if (dispose) cleanup.set(key, dispose);
        });
      },
    };
    try {
      const tree = view();
      effects.forEach(run => run());
      return tree;
    } finally { react.H = previous; }
  }
  function find(tree: React.ReactNode, match: (node: Node) => boolean): Node | undefined {
    for (const node of React.Children.toArray(tree)) {
      if (!React.isValidElement<Node['props']>(node) || node.props.open === false) continue;
      if (match(node)) return node;
      const child = find(node.props.children, match);
      if (child) return child;
    }
  }
  const props = (type: unknown) => find(render(), node => node.type === type)!.props;
  return { render, props, find, reload() { useAppStore.getState().refresh(); render(); },
    unmount() { cleanup.forEach(dispose => dispose()); } };
}

function mount(screen: Screen) {
  const ui = mountView(screen.render);
  const { render, props } = ui;
  const find = (tree: React.ReactNode, type: unknown) => ui.find(tree, node => node.type === type);
  const create = () => props(QuietHeading).actions.props;
  function submit(filter = true) {
    if (filter) props(QuietFilters).onSearchChange('Reserva');
    create().onClick({ currentTarget: null });
    const editor = () => props(screen.editor);
    editor().onFieldChange(screen.view === 'purchases' ? 'merchant' : 'name', name);
    if (screen.view === 'purchases') {
      editor().onFieldChange('cardId', card.id);
      editor().onItemChange(0, 'name', 'Fruta');
      editor().onItemChange(0, 'quantity', '2');
      editor().onItemChange(0, 'unitPrice', '7,50');
    } else if (screen.view === 'cards') {
      editor().onFieldChange('lastFourDigits', '6710');
      editor().onFieldChange('creditLimit', '4500');
    } else if (screen.view === 'savings') editor().onFieldChange('targetAmount', '500');
    return editor().onSubmit();
  }
  function state() {
    const tree = render();
    const rows = find(tree, screen.view === 'savings' ? SavingsGoalTable : QuietTable)?.props.rows ?? [];
    return { ids: rows.map((row: { id: string }) => row.id), status: find(tree, QuietFeedback)?.props.status,
      blocked: create().disabled ?? create()['aria-disabled'], search: find(tree, QuietFilters)?.props.search };
  }
  return { ...ui, submit, state };
}

async function exercise(screen: Screen, status: 201 | 503, run: (ui: ReturnType<typeof mount>,
  reads: PromiseWithResolvers<Response>[], methods: string[]) => Promise<void>, initial: 'failure' | 'empty' | 'list' = 'list') {
  const original = globalThis.fetch, previous = useAppStore.getState();
  const ui = mount(screen);
  const reads: PromiseWithResolvers<Response>[] = [], methods: string[] = [];
  useAppStore.setState({ ...useAppStore.getInitialState(), currentView: screen.view }, true);
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url !== `/api/${screen.view}`) return Response.json(url === '/api/cards' ? [{ ...card, name: 'Gold' }] : []);
    const method = init?.method ?? 'GET';
    methods.push(method);
    if (method !== 'GET') return Response.json(screen.row, { status });
    if (methods.length === 1) return initial === 'failure' ? new Response(null, { status: 503 }) : initial === 'empty' ? Response.json([])
      : Response.json([{ ...screen.row, id: 'other', name: 'Casa', merchant: 'Casa' }]);
    // O transporte pode ignorar cancelamento. Cada teste libera os GETs na ordem desejada.
    const read = Promise.withResolvers<Response>();
    reads.push(read);
    return read.promise;
  }) as typeof fetch;
  try {
    ui.render(); await tick();
    await run(ui, reads, methods);
  } finally { ui.unmount(); globalThis.fetch = original; useAppStore.setState(previous, true); }
}

for (const screen of screens) {
  const saved = { ids: [screen.row.id], status: 'saved', blocked: false, search: 'Reserva' };
  const waiting = { ids: [], status: 'refreshing', blocked: true, search: 'Reserva' };
  const failed = { ...waiting, status: 'readback' };
  const updated = () => Response.json([screen.row, { ...screen.row, id: 'other', name: 'Casa', merchant: 'Casa' }]);
  for (const status of [201, 503] as const) {
    test(`R7 ${screen.view}: nova leitura retira ${status === 201 ? 'sucesso' : 'conferência'} e conserva o recorte em erro`, async () => {
      await exercise(screen, status, async (ui, reads, methods) => {
        let operation = ui.submit(); await tick();
        if (status === 503) {
          ui.props(screen.editor).onOpenChange(false);
          operation = ui.props(QuietFeedback).onReadback();
        }
        reads[0].resolve(updated()); await operation;
        expect(ui.state().status).toBe(status === 201 ? 'saved' : 'checked');
        ui.reload();
        expect(renderWithIntl(ui.render())).not.toContain('Lista atualizada.');
        reads[1].resolve(new Response(null, { status: 503 })); await tick();
        const html = renderWithIntl(ui.render());
        expect(html).toContain('role="alert"');
        expect(html).toContain('última leitura');
        expect(html).toContain(name);
        expect(html).not.toContain('Lista atualizada.');
        useAppStore.getState().setShowValues(false);
        expect(renderWithIntl(ui.render())).not.toContain('987,65');
        ui.reload(); reads[2].resolve(updated()); await tick();
        expect(renderWithIntl(ui.render())).not.toMatch(/última leitura|role="alert"/);
        expect(methods).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
      });
    });
  }

  if (screen.view === 'cards') test('R7 Cartões: erro inicial e após POST não inventa vazio, saldo nem leitura anterior', async () => {
    await exercise(screen, 201, async (ui, reads, methods) => {
      expect(renderWithIntl(ui.render())).toContain('role="alert"');
      const submission = ui.submit(false); await tick();
      reads[0].resolve(new Response(null, { status: 503 })); await submission;
      const html = renderWithIntl(ui.render());
      expect(html).toContain('Atualizar lista');
      expect(html).not.toMatch(/última leitura|R\$|Nenhum cartão cadastrado/);
      const retry = ui.props(QuietFeedback).onReadback();
      reads[1].resolve(updated()); await retry;
      expect(renderWithIntl(ui.render())).toContain(name);
      expect(methods).toEqual(['GET', 'POST', 'GET', 'GET']);
    }, 'failure');
  });

  if (screen.view !== 'savings') test(`R7 ${screen.view}: recarregar após conferir não reabilita o envio da mesma abertura`, async () => {
    await exercise(screen, 503, async (ui, reads, methods) => {
      await ui.submit();
      const check = ui.find(ui.props(screen.editor).feedback, node => node.type === QuietFeedback)!.props.onReadback();
      reads[0].resolve(updated()); await check;
      expect(ui.props(screen.editor).blocked).toBe(true);
      ui.reload(); reads[1].resolve(updated()); await tick();
      const editor = ui.props(screen.editor);
      expect(renderWithIntl(editor.feedback)).not.toContain('Lista atualizada.');
      expect(editor.blocked).toBe(true);
      await editor.onSubmit();
      expect(methods).toEqual(['GET', 'POST', 'GET', 'GET']);
    });
  });

  test(`R8 ${screen.view}: primeira criação invalida o vazio até a recuperação por GET`, async () => {
    await exercise(screen, 201, async (ui, reads, methods) => {
      expect(renderWithIntl(ui.render())).toContain('Nenhum');
      const save = ui.submit(false); await tick();
      await firstCreation(ui, reads, Response.json([screen.row]));
      await save;
      expect(methods).toEqual(['GET', 'POST', 'GET', 'GET']);
    }, 'empty');
  });

  test(`R7 ${screen.view}: uma base antes vazia não prova ausência depois do POST`, async () => {
    await exercise(screen, 201, async (ui, reads) => {
      const empty = /Nenhum cartão cadastrado|Nenhuma categoria cadastrada|Nenhuma compra registrada|Nenhuma meta de poupança cadastrada/;
      expect(renderWithIntl(ui.render())).toMatch(empty);
      const save = ui.submit(false); await tick();
      reads[0].resolve(unavailable()); await save;
      const html = renderWithIntl(ui.render());
      expect(html).toContain('Atualizar lista');
      expect(html).not.toMatch(empty);
    }, 'empty');
  });
  for (const [order, latest] of [['retida', 200], ['antiga primeiro', 200], ['vigente primeiro', 200],
    ['antiga primeiro', 503], ['vigente primeiro', 503]] as const) {
    test(`R6 AC-READBACK ${screen.view}: ${order}, GET vigente ${latest}`, async () => {
      await exercise(screen, 201, async (ui, reads, methods) => {
        const submission = ui.submit(); await tick();
        expect(ui.state()).toEqual(waiting);
        ui.reload();
        expect(methods).toEqual(['GET', 'POST', 'GET', 'GET']);
        const obsolete = order === 'retida' ? updated() : latest === 200 ? new Response(null, { status: 503 }) : updated();
        if (order === 'antiga primeiro') {
          reads[0].resolve(obsolete); await tick();
          expect(ui.state()).toEqual(waiting);
        }
        reads[1].resolve(latest === 200 ? updated() : new Response(null, { status: 503 })); await tick();
        expect(ui.state()).toEqual(latest === 200 ? saved : failed);
        if (order !== 'antiga primeiro') {
          reads[0].resolve(obsolete); await tick();
          expect(ui.state()).toEqual(latest === 200 ? saved : failed);
        }
        if (latest === 503) {
          expect(renderWithIntl(ui.render())).toContain('Atualizar lista');
          const retry = ui.props(QuietFeedback).onReadback();
          reads[2].resolve(updated()); await retry;
        }
        await submission;
        expect(ui.state()).toEqual(saved);
        expect(methods).toEqual(latest === 200 ? ['GET', 'POST', 'GET', 'GET'] : ['GET', 'POST', 'GET', 'GET', 'GET']);
        useAppStore.getState().setShowValues(false);
        const masked = renderWithIntl(ui.render());
        expect(masked).not.toContain('987,65');
        expect(masked).toContain('Gravado. Lista atualizada.');
        expect(masked).not.toContain('Atualizar lista');
        useAppStore.getState().setShowValues(true);
        expect(renderWithIntl(ui.render())).toContain(name);
      });
    });
  }

  test(`R6 AC-READBACK ${screen.view}: Recarregar recupera uma falha mesmo com outra releitura em curso`, async () => {
    await exercise(screen, 201, async (ui, reads, methods) => {
      const submission = ui.submit(); await tick();
      reads[0].resolve(new Response(null, { status: 503 })); await submission;
      expect(ui.state()).toEqual(failed);
      const retry = ui.props(QuietFeedback).onReadback();
      ui.reload(); reads[2].resolve(new Response(null, { status: 503 })); await tick();
      expect(ui.state()).toEqual(failed);
      ui.reload(); reads[3].resolve(updated()); await tick();
      expect(ui.state()).toEqual(saved);
      reads[1].resolve(new Response(null, { status: 503 })); await retry;
      expect(ui.state()).toEqual(saved);
      expect(methods).toEqual(['GET', 'POST', 'GET', 'GET', 'GET', 'GET']);
    });
  });

  test(`R6 AC-WRITE ${screen.view}: Recarregar não confirma POST incerto; só a conferência explícita libera`, async () => {
    await exercise(screen, 503, async (ui, reads, methods) => {
      await ui.submit();
      ui.props(screen.editor).onOpenChange(false);
      ui.reload(); reads[0].resolve(updated()); await tick();
      expect(ui.state()).toEqual({ ...saved, status: 'uncertain', blocked: true });
      expect(renderWithIntl(ui.render())).toContain('Conferir registro');
      const check = ui.props(QuietFeedback).onReadback();
      ui.reload(); reads[2].resolve(updated()); await tick();
      expect(ui.state()).toEqual({ ...saved, status: 'checked' });
      reads[1].resolve(new Response(null, { status: 503 })); await check;
      expect(ui.state()).toEqual({ ...saved, status: 'checked' });
      expect(methods).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
    });
  });
}

const plan = { id: 'old', description: 'Anterior', type: 'LOAN', totalAmount: 360, monthlyValue: 120, installmentCount: 3,
  paidInstallments: 0, interestRate: 0, status: 'ACTIVE', isActive: true, startDate: '2026-01-31', cardId: null,
  categoryId: null, metrics: { paidAmount: 0, remainingAmount: 360, overdueCount: 0 }, nextInstallment: null };
const otherScreens = {
  accounts: { view: () => AccountsView({ onLaunchClose() {}, refreshCounter: useAppStore.getState().refreshVersion }),
    row: { id: 'old', name: 'Anterior', type: 'BANK', balance: 360, isActive: true, icon: 'wallet', color: 'blue' } },
  investments: { view: InvestmentsView,
    row: { id: 'old', name: 'Anterior', type: 'CDB', investedAmount: 300, currentBalance: 360, yieldRate: 0 } },
  'monthly-budgets': { view: () => MonthlyBudgetTracker({ refreshCounter: useAppStore.getState().refreshVersion, showValues: useAppStore.getState().showValues }),
    row: { id: 'old', categoryId: 'old', categoryName: 'Anterior', categoryColor: '', categoryIcon: '', amount: 360,
      spent: 0, remaining: 360, percentage: 0, isOverBudget: false } },
  installments: { view: InstallmentsView, row: plan },
  consortiums: { view: ConsortiumsView, row: { ...plan, monthlyPayment: 120, group: '', quota: '', administrator: '',
    nextAssemblyDate: null, assembliesAttended: 0, fundedAmount: 0, accountId: null } },
};
type Area = keyof typeof otherScreens;

function create(ui: ReturnType<typeof mountView>, area: Area) {
  const trigger = { currentTarget: null };
  if (area === 'installments') {
    ui.props(InstallmentPortfolio).onNew(trigger);
    const editor = ui.props(InstallmentPlanEditor);
    editor.onFieldChange('description', name); editor.onAmountChange('360'); editor.onCountChange('3');
    return ui.props(InstallmentPlanEditor).onSubmit();
  }
  if (area === 'investments') {
    ui.props(InvestmentPortfolio).onNew(trigger);
    const editor = ui.props(InvestmentEditor);
    editor.onFieldChange('name', name); editor.onFieldChange('investedAmount', '300'); editor.onFieldChange('currentBalance', '360');
    return ui.props(InvestmentEditor).onSave();
  }
  if (area === 'monthly-budgets') {
    ui.props(BudgetHeader).openCreateDialog();
    const editor = ui.props(MonthlyBudgetEditor);
    editor.onFieldChange('categoryId', 'new'); editor.onFieldChange('amount', '360');
    return ui.props(MonthlyBudgetEditor).onSubmit();
  }
  const actions = ui.props(QuietHeading).actions;
  const button = area === 'accounts' ? ui.find(actions, node => React.Children.toArray(node.props.children).includes('Nova conta'))! : actions;
  button.props.onClick(trigger);
  const form = () => ui.props(FinanceFormDialogShell);
  const fill = (id: string, value: string) => ui.find(form().children, node => node.props.id === id)!.props.onChange({ target: { value } });
  if (area === 'accounts') { fill('account-name', name); fill('account-balance', '360'); }
  else {
    fill('consortium-description', name); fill('consortium-total-amount', '360');
    fill('consortium-monthly-payment', '120'); fill('consortium-installment-count', '3');
  }
  return ui.find(form().footer, node => ['Criar', 'Criar Consórcio'].includes(node.props.children))!.props.onClick();
}

const unavailable = () => new Response(null, { status: 503 });
for (const area of Object.keys(otherScreens) as Area[]) {
  const { row, view } = otherScreens[area];
  const created = { ...row, id: 'new', name, description: name, categoryName: name, categoryId: 'new' };
  const response = (rows: object[]) => Response.json(area === 'monthly-budgets' ? { budgets: rows } : rows);
  const updated = () => response([row, created]);
  async function scenario(run: (ui: ReturnType<typeof mountView>, reads: PromiseWithResolvers<Response>[], html: () => string) => Promise<void>, initial: 'failure' | 'empty' | 'list' = 'list') {
    const previous = useAppStore.getState(), original = globalThis.fetch;
    const ui = mountView(view);
    const reads: PromiseWithResolvers<Response>[] = [];
    const methods: string[] = [];
    useAppStore.setState({ ...useAppStore.getInitialState(), currentView: area === 'monthly-budgets' ? 'dashboard' : area }, true);
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url.split('?')[0] !== `/api/${area}`) return Response.json(url === '/api/categories' ? [{ id: 'new', name, type: 'EXPENSE' }] : []);
      const method = init?.method ?? 'GET'; methods.push(method);
      if (method !== 'GET') return Response.json(created, { status: 201 });
      if (methods.length === 1) return initial === 'failure' ? unavailable() : response(initial === 'empty' ? [] : [row]);
      const read = Promise.withResolvers<Response>(); reads.push(read);
      return read.promise;
    }) as typeof fetch;
    try {
      ui.render(); await tick();
      const html = () => renderWithIntl(ui.render());
      expect(html()).toContain(initial === 'failure' ? 'role="alert"' : initial === 'empty' ? 'Nenhum' : 'Anterior');
      const submission = create(ui, area); await tick();
      expect(methods).toEqual(['GET', 'POST', 'GET']);
      await run(ui, reads, html);
      await submission;
      expect(methods.filter(m => m !== 'GET')).toEqual(['POST']);
    } finally { ui.unmount(); globalThis.fetch = original; useAppStore.setState(previous, true); }
  }

  test(`R7 ${area}: recarga em erro preserva valores identificados, sem sucesso obsoleto`, () => scenario(async (ui, reads, html) => {
    reads[0].resolve(updated()); await tick(); expect(html()).toContain(name);
    ui.reload(); expect(html()).not.toContain('Lista atualizada.');
    reads[1].resolve(unavailable()); await tick();
    expect(html()).toContain('role="alert"');
    expect(html()).toContain('última leitura');
    expect(html()).toContain(name);
    expect(html()).toContain('360,00');
    useAppStore.getState().setShowValues(false);
    expect(html()).not.toMatch(/987,65|360,00/);
    useAppStore.getState().setShowValues(true);
    ui.reload(); reads[2].resolve(updated()); await tick();
    expect(html()).not.toMatch(/última leitura|role="alert"/);
  }));

  if (area === 'installments' || area === 'consortiums') test(`R7 ${area}: sem leitura inicial não existe última leitura`, () => scenario(async (ui, reads, html) => {
    reads[0].resolve(unavailable()); await tick();
    expect(html()).toContain('Atualizar lista');
    expect(html()).not.toMatch(/última leitura|R\$|Nenhum (plano|consórcio) cadastrado/);
    const retry = ui.props(QuietFeedback).onReadback(); reads[1].resolve(updated()); await retry;
    expect(html()).toContain(name);
  }, 'failure'));

  test(`R8 ${area}: primeira criação invalida o vazio até a recuperação por GET`, () =>
    scenario((ui, reads) => firstCreation(ui, reads, response([created])), 'empty'));

  test(`R7 ${area}: vazio anterior não é confirmação de ausência após criar`, () => scenario(async (_, reads, html) => {
    reads[0].resolve(unavailable()); await tick();
    expect(html()).toContain('Atualizar lista');
    expect(html()).not.toMatch(/Nenhuma conta cadastrada|Nenhum investimento cadastrado|Nenhum orçamento definido|Nenhum plano cadastrado|Nenhum consórcio cadastrado/);
  }, 'empty'));

  test(`R7 ${area}: Recarregar recupera a falha confirmada com uma só leitura`, () => scenario(async (ui, reads, html) => {
    reads[0].resolve(unavailable()); await tick();
    expect(html()).toContain('Atualizar lista');
    ui.reload(); expect(reads).toHaveLength(2);
    reads[1].resolve(updated()); await tick();
    expect(html()).toContain(name);
    expect(html()).not.toMatch(/Atualizar lista|Atualizando|última leitura|role="alert"/);
  }));

  if (area === 'monthly-budgets') test('R7 Orçamento: recarregar depois da conferência não permite outro envio da abertura conferida', async () => {
    const original = globalThis.fetch;
    const ui = mountView(view);
    const previous = useAppStore.getState();
    let writes = 0;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { writes++; return unavailable(); }
      return url === '/api/categories' ? Response.json([{ id: 'new', name, type: 'EXPENSE' }]) : updated();
    }) as typeof fetch;
    try {
      ui.render(); await tick(); await create(ui, area);
      const editor = () => ui.find(ui.render(), node => node.type === MonthlyBudgetEditor)?.props;
      expect(editor()?.status).toBe('uncertain');
      await editor()!.onReadback(); expect(editor()?.status).toBe('checked');
      ui.reload(); await tick();
      expect(editor()?.status).not.toBe('checked');
      await editor()?.onSubmit(); expect(writes).toBe(1);
    } finally { ui.unmount(); globalThis.fetch = original; useAppStore.setState(previous, true); }
  });

  for (const first of ['antiga', 'vigente']) for (const status of [200, 503]) {
    test(`R7 ${area}: ${first} primeiro, vigente ${status} decide sem aguardar a substituída`, () => scenario(async (ui, reads, html) => {
      ui.reload(); expect(reads).toHaveLength(2);
      const stale = status === 200 ? unavailable() : updated();
      if (first === 'antiga') {
        reads[0].resolve(stale); await tick();
        expect(html()).not.toMatch(/Atualizar lista|Lista atualizada\.|987,65/);
      }
      reads[1].resolve(status === 200 ? updated() : unavailable()); await tick();
      const verify = () => {
        if (status === 200) {
          expect(html()).toContain(name);
          expect(html()).not.toMatch(/Atualizar lista|Atualizando|role="alert"|última leitura/);
          expect(ui.find(ui.render(), item => item.type === QuietFeedback && item.props.status === 'refreshing')).toBeUndefined();
        } else {
          expect(html()).toContain('Atualizar lista');
          expect(html()).toContain('última leitura');
          expect(html()).toContain('Anterior');
          expect(html()).not.toContain(name);
        }
      };
      verify();
      if (first === 'vigente') { reads[0].resolve(stale); await tick(); verify(); }
      if (status === 503) {
        const retry = ui.props(QuietFeedback).onReadback(); reads[2].resolve(updated()); await retry;
      }
      expect(reads).toHaveLength(status === 503 ? 3 : 2);
      expect(html()).toContain(name);
      expect(html()).not.toMatch(/Atualizar lista|última leitura|role="alert"/);
    }));
  }
}
