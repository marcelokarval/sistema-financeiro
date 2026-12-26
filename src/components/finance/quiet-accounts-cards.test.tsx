/// <reference types="bun-types" />

import { expect, setSystemTime, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { toast } from 'sonner';
import { readFileSync } from 'node:fs';
import { useAppStore } from '@/lib/store';
import { AccountsView, reconcileTransactionDraft, transactionDraftForAccount } from './accounts-view';
import { AccountTransactionFields } from './account-transaction-fields';
import { AccountPicker } from './account-picker';
import { AccountTransferDialog } from './account-transfer-dialog';
import { QuietEntryContext, type QuietEntry } from './sidebar';
import { CardsView } from './cards-view';
import { CardEditor } from './card-editor';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { AlertDialogContent } from '@/components/ui/alert-dialog';
import { DialogContent } from '@/components/ui/dialog';
import { QuietHeading, QuietTable } from '@/components/shared/quiet-layout';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { FinanceMetric } from '@/components/shared/finance-metric';
import { FinanceRow } from '@/components/shared/finance-row';
import { QueryPanel } from '@/components/shared/query-panel';
import { renderWithIntl } from '@/test-utils/intl';
import { CANONICAL_LOCALES, type CanonicalLocale } from '@/i18n/config';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';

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
    useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, locale),
    useRef: (current: unknown) => ({ current }),
    useId: () => 'test-id',
    useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
    useMemo: (factory: () => unknown) => factory(),
    useCallback: (cb: unknown) => cb,
  };
  try {
    return fn();
  } finally {
    internals.H = previous;
  }
}

function markup(file: string) {
  const source = ts.createSourceFile(file, new TextDecoder().decode(readFile(file)), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const elements: ts.JsxOpeningLikeElement[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) elements.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return elements;
}

function attribute(node: ts.JsxOpeningLikeElement, name: string) {
  return node.attributes.properties.find((attr): attr is ts.JsxAttribute => ts.isJsxAttribute(attr) && attr.name.getText() === name);
}

function namedAction(elements: ts.JsxOpeningLikeElement[], handler: string, label: string) {
  return elements.some((node) => ['Button', 'button'].includes(node.tagName.getText())
    && attribute(node, 'onClick')?.getText().includes(handler)
    && attribute(node, 'aria-label')?.getText().includes(label));
}

const accountView = markup('accounts-view.tsx');
const cardView = markup('cards-view.tsx');

for (const [name, nodes, summary, records] of [
  ['Contas', accountView, "t('summary.ariaLabel')", "t('list.title')"],
  ['Cartões', cardView, "t('summary.ariaLabel')", 'label(type)'],
] as const) {
  test(`${name}: faixa de indicadores antes dos registros`, () => {
    const strip = nodes.findIndex((node) => node.tagName.getText() === 'QuietStrip' && attribute(node, 'label')?.getText().includes(summary));
    const list = nodes.findIndex((node) => node.tagName.getText() === 'QuietTable' && attribute(node, 'label')?.getText().includes(records));
    expect(strip).toBeGreaterThanOrEqual(0);
    expect(list).toBeGreaterThan(strip);
    expect(nodes.some((node) => /gradient|card-glow|blur-xl/.test(node.getText()))).toBe(false);
  });
}

test('Contas: detalhe e ações de cada conta têm botão e nome', () => {
  expect(namedAction(accountView, 'openAccount(acc)', "t('list.openAccountAria'")).toBe(true);
  expect(namedAction(accountView, 'accountForm(a,', "t('list.editAccountAria'")).toBe(true);
  expect(namedAction(accountView, 'deleteAccount', "t('list.deleteAccountAria'")).toBe(true);
  expect(namedAction(accountView, 'openTransaction(selected.id', "t('actions.newTransaction')")).toBe(true);
  expect(namedAction(accountView, "kind: 'transfer'", "t('actions.transfer')")).toBe(true);
});

test('Cartões: detalhe, cópia, edição, exclusão e expansor de compra têm controles acessíveis', async () => {
  await exerciseCards(async ({ render }) => {
    const listTree = render();
    expect(required(listTree, nameIs('Abrir cartão Cartão A'))).toBeDefined();
    expect(required(listTree, nameIs('Copiar final de Cartão A'))).toBeDefined();
    expect(required(listTree, nameIs('Editar cartão Cartão A'))).toBeDefined();
    expect(required(listTree, nameIs('Excluir cartão Cartão A'))).toBeDefined();

    required(listTree, nameIs('Abrir cartão Cartão A')).props.onClick();
    render();
    await settle();

    const detailTree = render();
    const trigger = required(detailTree, (node) => node.type === 'button' && Boolean(node.props['aria-controls']) && node.props['aria-expanded'] !== undefined);
    expect(trigger.props['aria-expanded']).toBe(false);
    expect(trigger.props['aria-controls']).toBe('card-purchase-p-/api/purchases?cardId=a');
    trigger.props.onClick();
    const expandedTrigger = required(render(), (node) => node.type === 'button' && node.props['aria-controls'] === 'card-purchase-p-/api/purchases?cardId=a');
    expect(expandedTrigger.props['aria-expanded']).toBe(true);
  });
});

test('Contas: rascunho sintético não migra para outra conta nem sobrevive a remoção confirmada', () => {
  const draft = { accountId: 'conta-a', session: Symbol(), data: { amount: '7.25' } };
  const a = { id: 'conta-a' };
  const b = { id: 'conta-b' };
  expect(reconcileTransactionDraft(draft, [b], false)).toBe(draft);
  expect(reconcileTransactionDraft(draft, [b], true)).toBeNull();
  expect(transactionDraftForAccount(draft, b.id, [a, b])).toBeNull();
  expect(transactionDraftForAccount(draft, a.id, [a, b])).toBe(draft);
});

function readFile(file: string) {
  return readFileSync(new URL(file, import.meta.url));
}

// Portais Radix não aparecem no SSR; verificar o contrato das confirmações na view.
for (const [file, count] of [["accounts-view.tsx",1],["cards-view.tsx",1]] as const) {
  test(`${file}: confirmação destrutiva usa cores semânticas e hover legível`, async () => {
    const source = await Bun.file(new URL(file, import.meta.url)).text();
    const actions = [...source.matchAll(/<AlertDialogAction\b([\s\S]*?)<\/AlertDialogAction>/g)];
    expect(actions).toHaveLength(count);
    for (const [, attrs] of actions) {
      expect(attrs).toContain('bg-destructive');
      expect(attrs).toContain('text-[var(--ds-destructive-fg)]');
      expect(attrs).toContain('hover:bg-destructive');
      expect(attrs).toContain('hover:underline');
      expect(attrs).not.toMatch(/text-white|text-destructive-foreground|bg-rose-|hover:bg-destructive\/90/);
    }
  });
}

test('Contas consome selectedAccountId da store, trata erro/loading de transações', async () => {
  const source = await Bun.file(new URL('accounts-view.tsx', import.meta.url)).text();
  expect(source).toContain('selectedAccountId');
  expect(source).toContain('setSelectedAccountId');
  expect(source).toContain("t('detail.loadingTransactions')");
  expect(source).toContain("t('errors.loadTransactions')");
});

test('Cartões consome selectedCardId da store, trata loading/erro/retry e valida nome do cartão', async () => {
  const source = await Bun.file(new URL('cards-view.tsx', import.meta.url)).text();
  expect(source).toContain('selectedCardId');
  expect(source).toContain('setSelectedCardId');
  expect(source).toContain("t('errors.loadCards')");
  expect(source).toContain("t('errors.loadPurchases')");
  expect(source).toContain("t('detail.loadingPurchases')");
  expect(await Bun.file(new URL('card-editor.tsx', import.meta.url)).text()).toContain("t('errors.nameRequired')");
});

const qaAccounts = ['a', 'b'].map((id) => ({
  id, name: `Conta ${id.toUpperCase()}`, type: 'BANK', balance: 10, color: '#22c55e', icon: 'wallet', isActive: true,
}));
const qaTransaction = {
  accountId: 'a',
  id: 'tx-a', type: 'INCOME', amount: 12.5, description: 'Transação sintética', date: '2026-02-03T00:00:00.000Z',
  category: { id: 'income', name: 'Receita sintética', color: '#22c55e' }, categoryId: 'unused', notes: 'Nota preservada',
};
const qaCategories = [
  { id: 'income', type: 'INCOME', name: 'Receita sintética' },
  { id: 'expense', type: 'EXPENSE', name: 'Despesa sintética' },
];

type Element = ReactElement<Record<string, any>>;
type Call = { url: string; method: string; body?: unknown };
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function heldResponse() {
  let resolve!: (response: Response) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<Response>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function find(node: ReactNode, match: (element: Element) => boolean, locale: CanonicalLocale = 'pt'): Element | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Element['props']>(child)) continue;
    if (match(child)) return child;
    // Só expande as folhas próprias, sem simular componentes Radix ou DOM.
    let expanded = child.props.children;
    if (typeof child.type === 'function') {
      if (
        child.type.name === 'AccountTransactionFields'
        || child.type.name === 'CardRow'
        || child.type.name === 'CardPurchaseRow'
        || child.type === AccountPicker
        || child.type === AccountTransferDialog
        || child.type === QuietHeading
        || child.type === QuietTable
        || child.type === CardEditor
        || child.type === QuietFeedback
        || child.type === FinanceFormDialogShell
        || child.type === FinanceConfirmationDialogShell
        || child.type === QueryPanel
      ) {
        expanded = withPtIntlDispatcher(() => (child.type as (props: Element['props']) => ReactNode)(child.props), locale);
      }
    }
    const nested = find(expanded, match, locale);
    if (nested) return nested;
  }
}
const required = (node: ReactNode, match: (element: Element) => boolean, locale: CanonicalLocale = 'pt') => {
  const result = find(node, match, locale);
  if (!result) throw new Error('Controle sintético não encontrado');
  return result;
};
const nameIs = (name: string) => (element: Element) => element.props['aria-label'] === name;
const buttonNamed = (name: string) => (element: Element) => element.props.onClick
  && (React.Children.toArray(element.props.children).some((child) => typeof child === 'string' && child.trim() === name) || nameIs(name)(element));
const dialogTitleIs = (name: string) => (element: Element) => element.props.open === true
  && Boolean(find(element.props.children, (child) => React.Children.toArray(child.props.children).includes(name)));
const byId = (id: string) => (element: Element) => element.props.id === id;
const collection = '/api/transactions';

// Exercita callbacks da view com fetch/toasts sintéticos; foco, conexão e portais são oráculos do runner DOM.
async function exerciseAccounts(onRun: (testbed: {
  render: () => Element; calls: Call[]; feedback: string[];
  launchReturns: () => number;
  context: { entry: QuietEntry | null; locale: CanonicalLocale };
  answerWrite: (answer: () => Promise<Response>) => void;
  answerRead: (answer: (url: string) => Promise<Response> | undefined) => void;
}) => Promise<void>, accounts = qaAccounts, transaction: Omit<typeof qaTransaction, 'categoryId' | 'category'> & {
  categoryId: string | null; category: typeof qaTransaction.category | null;
} = qaTransaction) {
  const react = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const dispatcher = react.H;
  const { fetch } = globalThis;
  const { success, error } = toast;
  const store = useAppStore.getState();
  const context: { entry: QuietEntry | null; locale: CanonicalLocale } = { entry: null, locale: 'pt' };
  let returns = 0;
  const state: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: (readonly unknown[] | undefined)[] = [];
  const callbacks: { deps: readonly unknown[]; fn: unknown }[] = [];
  const calls: Call[] = [];
  const feedback: string[] = [];
  let write = () => Promise.resolve(new Response(null, { status: 204 }));
  let read: ((url: string) => Promise<Response> | undefined) | undefined;
  const sameDeps = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined) =>
    left && right && left.length === right.length && left.every((dep, i) => Object.is(dep, right[i]));
  function render() {
    let s = 0, r = 0, e = 0, c = 0;
    const afterRender: (() => void)[] = [];
    react.H = {
      useState(initial: unknown) {
        const i = s++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], (next: unknown) => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
      },
      useRef: (current: unknown) => (refs[r++] ??= { current }),
      useCallback(fn: unknown, deps: readonly unknown[]) {
        const i = c++;
        if (!sameDeps(callbacks[i]?.deps, deps)) callbacks[i] = { fn, deps };
        return callbacks[i].fn;
      },
      useMemo: (factory: () => unknown) => factory(),
      useContext: (ctx: React.Context<unknown>) => ctx === QuietEntryContext ? context.entry : ptUseContext(ctx, context.locale),
      useId: () => 'test-id',
      useDebugValue: () => {},
      useLayoutEffect: (fn: () => void) => afterRender.push(fn),
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
      useEffect(fn: () => void, deps?: readonly unknown[]) {
        const i = e++;
        if (!sameDeps(effects[i], deps)) afterRender.push(fn);
        effects[i] = deps;
      },
    };
    try {
      const tree = AccountsView({ refreshCounter: useAppStore.getState().refreshVersion, onLaunchClose: () => { returns++; } });
      afterRender.forEach((fn) => fn());
      return tree as Element;
    } finally { react.H = dispatcher; }
  }
  try {
    useAppStore.setState({ currentView: 'accounts', target: null, selectedAccountId: null, newTransactionRequested: false });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) } : {}) });
      if (method !== 'GET' && ['/api/accounts', '/api/transfer'].includes(url) || url.startsWith(collection) && ['POST', 'PUT', 'DELETE'].includes(method)) {
        return write();
      }
      if (method === 'GET') {
        const answer = read?.(url);
        if (answer) return answer;
        if (url === '/api/accounts') return Response.json(accounts);
        if (url === '/api/categories') return Response.json(qaCategories);
        if (url === `${collection}?accountId=a`) return Response.json([transaction]);
        if (url === `${collection}?accountId=b`) return Response.json([{ ...qaTransaction, id: 'tx-b', accountId: 'b', description: 'Transação B sintética' }]);
        if (url.startsWith(`${collection}?from=`)) return Response.json([]);
      }
      throw new Error(`Chamada não prevista pela fixture: ${method} ${url}`);
    }) as typeof fetch;
    toast.success = (text) => { feedback.push(`ok: ${text}`); return 'ok'; };
    toast.error = (text) => { feedback.push(`erro: ${text}`); return 'erro'; };
    render();
    await settle();
    await onRun({ render, calls, feedback, context, launchReturns: () => returns,
      answerWrite: (answer) => { write = answer; }, answerRead: (answer) => { read = answer; } });
  } finally {
    globalThis.fetch = fetch;
    toast.success = success;
    toast.error = error;
    useAppStore.setState(store, true);
  }
}

async function openDetail(render: () => Element) {
  required(render(), nameIs('Abrir conta Conta A')).props.onClick();
  render();
  await settle();
}
const variants = [
  { mode: 'create', id: 'tx', title: 'Nova Transação', opener: 'Nova transação', submit: 'Registrar', method: 'POST' },
  { mode: 'edit', id: 'edit-tx', title: 'Editar Transação', opener: 'Editar transação Transação sintética', submit: 'Salvar', method: 'PUT' },
] as const;
const writes = (calls: Call[]) => calls.filter(({ method }) => method !== 'GET');

test('Contas consulta primeiro e último dia local inclusive, sem incluir o mês seguinte', async () => {
  try {
    for (const [year, month, expected] of [[2024, 1, '2024-02-01&to=2024-02-29'], [2026, 11, '2026-12-01&to=2026-12-31']] as const) {
      setSystemTime(new Date(year, month, 15, 12));
      await exerciseAccounts(async ({ calls }) => {
        expect(calls.filter(({ url }) => url.startsWith('/api/transactions?from='))).toEqual([
          { method: 'GET', url: `/api/transactions?from=${expected}` },
        ]);
      });
    }
  } finally {
    setSystemTime();
  }
});

test.each(['create', 'edit'] as const)('Extrato %s limpa categoria ao trocar para tipo incompatível', (mode) => {
  const draft = { type: 'EXPENSE', amount: '50', description: 'Teste', date: '2026-02-10', notes: '', categoryId: 'expense' };
  const updates: unknown[] = [];
  const tree = withPtIntlDispatcher(() => AccountTransactionFields({ mode, value: draft, categories: [{ id: 'expense', name: 'Sintética', type: 'EXPENSE' }], onChange: (value) => updates.push(value) }));
  required(tree as Element, (node) => node.props.value === 'EXPENSE' && typeof node.props.onValueChange === 'function').props.onValueChange('INCOME');
  expect(updates).toEqual([{ ...draft, type: 'INCOME', categoryId: '' }]);
});

test('Extrato: editar notas omite vínculo legado; limpar e reassociar são mudanças explícitas', async () => {
  const legacy = { ...qaTransaction, categoryId: 'expense', category: { ...qaTransaction.category, id: 'expense', name: 'Despesa antiga' } };
  await exerciseAccounts(async ({ render, calls, answerWrite }) => {
    await openDetail(render);
    const edit = () => required(render(), nameIs('Editar transação Transação sintética')).props.onClick({ currentTarget: null });
    const dialog = () => required(render(), dialogTitleIs('Editar Transação'));
    const select = () => required(dialog(), (node) => node.props.onValueChange && !!find(node.props.children, byId('edit-tx-category')));
    const send = async () => { required(dialog(), buttonNamed('Salvar')).props.onClick(); await settle(); };
    answerWrite(async () => new Response(null, { status: 204 }));
    edit();
    required(dialog(), byId('edit-tx-notes')).props.onChange({ target: { value: 'Somente notas' } });
    await send();
    expect(writes(calls).at(-1)?.body).toEqual({ id: 'tx-a', notes: 'Somente notas' });
    expect(writes(calls).at(-1)?.body).not.toHaveProperty('categoryId');
    edit();
    select().props.onValueChange('__none__');
    await send();
    expect(writes(calls).at(-1)?.body).toHaveProperty('categoryId', null);
    edit();
    select().props.onValueChange('income');
    await send();
    expect(writes(calls).at(-1)?.body).toHaveProperty('categoryId', 'income');
  }, qaAccounts, legacy);
});

test('Contas usa a mesma folha de campos para criar e editar, com as duas variantes', async () => {
  await exerciseAccounts(async ({ render }) => {
    await openDetail(render);
    const fieldTypes = variants.map(({ mode, title, opener }) => {
      required(render(), nameIs(opener)).props.onClick({ currentTarget: null });
      const dialog = required(render(), dialogTitleIs(title));
      const field = find(dialog, (element) => typeof element.type === 'function' && element.type.name === 'AccountTransactionFields');
      required(dialog, buttonNamed('Cancelar')).props.onClick();
      expect(field?.props.mode).toBe(mode);
      return field?.type;
    });
    expect(fieldTypes[0]).toBe(fieldTypes[1]);
  });
});

for (const { mode, id, title, opener, submit, method } of variants) {
  const editing = mode === 'edit';
  test(`Contas ${method}: defaults, validação, falhas recuperáveis e payload`, async () => {
    await exerciseAccounts(async ({ render, calls, feedback, answerWrite }) => {
      await openDetail(render);
      const earliestDate = new Date().toLocaleDateString('sv-SE');
      required(render(), nameIs(opener)).props.onClick({ currentTarget: null });
      const latestDate = new Date().toLocaleDateString('sv-SE');
      const dialog = () => required(render(), dialogTitleIs(title));
      const input = (key: string) => required(dialog(), byId(`${id}-${key}`));
      const change = (key: string, value: string) => input(key).props.onChange({ target: { value } });
      const select = (key: string) => find(dialog(), (node) => node.props.onValueChange && !!find(node.props.children, byId(`${id}-${key}`)))!;
      const send = async () => { required(dialog(), buttonNamed(submit)).props.onClick(); await settle(); };
      expect(['description', 'amount'].map((key) => input(key).props.value)).toEqual(editing
        ? ['Transação sintética', '12,5'] : ['', '']);
      expect(editing ? ['2026-02-03'] : [earliestDate, latestDate]).toContain(input('date').props.value);
      for (const [key, label] of Object.entries({ description: 'Descrição', amount: 'Valor (R$)', date: 'Data', type: 'Tipo', category: 'Categoria' })) {
        expect(required(dialog(), (node) => node.props.htmlFor === `${id}-${key}`).props.children).toBe(label);
      }
      expect(select('type').props.value).toBe(editing ? 'INCOME' : 'EXPENSE');
      expect(select('category').props.value).toBe(editing ? 'income' : '__none__');
      expect(Boolean(find(select('category'), (node) => node.props.value === '__none__'))).toBe(true);
      expect(find(select('category'), (node) => node.props.value === (editing ? 'expense' : 'income'))).toBeUndefined();
      select('type').props.onValueChange(editing ? 'EXPENSE' : 'INCOME');
      expect(find(select('category'), (node) => node.props.value === (editing ? 'expense' : 'income'))).toBeDefined();
      expect(select('category').props.value).toBe('__none__');
      change('description', '  ');
      await send();
      change('description', '  Rascunho QA  ');
      change('amount', '0');
      await send();
      expect(writes(calls)).toEqual([]);
      expect(feedback).toEqual(['erro: Informe a descrição da transação', 'erro: Informe um valor maior que zero']);
      change('amount', '7.25');
      change('date', '2026-05-06');
      const expected = { url: collection, method, body: {
        ...(editing ? { id: 'tx-a' } : {}), type: editing ? 'EXPENSE' : 'INCOME', amount: 7.25,
        description: 'Rascunho QA', date: '2026-05-06', categoryId: editing ? null : '',
        ...(!editing && { notes: '', accountId: 'a' }),
      } };
      const before = calls.length;
      answerWrite(async () => Response.json({ error: 'Falha sintética' }, { status: 422 }));
      await send();
      expect(feedback.at(-1)).toBe('erro: Falha sintética');
      answerWrite(async () => new Response(null, { status: 400 }));
      await send();
      expect(feedback.at(-1)).toBe(editing ? 'erro: Erro ao atualizar transação' : 'erro: Erro ao registrar transação');
      expect(calls.slice(before)).toEqual([expected, expected]);
      expect(input('description').props.value).toBe('  Rascunho QA  ');
      expect(input('amount').props.value).toBe('7.25');
      expect(select('category').props.value).toBe('__none__');
      answerWrite(async () => new Response(null, { status: 204 }));
      await send();
      expect(writes(calls)).toEqual([expected, expected, expected]);
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      expect(calls.slice(before + 3).some(({ url }) => url === `${collection}?accountId=a`)).toBe(true);
    });
  });

  test(`Contas ${method}: mesmo turno não duplica e OK antigo não fecha a abertura posterior`, async () => {
    await exerciseAccounts(async ({ render, calls, answerWrite }) => {
      await openDetail(render);
      const open = () => required(render(), nameIs(opener)).props.onClick({ currentTarget: null });
      const dialog = () => required(render(), dialogTitleIs(title));
      const field = (name: string) => required(dialog(), byId(`${id}-${name}`));
      const change = (text: string) => field('description').props.onChange({ target: { value: text } });
      open();
      change('Rascunho antigo');
      field('amount').props.onChange({ target: { value: '8' } });
      const old = heldResponse();
      answerWrite(() => old.promise);
      const { onClick: send } = required(dialog(), buttonNamed(submit)).props;
      send();
      send();
      expect(required(dialog(), buttonNamed(submit)).props['aria-disabled']).toBe(true);
      required(dialog(), buttonNamed('Cancelar')).props.onClick();
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      open();
      change('Rascunho posterior');
      field('amount').props.onChange({ target: { value: '9' } });
      required(dialog(), buttonNamed(submit)).props.onClick();
      expect(writes(calls)).toHaveLength(1);
      old.resolve(new Response(null, { status: 204 }));
      await settle();
      expect(field('description').props.value).toBe('Rascunho posterior');
      expect(required(dialog(), buttonNamed(submit)).props['aria-disabled']).toBe(false);
      const root = dialog();
      root.props.onOpenChange(false); // callback de fechamento do Radix, não evento DOM.
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      expect(writes(calls)).toHaveLength(1);
    });
  });

  test(`Contas ${method}: chaves de A e B independentes com OK fora de ordem`, async () => {
    await exerciseAccounts(async ({ render, calls, answerWrite }) => {
      await openDetail(render);
      const a = heldResponse();
      const b = heldResponse();
      const dialog = () => required(render(), dialogTitleIs(title));
      const input = (field: string) => required(dialog(), byId(`${id}-${field}`));
      const send = () => required(dialog(), buttonNamed(submit)).props.onClick();
      function writeFor(account: string, control: string, reply: ReturnType<typeof heldResponse>) {
        required(render(), nameIs(control)).props.onClick({ currentTarget: null });
        input('description').props.onChange({ target: { value: `Rascunho ${account}` } });
        input('amount').props.onChange({ target: { value: '7.25' } });
        answerWrite(() => reply.promise);
        send();
      }
      writeFor('A', opener, a);
      required(dialog(), buttonNamed('Cancelar')).props.onClick();
      required(render(), (node) => node.props.onClick && React.Children.toArray(node.props.children).includes('Voltar para contas')).props.onClick();
      required(render(), nameIs('Abrir conta Conta B')).props.onClick();
      render();
      await settle();
      writeFor('B', editing ? 'Editar transação Transação B sintética' : opener, b);
      expect(writes(calls).map(({ url, method, body }) => [url, method, body])).toEqual([
        [collection, method, expect.objectContaining({ description: 'Rascunho A', ...(editing ? { id: 'tx-a' } : { accountId: 'a' }) })],
        [collection, method, expect.objectContaining({ description: 'Rascunho B', ...(editing ? { id: 'tx-b' } : { accountId: 'b' }) })],
      ]);
      const before = calls.length;
      b.resolve(new Response(null, { status: 204 }));
      await settle();
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      await settle();
      a.resolve(new Response(null, { status: 204 }));
      await settle();
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      expect(calls.slice(before).filter(({ url }) => url.includes('accountId='))).toEqual([
        { method: 'GET', url: `${collection}?accountId=b` }, { method: 'GET', url: `${collection}?accountId=b` },
      ]);
    });
  });
}

test('Lançamento global exige escolher conta mesmo no detalhe e não grava ao abrir/cancelar', async () => {
  await exerciseAccounts(async ({ render, calls }) => {
    await openDetail(render);
    useAppStore.getState().requestNewTransaction();
    const chooser = required(render(), dialogTitleIs('Novo lançamento'));
    expect(find(render(), dialogTitleIs('Nova Transação'))).toBeUndefined();
    const pick = required(chooser, (node) => node.props.onClick && !!find(node.props.children, (child) => child.props.children === 'Conta B'));
    pick.props.onClick();
    const editor = required(render(), dialogTitleIs('Nova Transação'));
    expect(find(editor, (node) => React.Children.toArray(node.props.children).join('') === 'Registrar nova transação em Conta B')).toBeDefined();
    required(editor, buttonNamed('Cancelar')).props.onClick();
    expect(find(render(), dialogTitleIs('Nova Transação'))).toBeUndefined();
    expect(writes(calls)).toEqual([]);
  });
});

test('POST do lançamento global vincula Conta B, mantém rascunho após erro e relê a conta escolhida', async () => {
  await exerciseAccounts(async ({ render, calls, feedback, answerWrite, launchReturns }) => {
    await openDetail(render);
    useAppStore.getState().requestNewTransaction();
    const chooser = required(render(), dialogTitleIs('Novo lançamento'));
    required(chooser, (node) => node.props.onClick && !!find(node.props.children, (child) => child.props.children === 'Conta B')).props.onClick();
    const editor = () => required(render(), dialogTitleIs('Nova Transação'));
    const restore = required(editor(), e => e.type === DialogContent).props.onCloseAutoFocus;
    const input = (key: string) => required(editor(), byId(`tx-${key}`));
    for (const [key, value] of Object.entries({ description: '  Lançamento B  ', amount: '17.5', date: '2026-05-06' })) {
      input(key).props.onChange({ target: { value } });
    }
    await settle(); // Isola a leitura inicial do detalhe da releitura após a mutação.
    const before = calls.length;
    const send = () => required(editor(), buttonNamed('Registrar')).props.onClick();
    const expected = { url: collection, method: 'POST', body: {
      accountId: 'b', type: 'EXPENSE', description: 'Lançamento B', amount: 17.5, date: '2026-05-06', categoryId: '', notes: '',
    } };
    answerWrite(async () => new Response(null, { status: 422 }));
    await send();
    expect(calls.slice(before)).toEqual([expected]);
    expect(feedback).toEqual(['erro: Erro ao registrar transação']);
    expect(input('description').props.value).toBe('  Lançamento B  ');
    expect(input('amount').props.value).toBe('17.5');
    expect(input('date').props.value).toBe('2026-05-06');
    expect(launchReturns()).toBe(0);
    answerWrite(async () => new Response(null, { status: 204 }));
    await send();
    expect(find(render(), dialogTitleIs('Nova Transação'))).toBeUndefined();
    restore(new Event('close'));
    expect(launchReturns()).toBe(1);
    expect(writes(calls)).toEqual([expected, expected]);
    expect(calls.slice(before).filter(({ url }) => url.includes('accountId='))).toEqual([{ method: 'GET', url: `${collection}?accountId=b` }]);
  });
});

test('Lançamento sem contas orienta o cadastro, sem gravar ao abrir/cancelar', async () => {
  await exerciseAccounts(async ({ render, calls }) => {
    useAppStore.getState().requestNewTransaction();
    const chooser = required(render(), dialogTitleIs('Novo lançamento'));
    expect(find(chooser, (node) => node.props.children === 'Cadastre uma conta antes de registrar um lançamento.')).toBeDefined();
    required(chooser, buttonNamed('Cadastrar conta')).props.onClick();
    const account = required(render(), dialogTitleIs('Nova Conta'));
    required(account, buttonNamed('Cancelar')).props.onClick();
    expect(find(render(), dialogTitleIs('Nova Conta'))).toBeUndefined();
    expect(writes(calls)).toEqual([]);
  }, []);
});

// Mesmo pedido do cabeçalho e da tecla N. O oráculo é o conteúdo do portal e o editor que a escolha abre.
async function firstAccountLaunch(run: (ui: {
  render: () => Element; picker: () => Element; reads: ReturnType<typeof heldResponse>[];
  select: () => void; calls: Call[];
}) => Promise<void>, source: 'accounts' | 'month' = 'accounts', status = 201) {
  await exerciseAccounts(async ({ render, calls, answerWrite, answerRead }) => {
    const picker = () => required(render(), dialogTitleIs('Novo lançamento'));
    const form = () => required(render(), dialogTitleIs('Nova Conta'));
    const chosen = (node: Element) => node.props.onClick && !!find(node.props.children, child => child.props.children === 'Conta B');
    const select = () => {
      expect(find(picker(), node => node.props.children === 'Conta A')).toBeUndefined();
      required(picker(), chosen).props.onClick();
      const editor = find(render(), dialogTitleIs('Nova Transação'));
      expect(editor).toBeDefined();
      expect(find(editor, node => node.props.children === 'Registrar nova transação em Conta B')).toBeDefined();
      expect(calls.at(-1)?.url).toBe('/api/transactions?accountId=b');
      required(editor, buttonNamed('Cancelar')).props.onClick();
      expect(find(render(), dialogTitleIs('Nova Transação'))).toBeUndefined();
    };
    useAppStore.getState().requestNewTransaction();
    required(picker(), buttonNamed('Cadastrar conta')).props.onClick();
    required(form(), byId('account-name')).props.onChange({ target: { value: 'Conta B' } });
    const reads: ReturnType<typeof heldResponse>[] = [];
    answerWrite(async () => Response.json(status === 201 ? qaAccounts[1] : {}, { status }));
    answerRead(url => {
      if (source === 'accounts' ? url === '/api/accounts' : url.startsWith('/api/transactions?from=')) {
        const held = heldResponse(); reads.push(held); return held.promise;
      }
      if (url === '/api/accounts') return Promise.resolve(Response.json([qaAccounts[1]]));
    });
    const sending = required(form(), buttonNamed('Criar')).props.onClick();
    await settle();
    if (status !== 201) required(form(), buttonNamed('Cancelar')).props.onClick();
    useAppStore.getState().requestNewTransaction();
    await run({ render, picker, reads, select, calls });
    await sending;
    expect(writes(calls)).toEqual([{ url: '/api/accounts', method: 'POST', body: expect.objectContaining({ name: 'Conta B' }) }]);
  }, []);
}

function expectPickerPending(dialog: Element) {
  expect(find(dialog, buttonNamed('Cadastrar conta'))).toBeUndefined();
  expect(find(dialog, buttonNamed('Tentar novamente'))).toBeUndefined();
  expect(find(dialog, node => node.props.children === 'Conta B')).toBeUndefined();
  expect(find(dialog, node => node.props.role === 'status' && /Carregando|Atualizando|Consultando/.test(renderWithIntl(node)))).toBeDefined();
}

const activeAndInactive = () => Response.json([{ ...qaAccounts[0], isActive: false }, qaAccounts[1]]);
test('R9 primeira conta: cancelar e reabrir durante o GET mantém pendência até a escolha explícita', () => firstAccountLaunch(async ({ picker, reads, select }) => {
  expectPickerPending(picker());
  required(picker(), buttonNamed('Cancelar')).props.onClick();
  expect(useAppStore.getState().newTransactionRequested).toBe(false);
  useAppStore.getState().requestNewTransaction();
  expectPickerPending(picker());
  reads[0].resolve(activeAndInactive()); await settle();
  select();
  expect(reads).toHaveLength(1);
}));

for (const overlap of [false, true]) {
  test(`R9 seletor após 503: Tentar novamente libera o lançamento${overlap ? ' mesmo com GET obsoleto' : ''}`, () => firstAccountLaunch(async ({ render, picker, reads, select, calls }) => {
    if (overlap) { useAppStore.getState().refresh(); render(); }
    reads.at(-1)!.resolve(new Response(null, { status: 503 })); await settle();
    expect(find(picker(), node => node.props.role === 'alert' && /Não foi possível/.test(renderWithIntl(node)))).toBeDefined();
    required(picker(), buttonNamed('Tentar novamente')).props.onClick();
    reads.at(-1)!.resolve(activeAndInactive()); await settle();
    if (overlap) { reads[0].resolve(Response.json([])); await settle(); }
    select();
    expect(reads).toHaveLength(overlap ? 3 : 2);
    expect(calls.filter(c => c.url.startsWith('/api/transactions?from='))).toHaveLength(reads.length + 1);
  }));
}

test('R9 conta já relida: aguardar o mês, recuperar seu 503 pelo seletor e liberar sem novo clique', () => firstAccountLaunch(async ({ picker, reads, select, render }) => {
  expectPickerPending(picker());
  reads[0].resolve(new Response(null, { status: 503 })); await settle();
  expect(find(picker(), node => node.props.role === 'alert' && /Não foi possível/.test(renderWithIntl(node)))).toBeDefined();
  const retry = required(picker(), buttonNamed('Tentar novamente')).props.onClick;
  retry(); retry(); await settle();
  expect(reads).toHaveLength(2);
  expectPickerPending(picker());
  useAppStore.getState().setShowValues(false);
  reads[1].resolve(Response.json([])); await settle();
  expect(find(render(), dialogTitleIs('Novo lançamento'))).toBeUndefined();
  useAppStore.getState().setShowValues(true);
  select();
}, 'month'));

test('R9 POST incerto exige conferência explícita, mesmo após recarga e reabertura do seletor', () => firstAccountLaunch(async ({ render, picker, reads, select }) => {
  expect(reads).toHaveLength(0);
  useAppStore.getState().refresh(); render();
  reads[0].resolve(activeAndInactive()); await settle();
  expect(find(picker(), node => node.props.children === 'Conta B')).toBeUndefined();
  expect(find(picker(), buttonNamed('Tentar novamente'))).toBeUndefined();
  required(picker(), buttonNamed('Conferir registro')).props.onClick();
  expectPickerPending(picker());
  reads[1].resolve(activeAndInactive()); await settle();
  select();
}, 'accounts', 503));

test('R9 Tentar novamente mantém foco no rodapé do seletor ao retirar o botão de recuperação', () => firstAccountLaunch(async ({ picker, reads, select }) => {
  reads[0].resolve(new Response(null, { status: 503 })); await settle();
  const dialog = picker();
  const focus: string[] = [];
  const cancel = required(dialog, buttonNamed('Cancelar'));
  if (cancel.props.ref) assignRef(cancel, { focus: () => focus.push('Cancelar') });
  required(dialog, buttonNamed('Tentar novamente')).props.onClick();
  expect(focus).toEqual(['Cancelar']);
  expectPickerPending(picker());
  reads[1].resolve(activeAndInactive()); await settle();
  select();
}));

const qaCards = ['a', 'b'].map((id) => ({
  id,
  name: `Cartão ${id.toUpperCase()}`,
  type: 'CREDIT',
  brand: 'VISA',
  lastFourDigits: id === 'a' ? '1111' : '2222',
  creditLimit: 1000,
  currentBalance: 100,
  closingDay: 1,
  dueDay: 10,
  color: '#8b5cf6',
  flag: '',
}));

async function exerciseCards(onRun: (testbed: {
  render: () => Element;
  calls: Call[];
  feedback: string[];
  answerWrite: (answer: () => Promise<Response>) => void;
  answerCards: (answer: () => Promise<Response>) => void;
  answerPurchases: (answer: (url: string) => Promise<Response>) => void;
  visit: () => void;
}) => Promise<void>, cards = qaCards, locale: CanonicalLocale = 'pt') {
  const react = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const dispatcher = react.H;
  const { fetch } = globalThis;
  const { success, error } = toast;
  const store = useAppStore.getState();
  const state: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: (readonly unknown[] | undefined)[] = [];
  const cleanups: Array<(() => void) | undefined> = [];
  const callbacks: { deps: readonly unknown[]; fn: unknown }[] = [];
  const calls: Call[] = [];
  const feedback: string[] = [];
  let write = () => Promise.resolve(new Response(null, { status: 204 }));
  let readCards = () => Promise.resolve(Response.json(cards));
  let entry: React.ContextType<typeof QuietEntryContext> = null;
  let readPurchases = (url: string) => Promise.resolve(Response.json([
    { id: `p-${url}`, merchant: `Compra ${url.split('=')[1]}`, totalAmount: 10, date: '2026-01-15', items: [] },
  ]));
  const sameDeps = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined) =>
    left && right && left.length === right.length && left.every((dep, i) => Object.is(dep, right[i]));
  function render() {
    let s = 0, r = 0, e = 0, c = 0;
    const afterRender: (() => void)[] = [];
    react.H = {
      useState(initial: unknown) {
        const i = s++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], (next: unknown) => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
      },
      useRef: (current: unknown) => (refs[r++] ??= { current }),
      useCallback(fn: unknown, deps: readonly unknown[]) {
        const i = c++;
        if (!sameDeps(callbacks[i]?.deps, deps)) callbacks[i] = { fn, deps };
        return callbacks[i].fn;
      },
      useMemo: (factory: () => unknown) => factory(),
      useContext: (ctx: React.Context<unknown>) => ctx === QuietEntryContext ? entry : ptUseContext(ctx, locale),
      useId: () => 'test-id',
      useDebugValue: () => {},
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
      useEffect(fn: () => void | (() => void), deps?: readonly unknown[]) {
        const i = e++;
        if (!sameDeps(effects[i], deps)) afterRender.push(() => {
          cleanups[i]?.();
          cleanups[i] = fn() || undefined;
        });
        effects[i] = deps;
      },
    };
    (react.H as { useLayoutEffect?: unknown }).useLayoutEffect = (react.H as { useEffect: unknown }).useEffect;
    try {
      const tree = CardsView();
      afterRender.forEach((fn) => fn());
      return tree as Element;
    } finally { react.H = dispatcher; }
  }
  try {
    useAppStore.setState({ currentView: 'cards', selectedCardId: null });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) } : {}) });
      if (url === '/api/cards' && ['POST', 'PUT', 'DELETE'].includes(method)) return write();
      if (method === 'GET') {
        if (url === '/api/cards') return readCards();
        if (url === '/api/purchases') return Response.json([]);
        if (url.startsWith('/api/purchases?cardId=')) return readPurchases(url);
      }
      throw new Error(`Chamada não prevista pela fixture de Cartões: ${method} ${url}`);
    }) as typeof fetch;
    toast.success = (text) => { feedback.push(`ok: ${text}`); return 'ok'; };
    toast.error = (text) => { feedback.push(`erro: ${text}`); return 'erro'; };
    render();
    await settle();
    await onRun({
      render,
      calls,
      feedback,
      answerWrite: (answer) => { write = answer; },
      answerCards: (answer) => { readCards = answer; },
      answerPurchases: (answer) => { readPurchases = answer; },
      visit: () => { entry = { ...accountVisit(), target: { view: 'cards' } }; },
    });
  } finally {
    cleanups.forEach(cleanup => cleanup?.());
    globalThis.fetch = fetch;
    toast.success = success;
    toast.error = error;
    useAppStore.setState(store, true);
  }
}

function cardEditTrigger(render: () => Element, name = 'Cartão A', position: 'lista' | 'detalhe' = 'lista', id = 'a') {
  const button = () => {
    const tree = render();
    if (position === 'detalhe') return find(tree, nameIs(`Editar cartão ${name}`));
    const row = find(tree, element => element.type === 'tr'
      && Boolean(find(element, control => control.props['data-card-detail'] === id)));
    return find(find(row, element => element.type === 'details'), nameIs(`Editar cartão ${name}`));
  };
  const body = {};
  const doc = { body, activeElement: body, querySelector: (_selector: string): object | null => null };
  let visible = true;
  let connected = true;
  let scrolls = 0;
  const node = {
    ownerDocument: doc,
    get isConnected() { return connected; },
    get disabled() { return Boolean(button()?.props.disabled); },
    getAttribute: (key: string) => button()?.props[key] == null ? null : String(button()?.props[key]),
    closest: (selector: string) => !visible && selector.includes('details') ? {} : null,
    getClientRects: () => visible ? [{}] : [],
    focus() { if (this.isConnected && !this.disabled && visible) doc.activeElement = this; },
    scrollIntoView() { scrolls++; },
  };
  const capture = () => {
    const handler = button()?.props.onClick;
    if (!handler) throw new Error(`Editar de ${name} (${position}) ausente`);
    return (detail = 1) => handler({ currentTarget: node, detail });
  };
  return { node, doc, capture, scrolls: () => scrolls, activate: (detail = 1) => capture()(detail), rename: (value: string) => { name = value; },
    disconnect: () => { connected = false; }, hide: () => { visible = false; } };
}

function cardEditDialog(render: () => Element) {
  const editor = () => required(render(), element => element.type === CardEditor && element.props.open);
  const dialog = () => required(render(), dialogTitleIs('Editar Cartão'));
  return { editor, dialog, fill: (name: string) => editor().props.onFieldChange('name', name),
    submit: () => required(dialog(), buttonNamed('Atualizar')).props.onClick(),
    cancel: () => required(dialog(), buttonNamed('Cancelar')).props.onClick() };
}

for (const position of ['lista', 'detalhe'] as const) {
  for (const read of ['natural', 'retido', 'erro'] as const) {
    test(`AC-CARD-EDIT ${position}: mesmo Editar focado ao fechar e após GET ${read}`, () =>
      exerciseCards(async ({ render, calls, answerCards, answerWrite }) => {
        if (position === 'detalhe') {
          required(render(), nameIs('Abrir cartão Cartão A')).props.onClick();
          await settle();
        }
        const source = cardEditTrigger(render, 'Cartão A', position);
        const otherName = 'Cartão A renomeado';
        const renamed = [{ ...qaCards[0], name: otherName }, qaCards[1]];
        const editor = cardEditDialog(render);
        const start = calls.length;
        source.activate();
        const cancelRestore = editor.editor().props.onCloseAutoFocus;
        editor.cancel();
        cancelRestore(new Event('close'));
        expect(source.doc.activeElement === source.node).toBe(true);
        expect(calls.slice(start)).toEqual([]);

        const activation = source.capture();
        activation();
        source.doc.activeElement = source.doc.body;
        if (read !== 'natural') {
          editor.fill('Nome recusado');
          answerWrite(async () => new Response(null, { status: 422 }));
          await editor.submit();
          expect(editor.editor().props.form).toMatchObject({ name: 'Nome recusado', currentBalance: '100', lastFourDigits: '1111' });
          expect(calls.slice(start)).toEqual([{ url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Nome recusado' } }]);
        }
        editor.fill(otherName);
        const pendingRead = heldResponse();
        answerCards(() => read === 'natural' ? Promise.resolve(Response.json(renamed)) : pendingRead.promise);
        answerWrite(async () => new Response(null, { status: 200 }));
        const restore = editor.editor().props.onCloseAutoFocus;
        const saving = editor.submit();
        await settle();
        if (read === 'natural') source.rename(otherName);
        expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
        restore(new Event('close'));
        const focusAtClose = source.doc.activeElement === source.node ? 'Editar' : 'body';
        expect(focusAtClose).toBe('Editar');
        if (read !== 'natural') {
          expect(source.node.getAttribute('aria-disabled')).toBe('true');
          expect(source.node.disabled).toBe(false);
          for (const detail of [0, 0, 1]) source.activate(detail);
          activation();
          expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
          pendingRead.resolve(read === 'erro' ? new Response(null, { status: 503 }) : Response.json(renamed));
          await saving;
          await settle();
          if (read === 'erro') {
            expect(source.node.getAttribute('aria-disabled')).toBe('true');
            expect(source.doc.activeElement === source.node).toBe(true);
            const recover = required(render(), buttonNamed('Atualizar lista')).props.onClick;
            answerCards(async () => Response.json(renamed));
            await recover();
            await settle();
          }
          source.rename(otherName);
        }
        expect(source.node.isConnected).toBe(true);
        expect(source.node.getClientRects()).toHaveLength(1);
        expect(source.doc.activeElement === source.node).toBe(true);
        expect(source.node.disabled).toBe(false);
        expect(source.node.getAttribute('aria-disabled')).not.toBe('true');
        activation();
        expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
        source.activate(0);
        expect(editor.editor().props.form).toMatchObject({ name: otherName, currentBalance: '100', lastFourDigits: '1111' });
        editor.cancel();
        expect(calls.slice(start)).toEqual([
          ...(read === 'natural' ? [] : [{ url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Nome recusado' } }]),
          { url: '/api/cards', method: 'PUT', body: { id: 'a', name: otherName } },
          { url: '/api/cards', method: 'GET' },
          ...(read === 'erro' ? [{ url: '/api/cards', method: 'GET' }] : []),
        ]);
      }));
  }
}

for (const next of ['A', 'B'] as const) {
  test(`AC-LOCAL-INTENT A→${next}: callbacks anteriores não editam, fecham nem gravam o rascunho novo`, () =>
    exerciseCards(async ({ render, calls }) => {
      const original = cardEditTrigger(render);
      const editor = cardEditDialog(render);
      original.activate();
      const previous = editor.editor().props;
      previous.onOpenChange(false);
      render();
      const newer = cardEditTrigger(render, `Cartão ${next}`, 'lista', next.toLowerCase());
      newer.activate();
      editor.fill('Rascunho vigente');
      const current = editor.editor().props;
      previous.onFieldChange('name', 'Nome antigo');
      previous.onFieldChange('currentBalance', '999');
      previous.onOpenChange(false);
      previous.onCloseAutoFocus(new Event('close'));
      await previous.onSubmit();
      expect(editor.editor().props.form).toMatchObject({ name: 'Rascunho vigente', currentBalance: '100' });
      expect(original.doc.activeElement === original.doc.body).toBe(true);
      await current.onSubmit();
      render();
      previous.onCloseAutoFocus(new Event('close'));
      current.onCloseAutoFocus(new Event('close'));
      expect(newer.doc.activeElement === newer.node).toBe(true);
      expect(writes(calls)).toEqual([{ url: '/api/cards', method: 'PUT', body: { id: next.toLowerCase(), name: 'Rascunho vigente' } }]);
    }));
}

for (const change of ['foco novo', 'modal', 'visita', 'saída', 'máscara', 'painel', 'escolha', 'desconectado', 'Mais ações fechado'] as const) {
  test(`AC-LOCAL-INTENT: autofoco antigo não atravessa ${change}`, () =>
    exerciseCards(async ({ render, answerCards, calls, visit }) => {
      const source = cardEditTrigger(render);
      const editor = cardEditDialog(render);
      source.activate();
      editor.fill('Nome confirmado');
      const restore = editor.editor().props.onCloseAutoFocus;
      const oldClick = source.capture();
      const pendingRead = heldResponse();
      answerCards(() => pendingRead.promise);
      const saving = editor.submit();
      await settle();
      if (change === 'foco novo') source.doc.activeElement = {};
      if (change === 'modal') source.doc.querySelector = () => ({});
      if (change === 'visita') visit();
      if (change === 'saída') useAppStore.getState().setCurrentView('dashboard');
      if (change === 'máscara') {
        useAppStore.getState().setShowValues(false);
        expect(find(render(), element => element.type === CardEditor)).toBeUndefined();
        useAppStore.getState().setShowValues(true);
      }
      if (change === 'painel') required(render(), nameIs('Abrir cartão Cartão A')).props.onClick();
      if (change === 'escolha') useAppStore.getState().navigateTo({ view: 'cards', id: 'b' });
      if (change === 'desconectado') source.disconnect();
      if (change === 'Mais ações fechado') source.hide();
      const chosen = source.doc.activeElement;
      render();
      restore(new Event('close'));
      pendingRead.resolve(Response.json(qaCards));
      await saving;
      await settle();
      render();
      restore(new Event('close'));
      if (change !== 'foco novo' && change !== 'modal') oldClick();
      expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
      expect(source.doc.activeElement === chosen).toBe(true);
      expect(writes(calls)).toEqual([{ url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Nome confirmado' } }]);
    }));
}

test('AC-LOCAL-INTENT: mascarar durante a escrita retira o editor e não ressuscita o rascunho', () =>
  exerciseCards(async ({ render, calls, answerWrite }) => {
    const source = cardEditTrigger(render);
    const editor = cardEditDialog(render);
    source.activate();
    editor.fill('Rascunho privado');
    const pendingWrite = heldResponse();
    answerWrite(() => pendingWrite.promise);
    const saving = editor.submit();
    useAppStore.getState().setShowValues(false);
    expect(find(render(), element => element.type === CardEditor)).toBeUndefined();
    useAppStore.getState().setShowValues(true);
    expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
    pendingWrite.resolve(new Response(null, { status: 422 }));
    await saving;
    source.activate();
    expect(editor.editor().props.form.name).toBe('Cartão A');
    expect(writes(calls)).toEqual([{ url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Rascunho privado' } }]);
  }));

test('AC-LOCAL-INTENT: PUT incerto mantém rascunho e Cancelar não faz conferência implícita', () =>
  exerciseCards(async ({ render, calls, answerWrite }) => {
    const source = cardEditTrigger(render);
    const editor = cardEditDialog(render);
    const start = calls.length;
    source.activate();
    editor.fill('Envio incerto');
    answerWrite(async () => new Response(null, { status: 503 }));
    await editor.submit();
    const rejected = editor.editor().props;
    expect(rejected.form.name).toBe('Envio incerto');
    expect(rejected.blocked).toBe(true);
    await rejected.onSubmit();
    editor.cancel();
    render();
    rejected.onCloseAutoFocus(new Event('close'));
    expect(source.doc.activeElement === source.node).toBe(true);
    source.activate();
    expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();
    const sending = { url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Envio incerto' } };
    expect(calls.slice(start)).toEqual([sending]);
    await required(render(), buttonNamed('Conferir registro')).props.onClick();
    expect(calls.slice(start)).toEqual([sending, { url: '/api/cards', method: 'GET' }]);
    source.activate();
    expect(editor.editor().props.form.name).toBe('Cartão A');
    editor.cancel();
    expect(writes(calls)).toEqual([sending]);
  }));

for (const leaveOrigin of [false, true]) {
  test(`AC-CARD-EDIT: GET reordenado ${leaveOrigin ? 'preserva a escolha de foco posterior' : 'mantém visível o Editar focado'}`, () =>
    exerciseCards(async ({ render, answerCards, calls }) => {
      const source = cardEditTrigger(render);
      const editor = cardEditDialog(render);
      source.activate();
      editor.fill('Último cartão');
      const restore = editor.editor().props.onCloseAutoFocus;
      const read = heldResponse();
      answerCards(() => read.promise);
      const saving = editor.submit();
      await settle();
      render();
      restore(new Event('close'));
      expect(source.doc.activeElement === source.node).toBe(true);
      const scrolledAtClose = source.scrolls();
      if (leaveOrigin) source.doc.activeElement = {};
      const chosen = source.doc.activeElement;
      read.resolve(Response.json([qaCards[1], { ...qaCards[0], name: 'Último cartão' }]));
      await saving;
      render();
      expect(source.doc.activeElement === chosen).toBe(true);
      expect(source.scrolls() > scrolledAtClose).toBe(!leaveOrigin);
      expect(writes(calls)).toEqual([{ url: '/api/cards', method: 'PUT', body: { id: 'a', name: 'Último cartão' } }]);
    }));
}

test('AC-LOCAL-INTENT: recarga posterior não reposiciona o Editar de uma gravação já estabilizada', () =>
  exerciseCards(async ({ render }) => {
    const source = cardEditTrigger(render);
    const editor = cardEditDialog(render);
    source.activate();
    editor.fill('Nome confirmado');
    const restore = editor.editor().props.onCloseAutoFocus;
    await editor.submit();
    render();
    restore(new Event('close'));
    const previousScrolls = source.scrolls();
    useAppStore.getState().refresh();
    render();
    await settle();
    render();
    expect(source.doc.activeElement === source.node).toBe(true);
    expect(source.scrolls()).toBe(previousScrolls);
  }));

test('Contas e Cartões usam useKeyedMutationLock compartilhado sem duplicar usePendingMutations', async () => {
  for (const file of ['accounts-view.tsx', 'cards-view.tsx']) {
    const source = await Bun.file(new URL(file, import.meta.url)).text();
    expect(source).toContain("from '@/hooks/use-keyed-mutation-lock'");
    expect(source).toContain('useKeyedMutationLock()');
    expect(source).not.toContain('usePendingMutations');
  }
});

test('Contas CRUD e exclusão de transação: trava síncrona, chaves distintas, liberação em erro e guarda de abertura', async () => {
  await exerciseAccounts(async ({ render, calls, feedback, answerWrite }) => {
    const openCreate = () => required(render(), buttonNamed('Nova conta')).props.onClick({ currentTarget: null });
    const createDialog = () => required(render(), dialogTitleIs('Nova Conta'));

    // Duas ativações síncronas antes de re-renderizar disparam apenas 1 POST e refletem pending.
    openCreate();
    required(createDialog(), byId('account-name')).props.onChange({ target: { value: 'Conta Nova' } });
    const heldCreate = heldResponse();
    answerWrite(() => heldCreate.promise);
    const submitCreate = required(createDialog(), buttonNamed('Criar')).props.onClick;
    submitCreate();
    submitCreate();
    expect(writes(calls)).toHaveLength(1);
    expect(required(createDialog(), buttonNamed('Criar')).props['aria-disabled']).toBe(true);
    heldCreate.resolve(new Response(null, { status: 400 }));
    await settle();
    expect(feedback.at(-1)).toBe('erro: Erro ao criar conta');
    expect(required(createDialog(), buttonNamed('Criar')).props['aria-disabled']).toBe(false);

    // Após erro no finally, novo envio funciona e fecha somente a abertura vigente.
    answerWrite(async () => new Response(null, { status: 204 }));
    required(createDialog(), buttonNamed('Criar')).props.onClick();
    await settle();
    expect(find(render(), dialogTitleIs('Nova Conta'))).toBeUndefined();
    expect(feedback.at(-1)).toBe('ok: Conta criada!');

    // Chaves distintas de edição/exclusão progridem independentemente e resposta antiga não fecha abertura B.
    const editA = heldResponse();
    const editB = heldResponse();
    required(render(), nameIs('Editar conta Conta A')).props.onClick({ currentTarget: null });
    let editDialog = required(render(), dialogTitleIs('Editar Conta'));
    required(editDialog, byId('account-name')).props.onChange({ target: { value: 'Conta A Editada' } });
    answerWrite(() => editA.promise);
    required(editDialog, buttonNamed('Atualizar')).props.onClick();
    required(editDialog, buttonNamed('Cancelar')).props.onClick();

    required(render(), nameIs('Editar conta Conta B')).props.onClick({ currentTarget: null });
    editDialog = required(render(), dialogTitleIs('Editar Conta'));
    required(editDialog, byId('account-name')).props.onChange({ target: { value: 'Conta B Editada' } });
    answerWrite(() => editB.promise);
    required(editDialog, buttonNamed('Atualizar')).props.onClick();
    expect(writes(calls)).toHaveLength(4);

    editA.resolve(new Response(null, { status: 204 }));
    await settle();
    expect(required(render(), dialogTitleIs('Editar Conta'))).toBeDefined();
    expect(required(required(render(), dialogTitleIs('Editar Conta')), byId('account-name')).props.value).toBe('Conta B Editada');
    editB.resolve(new Response(null, { status: 204 }));
    await settle();
    expect(find(render(), dialogTitleIs('Editar Conta'))).toBeUndefined();

    // Exclusão de conta: duas ativações síncronas antes do render + liberação no erro + exclusão de transação.
    const delHeld = heldResponse();
    required(render(), nameIs('Excluir conta Conta A')).props.onClick({ currentTarget: null });
    const delDialog = () => required(render(), dialogTitleIs('Excluir conta?'));
    answerWrite(() => delHeld.promise);
    const confirmDelete = required(delDialog(), buttonNamed('Excluir')).props.onClick;
    confirmDelete({ preventDefault() {} });
    confirmDelete({ preventDefault() {} });
    expect(writes(calls)).toHaveLength(5);
    expect(required(delDialog(), buttonNamed('Excluir')).props['aria-disabled']).toBe(true);
    delHeld.resolve(Response.json({ error: 'Bloqueio sintético' }, { status: 409 }));
    await settle();
    expect(feedback.at(-1)).toBe('erro: Bloqueio sintético');
    expect(required(delDialog(), buttonNamed('Excluir')).props['aria-disabled']).toBe(false);
    delDialog().props.onOpenChange(false);

    // Transferência: duas ativações síncronas antes do render -> 1 envio; erro libera em finally.
    required(render(), buttonNamed('Transferir')).props.onClick({ currentTarget: null });
    const transferDialog = () => required(render(), dialogTitleIs('Transferir entre Contas'));
    const transferSelect = (selectId: string) =>
      find(transferDialog(), (node) => node.props.onValueChange && !!find(node.props.children, byId(selectId)))!;
    transferSelect('transfer-from').props.onValueChange('a');
    transferSelect('transfer-to').props.onValueChange('b');
    required(transferDialog(), byId('transfer-amount')).props.onChange({ target: { value: '5' } });
    const transferHeld = heldResponse();
    answerWrite(() => transferHeld.promise);
    const submitTransfer = required(transferDialog(), buttonNamed('Transferir')).props.onClick;
    submitTransfer();
    submitTransfer();
    expect(writes(calls)).toHaveLength(6);
    expect(required(transferDialog(), buttonNamed('Transferir')).props['aria-disabled']).toBe(true);
    transferHeld.resolve(Response.json({ error: 'Saldo insuficiente' }, { status: 400 }));
    await settle();
    expect(feedback.at(-1)).toBe('erro: Saldo insuficiente');
    expect(required(transferDialog(), buttonNamed('Transferir')).props['aria-disabled']).toBe(false);
    required(transferDialog(), buttonNamed('Cancelar')).props.onClick();

    await openDetail(render);
    const txDelHeld = heldResponse();
    required(render(), nameIs('Excluir transação Transação sintética')).props.onClick({ currentTarget: null });
    const txDelDialog = () => required(render(), dialogTitleIs('Excluir transação?'));
    answerWrite(() => txDelHeld.promise);
    const confirmTxDelete = required(txDelDialog(), buttonNamed('Excluir')).props.onClick;
    confirmTxDelete({ preventDefault() {} });
    confirmTxDelete({ preventDefault() {} });
    expect(writes(calls)).toHaveLength(7);
    expect(required(txDelDialog(), buttonNamed('Excluir')).props['aria-disabled']).toBe(true);
    txDelHeld.resolve(new Response(null, { status: 204 }));
    await settle();
    expect(find(render(), dialogTitleIs('Excluir transação?'))).toBeUndefined();
    expect(feedback.at(-1)).toBe('ok: Transação excluída!');
  });
});

for (const reason of ['rede', '503'] as const) test(`Cartões: ${reason} na exclusão exige conferência sem reenvio`, async () => {
  await exerciseCards(async ({ render, calls, answerWrite }) => {
    required(render(), nameIs('Excluir cartão Cartão A')).props.onClick({ currentTarget: null });
    answerWrite(async () => {
      if (reason === 'rede') throw Error('Rede');
      return new Response(null, { status: 503 });
    });
    const dialog = () => required(render(), dialogTitleIs('Excluir cartão?'));
    const confirm = () => required(dialog(), buttonNamed('Excluir'));
    confirm().props.onClick({ preventDefault() {} }); await settle();
    expect(confirm().props.disabled).toBe(true);
    confirm().props.onClick({ preventDefault() {} }); await settle();
    const before = calls.length;
    await required(dialog(), buttonNamed('Conferir registro')).props.onClick();
    expect(calls.slice(before)).toEqual([{ url: '/api/cards', method: 'GET' }]);
    expect(writes(calls)).toHaveLength(1);
  });
});

test('Cartões: trava síncrona em POST/PUT/DELETE, chaves distintas, liberação em erro e isolamento de compras', async () => {
  await exerciseCards(async ({ render, calls, feedback, answerWrite, answerPurchases }) => {
    // POST: duas ativações síncronas antes do render -> 1 envio; erro libera e permite retry.
    required(render(), buttonNamed('Novo cartão')).props.onClick({ currentTarget: null });
    const createDialog = () => required(render(), dialogTitleIs('Novo Cartão'));
    required(createDialog(), byId('card-name')).props.onChange({ target: { value: 'Cartão Novo' } });
    required(createDialog(), byId('card-digits')).props.onChange({ target: { value: '1234' } });
    const heldCreate = heldResponse();
    answerWrite(() => heldCreate.promise);
    const submitCreate = required(createDialog(), buttonNamed('Adicionar')).props.onClick;
    submitCreate();
    submitCreate();
    expect(writes(calls)).toHaveLength(1);
    expect(required(createDialog(), buttonNamed('Adicionar')).props['aria-disabled']).toBe(true);
    heldCreate.resolve(new Response(null, { status: 422 }));
    await settle();
    expect(feedback.at(-1)).toBe('erro: Erro ao salvar cartão');
    expect(required(createDialog(), buttonNamed('Adicionar')).props['aria-disabled']).toBe(false);

    answerWrite(async () => new Response(null, { status: 204 }));
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    await settle();
    expect(find(render(), dialogTitleIs('Novo Cartão'))).toBeUndefined();
    expect(feedback.at(-1)).toBe('ok: Cartão adicionado!');

    // PUT: chaves distintas edit:a e edit:b progridem em paralelo; resposta de A não fecha B.
    const editA = heldResponse();
    const editB = heldResponse();
    required(render(), nameIs('Editar cartão Cartão A')).props.onClick({ currentTarget: null });
    let editDialog = required(render(), dialogTitleIs('Editar Cartão'));
    required(editDialog, byId('card-name')).props.onChange({ target: { value: 'Cartão A Editado' } });
    answerWrite(() => editA.promise);
    required(editDialog, buttonNamed('Atualizar')).props.onClick();
    required(editDialog, buttonNamed('Cancelar')).props.onClick();

    required(render(), nameIs('Editar cartão Cartão B')).props.onClick({ currentTarget: null });
    editDialog = required(render(), dialogTitleIs('Editar Cartão'));
    required(editDialog, byId('card-name')).props.onChange({ target: { value: 'Cartão B Editado' } });
    answerWrite(() => editB.promise);
    required(editDialog, buttonNamed('Atualizar')).props.onClick();
    expect(writes(calls)).toHaveLength(4);

    editA.resolve(new Response(null, { status: 204 }));
    await settle();
    expect(required(render(), dialogTitleIs('Editar Cartão'))).toBeDefined();
    expect(required(required(render(), dialogTitleIs('Editar Cartão')), byId('card-name')).props.value).toBe('Cartão B Editado');
    editB.resolve(new Response(null, { status: 204 }));
    await settle();
    expect(find(render(), dialogTitleIs('Editar Cartão'))).toBeUndefined();

    // DELETE: clique duplo síncrono dispara 1 chamada, rejeição libera no finally e reabertura funciona.
    const delHeld = heldResponse();
    required(render(), nameIs('Excluir cartão Cartão A')).props.onClick({ currentTarget: null });
    const delDialog = () => required(render(), dialogTitleIs('Excluir cartão?'));
    answerWrite(() => delHeld.promise);
    const confirmDelete = required(delDialog(), buttonNamed('Excluir')).props.onClick;
    confirmDelete({ preventDefault() {} });
    confirmDelete({ preventDefault() {} });
    expect(writes(calls)).toHaveLength(5);
    expect(required(delDialog(), buttonNamed('Excluir')).props['aria-disabled']).toBe(true);
    delHeld.resolve(new Response(null, { status: 400 }));
    await settle();
    expect(feedback.at(-1)).toBe('erro: Erro ao excluir cartão');
    expect(required(delDialog(), buttonNamed('Excluir')).props['aria-disabled']).toBe(false);

    answerWrite(async () => new Response(null, { status: 204 }));
    required(delDialog(), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(find(render(), dialogTitleIs('Excluir cartão?'))).toBeUndefined();
    expect(feedback.at(-1)).toBe('ok: Cartão excluído!');

    // Compras de outro cartão não vazam quando a resposta chega atrasada.
    const purA = heldResponse();
    const purB = heldResponse();
    answerPurchases((url) => (url.endsWith('=a') ? purA.promise : purB.promise));
    required(render(), nameIs('Abrir cartão Cartão A')).props.onClick();
    required(render(), (node) => node.props.onClick && React.Children.toArray(node.props.children).includes('Voltar para cartões')).props.onClick();
    required(render(), nameIs('Abrir cartão Cartão B')).props.onClick();
    purB.resolve(Response.json([{ id: 'pb', merchant: 'Compra B Vigente', totalAmount: 25, date: '2026-01-15', items: [] }]));
    await settle();
    purA.resolve(Response.json([{ id: 'pa', merchant: 'Compra A Atrasada', totalAmount: 99, date: '2026-01-15', items: [] }]));
    await settle();
    expect(find(render(), (node) => node.props.children === 'Compra B Vigente')).toBeDefined();
    expect(find(render(), (node) => node.props.children === 'Compra A Atrasada')).toBeUndefined();
  });
});

test('Contas e Cartões adotam FinanceMetric e FinanceRow com variantes, semântica, ações e máscara', async () => {
  const accountsSrc = await Bun.file(new URL('accounts-view.tsx', import.meta.url)).text();
  const cardsSrc = await Bun.file(new URL('cards-view.tsx', import.meta.url)).text();
  expect(accountsSrc).toContain("from '@/components/shared/finance-metric'");
  expect(accountsSrc).toContain("from '@/components/shared/finance-row'");
  expect(accountsSrc).not.toContain('function AccountMetric');
  expect(cardsSrc).toContain("from '@/components/shared/finance-metric'");
  expect(cardsSrc).not.toContain('function CardMetric');

  const metricHtml = renderToStaticMarkup(
    <dl>
      <FinanceMetric variant="strip" label="Saldo em contas" value="R$ 1.500,00" />
      <FinanceMetric variant="cell" label="Limite" value="R$ 3.000,00" />
      <FinanceMetric variant="compact" label="Disponível" value="R$ 1.200,00" showValues={false} ariaLabel="Disponível R$ 1.200,00" />
    </dl>,
  );
  expect(metricHtml).toContain('<dt');
  expect(metricHtml).toContain('<dd');
  expect(metricHtml).toContain('Saldo em contas');
  expect(metricHtml).toContain('R$ 1.500,00');
  expect(metricHtml).toContain('R$ 3.000,00');
  expect(metricHtml).toContain('R$ ••••••');
  expect(metricHtml).not.toMatch(/1\.?200/);

  const rowHtml = renderToStaticMarkup(
    <ul>
      <FinanceRow
        variant="default"
        tone="positive"
        description="Depósito"
        metadata="Receita · 03/02/2026 · Salário"
        amount={2500}
        actions={<button type="button" aria-label="Editar transação Depósito">Editar</button>}
      />
    </ul>,
  );
  expect(rowHtml).toMatch(/^<ul><li\b/);
  expect(rowHtml).toContain('Depósito');
  expect(rowHtml).toContain('Receita · 03/02/2026 · Salário');
  expect(rowHtml).toContain('+R$');
  expect(rowHtml).toContain('--ds-accent-positive');
  expect(rowHtml).toContain('aria-label="Editar transação Depósito"');

  await exerciseAccounts(async ({ render }) => {
    await openDetail(render);
    const tree = render();
    const row = find(tree, (node) => node.type === FinanceRow);
    expect(row).toBeDefined();
    expect(required(tree, nameIs('Editar transação Transação sintética'))).toBeDefined();
    expect(required(tree, nameIs('Excluir transação Transação sintética'))).toBeDefined();
  });
});

test('CardEditor adota FinanceFormDialogShell, alterna variantes criar/editar e oculta crédito no débito', () => {
  const onOpenChange = () => {};
  const onCloseAutoFocus = () => {};
  const onSubmit = async () => {};
  const changes: [string, string][] = [];
  const baseForm = {
    name: 'Cartão Teste',
    type: 'CREDIT',
    brand: 'VISA',
    lastFourDigits: '4321',
    creditLimit: '2500',
    closingDay: '5',
    dueDay: '15',
    color: '#8b5cf6',
    flag: 'Banco X',
  };

  const createTree = withPtIntlDispatcher(() =>
    CardEditor({
      mode: 'create',
      open: true,
      pending: false,
      form: baseForm,
      onFieldChange: (field, value) => changes.push([field, value]),
      onOpenChange,
      onCloseAutoFocus,
      onSubmit,
    }),
  );
  expect(createTree.type).toBe(FinanceFormDialogShell);
  expect(createTree.props.title).toBe('Novo Cartão');
  expect(find(createTree, byId('card-limit'))).toBeDefined();
  expect(find(createTree, buttonNamed('Adicionar'))?.props['aria-disabled']).toBe(false);

  const editDebitTree = withPtIntlDispatcher(() =>
    CardEditor({
      mode: 'edit',
      open: true,
      pending: true,
      form: { ...baseForm, type: 'DEBIT' },
      onFieldChange: (field, value) => changes.push([field, value]),
      onOpenChange,
      onCloseAutoFocus,
      onSubmit,
    }),
  );
  expect(editDebitTree.type).toBe(FinanceFormDialogShell);
  expect(editDebitTree.props.title).toBe('Editar Cartão');
  expect(find(editDebitTree, byId('card-limit'))).toBeUndefined();
  expect(find(editDebitTree, buttonNamed('Atualizar'))?.props['aria-disabled']).toBe(true);
  required(editDebitTree, byId('card-name')).props.onChange({ target: { value: 'Novo Nome' } });
  expect(changes).toEqual([['name', 'Novo Nome']]);
});

test('Cartões adota QueryPanel e FinanceConfirmationDialogShell, e isola falha/carregamento ao trocar de cartão em voo', async () => {
  const cardsSrc = await Bun.file(new URL('cards-view.tsx', import.meta.url)).text();
  expect(cardsSrc).toContain("from '@/components/shared/query-panel'");
  expect(cardsSrc).toContain("from '@/components/shared/finance-dialog-shell'");
  expect(cardsSrc).toContain("from './card-editor'");

  await exerciseCards(async ({ render, answerPurchases }) => {
    const purA = heldResponse();
    const purB = heldResponse();
    answerPurchases((url) => (url.endsWith('=a') ? purA.promise : purB.promise));

    required(render(), nameIs('Abrir cartão Cartão A')).props.onClick();
    let tree = render();
    expect(find(tree, (node) => node.type === QueryPanel && node.props.status === 'loading')).toBeDefined();
    expect(required(tree, (node) => node.props.role === 'status' && node.props.children === 'Carregando compras do cartão…')).toBeDefined();

    // Troca para Cartão B enquanto Cartão A ainda carrega.
    required(tree, (node) => node.props.onClick && React.Children.toArray(node.props.children).includes('Voltar para cartões')).props.onClick();
    required(render(), nameIs('Abrir cartão Cartão B')).props.onClick();
    tree = render();
    expect(find(tree, (node) => node.type === QueryPanel && node.props.status === 'loading')).toBeDefined();

    // Erro tardio de Cartão A (503/rejeição) não encerra o loading nem exibe erro em Cartão B.
    purA.reject(new Error('Falha tardia de A'));
    await settle();
    tree = render();
    expect(find(tree, (node) => node.type === QueryPanel && node.props.status === 'loading')).toBeDefined();
    expect(find(tree, (node) => node.props.role === 'alert')).toBeUndefined();

    // Erro no cartão vigente B exibe estado de erro e permite retry só de leitura.
    purB.resolve(new Response(null, { status: 503 }));
    await settle();
    tree = render();
    expect(find(tree, (node) => node.type === QueryPanel && node.props.status === 'error')).toBeDefined();
    answerPurchases(async () => Response.json([{ id: 'pb-ok', merchant: 'Compra B Retry', totalAmount: 30, date: '2026-01-15', items: [] }]));
    required(tree, buttonNamed('Tentar novamente')).props.onClick();
    await settle();
    expect(find(render(), (node) => node.props.children === 'Compra B Retry')).toBeDefined();
  });
});

test('AccountPicker preserva showCloseButton={false}, estados loading/erro/vazio/lista e seleção sem gravar', () => {
  let selectedId = '';
  let retried = 0;
  let created = 0;
  let closed = 0;
  const onCloseAutoFocus = () => {};

  const listPicker = withPtIntlDispatcher(() =>
    AccountPicker({
      open: true,
      loading: false,
      loadFailed: false,
      accounts: qaAccounts,
      onRetry: () => { retried++; },
      onCreateAccount: () => { created++; },
      onSelectAccount: (acc) => { selectedId = acc.id; },
      onClose: () => { closed++; },
      onCloseAutoFocus,
    }),
  );
  expect(listPicker.type).toBe(FinanceFormDialogShell);
  const content = find(listPicker, (e) => e.type === DialogContent);
  expect(content?.props.showCloseButton).toBe(false);
  expect(content?.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  required(listPicker, (e) => e.props.onClick && !!find(e.props.children, (c) => c.props.children === 'Conta B')).props.onClick();
  expect(selectedId).toBe('b');

  const errorPicker = withPtIntlDispatcher(() =>
    AccountPicker({
      open: true,
      loading: false,
      loadFailed: true,
      accounts: [],
      onRetry: () => { retried++; },
      onCreateAccount: () => { created++; },
      onSelectAccount: () => {},
      onClose: () => { closed++; },
      onCloseAutoFocus,
    }),
  );
  required(errorPicker, buttonNamed('Tentar novamente')).props.onClick();
  expect(retried).toBe(1);

  const emptyPicker = withPtIntlDispatcher(() =>
    AccountPicker({
      open: true,
      loading: false,
      loadFailed: false,
      accounts: [],
      onRetry: () => {},
      onCreateAccount: () => { created++; },
      onSelectAccount: () => {},
      onClose: () => {},
      onCloseAutoFocus,
    }),
  );
  required(emptyPicker, buttonNamed('Cadastrar conta')).props.onClick();
  expect(created).toBe(1);

  listPicker.props.onOpenChange(false);
  expect(closed).toBe(1);
});

test('AC-STATEMENT: projeção local mostra os dois saldos e associa insuficiência ao valor', () => {
  const dialog = (amount: string) => withPtIntlDispatcher(() => AccountTransferDialog({
    open: true, pending: false, accounts: qaAccounts.map((acc, i) => ({ ...acc, balance: i ? 12500 : 4500 })),
    form: { fromAccountId: 'a', toAccountId: 'b', amount, date: '2026-02-01', description: '' },
    onFieldChange() {}, onOpenChange() {}, onCloseAutoFocus() {}, async onSubmit() {},
  }));
  const html = renderWithIntl(<>{dialog('500,00').props.children}</>, 'pt');
  for (const value of ['4.500,00', '12.500,00', '4.000,00', '13.000,00']) expect(html).toContain(value);
  expect(html).toContain('saldo conjunto');
  const invalid = dialog('4.500,01');
  const input = required(invalid, byId('transfer-amount'));
  expect(input.props['aria-invalid']).toBe(true);
  expect(required(invalid, byId(input.props['aria-describedby'])).props.children).toMatch(/insuficiente/i);
});

test('AccountTransferDialog adota FinanceFormDialogShell, filtra origem/destino opostos e preserva pendência', () => {
  const onOpenChange = () => {};
  const onCloseAutoFocus = () => {};
  const onSubmit = async () => {};
  const changes: [string, string][] = [];
  const element = withPtIntlDispatcher(() =>
    AccountTransferDialog({
      open: true,
      pending: true,
      form: {
        fromAccountId: 'a',
        toAccountId: '',
        amount: '50',
        date: '2026-05-01',
        description: 'Reserva',
      },
      accounts: qaAccounts,
      onFieldChange: (field, value) => changes.push([field, value]),
      onOpenChange,
      onCloseAutoFocus,
      onSubmit,
    }),
  );

  expect(element.type).toBe(FinanceFormDialogShell);
  expect(element.props.onOpenChange).toBe(onOpenChange);
  expect(element.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  const submitBtn = find(element, buttonNamed('Transferir'));
  expect(submitBtn?.props['aria-disabled']).toBe(true);
  expect(submitBtn?.props.disabled).toBe(true); // toAccountId vazio desabilita envio
  const toSelect = find(element, (node) => node.props.onValueChange && !!find(node.props.children, byId('transfer-to')))!;
  expect(find(toSelect, (node) => node.props.value === 'a')).toBeUndefined();
  expect(find(toSelect, (node) => node.props.value === 'b')).toBeDefined();
  toSelect.props.onValueChange('b');
  expect(changes).toEqual([['toAccountId', 'b']]);
});

function assignRef(element: Element, value: unknown) {
  const ref = (element.props.ref ?? (element as unknown as { ref?: { current: unknown } }).ref) as { current: unknown } | undefined;
  if (!ref) throw new Error('Ref esperada no controle sobrevivente');
  ref.current = value;
}

const accountVisit = (): QuietEntry => ({ target: { view: 'accounts' }, top: 0, filters: new Map() });
const transferFields = { fromAccountId: 'a', toAccountId: 'b', amount: '4,25', date: '2026-04-13', description: 'Reserva privada' };
function transferEditor(render: () => Element) {
  const dialog = () => required(render(), node => node.type === AccountTransferDialog && node.props.open).props;
  return {
    dialog,
    fill() {
      for (const [field, value] of Object.entries(transferFields)) dialog().onFieldChange(field, value);
    },
    cancel() { required(required(render(), dialogTitleIs('Transferir entre Contas')), buttonNamed('Cancelar')).props.onClick(); },
  };
}

// Reflete os atributos de cada render no MESMO nó: o botão nativo disabled não aceita foco.
// A ativação por teclado e a desmontagem real do portal são cobertas no navegador.
function accountFocus(render: () => Element, name: string, currentName = () => name) {
  const body = {};
  const doc = { body, activeElement: body, querySelector: () => null as unknown };
  const button = () => required(render(), buttonNamed(currentName()));
  const target = {
    ownerDocument: doc, isConnected: true,
    get disabled() { return !!button().props.disabled; },
    getAttribute(key: string) { return String(button().props[key]); },
    matches() { return this.disabled || this.getAttribute('aria-disabled') === 'true'; },
    focus() { if (!this.disabled) doc.activeElement = this; },
  };
  const title = { ownerDocument: doc, isConnected: true, focus() { doc.activeElement = this; } };
  assignRef(required(render(), e => e.type === QuietHeading), title);
  if (button().props.ref) assignRef(button(), target);
  const activate = (detail = 1) => button().props.onClick({ currentTarget: target, detail });
  const captureActivation = () => {
    const { onClick } = button().props;
    return () => onClick({ currentTarget: target, detail: 0 });
  };
  return { target, doc, activate, captureActivation, focused: () => doc.activeElement === target ? name : doc.activeElement === title ? 'H1' : 'outro' };
}

test('AC-RECEIPT-WIDTH: controle renderizado reserva 44 px de largura e conserva o vínculo de recibo', () =>
  exerciseAccounts(async ({ render, calls }) => {
    await openDetail(render);
    const receipt = required(render(), nameIs('Ver recibo de Transação sintética'));
    const html = renderToStaticMarkup(receipt);
    // O teste de componente verifica a garantia de largura; a altura e a caixa real são oráculos do produto.
    expect(html.match(/class="([^"]*)"/)?.[1].split(' ')).toContain('min-w-11');
    receipt.props.onClick();
    expect(useAppStore.getState().target).toMatchObject({ view: 'dashboard', tool: 'receipts', receiptType: 'transaction', id: 'tx-a' });
    expect(writes(calls)).toEqual([]);
  }));

function localAccountEditor(render: () => Element, editing: boolean) {
  const dialog = () => required(render(), dialogTitleIs(editing ? 'Editar Conta' : 'Nova Conta'));
  const field = (key: 'name' | 'balance') => required(dialog(), byId(`account-${key}`)).props;
  return {
    dialog, field,
    fill(key: 'name' | 'balance', value: string) { field(key).onChange({ target: { value } }); },
    send: () => required(dialog(), buttonNamed(editing ? 'Atualizar' : 'Criar')).props.onClick(),
  };
}

for (const method of ['DELETE', 'POST', 'PUT'] as const) {
  for (const held of [false, true]) {
    test(`F6 ${method}: origem exata no fechamento e após GET ${held ? 'retido' : 'natural'}`, () =>
      exerciseAccounts(async ({ render, calls, answerRead, answerWrite, launchReturns }) => {
        const deletion = method === 'DELETE';
        const editing = method === 'PUT';
        if (deletion) await openDetail(render);
        const name = deletion ? 'Nova transação' : editing ? 'Editar conta Conta A' : 'Nova conta';
        const renamed = 'Conta A renomeada';
        let readRenamed = false;
        const origin = accountFocus(render, name, () => editing && readRenamed ? `Editar conta ${renamed}` : name);
        const editor = localAccountEditor(render, editing);
        const dialog = deletion ? () => required(render(), dialogTitleIs('Excluir transação?')) : editor.dialog;
        const remove = () => required(dialog(), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
        const source = deletion ? accountFocus(render, 'Excluir transação Transação sintética') : origin;
        const contentType = deletion ? AlertDialogContent : DialogContent;
        const start = calls.length;
        source.activate();
        const cancelCallback = required(dialog(), e => e.type === contentType).props.onCloseAutoFocus;
        dialog().props.onOpenChange(false);
        cancelCallback(new Event('close'));
        expect(source.doc.activeElement).toBe(source.target);
        expect(calls.slice(start)).toEqual([]);
        // Simular o portal saindo para body na próxima confirmação.
        source.doc.activeElement = source.doc.body;
        source.activate();
        if (!deletion) {
          editor.fill('name', 'Nome recusado');
          if (!editing) editor.fill('balance', '10,35');
          answerWrite(async () => new Response(null, { status: 422 }));
          await editor.send();
          expect(editor.field('name').value).toBe('Nome recusado');
          expect(editor.field('balance').value).toBe(editing ? '4500' : '10,35');
          expect(calls.slice(start)).toHaveLength(1);
          editor.fill('name', editing ? renamed : 'Conta nova');
        }

        const waiting = heldResponse();
        const currentRows = editing ? [{ ...qaAccounts[0], balance: 4500, name: renamed }, qaAccounts[1]]
          : deletion ? [{ ...qaAccounts[0], balance: 4487.5 }, qaAccounts[1]]
            : [{ ...qaAccounts[0], id: 'new', name: 'Conta nova', balance: 10.35 }, ...qaAccounts];
        answerRead(url => url === '/api/accounts' ? held ? waiting.promise : Promise.resolve(Response.json(currentRows))
          : deletion && url === `${collection}?accountId=a` ? Promise.resolve(Response.json([])) : undefined);
        answerWrite(async () => new Response(null, { status: method === 'POST' ? 201 : 200 }));
        const restore = required(dialog(), e => e.type === contentType).props.onCloseAutoFocus;
        const sending = deletion ? remove() : editor.send();
        await settle();
        readRenamed = !held;
        expect(find(render(), e => e.props.open === true)).toBeUndefined();
        restore(new Event('close'));
        const focusedAtClose = origin.focused();
        let lockedButFocusable: boolean | null = null;
        if (held) {
          lockedButFocusable = origin.target.getAttribute('aria-disabled') === 'true' && !origin.target.disabled;
          for (const detail of [0, 0, 1]) origin.activate(detail);
          expect(find(render(), e => e.props.open === true)).toBeUndefined();
          waiting.resolve(Response.json(currentRows));
          await sending;
          await settle();
          readRenamed = true;
        }
        render();
        expect({ focusedAtClose, lockedButFocusable }).toEqual({ focusedAtClose: name, lockedButFocusable: held ? true : null });
        expect(origin.doc.activeElement).toBe(origin.target);
        expect(origin.target.matches()).toBe(false);
        expect(launchReturns()).toBe(0);
        const expected = deletion ? { url: `${collection}?id=tx-a`, body: { id: 'tx-a' } }
          : { url: '/api/accounts', body: editing ? { id: 'a', name: renamed }
            : expect.objectContaining({ name: 'Conta nova', balance: 10.35 }) };
        expect(writes(calls)).toHaveLength(deletion ? 1 : 2);
        expect(writes(calls).at(-1)).toEqual({ method, ...expected });
        expect(calls.slice(start).filter(call => call.method === 'GET').map(call => call.url)).toEqual([
          '/api/accounts', expect.stringMatching(/^\/api\/transactions\?from=/), ...(deletion ? [`${collection}?accountId=a`] : []),
        ]);
        if (deletion) expect(find(render(), buttonNamed('Excluir transação Transação sintética'))).toBeUndefined();
        else {
          const beforeReopen = calls.length;
          origin.activate();
          expect(editor.field('name').value).toBe(editing ? renamed : '');
          expect(editor.field('balance').value).toBe(editing ? '4500' : '0');
          editor.dialog().props.onOpenChange(false);
          expect(calls).toHaveLength(beforeReopen);
        }
      }, method === 'PUT' ? [{ ...qaAccounts[0], balance: 4500 }, qaAccounts[1]] : qaAccounts));
  }
}

function startLocalAccountAction(render: () => Element, method: 'DELETE' | 'POST' | 'PUT') {
  const editing = method === 'PUT';
  const deletion = method === 'DELETE';
  const origin = accountFocus(render, deletion ? 'Nova transação' : editing ? 'Editar conta Conta A' : 'Nova conta');
  const editor = localAccountEditor(render, editing);
  if (deletion) required(render(), buttonNamed('Excluir transação Transação sintética')).props.onClick({ currentTarget: null });
  else {
    origin.activate();
    editor.fill('name', 'Rascunho da abertura anterior');
  }
  const dialog = deletion ? required(render(), dialogTitleIs('Excluir transação?')) : editor.dialog();
  const save = required(dialog, buttonNamed(deletion ? 'Excluir' : editing ? 'Atualizar' : 'Criar')).props.onClick;
  const restore = required(dialog, e => e.type === (deletion ? AlertDialogContent : DialogContent)).props.onCloseAutoFocus;
  return { origin, dialog, send: () => save({ preventDefault() {} }), restore: () => restore(new Event('close')) };
}

for (const method of ['DELETE', 'POST', 'PUT'] as const) {
  test(`F6 ${method}: callback do acionador anterior à trava não reabre o diálogo`, () =>
    exerciseAccounts(async ({ render, calls, answerRead }) => {
      if (method === 'DELETE') await openDetail(render);
      const action = startLocalAccountAction(render, method);
      const oldActivation = action.origin.captureActivation();
      const waiting = heldResponse();
      answerRead(url => url === '/api/accounts' ? waiting.promise : undefined);
      const sending = action.send();
      await settle();
      action.restore();
      expect(action.origin.target.getAttribute('aria-disabled')).toBe('true');
      oldActivation();
      const dialogOpened = !!find(render(), e => e.props.open === true);
      waiting.resolve(Response.json(qaAccounts));
      await sending;
      await settle();
      expect(writes(calls)).toHaveLength(1);
      expect(dialogOpened).toBe(false);
    }));

  for (const change of ['outra escolha', 'modal', 'visita', 'painel', 'máscara', 'foco movido durante o GET'] as const) {
    test(`F6 ${method}: conclusão antiga não captura foco após ${change}`, () =>
      exerciseAccounts(async ({ render, calls, answerRead, context }) => {
        if (method === 'DELETE') await openDetail(render);
        const { origin, send, restore } = startLocalAccountAction(render, method);
        const waiting = heldResponse();
        answerRead(url => url === '/api/accounts' ? waiting.promise : undefined);
        const sending = send();
        await settle();
        expect(find(render(), e => e.props.open === true)).toBeUndefined();
        if (change === 'outra escolha') origin.doc.activeElement = { isConnected: true };
        if (change === 'modal') origin.doc.querySelector = () => ({});
        if (change === 'visita') context.entry = accountVisit();
        if (change === 'painel') useAppStore.getState().setCurrentView('cards');
        if (change === 'máscara') {
          useAppStore.getState().setShowValues(false); render();
          useAppStore.getState().setShowValues(true);
        }
        render();
        if (change === 'foco movido durante o GET') {
          restore();
          expect(origin.doc.activeElement).toBe(origin.target);
          origin.doc.activeElement = { isConnected: true };
        }
        const chosen = origin.doc.activeElement;
        restore();
        waiting.resolve(Response.json(qaAccounts));
        await sending;
        render();
        expect(origin.doc.activeElement).toBe(chosen);
        expect(writes(calls)).toHaveLength(1);
      }));
  }

  for (const next of ['mesma origem', 'Conta B'] as const) {
    test(`F6 ${method}: escrita e fechamento antigos não consomem abertura posterior (${next})`, () =>
      exerciseAccounts(async ({ render, calls, answerWrite }) => {
        if (method === 'DELETE') await openDetail(render);
        const old = startLocalAccountAction(render, method);
        const waiting = heldResponse();
        answerWrite(() => waiting.promise);
        const sending = old.send();
        // Callback complementar, sem alegar que o portal permite cancelar uma gravação pendente.
        old.dialog.props.onOpenChange(false);
        render();
        const editing = next === 'Conta B' || method === 'PUT';
        const sameDeletion = method === 'DELETE' && next === 'mesma origem';
        if (next === 'Conta B') {
          if (method === 'DELETE') required(render(), buttonNamed('Voltar para contas')).props.onClick();
          required(render(), buttonNamed('Editar conta Conta B')).props.onClick({ currentTarget: null });
        } else if (sameDeletion) {
          required(render(), buttonNamed('Excluir transação Transação sintética')).props.onClick({ currentTarget: null });
        } else old.origin.activate();
        const newer = localAccountEditor(render, editing);
        if (!sameDeletion) {
          expect(newer.field('name').value).toBe(next === 'Conta B' ? 'Conta B' : editing ? 'Conta A' : '');
          newer.fill('name', 'Rascunho posterior independente');
        }
        const choice = { isConnected: true };
        old.origin.doc.activeElement = choice;
        old.dialog.props.onOpenChange(false);
        old.restore();
        await old.send();
        waiting.resolve(new Response(null, { status: method === 'POST' ? 201 : 200 }));
        await sending;
        old.restore();
        if (sameDeletion) expect(find(render(), dialogTitleIs('Excluir transação?'))).toBeDefined();
        else expect(newer.field('name').value).toBe('Rascunho posterior independente');
        expect(old.origin.doc.activeElement).toBe(choice);
        expect(writes(calls)).toHaveLength(1);
      }));
  }

  test(`F6 ${method}: GET frustrado recupera por releitura explícita sem repetir a gravação`, () =>
    exerciseAccounts(async ({ render, calls, answerRead }) => {
      if (method === 'DELETE') await openDetail(render);
      const start = calls.length;
      const action = startLocalAccountAction(render, method);
      answerRead(url => url === '/api/accounts' ? Promise.resolve(new Response(null, { status: 503 })) : undefined);
      await action.send();
      await settle();
      render();
      action.restore();
      expect(action.origin.doc.activeElement).toBe(action.origin.target);
      const readback = required(render(), e => e.type === QuietFeedback && e.props.status === 'readback');
      const chosen = { isConnected: true };
      action.origin.doc.activeElement = chosen;
      answerRead(() => undefined);
      await readback.props.onReadback();
      render();
      expect(action.origin.doc.activeElement).toBe(chosen);
      const getCount = method === 'DELETE' ? 3 : 2;
      expect(calls.slice(start).map(call => call.method)).toEqual([method, ...Array<string>(getCount * 2).fill('GET')]);
      expect(find(render(), e => e.type === QuietFeedback && e.props.status === 'readback')).toBeUndefined();
    }));

  test(`F6 ${method}: resultado inconclusivo preserva o diálogo e não dispara GET antes de conferir`, () =>
    exerciseAccounts(async ({ render, calls, answerWrite }) => {
      if (method === 'DELETE') await openDetail(render);
      const action = startLocalAccountAction(render, method);
      const start = calls.length;
      answerWrite(async () => new Response(null, { status: 503 }));
      await action.send();
      await settle();
      expect(calls.slice(start).map(call => call.method)).toEqual([method]);
      const reconciliation = required(render(), e => e.type === QuietFeedback && e.props.status === 'uncertain');
      if (method !== 'DELETE') {
        expect(localAccountEditor(render, method === 'PUT').field('name').value).toBe('Rascunho da abertura anterior');
      }
      await reconciliation.props.onReadback();
      await settle();
      expect(calls.slice(start).map(call => call.method)).toEqual([method, 'GET', 'GET', ...(method === 'DELETE' ? ['GET'] : [])]);
      expect(find(render(), e => e.props.open === true)).toBeUndefined();
    }));
}

test('AC-LOCAL-INTENT: callback de Excluir da linha não reabre a confirmação com contas e extrato retidos', () =>
  exerciseAccounts(async ({ render, calls, answerRead }) => {
    await openDetail(render);
    const row = accountFocus(render, 'Excluir transação Transação sintética');
    const oldClick = row.captureActivation();
    expect(row.target.disabled).toBe(false);
    const accountsRead = heldResponse();
    const detailRead = heldResponse();
    const detailUrl = `${collection}?accountId=a`;
    answerRead(url => url === '/api/accounts' ? accountsRead.promise : url === detailUrl ? detailRead.promise : undefined);
    const start = calls.length;
    oldClick();
    const confirmation = required(render(), dialogTitleIs('Excluir transação?'));
    required(confirmation, buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(calls.slice(start)).toEqual([
      { method: 'DELETE', url: `${collection}?id=tx-a`, body: { id: 'tx-a' } },
      { method: 'GET', url: '/api/accounts' },
      { method: 'GET', url: expect.stringMatching(/^\/api\/transactions\?from=/) },
      { method: 'GET', url: detailUrl },
    ]);
    expect(find(render(), dialogTitleIs('Excluir transação?'))).toBeUndefined();
    expect(row.target.isConnected && row.target.disabled).toBe(true);
    const chosen = { isConnected: true };
    row.doc.activeElement = chosen;
    required(confirmation, e => e.type === AlertDialogContent).props.onCloseAutoFocus(new Event('close'));

    oldClick();
    const reopenedWhileReading = !!find(render(), dialogTitleIs('Excluir transação?'));
    accountsRead.resolve(Response.json(qaAccounts));
    await settle();
    expect(row.target.disabled).toBe(true);
    oldClick();
    const reopenedWithDetailStillHeld = !!find(render(), dialogTitleIs('Excluir transação?'));
    detailRead.resolve(Response.json([]));
    await settle();

    expect(find(render(), buttonNamed('Excluir transação Transação sintética'))).toBeUndefined();
    expect(row.doc.activeElement).toBe(chosen);
    expect(calls.slice(start).map(call => call.method)).toEqual(['DELETE', 'GET', 'GET', 'GET']);
    expect({ reopenedWhileReading, reopenedWithDetailStillHeld }).toEqual({
      reopenedWhileReading: false, reopenedWithDetailStillHeld: false,
    });
  }));

function accountDraftFields(dialog: Element) {
  const name = required(dialog, byId('account-name')).props;
  const balance = required(dialog, byId('account-balance')).props;
  const status = required(dialog, byId('account-active')).props;
  const type = required(dialog, e => e.props.onValueChange && !!find(e.props.children, byId('account-type'))).props;
  const color = (label: string) => required(dialog, nameIs(label)).props;
  return {
    values: {
      name: name.value, type: type.value, status: status.value, balance: balance.value,
      color: ['Verde', 'Azul', 'Vermelho'].find(label => color(label)['aria-pressed']),
    },
    change: {
      name: (value: string) => name.onChange({ target: { value } }),
      type: (value: string) => type.onValueChange(value),
      status: (value: string) => status.onChange({ target: { value } }),
      balance: (value: string) => balance.onChange({ target: { value } }),
      color: (label: string) => color(label).onClick(),
    },
  };
}

const laterDraft = { name: 'Nome vigente', type: 'DIGITAL_WALLET', status: 'inactive', balance: '78,25', color: 'Azul' } as const;
const oldFieldCases = [
  ['name', 'Nome atrasado'], ['type', 'CASH'], ['status', 'active'], ['balance', '99,99'], ['color', 'Vermelho'],
] as const;

for (const id of ['a', 'b']) {
  for (const [field, oldValue] of oldFieldCases) {
    test(`AC-LOCAL-INTENT: campo antigo ${field} de A não muda o rascunho de ${id.toUpperCase()} após máscara e revelação`, () =>
      exerciseAccounts(async ({ render, calls }) => {
        const source = accountFocus(render, 'Editar conta Conta A');
        const next = id === 'a' ? source : accountFocus(render, 'Editar conta Conta B');
        const form = localAccountEditor(render, true);
        const fields = () => accountDraftFields(form.dialog());
        const start = calls.length;
        source.activate();
        form.fill('name', 'Rascunho privado anterior');
        const previous = form.dialog();
        const lateChange = accountDraftFields(previous).change[field];
        required(previous, buttonNamed('Cancelar')).props.onClick();
        required(previous, e => e.type === DialogContent).props.onCloseAutoFocus(new Event('close'));
        expect(source.doc.activeElement).toBe(source.target);
        next.activate();
        expect(form.field('name').value).toBe(`Conta ${id.toUpperCase()}`);
        for (const key of Object.keys(laterDraft) as (keyof typeof laterDraft)[]) fields().change[key](laterDraft[key]);
        expect(fields().values).toEqual(laterDraft);

        useAppStore.getState().setShowValues(false);
        expect(find(render(), byId('account-name'))).toBeUndefined();
        useAppStore.getState().setShowValues(true);
        expect(fields().values).toEqual(laterDraft);
        const chosen = { isConnected: true };
        next.doc.activeElement = chosen;
        lateChange(oldValue);
        const afterLateChange = fields().values;
        expect(calls.slice(start)).toEqual([]);
        expect(next.doc.activeElement).toBe(chosen);
        // Antes de submeter, verificar todo o rascunho para que a reprodução não envie uma intenção antiga.
        expect(afterLateChange).toEqual(laterDraft);

        await form.send();
        expect(writes(calls)).toEqual([{ method: 'PUT', url: '/api/accounts', body: {
          id, name: 'Nome vigente', type: 'DIGITAL_WALLET', balance: 78.25, isActive: false, color: '#3b82f6',
        } }]);
        expect(calls.slice(start).map(call => call.method)).toEqual(['PUT', 'GET', 'GET']);
      }));
  }
}

test('AC-LOCAL-INTENT: callback entregue durante a máscara não muda o rascunho da conta ao revelar', () =>
  exerciseAccounts(async ({ render, calls }) => {
    const source = accountFocus(render, 'Nova conta');
    const form = localAccountEditor(render, false);
    source.activate();
    form.fill('name', 'Rascunho local');
    const { onChange } = form.field('name');
    const start = calls.length;
    useAppStore.getState().setShowValues(false);
    expect(find(render(), byId('account-name'))).toBeUndefined();
    onChange({ target: { value: 'Valor entregue enquanto oculto' } });
    expect(find(render(), byId('account-name'))).toBeUndefined();
    useAppStore.getState().setShowValues(true);
    expect(form.field('name').value).toBe('Rascunho local');
    expect(calls.slice(start)).toEqual([]);
  }));

test('F6 PUT: falha da lista antes de salvar mantém rascunho, e Cancelar retorna a Tentar novamente sem chamada', () =>
  exerciseAccounts(async ({ render, calls, answerRead }) => {
    const action = startLocalAccountAction(render, 'PUT');
    const editor = localAccountEditor(render, true);
    answerRead(url => url === '/api/accounts' ? Promise.resolve(new Response(null, { status: 503 })) : undefined);
    useAppStore.getState().refresh(); render(); await settle();
    expect(editor.field('name').value).toBe('Rascunho da abertura anterior');
    await editor.send();
    expect(writes(calls)).toEqual([]);
    const retry = required(render(), e => buttonNamed('Tentar novamente')(e) && !!e.props.ref);
    const destination = { isConnected: true, focus() { action.origin.doc.activeElement = this; } };
    assignRef(retry, destination);
    const before = calls.length;
    editor.dialog().props.onOpenChange(false); render(); action.restore();
    expect(action.origin.doc.activeElement).toBe(destination);
    expect(calls).toHaveLength(before);
    answerRead(() => undefined);
    retry.props.onClick(); await settle(); render();
    expect(calls.slice(before)).toEqual([{ method: 'GET', url: '/api/accounts' }]);
    expect(action.origin.target.matches()).toBe(false);
  }));

function openLaunchPicker(render: () => Element) {
  useAppStore.getState().requestNewTransaction();
  const picker = required(render(), dialogTitleIs('Novo lançamento'));
  const restore = required(picker, e => e.type === DialogContent).props.onCloseAutoFocus;
  return {
    cancel: () => required(picker, buttonNamed('Cancelar')).props.onClick(),
    dismiss: () => picker.props.onOpenChange(false),
    create: () => required(picker, buttonNamed('Cadastrar conta')).props.onClick(),
    select: () => required(picker, e => e.props.onClick && !!find(e.props.children, child => child.props.children === 'Conta B')).props.onClick(),
    restore: () => restore(new Event('close')),
  };
}

test('AC-ENTRY-RETURN: lançamento local após fechar o global não herda o retorno ao cabeçalho', () =>
  exerciseAccounts(async ({ render, launchReturns, calls, answerRead }) => {
    const picker = openLaunchPicker(render);
    picker.select();
    const editor = () => required(render(), dialogTitleIs('Nova Transação'));
    const previous = editor();
    const oldRestore = required(previous, e => e.type === DialogContent).props.onCloseAutoFocus;
    picker.restore();
    required(previous, buttonNamed('Cancelar')).props.onClick();
    await settle();
    const local = accountFocus(render, 'Nova transação');
    local.activate();
    const restore = required(editor(), e => e.type === DialogContent).props.onCloseAutoFocus;
    oldRestore(new Event('close'));
    expect(launchReturns()).toBe(0);
    for (const [id, value] of [['tx-description', 'Registro local'], ['tx-amount', '6']]) {
      required(editor(), byId(id)).props.onChange({ target: { value } });
    }
    const held = heldResponse();
    answerRead(url => url === '/api/accounts' ? held.promise : undefined);
    const sending = required(editor(), buttonNamed('Registrar')).props.onClick();
    await settle();
    expect(find(render(), dialogTitleIs('Nova Transação'))).toBeUndefined();
    restore(new Event('close'));
    const atClose = { destination: local.focused(), header: launchReturns() };
    held.resolve(Response.json(qaAccounts)); await sending; render();
    expect(writes(calls)).toEqual([{ method: 'POST', url: '/api/transactions',
      body: expect.objectContaining({ accountId: 'b', amount: 6, description: 'Registro local' }) }]);
    expect(atClose).toEqual({ destination: 'Nova transação', header: 0 });
    expect(local.focused()).toBe('Nova transação');
    expect(launchReturns()).toBe(0);
  }));

for (const hasAccounts of [true, false]) {
  test(`AC-RETURN-SCOPE: cancelar o seletor ${hasAccounts ? 'com' : 'sem'} contas devolve o foco global uma vez`, () =>
    exerciseAccounts(async ({ render, launchReturns, calls }) => {
      accountFocus(render, 'Nova conta');
      const picker = openLaunchPicker(render);
      picker.cancel();
      const closed = required(render(), e => e.type === AccountPicker && !e.props.open);
      expect(launchReturns()).toBe(0);
      closed.props.onCloseAutoFocus(new Event('close'));
      expect(launchReturns()).toBe(1);
      picker.restore();
      expect(launchReturns()).toBe(1);
      expect(writes(calls)).toEqual([]);
    }, hasAccounts ? qaAccounts : []));

  test(`AC-RETURN-SCOPE: retorno global só após fechar ${hasAccounts ? 'a transação' : 'o cadastro'} do seletor`, () =>
    exerciseAccounts(async ({ render, calls, launchReturns }) => {
      const origin = accountFocus(render, 'Nova conta');
      const picker = openLaunchPicker(render);
      if (hasAccounts) picker.select(); else picker.create();
      const title = hasAccounts ? 'Nova Transação' : 'Nova Conta';
      const editor = required(render(), dialogTitleIs(title));
      const restore = required(editor, e => e.type === DialogContent).props.onCloseAutoFocus;
      picker.restore();
      expect(launchReturns()).toBe(0);
      expect(origin.doc.activeElement).toBe(origin.doc.body);
      required(editor, buttonNamed('Cancelar')).props.onClick();
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      restore(new Event('close'));
      expect(launchReturns()).toBe(1);
      picker.restore();
      expect(launchReturns()).toBe(1);
      expect(writes(calls)).toEqual([]);
    }, hasAccounts ? qaAccounts : []));
}

test('AC-RETURN-SCOPE: mudar o escopo após fechar a transação global invalida o retorno antigo', () =>
  exerciseAccounts(async ({ render, launchReturns, calls }) => {
    const picker = openLaunchPicker(render);
    picker.select();
    const editor = required(render(), dialogTitleIs('Nova Transação'));
    const restore = required(editor, e => e.type === DialogContent).props.onCloseAutoFocus;
    required(editor, buttonNamed('Cancelar')).props.onClick();
    required(render(), buttonNamed('Voltar para contas')).props.onClick();
    const list = accountFocus(render, 'Nova conta');
    picker.restore();
    restore(new Event('close'));
    expect(launchReturns()).toBe(0);
    expect(list.doc.activeElement).toBe(list.doc.body);
    expect(writes(calls)).toEqual([]);
  }));

test('AC-RETURN-SCOPE: fechamento atrasado do seletor anterior não encerra o próximo pedido', () =>
  exerciseAccounts(async ({ render, launchReturns, calls }) => {
    const previous = openLaunchPicker(render);
    previous.cancel(); render();
    const current = openLaunchPicker(render);
    previous.dismiss();
    previous.restore();
    expect(find(render(), dialogTitleIs('Novo lançamento'))).toBeDefined();
    expect(launchReturns()).toBe(0);
    current.dismiss(); render(); current.restore();
    expect(launchReturns()).toBe(1);
    expect(writes(calls)).toEqual([]);
  }));

for (const timing of ['antes', 'depois'] as const) {
  test(`AC-RETURN-SCOPE: sem render fechado, dismiss de A ${timing} do render de B não encerra B`, () =>
    exerciseAccounts(async ({ render, launchReturns, calls, context }) => {
      context.entry = accountVisit(); render(); await settle();
      const previous = openLaunchPicker(render);
      previous.cancel();
      expect(useAppStore.getState().newTransactionRequested).toBe(false);
      useAppStore.getState().requestNewTransaction();
      if (timing === 'depois') expect(find(render(), dialogTitleIs('Novo lançamento'))).toBeDefined();
      previous.dismiss();
      previous.restore();
      expect(useAppStore.getState().newTransactionRequested).toBe(true);
      const current = required(render(), dialogTitleIs('Novo lançamento'));
      expect(launchReturns()).toBe(0);
      expect(writes(calls)).toEqual([]);
      current.props.onOpenChange(false);
      expect(find(render(), dialogTitleIs('Novo lançamento'))).toBeUndefined();
      required(current, e => e.type === DialogContent).props.onCloseAutoFocus(new Event('close'));
      expect(launchReturns()).toBe(1);
      expect(writes(calls)).toEqual([]);
    }));
}

test('AC-RETURN-SCOPE: sem render fechado, autofocus de A não consome o retorno legítimo de B', () =>
  exerciseAccounts(async ({ render, launchReturns, calls }) => {
    const previous = openLaunchPicker(render);
    previous.cancel();
    const current = openLaunchPicker(render);
    current.cancel(); render();
    previous.restore();
    expect(launchReturns()).toBe(0);
    current.restore();
    expect(launchReturns()).toBe(1);
    expect(writes(calls)).toEqual([]);
  }));

for (const change of ['controle', 'modal', 'visita', 'painel', 'editor local', 'seletor seguinte'] as const) {
  test(`AC-RETURN-SCOPE: autofocus antigo do seletor ignora ${change}`, () =>
    exerciseAccounts(async ({ render, launchReturns, calls, context }) => {
      const local = accountFocus(render, 'Transferir');
      const picker = openLaunchPicker(render);
      picker.cancel(); render();
      if (change === 'controle') local.doc.activeElement = { isConnected: true };
      if (change === 'modal') local.doc.querySelector = () => ({});
      if (change === 'visita') { context.entry = accountVisit(); render(); await settle(); }
      if (change === 'painel') useAppStore.getState().setCurrentView('cards');
      if (change === 'editor local') local.activate();
      const next = change === 'seletor seguinte' ? openLaunchPicker(render) : null;
      next?.cancel(); render();
      const chosen = local.doc.activeElement;
      picker.restore();
      expect(launchReturns()).toBe(0);
      expect(local.doc.activeElement).toBe(chosen);
      if (next) {
        next.restore();
        expect(launchReturns()).toBe(1);
      }
      if (change === 'editor local') {
        const transfer = transferEditor(render);
        const restore = transfer.dialog().onCloseAutoFocus;
        transfer.cancel(); render(); restore(new Event('close'));
        expect(local.focused()).toBe('Transferir');
        expect(launchReturns()).toBe(0);
      }
      expect(writes(calls)).toEqual([]);
    }));
}

for (const held of [true, false]) for (const [name, title, action] of [
  ['Nova conta', 'Excluir conta?', 'Excluir'], ['Nova transação', 'Nova Transação', 'Registrar'],
  ['Transferir', 'Transferir entre Contas', 'Transferir'],
]) {
  test(`BR-RETURN: ${name} no fechamento e após GET ${held ? 'retido' : 'imediato'}`, () =>
    exerciseAccounts(async ({ render, calls, answerWrite, answerRead }) => {
      if (name === 'Nova transação') await openDetail(render);
      const origin = accountFocus(render, name);
      const deletion = action === 'Excluir';
      if (deletion) required(render(), nameIs('Excluir conta Conta A')).props.onClick({ currentTarget: { isConnected: true, focus() {} } });
      else origin.activate();
      const dialog = () => required(render(), dialogTitleIs(title));
      const send = () => required(dialog(), buttonNamed(action)).props.onClick({ preventDefault() {} });
      if (!deletion) {
        if (name === 'Transferir') transferEditor(render).fill();
        else for (const [key, value] of Object.entries({ amount: '4,25', description: 'Teste' })) {
          required(dialog(), byId(`tx-${key}`)).props.onChange({ target: { value } });
        }
        answerWrite(async () => new Response(null, { status: 422 }));
        await send();
        expect(required(dialog(), byId(name === 'Transferir' ? 'transfer-amount' : 'tx-amount')).props.value).toBe('4,25');
      }
      const read = heldResponse();
      const result = () => Response.json(deletion ? qaAccounts.slice(1) : qaAccounts);
      answerRead(url => url === '/api/accounts' ? held ? read.promise : Promise.resolve(result()) : undefined);
      answerWrite(async () => new Response(null, { status: deletion ? 204 : 201 }));
      const restore = required(dialog(), e => e.type === (deletion ? AlertDialogContent : DialogContent)).props.onCloseAutoFocus;
      const start = calls.length;
      send();
      await settle();
      expect(calls.slice(start)).toContainEqual({ url: '/api/accounts', method: 'GET' });
      expect(find(render(), dialogTitleIs(title))).toBeUndefined();
      restore(new Event('close'));
      expect(origin.focused()).toBe(name);
      if (held) {
        expect(origin.target.getAttribute('aria-disabled')).toBe('true');
        // Cliques sintetizados por Enter/Espaço (detail 0) e clique de ponteiro (1).
        for (const detail of [0, 0, 1]) origin.activate(detail);
        expect(find(render(), node => node.props.open === true)).toBeUndefined();
        read.resolve(result());
        await settle();
      }
      render();
      expect(origin.focused()).toBe(name);
      expect(origin.target.matches()).toBe(false);
      expect(writes(calls)).toHaveLength(deletion ? 1 : 2);
      if (deletion) expect(find(render(), nameIs('Excluir conta Conta A'))).toBeUndefined();
    }));
}

for (const change of ['controle', 'modal', 'visita', 'painel', 'abertura', 'após retorno'] as const) {
  test(`AC-RETURN-SCOPE: desmontagem tardia não rouba foco de outra escolha (${change})`, () =>
    exerciseAccounts(async ({ render, context, calls, answerRead }) => {
      const origin = accountFocus(render, 'Transferir');
      origin.activate();
      const transfer = transferEditor(render);
      transfer.fill();
      const read = heldResponse();
      answerRead(url => url === '/api/accounts' ? read.promise : undefined);
      const closing = transfer.dialog();
      void closing.onSubmit();
      await settle();
      expect(find(render(), node => node.type === AccountTransferDialog && node.props.open)).toBeUndefined();
      if (change === 'controle') origin.doc.activeElement = { isConnected: true };
      if (change === 'modal') origin.doc.querySelector = () => ({});
      if (change === 'visita') context.entry = accountVisit();
      if (change === 'painel') useAppStore.getState().setCurrentView('cards');
      if (change === 'abertura') {
        read.resolve(Response.json(qaAccounts)); await settle();
        origin.activate();
        transfer.dialog().onFieldChange('amount', '6');
      }
      render();
      if (change === 'após retorno') {
        closing.onCloseAutoFocus(new Event('close'));
        expect(origin.focused()).toBe('Transferir');
        origin.doc.activeElement = { isConnected: true };
      }
      const chosen = origin.doc.activeElement;
      closing.onCloseAutoFocus(new Event('close'));
      expect(origin.doc.activeElement === chosen).toBe(true);
      read.resolve(Response.json(qaAccounts)); await settle(); render();
      expect(origin.doc.activeElement === chosen).toBe(true);
      if (change === 'abertura') expect(transfer.dialog().form.amount).toBe('6');
      expect(writes(calls)).toHaveLength(1);
    }));
}

test('AC-RETURN-SCOPE: o fechamento anterior não consome a devolução de foco de uma nova abertura já fechada', () =>
  exerciseAccounts(async ({ render }) => {
    const origin = accountFocus(render, 'Transferir');
    const transfer = transferEditor(render);
    origin.activate();
    const old = transfer.dialog();
    transfer.cancel(); render();
    origin.activate();
    const latest = transfer.dialog();
    transfer.cancel(); render();
    old.onCloseAutoFocus(new Event('close'));
    expect(origin.focused()).toBe('outro');
    latest.onCloseAutoFocus(new Event('close'));
    expect(origin.focused()).toBe('Transferir');
  }));

test('AC-RETURN-SCOPE: desmontar a confirmação anterior não cancela a transferência atual', () =>
  exerciseAccounts(async ({ render, calls }) => {
    required(render(), nameIs('Excluir conta Conta A')).props.onClick({ currentTarget: null });
    const old = required(render(), dialogTitleIs('Excluir conta?')).props;
    old.onOpenChange(false);
    const origin = accountFocus(render, 'Transferir');
    origin.activate();
    const transfer = transferEditor(render);
    transfer.fill();
    expect(transfer.dialog().form).toEqual(transferFields);
    old.onOpenChange(false);
    expect(find(render(), node => node.type === AccountTransferDialog && node.props.open)).toBeDefined();
    expect(transfer.dialog().form).toEqual(transferFields);
    expect(writes(calls)).toEqual([]);
  }));

test('AC-ACCOUNT-RETURN: ao excluir pelo detalhe, a linha obsoleta não assume o foco antes de Nova conta', () =>
  exerciseAccounts(async ({ render, calls, answerRead }) => {
    await openDetail(render);
    required(render(), nameIs('Excluir conta Conta A')).props.onClick({ currentTarget: null });
    const dialog = required(render(), dialogTitleIs('Excluir conta?'));
    const restore = required(dialog, e => e.type === AlertDialogContent).props.onCloseAutoFocus;
    const read = heldResponse();
    answerRead(url => url === '/api/accounts' ? read.promise : undefined);
    required(dialog, buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    const origin = accountFocus(render, 'Nova conta');
    const row = required(render(), nameIs('Abrir conta Conta A'));
    row.props.ref({ focus() { origin.doc.activeElement = this; } });
    restore(new Event('close'));
    expect(origin.focused()).toBe('Nova conta');
    read.resolve(Response.json(qaAccounts.slice(1))); await settle(); render();
    expect(origin.focused()).toBe('Nova conta');
    expect(writes(calls)).toEqual([{ method: 'DELETE', url: '/api/accounts', body: { id: 'a' } }]);
  }));

test('AC-DRAFT-CLEAR: máscara descarta o editor de transferência e callbacks antigos não alteram a nova abertura', () =>
  exerciseAccounts(async ({ render, calls }) => {
    const origin = accountFocus(render, 'Transferir');
    const transfer = transferEditor(render);
    origin.activate(); transfer.fill();
    const previous = transfer.dialog();
    useAppStore.getState().setShowValues(false); render();
    useAppStore.getState().setShowValues(true); render();
    expect(find(render(), e => e.type === AccountTransferDialog && e.props.open)).toBeUndefined();
    origin.activate();
    transfer.dialog().onFieldChange('amount', '7');
    previous.onFieldChange('amount', '9');
    previous.onOpenChange(false);
    await previous.onSubmit();
    expect(transfer.dialog().form).toMatchObject({ fromAccountId: '', toAccountId: '', amount: '7', description: '' });
    expect(writes(calls)).toEqual([]);
  }));

test('AC-TRANSFER-DRAFT: Cancelar recupera os campos, recalcula a prévia e só o envio explícito grava uma vez', () =>
  exerciseAccounts(async ({ render, calls, context, answerRead }) => {
    context.entry = accountVisit(); render(); await settle(); render();
    const origin = accountFocus(render, 'Transferir');
    const transfer = transferEditor(render);
    origin.activate(); transfer.fill(); transfer.cancel();
    expect(find(render(), e => e.type === AccountTransferDialog && e.props.open)).toBeUndefined();
    expect(JSON.stringify([...context.entry.filters])).not.toContain('Reserva privada');
    answerRead(url => url === '/api/accounts' ? Promise.resolve(Response.json([{ ...qaAccounts[0], balance: 20 }, qaAccounts[1]])) : undefined);
    useAppStore.getState().refresh(); render(); await settle();
    origin.activate();
    expect(transfer.dialog().form).toEqual(transferFields);
    const props = transfer.dialog() as Parameters<typeof AccountTransferDialog>[0];
    const shell = withPtIntlDispatcher(() => AccountTransferDialog(props));
    const html = renderWithIntl(<>{shell.props.children}</>, 'pt');
    expect(html).toContain('15,75'); expect(html).toContain('14,25');
    expect(writes(calls)).toEqual([]);
    const submit = transfer.dialog().onSubmit;
    await Promise.all([submit(), submit()]);
    origin.activate();
    expect(transfer.dialog().form).toMatchObject({ fromAccountId: '', toAccountId: '', amount: '', description: '' });
    expect(writes(calls)).toEqual([{ method: 'POST', url: '/api/transfer', body: { ...transferFields, amount: 4.25 } }]);
  }));

for (const change of ['visita', 'escopo', 'idioma', 'máscara', 'inativa', 'ausente', 'origem', 'seletor'] as const) {
  test(`AC-DRAFT-CLEAR: ${change} invalida o cancelamento mesmo ao retornar ao contexto inicial`, () =>
    exerciseAccounts(async ({ render, calls, context, answerRead }) => {
      const origin = accountFocus(render, 'Transferir');
      const transfer = transferEditor(render);
      origin.activate(); transfer.fill(); transfer.cancel(); render();
      if (change === 'visita') {
        context.entry = accountVisit(); render(); await settle(); render();
        context.entry = null; render(); await settle(); render();
      } else if (change === 'escopo') {
        await openDetail(render); required(render(), buttonNamed('Voltar para contas')).props.onClick(); render();
      } else if (change === 'idioma') {
        context.locale = 'en'; render(); context.locale = 'pt'; render();
      } else if (change === 'máscara') {
        useAppStore.getState().setShowValues(false); render(); useAppStore.getState().setShowValues(true); render();
      } else if (change === 'seletor') {
        useAppStore.getState().requestNewTransaction(); render(); useAppStore.getState().clearNewTransactionRequest(); render();
      } else if (change !== 'origem') {
        const changed = change === 'inativa' ? [qaAccounts[0], { ...qaAccounts[1], isActive: false }] : qaAccounts.slice(1);
        for (const rows of [changed, qaAccounts]) {
          answerRead(url => url === '/api/accounts' ? Promise.resolve(Response.json(rows)) : undefined);
          useAppStore.getState().refresh(); render(); await settle(); render();
        }
      }
      (change === 'origem' ? accountFocus(render, 'Transferir') : origin).activate();
      expect(transfer.dialog().form).toMatchObject({ fromAccountId: '', toAccountId: '', amount: '', description: '' });
      expect(writes(calls)).toEqual([]);
    }));
}

for (const status of [422, 503, 408, 202, 'rede'] as const) {
  test(`AC-DRAFT-CLEAR: ${status} não reutiliza o envio ao cancelar e reabrir`, () =>
    exerciseAccounts(async ({ render, calls, answerWrite }) => {
      const origin = accountFocus(render, 'Transferir');
      const transfer = transferEditor(render);
      origin.activate(); transfer.fill();
      answerWrite(async () => { if (status === 'rede') throw new Error('rede'); return new Response(null, { status }); });
      const before = calls.length;
      await transfer.dialog().onSubmit();
      expect(transfer.dialog().form).toEqual(transferFields);
      transfer.cancel(); render();
      if (status !== 422) {
        origin.activate();
        expect(find(render(), e => e.type === AccountTransferDialog && e.props.open)).toBeUndefined();
        expect(calls).toHaveLength(before + 1);
        await required(render(), node => node.type === QuietFeedback && node.props.status === 'uncertain').props.onReadback();
        expect(calls.slice(before + 1)).toContainEqual({ method: 'GET', url: '/api/accounts' });
      }
      origin.activate();
      expect(transfer.dialog().form).toMatchObject({ fromAccountId: '', toAccountId: '', amount: '', description: '' });
      expect(writes(calls)).toHaveLength(1);
    }));
}

test('Contas: DELETE 2xx limpa dialogReturn e foca Nova conta mesmo com botão da linha conectado, preservando retorno em cancelamento e falha', async () => {
  await exerciseAccounts(async ({ render, feedback, answerWrite }) => {
    const focused: string[] = [];
    const fallbackTarget = { isConnected: true, focus() { focused.push('Nova conta'); } };
    const rowTrigger = { isConnected: true, focus() { focused.push('Excluir conta Conta A'); } };
    const fakeCloseEvent = { preventDefault() {} } as unknown as Event;

    const attachFallback = () => assignRef(required(render(), buttonNamed('Nova conta')), fallbackTarget);
    const deleteAlert = () => required(render(), (node) => node.type === AlertDialogContent
      && Boolean(find(node.props.children, (child) => React.Children.toArray(child.props.children).includes('Excluir conta?'))));
    const openDelete = () => {
      attachFallback();
      required(render(), nameIs('Excluir conta Conta A')).props.onClick({ currentTarget: rowTrigger });
    };

    // 1) Cancelamento mantém retorno ao acionador da linha
    openDelete();
    required(render(), dialogTitleIs('Excluir conta?')).props.onOpenChange(false);
    deleteAlert().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir conta Conta A']);

    // 2) Falha HTTP de DELETE preserva dialogReturn e retorna ao acionador ao fechar
    openDelete();
    answerWrite(async () => Response.json({ error: 'Falha sintética' }, { status: 409 }));
    await required(required(render(), dialogTitleIs('Excluir conta?')), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(feedback.at(-1)).toBe('erro: Falha sintética');
    expect(find(render(), dialogTitleIs('Excluir conta?'))).toBeDefined();
    required(render(), dialogTitleIs('Excluir conta?')).props.onOpenChange(false);
    deleteAlert().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir conta Conta A', 'Excluir conta Conta A']);

    // 3) DELETE 2xx com botão da linha ainda conectado (GET tardio) limpa dialogReturn e foca Nova conta
    openDelete();
    answerWrite(async () => new Response(null, { status: 204 }));
    await required(required(render(), dialogTitleIs('Excluir conta?')), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(find(render(), dialogTitleIs('Excluir conta?'))).toBeUndefined();
    deleteAlert().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir conta Conta A', 'Excluir conta Conta A', 'Nova conta']);
  });
});

test('Cartões: DELETE 2xx limpa dialogReturn e foca Novo cartão mesmo com botão da linha conectado, preservando retorno em cancelamento e falha', async () => {
  await exerciseCards(async ({ render, feedback, answerWrite }) => {
    const focused: string[] = [];
    const fallbackTarget = { isConnected: true, focus() { focused.push('Novo cartão'); } };
    const rowTrigger = { isConnected: true, focus() { focused.push('Excluir cartão Cartão A'); } };
    const fakeCloseEvent = { preventDefault() {} } as unknown as Event;

    const attachFallback = () => assignRef(required(render(), buttonNamed('Novo cartão')), fallbackTarget);
    const deleteShell = () => required(render(), (node) => node.type === FinanceConfirmationDialogShell);
    const openDelete = () => {
      attachFallback();
      required(render(), nameIs('Excluir cartão Cartão A')).props.onClick({ currentTarget: rowTrigger });
    };

    // 1) Cancelamento mantém retorno ao acionador da linha
    openDelete();
    deleteShell().props.onOpenChange(false);
    deleteShell().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir cartão Cartão A']);

    // 2) Falha HTTP de DELETE preserva dialogReturn e retorna ao acionador ao fechar
    openDelete();
    answerWrite(async () => new Response(null, { status: 422 }));
    await required(required(render(), dialogTitleIs('Excluir cartão?')), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(feedback.at(-1)).toBe('erro: Erro ao excluir cartão');
    expect(find(render(), dialogTitleIs('Excluir cartão?'))).toBeDefined();
    deleteShell().props.onOpenChange(false);
    deleteShell().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir cartão Cartão A', 'Excluir cartão Cartão A']);

    // 3) DELETE 2xx com botão da linha ainda conectado (GET tardio) limpa dialogReturn e foca Novo cartão
    openDelete();
    answerWrite(async () => new Response(null, { status: 204 }));
    await required(required(render(), dialogTitleIs('Excluir cartão?')), buttonNamed('Excluir')).props.onClick({ preventDefault() {} });
    await settle();
    expect(find(render(), dialogTitleIs('Excluir cartão?'))).toBeUndefined();
    deleteShell().props.onCloseAutoFocus(fakeCloseEvent);
    expect(focused).toEqual(['Excluir cartão Cartão A', 'Excluir cartão Cartão A', 'Novo cartão']);
  });
});

test('Task 1.3: AccountsView trata 503 não-JSON como incerto mantendo diálogo aberto sem releitura ou reenvio', async () => {
  await exerciseAccounts(async ({ render, calls, feedback, answerWrite }) => {
    const initialGets = calls.filter(({ method }) => method === 'GET').length;
    required(render(), buttonNamed('Transferir')).props.onClick({ currentTarget: null });
    const transferDialog = () => required(render(), dialogTitleIs('Transferir entre Contas'));
    const transferSelect = (selectId: string) =>
      find(transferDialog(), (node) => node.props.onValueChange && !!find(node.props.children, byId(selectId)))!;

    transferSelect('transfer-from').props.onValueChange('a');
    transferSelect('transfer-to').props.onValueChange('b');
    required(transferDialog(), byId('transfer-amount')).props.onChange({ target: { value: '5' } });

    answerWrite(async () => new Response('não JSON', { status: 503 }));
    required(transferDialog(), buttonNamed('Transferir')).props.onClick();
    await settle();

    expect(feedback).toEqual([]);
    expect(required(transferDialog(), node => node.type === QuietFeedback).props.status).toBe('uncertain');
    expect(find(transferDialog(), buttonNamed('Transferir'))).toBeUndefined();
    expect(find(render(), dialogTitleIs('Transferir entre Contas'))).toBeDefined();
    expect(writes(calls)).toHaveLength(1);
    expect(calls.filter(({ method }) => method === 'GET').length).toBe(initialGets);
  });
});

test('renderiza AccountsView, CardsView e showValues=false sem vazar dígitos em pt, es e en', () => {
  const expected = {
    pt: { accountsLoading: 'Carregando contas…', cardsLoading: 'Carregando cartões…', available: 'Disponível' },
    es: { accountsLoading: 'Cargando cuentas…', cardsLoading: 'Cargando tarjetas…', available: 'Disponible' },
    en: { accountsLoading: 'Loading accounts…', cardsLoading: 'Loading cards…', available: 'Available' },
  } as const;

  for (const locale of CANONICAL_LOCALES) {
    const accountsHtml = renderWithIntl(<AccountsView refreshCounter={0} onLaunchClose={() => {}} />, locale);
    expect(accountsHtml).toContain(expected[locale].accountsLoading);
    expect(accountsHtml).not.toContain('MISSING_MESSAGE');

    const cardsHtml = renderWithIntl(<CardsView />, locale);
    expect(cardsHtml).toContain(expected[locale].cardsLoading);
    expect(cardsHtml).not.toContain('MISSING_MESSAGE');

    const maskedHtml = renderWithIntl(
      <dl>
        <FinanceMetric variant="compact" label={expected[locale].available} value="R$ 1.200,00" showValues={false} ariaLabel={`${expected[locale].available} R$ 1.200,00`} />
      </dl>,
      locale,
    );
    expect(maskedHtml).not.toMatch(/1\.?200/);
    for (const [, label] of maskedHtml.matchAll(/aria-label="([^"]*)"/g)) {
      expect(label).not.toMatch(/\d/);
    }
  }
});

test('Cartões omite fatura, limite, disponibilidade, uso e ciclo em cartões DEBIT na lista e no detalhe em pt, es e en', async () => {
  const mixedCards = [
    {
      id: 'credit-1',
      name: 'Crédito Principal',
      type: 'CREDIT',
      brand: 'VISA',
      lastFourDigits: '1111',
      creditLimit: 5000,
      currentBalance: 450,
      closingDay: 5,
      dueDay: 15,
      color: '#8b5cf6',
      flag: 'Banco QA',
    },
    {
      id: 'debit-1',
      name: 'Débito Conta',
      type: 'DEBIT',
      brand: 'ELO',
      lastFourDigits: '9876',
      creditLimit: 0,
      currentBalance: 0,
      closingDay: 1,
      dueDay: 10,
      color: '#0ea5e9',
      flag: 'Banco Débito',
    },
  ];
  const expectedByLocale = {
    pt: {
      openAria: 'Abrir cartão Débito Conta',
      debitNoCredit: 'Compras registradas neste cartão',
      debitNotice: 'Cartão na modalidade débito: compras registradas diretamente sem ciclo de crédito.',
      purchasesTitle: 'Compras no cartão',
      creditTerms: ['Fecha dia', 'Vence dia', 'Fatura atual', 'Disponível', 'Uso do limite', 'Fechamento', 'Vencimento'],
    },
    es: {
      openAria: 'Abrir tarjeta Débito Conta',
      debitNoCredit: 'Compras registradas en esta tarjeta',
      debitNotice: 'Tarjeta en modalidad débito: compras registradas directamente sin ciclo de crédito.',
      purchasesTitle: 'Compras en la tarjeta',
      creditTerms: ['Cierra día', 'Vence día', 'Factura actual', 'Disponible', 'Uso del límite', 'Cierre', 'Vencimiento'],
    },
    en: {
      openAria: 'Open card Débito Conta',
      debitNoCredit: 'Purchases recorded on this card',
      debitNotice: 'Debit mode card: purchases are recorded directly without a credit billing cycle.',
      purchasesTitle: 'Card purchases',
      creditTerms: ['Closes day', 'Due day', 'Current statement', 'Available', 'Limit usage', 'Closing', 'Due'],
    },
  } as const;

  for (const locale of CANONICAL_LOCALES) {
    const spec = expectedByLocale[locale];
    await exerciseCards(async ({ render }) => {
      const listTree = render();
      const debitRow = find(
        listTree,
        (node) => node.type === QuietTable && node.props.rows[0]?.id === 'debit-1',
      );
      expect(debitRow).toBeDefined();
      const rowHtml = renderWithIntl(debitRow!, locale);
      expect(rowHtml).toContain('Débito Conta');
      expect(rowHtml).toContain('•••• 9876');
      expect(rowHtml).not.toContain('Crédito Principal');
      expect(rowHtml).toContain(spec.debitNoCredit);
      expect(rowHtml).not.toContain('role="progressbar"');
      for (const forbidden of spec.creditTerms) {
        expect(rowHtml).not.toContain(forbidden);
      }

      required(listTree, nameIs(spec.openAria), locale).props.onClick();
      render();
      await settle();
      const detailTree = render();
      const detailHtml = renderWithIntl(detailTree, locale);
      expect(detailHtml).toContain('Débito Conta');
      expect(detailHtml).toContain('•••• •••• •••• 9876');
      expect(detailHtml).toContain(spec.debitNotice);
      expect(detailHtml).toContain(spec.purchasesTitle);
      expect(detailHtml).toContain('Compra debit-1');
      expect(detailHtml).not.toContain('role="progressbar"');
      for (const forbidden of spec.creditTerms) {
        expect(detailHtml).not.toContain(forbidden);
      }
    }, mixedCards, locale);
  }
});

test('#8: AccountTransferDialog, CardEditor e AccountsView usam closeLabel localizado nos 3 idiomas sem "Close"', async () => {
  const expectedClose = {
    pt: 'Fechar formulário',
    es: 'Cerrar formulario',
    en: 'Close form',
  } as const;

  for (const locale of CANONICAL_LOCALES) {
    const transferEl = withPtIntlDispatcher(
      () =>
        AccountTransferDialog({
          open: true,
          pending: false,
          accounts: qaAccounts,
          form: { fromAccountId: 'a', toAccountId: 'b', amount: '10', date: '2026-02-01', description: '' },
          onFieldChange: () => {},
          onOpenChange: () => {},
          onCloseAutoFocus: () => {},
          onSubmit: async () => {},
        }),
      locale,
    );
    expect(transferEl.type).toBe(FinanceFormDialogShell);
    expect(transferEl.props.closeLabel).toBe(expectedClose[locale]);
    const transferContent = find(transferEl, (e) => Boolean(e.props && 'showCloseButton' in e.props), locale);
    expect(transferContent?.props.showCloseButton).toBe(false);

    const cardEl = withPtIntlDispatcher(
      () =>
        CardEditor({
          mode: 'create',
          open: true,
          pending: false,
          form: { name: '', type: 'CREDIT', brand: 'VISA', lastFourDigits: '', creditLimit: '0', closingDay: '1', dueDay: '10', color: '#8b5cf6', flag: '' },
          onFieldChange: () => {},
          onOpenChange: () => {},
          onCloseAutoFocus: () => {},
          onSubmit: async () => {},
        }),
      locale,
    );
    expect(cardEl.type).toBe(FinanceFormDialogShell);
    expect(cardEl.props.closeLabel).toBe(expectedClose[locale]);
    const cardContent = find(cardEl, (e) => Boolean(e.props && 'showCloseButton' in e.props), locale);
    expect(cardContent?.props.showCloseButton).toBe(false);
  }

  const accountsSrc = await Bun.file(new URL('./accounts-view.tsx', import.meta.url)).text();
  expect(accountsSrc).not.toContain('<DialogContent');
  expect(accountsSrc).toContain("closeLabel: t('actions.closeDialog')");
  expect((accountsSrc.match(/<FinanceFormDialogShell/g) ?? []).length).toBeGreaterThanOrEqual(3);
});

test('#14: AccountsView protege TRANSFER e permite editar notas apenas em transações comuns', async () => {
  const transferTx = {
    id: 'tx-transfer',
    type: 'TRANSFER',
    amount: 250,
    description: 'Transferência entre contas',
    date: '2026-02-05T00:00:00.000Z',
    category: null,
    categoryId: null,
    notes: 'Reserva mensal',
  };

  await exerciseAccounts(async ({ render }) => {
    await openDetail(render);
    const tree = render();
    expect(required(tree, node => node.type === FinanceRow).props.tone).toBe('neutral');
    expect(find(tree, nameIs('Editar transação Transferência entre contas'))).toBeUndefined();
    expect(find(tree, nameIs('Excluir transação Transferência entre contas'))).toBeUndefined();
    const trigger = required(tree, node => node.type === FinanceRow).props.description;
    required(trigger, node => node.props['data-quiet-focus'] === 'transaction-tx-transfer').props.onClick();
    expect(renderWithIntl(render(), 'pt')).toContain('Reserva mensal');
    useAppStore.getState().setShowValues(false);
    expect(renderWithIntl(render(), 'pt')).not.toContain('Reserva mensal');
  }, qaAccounts, { ...transferTx, accountId: 'a' });

  const recordedChanges: Array<{ notes: string; type: string }> = [];
  const recordChange = (next: { notes: string; type: string }) => {
    recordedChanges.push({ notes: next.notes, type: next.type });
  };
  const editFieldsHtml = renderWithIntl(
    <AccountTransactionFields
      mode="edit"
      value={{
        type: 'INCOME',
        description: transferTx.description,
        amount: '250',
        date: '2026-02-05',
        categoryId: '',
        notes: transferTx.notes,
      }}
      onChange={recordChange}
      categories={qaCategories}
    />,
    'pt',
  );
  expect(editFieldsHtml).toContain('id="edit-tx-notes"');
  expect(editFieldsHtml).toContain('value="Reserva mensal"');

  const transferFieldsTree = withPtIntlDispatcher(() =>
    AccountTransactionFields({
      mode: 'edit',
      value: {
        type: 'EXPENSE',
        description: 'Despesa',
        amount: '100',
        date: '2026-02-05',
        categoryId: '',
        notes: 'Nota inicial',
      },
      onChange: recordChange,
      categories: qaCategories,
    }),
  );
  const notesInput = required(transferFieldsTree, byId('edit-tx-notes'));
  notesInput.props.onChange({ target: { value: 'Nota atualizada' } });
  expect(recordedChanges.at(-1)).toEqual({ notes: 'Nota atualizada', type: 'EXPENSE' });
  expect(find(transferFieldsTree, e => e.props.value === 'TRANSFER')).toBeUndefined();
});

test('#16 e #17: CardsView valida rascunhos antes de enviar, propaga data.error e Accounts/Cards aplicam min-h-11/size-11', async () => {
  await exerciseCards(async ({ render, calls, feedback, answerWrite }) => {
    required(render(), buttonNamed('Novo cartão')).props.onClick({ currentTarget: null });
    const createDialog = () => required(render(), dialogTitleIs('Novo Cartão'));

    // Nome apenas com espaços -> bloqueia envio
    required(createDialog(), byId('card-name')).props.onChange({ target: { value: '   ' } });
    required(createDialog(), byId('card-digits')).props.onChange({ target: { value: '1234' } });
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    expect(writes(calls)).toHaveLength(0);
    expect(feedback.at(-1)).toBe('erro: Nome do cartão é obrigatório');

    // Dígitos finais inválidos -> bloqueia envio
    required(createDialog(), byId('card-name')).props.onChange({ target: { value: 'Cartão Válido' } });
    required(createDialog(), byId('card-digits')).props.onChange({ target: { value: '12' } });
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    expect(writes(calls)).toHaveLength(0);
    expect(feedback.at(-1)).toBe('erro: Informe os 4 dígitos finais do cartão');

    // Dia de fechamento fora de 1..31 -> bloqueia envio
    required(createDialog(), byId('card-digits')).props.onChange({ target: { value: '1234' } });
    required(createDialog(), byId('card-close-day')).props.onChange({ target: { value: '32' } });
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    expect(writes(calls)).toHaveLength(0);
    expect(feedback.at(-1)).toBe('erro: Dia de fechamento deve ser entre 1 e 31');

    // Dia de vencimento 0 -> bloqueia envio
    required(createDialog(), byId('card-close-day')).props.onChange({ target: { value: '10' } });
    required(createDialog(), byId('card-due-day')).props.onChange({ target: { value: '0' } });
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    expect(writes(calls)).toHaveLength(0);
    expect(feedback.at(-1)).toBe('erro: Dia de vencimento deve ser entre 1 e 31');

    // Limite negativo -> bloqueia envio
    required(createDialog(), byId('card-due-day')).props.onChange({ target: { value: '15' } });
    required(createDialog(), byId('card-limit')).props.onChange({ target: { value: '-50' } });
    required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    expect(writes(calls)).toHaveLength(0);
    expect(feedback.at(-1)).toBe('erro: Informe um limite de crédito válido');

    // Propaga data.error quando API retorna JSON com error
    required(createDialog(), byId('card-limit')).props.onChange({ target: { value: '1000' } });
    answerWrite(async () => Response.json({ error: 'Cartão duplicado na API' }, { status: 400 }));
    await required(createDialog(), buttonNamed('Adicionar')).props.onClick();
    await settle();
    expect(writes(calls)).toHaveLength(1);
    expect(feedback.at(-1)).toBe('erro: Cartão duplicado na API');
  });

  for (const file of ['./accounts-view.tsx', './cards-view.tsx'] as const) {
    const src = await Bun.file(new URL(file, import.meta.url)).text();
    expect(src).toContain('min-h-11');
    expect(src).toContain('size-11');
  }
});
