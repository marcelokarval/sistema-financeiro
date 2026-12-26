/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { getMessagesForLocale } from '@/i18n/messages';
import { renderWithIntl } from '@/test-utils/intl';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietHeading, QuietStrip, QuietTable } from '@/components/shared/quiet-layout';
import { useAppStore, type QuietTarget } from '@/lib/store';
import { CardsView } from './cards-view';
import { CardEditor, emptyCardForm, validateCardDraft } from './card-editor';
import { PurchasesView } from './purchases-view';
import { PurchaseEditor } from './purchase-editor';
import type { PurchaseRangeTarget } from './dashboard-query';
import { QuietEntryContext, type QuietEntry } from './sidebar';

const credit = { ...emptyCardForm, id: 'c', name: 'Platinum', lastFourDigits: '1000', creditLimit: 1000,
  currentBalance: 258, closingDay: 1, dueDay: 10, isActive: true,
  _count: { purchases: 1, transactions: 2, installmentPlans: 3, recurringTransactions: 4 } };
const debit = { ...credit, id: 'd', type: 'DEBIT', name: 'Débito 987,65', currentBalance: 987.65, creditLimit: 8000 };
const category = { id: 'food', name: 'Café', type: 'EXPENSE' };
const legacy = { id: 'old', merchant: 'Feira', cardId: 'c', card: credit, categoryId: category.id, category,
  date: '2026-11-19T01:15:00.000Z', totalAmount: 150, notes: 'Original', items: [], accountId: 'keep' };
const purchase = { id: 'new', merchant: ' =Café "987,65"', cardId: 'd', card: debit, categoryId: null, category: null,
  date: '2026-11-20T00:00:00.000Z', totalAmount: 120, notes: 'R$ 987,65',
  items: [{ id: 'rice', name: 'Arroz', quantity: 3, unitPrice: 40, totalPrice: 120 }] };
const range: PurchaseRangeTarget = { view: 'purchases', from: '2026-11-19', to: '2026-11-19' };
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
type Node = ReactElement<Record<string, any>>;
type Effect = () => void | (() => void);
type Deps = readonly unknown[];
type CardEditActivation = 'open-actions' | 'closed-actions-event';
const event = { currentTarget: { isConnected: true, focus() {} }, preventDefault() {} };
type Fixture = {
  read?: (url: string) => Promise<Response> | undefined;
  entry?: QuietEntry;
  back?: () => void;
};

// Dispatcher das suítes Quiet: callbacks reais da view, sem simular Radix, DOM ou o servidor.
async function exercise(target: QuietTarget, run: (ui: {
  get: (type: unknown) => Node;
  button: (name: string) => Node;
  editCard: (name: string, activation?: CardEditActivation) => void;
  html: () => string;
  reads: string[];
  writes: unknown[];
  reply: (fn: () => Promise<Response>) => void;
}) => Promise<void>, startEarly = false, fixture: Fixture = {}) {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const saved = useAppStore.getState(), original = globalThis.fetch;
  const hooks: any[] = [], reads: string[] = [], writes: unknown[] = [];
  const cleanups: Array<(() => void) | undefined> = [];
  const openDisclosures = new Set<string>();
  const ownerDocument: { activeElement: object | null } = { activeElement: null };
  let write = async () => Response.json({ id: 'new' });
  const sameDeps = (previous: Deps | undefined, next: Deps | undefined) =>
    previous && next && previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
  const render = (match?: (node: Node, disclosure?: Node) => boolean) => {
    const previous = react.H;
    let i = 0;
    const layoutEffects: (() => void)[] = [];
    const effects: (() => void)[] = [];
    function schedule(queue: (() => void)[], effect: Effect, deps?: Deps) {
      const key = i++;
      if (!sameDeps(hooks[key], deps)) queue.push(() => {
        cleanups[key]?.();
        cleanups[key] = effect() || undefined;
      });
      hooks[key] = deps;
    }
    function memo<T>(factory: () => T, deps?: Deps): T {
      const key = i++;
      if (!sameDeps(hooks[key]?.deps, deps)) hooks[key] = { deps, value: factory() };
      return hooks[key].value;
    }
    react.H = {
      useState(initial: any) {
        const key = i++;
        const state = hooks[key] ??= {
          value: typeof initial === 'function' ? initial() : initial,
          set(next: any) { state.value = typeof next === 'function' ? next(state.value) : next; },
        };
        return [state.value, state.set];
      },
      useRef: (current: unknown) => (hooks[i++] ??= { current }),
      useMemo: memo, useId: () => 'field', useDebugValue() {},
      useContext: (ctx: unknown) => ctx === AppIntlBridgeContext ? { locale: 'pt', messages: getMessagesForLocale('pt') }
        : ctx === QuietEntryContext ? fixture.entry ?? null : null,
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useCallback: (fn: unknown, deps: Deps) => memo(() => fn, deps),
      useLayoutEffect: (fn: Effect, deps?: Deps) => schedule(layoutEffects, fn, deps),
      useEffect: (fn: Effect, deps?: Deps) => schedule(effects, fn, deps),
    };
    function find(tree: ReactNode, disclosure?: Node): Node | undefined {
      for (const child of React.Children.toArray(tree)) {
        if (!React.isValidElement<Node['props']>(child) || child.props.open === false) continue;
        if (match?.(child, disclosure)) return child;
        const renderLeaf = child.type === QuietHeading || child.type === QuietTable || child.type === PurchaseEditor || child.type === CardEditor
          || (typeof child.type === 'function' && ['CardPurchaseRow', 'QuietPurchaseDetail', 'PurchaseItemsEditor'].includes(child.type.name));
        const content = renderLeaf ? (child.type as (p: any) => Node)(child.props) : child.props.children;
        const found = find(content, child.type === 'details' ? child : disclosure)
          ?? find(child.props.footer, disclosure) ?? find(child.props.panel, disclosure) ?? find(child.props.controls, disclosure);
        if (found) return found;
      }
    }
    try {
      const tree = target.view === 'cards' ? CardsView() : PurchasesView();
      if (fixture.back) {
        const back = React.Children.toArray(tree.props.children).find(child => React.isValidElement<Node['props']>(child)
          && React.Children.toArray(child.props.children).includes('Voltar para cartões')) as Node | undefined;
        if (back) back.props.ref.current = { focus: fixture.back };
      }
      const result = match ? find(tree)! : tree;
      layoutEffects.forEach(fn => fn());
      effects.forEach(fn => fn());
      return result;
    } finally { react.H = previous; }
  };
  function editCard(name: string, activation: CardEditActivation = 'open-actions') {
    let disclosure: Node | undefined;
    const button = render((node, ancestor) => {
      if (!node.props.onClick || node.props['aria-label'] !== `Editar cartão ${name}`) return false;
      disclosure = ancestor;
      return true;
    });
    if (!button) throw new Error(`Editar cartão ${name} ausente`);
    const summary = disclosure && React.Children.toArray(disclosure.props.children).find(
      (child): child is Node => React.isValidElement<Node['props']>(child) && child.type === 'summary');
    const label = summary?.props['aria-label'];
    if (disclosure && label !== `Mais ações de ${name}`) throw new Error(`Mais ações de ${name} ausente`);
    // A ativação nativa de summary abre o details sem callback React.
    if (label && activation === 'open-actions') openDisclosures.add(label);
    const currentTarget = {
      ownerDocument,
      isConnected: true,
      get disabled() { return Boolean(button.props.disabled); },
      getAttribute: (key: string) => button.props[key] == null ? null : String(button.props[key]),
      closest: (selector: string) => selector === 'details:not([open])' && disclosure
        && !disclosure.props.open && !openDisclosures.has(label) ? disclosure : null,
    };
    if (currentTarget.disabled) throw new Error(`Editar cartão ${name} desabilitado na fixture`);
    if (activation === 'closed-actions-event'
      && (!disclosure || currentTarget.closest('details:not([open])') !== disclosure)) {
      throw new Error(`Mais ações de ${name} deveria estar fechado na fixture`);
    }
    // Entregar o evento capturado à view mesmo com o disclosure fechado.
    button.props.onClick({ ...event, currentTarget });
  }
  try {
    saved.navigateTo(target);
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET') {
        writes.push([init.method, JSON.parse(String(init.body))]);
        return write();
      }
      reads.push(url);
      const custom = fixture.read?.(url);
      if (custom) return custom;
      if (url === '/api/cards') return Response.json([credit, debit]);
      if (url === '/api/categories') return Response.json([category]);
      if (url === '/api/purchases') return Response.json([purchase, legacy]);
      if (url === '/api/purchases?from=2026-11-19&to=2026-11-19' || url === '/api/purchases?cardId=d') return Response.json([purchase]);
      throw Error(url);
    }) as typeof fetch;
    render();
    if (!startEarly) { await tick(); render(); await tick(); }
    await run({ reads, writes, editCard, reply: fn => { write = fn; }, html: () => renderWithIntl(render(), 'pt'),
      get: type => render(node => node.type === type || node.props.id === type),
      button: name => render(node => node.props.onClick && (node.props['aria-label'] === name || React.Children.toArray(node.props.children).includes(name))),
    });
  } finally {
    cleanups.forEach(cleanup => cleanup?.());
    globalThis.fetch = original;
    useAppStore.setState(saved, true);
  }
}

test('AC-CARD: débito omite até os padrões de crédito ao trocar de tipo', () => {
  const result = validateCardDraft({ ...emptyCardForm, name: 'Banco', type: 'DEBIT', lastFourDigits: '1234',
    creditLimit: '-1', closingDay: '32', dueDay: '0' }, key => key);
  expect(result.ok).toBe(true);
  if (result.ok) for (const field of ['creditLimit', 'currentBalance', 'closingDay', 'dueDay']) expect(result.payload).not.toHaveProperty(field);
});

test('Cartão: confirmação identifica os vínculos que perdem a referência antes de excluir', async () => {
  await exercise({ view: 'cards' }, async ({ button, get, writes }) => {
    button('Excluir cartão Platinum').props.onClick(event);
    const description = renderWithIntl(<>{get(FinanceConfirmationDialogShell).props.description}</>);
    expect(description).toContain('Platinum');
    expect(description).toContain('Compras: 1');
    expect(description).toContain('Transações: 2');
    expect(description).toContain('Planos: 3');
    expect(description).toContain('Recorrências: 4');
    expect(writes).toEqual([]);
  });
});

test('Edição com troca explícita de cartão e duas linhas preserva notas, categoria e data sem reenvio', async () => {
  await exercise({ view: 'purchases', id: 'new' }, async ({ button, get, writes }) => {
    button(`Editar compra: ${purchase.merchant}`).props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onFieldChange('cardId', 'c');
    editor().onAddItem();
    editor().onItemChange(1, 'name', 'Feijão'); editor().onItemChange(1, 'unitPrice', '2,45');
    expect(editor().totalAmount).toBe(122.45);
    await editor().onSubmit();
    expect(writes).toEqual([['PUT', { id: 'new', cardId: 'c', totalAmount: 122.45,
      items: [{ name: 'Arroz', quantity: 3, unitPrice: 40, totalPrice: 120 }, { name: 'Feijão', quantity: 1, unitPrice: 2.45, totalPrice: 2.45 }] }]]);
  });
});

test('AC-CARD: totais excluem saldo legado; filtro do painel também seleciona a aba e o histórico real', async () => {
  await exercise({ view: 'cards' }, async ({ get, html }) => {
    expect(html()).not.toContain('1.245,65');
    expect(renderWithIntl(get(QuietStrip), 'pt')).toContain('742,00');
    get(QuietFilters).props.onPanelOpen();
    get('card-filter-type').props.onChange({ target: { value: 'DEBIT' } });
    get(QuietFilters).props.onApply();
    expect(get(QuietFilters).props.tab).toBe('DEBIT');
    expect(html()).not.toContain('Platinum');
    expect(html()).toContain('120,00');
  });
});

test('AC-CARD: cópia rejeitada não anuncia sucesso; histórico usa o ID do débito', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  let fail!: () => void;
  const held = new Promise<void>((_, reject) => { fail = () => reject(Error()); });
  held.catch(() => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => held } });
  try {
    await exercise({ view: 'cards', id: 'd' }, async ({ button, html }) => {
      button('Copiar final do cartão').props.onClick(event);
      expect(html()).not.toContain('Copiado');
      fail(); await tick();
      expect(html()).toContain('Não foi possível copiar');
      button('Ver compras deste cartão').props.onClick(event);
      expect(useAppStore.getState().target).toEqual({ view: 'purchases', cardId: 'd' });
    });
  } finally {
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

test('AC-ITEMS: prévia e POST incluem três unidades; valor sem nome não é somado nem descartado', async () => {
  await exercise({ view: 'purchases' }, async ({ button, get, writes }) => {
    const start = button('Nova compra');
    start.props.onClickCapture?.(event); start.props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onFieldChange('merchant', 'Teste');
    editor().onItemChange(0, 'name', 'Fruta');
    editor().onItemChange(0, 'quantity', '3');
    editor().onItemChange(0, 'unitPrice', '40');
    editor().onAddItem();
    editor().onItemChange(1, 'unitPrice', '20');
    expect(editor().totalAmount).toBe(120);
    await editor().onSubmit();
    expect(writes).toEqual([]);
    expect(get('purchase-item-name-1').props['aria-invalid']).toBe(true);
    expect(get('purchase-item-name-1').props['aria-describedby']).toBeTruthy();
    editor().onRemoveItem(1);
    await editor().onSubmit();
    expect(writes).toMatchObject([['POST', { totalAmount: 120, items: [{ name: 'Fruta', quantity: 3, unitPrice: 40, totalPrice: 120 }] }]]);
  });
});

test('AC-META: edição sem itens altera só a nota e conserva vínculos, total e instante por omissão', async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ button, get, writes }) => {
    const edit = button('Editar compra: Feira');
    edit.props.onClickCapture?.(event); edit.props.onClick(event);
    expect(get(PurchaseEditor).props.totalAmount).toBe(150);
    get(PurchaseEditor).props.onFieldChange('notes', 'Alterada');
    await get(PurchaseEditor).props.onSubmit();
    expect(writes).toEqual([['PUT', { id: 'old', notes: 'Alterada' }]]);
  });
});

test('AC-ITEMS: digitação fracionária preserva separador; quantidade fracionária não é truncada', async () => {
  await exercise({ view: 'purchases' }, async ({ button, get, writes }) => {
    const start = button('Nova compra');
    start.props.onClickCapture?.(event); start.props.onClick(event);
    const change = (id: string, value: string) => get('purchase-' + id).props.onChange({ target: { value } });
    change('merchant', 'Feira'); change('item-name-0', 'Uva'); change('item-price-0', '1,');
    expect(String(get('purchase-item-price-0').props.value)).toBe('1,');
    change('item-price-0', '1,05'); change('item-quantity-0', '3.5');
    await get(PurchaseEditor).props.onSubmit();
    expect(writes).toEqual([]);
    change('item-quantity-0', '3');
    expect(get(PurchaseEditor).props.totalAmount).toBe(3.15);
  });
});

for (const status of [408, 503, 202]) test(`Compras: ${status} exige conferência antes de outra gravação`, async () => {
  await exercise({ view: 'purchases' }, async ({ button, get, writes, reply }) => {
    const start = button('Nova compra');
    start.props.onClickCapture?.(event); start.props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onFieldChange('merchant', 'Teste');
    editor().onItemChange(0, 'name', 'Fruta'); editor().onItemChange(0, 'unitPrice', 10);
    reply(async () => new Response(null, { status }));
    await editor().onSubmit(); await editor().onSubmit();
    expect(writes).toHaveLength(1);
  });
});

test('AC-ITEMS: recorte da composição vem do servidor; ranking e arquivo seguem a coleção filtrada', async () => {
  await exercise(range, async ({ reads, get, button, html }) => {
    expect(reads).toContain('/api/purchases?from=2026-11-19&to=2026-11-19');
    expect(useAppStore.getState().target).toBeNull();
    expect(html()).toContain('270,00');
    expect(html()).not.toContain('Feira');
    expect(html()).toContain('Unidades · 3');
    button(`Filtrar por ${purchase.merchant}`).props.onClick(event);
    expect(get(QuietFilters).props.chips).toHaveLength(3);
    button('Exportar CSV').props.onClick(event);
    let csv: Blob | undefined;
    const original = URL.createObjectURL, doc = globalThis.document;
    try {
      URL.createObjectURL = blob => { csv = blob as Blob; return 'blob:test'; };
      globalThis.document = { createElement: () => ({ click() {} }) } as unknown as Document;
      button('Baixar CSV').props.onClick(event);
      const text = await csv?.text();
      expect(text).toContain('2026-11-20');
      expect(text).toContain(`"' =Café ""987,65"""`);
      expect(text).toContain('120,00');
      expect(text).not.toContain('Feira');
    } finally { URL.createObjectURL = original; globalThis.document = doc; }
  });
});

test('Filtros por cartão e categoria não se acumulam entre destinos; máscara protege texto e exportação', async () => {
  await exercise({ view: 'purchases', categoryId: 'food' }, async ({ get, html, button }) => {
    expect(get(QuietTable).props.rows.map((p: { id: string }) => p.id)).toEqual(['old']);
    useAppStore.getState().navigateTo({ view: 'purchases', cardId: 'd' });
    html(); await tick(); html();
    expect(get(QuietTable).props.rows.map((p: { id: string }) => p.id)).toEqual(['new']);
    useAppStore.setState({ showValues: false });
    expect(html()).not.toMatch(/987,65|120,00|270,00/);
    button('Exportar CSV').props.onClick(event);
    expect(useAppStore.getState().revealRequest).toBeTruthy();
  });
});

for (const view of ['cards', 'purchases'] as const) test(`${view}: digitação, correção e busca por dígitos permanecem privadas`, async () => {
  await exercise({ view }, async ({ get }) => {
    const filters = () => get(QuietFilters).props;
    useAppStore.setState({ showValues: false });
    for (const key of '987') filters().onSearchChange(filters().search + key);
    expect(filters().search).not.toMatch(/\d/);
    expect(get(QuietTable)?.props.rows.map((p: { id: string }) => p.id)).toEqual([view === 'cards' ? 'd' : 'new']);
    filters().onSearchChange(filters().search.slice(0, -1));
    useAppStore.setState({ showValues: true });
    expect(filters().search).toBe('98');
  });
});

for (const [buttonName, destination] of [['Ver recibo', { view: 'dashboard', tool: 'receipts', receiptType: 'purchase', id: 'old' }],
  ['Platinum', { view: 'cards', id: 'c' }]] as const) test(`Compra → ${buttonName}: só navega após liberar o foco do detalhe correto`, async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ get, button }) => {
    const modal = get(FinanceFormDialogShell);
    button(buttonName).props.onClick(event);
    expect(useAppStore.getState().target).toBeNull();
    modal.props.onCloseAutoFocus(event);
    expect(useAppStore.getState().target).toEqual(destination);
  });
});

test('Um retorno tardio não envia uma intenção de recibo depois de outro detalhe assumir o foco', async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ button, get }) => {
    const modal = get(FinanceFormDialogShell);
    button('Ver recibo').props.onClick(event);
    useAppStore.getState().navigateTo({ view: 'purchases', id: 'new' });
    get(QuietTable); await tick(); get(QuietTable);
    modal.props.onCloseAutoFocus(event);
    expect(useAppStore.getState().currentView).toBe('purchases');
    expect(renderWithIntl(get(FinanceFormDialogShell).props.children)).toContain('=Café &quot;987,65&quot;');
  });
});

test('PUT de cartão de crédito aceita saldo opcional ausente, sem convertê-lo em zero', () => {
  const result = validateCardDraft({ ...emptyCardForm, name: 'Banco', lastFourDigits: '1234', currentBalance: '', creditLimit: '1.234,56' }, key => key);
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.payload).not.toHaveProperty('currentBalance');
    expect(result.payload.creditLimit).toBe(1234.56);
  }
});

test('PUT de compra: a resposta de outro ID não vira atalho de sucesso', async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ button, get, html, reply }) => {
    button('Editar compra: Feira').props.onClick(event);
    get(PurchaseEditor).props.onFieldChange('notes', 'Nota da feira');
    reply(async () => Response.json(purchase));
    await get(PurchaseEditor).props.onSubmit();
    expect(html()).not.toContain('Ver compra');
  });
});

test('Um novo destino durante a gravação não deixa a resposta anterior fechar ou trocar a compra', async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ button, get, reply, writes }) => {
    button('Editar compra: Feira').props.onClick(event);
    const held = Promise.withResolvers<Response>();
    reply(() => held.promise);
    get(PurchaseEditor).props.onFieldChange('notes', 'Nota da feira');
    const send = get(PurchaseEditor).props.onSubmit;
    const result = send();
    useAppStore.getState().navigateTo({ view: 'purchases', id: 'new' });
    get(QuietTable); await tick(); get(QuietTable);
    held.resolve(Response.json(legacy)); await result;
    await send();
    expect(writes).toEqual([['PUT', { id: 'old', notes: 'Nota da feira' }]]);
    expect(renderWithIntl(get(FinanceFormDialogShell).props.children)).toContain('=Café &quot;987,65&quot;');
  });
});

test('Consulta inicial tardia por ID não substitui um novo rascunho', async () => {
  await exercise({ view: 'purchases', id: 'old' }, async ({ button, get }) => {
    button('Nova compra').props.onClick(event);
    get(PurchaseEditor).props.onFieldChange('merchant', 'Novo rascunho');
    await tick(); get(QuietTable);
    expect(get(PurchaseEditor)?.props.form.merchant).toBe('Novo rascunho');
    expect(useAppStore.getState().target).toBeNull();
  }, true);
});

const preciseCard = { ...credit, creditLimit: 999.995, currentBalance: 1.005 };
const precisePurchase = { ...purchase, totalAmount: 3.015,
  items: [{ ...purchase.items[0], unitPrice: 1.005, totalPrice: 3.015 }] };
const precise: Fixture = { read: url => url === '/api/cards' ? Promise.resolve(Response.json([preciseCard]))
  : url === '/api/purchases' ? Promise.resolve(Response.json([precisePurchase])) : undefined };

test('PUT nominal não altera limite e saldo Float com mais de dois decimais', async () => {
  await exercise({ view: 'cards' }, async ({ editCard, get, writes }) => {
    editCard('Platinum', 'closed-actions-event');
    expect(get(CardEditor)).toBeUndefined();
    expect(writes).toEqual([]);
    editCard('Platinum');
    get(CardEditor).props.onFieldChange('name', 'Novo nome');
    await get(CardEditor).props.onSubmit();
    expect(writes).toEqual([['PUT', { id: 'c', name: 'Novo nome' }]]);
  }, false, precise);
});

test('PUT de nota preserva itens 3 × 1,005 e total histórico, inclusive na prévia', async () => {
  await exercise({ view: 'purchases', id: 'new' }, async ({ button, get, writes }) => {
    button(`Editar compra: ${purchase.merchant}`).props.onClick(event);
    get(PurchaseEditor).props.onFieldChange('notes', 'Conferida');
    const preview = get(PurchaseEditor).props.totalAmount;
    await get(PurchaseEditor).props.onSubmit();
    expect({ preview, writes }).toEqual({ preview: 3.015, writes: [['PUT', { id: 'new', notes: 'Conferida' }]] });
  }, false, precise);
});

for (const { original, input, price, total, displayed } of [
  { original: { quantity: 3, unitPrice: 1.005, totalPrice: 3.015 }, input: '2,05', price: 2.05, total: 5.065, displayed: '5,07' },
  { original: { quantity: 1, unitPrice: 0.1, totalPrice: 0.1 }, input: '0,20', price: 0.2, total: 0.3, displayed: '0,30' },
  { original: { quantity: 1, unitPrice: 1e-7, totalPrice: 1e-7 }, input: '0,01', price: 0.01, total: 0.0100001, displayed: '0,01' },
]) test(`Soma decimal com histórico ${original.totalPrice} + ${input}: prévia em BRL e PUT preservam a mesma base`, async () => {
  const row = { ...purchase, totalAmount: original.totalPrice, items: [{ id: 'rice', name: 'Arroz', ...original }] };
  await exercise({ view: 'purchases', id: row.id }, async ({ button, get, writes }) => {
    button(`Editar compra: ${row.merchant}`).props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onAddItem();
    editor().onItemChange(1, 'name', 'Feijão');
    editor().onItemChange(1, 'unitPrice', input);
    const preview = editor().totalAmount;
    const footer = renderWithIntl(get(FinanceFormDialogShell).props.footer).replace(/\s/g, ' ');
    await editor().onSubmit();
    expect({ preview, writes }).toEqual({ preview: total, writes: [['PUT', { id: 'new', totalAmount: total, items: [
      { name: 'Arroz', ...original }, { name: 'Feijão', quantity: 1, unitPrice: price, totalPrice: price },
    ] }]] });
    expect(footer).toContain(`R$ ${displayed}`);
  }, false, { read: url => url === '/api/purchases' ? Promise.resolve(Response.json([row])) : undefined });
});

test('Soma decimal de várias linhas preservadas conserva a fração de centavo até o final', async () => {
  const rows = [
    { name: 'A', quantity: 1, unitPrice: 0.1, totalPrice: 0.1 },
    { name: 'B', quantity: 1, unitPrice: 0.2, totalPrice: 0.2 },
    { name: 'C', quantity: 1, unitPrice: 0.0049999, totalPrice: 0.0049999 },
  ];
  const row = { ...purchase, totalAmount: 0.3049999, items: rows.map(item => ({ ...item, id: item.name })) };
  await exercise({ view: 'purchases', id: row.id }, async ({ button, get, writes }) => {
    button(`Editar compra: ${row.merchant}`).props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onAddItem();
    editor().onItemChange(3, 'name', 'D');
    editor().onItemChange(3, 'unitPrice', '0,10');
    const preview = editor().totalAmount;
    await editor().onSubmit();
    expect({ preview, writes }).toEqual({ preview: 0.4049999, writes: [['PUT', { id: 'new', totalAmount: 0.4049999,
      items: [...rows, { name: 'D', quantity: 1, unitPrice: 0.1, totalPrice: 0.1 }] }]] });
  }, false, { read: url => url === '/api/purchases' ? Promise.resolve(Response.json([row])) : undefined });
});

test('Alterar preço exige centavos válidos e recalcula o total sobre a quantidade original', async () => {
  await exercise({ view: 'purchases', id: 'new' }, async ({ button, get, writes }) => {
    button(`Editar compra: ${purchase.merchant}`).props.onClick(event);
    const editor = () => get(PurchaseEditor).props;
    editor().onItemChange(0, 'unitPrice', '2,005');
    await editor().onSubmit();
    expect(writes).toHaveLength(0);
    editor().onItemChange(0, 'unitPrice', '2,01');
    expect(editor().totalAmount).toBe(6.03);
    await editor().onSubmit();
    expect(writes).toEqual([['PUT', { id: 'new', items: [{ name: 'Arroz', unitPrice: 2.01, quantity: 3, totalPrice: 6.03 }], totalAmount: 6.03 }]]);
  }, false, precise);
});

test('Alterar só o saldo exige valor válido e não reenvia limite de alta precisão', async () => {
  await exercise({ view: 'cards' }, async ({ editCard, get, writes }) => {
    editCard('Platinum');
    const editor = () => get(CardEditor).props;
    editor().onFieldChange('currentBalance', '2,005');
    await editor().onSubmit();
    expect(writes).toHaveLength(0);
    editor().onFieldChange('currentBalance', '2,01');
    await editor().onSubmit();
    expect(writes).toEqual([['PUT', { id: 'c', currentBalance: 2.01 }]]);
  }, false, precise);
});

function nestedButton(root: ReactNode, label: string): Node | undefined {
  for (const child of React.Children.toArray(root)) {
    if (!React.isValidElement<Node['props']>(child)) continue;
    if (child.props.onClick && React.Children.toArray(child.props.children).includes(label)) return child;
    const found = nestedButton(child.props.children, label);
    if (found) return found;
  }
}

for (const view of ['cards', 'purchases'] as const) {
  const isCard = view === 'cards';
  const resource = `/api/${view}`;
  const component = isCard ? CardEditor : PurchaseEditor;
  const id = isCard ? 'c' : 'old';
  const original = isCard ? credit : legacy;
  const field = isCard ? 'name' : 'notes';
  const edit = isCard ? 'Editar cartão Platinum' : 'Editar compra: Feira';
  const retry = isCard ? 'Tentar novamente' : 'Tentar atualizar lista';

  test(`${view}: consumo da própria intenção durante POST não deixa repetir cadastro confirmado`, async () => {
    const initial = Promise.withResolvers<Response>();
    let first = true;
    await exercise({ view, id }, async ({ button, get, writes, reply }) => {
      const held = Promise.withResolvers<Response>();
      reply(() => held.promise);
      button(isCard ? 'Novo cartão' : 'Nova compra').props.onClick(event);
      const editor = () => get(component)?.props;
      if (isCard) {
        editor().onFieldChange('name', 'Pré-pago'); editor().onFieldChange('lastFourDigits', '0042');
      } else {
        editor().onFieldChange('merchant', 'Mercado'); editor().onItemChange(0, 'name', 'Fruta'); editor().onItemChange(0, 'unitPrice', '1');
      }
      const submit = editor().onSubmit;
      const result = submit();
      expect(writes).toHaveLength(1);
      initial.resolve(Response.json([original])); await tick(); get(QuietTable);
      expect(useAppStore.getState().target).toBeNull();
      expect(editor().pending).toBe(true);
      held.resolve(Response.json({ id: 'added' }, { status: 201 })); await result;
      const after = editor();
      if (after && !after.blocked) await after.onSubmit();
      await submit();
      expect({ count: writes.length, open: Boolean(after) }).toEqual({ count: 1, open: false });
    }, true, { read: url => { if (first && url === resource) { first = false; return initial.promise; } } });
  });

  for (const changed of [false, true]) test(`${view}: GET 503 em edição bloqueia gravação e permite reler no diálogo · ${changed ? 'versão mudou' : 'mesma versão'}`, async () => {
    let response = () => Response.json([{ ...original, updatedAt: 'A' }]);
    await exercise({ view, id }, async ({ button, editCard, get, writes, reads }) => {
      if (isCard) editCard('Platinum');
      else button(edit).props.onClick(event);
      const editor = () => get(component).props;
      editor().onFieldChange(field, 'Rascunho');
      const previousSubmit = editor().onSubmit;
      response = () => new Response(null, { status: 503 });
      useAppStore.getState().refresh(); get(component); await tick();
      expect(editor().blocked).toBe(true);
      await previousSubmit();
      expect(writes).toHaveLength(0);
      await editor().onSubmit();
      expect(writes).toEqual([]);
      const modal = get(FinanceFormDialogShell).props;
      const control = nestedButton(<>{modal.children}{modal.footer}</>, retry);
      expect(control).toBeDefined();
      const count = reads.filter(url => url === resource).length;
      response = () => Response.json([{ ...original, updatedAt: changed ? 'B' : 'A' }]);
      const pending = control!.props.onClick(event);
      expect(editor().blocked).toBe(true);
      await pending; await tick();
      expect(reads.filter(url => url === resource)).toHaveLength(count + 1);
      expect(writes).toHaveLength(0);
      expect(editor().form[field]).toBe('Rascunho');
      expect(editor().blocked).toBe(changed);
      await previousSubmit();
      expect(writes).toHaveLength(0);
      await editor().onSubmit();
      expect(writes).toEqual(changed ? [] : [['PUT', { id, [field]: 'Rascunho' }]]);
    }, false, { read: url => url === resource ? Promise.resolve(response()) : undefined });
  });
}

for (const later of [false, true]) test(`Nova intenção de busca no mesmo intervalo relê a coleção · ${later ? 'nova abertura prevalece' : 'novo registro disponível'}`, async () => {
  const held = Promise.withResolvers<Response>();
  let next = false;
  await exercise({ view: 'purchases' }, async ({ button, get, reads }) => {
    next = true;
    useAppStore.getState().navigateTo({ view: 'purchases', id: 'fresh' });
    get(QuietTable);
    expect(reads.filter(url => url === '/api/purchases')).toHaveLength(2);
    expect(useAppStore.getState().target?.id).toBe('fresh');
    if (later) {
      button('Nova compra').props.onClick(event);
      get(PurchaseEditor).props.onFieldChange('merchant', 'B');
    }
    held.resolve(Response.json([{ ...purchase, id: 'fresh', merchant: 'Recém-chegada' }])); await tick(); get(QuietTable);
    expect(useAppStore.getState().target).toBeNull();
    if (later) expect(get(PurchaseEditor).props.form.merchant).toBe('B');
    else expect(button('Editar compra: Recém-chegada')).toBeDefined();
  }, false, { read: url => next && url === '/api/purchases' ? held.promise : undefined });
});

test.each(['lista', 'd'])('F5 busca por A → lista → %s → lateral → voltar com GET tardio respeita a última escolha sem origem em main', async choice => {
  const entry: QuietEntry = { target: { view: 'cards', id: 'c' }, top: 0, filters: new Map() };
  await exercise(entry.target, async ({ button }) => {
    expect(button('Ver compras deste cartão').props['data-quiet-focus']).toBe('card-history-c');
    button('Voltar para cartões').props.onClick(event);
    if (choice === 'd') button('Abrir cartão Débito 987,65').props.onClick(event);
    button('Ver compras deste cartão');
    expect(entry.filters.get('card-detail')).toBe(choice === 'd' ? 'd' : '');
    expect(entry.focus).toBeUndefined();
    useAppStore.getState().navigateTo({ view: 'dashboard' });
  }, false, { entry });

  const held = Promise.withResolvers<Response>();
  const focus: string[] = [];
  await exercise(entry.target, async ({ get, button, reads }) => {
    focus.push('Resumo');
    held.resolve(Response.json([credit, debit])); await tick();
    get(QuietHeading); await tick(); get(QuietHeading);
    if (choice === 'd') expect(button('Ver compras deste cartão').props['data-quiet-focus']).toBe('card-history-d');
    else expect(button('Ver compras deste cartão')).toBeUndefined();
    expect(reads).not.toContain('/api/purchases?cardId=c');
    expect(focus).toEqual(['Resumo']);
  }, true, { entry, back: () => focus.push('Voltar'), read: url => url === '/api/cards' ? held.promise : undefined });
});

test.each([false, true])('3.1 Voltar de Ver compras deste cartão com GET tardio deixa o foco para o shell (foco movido: %s)', async moved => {
  const entry: QuietEntry = { target: { view: 'cards' }, top: 0, filters: new Map() };
  await exercise(entry.target, async ({ button }) => {
    button('Abrir cartão Débito 987,65').props.onClick(event);
    const history = button('Ver compras deste cartão');
    entry.focus = history.props['data-quiet-focus'];
    expect(entry.focus).toBe('card-history-d');
    history.props.onClick(event);
    expect(useAppStore.getState().target).toEqual({ view: 'purchases', cardId: 'd' });
  }, false, { entry });

  const held = Promise.withResolvers<Response>();
  let focus = 'Cartões';
  await exercise(entry.target, async ({ get, button, reads }) => {
    expect(reads).toEqual(['/api/cards']);
    expect(button('Ver compras deste cartão')).toBeUndefined();
    if (moved) focus = 'Resumo';
    held.resolve(Response.json([credit, debit])); await tick();
    get(QuietHeading);
    expect(button('Ver compras deste cartão').props['data-quiet-focus']).toBe('card-history-d');
    await tick(); get(QuietHeading);
    // A view não deve deslocar o foco nem antes nem depois de o shell encontrar a origem.
    expect(focus).toBe(moved ? 'Resumo' : 'Cartões');
  }, true, { entry, back: () => { focus = 'Voltar para cartões'; }, read: url => url === '/api/cards' ? held.promise : undefined });
});

test('3.1 Voltar de Compras restaura o último cartão visitado mesmo se a entrada começou em outro cartão', async () => {
  const entry: QuietEntry = { target: { view: 'cards', id: 'c' }, focus: 'card-history-d', top: 0,
    filters: new Map([['card-detail', 'd']]) };
  const focused: string[] = [];
  await exercise(entry.target, async ({ button }) => {
    expect(button('Ver compras deste cartão').props['data-quiet-focus']).toBe('card-history-d');
    expect(focused).toEqual([]);
  }, false, { entry, back: () => focused.push('voltar') });
});

test('Voltar ao histórico expandido reserva o foco para o controle da compra até a resposta tardia', async () => {
  const held = Promise.withResolvers<Response>();
  const focused: string[] = [];
  const entry: QuietEntry = { target: { view: 'cards', id: 'd' }, focus: 'card-purchase-new', top: 220,
    filters: new Map([['card-detail', 'd'], ['card-purchase', 'new']]) };
  await exercise(entry.target, async ({ get, button }) => {
    get(QuietHeading);
    expect(focused).toEqual([]);
    focused.push('interação posterior');
    held.resolve(Response.json([purchase])); await tick();
    expect(button('Abrir compra').props['data-quiet-focus']).toBe('card-purchase-new');
    expect(focused).toEqual(['interação posterior']);
  }, false, { entry, back: () => focused.push('voltar'), read: url => url === '/api/purchases?cardId=d' ? held.promise : undefined });
});

test('Abertura direta comum do cartão mantém foco em Voltar', async () => {
  const focused: string[] = [];
  await exercise({ view: 'cards', id: 'c' }, async ({ get }) => {
    get(QuietHeading); expect(focused).toEqual(['voltar']);
  }, false, { back: () => focused.push('voltar') });
});

test('Nome extenso fica integral no corpo rolável do detalhe e o recibo continua no rodapé', async () => {
  const merchant = 'Estabelecimento'.repeat(250);
  await exercise({ view: 'purchases', id: 'new' }, async ({ get }) => {
    const modal = get(FinanceFormDialogShell).props;
    expect(modal.title.length).toBeLessThan(50);
    expect(renderWithIntl(<>{modal.description}</>)).not.toContain(merchant);
    expect(renderWithIntl(modal.children)).toContain(merchant);
    expect(renderWithIntl(modal.footer)).toContain('Ver recibo');
    expect(nestedButton(modal.footer, 'Ver recibo')).toBeDefined();
  }, false, { read: url => url === '/api/purchases' ? Promise.resolve(Response.json([{ ...purchase, merchant }])) : undefined });
});

test('Filtro sem categoria, ordenação e remoção de chip recompõem lista, ranking e totais', async () => {
  await exercise({ view: 'purchases' }, async ({ get, html }) => {
    const filters = () => get(QuietFilters).props;
    filters().onPanelOpen();
    get('purchase-filter-categoryId').props.onChange({ target: { value: '0' } });
    get('purchase-filter-sort').props.onChange({ target: { value: '2' } });
    filters().onApply();
    expect(html()).not.toContain('Feira');
    expect(html()).toContain('120,00');
    expect(html()).toContain('270,00');
    filters().chips.find((chip: { key: string }) => chip.key === 'categoryId').onRemove();
    expect(get(QuietTable).props.rows.map((row: { id: string }) => row.id)).toEqual(['old', 'new']);
    expect(html()).toContain('Filtrar por Feira');
  });
});
