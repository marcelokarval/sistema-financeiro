/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { getMessagesForLocale } from '@/i18n/messages';
import type { CanonicalLocale } from '@/i18n/config';
import { FinanceFormDialogShell, FinanceConfirmationDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading, QuietTable } from '@/components/shared/quiet-layout';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { CategoriesView } from './categories-view';
import { CategoryEditor } from './category-editor';
import { bindQuietHistory, QuietEntryContext, type QuietEntry } from './sidebar';

const free = { transactions: 0, purchases: 0, monthlyBudgets: 0, recurringTransactions: 0,
  investments: 0, installmentPlans: 0, consortiums: 0, budgetGoals: 0 };
const category = (id: string, name: string, counts: Record<string, unknown>, type = 'EXPENSE') => ({
  id, name, _count: counts, type, icon: 'tag', color: '#64748b', isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
});
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
type Node = ReactElement<Record<string, any>>;
function find(tree: ReactNode, match: (node: Node) => boolean): Node | undefined {
  for (const child of React.Children.toArray(tree)) {
    if (!React.isValidElement<Node['props']>(child)) continue;
    if (match(child)) return child;
    const nested = find(child.props.children, match) ?? find(child.props.footer, match);
    if (nested) return nested;
  }
}

// Mesmo dispatcher sintético das demais telas: estado da view persiste entre eventos.
async function exercise(rows: ReturnType<typeof category>[], run: (ui: {
  render: () => Node;
  get: (type: unknown) => Node;
  button: (name: string) => Node;
  writes: unknown[];
  reads: string[];
  read: (fn: () => Promise<Response>) => void;
  write: (fn: () => Promise<Response>) => void;
  unmount: () => void;
}) => Promise<void>, targetId?: string, locale: CanonicalLocale = 'pt', entry?: () => QuietEntry | null) {
  const react = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
    .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const store = useAppStore.getState();
  const original = globalThis.fetch;
  const hooks: any[] = [], reads: string[] = [], writes: unknown[] = [];
  const cleanups = new Map<number, () => void>();
  const unmount = () => { cleanups.forEach(cleanup => cleanup()); cleanups.clear(); };
  let read = async () => Response.json(rows);
  let write = async () => Response.json({});
  const render = () => {
    const saved = react.H;
    let i = 0;
    const effects: (() => void)[] = [];
    function changed(deps: unknown[]) {
      const old = hooks[i];
      hooks[i++] = deps;
      return !old || deps.some((value, j) => value !== old[j]);
    }
    react.H = {
      useState(initial: any) {
        const key = i++;
        if (!(key in hooks)) hooks[key] = typeof initial === 'function' ? initial() : initial;
        return [hooks[key], (value: any) => { hooks[key] = typeof value === 'function' ? value(hooks[key]) : value; }];
      },
      useRef: (current: unknown) => (hooks[i++] ??= { current }),
      useMemo: (fn: () => unknown) => fn(),
      useContext: (ctx: unknown) => ctx === AppIntlBridgeContext ? { locale, messages: getMessagesForLocale(locale) }
        : ctx === QuietEntryContext ? entry?.() ?? null : null,
      useDebugValue() {}, useLayoutEffect(fn: () => void) { effects.push(fn); }, useId: () => 'field',
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useCallback(fn: unknown, deps: unknown[]) { const update = changed(deps); if (update) hooks[i] = fn; return hooks[i++]; },
      useEffect(fn: () => void | (() => void), deps: unknown[]) {
        const key = i;
        if (changed(deps)) effects.push(() => {
          cleanups.get(key)?.();
          const cleanup = fn();
          if (cleanup) cleanups.set(key, cleanup);
        });
      },
    };
    try {
      const tree = CategoriesView();
      const table = find(tree, n => n.type === QuietTable);
      const editor = find(tree, n => n.type === CategoryEditor && n.props.open);
      const result = <>{tree}{table && (QuietTable as (props: any) => Node)(table.props)}
        {editor && CategoryEditor(editor.props as React.ComponentProps<typeof CategoryEditor>)}</>;
      effects.forEach(fn => fn());
      return result;
    } finally { react.H = saved; }
  };
  try {
    store.navigateTo({ view: 'categories', id: targetId });
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (url !== '/api/categories') throw new Error(url);
      if (!init?.method || init.method === 'GET') { reads.push(url); return read(); }
      writes.push([init.method, JSON.parse(String(init.body))]);
      return write();
    }) as typeof fetch;
    render();
    await tick();
    render();
    await run({ render, writes, reads, unmount, read: fn => { read = fn; }, write: fn => { write = fn; },
      get: type => find(render(), n => n.type === type && n.props.open !== false)!,
      button: name => find(render(), n => n.props.onClick && (n.props['aria-label'] === name || n.props.children === name))!,
    });
  } finally { unmount(); globalThis.fetch = original; useAppStore.setState(store, true); }
}

const click = { currentTarget: { isConnected: true, focus() {} }, preventDefault() {} };
for (const relation of Object.keys(free)) {
  test(`Vínculo isolado de ${relation} protege tipo e exclusão, mas permite renomear`, async () => {
    await exercise([category('b', 'Casa', { ...free, [relation]: 1 })], async ({ get, button, writes }) => {
      expect(button('Excluir categoria: Casa')?.props.disabled).toBe(true);
      const html = renderWithIntl(get(FinanceFormDialogShell).props.children, 'pt');
      expect(html).toContain('Limites mensais');
      expect(html).toContain('Metas de orçamento');
      expect(html).toContain('Há vínculos');
      button('Editar categoria: Casa').props.onClick(click);
      const editor = get(CategoryEditor);
      const select = find(get(FinanceFormDialogShell), n => Boolean(n.props.onValueChange));
      expect(select?.props.disabled).toBe(true);
      editor.props.onFieldChange('name', 'Residência');
      await get(CategoryEditor).props.onSubmit();
      expect(writes).toEqual([['PUT', { id: 'b', name: 'Residência', icon: 'tag', color: '#64748b' }]]);
    }, 'b');
  });
}

test('Contagem parcial não é zero; reconsulta e só libera após oito zeros verificados', async () => {
  await exercise([category('x', 'Casa', { transactions: 0, purchases: 0 })], async ({ get, read, reads, button }) => {
    expect(button('Excluir categoria: Casa')?.props.disabled).toBe(true);
    expect(renderWithIntl(get(FinanceFormDialogShell).props.children, 'pt')).toContain('Indisponível');
    read(async () => Response.json([category('x', 'Casa', free)]));
    button('Conferir vínculos').props.onClick(click);
    await tick();
    expect(reads.length).toBeGreaterThan(1);
    expect(button('Excluir categoria: Casa').props.disabled).toBeFalsy();
  }, 'x');
});

test('Confirmação identifica a categoria livre e exclui somente o ID selecionado', async () => {
  await exercise([category('a', 'Outra', free), category('b', 'Casa', free)], async ({ get, button, writes }) => {
    expect(useAppStore.getState().target).toBeNull();
    expect(renderWithIntl(<>{get(FinanceFormDialogShell).props.children}</>)).toContain('Casa');
    button('Excluir categoria: Casa').props.onClick(click);
    const confirm = get(FinanceConfirmationDialogShell);
    expect(renderWithIntl(<>{confirm.props.description}</>, 'pt')).toContain('Casa');
    await button('Excluir').props.onClick(click);
    expect(writes).toEqual([['DELETE', { id: 'b' }]]);
  }, 'b');
});

for (const [label, view] of [['Ver transações', 'accounts'], ['Ver compras', 'purchases']] as const) {
  test(`${label}: fecha, restaura a origem em main e só então navega; Voltar recupera o controle e os filtros`, async () => {
    let entry: QuietEntry | null = null;
    await exercise([category('a', 'Outra', free), category('b', 'Casa', free)], async ({ render, get, button }) => {
      let trapped = true;
      const document = { activeElement: null as unknown, querySelector: () => ({
        scrollTop: 92, contains: (node: unknown) => node === origin,
      }) };
      const origin = { isConnected: true, focus() { if (!trapped) document.activeElement = origin; },
        closest: () => ({ dataset: { quietFocus: trigger.props['data-quiet-focus'] } }) };
      const location = { hash: '#categorias' };
      const history = { state: {}, replaceState(state: object) { this.state = state; },
        pushState(state: object, _: string, hash: string) { this.state = state; location.hash = hash; } };
      const host = Object.assign(new EventTarget(), { location, history, document });
      const dispose = bindQuietHistory(host as unknown as Window, value => { entry = value; });
      const first = history.state;
      let trigger!: Node;
      try {
        render();
        await tick();
        get(QuietFilters).props.onSearchChange('cas');
        get(QuietFilters).props.onTabChange('EXPENSE');
        trigger = button('Vínculos: Casa');
        trigger.props.onClick({ currentTarget: origin });
        const modal = get(FinanceFormDialogShell);
        button(label).props.onClick(click);
        expect(useAppStore.getState().currentView).toBe('categories');
        expect(get(FinanceFormDialogShell)).toBeUndefined();
        trapped = false;
        modal.props.onCloseAutoFocus(click);
        expect(useAppStore.getState().target).toEqual({ view, categoryId: 'b' });
        history.state = first;
        location.hash = '#categorias';
        host.dispatchEvent(new Event('popstate'));
        expect(entry!.focus).toBe('category-links-b');
        expect(entry!.filters.get('categories')).toMatchObject({ search: 'cas', type: 'EXPENSE' });
        modal.props.onCloseAutoFocus(click);
        expect(useAppStore.getState().currentView).toBe('categories');
      } finally { dispose(); }
    }, undefined, 'pt', () => entry);
  });

  test(`${label}: consumir a busca pendente antes do fechamento preserva o foco e o destino manual`, async () => {
    const rows = [category('a', 'Busca', free), category('b', 'Casa', free)];
    await exercise(rows, async ({ render, read, get, button }) => {
      let resolve!: (value: Response) => void;
      read(() => new Promise<Response>(done => { resolve = done; }));
      useAppStore.getState().navigateTo({ view: 'categories', id: 'a' });
      render();
      const steps: string[] = [];
      const origin = { isConnected: true, focus() { steps.push('focus'); } };
      button('Vínculos: Casa').props.onClick({ currentTarget: origin });
      const modal = get(FinanceFormDialogShell);
      button(label).props.onClick(click);
      expect(get(FinanceFormDialogShell)).toBeUndefined();
      resolve(Response.json(rows));
      await tick();
      expect(useAppStore.getState().target).toBeNull();
      expect(get(FinanceFormDialogShell)).toBeUndefined();
      const unsubscribe = useAppStore.subscribe(state => steps.push(state.currentView));
      try { modal.props.onCloseAutoFocus(click); } finally { unsubscribe(); }
      expect(steps).toEqual(['focus', view]);
      expect(useAppStore.getState().target).toEqual({ view, categoryId: 'b' });
    });
  });
}

test('Navegação posterior já consumida não devolve validade ao fechamento anterior', async () => {
  await exercise([category('a', 'Casa', free)], async ({ get, button, render }) => {
    let focused = false;
    button('Vínculos: Casa').props.onClick({ currentTarget: { isConnected: true, focus() { focused = true; } } });
    const previous = get(FinanceFormDialogShell);
    button('Ver compras').props.onClick(click);
    useAppStore.getState().navigateTo({ view: 'categories' });
    render();
    await tick();
    expect(useAppStore.getState().target).toBeNull();
    previous.props.onCloseAutoFocus(click);
    expect(focused).toBe(false);
    expect(useAppStore.getState().currentView).toBe('categories');
  });
});

test('Fechamento antigo não encaminha a outro destino após uma nova abertura', async () => {
  await exercise([category('a', 'Casa', free)], async ({ get, button }) => {
    const previous = get(FinanceFormDialogShell);
    button('Ver compras').props.onClick(click);
    get(QuietHeading).props.actions.props.onClick(click);
    get(CategoryEditor).props.onCancel();
    previous.props.onCloseAutoFocus(click);
    expect(useAppStore.getState().currentView).toBe('categories');
  }, 'a');
});

test('Nome extenso fica integral no corpo rolável, fora do cabeçalho e do rodapé fixos', async () => {
  const name = 'Categoria '.repeat(200) + 'Fim';
  await exercise([category('a', name, free)], async ({ get, button }) => {
    const dialog = get(FinanceFormDialogShell).props;
    expect(dialog.title).toBe('Vínculos');
    expect(dialog.description).not.toContain(name);
    expect(renderWithIntl(<>{dialog.children}</>)).toContain(name);
    expect(dialog.closeLabel).toBe('Fechar vínculos');
    expect(button(`Editar categoria: ${name}`).props.disabled).toBeFalsy();
    expect(button(`Excluir categoria: ${name}`).props.disabled).toBeFalsy();
  }, 'a');
});

test('Busca global pendente não substitui Nova categoria nem o rascunho, mesmo após nova leitura', async () => {
  const rows = [category('a', 'Casa', free)];
  await exercise(rows, async ({ render, read, get, writes }) => {
    let resolve!: (response: Response) => void;
    read(() => new Promise<Response>(done => { resolve = done; }));
    useAppStore.getState().navigateTo({ view: 'categories', id: 'a' });
    render();
    get(QuietHeading).props.actions.props.onClick(click);
    get(CategoryEditor).props.onFieldChange('name', 'Curso de música');
    resolve(Response.json(rows));
    await tick();
    expect(get(CategoryEditor)?.props.form.name).toBe('Curso de música');
    expect(useAppStore.getState().target).toBeNull();
    read(async () => Response.json(rows));
    useAppStore.getState().refresh();
    render();
    await tick();
    expect(get(CategoryEditor)?.props.form.name).toBe('Curso de música');
    expect(writes).toHaveLength(0);
  });
});

test('Destino ausente não abre a primeira linha; nome sem acento, tipo e maior uso respeitam as bases', async () => {
  await exercise([category('a', 'Água', { ...free, monthlyBudgets: 12 }),
    category('b', 'Salário', { ...free, transactions: 3 }, 'INCOME'),
    category('c', 'Zelo', { ...free, transactions: 1, purchases: 3 })], async ({ get }) => {
    expect(useAppStore.getState().target).toBeNull();
    expect(get(FinanceFormDialogShell)).toBeUndefined();
    const names = () => get(QuietTable).props.rows.map((row: { name: string }) => row.name);
    const filters = () => get(QuietFilters).props;
    filters().onPanelOpen();
    const sort = find(filters().panel, node => node.props.id === 'category-sort')!;
    sort.props.onChange({ currentTarget: { value: 'usage' } });
    filters().onApply();
    expect(names()).toEqual(['Zelo', 'Salário', 'Água']);
    filters().onTabChange('EXPENSE');
    expect(names()).toEqual(['Zelo', 'Água']);
    filters().onSearchChange('agua');
    expect(names()).toEqual(['Água']);
    filters().onClear();
    expect(names()).toEqual(['Água', 'Salário', 'Zelo']);
  }, 'ausente');
});

test('F6 Categorias: digitar 12, apagar e revelar conserva o recorte real', async () => {
  await exercise([category('a', 'Casa 1234', free), category('b', 'Loja 1345', free)], async ({ get, render }) => {
    const filters = () => get(QuietFilters).props;
    useAppStore.getState().setShowValues(false);
    filters().onSearchChange('1');
    filters().onSearchChange(filters().search + '2');
    expect(filters().search).toBe('••');
    expect(get(QuietTable).props.rows.map((row: { id: string }) => row.id)).toEqual(['a']);
    expect(renderWithIntl(render(), 'pt')).not.toMatch(/1234|1345/);
    filters().onSearchChange(filters().search.slice(0, -1));
    expect(filters().count).toBe(2);
    filters().onSearchChange(filters().search + '2');
    useAppStore.getState().setShowValues(true);
    expect(filters().search).toBe('12');
    expect(filters().count).toBe(1);
  });
});

test('Máscara protege nomes, busca, portais e ação de editar sem esconder vínculos', async () => {
  await exercise([category('x', 'Casa R$ 98,45', free)], async ({ get, render, button }) => {
    get(QuietFilters).props.onSearchChange('98,45');
    useAppStore.getState().setShowValues(false);
    const dialog = get(FinanceFormDialogShell);
    const markup = renderWithIntl(<>{render()}{dialog.props.title}{dialog.props.children}{dialog.props.footer}</>, 'pt');
    expect(markup).not.toContain('98,45');
    expect(markup).toContain('Limites mensais');
    button('Editar categoria: Casa R$ ••••••').props.onClick(click);
    expect(useAppStore.getState().revealRequest).not.toBeNull();
    expect(get(CategoryEditor)).toBeUndefined();
  }, 'x');
});

test('Releitura preserva o rascunho e impede enviar mudança de tipo se surgiu um limite', async () => {
  await exercise([category('b', 'Casa', free)], async ({ button, get, read, render, writes }) => {
    button('Editar categoria: Casa').props.onClick(click);
    const editor = () => get(CategoryEditor).props;
    editor().onFieldChange('name', 'Moradia');
    editor().onFieldChange('type', 'INCOME');
    expect(editor().form.type).toBe('INCOME');
    read(async () => Response.json([category('b', 'Casa', { ...free, monthlyBudgets: 1 })]));
    useAppStore.getState().refresh();
    render();
    await tick();
    expect(editor().form.name).toBe('Moradia');
    expect(editor().form.type).toBe('EXPENSE');
    await editor().onSubmit();
    expect(writes).toEqual([['PUT', { id: 'b', name: 'Moradia', icon: 'tag', color: '#64748b' }]]);
  }, 'b');
});

test('Destino mais recente sobrevive à leitura anterior e a erro recuperável', async () => {
  await exercise([category('a', 'Antiga', free)], async ({ get, render, read, button }) => {
    let resolve!: (value: Response) => void;
    read(() => new Promise<Response>(done => { resolve = done; }));
    const store = useAppStore.getState();
    store.navigateTo({ view: 'categories', id: 'a' });
    render();
    store.navigateTo({ view: 'categories', id: 'b' });
    read(async () => new Response(null, { status: 503 }));
    render();
    resolve(Response.json([category('a', 'Antiga', free)]));
    await tick();
    expect(useAppStore.getState().target?.id).toBe('b');
    expect(get(FinanceFormDialogShell)).toBeUndefined();
    read(async () => Response.json([category('b', 'Atual', free)]));
    button('Tentar atualizar lista').props.onClick(click);
    await tick();
    expect(renderWithIntl(<>{get(FinanceFormDialogShell).props.children}</>)).toContain('Atual');
    expect(useAppStore.getState().target).toBeNull();
  });
});

test('Gravação tardia de uma tela desmontada não consome o destino da próxima abertura', async () => {
  await exercise([category('a', 'Antiga', free)], async ({ button, get, write, unmount, reads }) => {
    let resolve!: (value: Response) => void;
    write(() => new Promise<Response>(done => { resolve = done; }));
    button('Editar categoria: Antiga').props.onClick(click);
    const pending = get(CategoryEditor).props.onSubmit();
    unmount();
    useAppStore.getState().navigateTo({ view: 'categories', id: 'b' });
    resolve(Response.json({}));
    await pending;
    expect(useAppStore.getState().target).toEqual({ view: 'categories', id: 'b' });
    expect(reads).toHaveLength(1);
  }, 'a');
});

for (const [locale, edit, limits] of [['pt', 'Editar categoria: Casa', 'Limites mensais'],
  ['es', 'Editar categoría: Casa', 'Límites mensuales'], ['en', 'Edit category: Casa', 'Monthly limits']] as const) {
  test(`${locale}: categoria livre permite troca explícita de tipo e mantém ícone e cor`, async () => {
    await exercise([category('a', 'Casa', free)], async ({ get, button, writes }) => {
      expect(renderWithIntl(get(FinanceFormDialogShell).props.children, locale)).toContain(limits);
      button(edit).props.onClick(click);
      get(CategoryEditor).props.onFieldChange('type', 'INCOME');
      await get(CategoryEditor).props.onSubmit();
      expect(writes).toEqual([['PUT', { id: 'a', type: 'INCOME', name: 'Casa', icon: 'tag', color: '#64748b' }]]);
    }, 'a', locale);
  });
}
