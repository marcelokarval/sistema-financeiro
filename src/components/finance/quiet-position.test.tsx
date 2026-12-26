/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import React from 'react';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { InvestmentEntries, InvestmentPortfolio } from './investments-view';
import { InvestmentEntryEditor } from './investment-entry-editor';

const etf = { id: 'e', name: 'Índice Brasil', ticker: 'ABC11', brokerage: 'Ágora', type: 'ETF', investedAmount: 90000, currentBalance: 98700, yieldRate: 0 };
const other = { ...etf, id: 'o', type: 'OTHER', name: 'Reserva', brokerage: 'Sul', ticker: '', investedAmount: 0, currentBalance: 0 };
const noop = () => {};
function portfolio(props: Partial<React.ComponentProps<typeof InvestmentPortfolio>> = {}, locale = 'pt') {
  return renderWithIntl(<InvestmentPortfolio records={[other, etf]} count={2} filter="all"
    summary={{ totalInvested: 90000, currentTotal: 98700, dividendsReceived: 1440, rentabilidade: 9.6667 }}
    onOpen={noop} onNew={noop} onEdit={noop} onDelete={noop} onFilter={noop} {...props} />, locale);
}

test('AC-POSITION: diferença simples da carteira, sem somar dividendos à posição ou dividir por zero', () => {
  const html = portfolio();
  expect(html.includes('Diferença sobre o investido')).toBe(true);
  expect(html).toContain('+9,7%');
  expect(html).toContain('R$ 8.700,00');
  expect(html).toContain('R$ 98.700,00');
  expect(html).toContain('R$ 1.440,00');
  expect(html).not.toContain('100.140,00');
  expect(html).toContain('Sem base de comparação');
  expect(html).not.toContain('+0,0%');
  const zero = portfolio({ records: [other], count: 1, summary: { currentTotal: 10, totalInvested: 0, dividendsReceived: 10, rentabilidade: 0 } });
  expect(zero.split('</dl>')[0]).toContain('Sem base de comparação');
  expect(zero).not.toMatch(/NaN|Infinity|\+0,0%/);
});

test('recorte por ETF, Outros, ativo, ticker e corretora mantém a base da carteira e ordena a posição', () => {
  for (const props of [{ filter: 'ETF' }, { search: 'abc11' }, { search: 'agora' }, { search: 'indice' }]) {
    const html = portfolio(props);
    expect(html.includes('Reserva')).toBe(false);
    expect(html).toContain('Índice Brasil');
    expect(html).toContain('1 de 2');
  }
  const otherOnly = portfolio({ filter: 'OTHER' });
  expect(otherOnly).not.toContain('Índice Brasil');
  expect(otherOnly).toContain('R$ 98.700,00');
  expect(otherOnly).toContain('Outros');
  const ordered = portfolio({ sort: 'amount' });
  expect(ordered.indexOf('Índice Brasil')).toBeLessThan(ordered.indexOf('Reserva'));
  const empty = portfolio({ filter: 'OTHER', search: 'abc11' });
  expect(empty).toContain('0 de 2');
  expect(empty).toContain('Limpar filtros');
  expect(empty).not.toContain('Nenhum investimento cadastrado');
});

test('falha ou consulta pendente de dividendos não exibe zero nem oculta a posição', () => {
  for (const props of [{ dividendLoadError: true }, { dividendLoading: true }]) {
    const strip = portfolio(props).split('</dl>')[0];
    expect(strip.includes('Dividendos registrados')).toBe(true);
    expect(strip).toContain('R$ 98.700,00');
    expect(strip).not.toMatch(/1\.440,00|R\$ 0,00/);
  }
});

test('privacidade protege texto, atributos, notas, percentuais, busca e valores nas três línguas', () => {
  const previous = useAppStore.getState().showValues;
  useAppStore.getState().setShowValues(false);
  try {
    for (const locale of ['pt', 'es', 'en']) {
      const html = portfolio({ records: [{ ...etf, name: 'Ativo 76543', brokerage: 'Corretora 98765' }], search: '76543' }, locale)
        + renderWithIntl(<InvestmentEntries transactions={[{ id: 'x', date: '2026-05-01', type: 'APORTE', amount: 421, description: 'Nota 12345', notes: '65432' }]} onEdit={noop} onDelete={noop} onNew={noop} />, locale);
      expect(/76543|98765|12345|65432|98[.,]700|421[.,]00|9[.,]7%/.test(html)).toBe(false);
      expect(html).toContain('•••');
    }
  } finally { useAppStore.getState().setShowValues(previous); }
});

// O portal Radix não é montado em SSR. Renderizar o corpo real entregue ao shell.
function preview(type: string, previous?: { type: string; amount: number }) {
  const internals = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const old = internals.H;
  internals.H = { useContext: () => null, useMemo: (factory: () => unknown) => factory(), useCallback: (fn: unknown) => fn };
  let body: React.ReactNode;
  try {
    const props = { mode: previous ? 'edit' as const : 'create' as const, open: true, saving: false, investmentName: 'ABC',
      position: { currentBalance: 500, investedAmount: 300 }, previous,
      form: { type, amount: '12,50', quantity: '', unitPrice: '', date: '2026-05-01', description: '', notes: '' },
      onFieldChange: noop, onOpenChange: noop, onCloseAutoFocus: noop, onSave: async () => {} };
    body = InvestmentEntryEditor(props).props.children;
  } finally { internals.H = old; }
  return renderWithIntl(<>{body}</>);
}

for (const [type, position, invested] of [
  ['APORTE', '512,50', '312,50'], ['REINVESTIMENTO', '512,50', '312,50'],
  ['DIVIDENDO', '512,50', '300,00'], ['BONUS', '512,50', '300,00'],
  ['VENDA', '487,50', '300,00'], ['TAXA', '487,50', '300,00'],
]) {
  test(`prévia de ${type} reflete a posição e a base do handler`, () => {
    const html = preview(type);
    expect(html.includes(`R$ ${position}`)).toBe(true);
    expect(html).toContain(`R$ ${invested}`);
  });
}

test('trocar aporte por venda desfaz primeiro a contribuição original', () => {
  const html = preview('VENDA', { type: 'APORTE', amount: 100 });
  expect(html.includes('R$ 387,50')).toBe(true);
  expect(html).toContain('R$ 200,00');
});
