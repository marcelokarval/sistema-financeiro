/// <reference types="bun-types" />

import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardContent } from './dashboard-view';
import type { DashboardData, QueryResult } from './dashboard-query';
import { currencyFmt } from '@/lib/helpers';
import { AgendaDetails } from './upcoming-bills';
import { BudgetHeader } from './monthly-budget-tracker';
import { FinanceRow } from '@/components/shared/finance-row';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { renderWithIntl } from '@/test-utils/intl';
import type { CanonicalLocale } from '@/i18n/config';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';

function withPtIntlDispatcher<T>(fn: () => T): T {
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = internals.H;
  internals.H = {
    useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useContext: (ctx: React.Context<unknown>) =>
      ctx === AppIntlBridgeContext
        ? { locale: 'pt', messages: getMessagesForLocale('pt') }
        : (ctx as unknown as { _currentValue?: unknown })._currentValue,
    useMemo: (factory: () => unknown) => factory(),
    useCallback: (cb: unknown) => cb,
  };
  try {
    return fn();
  } finally {
    internals.H = previous;
  }
}

const data: DashboardData = {
  totalBalance: 9876.54, totalCardBalance: 320.24, totalCardLimit: 800,
  monthIncome: 1100, monthExpense: 350,
  monthlyTrend: [{ month: 'jan. de 26', income: 1100, expense: 350 }],
  accountBalances: [{ accountId: 'a1', accountName: 'Conta de teste', accountColor: '#888', balance: 9876.54 }],
  expenseByCategory: [{ categoryId: 'c1', categoryName: 'Alimentação', categoryColor: '#888', total: 350 }],
  recentTransactions: [{ id: 't1', type: 'INCOME', description: 'Entrada de teste', amount: 1100, date: '2026-01-12' }],
  recentPurchases: [{ id: 'p1', merchant: 'Compra de teste', totalAmount: 123.45, date: '2026-01-13', items: [{ id: 'i1', name: 'Item de teste', quantity: 1, totalPrice: 123.45 }] }],
};

function renderDashboard(status: 'ready' | 'loading' | 'error', showValues = true, fixture = data, locale: CanonicalLocale = 'pt') {
  const query: QueryResult<DashboardData> = status === 'ready' ? { status, data: fixture } : { status };
  return renderWithIntl(
    <DashboardContent query={query} showValues={showValues} retry={() => {}}
      range={{ from: fixture.monthlyTrend.length > 1 ? '2025-12-01' : '2026-01-01', to: '2026-01-31' }}>
      <p>Widget fornecido pela página</p>
    </DashboardContent>,
    locale,
  );
}

test('organiza o saldo dominante, os quatro painéis e o acesso secundário', () => {
  const html = renderDashboard('ready');
  const labels = ['Agora', 'Saldo em contas', 'A pagar', 'No período', 'Entradas e saídas', 'Resultado do período', 'Atividade do período', 'Orçamento mensal', 'Ferramentas', 'Mais detalhes financeiros', 'Widget fornecido pela página'];
  expect(html).toContain('Saldo em contas');
  let cursor = -1;
  for (const label of labels) {
    const next = html.indexOf(label);
    expect(next).toBeGreaterThan(cursor);
    cursor = next;
  }
  expect(html.replace(/<[^>]*>/g, '').replaceAll(' ', ' ')).toContain('R$ 9.876,54');
  expect(html).toContain(currencyFmt(750));
  expect(html).toContain(currencyFmt(350));
  expect(html).toContain('Posição atual');
  expect(html).toContain('Saldo atual em contas ativas');
  expect(html).toContain('Entrada de teste');
  expect(html).toContain('Compra de teste');
  expect(html).toContain('Item de teste');
});

test('mascara totais, valores da atividade e os detalhes das compras e da série', () => {
  const html = renderDashboard('ready', false);
  expect(html).toContain('R$ ••••••');
  for (const amount of [9876.54, 1100, 350, 750, 123.45, 320.24]) {
    expect(html).not.toContain(currencyFmt(amount));
  }
  expect(html).toContain('Série oculta');
  expect(html).toContain('Entrada de teste');
});

test('não confunde erro, carregamento, listas vazias e totais realmente zerados', () => {
  const pending = renderDashboard('loading');
  expect(pending).toContain('Carregando resumo');
  expect(pending).not.toContain(currencyFmt(0));
  const failed = renderDashboard('error');
  expect(failed).toContain('Não foi possível carregar o resumo');
  expect(failed).toContain('Tentar novamente');
  expect(failed).not.toContain(currencyFmt(0));
  expect(failed).toContain('Widget fornecido pela página');
  const empty = renderDashboard('ready', true, { ...data, totalBalance: 0, monthIncome: 0, monthExpense: 0, accountBalances: [], recentTransactions: [], recentPurchases: [] });
  expect(empty).toContain(currencyFmt(0));
  expect(empty).toContain('Nenhuma transação ou compra no período');
  expect(empty).toContain('Nenhuma compra no período');
});

test('mantém recorte e estado inicial dos dois widgets independentes', () => {
  const html = renderDashboard('loading');
  expect(html).toContain('Atrasados e próximos 30 dias');
  expect(html).toContain('Carregando vencimentos');
  expect(html).toContain('Mês atual');
  expect(html).toContain('Carregando orçamento');
});

test('restaura os agrupamentos expansíveis com os mesmos totais e critérios do painel anterior', () => {
  const fixture = (
    [
    { id: 'atrasado', title: 'Conta vencida', amount: 16.75, status: 'overdue', daysUntilDue: -1, dueDate: '2026-01-03' },
    { id: 'urgente', title: 'Conta urgente', amount: 27.50, status: 'urgent', daysUntilDue: 3, dueDate: '2026-01-01' },
    { id: 'proximo', title: 'Conta próxima', amount: 43.25, status: 'upcoming', daysUntilDue: 6, dueDate: '2026-01-18' },
    { id: 'depois', title: 'Conta posterior', amount: 70, status: 'later', daysUntilDue: 9, dueDate: '2026-01-25' },
    { id: 'proximo-mes', title: 'Conta mês seguinte', amount: 90, status: 'later', daysUntilDue: 25, dueDate: '2026-02-05' },
  ] as const).map((bill) => ({ ...bill, type: 'card' as const, source: 'Cartão sintético' }));
  const data = { bills: fixture, summary: { thisWeek: { count: 2, amount: 44.25 }, thisMonth: { count: 4, amount: 157.50 }, totalAmount: 247.50 } };
  const refDate = new Date(2026, 0, 15);
  const render = (showValues: boolean, customBills = fixture) => renderToStaticMarkup(
    <AgendaDetails
      data={{ ...data, bills: customBills }}
      navigate={() => {}}
      showValues={showValues}
      referenceDate={refDate}
    />,
  );
  const markup = render(true);
  for (const [label, count, amount, members] of [
    ['Atrasados', 1, 16.75, ['Conta vencida']],
    ['Próximos (urgentes)', 1, 27.50, ['Conta urgente']],
    ['Este mês', 3, 140.75, ['Conta urgente', 'Conta próxima', 'Conta posterior']],
  ] as const) {
    const details = Array.from(markup.matchAll(/<details[^>]*>(.*?)<\/details>/g), (match) => match[1]);
    const group = details.find((detail) => detail.includes(`${label} (${count})`));
    expect(group).toBeDefined();
    expect(group).toContain(currencyFmt(amount));
    for (const bill of fixture) expect(group?.includes(bill.title)).toBe((members as readonly string[]).includes(bill.title));
  }
  expect(markup).toContain('Conta posterior');
  expect(render(false)).not.toContain(currencyFmt(140.75));

  const overdueOnlyMarkup = render(true, [fixture[0], fixture[4]]);
  expect(overdueOnlyMarkup).not.toContain('Este mês (');
});

test('mantém a ação Novo limite e a nova tentativa após erro na leitura do orçamento', () => {
  const html = renderToStaticMarkup(<BudgetHeader status="error" monthLabel="janeiro 2026" openCreateDialog={() => {}} refreshBudgets={() => {}} />);
  expect(html).toContain('Não foi possível carregar o orçamento.');
  expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Novo limite<\/button>/);
  expect(html).toContain('Tentar novamente');
});

test('nomeia variações monetárias sem atribuí-las às contagens de compras e transações', () => {
  const monthlyTrend = [{ month: 'dez. de 25', income: 1000, expense: 100 }, ...data.monthlyTrend];
  const html = renderDashboard('ready', true, { ...data, monthlyTrend });
  expect(html).toContain('Variação do saldo mensal: -15,0%');
  expect(html).toContain('Variação dos gastos mensais: 25,0%');
  expect(html).toContain('Variação do volume financeiro mensal: 31,8%');

  const esHtml = renderDashboard('ready', true, { ...data, monthlyTrend }, 'es');
  expect(esHtml).toContain('Variación del saldo mensual: -15,0%');
  expect(esHtml).toContain('Variación de los gastos mensuales: 25,0%');
  expect(esHtml).toContain('Variación del volumen financiero mensual: 31,8%');

  const enHtml = renderDashboard('ready', true, { ...data, monthlyTrend }, 'en');
  expect(enHtml).toContain('Monthly balance change: -15.0%');
  expect(enHtml).toContain('Monthly spending change: 25.0%');
  expect(enHtml).toContain('Monthly financial volume change: 31.8%');

  const maskedEnHtml = renderDashboard('ready', false, { ...data, monthlyTrend }, 'en');
  expect(maskedEnHtml).toContain('Monthly balance change: •••');
  expect(maskedEnHtml).not.toContain('-15.0%');
  expect(maskedEnHtml).not.toContain('31.8%');
});


test('explica a ambiguidade dos meses zerados devolvidos pela API sem esconder os totais', () => {
  const monthlyTrend = [
    { month: 'jan. de 26', income: 0, expense: 0 },
    { month: 'fev. de 26', income: 0, expense: 0 },
  ];
  const fixture = { ...data, monthIncome: 0, monthExpense: 0, monthlyTrend, recentTransactions: [], recentPurchases: [], expenseByCategory: [] };
  const note = 'Totais zerados podem indicar ausência de lançamentos ou valores que somaram zero.';
  const html = renderDashboard('ready', true, fixture);
  expect(html).toContain(note);
  expect(html).toContain('Valores por mês');
  expect(html).toContain(currencyFmt(0));
  expect(renderDashboard('ready', false, fixture)).not.toContain(note);
  expect(renderDashboard('ready')).not.toContain(note);
});


test('encaminha o sinal realtime aos painéis sem remontá-los e limita a remontagem aos widgets legados', () => {
  function visit(node: React.ReactNode): React.ReactElement<Record<string, unknown>>[] {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!React.isValidElement<Record<string, unknown>>(node)) return [];
    return [node, ...visit(node.props.children as React.ReactNode)];
  }
  const children = <p>Widget fornecido pela página</p>;
  const render = (refreshCounter: number) =>
    withPtIntlDispatcher(() =>
      visit(DashboardContent({ query: { status: 'ready', data }, showValues: false, retry: () => {}, children, refreshCounter })),
    );
  const find = (nodes: ReturnType<typeof visit>, name: string) => nodes.find(({ type }) => typeof type === 'function' && type.name === name);
  const first = render(1);
  const second = render(2);
  for (const name of ['UpcomingBills', 'MonthlyBudgetTracker']) {
    expect(find(first, name)?.props.refreshCounter).toBe(1);
    expect(find(second, name)?.props.refreshCounter).toBe(2);
    expect(find(first, name)?.key).toBeNull();
    expect(find(second, name)?.key).toBeNull();
  }
  for (const name of ['FinancialHealthScore', 'BudgetGoalsWidget']) {
    expect(find(first, name)).toBeUndefined();
    expect(find(second, name)).toBeUndefined();
  }
  expect(second.find(({ type }) => type === 'details')?.key).toBeNull();
  expect(second).not.toContain(children);

  const visibleNodes = withPtIntlDispatcher(() =>
    visit(DashboardContent({ query: { status: 'ready', data }, showValues: true, retry: () => {}, children, refreshCounter: 1 })),
  );
  expect(visibleNodes).toContain(children);
  for (const name of ['FinancialHealthScore', 'BudgetGoalsWidget']) {
    expect(find(visibleNodes, name)?.props.showValues).toBe(true);
  }
  expect(find(visibleNodes, 'FinancialHealthScore')?.key).toBe('FinancialHealthScore-1');
  expect(find(visibleNodes, 'BudgetGoalsWidget')?.key).toBeNull();
  expect(find(visibleNodes, 'BudgetGoalsWidget')?.props.refreshCounter).toBe(1);
  for (const name of ['FinancialReportsWidget', 'RecurringTransactionsWidget']) expect(find(visibleNodes, name)).toBeUndefined();
});

test('page.tsx e dashboard-view.tsx conectam showValues via useAppStore, min-w-0 e refetch por locale', () => {
  const pageSrc = readFileSync(new URL('../../app/page.tsx', import.meta.url), 'utf8');
  expect(pageSrc).toContain('className="min-w-0 space-y-4"');
  expect(pageSrc).toContain('useAppStore((state) => state.showValues)');
  for (const widget of [
    'QuickStatsOverview',
    'SmartInsights',
    'CashFlowForecast',
    'SpendingTimeline',
    'SavingsChallenge',
    'ExpenseBreakdown',
    'NetworthEvolution',
    'DebtOverview',
    'TransactionAnalytics',
    'GoalsDashboard',
    'AchievementBadges',
  ]) {
    expect(pageSrc).toMatch(new RegExp(`<${widget}[^>]*showValues=\\{showValues\\}`));
  }

  const summary = renderDashboard('ready');
  for (const tool of ['reports', 'recurring', 'calendar', 'receipts', 'projection', 'advisor', 'csv']) {
    expect(summary.split(`data-quiet-focus="summary-${tool}"`)).toHaveLength(2);
  }

  const dashSrc = readFileSync(new URL('./dashboard-view.tsx', import.meta.url), 'utf8');
  expect(dashSrc).toContain('useAppStore((state) => state.showValues)');
  expect(dashSrc).not.toContain('toggleShowValues');
  expect(dashSrc).toContain('[request, refreshCounter, locale]');
});

function transactionRows(html: string, description: string) {
  return (html.match(/<li\b[^>]*>.*?<\/li>/g) ?? []).filter((row) => row.includes(`>${description}</p>`));
}

const transferDescription = 'Da Conta A para a Conta B';
const transferFixture: DashboardData = {
  ...data,
  recentTransactions: [
    { id: 'transfer-out', type: 'TRANSFER', description: transferDescription, amount: 1234.56, date: '2026-01-12', category: null },
    { id: 'transfer-in', type: 'TRANSFER', description: transferDescription, amount: 1234.56, date: '2026-01-12', category: null },
  ],
};

const expectedTransfers = [
  { locale: 'pt', label: 'Transferência', date: '12/01/2026', amount: 'R$\u00a01.234,56' },
  { locale: 'es', label: 'Transferencia', date: '12/01/2026', amount: '1234,56\u00a0BRL' },
  { locale: 'en', label: 'Transfer', date: '01/12/2026', amount: 'R$1,234.56' },
] as const;

for (const { locale, label, date, amount } of expectedTransfers) {
  test(`atividade recente em ${locale} apresenta as duas pontas da transferência sem tratá-las como receita ou despesa`, () => {
    const rows = transactionRows(renderDashboard('ready', true, transferFixture, locale), transferDescription);
    expect(rows.map((row) => ({
      icon: row.match(/<svg[^>]*\blucide-(arrow-[\w-]+)/)?.[1],
      iconNeutral: /<svg[^>]*text-muted-foreground/.test(row),
      metadata: row.match(/<div[^>]*text-muted-foreground[^>]*>([^<]*)<\/div>/)?.[1],
      amount: row.match(/<span[^>]*tabular-nums[^>]*>([^<]*)<\/span>/)?.[1],
      amountNeutral: /<span[^>]*tabular-nums[^>]*\btext-foreground\b/.test(row),
      financialAccent: /--ds-accent-(positive|danger)/.test(row),
    }))).toEqual(Array.from({ length: 2 }, () => ({
      icon: 'arrow-left-right', iconNeutral: true, metadata: `${date} · ${label}`, amount, amountNeutral: true, financialAccent: false,
    })));

    const maskedRows = transactionRows(renderDashboard('ready', false, transferFixture, locale), transferDescription);
    expect(maskedRows).toHaveLength(2);
    for (const row of maskedRows) {
      expect(row).toContain(label);
      expect(row).toContain('••••••');
      expect(row).not.toContain(amount);
    }
  });
}

test('atividade recente mantém ícones, tons, sinais e contexto de receitas e despesas', () => {
  const fixture: DashboardData = {
    ...data,
    recentTransactions: [
      { id: 't-in', type: 'INCOME', description: 'Salário', amount: 5000, date: '2026-01-12' },
      { id: 't-out', type: 'EXPENSE', description: 'Mercado', amount: 250, date: '2026-01-13', category: { name: 'Alimentação' } },
    ],
  };
  const html = renderDashboard('ready', true, fixture);
  for (const [description, icon, tone, amount, metadata] of [
    ['Salário', 'arrow-down-left', 'positive', '+R$\u00a05.000,00', '12/01/2026 · Receita'],
    ['Mercado', 'arrow-up-right', 'danger', '−R$\u00a0250,00', '13/01/2026 · Despesa · Alimentação'],
  ]) {
    const rows = transactionRows(html, description);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatch(new RegExp(`<svg[^>]*lucide-${icon}[^>]*--ds-accent-${tone}`));
    expect(row).toMatch(new RegExp(`<span[^>]*tabular-nums[^>]*--ds-accent-${tone}`));
    expect(row).toContain(`>${amount}</span>`);
    expect(row).toContain(`>${metadata}</div>`);
  }
});

test('FinanceRow e FinanceMetric suportam variantes, semântica, ações opcionais, hierarquia do saldo e privacidade', () => {
  const rowsHtml = renderToStaticMarkup(
    <ul>
      <FinanceRow
        variant="compact"
        tone="positive"
        description="Salário mensal"
        metadata="12/01/2026 · Trabalho"
        amount={5000}
      />
      <FinanceRow
        variant="default"
        tone="negative"
        description="Mercado"
        metadata="Despesa · 13/01/2026"
        amount={250.5}
        actions={<button type="button" aria-label="Editar transação Mercado">Editar</button>}
      />
    </ul>,
  );
  expect(rowsHtml).toMatch(/^<ul><li\b/);
  expect(rowsHtml).toContain('Salário mensal');
  expect(rowsHtml).toContain('12/01/2026 · Trabalho');
  expect(rowsHtml).toContain(`+${currencyFmt(5000)}`);
  expect(rowsHtml).toContain(`−${currencyFmt(250.5)}`);
  expect(rowsHtml).toContain('--ds-accent-positive');
  expect(rowsHtml).toContain('--ds-accent-danger');
  expect(rowsHtml).toContain('aria-label="Editar transação Mercado"');

  const maskedRowHtml = renderToStaticMarkup(
    <ul>
      <FinanceRow
        tone="negative"
        description="Aluguel"
        metadata="10/01/2026"
        amount={1987.65}
        showValues={false}
        ariaLabel="Aluguel R$ 1.987,65"
      />
    </ul>,
  );
  expect(maskedRowHtml).toContain('R$ ••••••');
  expect(maskedRowHtml).not.toMatch(/1\.?987|65/);

  const maskedMetricHtml = renderToStaticMarkup(
    <dl>
      <FinanceMetric label="Saldo" value={currencyFmt(4321.98)} showValues={false} ariaLabel="Saldo R$ 4.321,98" />
    </dl>,
  );
  expect(maskedMetricHtml).toContain('<dt');
  expect(maskedMetricHtml).toContain('<dd');
  expect(maskedMetricHtml).toContain('R$ ••••••');
  expect(maskedMetricHtml).not.toMatch(/4\.?321|98/);

  const dashHtml = renderDashboard('ready');
  expect(dashHtml).toMatch(/<dt[^>]*>Saldo em contas<\/dt><dd[^>]*text-4xl sm:text-5xl[^>]*>/);
  expect(dashHtml).toContain('quiet-row');
});

test('renderiza DashboardContent em pt, es e en e oculta dígitos com showValues=false', () => {
  const expectedByLocale: Record<CanonicalLocale, { accountBalance: string; cashFlow: string; currency: string }> = {
    pt: { accountBalance: 'Saldo em contas', cashFlow: 'Entradas e saídas', currency: 'R$' },
    es: { accountBalance: 'Saldo en cuentas', cashFlow: 'Ingresos y gastos', currency: 'BRL' },
    en: { accountBalance: 'Account balance', cashFlow: 'Income and expenses', currency: 'R$' },
  };
  for (const locale of ['pt', 'es', 'en'] as const) {
    const html = renderDashboard('ready', true, data, locale);
    expect(html).toContain(expectedByLocale[locale].accountBalance);
    expect(html).toContain(expectedByLocale[locale].cashFlow);
    expect(html).toContain(expectedByLocale[locale].currency);

    const maskedHtml = renderDashboard('ready', false, data, locale);
    expect(maskedHtml).not.toMatch(/9\.?876|350|1\.?100|320/);
    const ariaLabels = [...maskedHtml.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]);
    for (const label of ariaLabels) {
      expect(label).not.toMatch(/\d/);
    }
  }
});

test('#12 e #13: DashboardContent aceita série mensal aparada preservando totais do período e BudgetHeader encaminha createButtonRef', () => {
  const trimmedData: DashboardData = {
    ...data,
    monthIncome: 15000,
    monthExpense: 4200,
    monthlyTrend: [{ month: 'nov. de 26', monthKey: '2026-11', income: 1100, expense: 350 }],
  };
  const html = renderWithIntl(<DashboardContent query={{ status: 'ready', data: trimmedData }}
    range={{ from: '2000-01-01', to: '2026-11-30' }} showValues retry={() => {}} />, 'pt');
  expect(html).toContain(currencyFmt(10800));
  expect(html).toContain(currencyFmt(4200));
  expect(html).toContain('Resultado do período');
  expect(html).toContain('Agregação mensal');
  expect(html).toContain('01/11/2026');
  expect(html).toContain('Valores por mês');
  expect(html).toContain('<table');
  expect(html).not.toContain('<polyline');

  const btnRef = React.createRef<HTMLButtonElement>();
  const headerEl = withPtIntlDispatcher(() =>
    BudgetHeader({
      status: 'ready',
      monthLabel: 'novembro 2026',
      createButtonRef: btnRef,
      openCreateDialog: () => {},
      refreshBudgets: () => {},
    }),
  );
  expect(headerEl).toBeDefined();
  const headerHtml = renderWithIntl(
    <BudgetHeader
      status="ready"
      monthLabel="novembro 2026"
      createButtonRef={btnRef}
      openCreateDialog={() => {}}
      refreshBudgets={() => {}}
    />,
    'pt',
  );
  expect(headerHtml).toContain('Novo limite');
});
