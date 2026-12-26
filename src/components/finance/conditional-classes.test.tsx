import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { scanFrontend } from '../../../.zscripts/check-frontend-architecture';
import { renderWithIntl } from '@/test-utils/intl';
import { BalanceProjectionContent } from './balance-projection';
import { DashboardContent } from './dashboard-view';
import { InstallmentPortfolio } from './installments-view';
import { InvestmentPortfolio } from './investments-view';
import { NetworthEvolutionContent } from './networth-evolution';

const noop = () => {};
const selected = 'bg-primary text-primary-foreground';
const unselected = 'text-muted-foreground hover:text-foreground hover:bg-muted/60';

function expectClasses(tag: string, classes: string) {
  expect(tag.match(/\bclass="([^"]+)"/)?.[1].split(/\s+/).sort()).toEqual(classes.split(' ').sort());
}

function expectPeriodButtons(html: string, base: string) {
  const buttons = html.match(/<button\b[^>]*\baria-pressed="(?:true|false)"[^>]*>/g) ?? [];
  expect(buttons).toHaveLength(4);
  expect(buttons.filter((tag) => tag.includes('aria-pressed="true"'))).toEqual([buttons[1]]);
  for (const [index, tag] of buttons.entries()) {
    expectClasses(tag, base + ' ' + (index === 1 ? selected : unselected));
  }
}

function ddWithClasses(html: string) {
  return html.match(/<dd\b[^>]*>/g) ?? [];
}

test('as seis composições de produção não precisam de exceção no scanner AST', () => {
  const files = ['balance-projection', 'dashboard-view', 'installments-view', 'investments-view', 'networth-evolution'];
  const { occurrences } = scanFrontend(files.map((name) => [
    'src/components/finance/' + name + '.tsx',
    readFileSync(new URL('./' + name + '.tsx', import.meta.url), 'utf8'),
  ] as const));
  expect(occurrences).toEqual([]);
});

test('projeção de saldo mantém a aparência dos períodos pressionado e não pressionado', () => {
  const html = renderWithIntl(<BalanceProjectionContent data={null} loading={false} selectedMonths={6} onSelectMonths={noop} onRetry={noop} />, 'pt');
  expectPeriodButtons(html, 'min-h-9 rounded-md px-2 text-xs font-medium');
});

test('Resumo mantém o tamanho responsivo da métrica dominante e das métricas comuns', () => {
  const html = renderWithIntl(<DashboardContent showValues retry={noop} query={{ status: 'ready', data: {
    totalBalance: 100, totalCardBalance: 10, totalCardLimit: 50, monthIncome: 30, monthExpense: 20,
    monthlyTrend: [], accountBalances: [], expenseByCategory: [], recentTransactions: [], recentPurchases: [],
  } }} />, 'pt');
  const values = ddWithClasses(html).filter((tag) => tag.includes('[overflow-wrap:anywhere]'));
  expect(values).toHaveLength(3);
  const base = 'font-mono tabular-nums tracking-tight mt-1 font-semibold [overflow-wrap:anywhere]';
  expectClasses(values[0], base + ' text-4xl sm:text-5xl');
  for (const tag of values.slice(1)) expectClasses(tag, base + ' text-xl sm:text-2xl');
});

test('Parcelas e Investimentos mantêm o destaque tipográfico apenas na primeira métrica', () => {
  const htmls = [
    renderWithIntl(<InstallmentPortfolio summary={{ totalFinanced: 90, totalPaid: 30, remaining: 60, overdueCount: 0 }} count={0} records={[]} filter="ALL" onFilter={noop} onNew={noop} onOpen={noop} />, 'pt'),
    renderWithIntl(<InvestmentPortfolio summary={{ totalInvested: 90, currentTotal: 100, rentabilidade: 11, dividendsReceived: 0 }} count={0} records={[]} filter="ALL" onFilter={noop} onNew={noop} onOpen={noop} onEdit={noop} onDelete={noop} />, 'pt'),
  ];
  for (const html of htmls) {
    const values = ddWithClasses(html).filter((tag) => tag.includes('tabular-nums'));
    expect(values).toHaveLength(4);
    const base = 'mt-1 break-words wrap-anywhere font-mono font-semibold tabular-nums';
    expectClasses(values[0], base + ' text-xl');
    for (const tag of values.slice(1)) expectClasses(tag, base + ' text-base');
  }
});

test.each([
  [10, 'text-[var(--money)]'],
  [0, 'text-[var(--money)]'],
  [-10, 'text-[var(--debt)]'],
] as const)('patrimônio mantém foco e seleção dos períodos e o tom da variação %s', (changePercent, tone) => {
  const html = renderWithIntl(<NetworthEvolutionContent loading={false} selectedMonths={6} onSelectMonths={noop} fetchData={noop} data={{ monthlyData: [
    { month: 'jan', netWorth: 100, assets: 110, liabilities: 10, changePercent, changeAmount: changePercent },
  ] }} />, 'pt');
  expectPeriodButtons(html, 'min-h-9 px-3 py-1 rounded-md text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary');
  const values = (html.match(/<span\b[^>]*>/g) ?? []).filter((tag) => tag.includes('tabular-nums') && /text-\[var\(--(?:money|debt)\)\]/.test(tag));
  expect(values).toHaveLength(1);
  expectClasses(values[0], 'font-mono text-xs font-semibold tabular-nums ' + tone);
});
