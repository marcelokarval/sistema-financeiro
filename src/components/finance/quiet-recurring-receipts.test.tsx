/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRecurringOperations, RecurringPanel, RecurringTransactionsWidget } from './recurring-transactions';
import { RecurringTransactionEditor, RecurringRemoval } from './recurring-transaction-editor';
import { QuietTools } from './quiet-tools';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent } from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { buildReceiptPrintHtml, ReceiptGenerator, ReceiptWorkspace } from './receipt-generator';
import { buildReceiptFields } from './receipt-fields';
import { renderWithIntl } from '@/test-utils/intl';
import { CANONICAL_LOCALES, type CanonicalLocale } from '@/i18n/config';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';

function ptUseContext(ctx: React.Context<unknown>, locale: CanonicalLocale = 'pt') {
  return ctx === AppIntlBridgeContext
    ? { locale, messages: getMessagesForLocale(locale) }
    : (ctx as unknown as { _currentValue?: unknown })._currentValue;
}

function withPtIntlDispatcher<T>(fn: () => T, locale: CanonicalLocale = 'pt'): T {
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = internals.H;
  internals.H = {
    ...externalStore,
    useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, locale),
    useId: () => 'test-id',
    useRef: (current: unknown) => ({ current }),
    useMemo: (factory: () => unknown) => factory(),
    useCallback: (cb: unknown) => cb,
  };
  try {
    return fn();
  } finally {
    internals.H = previous;
  }
}

const noop = () => {};
const externalStore = {
  useDebugValue: noop,
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
};
const entries = [
  { id: 'r1', description: 'Assinatura sintética', type: 'EXPENSE', frequency: 'WEEKLY', amount: 125.4, nextDate: '2026-11-24T12:00:00Z', isActive: true, account: { id: 'a1', name: 'Conta sintética', color: '#888', icon: 'Wallet' } },
  { id: 'r2', description: 'Receita sintética', type: 'INCOME', frequency: 'MONTHLY', amount: 200, nextDate: '2026-11-25T12:00:00Z', isActive: true },
  { id: 'r3', description: 'Serviço pausado', type: 'EXPENSE', frequency: 'YEARLY', amount: 800, nextDate: '2026-12-01T12:00:00Z', isActive: false },
];

const purchase = {
  receiptType: 'purchase' as const, receiptNumber: 'QA-001', issuedAt: '2026-11-24T12:00:00Z',
  data: {
    id: 'p1', merchant: 'Loja sintética', totalAmount: 'R$ 42,50', totalAmountRaw: 42.5, date: '24/11/2026',
    category: 'Mercado', categoryColor: '#888', card: 'Cartão sintético ****1234', notes: 'Observação sintética',
    installment: '1/2', itemsCount: 1, items: [{ name: 'Item sintético', quantity: 2, unitPrice: 'R$ 21,25', totalPrice: 'R$ 42,50', totalPriceRaw: 42.5 }],
  },
};

function recurringMarkup(loading = false, fixture = entries) {
  return renderToStaticMarkup(<RecurringPanel
    recurring={fixture} loading={loading} processing={false}
    activeCount={2} inactiveCount={1} monthlyIncome={200} monthlyTotal={125.4}
    openNew={noop} processRecurring={noop} openEdit={noop} requestDelete={noop} toggleActive={noop}
  />);
}

function receiptMarkup(receiptData: React.ComponentProps<typeof ReceiptWorkspace>['receiptData'], error: string | null = null, isLoading = false, receiptId = 'p1') {
  return renderToStaticMarkup(<ReceiptWorkspace
    receiptType={receiptData?.receiptType ?? 'purchase'} setReceiptType={noop} receiptId={receiptId} setReceiptId={noop}
    receiptData={receiptData} error={error} isLoading={isLoading} copied={false}
    generateReceipt={noop} handlePrint={noop} handleDownload={noop} handleCopy={noop}
  />);
}

test('Recorrências mostra a faixa antes da lista e as ações nomeadas por registro', () => {
  const html = recurringMarkup();
  expect(html).toContain('Nova transação recorrente');
  expect(html).toContain('Processar');
  expect(html.indexOf('Receitas ativas')).toBeGreaterThan(-1);
  expect(html.indexOf('Receitas ativas')).toBeLessThan(html.indexOf('Recorrências cadastradas'));
  expect(html).toContain('R$ 125,40');
  expect(html).toContain('R$ 200,00');
  expect(html).not.toContain('R$ 925,40');
  expect(html).toMatch(/<ul[^>]*>[\s\S]*<li[^>]*>[\s\S]*Assinatura sintética/);
  for (const label of ['Semanal', 'Conta sintética', 'Próxima data', 'Pausar Assinatura sintética', 'Ativar Serviço pausado', 'Editar Assinatura sintética', 'Excluir Assinatura sintética']) {
    expect(html).toContain(label);
  }
  expect(html).not.toMatch(/bg-gradient|card-glow/);
});

test('Recorrências distingue a leitura inicial da lista sem registros', () => {
  const pending = recurringMarkup(true, []);
  expect(pending).toContain('Carregando recorrências');
  expect(pending).not.toContain('Nenhuma transação recorrente');
  expect(recurringMarkup(false, [])).toContain('Nenhuma transação recorrente');
});

test('formulário de recorrência usa FinanceFormDialogShell com Fechar no cabeçalho, Cancelar sem submissão e onCloseAutoFocus', () => {
  // O conteúdo do portal Radix não é renderizado no SSR; aqui verificamos o contrato dos módulos e casca.
  expect(RecurringPanel).toBeTypeOf('function');
  expect(RecurringTransactionsWidget).toBeTypeOf('function');

  const onOpenChange = () => {};
  const restoreFocus = () => {};
  const onSave = () => {};
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  internals.H = { useId: () => 'test-id', useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx), useMemo: (f: () => unknown) => f() };
  let editor: any;
  let shell: any;
  try {
    editor = RecurringTransactionEditor({
      mode: 'create',
      open: true,
      submitting: false,
      form: {
        description: '',
        amount: '',
        type: 'EXPENSE',
        frequency: 'MONTHLY',
        nextDate: '2026-12-01',
        categoryId: '',
        accountId: '',
        cardId: '',
      },
      categories: [],
      accounts: [],
      cards: [],
      onFieldChange: noop,
      onOpenChange,
      onCloseAutoFocus: restoreFocus,
      onSave,
    });
    expect(editor.type).toBe(FinanceFormDialogShell);
    expect(editor.props.closeLabel).toBe('Fechar');
    expect(editor.props.onCloseAutoFocus).toBe(restoreFocus);

    shell = FinanceFormDialogShell(editor.props);
  } finally {
    internals.H = previousDispatcher;
  }
  expect(shell.type).toBe(Dialog);
  const expand = (node: any, pred: (el: any) => boolean): any => {
    if (!node || typeof node !== 'object') return undefined;
    if (pred(node)) return node;
    for (const child of React.Children.toArray(node.props?.children)) {
      const hit = expand(child, pred);
      if (hit) return hit;
    }
    return undefined;
  };
  const content = expand(shell, (e) => e.type === DialogContent);
  expect(content?.props.showCloseButton).toBe(false);
  expect(content?.props.onCloseAutoFocus).toBe(restoreFocus);
  const header = expand(shell, (e) => e.type === DialogHeader);
  const closeTrigger = expand(header, (e) => e.type === DialogClose);
  const closeButton = expand(closeTrigger, (e) => e.props?.['aria-label'] === 'Fechar');
  expect(closeButton?.props.type).toBe('button');
  const footer = expand(shell, (e) => e.type === DialogFooter);
  const cancelClose = expand(footer, (e) => e.type === DialogClose);
  const cancelButton = expand(cancelClose, (e) => e.props?.children === 'Cancelar');
  expect(cancelButton).toBeDefined();
  expect(cancelButton.props.type).toBe('button');
  expect(cancelButton.props.onClick).toBeUndefined();

  const editorSource = readFileSync(new URL('./recurring-transaction-editor.tsx', import.meta.url), 'utf8');
  const shellSource = readFileSync(new URL('../shared/finance-dialog-shell.tsx', import.meta.url), 'utf8');
  expect(editorSource).toContain('<FinanceFormDialogShell');
  expect(editorSource).toContain("closeLabel={t('editor.closeLabel')}");
  expect(shellSource).toMatch(/<DialogClose asChild>\s*<Button[^>]*type="button"[^>]*aria-label=\{closeLabel\}/);
});

test('Recibos identifica a origem, antecipa a prévia e só oferece saídas com documento', () => {
  const empty = receiptMarkup(null, null, false, '');
  expect(empty).toMatch(/<label[^>]*for="[^" ]+-receipt-type"[^>]*>Tipo de registro<\/label>/);
  expect(empty).toMatch(/<label[^>]*for="[^" ]+-receipt-id"[^>]*>ID do registro<\/label>/);
  expect(empty).toContain('Gerar recibo');
  expect(empty).toContain('Prévia do recibo');
  expect(empty).not.toContain('Imprimir');
  expect(receiptMarkup(null, null, true)).toContain('Gerando recibo');
  expect(receiptMarkup(null, 'Registro não encontrado')).toMatch(/role="alert"[^>]*>[\s\S]*Registro não encontrado/);
  const ready = receiptMarkup(purchase);
  for (const label of ['QA-001', 'Loja sintética', 'Item sintético', 'R$ 42,50', 'R$ 21,25', 'Observação sintética', 'Imprimir', 'Baixar .txt', 'Copiar']) {
    expect(ready).toContain(label);
  }
  expect(ready).not.toMatch(/bg-gradient|card-glow/);
  expect(ready).toMatch(/VALOR TOTAL<\/span><span[^>]*>R\$ 42,50<\/span>/u);
  expect(ready).not.toContain('NaN');
});
test('preserva zero como valor total no documento de compra', () => {
  const data = { ...purchase.data, totalAmount: 'R$ 0,00', totalAmountRaw: 0 };
  const receipt = { ...purchase, data };
  for (const html of [receiptMarkup(receipt), buildReceiptPrintHtml(receipt)]) {
    expect(html).toMatch(/VALOR TOTAL<\/span>\s*<span[^>]*>R\$\u00a00,00<\/span>/u);
    expect(html).not.toMatch(/NaN|undefined/);
  }
});

test('prévia e impressão sinalizam total indisponível sem inferir zero ou usar texto da API', () => {
  for (const totalAmountRaw of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
    const receipt = { ...purchase, data: { ...purchase.data, totalAmountRaw } };
    for (const html of [receiptMarkup(receipt), buildReceiptPrintHtml(receipt)]) {
      expect(html).toMatch(/VALOR TOTAL<\/span>\s*<span[^>]*>Valor indisponível<\/span>/);
    }
  }
});

test('modelo puro de Recibos projeta campos de compra na ordem do documento', () => {
  const fields = buildReceiptFields(purchase);
  expect(fields.rows.map(({ label, value }) => [label, value])).toEqual([
    ['Estabelecimento', 'Loja sintética'], ['Categoria', 'Mercado'], ['Cartão', 'Cartão sintético ****1234'],
    ['Parcela', '1/2'], ['Data', '24/11/2026'],
  ]);
  expect(fields).toMatchObject({
    total: { display: 'R$ 42,50', text: 'R$ 42,50' },
    notes: 'Observação sintética',
    items: { entries: [{ name: 'Item sintético', units: '2x R$ 21,25', total: { display: 'R$ 42,50', text: 'R$ 42,50' } }] },
  });
  expect(fields).not.toHaveProperty('data');
});

test('impressão usa o tamanho da lista quando a contagem de itens vem omitida', () => {
  const receipt = { ...purchase, data: { ...purchase.data, itemsCount: undefined } };
  expect(buildReceiptPrintHtml(receipt)).toContain('Itens (1)');
});

test('prévia, impressão, cópia e TXT conservam os campos de compra e transação', async () => {
  // Horário local conhecido, sem depender do fuso do executor. Datas do registro são independentes.
  const issuedAt = new Date(2026, 10, 24, 10, 35).toISOString();
  const transaction = {
    receiptType: 'transaction' as const, receiptNumber: 'TXN-001', issuedAt,
    data: {
      id: 'ID-INTERNO-T1', description: 'Despesa <teste> & recibo', type: 'Despesa', rawType: 'EXPENSE-INTERNO',
      amount: '-R$ 18,20', amountRaw: -17.3, date: '23/11/2026, 21:00', category: 'Mercado', categoryColor: '#888',
      account: 'Conta sintética', card: null, notes: null,
    },
  };
  const purchaseWithHiddenFields = {
    ...purchase, issuedAt,
    data: {
      ...purchase.data, id: 'ID-INTERNO-P1', cardBrand: 'BANDEIRA-INTERNA',
      notes: 'Nota <sintética> & LOJA', totalAmount: 'R$ 43,60', itemsCount: 3,
      items: [{ ...purchase.data.items[0], totalPrice: 'R$ 39,99', totalPriceRaw: 40.25 }],
    },
  };
  const fixtures = [
    { receipt: purchaseWithHiddenFields, displayTotal: 'R$ 42,50', textTotal: 'R$ 42,50', rows: [
      ['Estabelecimento', 'Loja sintética'], ['Categoria', 'Mercado'], ['Cartão', 'Cartão sintético ****1234'],
      ['Parcela', '1/2'], ['Data', '24/11/2026'],
    ], extra: ['Itens (3)', 'Item sintético', '2x R$ 21,25', 'R$ 40,25', 'Observações', 'Nota <sintética> & LOJA'],
    absent: ['Descrição', 'Conta sintética', 'ID-INTERNO-P1', 'BANDEIRA-INTERNA'] },
    { receipt: transaction, displayTotal: '-R$ 17,30', textTotal: '-R$ 17,30', rows: [
      ['Descrição', 'Despesa <teste> & recibo'], ['Tipo', 'Despesa'], ['Categoria', 'Mercado'],
      ['Conta', 'Conta sintética'], ['Data', '23/11/2026, 21:00'],
    ], extra: [], absent: ['Estabelecimento', 'Parcela', 'Cartão sintético', 'Observações', 'ID-INTERNO-T1', 'EXPENSE-INTERNO'] },
  ];
  const readText = (html: string) => html.replace(/<[^>]*>/g, ' ')
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ');
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const { receipt, displayTotal, textTotal, rows, extra, absent } of fixtures) {
      // Renderizadores reais: a data do registro não deve ser reinterpretada como instante.
      const preview = receiptMarkup(receipt);
      const print = buildReceiptPrintHtml(receipt);
      const previewText = readText(preview);
      const printText = readText(print);
      const issuance = '24/11/2026, 10:35';
      for (const output of [previewText, printText]) {
        expect(output).toContain(issuance);
        expect(output).toContain(`${receipt.receiptNumber} `);
        expect(output).toContain(`VALOR TOTAL ${displayTotal.replace('\u00a0', ' ')}`);
        for (const [label, value] of rows) expect(output).toContain(`${label} ${value}`);
        for (const field of extra) expect(output).toContain(field.replace('\u00a0', ' '));
      }
      expect(print).not.toMatch(/<sintética>|<teste>/);
      expect(preview).not.toMatch(/<sintética>|<teste>/);
      let stateIndex = 0;
      internals.H = {
        useState: (initial: unknown) => [stateIndex++ === 2 ? receipt : initial, noop],
        useEffect: noop,
        useRef: () => ({ current: null }),
        useCallback: (callback: unknown) => callback,
        useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
        useMemo: (f: () => unknown) => f(),
        useId: () => 'test-id',
      };
      let copied = '';
      let downloaded: Blob | undefined;
      let clicked = false;
      const anchor = { href: '', download: '', click: () => { clicked = true; } };
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text: string) => { copied = text; } } } });
      Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => anchor, body: { appendChild: noop, removeChild: noop } } });
      const createObjectURL = URL.createObjectURL;
      const revokeObjectURL = URL.revokeObjectURL;
      URL.createObjectURL = (value) => {
        if (!(value instanceof Blob)) throw new TypeError('O recibo baixado deve ser um Blob');
        downloaded = value;
        return 'blob:synthetic';
      };
      URL.revokeObjectURL = noop;
      try {
        const element = ReceiptGenerator();
        element.props.handleDownload();
        await element.props.handleCopy();
        expect(clicked).toBe(true);
        expect(anchor.download).toBe(`recibo-${receipt.receiptNumber}.txt`);
        expect(downloaded).toBeDefined();
        const text = await downloaded!.text();
        expect(downloaded!.type).toBe('text/plain;charset=utf-8');
        expect(text).toContain(`  VALOR TOTAL:  ${textTotal}\n`);
        expect(text).toContain(`  Emissão: ${issuance}\n`);
        expect(text).toContain(`  Nº: ${receipt.receiptNumber}\n`);
        const width = receipt.receiptType === 'purchase' ? 17 : 12;
        for (const [label, value] of rows) {
          expect(text).toContain(`  ${(label + ':').padEnd(width)}${value}\n`);
        }
        if (receipt.receiptType === 'purchase') {
          expect(text).toContain('ITENS (3)');
          expect(text).toContain('  1. Item sintético\n     2x R$ 21,25 = R$ 40,25\n');
          expect(text).toContain('  Observações: Nota <sintética> & LOJA\n');
        }
        for (const hidden of absent) {
          for (const output of [preview, print, copied, text]) expect(output).not.toContain(hidden);
        }
        expect(text).not.toContain('undefined');
        expect(copied).toBe(text);
      } finally {
        URL.createObjectURL = createObjectURL;
        URL.revokeObjectURL = revokeObjectURL;
      }
    }
  } finally {
    internals.H = previousDispatcher;
    for (const key of ['navigator', 'document'] as const) {
      if (originals[key]) Object.defineProperty(globalThis, key, originals[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

function findRecurringNode(node: any, predicate: (element: any) => boolean): any {
  if (!node || typeof node !== 'object') return undefined;
  if (predicate(node)) return node;
  let children = node.props?.children;
  if (node.type === RecurringTransactionEditor) {
    children = withPtIntlDispatcher(() => RecurringTransactionEditor(node.props));
  } else if (node.type === RecurringRemoval) {
    children = withPtIntlDispatcher(() => RecurringRemoval(node.props));
  } else if (node.type === FinanceFormDialogShell) {
    children = withPtIntlDispatcher(() => FinanceFormDialogShell(node.props));
  } else if (node.type === FinanceConfirmationDialogShell) {
    children = withPtIntlDispatcher(() => FinanceConfirmationDialogShell(node.props));
  }
  for (const child of React.Children.toArray(children)) {
    const found = findRecurringNode(child, predicate);
    if (found) return found;
  }
  return undefined;
}

// Host mínimo para observar o contrato de foco e conexão; o Radix e as
// ativações nativas por tecla são verificados no navegador pela tarefa 2.7.
async function recurringCallbackFixture(run: (fixture: ReturnType<typeof recurringCallbacks>) => Promise<void>, withinTool = false) {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousFetch = globalThis.fetch;
  const previousSuccess = toast.success;
  const previousError = toast.error;
  const previousStore = useAppStore.getState();
  const fixture = recurringCallbacks(withinTool);
  try {
    useAppStore.setState({ showValues: true, revealRequest: null });
    if (withinTool) useAppStore.getState().navigateTo({ view: 'dashboard', tool: 'recurring' });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: fixture.document });
    globalThis.fetch = Object.assign(fixture.fetch, { preconnect: noop });
    toast.success = (() => 1) as typeof toast.success;
    toast.error = (() => 1) as typeof toast.error;
    fixture.render();
    await fixture.flush();
    expect(fixture.calls).toEqual([recurringGet]);
    expect(fixture.render().panel.recurring).toEqual(entries);
    await run(fixture);
  } finally {
    fixture.unmount();
    useAppStore.setState(previousStore);
    globalThis.fetch = previousFetch;
    toast.success = previousSuccess;
    toast.error = previousError;
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
}

function recurringCallbacks(withinTool: boolean) {
  const operations = createRecurringOperations();
  const calls: { method: string; url: string; payload?: unknown }[] = [];
  const write = Promise.withResolvers<Response>();
  const readback = Promise.withResolvers<Response>();
  const cleanups: (() => void)[] = [];
  const sameDeps = (a?: readonly unknown[], b?: readonly unknown[]) =>
    a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const document = { activeElement: null as object | null, body: {} };
  const control = (role = 'button') => ({
    isConnected: true, disabled: false, ownerDocument: document,
    matches: (selector: string) => selector.includes(`[role="${role}"]`),
    focus() { if (this.isConnected && !this.disabled) document.activeElement = this; },
  });
  const create = control();
  const recovery = control();
  const toolDialog = control('dialog');
  let toolHidden = false;
  const panelElement = {
    ...control(),
    querySelector(selector: string) {
      return selector.startsWith('[data-recurring-create]') && create.isConnected && !create.disabled
        && (!selector.includes('aria-disabled') || createAriaDisabled) ? create : null;
    },
    contains(node: unknown) { return this.isConnected && [this, create, recovery].some(element => element === node); },
    closest(selector: string) {
      if (selector.includes('aria-hidden') || selector.includes('inert')) return toolHidden ? toolDialog : null;
      return withinTool && selector.includes('[data-slot="dialog-content"]') ? toolDialog : null;
    },
  };
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function mount<T>(component: () => T) {
    const states: unknown[] = [];
    const refs: { current: unknown }[] = [];
    const effects: { deps?: readonly unknown[]; cleanup?: () => void }[] = [];
    const callbacks: { deps?: readonly unknown[]; fn: unknown }[] = [];
    cleanups.push(() => effects.splice(0).forEach(effect => effect.cleanup?.()));
    return () => {
      let s = 0, r = 0, c = 0, e = 0;
      const commit: (() => void)[] = [];
      const useEffect = (fn: () => void | (() => void), deps?: readonly unknown[]) => {
        const i = e++;
        if (!sameDeps(effects[i]?.deps, deps)) commit.push(() => {
          effects[i]?.cleanup?.();
          const cleanup = fn();
          effects[i] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
        });
      };
      const before = internals.H;
      internals.H = {
        ...externalStore,
        useState(initial: unknown) {
          const i = s++;
          if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
        },
        useRef: (current: unknown) => (refs[r++] ??= { current }),
        useCallback(fn: unknown, deps?: readonly unknown[]) {
          const i = c++;
          if (!sameDeps(callbacks[i]?.deps, deps)) callbacks[i] = { fn, deps };
          return callbacks[i].fn;
        },
        useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
        useMemo: (fn: () => unknown) => fn(),
        useId: () => 'test-id',
        useEffect,
        useLayoutEffect: useEffect,
      };
      try {
        const tree = component();
        for (const runEffect of commit) runEffect();
        return tree;
      } finally {
        internals.H = before;
      }
    };
  }
  const renderTool = mount(QuietTools);
  const renderWidget = mount(() => {
    if (!withinTool) return RecurringTransactionsWidget({ operations, showValues: useAppStore.getState().showValues });
    const tool = renderTool();
    expect(tool?.type).toBe(FinanceFormDialogShell);
    const widget = findRecurringNode(tool, element => element.type === RecurringTransactionsWidget);
    expect(widget?.type).toBe(RecurringTransactionsWidget);
    return RecurringTransactionsWidget(widget.props);
  });
  let createAriaDisabled = false;
  const render = () => {
    const tree = renderWidget();
    tree.props.ref.current = panelElement;
    const panel = findRecurringNode(tree, element => element.type === RecurringPanel);
    const panelTree = withPtIntlDispatcher(() => RecurringPanel(panel.props));
    const button = findRecurringNode(panelTree, element => 'data-recurring-create' in (element.props ?? {}));
    create.isConnected = Boolean(button);
    create.disabled = Boolean(button?.props.disabled);
    createAriaDisabled = button?.props['aria-disabled'] === true;
    if (withinTool && !create.isConnected && document.activeElement === create) toolDialog.focus();
    const feedback = findRecurringNode(tree, element => element.type === QuietFeedback);
    const feedbackTree = withPtIntlDispatcher(() => QuietFeedback(feedback.props));
    const recover = findRecurringNode(feedbackTree, element => element.props?.ref === feedback.props.readbackRef);
    recovery.isConnected = Boolean(recover);
    const ref = feedback.props.readbackRef;
    if (typeof ref === 'function') ref(recover ? recovery : null);
    else if (ref) ref.current = recover ? recovery : null;
    return {
      button, feedback: feedback.props as React.ComponentProps<typeof QuietFeedback>,
      panel: panel.props as React.ComponentProps<typeof RecurringPanel>,
      editor: findRecurringNode(tree, element => element.type === RecurringTransactionEditor)
        ?.props as React.ComponentProps<typeof RecurringTransactionEditor>,
      removal: findRecurringNode(tree, element => element.type === RecurringRemoval)
        ?.props as React.ComponentProps<typeof RecurringRemoval>,
    };
  };
  return {
    calls, write, readback, create, recovery, control, document, render, toolDialog,
    hideTool() { toolHidden = true; },
    unmount() { panelElement.isConnected = false; cleanups.splice(0).forEach(cleanup => cleanup()); },
    flush: () => new Promise<void>(resolve => setImmediate(resolve)),
    async fetch(url: RequestInfo | URL, init?: RequestInit) {
      const path = String(url);
      const method = init?.method ?? 'GET';
      if (path !== '/api/recurring') return Response.json([]);
      calls.push({ method, url: path, ...(init?.body && { payload: JSON.parse(String(init.body)) }) });
      if (method !== 'GET') return write.promise;
      const reads = calls.filter(call => call.method === 'GET').length;
      if (reads === 1) return Response.json(entries);
      if (reads === 2) return readback.promise;
      return Response.json(entries.slice(1));
    },
  };
}

const recurringClick = (target: object) => ({ currentTarget: target }) as React.MouseEvent<HTMLButtonElement>;
const recurringGet = { method: 'GET', url: '/api/recurring' };
const recurringDelete = { method: 'DELETE', url: '/api/recurring', payload: { id: 'r1' } };

for (const timing of ['GET imediato', 'GET retido', 'GET retido com outra escolha'] as const) {
  test(`AC-RECURRING-RETURN: DELETE devolve ao mesmo criador (${timing})`, async () => {
    await recurringCallbackFixture(async qa => {
      const origin = qa.control();
      const ready = qa.render();
      expect(ready.panel.loading).toBe(false);
      const staleClick = ready.button.props.onClick;
      ready.panel.requestDelete('r1', recurringClick(origin));
      const deleting = qa.render().removal;
      expect(deleting.record).toContain('Assinatura sintética');
      const writing = deleting.onConfirm();
      await deleting.onConfirm();
      expect(qa.render().removal.pending).toBe(true);
      expect(qa.calls).toEqual([recurringGet, recurringDelete]);
      qa.write.resolve(new Response(null, { status: 200 }));
      const remaining = entries.slice(1);
      if (timing === 'GET imediato') {
        qa.readback.resolve(Response.json(remaining));
        await writing;
      } else await qa.flush();
      const closed = qa.render();
      expect(closed.removal.open).toBe(false);
      expect(qa.create.isConnected).toBe(true);
      qa.document.activeElement = qa.document.body;
      const autofocus = new Event('close', { cancelable: true });
      // O portal pode despachar o autofocus após desmontar, ainda com o
      // callback da abertura. A linha de origem não precisa ter saído antes.
      deleting.onCloseAutoFocus(autofocus);
      expect(autofocus.defaultPrevented).toBe(true);
      expect(qa.document.activeElement).toBe(qa.create);

      let expectedFocus: object = qa.create;
      if (timing !== 'GET imediato') {
        expect(closed.button.props['aria-disabled']).toBe(true);
        expect(closed.button.props.disabled).not.toBe(true);
        // Clique e as ativações nativas de Enter/Espaço chegam como onClick.
        for (const detail of [1, 0, 0]) closed.button.props.onClick?.({ ...recurringClick(qa.create), detail });
        staleClick(recurringClick(qa.create));
        expect(qa.render().editor.open).toBe(false);
        if (timing === 'GET retido com outra escolha') {
          const other = qa.control();
          other.focus();
          expectedFocus = other;
        }
        qa.readback.resolve(Response.json(remaining));
        await writing;
      }
      expect(qa.render().panel.recurring).toEqual(remaining);
      expect(qa.document.activeElement).toBe(expectedFocus);
      expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
    });
  });
}

for (const destination of ['outro controle', 'outra visita', 'outro diálogo', 'privacidade', 'revelação posterior'] as const) {
  test(`AC-RECURRING-RETURN: autofocus de exclusão cede a ${destination}`, async () => {
    await recurringCallbackFixture(async qa => {
      qa.render().panel.requestDelete('r1', recurringClick(qa.control()));
      const writing = qa.render().removal.onConfirm();
      qa.write.resolve(new Response(null, { status: 200 }));
      qa.readback.resolve(Response.json(entries.slice(1)));
      await writing;
      const oldAutofocus = qa.render().removal.onCloseAutoFocus;
      if (destination === 'outra visita') qa.unmount();
      if (destination === 'outro diálogo') qa.render().panel.openEdit(entries[1], recurringClick(qa.control()));
      if (destination === 'privacidade' || destination === 'revelação posterior') useAppStore.getState().setShowValues(false);
      if (destination === 'revelação posterior') useAppStore.getState().setShowValues(true);
      const other = qa.control();
      if (destination === 'outro controle') other.focus();
      else qa.document.activeElement = qa.document.body;
      const before = qa.document.activeElement;
      oldAutofocus(new Event('close', { cancelable: true }));
      expect(qa.document.activeElement).toBe(before);
    });
  });
}

test('AC-RECURRING-RETURN: falha após DELETE não oferece cadastro e só recupera por GET explícito', async () => {
  await recurringCallbackFixture(async qa => {
    qa.render().panel.requestDelete('r1', recurringClick(qa.control()));
    const writing = qa.render().removal.onConfirm();
    qa.write.resolve(new Response(null, { status: 200 }));
    qa.readback.resolve(new Response(null, { status: 503 }));
    await writing;
    const failed = qa.render();
    expect(failed.button).toBeUndefined();
    expect(failed.feedback.status).toBe('readback');
    qa.document.activeElement = qa.document.body;
    failed.removal.onCloseAutoFocus(new Event('close', { cancelable: true }));
    expect(qa.document.activeElement).toBe(qa.recovery);
    expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
    await failed.feedback.onReadback?.();
    expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet, recurringGet]);
  });
});

function confirmInRecurringTool(qa: ReturnType<typeof recurringCallbacks>) {
  qa.render().panel.requestDelete('r1', recurringClick(qa.control()));
  const removal = qa.render().removal;
  expect(removal.open).toBe(true);
  const confirmation = withPtIntlDispatcher(() => RecurringRemoval(removal));
  const content = findRecurringNode(confirmation, element => element.type === AlertDialogContent);
  const confirm = findRecurringNode(content, element => element.type === AlertDialogAction);
  const writing: Promise<void> = confirm.props.onClick(new Event('click', { cancelable: true }));
  expect(qa.render().removal.pending).toBe(true);
  expect(qa.calls).toEqual([recurringGet, recurringDelete]);
  const close = () => {
    expect(qa.render().removal?.open).not.toBe(true);
    const portal = Object.assign(new EventTarget(), { contains: () => false });
    portal.addEventListener('focusScope.autoFocusOnUnmount', content.props.onCloseAutoFocus, { once: true });
    expect(portal.dispatchEvent(new Event('focusScope.autoFocusOnUnmount', { cancelable: true }))).toBe(false);
  };
  qa.write.resolve(new Response(null, { status: 200 }));
  return { writing, close };
}

for (const timing of ['imediato', 'retido'] as const) {
  test(`AC-RECURRING-RETURN r1: confirmação em QuietTools retorna do contêiner ao criador (GET ${timing})`, async () => {
    await recurringCallbackFixture(async qa => {
      const deletion = confirmInRecurringTool(qa);
      const finish = async () => {
        qa.readback.resolve(Response.json(entries.slice(1)));
        await deletion.writing;
      };
      if (timing === 'imediato') await finish();
      else await qa.flush();
      // Fallback do escopo externo observado após desmontar o portal filho.
      qa.toolDialog.focus();
      deletion.close();
      expect(qa.create.isConnected).toBe(true);
      expect(qa.document.activeElement).toBe(qa.create);
      if (timing === 'retido') await finish();
      expect(qa.render().panel.recurring).toEqual(entries.slice(1));
      expect(qa.document.activeElement).toBe(qa.create);
      expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
    }, true);
  });
}

for (const destination of ['controle escolhido', 'diálogo alheio', 'diálogo alheio ainda sem foco', 'máscara'] as const) {
  test(`AC-RECURRING-RETURN r1: fechamento no contexto da ferramenta preserva ${destination}`, async () => {
    await recurringCallbackFixture(async qa => {
      const deletion = confirmInRecurringTool(qa);
      qa.readback.resolve(Response.json(entries.slice(1)));
      await deletion.writing;
      const chosen = destination === 'máscara' || destination === 'diálogo alheio ainda sem foco'
        ? qa.toolDialog : qa.control(destination === 'diálogo alheio' ? 'dialog' : 'button');
      if (destination.startsWith('diálogo alheio')) qa.hideTool();
      if (destination === 'máscara') useAppStore.getState().setShowValues(false);
      chosen.focus();
      deletion.close();
      expect(qa.document.activeElement).toBe(chosen);
    }, true);
  });
}

for (const destination of ['criador', 'controle escolhido', 'diálogo alheio', 'nova visita', 'máscara', 'revelação posterior'] as const) {
  test(`AC-RECURRING-RETURN r1: GET 503 tardio com ${destination} preserva a intenção de foco`, async () => {
    await recurringCallbackFixture(async qa => {
      const deletion = confirmInRecurringTool(qa);
      await qa.flush();
      // Isola a segunda perda observada no browser: o criador efetivamente
      // possuía foco antes do 503, independentemente da restauração inicial.
      qa.document.activeElement = qa.document.body;
      deletion.close();
      expect(qa.document.activeElement).toBe(qa.create);
      expect(qa.render().button.props['aria-disabled']).toBe(true);
      const chosen = destination === 'máscara' || destination === 'revelação posterior'
        ? qa.toolDialog : qa.control(destination === 'diálogo alheio' ? 'dialog' : 'button');
      if (destination === 'controle escolhido') chosen.focus();
      if (destination === 'nova visita') {
        qa.unmount();
        chosen.focus();
      }
      qa.readback.resolve(new Response(null, { status: 503 }));
      await deletion.writing;
      if (destination === 'nova visita') {
        expect(qa.document.activeElement).toBe(chosen);
      } else {
        if (destination === 'diálogo alheio') {
          qa.hideTool();
          chosen.focus();
        }
        if (destination === 'máscara' || destination === 'revelação posterior') {
          useAppStore.getState().setShowValues(false);
          if (destination === 'revelação posterior') useAppStore.getState().setShowValues(true);
          chosen.focus();
        }
        const failed = qa.render();
        expect(qa.create.isConnected).toBe(false);
        expect(failed.feedback.status).toBe('readback');
        expect(qa.document.activeElement).toBe(destination === 'criador' ? qa.recovery : chosen);
        expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
        if (destination === 'criador') {
          await failed.feedback.onReadback?.();
          expect(qa.render().panel.recurring).toEqual(entries.slice(1));
          expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet, recurringGet]);
        }
      }
      if (destination !== 'criador') expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
    }, true);
  });
}

test('AC-RECURRING-RETURN: cancelar exclusão incerta foca a conferência sem iniciá-la', async () => {
  await recurringCallbackFixture(async qa => {
    const origin = qa.control();
    qa.render().panel.requestDelete('r1', recurringClick(origin));
    const writing = qa.render().removal.onConfirm();
    qa.write.resolve(new Response(null, { status: 503 }));
    await writing;
    qa.render().removal.onOpenChange(false);
    const closed = qa.render();
    expect(closed.feedback.status).toBe('uncertain');
    origin.disabled = Boolean(closed.panel.blocked);
    qa.document.activeElement = qa.document.body;
    closed.removal.onCloseAutoFocus(new Event('close', { cancelable: true }));
    expect(qa.document.activeElement).toBe(qa.recovery);
    expect(qa.calls).toEqual([recurringGet, recurringDelete]);
    qa.readback.resolve(Response.json(entries));
    await closed.feedback.onReadback?.();
    expect(qa.calls).toEqual([recurringGet, recurringDelete, recurringGet]);
  });
});

test('AC-PUT-STALE: PUT de A não fecha B distinta nem altera seu rascunho ou foco antes/depois do GET', async () => {
  await recurringCallbackFixture(async qa => {
    const [a, b] = entries;
    const originA = qa.control(), originB = qa.control();
    const focusB = qa.control();
    const panel = qa.render().panel;
    panel.openEdit(a, recurringClick(originA));
    qa.render().editor.onFieldChange('description', 'Alteração de A');
    const editorA = qa.render().editor;
    const writing = editorA.onSave();
    expect(qa.render().panel.blocked).toBe(true);

    // Transição de aberturas pelos callbacks do widget, sem acionar botões
    // inertes e sem alegar que o navegador permite esta sequência durante PUT.
    editorA.onOpenChange(false);
    qa.render().panel.openEdit(b, recurringClick(originB));
    expect(qa.render().editor.form.description).toBe('Receita sintética');
    qa.render().editor.onFieldChange('description', 'Rascunho de B');
    qa.render().editor.onFieldChange('amount', '239,78');
    focusB.focus();
    const expectedCalls = [recurringGet, {
      method: 'PUT', url: '/api/recurring', payload: { id: 'r1', description: 'Alteração de A' },
    }, recurringGet];
    const assertB = () => {
      const { editor } = qa.render();
      expect(editor.open).toBe(true);
      expect(editor.mode).toBe('edit');
      expect(editor.form).toMatchObject({ description: 'Rascunho de B', amount: '239,78', type: 'INCOME', nextDate: '2026-11-25' });
      expect(qa.document.activeElement).toBe(focusB);
    };
    assertB();
    qa.write.resolve(new Response(null, { status: 200 }));
    await qa.flush();
    expect(qa.calls).toEqual(expectedCalls);
    assertB();
    const updated = [{ ...a, description: 'Alteração de A' }, b, entries[2]];
    qa.readback.resolve(Response.json(updated));
    await writing;
    assertB();
    expect(qa.render().panel.recurring).toEqual(updated);
    expect(qa.calls).toEqual(expectedCalls);
  });
});

// Exercita os handlers reais com respostas HTTP sintéticas, sem servidor ou banco.
for (const method of ['POST', 'PUT'] as const) {
 for (const status of [503, 200]) {
  test(`${method} HTTP ${status} respeita o resultado do formulário`, async () => {
    const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const previousDispatcher = internals.H;
    const originalFetch = globalThis.fetch;
    const originalSuccess = toast.success;
    const originalError = toast.error;
    const states: any[] = [];
    const refs: any[] = [];
    let refIndex = 0;
    let index = 0;
    let successes = 0;
    let errors = 0;
    const requests: { url: string; method?: string; body?: string }[] = [];
    const render = () => {
      index = 0; refIndex = 0;
      internals.H = {
        ...externalStore,
        useState: (initial: unknown) => {
          const i = index++;
          if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
        },
        useId: () => 'test-id',
        useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
        useCallback: (fn: unknown) => fn,
        useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
        useMemo: (f: () => unknown) => f(),
        useEffect: noop,
      };
      return RecurringTransactionsWidget();
    };
    const find = findRecurringNode;
    try {
      globalThis.fetch = (async (url: any, init?: any) => {
        requests.push({ url: String(url), method: init?.method, body: init?.body });
        return init?.method ? new Response('{}', { status }) : Response.json([]);
      }) as typeof fetch;
      toast.success = (() => { successes++; return 1; }) as typeof toast.success;
      toast.error = (() => { errors++; return 1; }) as typeof toast.error;
      let view = render();
      const panel = find(view, (e) => e.type === RecurringPanel);
      if (method === 'POST') panel.props.openNew({ currentTarget: null });
      else panel.props.openEdit(entries[0], { currentTarget: null });
      view = render();
      const description = find(view, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...');
      description.props.onChange({ target: { value: 'Rascunho preservado' } });
      view = render();
      const amount = find(view, (e) => e.props?.placeholder === '0,00');
      amount.props.onChange({ target: { value: '5,25' } });
      view = render();
      const dialog = find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange);
      const submit = find(dialog, (e) => e.props?.children === (method === 'POST' ? 'Criar' : 'Salvar'));
      await submit.props.onClick();
      view = render();
      const after = find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange);
      expect(after.props.open).toBe(status === 503);
      expect(requests.map((request) => request.method ?? 'GET')).toEqual(status === 503 ? [method] : [method, 'GET']);
      expect(JSON.parse(requests[0].body!).description).toBe('Rascunho preservado');
      expect(JSON.parse(requests[0].body!).amount).toBe(5.25);
      if (status === 503) {
        expect(find(after, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.value).toBe('Rascunho preservado');
        expect(find(after, (e) => e.props?.placeholder === '0,00').props.value).toBe('5,25');
      }
      expect(successes).toBe(status === 200 ? 1 : 0);
      expect(errors).toBe(status === 503 ? 1 : 0);
    } finally {
      internals.H = previousDispatcher;
      globalThis.fetch = originalFetch;
      toast.success = originalSuccess;
      toast.error = originalError;
    }
  });
 }
}

for (const operation of ['pause', 'activate', 'delete'] as const) {
  for (const status of [503, 200]) {
    test(`${operation} HTTP ${status} respeita resultado da gravação`, async () => {
      const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
      const previousDispatcher = internals.H;
      const originalFetch = globalThis.fetch;
      const originalSuccess = toast.success;
      const originalError = toast.error;
      const states: any[] = [];
      const refs: any[] = [];
      let index = 0;
      let refIndex = 0;
      const messages: string[] = [];
      const requests: { method: string; body?: string }[] = [];
      const render = () => {
        index = 0; refIndex = 0;
        internals.H = {
          ...externalStore,
          useState: (initial: unknown) => {
            const i = index++;
            if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
            return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
          },
          useId: () => 'test-id',
          useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
          useCallback: (fn: unknown) => fn,
          useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
          useMemo: (f: () => unknown) => f(),
          useEffect: noop,
        };
        return RecurringTransactionsWidget();
      };
      const find = findRecurringNode;
      try {
        globalThis.fetch = (async (_url: any, init?: any) => {
          requests.push({ method: init?.method ?? 'GET', body: init?.body });
          return init?.method ? new Response(null, { status }) : Response.json([]);
        }) as typeof fetch;
        toast.success = ((message: string) => { messages.push(`success:${message}`); return 1; }) as typeof toast.success;
        toast.error = ((message: string) => { messages.push(`error:${message}`); return 1; }) as typeof toast.error;
        let view = render();
        const panel = find(view, (e) => e.type === RecurringPanel);
        if (operation === 'delete') {
          panel.props.requestDelete('r1', { currentTarget: null });
          view = render();
          const dialog = find(view, (e) => e.props?.open === true && e.props?.onOpenChange);
          const action = find(dialog, (e) => e.props?.children === 'Excluir');
          const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
          const pending = action.props.onClick(event);
          if (!event.defaultPrevented) dialog.props.onOpenChange(false);
          await pending;
          view = render();
          const confirmation = find(view, (e) => e.type === RecurringRemoval);
          expect(confirmation.props.open).toBe(status === 503);
          if (status === 503) {
            expect(confirmation.props.feedback.props.status).toBe('uncertain');
            expect(find(confirmation, (e) => e.type === AlertDialogAction)).toBeUndefined();
          }
          expect(requests[0]).toEqual({ method: 'DELETE', body: JSON.stringify({ id: 'r1' }) });
        } else {
          const entry = operation === 'pause' ? entries[0] : entries[2];
          await panel.props.toggleActive(entry);
          expect(requests[0]).toEqual({ method: 'PUT', body: JSON.stringify({ id: entry.id, isActive: !entry.isActive }) });
        }
        expect(messages).toHaveLength(1);
        expect(messages[0]).toStartWith(status === 503 ? 'error:' : 'success:');
        expect(requests.map((request) => request.method)).toEqual(status === 503 ? [operation === 'delete' ? 'DELETE' : 'PUT'] : [operation === 'delete' ? 'DELETE' : 'PUT', 'GET']);
      } finally {
        internals.H = previousDispatcher;
        globalThis.fetch = originalFetch;
        toast.success = originalSuccess;
        toast.error = originalError;
      }
    });
  }
}

for (const operation of ['POST', 'PUT', 'DELETE-same', 'DELETE-other'] as const) {
  test(`${operation}: sucesso tardio atualiza lista sem fechar nova abertura`, async () => {
    const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const previousDispatcher = internals.H;
    const originalFetch = globalThis.fetch;
    const originalSuccess = toast.success;
    const originalError = toast.error;
    const states: any[] = [], refs: any[] = [];
    let index = 0, refIndex = 0;
    const requests: string[] = [];
    const response = Promise.withResolvers<Response>();
    const render = () => {
      index = 0; refIndex = 0;
      internals.H = {
        ...externalStore,
        useState: (initial: unknown) => {
          const i = index++;
          if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
        },
        useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
        useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
      };
      return RecurringTransactionsWidget();
    };
    const find = findRecurringNode;
    const panel = (view: any) => find(view, (e) => e.type === RecurringPanel);
    const formDialog = (view: any) => find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange && find(e, (child: any) => child.props?.placeholder === '0,00'));
    const deleteDialog = (view: any) => find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange && find(e, (child: any) => child.props?.children === 'Excluir'));
    try {
      globalThis.fetch = (async (_url: any, init?: any) => {
        requests.push(init?.method ?? 'GET');
        return init?.method ? response.promise : Response.json([entries[1]]);
      }) as typeof fetch;
      toast.success = (() => 1) as typeof toast.success; toast.error = (() => 1) as typeof toast.error;
      let view = render();
      const event = { currentTarget: null };
      if (operation.startsWith('DELETE')) {
        panel(view).props.requestDelete('r1', event); view = render();
        const dialog = deleteDialog(view);
        const action = find(dialog, (e) => e.props?.children === 'Excluir');
        const pending = action.props.onClick({ preventDefault: noop });
        dialog.props.onOpenChange(false); view = render();
        panel(view).props.requestDelete(operation === 'DELETE-same' ? 'r1' : 'r2', event); view = render();
        response.resolve(new Response(null, { status: 200 })); await pending;
        view = render();
        expect(deleteDialog(view).props.open).toBe(true);
      } else {
        if (operation === 'POST') panel(view).props.openNew(event); else panel(view).props.openEdit(entries[0], event);
        view = render();
        let dialog = formDialog(view);
        find(dialog, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.onChange({ target: { value: 'Primeiro' } }); view = render();
        dialog = formDialog(view);
        find(dialog, (e) => e.props?.placeholder === '0,00').props.onChange({ target: { value: '10' } }); view = render();
        dialog = formDialog(view);
        const pending = find(dialog, (e) => e.props?.children === (operation === 'POST' ? 'Criar' : 'Salvar')).props.onClick();
        dialog.props.onOpenChange(false); view = render();
        if (operation === 'POST') panel(view).props.openNew(event); else panel(view).props.openEdit(entries[0], event);
        view = render(); dialog = formDialog(view);
        find(dialog, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.onChange({ target: { value: 'Segundo rascunho' } });
        response.resolve(new Response(null, { status: operation === 'POST' ? 201 : 200 })); await pending;
        view = render(); dialog = formDialog(view);
        expect(dialog.props.open).toBe(true);
        expect(find(dialog, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.value).toBe('Segundo rascunho');
      }
      await Promise.resolve();
      expect(requests).toEqual([operation.startsWith('DELETE') ? 'DELETE' : operation, 'GET']);
      expect(panel(render()).props.recurring).toEqual([entries[1]]);
    } finally {
      internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
    }
  });
}

test('DELETE impede cliques repetidos por id pendente e exige conferência após 503', async () => {
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H, originalFetch = globalThis.fetch;
  const originalSuccess = toast.success, originalError = toast.error;
  const states: any[] = [], refs: any[] = [];
  let index = 0, refIndex = 0;
  const requests: string[] = [];
  const first = Promise.withResolvers<Response>();
  const render = () => {
    index = 0; refIndex = 0;
    internals.H = {
      ...externalStore,
      useState: (initial: unknown) => {
        const i = index++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
      },
      useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
      useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
    };
    return RecurringTransactionsWidget();
  };
  const find = findRecurringNode;
  try {
    globalThis.fetch = (async (_url: any, init?: any) => {
      if (!init?.method) return Response.json([]);
      requests.push(JSON.parse(init.body).id);
      return requests.length === 1 ? first.promise : new Response(null, { status: 200 });
    }) as typeof fetch;
    toast.success = (() => 1) as typeof toast.success; toast.error = (() => 1) as typeof toast.error;
    let view = render();
    find(view, (e) => e.type === RecurringPanel).props.requestDelete('r1', { currentTarget: null });
    view = render();
    let dialog = find(view, (e) => e.props?.open === true && find(e, (child: any) => child.props?.children === 'Excluir'));
    let action = find(dialog, (e) => e.props?.children === 'Excluir');
    const click = () => action.props.onClick({ preventDefault: noop });
    const pending = click(); await click();
    expect(requests).toEqual(['r1']);
    dialog.props.onOpenChange(false); view = render();
    find(view, (e) => e.type === RecurringPanel).props.requestDelete('r1', { currentTarget: null }); view = render();
    dialog = find(view, (e) => e.props?.open === true && find(e, (child: any) => child.props?.children === 'Excluir'));
    action = find(dialog, (e) => e.props?.children === 'Excluir'); await click();
    expect(requests).toEqual(['r1']);
    first.resolve(new Response(null, { status: 503 })); await pending;
    await click();
    expect(requests).toEqual(['r1']);
    expect(find(render(), (e) => e.props?.status === 'uncertain')).toBeDefined();
  } finally {
    internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
  }
});

// Portais Radix não aparecem no SSR; verificar o contrato das confirmações no módulo extraído.
for (const [file, count] of [['recurring-transaction-editor.tsx', 1]] as const) {
  test(`${file}: confirmação destrutiva usa FinanceConfirmationDialogShell com cores semânticas e hover legível`, async () => {
    const source = await Bun.file(new URL(file, import.meta.url)).text();
    expect(source).toContain('<FinanceConfirmationDialogShell');
    const actions = [...source.matchAll(/<AlertDialogAction\b([\s\S]*?)<\/AlertDialogAction>/g)];
    expect(actions).toHaveLength(count);
    for (const [, attrs] of actions) {
      expect(attrs).toContain('bg-destructive');
      expect(attrs).toContain('text-[var(--ds-destructive-fg)]');
      expect(attrs).toContain('hover:bg-destructive');
      expect(attrs).toContain('hover:underline');
      expect(attrs).not.toMatch(/text-white|text-destructive-foreground|bg-rose-|hover:bg-destructive\/90/);
    }
    for (const filename of ['recurring-transactions.tsx', 'recurring-panel.tsx']) {
      const parentSource = await Bun.file(new URL(filename, import.meta.url)).text();
      expect(parentSource).not.toContain('<AlertDialogAction');
      expect(parentSource).not.toContain('<Dialog ');
    }

    const confirm = withPtIntlDispatcher(() =>
      RecurringRemoval({
        open: true,
        onOpenChange: noop,
        onCloseAutoFocus: noop,
        onConfirm: noop,
      }),
    );
    expect(confirm.type).toBe(FinanceConfirmationDialogShell);
    const alertDialog = findRecurringNode(confirm, (e) => e.type === AlertDialog);
    expect(alertDialog).toBeDefined();
    expect(findRecurringNode(confirm, (e) => e.type === AlertDialogContent)?.props.onCloseAutoFocus).toBe(noop);
    expect(findRecurringNode(confirm, (e) => e.type === AlertDialogCancel)?.props.children).toBe('Cancelar');
    expect(findRecurringNode(confirm, (e) => e.type === AlertDialogAction)?.props.children).toBe('Excluir');
  });
}


test('recurring-transactions exibe erro com retry e bloqueia duplo clique durante saveForm', async () => {
  const errHtml = renderToStaticMarkup(
    <RecurringPanel
      recurring={[]}
      loading={false}
      error
      processing={false}
      activeCount={0}
      inactiveCount={0}
      monthlyIncome={0}
      monthlyTotal={0}
      openNew={noop}
      processRecurring={noop}
      openEdit={noop}
      requestDelete={noop}
      toggleActive={noop}
      onRetry={noop}
    /> as React.ReactElement,
  );
  expect(errHtml).toContain('Tentar novamente');
  expect(errHtml).not.toContain('Nenhuma transação recorrente');

  // Double-click lock on saveForm
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H, originalFetch = globalThis.fetch;
  const originalSuccess = toast.success, originalError = toast.error;
  const states: any[] = [], refs: any[] = [];
  let index = 0, refIndex = 0;
  let postCount = 0;
  const pendingPost = Promise.withResolvers<Response>();
  const render = () => {
    index = 0; refIndex = 0;
    internals.H = {
      ...externalStore,
      useState: (initial: unknown) => {
        const i = index++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
      },
      useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
      useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
    };
    return RecurringTransactionsWidget();
  };
  const find = findRecurringNode;
  try {
    globalThis.fetch = (async (_url: any, init?: any) => {
      if (init?.method === 'POST') {
        postCount++;
        return pendingPost.promise;
      }
      return Response.json([]);
    }) as typeof fetch;
    toast.success = (() => 1) as typeof toast.success;
    toast.error = (() => 1) as typeof toast.error;

    let view = render();
    find(view, (e) => e.type === RecurringPanel).props.openNew({ currentTarget: null });
    view = render();
    find(view, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.onChange({ target: { value: 'Internet' } });
    view = render();
    find(view, (e) => e.props?.placeholder === '0,00').props.onChange({ target: { value: '99' } });
    view = render();
    const dialog = find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange);
    const submit = find(dialog, (e) => e.props?.children === 'Criar');
    const p1 = submit.props.onClick();
    const p2 = submit.props.onClick();
    view = render();
    const dialogWhilePending = find(view, (e) => typeof e.props?.open === 'boolean' && e.props?.onOpenChange);
    const submitWhilePending = find(dialogWhilePending, (e) => e.props?.onClick === submit.props.onClick || e.props?.children === 'Salvando…' || e.props?.children === 'Criar');
    expect(submitWhilePending?.props?.disabled).toBe(true);
    pendingPost.resolve(new Response('{}', { status: 201 }));
    await Promise.all([p1, p2]);
    expect(postCount).toBe(1);
  } finally {
    internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
  }
});

for (const method of ['POST', 'PUT', 'DELETE'] as const) {
  test(`${method}: rejeição de transporte preserva abertura/rascunho e não dispara GET nem sucesso`, async () => {
    const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const previousDispatcher = internals.H, originalFetch = globalThis.fetch;
    const originalSuccess = toast.success, originalError = toast.error;
    const states: any[] = [], refs: any[] = [];
    let index = 0, refIndex = 0;
    let successes = 0, errors = 0;
    const requests: string[] = [];
    const render = () => {
      index = 0; refIndex = 0;
      internals.H = {
        ...externalStore,
        useState: (initial: unknown) => {
          const i = index++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
        },
        useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
        useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
      };
      return RecurringTransactionsWidget();
    };
    try {
      globalThis.fetch = (async (_url: any, init?: any) => {
        const reqMethod = init?.method ?? 'GET';
        requests.push(reqMethod);
        if (init?.method) throw new Error('Falha de transporte sintética');
        return Response.json([]);
      }) as typeof fetch;
      toast.success = (() => { successes++; return 1; }) as typeof toast.success;
      toast.error = (() => { errors++; return 1; }) as typeof toast.error;

      let view = render();
      const panel = findRecurringNode(view, (e) => e.type === RecurringPanel);
      if (method === 'DELETE') {
        panel.props.requestDelete('r1', { currentTarget: null });
        view = render();
        const dialog = findRecurringNode(view, (e) => e.type === RecurringRemoval);
        const action = findRecurringNode(dialog, (e) => e.props?.children === 'Excluir');
        await action.props.onClick({ preventDefault: noop });
        view = render();
        const after = findRecurringNode(view, (e) => e.type === RecurringRemoval);
        expect(after.props.open).toBe(true);
      } else {
        if (method === 'POST') panel.props.openNew({ currentTarget: null });
        else panel.props.openEdit(entries[0], { currentTarget: null });
        view = render();
        findRecurringNode(view, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.onChange({ target: { value: 'Rascunho transporte' } });
        view = render();
        findRecurringNode(view, (e) => e.props?.placeholder === '0,00').props.onChange({ target: { value: '42' } });
        view = render();
        const editor = findRecurringNode(view, (e) => e.type === RecurringTransactionEditor);
        const submit = findRecurringNode(editor, (e) => e.props?.children === (method === 'POST' ? 'Criar' : 'Salvar'));
        await submit.props.onClick();
        view = render();
        const after = findRecurringNode(view, (e) => e.type === RecurringTransactionEditor);
        expect(after.props.open).toBe(true);
        expect(after.props.form.description).toBe('Rascunho transporte');
        expect(after.props.form.amount).toBe('42');
      }
      expect(requests).toEqual([method]);
      expect(successes).toBe(0);
      expect(errors).toBe(1);
    } finally {
      internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
    }
  });
}

for (const operation of ['POST', 'PUT', 'DELETE'] as const) {
  test(`${operation}: OK seguido de GET malsucedido anuncia sucesso só após API e não trata GET como falha de gravação`, async () => {
    const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const previousDispatcher = internals.H, originalFetch = globalThis.fetch;
    const originalSuccess = toast.success, originalError = toast.error;
    const states: any[] = [], refs: any[] = [];
    let index = 0, refIndex = 0;
    const messages: string[] = [];
    const requests: string[] = [];
    const pendingWrite = Promise.withResolvers<Response>();
    const render = () => {
      index = 0; refIndex = 0;
      internals.H = {
        ...externalStore,
        useState: (initial: unknown) => {
          const i = index++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
        },
        useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
        useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
      };
      return RecurringTransactionsWidget();
    };
    try {
      globalThis.fetch = (async (_url: any, init?: any) => {
        const reqMethod = init?.method ?? 'GET';
        requests.push(reqMethod);
        if (init?.method) return pendingWrite.promise;
        return new Response(null, { status: 503 });
      }) as typeof fetch;
      toast.success = ((msg: string) => { messages.push(`success:${msg}`); return 1; }) as typeof toast.success;
      toast.error = ((msg: string) => { messages.push(`error:${msg}`); return 1; }) as typeof toast.error;

      let view = render();
      const panel = findRecurringNode(view, (e) => e.type === RecurringPanel);
      let pending: Promise<unknown>;
      if (operation === 'DELETE') {
        panel.props.requestDelete('r1', { currentTarget: null });
        view = render();
        const dialog = findRecurringNode(view, (e) => e.type === RecurringRemoval);
        const action = findRecurringNode(dialog, (e) => e.props?.children === 'Excluir');
        pending = action.props.onClick({ preventDefault: noop });
      } else {
        if (operation === 'POST') panel.props.openNew({ currentTarget: null });
        else panel.props.openEdit(entries[0], { currentTarget: null });
        view = render();
        findRecurringNode(view, (e) => e.props?.placeholder === 'Ex: Salário, Aluguel, Netflix...').props.onChange({ target: { value: 'Validado' } });
        view = render();
        findRecurringNode(view, (e) => e.props?.placeholder === '0,00').props.onChange({ target: { value: '15' } });
        view = render();
        const editor = findRecurringNode(view, (e) => e.type === RecurringTransactionEditor);
        const submit = findRecurringNode(editor, (e) => e.props?.children === (operation === 'POST' ? 'Criar' : 'Salvar'));
        pending = submit.props.onClick();
      }
      expect(messages).toEqual([]);
      pendingWrite.resolve(new Response('{}', { status: operation === 'POST' ? 201 : 200 }));
      await pending;
      await Promise.resolve();
      view = render();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toStartWith('success:');
      expect(requests).toEqual([operation, 'GET']);
      expect(findRecurringNode(view, (e) => e.type === RecurringPanel).props.error).toBe(true);
    } finally {
      internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
    }
  });
}

test('PUT: envio pendente repetido no mesmo ID envia apenas 1 mutação', async () => {
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H, originalFetch = globalThis.fetch;
  const originalSuccess = toast.success, originalError = toast.error;
  const states: any[] = [], refs: any[] = [];
  let index = 0, refIndex = 0;
  let putCount = 0;
  const pendingPut = Promise.withResolvers<Response>();
  const render = () => {
    index = 0; refIndex = 0;
    internals.H = {
      ...externalStore,
      useState: (initial: unknown) => {
        const i = index++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
      },
      useRef: (initial: unknown) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
      useId: () => 'test-id',
      useCallback: (fn: unknown) => fn,
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useMemo: (f: () => unknown) => f(),
      useEffect: noop,
    };
    return RecurringTransactionsWidget();
  };
  try {
    globalThis.fetch = (async (_url: any, init?: any) => {
      if (init?.method === 'PUT') {
        putCount++;
        return pendingPut.promise;
      }
      return Response.json([]);
    }) as typeof fetch;
    toast.success = (() => 1) as typeof toast.success;
    toast.error = (() => 1) as typeof toast.error;

    let view = render();
    findRecurringNode(view, (e) => e.type === RecurringPanel).props.openEdit(entries[0], { currentTarget: null });
    view = render();
    findRecurringNode(view, (e) => e.type === RecurringTransactionEditor).props.onFieldChange('description', 'Alteração deliberada');
    view = render();
    const editor = findRecurringNode(view, (e) => e.type === RecurringTransactionEditor);
    const submit = findRecurringNode(editor, (e) => e.props?.children === 'Salvar');
    const p1 = submit.props.onClick();
    const p2 = submit.props.onClick();
    pendingPut.resolve(new Response('{}', { status: 200 }));
    await Promise.all([p1, p2]);
    expect(putCount).toBe(1);
  } finally {
    internals.H = previousDispatcher; globalThis.fetch = originalFetch; toast.success = originalSuccess; toast.error = originalError;
  }
});

test('receipt-generator gera HTML standalone para impressão, remove micro-tipografia e oferece seletor de registros', () => {
  for (const filename of ['receipt-generator.tsx', 'receipt-fields.ts']) {
    const src = readFileSync(new URL(filename, import.meta.url), 'utf8');
    expect(src).not.toMatch(/text-\[(10|11)px\]/);
  }
  const html = buildReceiptPrintHtml(purchase);
  expect(html).toContain('<!DOCTYPE html>');
  expect(html).toContain('@media print');
  expect(html).toContain('QA-001');
  expect(html).toContain('Loja sintética');
  expect(html).toContain('R$ 42,50');
  expect(html).not.toMatch(/text-muted-foreground|bg-background|text-foreground/);

  const workspaceHtml = renderToStaticMarkup(
    <ReceiptWorkspace
      receiptType="purchase"
      setReceiptType={noop}
      receiptId=""
      setReceiptId={noop}
      receiptData={null}
      isLoading={false}
      error={null}
      copied={false}
      records={[{ id: 'p1', label: 'Loja sintética · R$ 42,50' }]}
      generateReceipt={noop}
      handlePrint={noop}
      handleDownload={noop}
      handleCopy={noop}
    /> as React.ReactElement,
  );
  expect(workspaceHtml).toContain('Selecionar registro recente');
});

test('renderiza RecurringPanel, ReceiptWorkspace, buildReceiptFields e buildReceiptPrintHtml em pt, es e en', () => {
  const expected = {
    pt: { newRec: 'Nova transação recorrente', generate: 'Gerar recibo', htmlLang: '<html lang="pt-BR">', totalUpper: 'VALOR TOTAL' },
    es: { newRec: 'Nueva transacción recurrente', generate: 'Generar recibo', htmlLang: '<html lang="es-ES">', totalUpper: 'VALOR TOTAL' },
    en: { newRec: 'New recurring transaction', generate: 'Generate receipt', htmlLang: '<html lang="en-US">', totalUpper: 'TOTAL AMOUNT' },
  } as const;

  expect(buildReceiptFields(purchase).rows.length).toBeGreaterThan(0);

  for (const locale of CANONICAL_LOCALES) {
    const recHtml = renderWithIntl(
      <RecurringPanel
        recurring={entries}
        loading={false}
        processing={false}
        activeCount={2}
        inactiveCount={1}
        monthlyIncome={200}
        monthlyTotal={125.4}
        openNew={noop}
        processRecurring={noop}
        openEdit={noop}
        requestDelete={noop}
        toggleActive={noop}
      />,
      locale,
    );
    expect(recHtml).toContain(expected[locale].newRec);
    expect(recHtml).not.toContain('MISSING_MESSAGE');

    const wsHtml = renderWithIntl(
      <ReceiptWorkspace
        receiptType="purchase"
        setReceiptType={noop}
        receiptId="p1"
        setReceiptId={noop}
        receiptData={purchase}
        error={null}
        isLoading={false}
        copied={false}
        generateReceipt={noop}
        handlePrint={noop}
        handleDownload={noop}
        handleCopy={noop}
      />,
      locale,
    );
    expect(wsHtml).toContain(expected[locale].generate);
    expect(wsHtml).toContain(expected[locale].totalUpper);

    expect(buildReceiptFields(purchase, { locale }).rows.length).toBeGreaterThan(0);
    const printHtml = buildReceiptPrintHtml(purchase, {
      locale,
      texts: {
        brandName: 'FinanceApp',
        brandSubtitle: 'Finance',
        printWindowTitle: 'Receipt',
        receiptHeading: 'RECEIPT',
        itemsHeading: (count) => `Items (${count})`,
        notes: 'Notes',
        totalUpper: expected[locale].totalUpper,
        thankYou: 'Thanks',
        autoGeneratedPrint: 'Auto',
      },
    });
    expect(printHtml).toContain(expected[locale].htmlLang);
    expect(printHtml).toContain(expected[locale].totalUpper);
  }
});

test('RecurringPanel e ReceiptWorkspace ocultam dígitos, sinais e valores dos itens com showValues=false e refazem fetch por locale', async () => {
  const maskedRecurringHtml = renderToStaticMarkup(
    <RecurringPanel
      recurring={entries}
      loading={false}
      processing={false}
      activeCount={2}
      inactiveCount={1}
      monthlyIncome={200}
      monthlyTotal={125.4}
      showValues={false}
      openNew={noop}
      processRecurring={noop}
      openEdit={noop}
      requestDelete={noop}
      toggleActive={noop}
    />,
  );
  expect(maskedRecurringHtml).toContain('R$ ••••••');
  expect(maskedRecurringHtml).not.toMatch(/125,40|200,00|800,00|\+R\$|-R\$/);

  const maskedReceiptHtml = renderToStaticMarkup(
    <ReceiptWorkspace
      receiptType="purchase"
      setReceiptType={noop}
      receiptId="p1"
      setReceiptId={noop}
      receiptData={purchase}
      error={null}
      isLoading={false}
      copied={false}
      showValues={false}
      records={[{ id: 'p1', label: 'Loja sintética · R$ 42,50' }]}
      generateReceipt={noop}
      handlePrint={noop}
      handleDownload={noop}
      handleCopy={noop}
    />,
  );
  expect(maskedReceiptHtml).toContain('R$ ••••••');
  expect(maskedReceiptHtml).not.toMatch(/42,50|21,25/);

  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previousDispatcher = internals.H;
  const originalFetch = globalThis.fetch;
  let activeLocale: CanonicalLocale = 'pt';
  const requested: string[] = [];
  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const callbacks: Array<{ deps?: readonly unknown[]; fn: unknown }> = [];
  const effects: Array<{ deps?: readonly unknown[]; cleanup?: () => void }> = [];
  const sameDeps = (a?: readonly unknown[], b?: readonly unknown[]) =>
    Boolean(a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

  const renderRecurring = () => {
    let s = 0, r = 0, c = 0, e = 0;
    const pending: Array<{ idx: number; fn: () => void | (() => void); deps?: readonly unknown[] }> = [];
    internals.H = {
      ...externalStore,
      useState(initial: unknown) {
        const i = s++;
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
      },
      useRef: (v: unknown) => (refs[r++] ??= { current: v }),
      useId: () => 'test-rec-id',
      useCallback: (fn: unknown, deps?: readonly unknown[]) => {
        const i = c++;
        if (!callbacks[i] || !sameDeps(callbacks[i].deps, deps)) callbacks[i] = { deps, fn };
        return callbacks[i].fn;
      },
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, activeLocale),
      useMemo: (f: () => unknown) => f(),
      useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
        const i = e++;
        if (!effects[i] || !sameDeps(effects[i].deps, deps)) pending.push({ idx: i, fn, deps });
      },
    };
    const tree = RecurringTransactionsWidget({ showValues: true });
    for (const item of pending) {
      effects[item.idx]?.cleanup?.();
      const cleanup = item.fn();
      effects[item.idx] = { deps: item.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
    }
    return tree;
  };

  try {
    globalThis.fetch = (async (url: string) => {
      requested.push(String(url));
      return Response.json([]);
    }) as typeof fetch;

    renderRecurring();
    await new Promise((r) => setTimeout(r, 0));
    expect(requested.filter((u) => u === '/api/recurring')).toHaveLength(1);

    activeLocale = 'en';
    renderRecurring();
    await new Promise((r) => setTimeout(r, 0));
    expect(requested.filter((u) => u === '/api/recurring')).toHaveLength(2);
    expect(requested.every((u) => !u.includes('locale='))).toBe(true);
  } finally {
    effects.forEach((entry) => entry?.cleanup?.());
    internals.H = previousDispatcher;
    globalThis.fetch = originalFetch;
  }
});
