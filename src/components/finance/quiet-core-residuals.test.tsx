/// <reference types="bun-types" />

import { describe, expect, test } from 'bun:test';
import React, { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { QuickStatsOverview, QuickStatsPanel } from './quick-stats-overview';
import { SavingsChallengeContent } from './savings-challenge';
import { SmartInsightsContent } from './smart-insights';
import { InvestmentEntries } from './investments-view';
import { AdvisorComposer } from './advisor-composer';
import { NotificationPanel } from './notification-panel';
import { QueryPanel } from '@/components/shared/query-panel';
import { renderWithIntl } from '@/test-utils/intl';
import { CANONICAL_LOCALES } from '@/i18n/config';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';

function withPtIntlDispatcher<T>(fn: () => T): T {
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = internals.H;
  internals.H = {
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

describe('Wave 1 — remoção de framer-motion e residuais do core', () => {
  test('nenhum arquivo em src/ importa framer-motion', () => {
    for (const file of [
      '../../app/page.tsx',
      './app-header.tsx',
      './app-overlays.tsx',
      './global-search.tsx',
      './global-search-result.tsx',
      './notification-panel.tsx',
      './ai-advisor.tsx',
      './advisor-composer.tsx',
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).not.toContain('framer-motion');
      expect(source).not.toMatch(/<motion\.|AnimatePresence|MotionConfig/);
    }
  });

  test('AdvisorComposer separa sugestões e envio com validação de rascunho e estado pendente', () => {
    const emptyHtml = renderToStaticMarkup(
      <AdvisorComposer
        suggestions={['Como economizar mais?', 'Meta de investimento']}
        inputValue="   "
        isLoading={false}
        inputRef={createRef()}
        onInputChange={() => {}}
        onSubmit={() => {}}
        onSuggestionClick={() => {}}
        onKeyDown={() => {}}
      />,
    );
    expect(emptyHtml).toContain('Sugestões de perguntas');
    expect(emptyHtml).toContain('Como economizar mais?');
    expect(emptyHtml).toContain('aria-label="Sua dúvida financeira"');
    expect(emptyHtml).toMatch(/<button[^>]*type="submit"[^>]*aria-label="Enviar mensagem"[^>]*disabled/);

    const readyHtml = renderToStaticMarkup(
      <AdvisorComposer
        suggestions={['Como economizar mais?']}
        inputValue="Resumo do mês"
        isLoading={false}
        onInputChange={() => {}}
        onSubmit={() => {}}
        onSuggestionClick={() => {}}
        onKeyDown={() => {}}
      />,
    );
    expect(readyHtml).not.toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  test('NotificationPanel adota QueryPanel preservando seção sem role=dialog e estado de carregamento', () => {
    const html = renderToStaticMarkup(<NotificationPanel isOpen onClose={() => {}} />);
    expect(html).toContain('<section');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Carregando atividades…');
    expect(html).not.toContain('role="dialog"');
  });

  test('QuickStatsPanel consome séries históricas reais (monthlySavingsHistory, investmentsHistory, cardDebtHistory) da API', () => {
    const source = readFileSync(new URL('./quick-stats-overview.tsx', import.meta.url), 'utf8');
    expect(source).toContain('monthlySavingsHistory');
    expect(source).toContain('investmentsHistory');
    expect(source).toContain('cardDebtHistory');

    const html = renderToStaticMarkup(
      <QuickStatsPanel
        data={{
          current: {
            totalBalance: 5000,
            cardDebt: 800,
            investments: 12000,
            savingsGoals: 3000,
            netWorth: 19200,
            monthlyIncome: 6000,
            monthlyExpense: 3500,
            monthlySavings: 2500,
            savingsRate: 41.7,
          },
          sparklines: {
            balance: [1000, 2000, 3000, 4000, 4500, 5000],
            income: [5000, 5200, 5400, 5600, 5800, 6000],
            expense: [3000, 3100, 3200, 3300, 3400, 3500],
          },
          monthlySavingsHistory: [2000, 2100, 2200, 2300, 2400, 2500],
          investmentsHistory: [10000, 10400, 10800, 11200, 11600, 12000],
          cardDebtHistory: [500, 600, 700, 750, 780, 800],
          changes: {
            incomeVsLastMonth: 3.4,
            expenseVsLastMonth: 2.9,
            savingsVsLastMonth: 4.2,
          },
        }}
      />,
    );

    expect(html).toContain('Histórico de economia mensal');
    expect(html).toContain('Histórico de investimentos');
    expect(html).toContain('Histórico da dívida em cartões');
    expect(html).not.toContain('Estimativa sem histórico');
    expect(html).not.toContain('Proporção das despesas');
  });

  test('AccountsView expõe edição e exclusão inline de transações ligadas a PUT/DELETE /api/transactions', () => {
    const source = readFileSync(new URL('./accounts-view.tsx', import.meta.url), 'utf8');
    expect(source).toContain("t('detail.editTransactionAria'");
    expect(source).toContain("t('detail.deleteTransactionAria'");
    expect(source).toContain("method: 'PUT'");
    expect(source).toContain('/api/transactions?id=');
    expect(source).toContain("t('transactionDialog.deleteTitle')");
  });

  test('InvestmentEntries e InvestmentsView expõem edição e exclusão inline de transações de investimento', () => {
    const source = readFileSync(new URL('./investments-view.tsx', import.meta.url), 'utf8');
    expect(source).toContain("t('deleteTx.title')");
    expect(source).toContain('/api/investments/transactions');
    expect(source).toContain("method: 'PUT'");
    expect(source).toContain('/api/investments/transactions?id=');

    const html = renderToStaticMarkup(
      <InvestmentEntries
        transactions={[{ id: 'tx-1', type: 'APORTE', amount: 500, date: '2026-05-01', description: 'Aporte mensal' }]}
        onNew={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );
    expect(html).toContain('aria-label="Editar transação: Aporte mensal"');
    expect(html).toContain('aria-label="Excluir transação: Aporte mensal"');
  });

  test('renderiza AdvisorComposer, NotificationPanel, QuickStatsPanel e InvestmentEntries em pt, es e en sem chaves cruas', () => {
    const expected = {
      pt: { send: 'Enviar mensagem', loadingNotif: 'Carregando atividades…', savingsTitle: 'Histórico de economia mensal', editTx: 'Editar transação: Aporte mensal', currency: 'R$' },
      es: { send: 'Enviar mensaje', loadingNotif: 'Cargando actividades…', savingsTitle: 'Historial de ahorro mensual', editTx: 'Editar transacción: Aporte mensal', currency: 'BRL' },
      en: { send: 'Send message', loadingNotif: 'Loading activity…', savingsTitle: 'Monthly savings history', editTx: 'Edit transaction: Aporte mensal', currency: 'R$' },
    } as const;

    for (const locale of CANONICAL_LOCALES) {
      const composerHtml = renderWithIntl(
        <AdvisorComposer
          suggestions={['Q1']}
          inputValue=""
          isLoading={false}
          onInputChange={() => {}}
          onSubmit={() => {}}
          onSuggestionClick={() => {}}
          onKeyDown={() => {}}
        />,
        locale,
      );
      expect(composerHtml).toContain(`aria-label="${expected[locale].send}"`);
      expect(composerHtml).not.toContain('MISSING_MESSAGE');

      const notifHtml = renderWithIntl(<NotificationPanel isOpen onClose={() => {}} />, locale);
      expect(notifHtml).toContain(expected[locale].loadingNotif);

      const quickStatsHtml = renderWithIntl(
        <QuickStatsPanel
          data={{
            current: { totalBalance: 5000, cardDebt: 800, investments: 12000, savingsGoals: 3000, netWorth: 19200, monthlyIncome: 6000, monthlyExpense: 3500, monthlySavings: 2500, savingsRate: 41.7 },
            sparklines: { balance: [1000, 5000], income: [5000, 6000], expense: [3000, 3500] },
            monthlySavingsHistory: [2000, 2500],
            investmentsHistory: [10000, 12000],
            cardDebtHistory: [500, 800],
            changes: { incomeVsLastMonth: 3.4, expenseVsLastMonth: 2.9, savingsVsLastMonth: 4.2 },
          }}
        />,
        locale,
      );
      expect(quickStatsHtml).toContain(expected[locale].savingsTitle);
      expect(quickStatsHtml).toContain(expected[locale].currency);

      const entriesHtml = renderWithIntl(
        <InvestmentEntries
          transactions={[{ id: 'tx-1', type: 'APORTE', amount: 500, date: '2026-05-01', description: 'Aporte mensal' }]}
          onNew={() => {}}
          onEdit={() => {}}
          onDelete={() => {}}
        />,
        locale,
      );
      expect(entriesHtml).toContain(`aria-label="${expected[locale].editTx}"`);
    }
  });
});

test('Quick Stats identifica o intervalo de fluxo, mantém posição atual e mascara valores em pt/es/en', () => {
  const flowData = {
    current: { totalBalance: 1000, cardDebt: 90, investments: 0, savingsGoals: 0, netWorth: 910, monthlyIncome: 600, monthlyExpense: 45, monthlySavings: 555, savingsRate: 92.5 },
    sparklines: { balance: [1000, 910], income: [0, 600], expense: [20, 25] },
    changes: { incomeVsLastMonth: 0, expenseVsLastMonth: 0, savingsVsLastMonth: 0 },
    flowPeriod: { monthKeys: ['2027-01', '2027-02'], localMonth: '2027-02', recurringMonth: '2027-01' },
  } satisfies Parameters<typeof QuickStatsPanel>[0]['data'];
  const labels = {
    pt: ['Fluxo:', 'janeiro', 'fevereiro', 'Posição atual'],
    es: ['Flujo:', 'enero', 'febrero', 'Posición actual'],
    en: ['Cash flow:', 'January', 'February', 'Current position'],
  } as const;
  for (const locale of CANONICAL_LOCALES) {
    const [flow, first, last, position] = labels[locale];
    for (const showValues of [true, false]) {
      const html = renderWithIntl(<QuickStatsPanel data={flowData} showValues={showValues} />, locale);
      expect(html).toContain(flow);
      expect(html).toMatch(new RegExp(`${first}[^<]+${last}`));
      expect(html).toContain(position);
      expect(html).not.toContain('2027-02');
      if (showValues) expect(html).toMatch(locale === 'es' ? /910,00\sBRL/ : /R\$\s?910[,.]00/);
      else expect(html).not.toMatch(/910[,.]00|92[,.]5/);
    }
    const same = { ...flowData, flowPeriod: { monthKeys: ['2027-02'], localMonth: '2027-02', recurringMonth: '2027-02' } };
    expect(renderWithIntl(<QuickStatsPanel data={same} />, locale)).not.toContain(flow);
  }
});

test('Desafio renderiza o mês do servidor, o resumo distinto e um único conjunto de metas', () => {
  const data = {
    activeMonthKey: '2027-02', localCutoffDay: '2027-02-01', recurringCutoffDay: '2027-01-31',
    otherMonth: { monthKey: '2027-01', income: 600, expense: 310, savings: 290 },
    currentMonthSavings: 180, dailyAverageExpense: 20, projectedMonthExpense: 560, projectedSavings: -360,
    savingsRate: 90, daysRemaining: 27, daysInMonth: 28, daysElapsed: 1,
    income: 200, totalExpenses: 20, todaySpending: 20, dailyTarget: 16,
    challengeTargets: [{ id: 'monthly-save', title: 'Meta ativa', description: 'Meta BRL', current: 180, target: 500, progress: 36, unit: 'currency' as const }],
  } satisfies NonNullable<Parameters<typeof SavingsChallengeContent>[0]['data']>;
  const months = { pt: ['janeiro', 'fevereiro'], es: ['enero', 'febrero'], en: ['January', 'February'] } as const;
  for (const locale of CANONICAL_LOCALES) {
    const render = (value: typeof data | (Omit<typeof data, 'otherMonth'> & { otherMonth: null }), showValues: boolean) => renderWithIntl(
      <SavingsChallengeContent data={value} loading={false} onRetry={() => {}} showValues={showValues} />, locale,
    );
    const [other, active] = months[locale];
    const shown = render(data, true);
    expect(shown).toContain(active);
    expect(shown).toContain(other);
    expect(shown).toMatch(locale === 'en' ? /02\/01\/2027[^<]+01\/31\/2027/ : /01\/02\/2027[^<]+31\/01\/2027/);
    expect(shown).toMatch(locale === 'es' ? /290,00\sBRL/ : /R\$\s?290[,.]00/);
    expect(shown.match(/role="progressbar"/g)).toHaveLength(2);
    expect(shown).toMatch(/36\s?%/);
    expect(shown).not.toMatch(/94\s?%/);
    const masked = render(data, false);
    expect(masked).toContain(other);
    expect(masked).toContain('R$ ••••••');
    expect(masked).not.toMatch(/290[,.]00|180[,.]00|36\s?%/);

    const differentDays = { ...data, otherMonth: null, localCutoffDay: '2027-02-11', recurringCutoffDay: '2027-02-10' };
    const different = render(differentDays, true);
    expect(different).toMatch(locale === 'en' ? /02\/10\/2027[^<]+02\/11\/2027/ : /10\/02\/2027[^<]+11\/02\/2027/);
    expect(render({ ...differentDays, recurringCutoffDay: '2027-02-11' }, true)).not.toMatch(/10\/02\/2027|02\/10\/2027/);
  }
});

describe('Task 0017 — SmartInsights e QuickStatsOverview com QueryPanel preservando cálculos, zero e sparkline', () => {
  test('SmartInsightsContent adota QueryPanel distinguindo carregamento, erro com retry, vazio e sucesso filtrado', () => {
    const src = readFileSync(new URL('./smart-insights.tsx', import.meta.url), 'utf8');
    expect(src).toContain("from '@/components/shared/query-panel'");
    expect(src).toContain('<QueryPanel');

    const tree = withPtIntlDispatcher(() =>
      SmartInsightsContent({
        insights: [],
        loading: false,
        error: false,
        activeTab: 'all',
        onTabChange: () => {},
        onRetry: () => {},
      }),
    );
    expect(React.isValidElement(tree)).toBe(true);
    expect((tree as React.ReactElement).type).toBe(QueryPanel);

    const emptyHtml = renderWithIntl(tree, 'pt');
    expect(emptyHtml).toContain('Nenhuma análise disponível');
    expect(emptyHtml).not.toContain('Tentar novamente');

    const errHtml = renderWithIntl(
      <SmartInsightsContent
        insights={[]}
        loading={false}
        error={true}
        activeTab="all"
        onTabChange={() => {}}
        onRetry={() => {}}
      />,
      'pt',
    );
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain('Tentar novamente');
  });

  test('QuickStatsOverview e QuickStatsPanel adotam QueryPanel preservando refreshCounter, zero real, sparkline e HealthBar', () => {
    const src = readFileSync(new URL('./quick-stats-overview.tsx', import.meta.url), 'utf8');
    expect(src).toContain("from '@/components/shared/query-panel'");
    expect(src).toContain('<QueryPanel');
    expect(src).toContain('refreshCounter');
    expect(src).toContain("t('retry')");

    const loadingHtml = renderWithIntl(<QuickStatsOverview refreshCounter={2} />, 'pt');
    expect(loadingHtml).toContain('aria-busy="true"');
    expect(loadingHtml).toContain('Carregando indicadores…');

    const zeroPanelEl = withPtIntlDispatcher(() =>
      QuickStatsPanel({
        data: {
          current: {
            totalBalance: 0,
            cardDebt: 0,
            investments: 0,
            savingsGoals: 0,
            netWorth: 0,
            monthlyIncome: 0,
            monthlyExpense: 0,
            monthlySavings: 0,
            savingsRate: 0,
          },
          sparklines: {
            balance: [0, 0],
            income: [],
            expense: [],
          },
          changes: {
            incomeVsLastMonth: 0,
            expenseVsLastMonth: 0,
            savingsVsLastMonth: 0,
          },
        },
      }),
    );
    expect(React.isValidElement(zeroPanelEl)).toBe(true);
    expect((zeroPanelEl as React.ReactElement).type).toBe(QueryPanel);

    const zeroHtml = renderWithIntl(zeroPanelEl, 'pt');
    expect(zeroHtml).toContain('R$ 0,00');
    expect(zeroHtml).toContain('0,0%');
    expect(zeroHtml).toContain('Estável');
    expect(zeroHtml).not.toContain('do patrimônio (valor absoluto)');

    const rateData = {
      current: {
        totalBalance: 5000,
        cardDebt: 800,
        investments: 12000,
        savingsGoals: 3000,
        netWorth: 19200,
        monthlyIncome: 6000,
        monthlyExpense: 3500,
        monthlySavings: 2500,
        savingsRate: 41.7,
      },
      sparklines: { balance: [1000, 5000], income: [5000, 6000], expense: [3000, 3500] },
      changes: { incomeVsLastMonth: 3.4, expenseVsLastMonth: -2.9, savingsVsLastMonth: 4.2 },
    };
    const ptRates = renderWithIntl(<QuickStatsPanel data={rateData} />, 'pt');
    expect(ptRates).toContain('Taxa de economia: 41,7%');
    expect(ptRates).toContain('41,7%');
    expect(ptRates).toContain('+3,4%');
    expect(ptRates).toContain('-2,9%');

    const esRates = renderWithIntl(<QuickStatsPanel data={rateData} />, 'es');
    expect(esRates).toContain('Tasa de ahorro: 41,7%');
    expect(esRates).toContain('+3,4%');
    expect(esRates).toContain('-2,9%');

    const enRates = renderWithIntl(<QuickStatsPanel data={rateData} />, 'en');
    expect(enRates).toContain('Savings rate: 41.7%');
    expect(enRates).toContain('+3.4%');
    expect(enRates).toContain('-2.9%');

    const maskedRates = renderWithIntl(<QuickStatsPanel data={rateData} showValues={false} />, 'pt');
    expect(maskedRates).toContain('Taxa de economia: •••%');
    expect(maskedRates).not.toContain('41,7%');
    expect(maskedRates).not.toContain('+3,4%');
  });
});
