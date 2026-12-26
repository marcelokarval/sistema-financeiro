/// <reference types="bun-types" />

import { expect, mock, spyOn, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { FinanceRow } from '@/components/shared/finance-row';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import type { CanonicalLocale } from '@/i18n/config';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { getMessagesForLocale } from '@/i18n/messages';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { IntlTestWrapper, renderWithIntl } from '@/test-utils/intl';
import { AccountsView } from './accounts-view';
import { AccountTransferDialog } from './account-transfer-dialog';
import { AccountTransactionFields } from './account-transaction-fields';
import { createFallbackTranslator, PT_OPERATIONS_MESSAGES } from './operations-i18n';
import { downloadStatement, statementCSV } from './quiet-statement';
import { QuietActivity } from './quiet-activity';

type Element = ReactElement<Record<string, any>>;
const accounts = [4500, 12500, 41].map((balance, i) => ({ id: String(i), balance,
  isActive: i !== 2, name: ['Corrente', 'Poupança', 'Antiga 8745'][i], type: 'BANK', color: 'blue', icon: 'wallet',
  _count: { transactions: i === 0 ? 2 : 1 } }));
const category = { id: 'food', name: 'Alimentação', type: 'EXPENSE', color: 'blue' };
const expense = { id: 'one', type: 'EXPENSE', accountId: '0', account: accounts[0], amount: 30,
  description: 'Café 9123', date: '2026-01-02T00:00:00Z', category, categoryId: category.id, notes: 'Nota 6732' };
const rows = [expense, { ...expense, id: 'two', amount: 20, accountId: '1', account: accounts[1], description: 'Mercado' },
  { ...expense, id: 'three', type: 'TRANSFER', date: new Date(2026, 0, 2).toISOString(), amount: 500, description: 'Reserva', category: null, categoryId: null }];
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));

// Mantém a view e seus efeitos reais; só a fronteira HTTP e o dispatcher são sintéticos.
async function exercise(run: (app: ReturnType<typeof controls>) => Promise<void>, target?: QuietTarget, locale: CanonicalLocale = 'pt') {
  const runtime = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const initial = useAppStore.getState();
  const original = globalThis.fetch;
  const requests: string[] = [];
  const puts: unknown[] = [];
  const data = { accounts, rows, monthly: rows, fail: '', status: 201, refresh: 0,
    statement: null as Promise<Response> | null, accountRead: null as Promise<Response> | null, posts: [] as unknown[] };
  const slots: unknown[] = [];
  const same = (a: unknown[], b: unknown[]) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  function render(component?: () => Element) {
    let cursor = 0;
    const effects: (() => void)[] = [];
    const previous = runtime.H;
    runtime.H = {
      useContext: (context: React.Context<unknown>) => context === AppIntlBridgeContext ? { locale, messages: getMessagesForLocale(locale) } : null,
      useState(value: unknown) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof value === 'function' ? value() : value;
        return [slots[i], (next: unknown) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
      },
      useRef: (current: unknown) => slots[cursor++] ??= { current },
      useDebugValue() {}, useId: () => 'test', useMemo: (make: () => unknown) => make(),
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useCallback(fn: unknown, deps: unknown[]) {
        const i = cursor++;
        const old = slots[i] as { deps: unknown[]; fn: unknown };
        if (old && same(old.deps, deps)) return old.fn;
        slots[i] = { deps, fn };
        return fn;
      },
      useLayoutEffect(fn: () => void) { effects.push(fn); },
      useEffect(fn: () => void, deps: unknown[]) {
        const i = cursor++;
        if (!same(slots[i] as unknown[], deps)) effects.push(fn);
        slots[i] = deps;
      },
    };
    try {
      const tree = component ? component() : AccountsView({ refreshCounter: data.refresh, onLaunchClose() {} });
      effects.forEach(effect => effect());
      return tree;
    } finally { runtime.H = previous; }
  }
  function controls() {
    function nodes() {
      const list: Element[] = [];
      const walk = (tree: ReactNode) => React.Children.forEach(tree, node => {
        if (!React.isValidElement<Element['props']>(node)) return;
        list.push(node);
        for (const key of ['children', 'actions', 'footer', 'controls', 'panel', 'description', 'recovery']) walk(node.props[key]);
      });
      walk(render());
      return list;
    }
    const by = (match: (e: Element) => boolean) => nodes().find(match)?.props;
    const click = (text: string) => by(e => e.props.onClick && React.Children.toArray(e.props.children).includes(text))?.onClick({ currentTarget: null });
    const transfer = () => by(e => e.type === AccountTransferDialog && e.props.open);
    const send = async () => {
      click('Transferir');
      for (const [field, value] of Object.entries({ fromAccountId: '0', toAccountId: '1', amount: '500,00' })) transfer()!.onFieldChange(field, value);
      await transfer()!.onSubmit();
      await settle();
    };
    const load = async () => {
      render(); await settle(); render(); await settle(); render(); await settle(); render();
    };
    const refresh = async () => { data.refresh++; await load(); };
    const dialog = () => by(node => node.type === FinanceFormDialogShell && node.props.open);
    const editNotes = () => {
      const fields = by(e => e.type === AccountTransactionFields)!;
      fields.onChange({ ...fields.value, notes: 'Nota nova' });
    };
    return { data, requests, puts, by, click, transfer, send, nodes, render, load, refresh, dialog, editNotes,
      html: () => renderWithIntl(render(), locale).replaceAll('\u00a0', ' ') };
  }
  try {
    useAppStore.setState({ currentView: 'accounts', target: target ?? null, selectedAccountId: target?.id ?? null, showValues: true });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      requests.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'PUT') {
        puts.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }
      if (init?.method === 'POST') {
        if (url === '/api/transfer') data.posts.push(JSON.parse(String(init.body)));
        if (url === '/api/transactions' && data.status === 201) {
          const body = JSON.parse(String(init.body));
          data.posts.push(body);
          const record = { ...body, id: 'new', account: accounts[0] };
          data.rows = [record, ...data.rows];
          data.accounts = [{ ...accounts[0], balance: 4488 }, ...accounts.slice(1)];
          return Response.json(record, { status: 201 });
        }
        if (data.status === 0) throw new Error('Conexão interrompida');
        if (data.status === 201) data.accounts = accounts.map((a, i) => ({ ...a, balance: [3999, 13001, 41][i] }));
        return Response.json({ error: 'Recusa' }, { status: data.status });
      }
      const accountId = new URL(url, 'http://localhost').searchParams.get('accountId');
      if (accountId && data.statement) return data.statement;
      if (url === '/api/accounts' && data.accountRead) return data.accountRead;
      if (data.fail && url.startsWith(data.fail)) return new Response(null, { status: 503 });
      return Response.json(url === '/api/accounts' ? data.accounts : url === '/api/categories' ? [category]
        : url.includes('?from=') ? data.monthly : data.rows.filter(row => !accountId || row.accountId === accountId));
    }) as typeof fetch;
    await run(controls());
  } finally { useAppStore.setState(initial, true); globalThis.fetch = original; }
}

const currentAccount = { view: 'accounts', id: '0' } as const;

// ReactDOM reconcilia as linhas reais. O host registra a identidade dos nós,
// não simula navegação de teclado ou dimensões do navegador.
test('R13 Extrato: V conserva o mesmo botão nativo de cada lançamento, inclusive TRANSFER', () => exercise(async app => {
  await app.load();
  const doc = Object.assign(new EventTarget(), {
    nodeType: 9,
    createElement: (tag: string): Host => new Host(tag),
    createElementNS: (ns: string, tag: string): Host => new Host(tag, ns),
    createTextNode: (text: string): Host => Object.assign(new Host('#text'), { nodeType: 3, nodeValue: text }),
  });
  class Host extends EventTarget {
    nodeType = 1;
    ownerDocument = doc;
    attributes = new Map<string, string>();
    children: Host[] = [];
    constructor(public tagName: string, public namespaceURI = 'http://www.w3.org/1999/xhtml') { super(); }
    get nodeName() { return this.tagName; }
    setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
    removeAttribute(name: string) { this.attributes.delete(name); }
    appendChild(child: Host) { this.children.push(child); }
    insertBefore(child: Host, next: Host) { this.children.splice(this.children.indexOf(next), 0, child); }
    removeChild(child: Host) { this.children.splice(this.children.indexOf(child), 1); }
    buttons(): Host[] { return this.attributes.has('aria-expanded') ? [this] : this.children.flatMap(n => n.buttons()); }
  }
  const container = doc.createElement('ul');
  const win = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const actEnv = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { document: doc, HTMLIFrameElement: class {} } });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  try {
    const root = createRoot(container as unknown as HTMLElement);
    const draw = async (visible: boolean) => {
      await React.act(() => {
        useAppStore.getState().setShowValues(visible);
        root.render(<IntlTestWrapper>{app.nodes().filter(n => n.type === FinanceRow)}</IntlTestWrapper>);
      });
      const buttons = container.buttons();
      expect(buttons.map(n => n.attributes.get('data-quiet-focus'))).toEqual(['transaction-one', 'transaction-three']);
      if (!visible) expect(app.html()).not.toMatch(/9123|6732|500,00|30,00/);
      return buttons;
    };
    try {
      const original = await draw(true);
      for (const visible of [false, true]) {
        const buttons = await draw(visible);
        expect(buttons.map((button, i) => button === original[i])).toEqual([true, true]);
      }
    } finally { await React.act(() => root.unmount()); }
  } finally {
    if (actEnv) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', actEnv);
    else Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
    if (win) Object.defineProperty(globalThis, 'window', win);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}, currentAccount));

test.each([true, false])('R12 Extrato: 31 linhas compostas têm 31 expansões nativas únicas (valores visíveis: %s)', visible => exercise(async app => {
  app.data.rows = [expense, rows[2], ...Array.from({ length: 29 }, (_, i) => ({
    ...expense, id: `extra-${i}`, description: `Despesa ${i}`, notes: '',
  }))];
  await app.load();
  const inspect = () => {
    // Examinar os botões materializados pelo FinanceRow, inclusive os slots públicos.
    const html = app.html();
    const lines: string[][] = [];
    const expanded: string[] = [];
    const selector = 'ul[aria-labelledby="account-transactions"] > li';
    new HTMLRewriter().on(selector, { element() { lines.push([]); } })
      .on(`${selector} button[aria-expanded]`, { element(button) {
        const id = button.getAttribute('data-quiet-focus')!;
        lines.at(-1)!.push(id);
        expect(button.hasAttribute('disabled')).toBe(false);
        expect(button.getAttribute('tabindex') ?? '0').toBe('0');
        if (button.getAttribute('aria-expanded') === 'true') expanded.push(id);
      } }).transform(html);
    expect(lines).toHaveLength(31);
    expect(lines.flat()).toHaveLength(31);
    expect(lines).toEqual(app.data.rows.map(tx => [`transaction-${tx.id}`]));
    expect(html.match(/data-quiet-focus="receipt-/g)).toHaveLength(31);
    expect(html.match(/aria-label="Editar transação /g)).toHaveLength(30);
    expect(html.match(/aria-label="Excluir transação /g)).toHaveLength(30);
    return { expanded, html };
  };
  const toggle = (id: string) => app.by(e => e.props['data-quiet-focus'] === `transaction-${id}`)!.onClick();
  useAppStore.getState().setShowValues(visible);
  expect(inspect().expanded).toEqual([]);
  toggle('one');
  const first = inspect();
  expect(first.expanded).toEqual(['transaction-one']);
  if (visible) expect(first.html).toContain('Nota 6732');
  else expect(first.html).not.toMatch(/Nota|6732|9123|500,00/);
  toggle('three');
  const transfer = inspect();
  expect(transfer.expanded).toEqual(['transaction-three']);
  expect(transfer.html).toContain('Para proteger as duas contas');
  expect(transfer.html).not.toMatch(/(Editar|Excluir) transação Reserva/);
  toggle('three');
  expect(inspect().expanded).toEqual([]);
  expect(app.requests.every(request => request.startsWith('GET '))).toBe(true);
}, currentAccount));

for (const transfer of [false, true]) {
  for (const exit of ['Escape', 'Cancelar']) for (const failed of [true, false]) {
    test(`R11 ${transfer ? 'Transferir' : 'Editar conta'}: ${exit} foca ${failed ? 'a recuperação após 503' : 'a origem disponível'} sem reenviar`, () => exercise(async app => {
      await app.load();
      const held = Promise.withResolvers<Response>();
      app.data.accountRead = held.promise;
      await app.refresh();
      const trigger = () => app.by(e => e.props['aria-label'] === (transfer ? 'Transferir' : 'Editar conta Corrente'))!;
      let focus = 'diálogo';
      const origin = { isConnected: true, disabled: false, matches: () => origin.disabled,
        focus() { if (!origin.disabled) focus = 'origem'; } };
      expect(trigger().disabled).toBe(false);
      trigger().onClick({ currentTarget: origin });
      held.resolve(failed ? new Response(null, { status: 503 }) : Response.json(accounts)); await settle();
      origin.disabled = trigger().disabled;
      expect(origin.disabled).toBe(failed);
      const shell = transfer ? app.render(() => AccountTransferDialog(app.transfer() as Parameters<typeof AccountTransferDialog>[0])).props : app.dialog()!;
      const beforeClose = app.requests.length;
      if (exit === 'Escape') shell.onOpenChange(false);
      else React.Children.forEach(shell.footer.props.children, node => {
        if (React.isValidElement<Element['props']>(node) && node.props['data-dialog-cancel']) node.props.onClick();
      });
      expect(app.dialog() ?? app.transfer()).toBeUndefined();
      if (failed) {
        const retry = app.by(e => e.props.children === 'Tentar novamente' && e.props.onClick)!;
        expect(retry.disabled).not.toBe(true);
        if (retry.ref) retry.ref.current = { isConnected: true, focus() { focus = 'releitura'; } };
      }
      focus = 'body';
      shell.onCloseAutoFocus(new Event('close'));
      expect(focus).toBe(failed ? 'releitura' : 'origem');
      expect(app.requests).toHaveLength(beforeClose);
      expect(app.requests.every(r => r.startsWith('GET'))).toBe(true);
    }, currentAccount));
  }

  test(`R10 ${transfer ? 'transferência' : 'edição de conta'}: recuperar a lista no diálogo sem trocar o alvo ou enviar`, () => exercise(async app => {
    await app.load();
    const initial = Promise.withResolvers<Response>();
    app.data.accountRead = initial.promise;
    await app.refresh();
    const draft = { fromAccountId: '0', toAccountId: '1', amount: '500,00', description: 'Viagem' };
    const name = () => app.by(e => e.props.id === 'account-name')!;
    if (transfer) {
      app.click('Transferir');
      for (const [field, value] of Object.entries(draft)) app.transfer()!.onFieldChange(field, value);
    } else {
      app.by(e => e.props['aria-label'] === 'Editar conta Corrente')!.onClick({ currentTarget: null });
      name().onChange({ target: { value: 'Renomeada' } });
    }
    const shell = () => {
      if (!transfer) return app.dialog()!;
      const props = app.transfer() as Parameters<typeof AccountTransferDialog>[0];
      return app.render(() => AccountTransferDialog(props)).props;
    };
    const button = (root: ReactNode, text: string): Element['props'] | undefined => {
      for (const node of React.Children.toArray(root)) {
        if (!React.isValidElement<Element['props']>(node)) continue;
        if (node.props.children === text) return node.props;
        const nested = button(node.props.children, text);
        if (nested) return nested;
      }
    };
    const submit = () => button(shell().footer, transfer ? 'Transferir' : 'Atualizar')!;
    const retry = () => button(shell().children, 'Tentar novamente')!;
    const beforeFailure = submit().onClick;
    initial.resolve(new Response(null, { status: 503 })); await settle();
    expect(submit().disabled).toBe(true);
    await beforeFailure();
    expect(app.requests.every(r => r.startsWith('GET'))).toBe(true);
    expect(renderWithIntl(shell().children)).toContain('role="alert"');
    await submit().onClick();
    const next = Promise.withResolvers<Response>(); app.data.accountRead = next.promise;
    retry().onClick(); await settle();
    expect(submit().disabled).toBe(true);
    next.resolve(Response.json(transfer ? [accounts[0], { ...accounts[1], isActive: false }, { ...accounts[2], isActive: true }] : accounts.slice(1)));
    await settle();
    expect(submit().disabled).toBe(true);
    expect(renderWithIntl(shell().children)).toContain('role="alert"');
    await submit().onClick();
    app.data.accountRead = null; app.data.accounts = [...accounts].reverse();
    await retry().onClick(); await settle();
    if (transfer) expect(app.transfer()!.form).toMatchObject(draft);
    else expect(name().value).toBe('Renomeada');
    expect(app.requests.every(r => r.startsWith('GET'))).toBe(true);
    expect(submit().disabled).toBe(false);
    await submit().onClick();
    if (transfer) expect(app.data.posts).toEqual([expect.objectContaining({ fromAccountId: '0', toAccountId: '1', amount: 500, description: 'Viagem' })]);
    else expect(app.puts).toEqual([{ id: '0', name: 'Renomeada' }]);
  }, currentAccount));
}

for (const timing of ['antes do', 'durante o']) {
  test(`R8 extrato 503 ${timing} preenchimento: registrar pela conta ativa e recuperar só por GET`, () => exercise(async app => {
    const held = Promise.withResolvers<Response>();
    app.data.fail = '/api/transactions?accountId=';
    if (timing === 'durante o') app.data.statement = held.promise;
    await app.load();
    app.click('Nova transação');
    const fields = () => app.by(e => e.type === AccountTransactionFields)!;
    const draft = { ...fields().value, amount: '12,00', description: 'Bilhete', notes: 'Rascunho' };
    fields().onChange(draft);
    held.resolve(new Response(null, { status: 503 })); app.data.statement = null; await settle();
    expect(fields().value).toEqual(draft);
    expect(renderWithIntl(app.dialog()!.children)).toContain('4.488,00');
    expect(app.by(e => e.props.children === 'Registrar')?.disabled).toBe(false);
    await app.click('Registrar'); await settle();
    expect(app.data.posts).toEqual([{ ...draft, amount: 12, accountId: '0' }]);
    expect(app.dialog()).toBeUndefined();
    expect(app.html()).toContain('Atualizar lista');
    app.data.fail = '';
    await app.by(e => e.type === QuietFeedback && e.props.status === 'readback')!.onReadback();
    expect(app.html()).toContain('Bilhete');
    expect(app.html()).toContain('4.488,00');
    expect(app.html()).not.toContain('Atualizar lista');
    expect(app.requests.filter(x => !x.startsWith('GET'))).toEqual(['POST /api/transactions']);
  }, currentAccount));
}

test('R8 primeira transação: o extrato vazio expira na confirmação até a releitura', () => exercise(async app => {
  app.data.rows = [];
  await app.load();
  expect(app.html()).toContain('Nenhuma transação registrada');
  app.click('Nova transação');
  const fields = app.by(e => e.type === AccountTransactionFields)!;
  fields.onChange({ ...fields.value, amount: '12,00', description: 'Bilhete' });
  const held = Promise.withResolvers<Response>();
  app.data.statement = held.promise;
  const writing = app.click('Registrar'); await settle();
  expect(app.html()).toContain('Atualizando a lista');
  expect(app.html()).not.toMatch(/Nenhuma transação registrada|R\$ 0,00/);
  held.resolve(new Response(null, { status: 503 })); await writing;
  expect(app.html()).toContain('Atualizar lista');
  app.data.statement = null;
  await app.by(e => e.type === QuietFeedback && e.props.status === 'readback')!.onReadback();
  expect(app.html()).toContain('Bilhete');
  expect(app.data.posts).toHaveLength(1);
}, currentAccount));

for (const source of ['contas', 'inativa', 'edição']) {
  test(`R8 ${source}: pré-condição indisponível bloqueia o envio e permite recuperar o rascunho`, () => exercise(async app => {
    await app.load();
    const edit = source === 'edição';
    if (edit) app.by(e => e.props['aria-label'] === 'Editar transação Café 9123')!.onClick({ currentTarget: null });
    else app.click('Nova transação');
    const fields = () => app.by(e => e.type === AccountTransactionFields)!;
    const draft = { ...fields().value, amount: '12,00', description: 'Bilhete', notes: 'Rascunho' };
    fields().onChange(draft);
    if (source === 'inativa') app.data.accounts = accounts.map(a => ({ ...a, isActive: false }));
    else app.data.fail = edit ? '/api/transactions?accountId=' : '/api/accounts';
    await app.refresh();
    const submit = () => app.by(e => e.props.children === (edit ? 'Salvar' : 'Registrar'))!;
    expect(submit().disabled).toBe(true);
    await submit().onClick();
    expect(app.requests.every(x => x.startsWith('GET'))).toBe(true);
    expect(renderWithIntl(app.dialog()!.children)).toContain('role="alert"');
    app.data.accounts = accounts; app.data.fail = '';
    await app.click('Tentar novamente'); await settle();
    expect(fields().value).toEqual(draft);
    expect(submit().disabled).toBe(false);
    await submit().onClick();
    expect(app.requests.filter(x => !x.startsWith('GET'))).toEqual([`${edit ? 'PUT' : 'POST'} /api/transactions`]);
  }, currentAccount));
}

test('CSV local baixa Blob com BOM, dia financeiro ISO e linha escapada', async () => {
  const posting = { ...expense, type: 'EXPENSE' as const, description: '= "origem"', date: '2026-02-04T03:00:00.000Z', civilDay: '2026-02-06' };
  const t = createFallbackTranslator(key => key, PT_OPERATIONS_MESSAGES.accounts);
  const anchor = { href: '', download: '', click: mock(() => {}) };
  const createElement = mock((_tag: string) => anchor);
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const createURL = spyOn(URL, 'createObjectURL');
  const revokeURL = spyOn(URL, 'revokeObjectURL');
  try {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement } });
    downloadStatement([posting], 'pt', t);
    await Bun.sleep(1100); // Aguarda a revogação agendada pelo helper real.

    expect(createElement.mock.calls).toEqual([['a']]);
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(anchor.download).toBe('extrato-filtrado.csv');
    expect(anchor.href).toStartWith('blob:');
    expect(revokeURL.mock.calls).toEqual([[anchor.href]]);
    expect(createURL).toHaveBeenCalledTimes(1);
    const uploaded = createURL.mock.calls[0]?.[0];
    expect(uploaded).toBeInstanceOf(Blob);
    if (!(uploaded instanceof Blob)) throw new Error('O download não recebeu um Blob');
    expect(uploaded.type).toBe('text/csv;charset=utf-8');
    const bytes = new Uint8Array(await uploaded.arrayBuffer());
    expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const samePayloadWithoutBom = new TextEncoder().encode(statementCSV([posting], 'pt', t));
    expect(Array.from(samePayloadWithoutBom.subarray(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.subarray(3)).toEqual(samePayloadWithoutBom);
    expect(new TextDecoder().decode(bytes).split('\r\n')).toEqual([
      '"Data";"Descrição";"Tipo";"Conta";"Categoria";"BRL"',
      `"2026-02-06";"'= ""origem""";"Despesa";"Corrente";"Alimentação";"R$\u00a030,00"`,
    ]);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    createURL.mockRestore();
    revokeURL.mockRestore();
  }
});

test.each([
  ['UTC', '2026-12-01T00:00:00.000Z', '2026-12-01', '01/12/2026'],
  ['Bahia', '2026-12-01T03:00:00.000Z', '2026-12-01', '01/12/2026'],
  ['Bahia histórico', '2026-12-01T00:00:00.000Z', '2026-11-30', '30/11/2026'],
] as const)('R2 F4 servidor %s prevalece sobre fuso do navegador: extrato, CSV, filtro e atividade', (_, date, civilDay, label) => exercise(async app => {
  const tx = { ...rows[2], type: 'TRANSFER' as const, date, civilDay };
  app.data.rows = [tx];
  await app.load();
  expect(app.html()).toContain(`${label} · Transferência registrada`);
  expect(statementCSV([tx], 'pt', key => key)).toContain(`"${civilDay}";"Reserva"`);
  const filters = () => app.by(e => e.type === QuietFilters)!;
  filters().onPanelOpen();
  for (const name of ['from', 'to']) app.by(e => e.props.name === name)!.onChange({ target: { value: civilDay } });
  filters().onApply();
  expect(filters().count).toBe(1);
  const activity = renderWithIntl(<QuietActivity range={{ from: civilDay, to: civilDay }} refreshCounter={0} showValues
    query={{ status: 'ready', data: { totalBalance: 0, totalCardBalance: 0, totalCardLimit: 0, monthIncome: 0, monthExpense: 0,
      recentTransactions: [tx], recentPurchases: [], accountBalances: [], expenseByCategory: [], monthlyTrend: [] } }} />, 'pt');
  expect(activity).toContain(`${label} · Transferência`);
}, currentAccount));

test.each([new Date(2026, 10, 1), new Date('2026-11-01T00:00:00Z')])('F4 transferência no extrato, filtro, CSV e atividade: %s', date => exercise(async app => {
  const tx = { ...rows[2], type: 'TRANSFER' as const, date: date.toISOString() };
  app.data.rows = [tx];
  const day = date.getDate() === 1 ? '2026-11-01' : '2026-10-31';
  const label = day === '2026-11-01' ? '01/11/2026' : '31/10/2026';
  await app.load();
  const activity = renderWithIntl(<QuietActivity range={{ from: day, to: day }} refreshCounter={0} showValues
    query={{ status: 'ready', data: { totalBalance: 0, totalCardBalance: 0, totalCardLimit: 0, monthIncome: 0, monthExpense: 0,
      recentTransactions: [tx], recentPurchases: [], accountBalances: [], expenseByCategory: [], monthlyTrend: [] } }} />, 'pt');
  expect(activity).toContain(`${label} · Transferência`);
  expect(statementCSV([tx], 'pt', key => key)).toContain(`"${day}";"Reserva"`);
  expect(app.html()).toContain(label);
  const filters = () => app.by(e => e.type === QuietFilters)!;
  filters().onPanelOpen();
  for (const name of ['from', 'to']) app.by(e => e.props.name === name)!.onChange({ target: { value: day } });
  filters().onApply();
  expect(filters().count).toBe(1);
}, currentAccount));

test('R1 a remoção da conta invalida o CSV aberto sem ampliar o recorte para todas as contas', () => exercise(async app => {
  await app.load();
  app.click('CSV deste recorte');
  expect(app.dialog()?.title).toBe('CSV deste recorte');
  const oldDownload = app.by(node => node.props.children === 'Baixar CSV')!.onClick;
  app.data.accounts = accounts.slice(1);
  await app.refresh();
  expect(app.dialog()).toBeUndefined();
  expect(app.html()).toContain('Registro indisponível');
  // Callback do diálogo antigo também precisa ser inerte (sem window/document neste processo).
  oldDownload();
  expect(app.requests.some(url => url.includes('export'))).toBe(false);
}, currentAccount));

test('R1 renomear não reativa nem restaura metadados substituídos durante o refresh', () => exercise(async app => {
  await app.load();
  app.by(e => e.props['aria-label'] === 'Editar conta Corrente')!.onClick({ currentTarget: null });
  app.by(e => e.props.id === 'account-name')!.onChange({ target: { value: 'Renomeada' } });
  app.data.accounts = [{ ...accounts[0], isActive: false, type: 'CASH', balance: 90, color: 'red', icon: 'cash' }];
  await app.refresh();
  await app.click('Atualizar');
  expect(app.puts).toEqual([{ id: '0', name: 'Renomeada' }]);
}, currentAccount));

test('R2 F4 editar notas conserva o dia recebido e omite a data original no PUT', () => exercise(async app => {
  const record = { ...expense, date: '2026-12-01T00:00:00.000Z', civilDay: '2026-11-30' };
  app.data.rows = [record];
  await app.load();
  app.by(e => e.props['aria-label'] === 'Editar transação Café 9123')!.onClick({ currentTarget: null });
  expect(app.by(e => e.type === AccountTransactionFields)?.value.date).toBe('2026-11-30');
  app.editNotes();
  await app.click('Salvar');
  expect(app.puts).toEqual([{ id: 'one', notes: 'Nota nova' }]);
}, currentAccount));

test('R1 editar apenas notas preserva descrição atualizada por outra sessão', () => exercise(async app => {
  await app.load();
  app.by(e => e.props['aria-label'] === 'Editar transação Café 9123')!.onClick({ currentTarget: null });
  app.editNotes();
  app.data.rows = [{ ...expense, description: 'Alteração concorrente' }];
  await app.refresh();
  await app.click('Salvar');
  expect(app.puts).toEqual([{ id: 'one', notes: 'Nota nova' }]);
}, currentAccount));

test.each(['pt', 'es', 'en'] as const)('R1 valor legado com três casas não é arredondado nem reenviado em %s', locale => exercise(async app => {
  app.data.rows = [{ ...expense, amount: 12.345 }];
  await app.load();
  const labels = getMessagesForLocale(locale).accounts;
  const edit = labels.detail.editTransactionAria.replace('{description}', expense.description);
  app.by(e => e.props['aria-label'] === edit)!.onClick({ currentTarget: null });
  app.editNotes();
  expect(app.by(e => e.type === AccountTransactionFields)?.value.amount).toBe(locale === 'en' ? '12.345' : '12,345');
  await app.click(labels.actions.save);
  expect(app.puts).toEqual([{ id: 'one', notes: 'Nota nova' }]);
}, currentAccount, locale));

test.each(['lista', 'extrato'])('R1 a busca de %s preserva digitação, remoção e privacidade ao alternar valores', kind => exercise(async app => {
  app.data.accounts = [{ ...accounts[0], name: 'Banco 9123' }, { ...accounts[1], name: 'Banco 9345' }];
  app.data.rows = [expense, { ...expense, id: 'other', description: 'Lanche 9345' }];
  await app.load();
  const filters = () => app.by(e => e.type === QuietFilters)!;
  const type = (key: string) => filters().onSearchChange(filters().search + key);
  const toggle = () => useAppStore.getState().toggleShowValues();
  toggle();
  type('9');
  expect(filters().count).toBe(2);
  type('1');
  expect(filters().count).toBe(1);
  expect(filters().search).not.toMatch(/\d/);
  expect(app.html()).not.toMatch(/9123|9345|6732/);
  toggle(); expect(filters().search).toBe('91'); toggle();
  filters().onSearchChange(filters().search.slice(0, -1));
  expect(filters().count).toBe(2);
  type('3');
  expect(filters().count).toBe(1);
  toggle(); expect(filters().search).toBe('93'); toggle();
  filters().onSearchChange('');
  expect(filters().count).toBe(2);
  toggle(); expect(filters().search).toBe('');
}, kind === 'extrato' ? currentAccount : undefined));

test.each([201, 503])('R1 transferência %s: ausência comprovada após leitura válida permite saída sem reenvio', status => exercise(async app => {
  await app.load(); app.data.status = status;
  app.data.fail = '/api/accounts';
  await app.send();
  const retry = () => app.by(e => e.type === QuietFeedback && ['readback', 'uncertain'].includes(e.props.status));
  expect(retry()).toBeDefined();
  app.data.fail = ''; app.data.accounts = accounts.slice(1);
  await retry()!.onReadback(); await settle();
  expect(retry()).toBeUndefined();
  expect(app.html()).toContain('Uma das contas da transferência não está mais disponível');
  if (status === 503) expect(app.html()).not.toContain('Gravado.');
  app.click('Nova conta');
  expect(app.dialog()?.title).toBe('Nova Conta');
  expect(app.requests.filter(x => x.startsWith('POST'))).toEqual(['POST /api/transfer']);
}));

test.each(['Nova transação', 'Editar transação Café 9123'])('R1 nome longo fica no corpo rolável de %s', trigger => exercise(async app => {
  const name = 'Conta muito longa '.repeat(100).trim();
  app.data.accounts = [{ ...accounts[0], name }];
  await app.load();
  app.by(e => e.props['aria-label'] === trigger)!.onClick({ currentTarget: null });
  const dialog = app.dialog()!;
  expect(dialog.description).not.toContain(name);
  expect(renderWithIntl(<>{dialog.children}</>, 'pt')).toContain(name);
}, currentAccount));

test('AC-STATEMENT distingue todas, ativas e saídas sem compras nem transferências; privacidade remove valores e nomes sensíveis', () => exercise(async app => {
  app.render(); await settle();
  expect(app.html()).toContain('17.041,00');
  expect(app.html()).toContain('17.000,00');
  expect(app.html()).toContain('50,00');
  expect(app.html()).toContain('Sem compras');
  useAppStore.getState().setShowValues(false);
  expect(app.html()).not.toMatch(/8745|17\.041|17\.000|50,00/);
  app.click('Transferir');
  expect(useAppStore.getState().revealRequest).not.toBeNull();
}));

test('erro de contas não é vazio; nova consulta distingue ausência e oferece cadastro', () => exercise(async app => {
  app.data.fail = '/api/accounts'; app.render(); await settle();
  expect(app.html()).not.toContain('Nenhuma conta cadastrada');
  expect(app.html()).toContain('Não foi possível');
  app.data.fail = ''; app.data.accounts = []; app.click('Tentar novamente'); await settle();
  expect(app.html()).toContain('Nenhuma conta cadastrada');
  expect(app.html()).toContain('Nova conta');
}));

test('falha mensal permite reler sem inventar zero', () => exercise(async app => {
  app.data.fail = '/api/transactions?from='; app.render(); await settle();
  expect(app.html()).toContain('Não foi possível carregar as saídas do mês');
  expect(app.html()).not.toContain('R$ 0,00');
  app.data.fail = ''; app.click('Tentar novamente'); await settle();
  expect(app.html()).toContain('50,00');
}));

test('categoria transversal, busca sem acentos, subtotal e recibo usam a mesma identidade', () => exercise(async app => {
  app.render(); await settle(); app.render(); await settle(); app.render(); await settle();
  expect(app.html()).toContain('Mercado');
  expect(app.html()).toContain('Café 9123');
  expect(app.html()).not.toContain('Reserva');
  const filters = () => app.by(e => e.type === QuietFilters)!;
  filters().onSearchChange('cafe');
  expect(app.html()).not.toContain('Mercado');
  expect(app.html()).toContain('-R$ 30,00');
  filters().onClear(); await settle();
  expect(app.html()).toContain('Reserva');
  const transfer = app.by(e => e.type === FinanceRow && e.props.amount === 500)!;
  expect(transfer.tone).toBe('neutral');
  expect(app.html()).not.toMatch(/(Editar|Excluir) transação Reserva/);
  app.by(e => e.props['data-quiet-focus'] === 'receipt-three')!.onClick();
  expect(useAppStore.getState().target).toEqual({ view: 'dashboard', tool: 'receipts', receiptType: 'transaction', id: 'three' });
}, { view: 'accounts', categoryId: 'food' }));

test('o filho da busca recebe foco somente após leitura da conta correta', () => exercise(async app => {
  app.render(); await settle(); app.render(); await settle(); app.render(); await settle();
  app.render(); // O efeito de consumo do alvo é posterior ao GET do extrato.
  const focused: string[] = [];
  const button = app.by(e => e.props['data-quiet-focus'] === 'transaction-three');
  expect(button).toBeDefined();
  button!.ref?.({ focus: () => focused.push('three') });
  expect(focused).toEqual(['three']);
  expect(useAppStore.getState().target).toBeNull();
  expect(useAppStore.getState().selectedAccountId).toBeNull();
}, { view: 'accounts', id: '0', childId: 'three' }));

test('o extrato mantém a barra de filtros ao mudar de conta e conserva a aba ao remover um chip', () => exercise(async app => {
  app.render(); await settle(); app.render(); await settle(); app.render(); await settle(); app.render();
  const filters = () => app.by(e => e.type === QuietFilters)!;
  filters().onTabChange('EXPENSE');
  expect(filters().count).toBe(1);
  filters().chips.find((chip: { key: string }) => chip.key === 'account').onRemove();
  expect(filters()?.tab).toBe('EXPENSE');
  expect(filters().count).toBeNull();
  await settle();
  expect(filters().count).toBe(2);
  expect(app.html()).not.toContain('Reserva');
  filters().onClear();
  expect(filters().count).toBe(3);
  expect(filters().chips).toHaveLength(0);
  filters().onPanelOpen();
  const field = (name: string, value: string) => app.by(e => e.props.name === name)!.onChange({ target: { value } });
  field('from', '2026-01-03');
  field('to', '2026-01-02');
  expect(filters().onApply()).toBe(false);
  field('from', '2026-01-02');
  field('category', '__none__');
  filters().onApply();
  expect(filters().count).toBe(1);
  expect(app.html()).toContain('Reserva');
  expect(app.html()).not.toContain('Café 9123');
}, { view: 'accounts', id: '0' }));

test('uma consulta em erro mantém o destino até a releitura, sem saldo de recorte inventado', () => exercise(async app => {
  app.data.fail = '/api/transactions?accountId=';
  app.render(); await settle(); app.render(); await settle(); app.render(); await settle(); app.render();
  expect(app.html()).toContain('Não foi possível carregar as transações');
  expect(useAppStore.getState().target?.childId).toBe('three');
  expect(app.html()).not.toContain('Resultado sem transferências');
  app.data.fail = '';
  await app.by(e => e.props.status === 'error')!.onRetry(); await settle(); app.render();
  expect(app.html()).toContain('Reserva');
  expect(useAppStore.getState().target).toBeNull();
}, { view: 'accounts', id: '0', childId: 'three' }));

for (const source of ['/api/accounts', '/api/transactions?accountId=']) {
  test(`R7 Contas: erro em ${source} mantém extrato identificado e sem excluir pela leitura anterior`, () => exercise(async app => {
    await app.load(); expect(app.html()).toContain('Café 9123');
    app.data.fail = source; await app.refresh();
    const html = app.html();
    expect(html).toContain('última leitura');
    expect(html).toContain('Café 9123');
    expect(html).toContain('30,00');
    expect(app.by(e => e.props['aria-label'] === 'Excluir transação Café 9123')?.disabled).toBe(true);
    app.data.fail = ''; await app.refresh();
    expect(app.html()).not.toContain('última leitura');
    expect(app.by(e => e.props['aria-label'] === 'Excluir transação Café 9123')?.disabled).not.toBe(true);
  }, currentAccount));
}

test('recusa preserva formulário e impede escrita com origem insuficiente', () => exercise(async app => {
  app.render(); await settle(); app.data.status = 400; await app.send();
  expect(app.transfer()?.form.amount).toBe('500,00');
  expect(app.transfer()?.rejected).toBe(true);
  app.transfer()!.onFieldChange('amount', '4500,01');
  await app.transfer()!.onSubmit();
  expect(app.requests.filter(x => x.startsWith('POST'))).toHaveLength(1);
}));

test('CSV protege fórmulas, conserva o dia civil e inclui somente as linhas do recorte em BRL', () => {
  for (const locale of ['pt', 'es', 'en']) {
    const csv = statementCSV([{ ...expense, type: 'EXPENSE', description: ' ="Olá";OK' }], locale, key => key);
    expect(csv).toContain('"\' =""Olá"";OK"');
    expect(csv).toContain('2026-01-02');
    expect(csv).toContain('BRL');
    expect(csv).not.toContain('Mercado');
  }
});

test('CSV de todas as transações identifica escopo e só abre prévia após revelar valores', () => exercise(async app => {
  app.render(); await settle();
  useAppStore.getState().setShowValues(false);
  const full = 'CSV de todas as transações';
  expect(app.html()).toContain(full);
  app.click(full);
  const store = useAppStore.getState();
  expect(store.revealRequest).not.toBeNull();
  expect(app.by(e => e.props.open && e.props.title === full)).toBeUndefined();
  store.resolveReveal(store.revealRequest!, true);
  expect(app.by(e => e.props.open && e.props.title === full)).toBeDefined();
  expect(app.requests.some(url => url.includes('export'))).toBe(false);
}));

test('busca não substitui o filho de outra conta pelo primeiro do extrato', () => exercise(async app => {
  app.render(); await settle(); app.render(); await settle(); app.render(); await settle();
  app.render();
  expect(app.html()).toContain('Registro indisponível');
  expect(useAppStore.getState().selectedAccountId).toBeNull();
  expect(useAppStore.getState().target).toBeNull();
  expect(app.html()).not.toContain('Mercado');
}, { view: 'accounts', id: '0', childId: 'two' }));

for (const status of [201, 0, 408, 503, 202]) {
  test(`transferência ${status}: conferir sem repetir gravação`, () => exercise(async app => {
    app.render(); await settle(); app.data.status = status;
    app.data.fail = '/api/accounts'; await app.send();
    const feedback = app.by(e => e.type === QuietFeedback && e.props.status === (status === 201 ? 'readback' : 'uncertain'));
    expect(feedback).toBeDefined();
    app.data.fail = ''; await feedback!.onReadback(); await settle();
    expect(app.requests.filter(x => x.startsWith('POST'))).toEqual(['POST /api/transfer']);
    if (status === 201) {
      expect(app.html()).toContain('3.999,00');
      expect(app.html()).toContain('13.001,00');
    } else expect(app.html()).toContain('Confira se a operação foi registrada');
  }));
}
