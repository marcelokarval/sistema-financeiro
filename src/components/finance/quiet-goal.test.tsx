import { expect, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading } from '@/components/shared/quiet-layout';
import { Button } from '@/components/ui/button';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { getMessagesForLocale } from '@/i18n/messages';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { SavingsContributionDialog } from './savings-contribution-dialog';
import { SavingsGoalEditor } from './savings-goal-editor';
import * as savings from './savings-view';

const goal = {
  id: 'a', name: 'Viagem', type: 'SAVINGS', targetAmount: 500, currentAmount: 200,
  monthlyContribution: 45, yieldRate: 12.5, description: 'Reserva R$ 123,45',
  targetDate: '2027-01-01T00:00:00.000Z', account: { id: 'ref', name: 'Banco 222,22' },
  accountId: 'ref', color: 'green', isCompleted: false, createdAt: '2026-01-01',
};
const unlinked = { ...goal, id: 'b', name: 'Férias', type: 'CDI', targetAmount: 900,
  account: null, accountId: null, targetDate: null };
const reached = { ...goal, id: 'c', name: 'Curso', currentAmount: 600, isCompleted: true };
type Element = ReactElement<Record<string, any>>;
function find(node: ReactNode, type: unknown, label?: string): Element | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Record<string, any>>(child)) continue;
    if (child.type === type && (!label || child.props.children === label)) return child;
    const nested = find(child.props.children, type, label);
    if (nested) return nested;
  }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

// O mesmo dispatcher leve usado nos testes de navegação; somente o transporte é simulado.
interface Harness {
  api: { read: () => Promise<Response>; write: () => Promise<Response> };
  requests: [string, string, any][];
  props: (type: unknown) => Element['props'] | undefined;
  render: (create?: () => Element) => Element;
  row: (id: string) => Element['props'];
  html: () => string;
}
async function exercise(run: (h: Harness) => Promise<void>, locale: 'pt' | 'es' | 'en' = 'pt',
  initial?: { id?: string; read: () => Promise<Response> }) {
  const dispatcher = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = dispatcher.H;
  const original = globalThis.fetch;
  const state: any[] = [], refs: { current: unknown }[] = [], deps: unknown[][] = [];
  const callbacks: { fn: unknown; deps: unknown[] }[] = [];
  const cleanups: (() => void)[] = [];
  const requests: [string, string, any][] = [];
  const api = { read: initial?.read ?? (async () => Response.json([goal, unlinked, reached])), write: async () => Response.json(goal) };
  function render(create: () => Element = savings.SavingsView) {
    let i = 0, j = 0, k = 0, c = 0;
    const effects: (() => void)[] = [];
    dispatcher.H = {
      useContext: (ctx: any) => ctx === AppIntlBridgeContext ? { locale, messages: getMessagesForLocale(locale) } : ctx._currentValue,
      useMemo: (factory: () => unknown) => factory(),
      useCallback(fn: unknown, next: unknown[]) {
        const index = c++;
        if (!callbacks[index] || next.some((d, n) => d !== callbacks[index].deps[n])) callbacks[index] = { fn, deps: next };
        return callbacks[index].fn;
      },
      useId: () => 'goal', useDebugValue() {}, useLayoutEffect() {},
      useSyncExternalStore: (_: unknown, snapshot: () => unknown) => snapshot(),
      useState(initial: any) {
        const index = i++;
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], (next: any) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
      },
      useRef: (current: unknown) => refs[j++] ??= { current },
      useEffect(fn: () => void | (() => void), next: unknown[]) {
        const index = k++;
        if (!deps[index] || !next || next.some((d, n) => d !== deps[index][n])) {
          deps[index] = next;
          effects.push(() => { cleanups[index]?.(); cleanups[index] = fn() || (() => {}); });
        }
      },
    };
    try { const view = create(); effects.forEach(fn => fn()); return view; }
    finally { dispatcher.H = previous; }
  }
  function controls() {
    const props = (type: unknown) => find(render(), type)?.props;
    const row = (id: string) => {
      const table = props(savings.SavingsGoalTable)!;
      const item = table.rows.find((r: typeof goal) => r.id === id);
      return table.actions(item).props;
    };
    return { api, requests, props, render, row, html: () => renderWithIntl(render(), locale) };
  }
  useAppStore.setState(useAppStore.getInitialState(), true);
  if (initial) useAppStore.getState().navigateTo({ view: 'savings', id: initial.id });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    requests.push([method, url, init?.body ? JSON.parse(String(init.body)) : null]);
    if (url === '/api/accounts' && method === 'GET') return Response.json([goal.account]);
    return method === 'GET' ? api.read() : api.write();
  }) as typeof fetch;
  try { render(); await tick(); await run(controls()); }
  finally {
    cleanups.forEach(fn => fn()); globalThis.fetch = original;
    useAppStore.setState(useAppStore.getInitialState(), true);
  }
}

for (const id of [undefined, 'a', 'ausente']) {
  test(`R1: GET inicial com alvo ${id ?? 'sem ID'} não substitui uma criação posterior`, async () => {
    const held = Promise.withResolvers<Response>();
    await exercise(async ({ props, render, requests }) => {
      props(QuietHeading)!.actions.props.onClick({ currentTarget: null });
      const editor = () => props(SavingsGoalEditor);
      editor()!.onFieldChange('name', 'Viagem em família');
      editor()!.onFieldChange('targetAmount', '123,45');
      held.resolve(Response.json([goal]));
      await tick(); render();
      expect(editor()?.form).toMatchObject({ name: 'Viagem em família', targetAmount: '123,45' });
      expect(props(FinanceFormDialogShell)).toBeUndefined();
      expect(useAppStore.getState().target).toBeNull();
      expect(requests.every(([method]) => method === 'GET')).toBe(true);
      editor()!.onOpenChange(false);
      useAppStore.getState().navigateTo({ view: 'savings', id: 'a' }); render();
      expect(props(FinanceFormDialogShell)?.title).toBe('Viagem');
    }, 'pt', { id, read: () => held.promise });
  });
}

test('R1: alvo mais recente permanece válido enquanto a lista está em trânsito', async () => {
  const held = Promise.withResolvers<Response>();
  await exercise(async ({ render, props }) => {
    props(QuietHeading)!.actions.props.onClick({ currentTarget: null });
    props(SavingsGoalEditor)!.onOpenChange(false);
    useAppStore.getState().navigateTo({ view: 'savings', id: 'b' }); render();
    held.resolve(Response.json([goal, unlinked])); await tick(); render();
    expect(props(FinanceFormDialogShell)?.title).toBe('Férias');
  }, 'pt', { id: 'a', read: () => held.promise });
});

for (const mode of ['nome', 'desvincular', 'prioridade'] as const) {
  test(`R1: edição após refresh A → B altera somente ${mode}`, async () => {
    await exercise(async ({ api, props, row, render, requests }) => {
      row('a').onEdit(null);
      const editor = () => props(SavingsGoalEditor)!;
      api.read = async () => Response.json([unlinked, { ...goal, accountId: 'outro', account: { id: 'outro', name: 'B' },
        name: 'Outro nome', targetAmount: 890, monthlyContribution: 120, yieldRate: 9, type: 'CDI',
        description: 'Mudou', targetDate: null, currentAmount: 350, color: 'blue' }]);
      useAppStore.getState().refresh(); render(); await tick();
      expect(editor().form.accountId).toBe('ref');
      if (mode === 'nome') editor().onFieldChange('name', 'Novo nome');
      if (mode === 'desvincular') editor().onFieldChange('accountId', 'none');
      editor().onFieldChange('priority', '1');
      await editor().onSubmit();
      const writes = requests.filter(([method]) => method !== 'GET');
      expect(writes).toEqual(mode === 'prioridade' ? [] : [['PUT', '/api/savings', mode === 'nome'
        ? { id: 'a', name: 'Novo nome' } : { id: 'a', accountId: null }]]);
      expect(props(savings.SavingsGoalTable)!.rows[0].id).toBe('a');
      expect(editor()?.open).not.toBe(true);
    });
  });
}

for (const mode of ['detalhes', 'filtrada', 'foco movido', 'foco movido antes do fechamento'] as const) {
  test(`R1: foco após GET tardio de aporte final · ${mode}`, async () => {
    await exercise(async ({ api, props, row, render }) => {
      const held = Promise.withResolvers<Response>();
      api.read = () => held.promise;
      const focus: string[] = [];
      const control = (name: string) => ({ isConnected: true, focus() { focus.push(name); doc.activeElement = this; } });
      const trigger = control('aporte'), create = control('nova'), details = control('detalhes');
      const doc = { body: { isConnected: true }, activeElement: { isConnected: true },
        getElementById: (id: string) => id === 'goal-a' && mode !== 'filtrada' ? details : null };
      const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
      Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
      try {
        props(QuietHeading)!.actions.props.ref.current = create;
        if (mode === 'filtrada') props(QuietFilters)!.onTabChange('active');
        row('a').onDeposit(trigger);
        props(SavingsContributionDialog)!.onFieldChange('amount', '300');
        const dialog = props(SavingsContributionDialog)!;
        const pending = dialog.onSubmit(); await tick(); render();
        const beforeClose = mode === 'foco movido antes do fechamento';
        const other = control('outro');
        doc.activeElement = beforeClose ? other : doc.body;
        dialog.onCloseAutoFocus({ preventDefault() {} });
        expect(doc.activeElement).toBe(beforeClose ? other : trigger);
        trigger.isConnected = false;
        doc.activeElement = mode.startsWith('foco movido') ? other : doc.body;
        held.resolve(Response.json([{ ...goal, currentAmount: 500, isCompleted: true }, unlinked]));
        await pending; render();
        expect(props(savings.SavingsGoalTable)!.rows.map((item: typeof goal) => item.id)).toEqual(
          mode === 'filtrada' ? ['b'] : ['a', 'b']);
        const expected = beforeClose ? [] : mode === 'foco movido' ? ['aporte'] : ['aporte', mode === 'filtrada' ? 'nova' : 'detalhes'];
        expect(focus).toEqual(expected);
        doc.activeElement = doc.body;
        api.read = async () => Response.json([unlinked]);
        useAppStore.getState().refresh(); render(); await tick(); render();
        expect(focus).toEqual(expected);
      } finally {
        if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
        else Reflect.deleteProperty(globalThis, 'document');
      }
    });
  });
}

test('F6 Caixinhas: digitar 12, apagar e revelar conserva o recorte real', async () => {
  await exercise(async ({ props, html }) => {
    const filters = () => props(QuietFilters)!;
    useAppStore.getState().setShowValues(false);
    filters().onSearchChange('1');
    filters().onSearchChange(filters().search + '2');
    expect(filters().search).toBe('••');
    expect(props(savings.SavingsGoalTable)!.rows.map((row: typeof goal) => row.id)).toEqual(['a']);
    expect(html()).not.toMatch(/1234|1345|222,22|200,00/);
    filters().onSearchChange(filters().search.slice(0, -1));
    expect(filters().count).toBe(2);
    filters().onSearchChange(filters().search + '2');
    useAppStore.getState().setShowValues(true);
    expect(filters().search).toBe('12');
    expect(filters().count).toBe(1);
  }, 'pt', { read: async () => Response.json([{ ...goal, name: 'Casa 1234', description: '' },
    { ...unlinked, name: 'Loja 1345', description: '' }]) });
});

test.each([
  { current: 99.999, target: 100, remainder: 'Menos de R$ 0,01', percent: '99,9%', aria: 99.9 },
  { current: 99.99, target: 100, remainder: 'R$ 0,01', percent: '99,9%', aria: 99.9 },
  { current: 0.28, target: 0.29, remainder: 'R$ 0,01', percent: '97%', aria: 97 },
  { current: 100, target: 100, remainder: 'R$ 0,00', percent: '100%', aria: 100 },
])('Caixinha apresenta falta e progresso de $current/$target na tabela e no detalhe', async ({ current, target, remainder, percent, aria }) => {
  await exercise(async ({ row, html, props }) => {
    const list = html();
    expect(list).toContain(percent);
    expect(list).toContain(remainder);
    row('a').onOpen(null);
    const detail = renderWithIntl(props(FinanceFormDialogShell)!.children, 'pt');
    expect(detail).toContain(remainder);
    for (const surface of [list, detail]) {
      expect(surface).toContain('role="progressbar"');
      expect(surface).toContain(`aria-valuenow="${aria}"`);
      expect(surface).toContain(`aria-valuetext="${percent} · `);
      expect(Number(/translateX\((-?[\d.]+)%\)/.exec(surface)?.[1])).toBeCloseTo(aria - 100);
    }
    useAppStore.getState().setShowValues(false);
    expect(html()).not.toMatch(/aria-valuenow|aria-valuetext|progress-indicator|R\$\s*\d/);
    expect(renderWithIntl(props(FinanceFormDialogShell)!.children, 'pt')).not.toMatch(/aria-valuenow|aria-valuetext|progress-indicator|R\$\s*\d/);
  }, 'pt', { read: async () => Response.json([{ ...goal, currentAmount: current, targetAmount: target, isCompleted: current === target }]) });
});

test('Caixinha alcançada não abre aporte por callback capturado na leitura antiga', async () => {
  await exercise(async ({ row, render, props, api, requests }) => {
    const stale = row('a');
    api.read = async () => Response.json([{ ...goal, currentAmount: 500, isCompleted: true }]);
    useAppStore.getState().refresh(); render(); await tick(); render();
    stale.onDeposit(null);
    expect(props(SavingsContributionDialog)).toBeUndefined();
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
  });
});

test.each([false, true])('editar objetivo conserva filtro e respeita foco movido=%s', async (moved) => {
  const closed = { ...goal, targetAmount: 100, currentAmount: 100, isCompleted: true };
  await exercise(async ({ row, props, api, requests, render }) => {
    const focus = (control: string) => ({ isConnected: true, focus() { doc.activeElement = this; log.push(control); } });
    const log: string[] = [];
    const body = { isConnected: true };
    const doc = { body, activeElement: body, getElementById: () => null };
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
    const trigger = focus('mais ações');
    const held = Promise.withResolvers<Response>();
    try {
      props(QuietHeading)!.actions.props.ref.current = focus('nova meta');
      props(QuietFilters)!.onTabChange('done');
      row('a').onEdit(trigger);
      props(SavingsGoalEditor)!.onFieldChange('targetAmount', '200');
      api.read = () => held.promise;
      const edit = props(SavingsGoalEditor)!;
      const submitted = edit.onSubmit();
      await tick(); render();
      edit.onCloseAutoFocus({ preventDefault() {} });
      expect(log).toEqual(['mais ações']);
      trigger.isConnected = false;
      doc.activeElement = moved ? focus('controle já focado') : body;
      held.resolve(Response.json([{ ...closed, targetAmount: 200, isCompleted: false }]));
      await submitted; render();
      expect(props(QuietFilters)).toMatchObject({ tab: 'done', count: 0 });
      expect(log).toEqual(moved ? ['mais ações'] : ['mais ações', 'nova meta']);
      props(QuietFilters)!.onTabChange('active');
      row('a').onOpen(null);
      expect(renderWithIntl(props(FinanceFormDialogShell)!.footer, 'pt')).toContain('Registrar aporte');
      row('a').onDeposit(null);
      props(SavingsContributionDialog)!.onFieldChange('amount', '40');
      api.read = async () => Response.json([{ ...closed, targetAmount: 200, currentAmount: 140, isCompleted: false }]);
      await props(SavingsContributionDialog)!.onSubmit();
      expect(requests.filter(([method]) => method !== 'GET')).toEqual([
        ['PUT', '/api/savings', { id: 'a', targetAmount: 200 }],
        ['POST', '/api/savings/deposit', { savingsGoalId: 'a', amount: 40 }],
      ]);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  }, 'pt', { read: async () => Response.json([closed]) });
});

test.each(['pt', 'es', 'en'] as const)('Caixinha localiza o faltante abaixo de um centavo em %s', async (locale) => {
  await exercise(async ({ html }) => {
    const label = locale === 'en' ? 'Less than' : 'Menos de';
    expect(html()).toMatch(new RegExp(`${label} [^<]*0[,.]01`));
  }, locale, { read: async () => Response.json([{ ...goal, currentAmount: 99.999, targetAmount: 100 }]) });
});

test('Caixinhas: recortes combinados, ordem pelo faltante, total de toda a base e meta alcançada', async () => {
  await exercise(async ({ props, html }) => {
    expect(html()).toContain('Total registrado nas metas');
    expect(html()).toContain('R$ 1.000,00');
    expect(html()).toContain('Sem prazo');
    expect(html()).toContain('01/01/2027');
    expect(html()).not.toContain('Registrar aporte · Curso');
    const filters = () => props(QuietFilters)!;
    filters().onPanelOpen();
    const select = (key: string, value: string) => {
      const field = React.Children.toArray(filters().panel).find(child =>
        React.isValidElement<Record<string, any>>(child) && child.props.keyName === key) as Element;
      field.props.onChange(value);
    };
    select('sort', 'left');
    filters().onApply();
    expect(props(savings.SavingsGoalTable)!.rows.map((r: typeof goal) => r.id)).toEqual(['b', 'a', 'c']);
    filters().onPanelOpen(); select('type', 'CDI'); select('due', 'none'); filters().onApply();
    filters().onSearchChange('ferias');
    expect(filters().count).toBe(1);
    expect(html()).toContain('R$ 1.000,00');
    filters().onTabChange('done');
    expect(filters().count).toBe(0);
    expect(html()).toContain('Nenhum resultado');
    filters().onClear();
    expect(filters().count).toBe(3);
  });
});

for (const record of [goal, unlinked]) {
  test(`AC-GOAL ${record.id}: prévia, um único incremento de 100 e releitura sem movimentação bancária`, async () => {
    await exercise(async ({ props, requests, api, render, row, html }) => {
      row(record.id).onDeposit(null);
      const dialog = () => props(SavingsContributionDialog)!;
      dialog().onFieldChange('amount', '100,00');
      const form = dialog();
      const preview = render(() => SavingsContributionDialog(form as React.ComponentProps<typeof SavingsContributionDialog>));
      const content = renderWithIntl(<>{preview.props.children}</>);
      expect(content).toContain(record.account?.name ?? 'Nenhuma');
      expect(content).toContain('R$ 300,00');
      expect(content).toContain('R$ 200,00');
      expect(content).toContain('O saldo da conta e o extrato não mudam');
      const pending = Promise.withResolvers<Response>();
      api.write = () => pending.promise;
      api.read = async () => new Response(null, { status: 500 });
      const first = form.onSubmit();
      await form.onSubmit();
      expect(dialog().submitting).toBe(true);
      pending.resolve(Response.json({ ...record, currentAmount: 300 }));
      await first;
      expect(html()).toContain('Gravado. Não foi possível atualizar a lista');
      api.read = async () => Response.json([{ ...record, currentAmount: 300 }]);
      await props(QuietFeedback)!.onReadback();
      expect(html()).toContain('R$ 300,00');
      expect(requests.slice(2)).toEqual([
        ['POST', '/api/savings/deposit', { savingsGoalId: record.id, amount: 100 }],
        ['GET', '/api/savings', null], ['GET', '/api/savings', null],
      ]);
    });
  });
}

test('incerteza pede conferência sem novo envio; abertura antiga não envia', async () => {
  await exercise(async ({ row, api, props, requests, html }) => {
    api.write = async () => new Response(null, { status: 503 });
    row('a').onDeposit(null);
    const dialog = () => props(SavingsContributionDialog)!;
    dialog().onFieldChange('amount', '100');
    const old = dialog(); old.onOpenChange(false);
    row('b').onDeposit(null);
    await old.onSubmit();
    expect(requests.length).toBe(2);
    dialog().onFieldChange('amount', '100');
    const draft = dialog();
    await draft.onSubmit(); await draft.onSubmit();
    expect(dialog().form.amount).toBe('100');
    expect(requests.length).toBe(3);
    await dialog().onReadback();
    expect(requests.at(-1)?.[0]).toBe('GET');
    props(SavingsContributionDialog);
    expect(html()).toContain('Confira se a operação foi registrada');
  });
});

test('aporte em andamento: uma releitura que concluiu a meta invalida o envio, preservando o valor digitado', async () => {
  await exercise(async ({ row, api, props, requests, render }) => {
    row('a').onDeposit(null);
    const dialog = () => props(SavingsContributionDialog)!;
    dialog().onFieldChange('amount', '80');
    api.read = async () => Response.json([{ ...goal, currentAmount: goal.targetAmount, isCompleted: true }]);
    useAppStore.getState().refresh(); render(); await tick();
    expect(dialog().form.amount).toBe('80');
    await dialog().onSubmit();
    expect(requests.some(([method]) => method === 'POST')).toBe(false);
  });
});

test('a máscara protege montantes e texto livre antes e durante um aporte', async () => {
  await exercise(async ({ row, props, html }) => {
    row('a').onDeposit(null);
    useAppStore.getState().setShowValues(false);
    expect(html()).not.toMatch(/222,22|123,45|200,00|12,5%|aria-valuenow/);
    expect(props(SavingsContributionDialog)?.open).not.toBe(true);
  });
});

test('ocultar durante a escrita não reabre um rascunho confirmado para envio duplicado', async () => {
  await exercise(async ({ row, api, props, requests, render }) => {
    const pending = Promise.withResolvers<Response>();
    api.write = () => pending.promise;
    row('a').onDeposit(null);
    const dialog = () => props(SavingsContributionDialog);
    dialog()!.onFieldChange('amount', '100');
    const sending = dialog()!.onSubmit();
    useAppStore.getState().setShowValues(false); render();
    pending.resolve(Response.json({ ...goal, currentAmount: 300 }));
    await sending;
    useAppStore.getState().setShowValues(true);
    expect(dialog()?.open).not.toBe(true);
    expect(requests.filter(([method]) => method === 'POST')).toHaveLength(1);
  });
});

test('R10 edição de Caixinha: recuperar só a lista, preservar o nome e exigir o ID original antes de salvar', async () => {
  await exercise(async ({ row, api, props, requests, render }) => {
    const first = Promise.withResolvers<Response>();
    api.read = () => first.promise;
    useAppStore.getState().refresh(); render();
    row('a').onEdit(null);
    const editor = () => props(SavingsGoalEditor)!;
    editor().onFieldChange('name', 'Viagem em março');
    const shell = () => {
      const data = editor() as Parameters<typeof SavingsGoalEditor>[0];
      return render(() => SavingsGoalEditor(data)).props;
    };
    const save = () => find(shell().footer, Button, 'Salvar Alterações')?.props;
    const retry = () => find(shell().children, Button, 'Tentar novamente')!.props.onClick();
    const beforeFailure = editor().onSubmit;
    first.resolve(new Response(null, { status: 503 })); await tick();
    expect(save()?.disabled).toBe(true);
    await beforeFailure();
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
    expect(renderWithIntl(<>{shell().children}</>)).toContain('role="alert"');
    await editor().onSubmit();
    const held = Promise.withResolvers<Response>(); api.read = () => held.promise;
    retry(); await tick();
    expect(save()?.disabled).toBe(true);
    held.resolve(Response.json([unlinked])); await tick();
    expect(save()?.disabled ?? true).toBe(true);
    await editor().onSubmit();
    api.read = async () => Response.json([unlinked, { ...goal, currentAmount: 300 }]);
    await retry(); await tick();
    expect(editor().form.name).toBe('Viagem em março');
    expect(save()?.disabled).toBe(false);
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
    await save()!.onClick();
    expect(requests.filter(([method]) => method !== 'GET')).toEqual([['PUT', '/api/savings', { id: 'a', name: 'Viagem em março' }]]);
  });
});

test('falha de atualização durante o aporte permite reler sem perder o rascunho', async () => {
  await exercise(async ({ row, api, props, requests, render }) => {
    row('a').onDeposit(null);
    const dialog = () => props(SavingsContributionDialog)!;
    dialog().onFieldChange('amount', '100');
    api.read = async () => new Response(null, { status: 500 });
    useAppStore.getState().refresh(); render(); await tick();
    expect(dialog().loadError).toBe(true);
    await dialog().onSubmit();
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
    api.read = async () => Response.json([{ ...goal, currentAmount: 400 }]);
    await dialog().retry();
    expect(dialog().form.amount).toBe('100');
    expect(dialog().goal.currentAmount).toBe(400);
  });
});

test('destino abre apenas o ID solicitado e a privacidade cobre o detalhe e os controles', async () => {
  await exercise(async ({ props, html, render, row }) => {
    useAppStore.getState().navigateTo({ view: 'savings', id: 'b' });
    render(); await tick(); render();
    const detail = () => props(FinanceFormDialogShell);
    expect(detail()?.title).toBe('Férias');
    expect(props(QuietHeading)?.title).toBe('Caixinhas');
    expect(renderWithIntl(<>{detail()?.children}</>)).toContain('Taxa informada');
    detail()?.onOpenChange(false);
    useAppStore.getState().navigateTo({ view: 'savings', id: 'absent' });
    render(); await tick(); render();
    expect(detail()?.open).not.toBe(true);
    expect(useAppStore.getState().target).toBeNull();
    useAppStore.getState().setShowValues(false);
    row('a').onOpen(null);
    const masked = html() + renderWithIntl(<>{detail()?.children}</>);
    expect(masked).not.toMatch(/222,22|123,45|200,00|12,5%|aria-valuenow/);
    detail()?.onOpenChange(false);
    row('a').onEdit(null);
    expect(useAppStore.getState().revealRequest).not.toBeNull();
    expect(props(SavingsGoalEditor)?.open).not.toBe(true);
  });
});

for (const locale of ['pt', 'es', 'en'] as const) {
  test(`edição ${locale}: saldo omitido, prioridade local e valores decimais sem conversão`, async () => {
    await exercise(async ({ row, props, html, requests }) => {
      row('b').onEdit(null);
      const editor = () => props(SavingsGoalEditor)!;
      editor().onFieldChange('priority', '1');
      editor().onFieldChange('monthlyContribution', locale === 'en' ? '3.75' : '3,75');
      useAppStore.getState().refresh(); html(); await tick();
      await editor().onSubmit();
      const put = requests.find(([method]) => method === 'PUT')!;
      expect(put[2].monthlyContribution).toBe(3.75);
      expect(put[2]).not.toHaveProperty('currentAmount');
      expect(put[2]).not.toHaveProperty('priority');
      expect(html()).toContain('role="table"');
      expect(props(savings.SavingsGoalTable)!.rows[0].id).toBe('b');
    }, locale);
  });
}
