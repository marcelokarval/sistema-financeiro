import { expect, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { QuietHeading } from '@/components/shared/quiet-layout';
import { getMessagesForLocale } from '@/i18n/messages';
import { AppIntlBridgeContext } from '@/i18n/provider';
import { useAppStore } from '@/lib/store';
import { renderWithIntl } from '@/test-utils/intl';
import { ConsortiumEditor } from './consortium-editor';
import { ConsortiumDeleteConfirmation } from './consortium-delete-confirmation';
import { ConsortiumInstallmentPayment, SelectedPayment } from './consortium-installment-payment';
import { ConsortiumDetail, ConsortiumTable, ConsortiumsView } from './consortiums-view';
import { InstallmentEntries, InstallmentPortfolio, InstallmentsView } from './installments-view';
import { InstallmentPlanEditor, SchedulePreview } from './installment-plan-editor';
import { QuietEntryContext, type QuietEntry } from './sidebar';

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const today = new Date();
const civil = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
const plan = { id: 'a', description: 'Crédito 1234', type: 'LOAN', totalAmount: 10000, monthlyValue: 500,
  installmentCount: 24, paidInstallments: 7, interestRate: 1.5, status: 'ACTIVE', isActive: true, startDate: '2026-01-31',
  cardId: null, categoryId: null, metrics: { paidAmount: 3500, remainingAmount: 8500, overdueCount: 0 },
  nextInstallment: { id: 'a8', installmentNumber: 8, dueDate: civil, amount: 500 } };
const group = { ...plan, group: 'Grupo 022', quota: 'Cota 77', administrator: 'Agência 7654', accountId: null,
  nextAssemblyDate: null, assembliesAttended: 4, fundedAmount: 27000, monthlyPayment: 2500, totalAmount: 150000,
  installmentCount: 60, paidInstallments: 10, nextInstallment: { ...plan.nextInstallment, amount: 2500 } };
const trigger = { currentTarget: null };
type Element = ReactElement<Record<string, any>>;
function find(node: ReactNode, match: (item: Element) => boolean): Element | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Element['props']>(child)) continue;
    if (match(child)) return child;
    const nested = find(child.props.children, match);
    if (nested) return nested;
  }
}
type View = 'installments' | 'consortiums';
type Harness = {
  html: () => string; render: (fn?: () => Element, isolated?: boolean) => Element; detail: () => Element['props'];
  context: { entry: QuietEntry | null };
  pay: (id: string) => void; dialog: () => Element['props'] | undefined;
  props: (type: unknown) => Element['props'] | undefined; requests: [string, string, any][];
  api: { code: number; failDetail: boolean; paid: boolean; attendance: number; hold?: Promise<Response>;
    read?: (url: string, signal?: AbortSignal | null) => Promise<Response> | Response | undefined };
};

// Executa a view e seus handlers como nas suítes cruzadas; apenas fetch e o ciclo do React são simulados.
async function exercise(view: View, childId: string | undefined, run: (h: Harness) => Promise<void>, id = 'a', read?: Harness['api']['read'], locale: 'pt' | 'es' | 'en' = 'pt') {
  const isPlan = view === 'installments';
  const ViewComponent = isPlan ? InstallmentsView : ConsortiumsView;
  const record = isPlan ? plan : group;
  const api: Harness['api'] = { code: 200, failDetail: false, paid: false, attendance: 4, read };
  const requests: Harness['requests'] = [];
  const original = globalThis.fetch;
  const dispatcher = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const state: any[] = [], refs: { current: unknown }[] = [], deps: unknown[][] = [], cleanups: (() => void)[] = [];
  const callbacks: { fn: unknown; deps: unknown[] }[] = [];
  const context: Harness['context'] = { entry: null };
  const render = (fn: () => Element = ViewComponent, isolated = false) => {
    const previous = dispatcher.H;
    let i = 0, j = 0, k = 0, c = 0;
    // Ao inspecionar o botão do portfólio, não reutilizar os hooks da view no filho.
    if (isolated) { i = state.length; j = refs.length; k = deps.length; c = callbacks.length; }
    const effects: (() => void)[] = [];
    function effect(cb: () => void | (() => void), next: unknown[]) {
      const index = k++;
      if (!deps[index] || !next || next.some((v, n) => v !== deps[index][n])) {
        deps[index] = next;
        effects.push(() => { cleanups[index]?.(); cleanups[index] = cb() || (() => {}); });
      }
    }
    dispatcher.H = {
      useState(initial: any) {
        const index = i++;
        if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], (v: any) => { state[index] = typeof v === 'function' ? v(state[index]) : v; }];
      },
      useRef: (current: unknown) => refs[j++] ??= { current },
      useMemo: (f: () => unknown) => f(),
      useCallback(fn: unknown, next: unknown[]) {
        const index = c++;
        if (!callbacks[index] || next.some((d, n) => d !== callbacks[index].deps[n])) callbacks[index] = { fn, deps: next };
        return callbacks[index].fn;
      },
      useContext: (ctx: any) => ctx === AppIntlBridgeContext ? { locale, messages: getMessagesForLocale(locale) }
        : ctx === QuietEntryContext ? context.entry : ctx._currentValue,
      useId: () => 'test', useDebugValue() {}, useEffect: effect, useLayoutEffect: effect,
      useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
    };
    try { const v = fn(); effects.forEach(f => f()); return v; } finally { dispatcher.H = previous; }
  };
  const props = (type: unknown) => find(render(), e => e.type === type)?.props;
  const detail = () => props(isPlan ? InstallmentEntries : ConsortiumDetail)!;
  const pay = (key: string) => {
    const d = detail();
    d.onPay(isPlan ? key : d.installments.find((x: { id: string }) => x.id === key), trigger);
  };
  useAppStore.setState(useAppStore.getInitialState(), true);
  useAppStore.getState().navigateTo({ view, id: id || undefined, childId });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const data = init?.body && JSON.parse(String(init.body));
    requests.push([method, url, data]);
    if (method !== 'GET') {
      if (api.hold) return api.hold;
      if (api.code === 200 && data.installmentId === 'a9') api.paid = true;
      return Response.json({}, { status: api.code });
    }
    const response = api.read?.(url, init?.signal);
    if (response) return response;
    if (url === `/api/${view}`) return Response.json([{ ...record, assembliesAttended: api.attendance },
      { ...record, id: 'b', description: 'Outro', nextInstallment: { ...record.nextInstallment, id: 'b8' } }]);
    if (!url.includes('?')) return Response.json([]);
    if (api.failDetail) return new Response(null, { status: 503 });
    const parent = url.split('=').at(-1)!;
    const installments = Array.from({ length: record.installmentCount }, (_, i) => {
      const number = i + 1;
      const paid = number < 8 || (number === 9 && api.paid) || (!isPlan && number >= 10 && number <= 12);
      return { id: parent + number, number, [isPlan ? 'installmentPlanId' : 'consortiumId']: parent,
        amount: isPlan ? 500 : 2500, dueDate: number === 8 ? civil : '2099-01-31', paidDate: paid ? civil : null,
        status: paid ? 'PAID' : 'PENDING', notes: 'R$ 5678', assemblyDate: null, assemblyResult: '' };
    });
    return Response.json(isPlan ? { ...plan, id: parent, installments } : installments);
  }) as typeof fetch;
  try {
    render(); await tick(); render(); await tick();
    await run({ requests, api, render, props, detail, pay, context, html: () => renderWithIntl(render(), locale),
      dialog: () => props(ConsortiumInstallmentPayment) });
  } finally {
    cleanups.forEach(f => f()); globalThis.fetch = original;
    useAppStore.setState(useAppStore.getInitialState(), true);
  }
}

for (const view of ['installments', 'consortiums'] as const) {
  const isPlan = view === 'installments';
  const path = `/api/${view}`;
  const detailUrl = isPlan ? `${path}?id=a` : `${path}/installments?consortiumId=a`;
  for (const remove of isPlan ? [false] : [false, true]) {
    test(`R10 ${view} ${remove ? 'excluir' : 'pagar'}: lista 503, alvo ausente e retomada explícita pelo diálogo`, async () => {
      await exercise(view, remove ? undefined : 'a9', async ({ api, render, props, dialog, pay, requests }) => {
        const held = Promise.withResolvers<Response>();
        api.read = url => url === path ? held.promise : undefined;
        useAppStore.getState().refresh(); await tick();
        if (remove) {
          const table = props(ConsortiumTable)!;
          table.actions(table.rows.find((r: typeof group) => r.id === 'a')).props.onDelete(trigger);
        } else {
          pay('a9'); dialog()!.onFieldChange('paidDate', '2024-04-23');
          if (!isPlan) dialog()!.onFieldChange('notes', 'Cota nove');
        }
        const shell = () => {
          const data = props(remove ? ConsortiumDeleteConfirmation : ConsortiumInstallmentPayment)!;
          return render(() => remove ? ConsortiumDeleteConfirmation(data as Parameters<typeof ConsortiumDeleteConfirmation>[0])
            : ConsortiumInstallmentPayment(data as Parameters<typeof ConsortiumInstallmentPayment>[0])).props;
        };
        const submit = () => find(shell().footer, e => e.props.children === (remove ? 'Excluir' : 'Confirmar Pagamento'))!.props;
        const retry = () => retryDetail(remove ? shell().footer : shell().children)();
        const event = { preventDefault() {} };
        expect(submit().disabled).toBe(false);
        const beforeFailure = submit().onClick;
        held.resolve(new Response(null, { status: 503 })); await tick();
        expect(submit().disabled).toBe(true);
        await beforeFailure(event);
        expect(requests.every(([method]) => method === 'GET')).toBe(true);
        await submit().onClick(event);
        const pending = Promise.withResolvers<Response>();
        api.read = url => url === path ? pending.promise : undefined;
        retry(); await tick();
        expect(submit().disabled).toBe(true);
        pending.resolve(Response.json([{ ...(isPlan ? plan : group), id: 'b' }])); await tick();
        expect(submit().disabled).toBe(true);
        await submit().onClick(event);
        api.read = undefined; retry(); await tick();
        expect(requests.every(([m]) => m === 'GET')).toBe(true);
        if (!remove) {
          expect(dialog()!.installment.id).toBe('a9');
          expect(dialog()!.form.paidDate).toBe('2024-04-23');
        }
        expect(submit().disabled).toBe(false);
        await submit().onClick(event);
        expect(requests.filter(([method]) => method !== 'GET')).toEqual(remove ? [['DELETE', path, { id: 'a' }]] :
          [['POST', isPlan ? `${path}/pay` : `${path}/installments`, { installmentId: 'a9', paidDate: '2024-04-23', ...(!isPlan && { notes: 'Cota nove' }) }]]);
      }, remove ? '' : 'a');
    });
  }
  for (const order of ['antiga antes', 'antiga depois', 'carteira depois'] as const) {
    for (const result of ['PAID', '503', 'outro filho pago'] as const) {
      test(`R10 ${view}: reabrir após baixa (${order}, vigente ${result})`, async () => {
        await exercise(view, 'a9', async ({ api, pay, dialog, render, props, detail, requests }) => {
          const old = Promise.withResolvers<Response>(), latest = Promise.withResolvers<Response>(), list = Promise.withResolvers<Response>();
          const original = isPlan ? detail().plan : detail().installments;
          const rows = isPlan ? original.installments : original;
          const paid = (id: string) => {
            const installments = rows.map((r: { id: string }) => r.id === id ? { ...r, status: 'PAID', paidDate: civil } : r);
            return Response.json(isPlan ? { ...original, installments } : installments);
          };
          let reads = 0;
          api.read = (url, signal) => {
            if (url === path && order === 'carteira depois') return list.promise;
            if (url !== detailUrl) return;
            if (++reads > 1) return latest.promise;
            if (order === 'antiga antes') signal?.addEventListener('abort', () => old.reject(new Error('abortado')));
            return old.promise;
          };
          pay('a9'); const payment = dialog()!.onConfirm(); await tick();
          find(render(), e => e.props['data-quiet-focus'] === (isPlan ? 'plans-back' : 'consortium-back'))!.props.onClick();
          const releaseOld = () => old.resolve(result === 'PAID' ? new Response(null, { status: 503 }) : paid('a9'));
          if (order === 'antiga antes') releaseOld();
          await tick();
          const table = props(isPlan ? InstallmentPortfolio : ConsortiumTable)!;
          const parent = (table.records ?? table.rows).find((r: typeof plan) => r.id === 'a');
          if (isPlan) table.onOpen(parent); else table.actions(parent).props.onOpen();
          await tick();
          latest.resolve(result === '503' ? new Response(null, { status: 503 }) : paid(result === 'PAID' ? 'a9' : 'a8'));
          await tick();
          if (order === 'carteira depois') {
            expect(props(QuietFeedback)?.status).toBe('refreshing');
            list.resolve(Response.json([isPlan ? plan : group])); await tick();
          }
          const check = () => {
            expect(props(QuietFeedback)?.status).toBe(result === 'PAID' ? undefined : 'readback');
            if (result !== '503') expect(isPlan ? props(SelectedPayment)!.disabled : detail().busy).toBe(result !== 'PAID');
          };
          check(); releaseOld(); await payment; await tick(); check();
          expect(reads).toBe(2);
          if (result !== 'PAID') {
            api.read = undefined;
            await props(QuietFeedback)!.onReadback(); await tick();
            expect(props(QuietFeedback)).toBeUndefined();
          }
          pay('a9'); expect(dialog()).toBeUndefined();
          pay('a8'); expect(dialog()?.installment.id).toBe('a8');
          expect(requests.filter(([m]) => m !== 'GET').map(([, , body]) => body.installmentId)).toEqual(['a9']);
        });
      });
    }
  }
  test(`R10 ${view}: confirmação de A não migra para B e outra seleção não comprova a baixa`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, render, detail, props, requests }) => {
      const previous = isPlan ? detail().plan : detail().installments;
      const held = Promise.withResolvers<Response>();
      api.read = url => url === detailUrl ? held.promise : undefined;
      pay('a9'); const send = dialog()!.onConfirm(); await tick();
      useAppStore.getState().navigateTo({ view, id: 'b', childId: 'b8' }); render(); await tick();
      expect(detail().childId).toBe('b8');
      pay('b8'); expect(dialog()?.installment.id).toBe('b8');
      dialog()!.onCancel();
      api.read = url => url === detailUrl ? Response.json(previous) : undefined;
      useAppStore.getState().navigateTo({ view, id: 'a', childId: 'a8' }); render(); await tick();
      held.resolve(Response.json(previous)); await send; await tick();
      expect(detail().childId).toBe('a8');
      expect(props(QuietFeedback)?.status).toBe('readback');
      pay('a8'); expect(dialog()).toBeUndefined();
      api.read = undefined; await props(QuietFeedback)!.onReadback(); await tick();
      expect(props(QuietFeedback)).toBeUndefined();
      pay('a8'); expect(dialog()?.installment.id).toBe('a8');
      expect(requests.filter(([m]) => m !== 'GET').map(([, , body]) => body.installmentId)).toEqual(['a9']);
    });
  });
  test(`R10 ${view}: ao recuperar a lista, pagamento já feito invalida só a confirmação e conserva o rascunho`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, render, requests }) => {
      pay('a9'); dialog()!.onFieldChange('paidDate', '2024-04-23');
      api.read = url => url === path ? new Response(null, { status: 503 }) : undefined;
      useAppStore.getState().refresh(); await tick();
      const shell = () => {
        const data = dialog() as Parameters<typeof ConsortiumInstallmentPayment>[0];
        return render(() => ConsortiumInstallmentPayment(data)).props;
      };
      api.read = undefined; api.paid = true;
      await retryDetail(shell().children)(); await tick();
      expect(dialog()?.form.paidDate).toBe('2024-04-23');
      expect(dialog()?.installment.id).toBe('a9');
      expect(find(shell().children, e => e.props.role === 'alert')).toBeDefined();
      expect(find(shell().footer, e => e.props.children === 'Confirmar Pagamento')!.props.disabled).toBe(true);
      await dialog()!.onConfirm();
      expect(requests.every(([m]) => m === 'GET')).toBe(true);
    });
  });
  for (const listFirst of [true, false]) {
    test(`R10 ${view}: lista 503 e detalhe com valor alterado (${listFirst ? 'lista' : 'detalhe'} primeiro) não descartam o rascunho`, async () => {
      await exercise(view, 'a9', async ({ api, pay, dialog, render, detail, requests }) => {
        const rows = isPlan ? detail().plan.installments : detail().installments;
        const changed = rows.map((r: { id: string }) => r.id === 'a9' ? { ...r, amount: 999 } : r);
        const list = Promise.withResolvers<Response>(), child = Promise.withResolvers<Response>();
        api.read = url => url === path ? list.promise : url === detailUrl ? child.promise : undefined;
        pay('a9'); dialog()!.onFieldChange('paidDate', '2024-03-01');
        useAppStore.getState().refresh();
        const fail = () => list.resolve(new Response(null, { status: 503 }));
        const update = () => child.resolve(Response.json(isPlan ? { ...plan, installments: changed } : changed));
        if (listFirst) fail(); else update();
        await tick();
        if (listFirst) update(); else fail();
        await tick();
        expect(dialog()?.form.paidDate).toBe('2024-03-01');
        expect(dialog()?.installment.amount).toBe(isPlan ? 500 : 2500);
        const data = dialog() as Parameters<typeof ConsortiumInstallmentPayment>[0];
        const shell = render(() => ConsortiumInstallmentPayment(data)).props;
        expect(find(shell.footer, e => e.props.children === 'Confirmar Pagamento')!.props.disabled).toBe(true);
        await dialog()!.onConfirm();
        api.read = undefined; await retryDetail(shell.children)(); await tick();
        expect(dialog()?.form.paidDate).toBe('2024-03-01');
        expect(requests.every(([m]) => m === 'GET')).toBe(true);
      });
    });
  }
  test(`R7 ${view}: lista indisponível não permite excluir pelo detalhe anterior`, async () => {
    await exercise(view, 'a9', async ({ api, render, requests }) => {
      api.read = url => url === path ? new Response(null, { status: 503 }) : undefined;
      useAppStore.getState().refresh(); await tick();
      const del = () => find(render(), node => node.props['data-quiet-focus'] === (isPlan ? 'plan-delete' : 'consortium-delete'))!.props;
      expect(del().disabled || del()['aria-disabled']).toBe(true);
      api.read = undefined; useAppStore.getState().refresh(); await tick();
      expect(del().disabled || del()['aria-disabled']).not.toBe(true);
      expect(requests.every(([method]) => method === 'GET')).toBe(true);
    });
  });
  test(`R7 ${view}: baixa espera lista e detalhe vigentes; falha do detalhe não libera a baixa`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, props, requests }) => {
      const held = Promise.withResolvers<Response>();
      api.read = url => url === path ? held.promise : undefined;
      pay('a9'); const save = dialog()!.onConfirm(); await tick();
      api.read = undefined; api.failDetail = true;
      useAppStore.getState().refresh(); await tick();
      expect(props(QuietFeedback)?.status).toBe('readback');
      api.failDetail = false; await props(QuietFeedback)!.onReadback();
      held.resolve(new Response(null, { status: 503 })); await save;
      expect(props(QuietFeedback)).toBeUndefined();
      expect(requests.filter(([method]) => method === 'POST')).toHaveLength(1);
    });
  });
  test(`${view}: busca na própria carteira consome alvo e seletor legado após abrir o registro`, async () => {
    await exercise(view, undefined, async ({ render, detail }) => {
      useAppStore.getState().navigateTo({ view, id: 'b' });
      if (isPlan) useAppStore.getState().setSelectedInstallmentPlanId('b');
      else useAppStore.getState().setSelectedConsortiumId('b');
      await tick(); render();
      expect((detail().plan ?? detail().consortium).id).toBe('b');
      expect(useAppStore.getState()).toMatchObject({ target: null, selectedInstallmentPlanId: null, selectedConsortiumId: null });
    }, '');
  });
  test(`${view}: foco da agenda e revalidação preservam data apenas enquanto a mesma parcela continua aberta`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, render, props, detail, requests }) => {
      const selected = isPlan ? props(SelectedPayment) : detail();
      let focused = 0;
      selected!.focus({ focus() { focused++; } });
      expect(focused).toBe(1);
      pay('a9'); dialog()!.onFieldChange('paidDate', '2024-12-13');
      const old = dialog()!.onConfirm;
      useAppStore.getState().refresh(); render(); await tick();
      await old();
      expect(dialog()?.form.paidDate).toBe('2024-12-13');
      const refreshed = dialog()!.onConfirm;
      api.paid = true;
      useAppStore.getState().refresh(); render(); await tick();
      await refreshed();
      expect(dialog()?.open).not.toBe(true);
      expect(requests.every(([method]) => method === 'GET')).toBe(true);
    });
  });
  test(`${view}: resposta tardia só relê lista quando o detalhe mudou`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, render, requests, detail }) => {
      const held = Promise.withResolvers<Response>(); api.hold = held.promise;
      pay('a9'); const pending = dialog()!.onConfirm();
      useAppStore.getState().navigateTo({ view, id: 'b', childId: 'b8' }); render(); await tick();
      const before = requests.length;
      held.resolve(Response.json({})); await pending;
      expect(requests.slice(before).map(([method,url]) => [method,url])).toEqual([['GET',path]]);
      expect(detail().childId).toBe('b8');
    });
  });
  test(`${view}: GET 200 ainda aberto após confirmação não autoriza segunda baixa`, async () => {
    await exercise(view, 'a9', async ({ api, pay, dialog, props, requests }) => {
      api.hold = Promise.resolve(Response.json({}));
      pay('a9'); await dialog()!.onConfirm();
      expect(props(QuietFeedback)?.status).toBe('readback');
      pay('a9'); expect(dialog()?.open).not.toBe(true);
      api.paid = true; await props(QuietFeedback)!.onReadback();
      expect(requests.filter(([method]) => method === 'POST')).toHaveLength(1);
      expect(props(QuietFeedback)?.status).not.toBe('readback');
    });
  });
  test(`${view}: registrar sob máscara exige revelação e cancelar não grava`, async () => {
    await exercise(view, 'a9', async ({ pay, dialog, requests }) => {
      useAppStore.getState().setShowValues(false);
      pay('a9'); expect(dialog()?.open).not.toBe(true);
      const request = useAppStore.getState().revealRequest;
      expect(request).toBeTruthy(); useAppStore.getState().resolveReveal(request!, false);
      expect(dialog()?.open).not.toBe(true);
      expect(requests.every(([m]) => m === 'GET')).toBe(true);
    });
  });
  test(`${view} AC-PAY: 9 selecionada com 8 em aberto, data civil, uma baixa e releitura`, async () => {
    await exercise(view, 'a9', async ({ html, pay, requests, dialog, detail }) => {
      expect(html()).toContain('Parcela selecionada');
      expect(detail().childId).toBe('a9');
      expect(useAppStore.getState().target).toBeNull();
      pay('a8'); expect(dialog()?.open).not.toBe(true);
      pay('a9'); expect(dialog()?.installment).toMatchObject({ id: 'a9', dueDate: '2099-01-31', amount: isPlan ? 500 : 2500 });
      expect(dialog()?.form.paidDate).toBe(civil);
      dialog()!.onFieldChange('paidDate', '2099-12-31');
      await dialog()!.onConfirm();
      expect(requests.every(([method]) => method === 'GET')).toBe(true);
      dialog()!.onFieldChange('paidDate', '2020-02-29');
      const start = requests.length, confirm = dialog()!.onConfirm;
      await Promise.all([confirm(), confirm()]);
      expect(requests[start]).toEqual(['POST', isPlan ? `${path}/pay` : `${path}/installments`, { installmentId: 'a9', paidDate: '2020-02-29' }]);
      expect(requests.slice(start + 1).map(([m, u]) => `${m} ${u}`).sort()).toEqual([`GET ${path}`, `GET ${detailUrl}`]);
      const records = isPlan ? detail().plan.installments : detail().installments;
      expect(records.slice(7, 9).map((r: {status: string}) => r.status)).toEqual(['PENDING', 'PAID']);
    });
  });
  test(`${view} AC-STALE: ID ausente não oferece a próxima`, async () => {
    await exercise(view, 'missing', async ({ html, dialog, pay }) => {
      expect(html()).toContain('Parcela não encontrada');
      pay('a8'); expect(dialog()?.open).not.toBe(true);
    });
  });
  for (const target of [{ id: 'b', childId: 'b9' }, { id: 'a', childId: 'a8' }, { id: 'a', childId: 'a9' }]) {
    test(`${view} AC-STALE: troca para ${target.childId} invalida a confirmação antiga`, async () => {
      await exercise(view, 'a9', async ({ html, dialog, pay, requests, render, detail }) => {
        expect(html()).toContain('Parcela selecionada');
        pay('a9'); const confirm = dialog()!.onConfirm;
        useAppStore.getState().navigateTo({ view, ...target }); render(); await tick();
        await confirm();
        expect(detail().childId).toBe(target.childId);
        expect(requests.every(([method]) => method === 'GET')).toBe(true);
      });
    });
  }
  test(`${view}: seleção direta, hoje, agenda e privacidade`, async () => {
    await exercise(view, undefined, async ({ html }) => {
      const shown = html();
      expect(shown).toContain('Agenda completa'); expect(shown).toContain('Hoje');
      expect(shown).not.toContain('Grupo Grupo'); expect(shown).not.toContain('Cota Cota');
      for (const text of isPlan ? ['10.000,00', '12.000,00', '2.000,00'] : ['18%', '27.000,00', '150.000,00', '25.000,00', '10/60', 'Não informada']) expect(shown).toContain(text);
      useAppStore.getState().setShowValues(false);
      expect(html()).not.toMatch(/1234|5678|7654|18%|1,5%|500,00|000,00/);
    });
  });
  for (const code of [200, 408, 503, 202]) {
    test(`${view}: HTTP ${code} e conferência só por GET`, async () => {
      await exercise(view, 'a9', async ({ html, dialog, pay, requests, api, props }) => {
        expect(html()).toContain('Parcela selecionada');
        api.code = code; api.failDetail = true; pay('a9');
        const confirm = dialog()!.onConfirm;
        await confirm(); await confirm();
        const action = code === 200 ? props(QuietFeedback) : dialog()?.action;
        expect(action?.status).toBe(code === 200 ? 'readback' : 'uncertain');
        api.failDetail = false;
        await action!.onReadback();
        expect(requests.filter(([m]) => m !== 'GET')).toHaveLength(1);
        expect(requests.slice(-2).map(([, u]) => u).sort()).toEqual([path, detailUrl]);
      });
    });
  }
}

test('Consórcio: refresh não regrava a contagem ao alterar só a data da assembleia', async () => {
  await exercise('consortiums', undefined, async ({ api, render, props, requests }) => {
    const edit = find(render(), e => e.props.onClick && React.Children.toArray(e.props.children).includes('Editar'));
    expect(edit).toBeDefined(); edit!.props.onClick(trigger);
    props(ConsortiumEditor)!.onFieldChange('nextAssemblyDate', '2028-02-29');
    api.attendance = 12; useAppStore.getState().refresh(); render(); await tick();
    await props(ConsortiumEditor)!.onSave();
    expect(requests.filter(([m]) => m === 'PUT')).toEqual([['PUT', '/api/consortiums', { id: 'a', nextAssemblyDate: '2028-02-29' }]]);
  });
});

function planShell({ props, render }: Pick<Harness, 'props' | 'render'>) {
  const editor = props(InstallmentPlanEditor)!;
  return render(() => InstallmentPlanEditor(editor as Parameters<typeof InstallmentPlanEditor>[0])).props;
}

const newPlan = { ...plan, id: 'c', description: 'Plano C', type: 'FINANCING', totalAmount: 600, installmentCount: 2,
  monthlyValue: 300, paidInstallments: 0, interestRate: 0, metrics: { paidAmount: 0, remainingAmount: 600, overdueCount: 0 },
  nextInstallment: { id: 'c1', installmentNumber: 1, dueDate: civil, amount: 300 } };
const planList = () => Response.json([plan, newPlan]);

function createPlan(h: Harness) {
  const portfolio = () => h.props(InstallmentPortfolio)!;
  const editor = () => h.props(InstallmentPlanEditor);
  const button = () => {
    const props = portfolio() as Parameters<typeof InstallmentPortfolio>[0];
    const tree = h.render(() => InstallmentPortfolio(props), true);
    const action = find(tree, e => e.type === QuietHeading)!.props.actions.props;
    expect(action['data-quiet-focus']).toBe('plan-new');
    return action;
  };
  const body = {};
  const doc = { body, activeElement: body, querySelector: () => null as unknown,
    getElementById: (id: string) => id === 'installments-title' ? { focus() { doc.activeElement = 'H1'; } } : null };
  const origin = { ownerDocument: doc, isConnected: true, marker: button()['data-quiet-focus'],
    matches: (selector: string) => selector === ':disabled' && !!button().disabled,
    focus() { if (this.isConnected && !button().disabled) doc.activeElement = this; } };
  // O navegador converte Enter e Espaço no mesmo click do botão (detail 0); ponteiro usa 1.
  const click = (detail: 0 | 1, handler = button().onClick) => handler?.({ currentTarget: origin, detail });
  const stale = button().onClick;
  click(0);
  editor()!.onFieldChange('description', 'Plano C');
  editor()!.onAmountChange('600');
  editor()!.onCountChange('2');
  const closing = planShell(h);
  const restore = (shell = closing) => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
    try {
      const event = new Event('focusScope.autoFocusOnUnmount', { cancelable: true });
      shell.onCloseAutoFocus(event);
      expect(event.defaultPrevented).toBe(true);
    } finally {
      if (saved) Object.defineProperty(globalThis, 'document', saved);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  };
  const locked = () => {
    expect(button().disabled).not.toBe(true);
    expect(button()['aria-disabled']).toBe(true);
    for (const detail of [0, 1] as const) {
      click(detail); click(detail, stale);
      expect(editor()).toBeUndefined();
    }
  };
  return { editor, button, portfolio, click, origin, doc, restore, locked, closing, stale, submit: editor()!.onSubmit };
}

for (const mode of ['retido', 'imediato', 'erro', 'outra escolha'] as const) {
  test(`AC-PLAN-RETURN: Novo plano ao fechar e após GET ${mode}, sem segunda criação`, async () => {
    await exercise('installments', undefined, async h => {
      const ui = createPlan(h);
      const post = Promise.withResolvers<Response>(), get = Promise.withResolvers<Response>();
      h.api.hold = post.promise;
      h.api.read = url => url === '/api/installments' ? mode === 'imediato' ? planList() : get.promise : undefined;
      const start = h.requests.length;
      const saving = ui.submit();
      ui.click(0); ui.click(1, ui.stale); ui.closing.onOpenChange(false);
      await ui.submit();
      expect(ui.editor()!.form.description).toBe('Plano C');
      expect(ui.editor()!.creating).toBe(true);
      expect(h.requests.slice(start)).toEqual([['POST', '/api/installments', expect.objectContaining({
        description: 'Plano C', totalAmount: 600, monthlyValue: 300, installmentCount: 2 })]]);
      post.resolve(Response.json(newPlan, { status: 201 }));
      await tick();
      expect(ui.editor()).toBeUndefined();
      expect(h.requests.slice(start + 1)).toEqual([['GET', '/api/installments', undefined]]);
      ui.restore();
      expect(ui.doc.activeElement === ui.origin ? ui.origin.marker : ui.doc.activeElement).toBe('plan-new');
      const chosen = mode === 'outra escolha' ? {} : ui.origin;
      if (mode !== 'imediato') {
        expect(ui.portfolio().records.some((p: typeof plan) => p.id === 'c')).toBe(false);
        ui.locked();
        await ui.submit();
        if (mode === 'outra escolha') ui.doc.activeElement = chosen;
        get.resolve(mode === 'erro' ? new Response(null, { status: 503 }) : planList());
      }
      await saving;
      if (mode === 'erro') {
        expect(h.props(QuietFeedback)!.status).toBe('readback');
        ui.locked();
        h.api.read = () => planList();
        await h.props(QuietFeedback)!.onReadback();
      }
      expect(ui.portfolio().records.find((p: typeof plan) => p.id === 'c')).toMatchObject(newPlan);
      expect(ui.doc.activeElement === chosen).toBe(true);
      expect(ui.button()['aria-disabled']).not.toBe(true);
      expect(h.requests.slice(start).map(([m, u]) => `${m} ${u}`)).toEqual([
        'POST /api/installments', 'GET /api/installments', ...(mode === 'erro' ? ['GET /api/installments'] : []),
      ]);
      ui.click(1);
      expect(ui.editor()!.form.description).toBe('');
    }, '');
  });
}

for (const change of ['cancelar', 'controle', 'modal', 'visita', 'painel', 'desconectado', 'outra abertura'] as const) {
  test(`AC-RETURN-SCOPE: desmontagem de Novo plano após ${change}`, async () => {
    await exercise('installments', undefined, async h => {
      const ui = createPlan(h);
      const start = h.requests.length;
      ui.closing.onOpenChange(false);
      expect(ui.editor()).toBeUndefined();
      if (change === 'controle') ui.doc.activeElement = {};
      if (change === 'modal') ui.doc.querySelector = () => ({});
      if (change === 'visita') { h.context.entry = { target: { view: 'installments' }, filters: new Map(), top: 0 }; h.render(); }
      if (change === 'painel') useAppStore.getState().setCurrentView('accounts');
      if (change === 'desconectado') ui.origin.isConnected = false;
      if (change === 'outra abertura') {
        ui.click(1);
        ui.editor()!.onFieldChange('description', 'Novo rascunho');
        ui.closing.onOpenChange(false);
        ui.click(0, ui.stale);
        expect(ui.editor()!.form.description).toBe('Novo rascunho');
        const latest = planShell(h);
        latest.onOpenChange(false);
        ui.restore();
        expect(ui.doc.activeElement).toBe(ui.doc.body);
        ui.restore(latest);
        expect(ui.doc.activeElement === ui.origin).toBe(true);
        ui.doc.activeElement = ui.doc.body;
      }
      const expected = change === 'cancelar' ? ui.origin : ui.doc.activeElement;
      ui.restore();
      expect(ui.doc.activeElement === expected).toBe(true);
      expect(h.requests.slice(start)).toEqual([]);
    }, '');
  });
}

test('AC-RETURN-SCOPE: nova visita durante POST não recebe foco da confirmação nem do GET', async () => {
  await exercise('installments', undefined, async h => {
    const ui = createPlan(h);
    const post = Promise.withResolvers<Response>(), get = Promise.withResolvers<Response>();
    h.api.hold = post.promise;
    h.api.read = url => url === '/api/installments' ? get.promise : undefined;
    const start = h.requests.length;
    const saving = ui.submit();
    h.context.entry = { target: { view: 'installments' }, filters: new Map(), top: 0 };
    useAppStore.getState().navigateTo({ view: 'installments' });
    expect(ui.editor()).toBeUndefined();
    ui.locked();
    post.resolve(Response.json(newPlan, { status: 201 }));
    await tick();
    ui.restore();
    expect(ui.doc.activeElement === ui.doc.body).toBe(true);
    ui.locked();
    get.resolve(planList());
    await saving;
    expect(ui.portfolio().records.some((p: typeof plan) => p.id === 'c')).toBe(true);
    expect(ui.doc.activeElement === ui.doc.body).toBe(true);
    expect(h.requests.slice(start).map(([m]) => m)).toEqual(['POST', 'GET']);
  }, '');
});

for (const response of [422, 503, 202, 'rede'] as const) {
  test(`Novo plano: ${response} preserva rascunho e só recusa permite corrigir e reenviar`, async () => {
    await exercise('installments', undefined, async h => {
      const ui = createPlan(h);
      const start = h.requests.length;
      if (response === 'rede') h.api.hold = Promise.reject(new Error('sem conexão'));
      else h.api.code = response;
      await ui.submit();
      expect(ui.editor()!.form.description).toBe('Plano C');
      expect(ui.editor()!.action.status).toBe(response === 422 ? 'rejected' : 'uncertain');
      expect(h.requests.slice(start).map(([m]) => m)).toEqual(['POST']);
      if (response === 422) {
        ui.editor()!.onFieldChange('description', 'Corrigido');
        h.api.code = 201;
        await ui.editor()!.onSubmit();
        expect(h.requests[start + 1][2].description).toBe('Corrigido');
      } else {
        await ui.submit();
        ui.closing.onOpenChange(false);
        ui.locked();
        expect(h.requests.slice(start).map(([m]) => m)).toEqual(['POST']);
        await h.props(QuietFeedback)!.onReadback();
      }
      expect(ui.editor()).toBeUndefined();
      ui.restore();
      expect(ui.doc.activeElement === ui.origin).toBe(true);
      expect(h.requests.slice(start).map(([m]) => m)).toEqual(response === 422 ? ['POST', 'POST', 'GET'] : ['POST', 'GET']);
    }, '');
  });
}

for (const [field, value, expected] of [
  ['description', 'Nome novo', { description: 'Nome novo' }],
  ['interestRate', '1,75', { interestRate: 1.75 }],
] as const) {
test(`R1 Plano: Salvar habilitado após refresh e PUT parcial de ${field}`, async () => {
  await exercise('installments', undefined, async ({ render, props, requests }) => {
    const edit = find(render(), e => e.props.onClick && React.Children.toArray(e.props.children).includes('Editar plano'));
    edit!.props.onClick(trigger);
    const shell = () => planShell({ props, render });
    expect(find(shell().children, e => e.props.id === 'plan-form-totalAmount')).toBeUndefined();
    find(shell().children, e => e.props.id === `plan-form-${field}`)!.props.onChange({ target: { value } });
    useAppStore.getState().refresh(); render(); await tick();
    const save = find(shell().footer, e => e.props.children === 'Salvar')!;
    expect(save.props.disabled).toBe(false);
    await save.props.onClick();
    expect(requests.filter(([m]) => m === 'PUT')).toEqual([['PUT','/api/installments',{id:'a', ...expected}]]);
  });
});
}

const changedDraft = { paidDate: '2024-06-02', notes: 'Recibo em mãos', assemblyDate: '2024-05-03', assemblyResult: 'Sorteio' };

function retryDetail(body: ReactNode) {
  const alert = find(body, e => e.props.role === 'alert');
  expect(alert).toBeDefined();
  const retry = find(alert, e => e.props.children === 'Tentar novamente');
  expect(retry).toBeDefined();
  expect(retry!.props.disabled).not.toBe(true);
  return retry!.props.onClick;
}

for (const view of ['installments', 'consortiums'] as const) {
  const isPlan = view === 'installments';
  const detailUrl = isPlan ? '/api/installments?id=a' : '/api/consortiums/installments?consortiumId=a';
  for (const paid of [false, true]) {
    test(`R2 ${view}: GET 503 durante POST recusado preserva rascunho e relê filho ${paid ? 'pago' : 'aberto'} no diálogo`, async () => {
      await exercise(view, 'a9', async ({ api, requests, dialog, pay, render }) => {
        const held = Promise.withResolvers<Response>();
        api.hold = held.promise;
        pay('a9');
        const draft = isPlan ? { paidDate: changedDraft.paidDate } : changedDraft;
        for (const [key, value] of Object.entries(draft)) dialog()!.onFieldChange(key, value);
        const shell = () => {
          const props = dialog()!;
          return render(() => ConsortiumInstallmentPayment(props as Parameters<typeof ConsortiumInstallmentPayment>[0])).props;
        };
        const confirm = () => find(shell().footer, e => e.props.children === 'Confirmar Pagamento')!.props;
        expect(confirm().disabled).toBe(false);
        const old = confirm().onClick;
        const sending = old();
        api.failDetail = true;
        useAppStore.getState().refresh(); await tick();
        expect(requests.at(-1)?.slice(0, 2)).toEqual(['GET', detailUrl]);
        expect(dialog()?.submitting).toBe(true);
        held.resolve(Response.json({ error: 'recusa' }, { status: 400 })); await sending;
        api.hold = undefined;
        expect(dialog()?.open).toBe(true);
        expect(dialog()?.form).toMatchObject(draft);
        expect(dialog()?.action.status).toBe('rejected');
        expect(confirm().disabled).toBe(true);
        const start = requests.length;
        await old();
        retryDetail(shell().children)(); await tick();
        expect(confirm().disabled).toBe(true);
        expect(dialog()?.form).toMatchObject(draft);
        api.paid = paid; api.failDetail = false;
        retryDetail(shell().children)();
        expect(confirm().disabled).toBe(true);
        expect(find(shell().children, e => e.props.role === 'status')).toBeDefined();
        await tick(); await old();
        expect(requests.slice(start).map(([m,u]) => [m,u])).toEqual([['GET', detailUrl], ['GET', detailUrl]]);
        const writes = () => requests.filter(([method]) => method === 'POST');
        if (paid) {
          expect(dialog()?.open).not.toBe(true);
          pay('a9'); expect(dialog()?.open).not.toBe(true);
          expect(writes()).toHaveLength(1);
        } else {
          expect(dialog()?.form).toMatchObject(draft);
          expect(dialog()?.installment.id).toBe('a9');
          dialog()!.onFieldChange('paidDate', '2024-06-04');
          expect(confirm().disabled).toBe(false);
          await confirm().onClick();
          expect(writes().map(([, , body]) => body)).toEqual([
            { installmentId: 'a9', ...draft }, { installmentId: 'a9', ...draft, paidDate: '2024-06-04' },
          ]);
          expect(dialog()?.open).not.toBe(true);
        }
      });
    });
  }
}

test('R2 Plano: edição bloqueia Salvar durante o GET e permite recuperar do 503 no próprio formulário', async () => {
  await exercise('installments', undefined, async ({ api, render, props, requests }) => {
    const edit = find(render(), e => e.props.onClick && React.Children.toArray(e.props.children).includes('Editar plano'))!;
    edit.props.onClick(trigger);
    const shell = () => planShell({ props, render });
    const description = () => find(shell().children, e => e.props.id === 'plan-form-description')!.props;
    const save = () => find(shell().footer, e => e.props.children === 'Salvar')!.props;
    description().onChange({ target: { value: 'Descrição em andamento' } });
    const held = Promise.withResolvers<Response>();
    api.read = url => url.includes('?id=') ? held.promise : undefined;
    const before = save().onClick;
    useAppStore.getState().refresh(); await tick();
    expect(save().disabled).toBe(true);
    expect(find(shell().children, e => e.props.role === 'status')).toBeDefined();
    await before();
    held.resolve(new Response(null, { status: 503 })); await tick();
    expect(description().value).toBe('Descrição em andamento');
    expect(save().disabled).toBe(true);
    await before();
    const start = requests.length;
    api.read = undefined;
    retryDetail(shell().children)();
    expect(save().disabled).toBe(true);
    await tick();
    expect(requests.slice(start).map(([m,u]) => [m,u])).toEqual([['GET', '/api/installments?id=a']]);
    expect(description().value).toBe('Descrição em andamento');
    expect(save().disabled).toBe(false);
    const click = save().onClick;
    await Promise.all([click(), click()]);
    expect(requests.filter(([method]) => method !== 'GET')).toEqual([['PUT','/api/installments',{ id: 'a', description: 'Descrição em andamento' }]]);
    expect(props(InstallmentPlanEditor)).toBeUndefined();
  });
});

for (const changed of [false, true]) {
  test(`R1 consórcio: somente o último GET sobreposto decide o rascunho (valor mudou: ${changed})`, async () => {
    await exercise('consortiums', 'a9', async ({ api, dialog, pay, detail, requests }) => {
      const rows = detail().installments;
      pay('a9');
      for (const [key, value] of Object.entries(changedDraft)) dialog()!.onFieldChange(key, value);
      const old = dialog()!.onConfirm;
      const latest = Promise.withResolvers<Response>();
      let n = 0;
      api.read = (url, signal) => {
        if (!url.includes('?consortiumId=')) return;
        if (++n === 1) return new Promise<Response>((_, reject) => signal?.addEventListener('abort', () => reject(new Error('cancelado'))));
        return latest.promise;
      };
      useAppStore.getState().refresh(); useAppStore.getState().refresh(); await tick();
      expect(n).toBe(2);
      expect(dialog()?.form).toEqual(changedDraft);
      expect(dialog()?.refreshing).toBe(true);
      await old();
      latest.resolve(Response.json(rows.map((r: { id: string }) => changed && r.id === 'a9' ? { ...r, amount: 2550 } : r)));
      await tick(); await old();
      if (changed) expect(dialog()?.open).not.toBe(true);
      else {
        expect(dialog()?.form).toEqual(changedDraft);
        expect(dialog()?.refreshing).toBe(false);
      }
      expect(requests.every(([m]) => m === 'GET')).toBe(true);
    });
  });
}

for (const view of ['installments', 'consortiums'] as const) {
  const isPlan = view === 'installments';
  for (const order of ['open', 'paid', 'late-read'] as const) {
    test(`R1 ${view}: refresh durante envio e recusa 400 · ${order}`, async () => {
      await exercise(view, 'a9', async ({ api, dialog, pay, requests, detail, render }) => {
        const held = Promise.withResolvers<Response>(); api.hold = held.promise;
        const read = Promise.withResolvers<Response>();
        const previous = isPlan ? detail().plan : detail().installments;
        pay('a9');
        const draft = isPlan ? { paidDate: changedDraft.paidDate } : changedDraft;
        for (const [key, value] of Object.entries(draft)) dialog()!.onFieldChange(key, value);
        const old = dialog()!.onConfirm;
        const sending = old();
        api.paid = order === 'paid';
        if (order === 'late-read') api.read = url => url.includes('?') ? read.promise : undefined;
        useAppStore.getState().refresh(); await tick();
        expect(dialog()?.submitting).toBe(true);
        held.resolve(Response.json({ error: 'Recusa' }, { status: 400 })); await sending;
        api.hold = undefined;
        if (order === 'late-read') {
          expect(dialog()?.refreshing).toBe(true);
          read.resolve(Response.json(previous)); await tick(); api.read = undefined;
        }
        await old();
        const writes = () => requests.filter(([m]) => m === 'POST');
        expect(writes()).toHaveLength(1);
        if (order === 'paid') {
          expect(dialog()?.open).not.toBe(true);
          pay('a9'); expect(dialog()?.open).not.toBe(true);
          return;
        }
        expect(dialog()?.action.status).toBe('rejected');
        expect(dialog()?.form).toMatchObject(draft);
        dialog()!.onFieldChange('paidDate','2024-06-03');
        const props = dialog()!;
        const shell = render(() => ConsortiumInstallmentPayment(props as Parameters<typeof ConsortiumInstallmentPayment>[0]));
        const confirm = find(shell.props.footer, e => e.props.children === 'Confirmar Pagamento')!;
        expect(confirm.props.disabled).toBe(false);
        await confirm.props.onClick();
        expect(writes().map(([, , body]) => body)).toEqual([
          { installmentId: 'a9', ...draft }, { installmentId: 'a9', ...draft, paidDate: '2024-06-03' },
        ]);
        expect(dialog()?.open).not.toBe(true);
      });
    });
  }
  test(`R1 ${view}: abertura manual B invalida busca A durante GET da carteira`, async () => {
    await exercise(view, undefined, async ({ api, props, detail, requests }) => {
      const list = Promise.withResolvers<Response>();
      api.read = url => url === `/api/${view}` ? list.promise : undefined;
      useAppStore.getState().refresh();
      useAppStore.getState().navigateTo({ view, id: 'a' });
      if (isPlan) useAppStore.getState().setSelectedInstallmentPlanId('a');
      else useAppStore.getState().setSelectedConsortiumId('a');
      const table = props(isPlan ? InstallmentPortfolio : ConsortiumTable)!;
      const other = (table.records ?? table.rows).find((r: { id: string }) => r.id === 'b');
      if (isPlan) table.onOpen(other);
      else table.actions(other).props.onOpen();
      await tick();
      expect((detail().plan ?? detail().consortium).id).toBe('b');
      list.resolve(Response.json([isPlan ? plan : group, other])); await tick();
      expect((detail().plan ?? detail().consortium).id).toBe('b');
      expect(requests.filter(([, url]) => url.includes('?')).map(([, url]) => url)).toEqual([
        isPlan ? '/api/installments?id=b' : '/api/consortiums/installments?consortiumId=b',
      ]);
      expect(useAppStore.getState()).toMatchObject({ target: null, selectedInstallmentPlanId: null, selectedConsortiumId: null });
    }, '');
  });

  for (const source of [isPlan ? 'cards' : 'accounts', 'categories']) {
    test(`R1 ${view}: falha em ${source}, retry isolado e recuperação com rascunho`, async () => {
      const endpoint = `/api/${source}`;
      const label = source === 'cards' ? 'cartões' : source === 'accounts' ? 'contas' : 'categorias';
      await exercise(view, undefined, async ({ props, requests, render, api }) => {
        if (isPlan) props(InstallmentPortfolio)!.onNew(trigger);
        else props(QuietHeading)!.actions.props.onClick(trigger);
        const fields = () => isPlan ? planShell({ props, render }).children : props(FinanceFormDialogShell)!.children;
        const input = () => find(fields(), e => e.props.id === (isPlan ? 'plan-form-description' : 'consortium-description'))!;
        input().props.onChange({ target: { value: 'Em andamento' } });
        const failure = () => find(fields(), e => e.props.role === 'alert');
        expect(failure()).toBeDefined();
        expect(renderWithIntl(failure()!, 'pt')).toContain(`Não foi possível carregar ${label}`);
        const retry = find(failure(), e => typeof e.props.onClick === 'function')!;
        const before = requests.length;
        const recovery = Promise.withResolvers<Response>();
        api.read = url => url === endpoint ? recovery.promise : undefined;
        retry.props.onClick(); render(); await tick();
        expect(requests.slice(before).map(([m,u]) => [m,u])).toEqual([['GET',endpoint]]);
        expect(input().props.value).toBe('Em andamento');
        recovery.resolve(Response.json([{ id: 'linked', name: 'Vínculo disponível', color: 'green', type: 'EXPENSE' }])); await tick();
        expect(failure()).toBeUndefined();
        expect(input().props.value).toBe('Em andamento');
        expect(find(fields(), e => e.props.value === 'linked')).toBeDefined();
      }, '', url => url === endpoint ? new Response(null,{status:503}) : undefined);
    });
  }
  test(`R1 ${view}: fontes vazias sem erro ou nova tentativa`, async () => {
    await exercise(view, undefined, async ({ props, render }) => {
      if (isPlan) props(InstallmentPortfolio)!.onNew(trigger);
      else props(QuietHeading)!.actions.props.onClick(trigger);
      const fields = isPlan ? planShell({ props, render }).children : props(FinanceFormDialogShell)!.children;
      const html = renderWithIntl(<>{fields}</>, 'pt');
      expect(html).not.toMatch(/role="alert"|Tentar novamente/);
      expect(html).toContain('Nenhuma categoria');
      expect(html).toContain(isPlan ? 'Nenhum cartão' : 'Nenhuma conta');
    }, '');
  });
}

test('R1: último vencimento de consórcio é estimado no fuso local até a geração pelo servidor', () => {
  const previous = process.env.TZ;
  try {
    for (const [zone, end] of [['America/Bahia', '04/03/2026'],['UTC', '01/03/2026']]) {
      process.env.TZ = zone;
      const html = renderWithIntl(<SchedulePreview consortium startDate="2026-02-01" installmentCount="2" monthly="100" totalAmount="200" />, 'pt');
      expect(html).toContain(end);
      expect(html).toContain('último estimado');
      expect(html).toContain('fuso'); expect(html).toContain('agenda gerada');
      expect(html).not.toContain('Primeiro e último vencimentos:');
    }
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
});

test.each([
  ['100,56', '12', '', '8,38', '100,56', 100.56, 8.38],
  ['100,20', '60', '', '1,67', '100,20', 100.20, 1.67],
  ['100,20', '60', '1,67', '1,67', '100,20', 100.20, 1.67],
  ['100,14', '3', '', '33,38', '100,14', 100.14, 33.38],
  ['100,00', '3', '', '33,34', '100,02', 100, 33.34],
  ['100,56', '12', '9,47', '9,47', '113,64', 100.56, 9.47],
] as const)('R13 Parcelas: %s em %s, manual "%s" — campo, prévia e POST', (input, count, manual, monthly, schedule, totalAmount, monthlyValue) =>
  exercise('installments', undefined, async ({ props, render, requests }) => {
    props(InstallmentPortfolio)!.onNew(trigger);
    const editor = () => props(InstallmentPlanEditor)!;
    editor().onFieldChange('description', 'Celular');
    editor().onAmountChange(input);
    editor().onCountChange(count);
    if (manual) editor().onFieldChange('monthlyValue', manual);
    const draft = editor();
    const shell = render(() => InstallmentPlanEditor(draft as Parameters<typeof InstallmentPlanEditor>[0]));
    const preview = renderWithIntl(shell.props.children, 'pt').replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' ');
    await draft.onSubmit();
    expect(draft.form.monthlyValue).toBe(monthly);
    expect(preview).toContain(`${count} × R$ ${monthly} = R$ ${schedule}`);
    if (input === schedule) expect(preview).toContain('Diferença entre agenda e principal: R$ 0,00');
    expect(requests.find(([m]) => m === 'POST')?.[2]).toMatchObject({ totalAmount, monthlyValue, installmentCount: Number(count) });
  }, ''));

for (const [locale, label, negative, zero, positive, remainder, manual, large] of [
  ['pt', 'Diferença entre agenda e principal', '-R$ 0,01', 'R$ 0,00', 'R$ 0,01', 'R$ 0,02', 'R$ 13,08', 'R$ 100.000.000.000.000,01'],
  ['es', 'Diferencia entre calendario y capital', '-0,01 BRL', '0,00 BRL', '0,01 BRL', '0,02 BRL', '13,08 BRL', '100.000.000.000.000,01 BRL'],
  ['en', 'Schedule total minus principal', '-R$0.01', 'R$0.00', 'R$0.01', 'R$0.02', 'R$13.08', 'R$100,000,000,000,000.01'],
] as const) {
  for (const [totalAmount, expected] of [[100.57, negative], [100.56, zero], [100.55, positive]] as const) {
    test(`R14 Parcelas ${locale}: diferença de 12 × 8,38 contra ${totalAmount} no detalhe`, async () => {
      const installments = Array.from({ length: 12 }, (_, i) => ({
        id: `a${i+1}`, installmentPlanId: 'a', number: i+1, amount: 8.38,
        dueDate: `2027-${String(i+1).padStart(2, '0')}-01`, paidDate: null, status: 'PENDING',
      }));
      const record = { ...plan, totalAmount, monthlyValue: 8.38, installmentCount: 12, paidInstallments: 0,
        nextInstallment: { id: 'a1', installmentNumber: 1, amount: 8.38, dueDate: '2027-01-01' },
        metrics: { paidAmount: 0, remainingAmount: 100.56, overdueCount: 0 } };
      await exercise('installments', undefined, async ({ html, requests }) => {
        const text = html().replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' ');
        expect(text).toContain(`${label}: ${expected}`);
        expect(requests.every(([method]) => method === 'GET')).toBe(true);
      }, 'a', url => {
        if (url === '/api/installments') return Response.json([record]);
        if (url === '/api/installments?id=a') return Response.json({ ...record, metrics: undefined, installments });
      }, locale);
    });
  }
  for (const [totalAmount, installmentCount, monthlyValue, principalCents, scheduleCents, expected] of [
    [10.075, 1, 10.065, '1008', '1007', negative],
    [10.065, 1, 10.075, '1007', '1008', positive],
    [10.075, 1, 10.085, '1008', '1009', positive],
    [10.075, 1, 10.076, '1008', '1008', zero],
    [10.075, 1, 10.075, '1008', '1008', zero],
    [1.005, 1, 1.01, '101', '101', zero],
    [10.07, 2, 5.035, '1007', '1007', zero],
    [10, 3, 3.333, '1000', '1000', zero],
    [10.065, 2, 5.0375, '1007', '1008', positive],
    [100.20, 60, 1.67, '10020', '10020', zero],
    [100.14, 3, 33.38, '10014', '10014', zero],
    [100, 3, 33.34, '10000', '10002', remainder],
    [100.56, 12, 9.47, '10056', '11364', manual],
    [100_000_000_000_000.02, 1, 100_000_000_000_000.03, '10000000000000002', '10000000000000003', positive],
    [0.01, 1, 100_000_000_000_000.02, '001', '10000000000000002', large],
  ] as const) {
    test(`R15 Parcelas ${locale}: agenda exibida de ${installmentCount} × ${monthlyValue} menos principal exibido de ${totalAmount}`, async () => {
      const paidInstallments = installmentCount > 1 ? 1 : 0;
      const installments = Array.from({ length: installmentCount }, (_, i) => ({
        id: `a${i+1}`, installmentPlanId: 'a', number: i+1, amount: monthlyValue,
        dueDate: new Date(Date.UTC(2027, i, 1)).toISOString().slice(0, 10),
        paidDate: i < paidInstallments ? civil : null, status: i < paidInstallments ? 'PAID' : 'PENDING',
      }));
      const next = installments[paidInstallments];
      const record = { ...plan, totalAmount, monthlyValue, installmentCount, paidInstallments,
        nextInstallment: { id: next.id, installmentNumber: next.number, amount: next.amount, dueDate: next.dueDate },
        metrics: { paidAmount: paidInstallments ? monthlyValue : 0, overdueCount: 0,
          remainingAmount: installments.slice(paidInstallments).reduce((sum, row) => sum + row.amount, 0) } };
      await exercise('installments', undefined, async ({ html, requests }) => {
        const markup = html();
        const metrics = [...markup.matchAll(/<dd\b[^>]*>(.*?)<\/dd>/g)].map(match => match[1].replace(/\D/g, ''));
        expect(metrics.slice(1, 3)).toEqual([principalCents, scheduleCents]);
        const text = markup.replaceAll('</p>', '\n').replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' ');
        expect(text.split(`${label}: `)[1]?.split('\n')[0]).toBe(expected);
        expect(requests.every(([method]) => method === 'GET')).toBe(true);
      }, 'a', url => {
        if (url === '/api/installments') return Response.json([record]);
        if (url === '/api/installments?id=a') return Response.json({ ...record, installments });
      }, locale);
    });
  }
}

test('Prévia civil de janeiro a fevereiro bissexto e valor mensal manual', async () => {
  await exercise('installments', undefined, async ({ props, render, requests }) => {
    props(InstallmentPortfolio)!.onNew(trigger);
    const editor = () => props(InstallmentPlanEditor)!;
    editor().onFieldChange('description', 'Notebook'); editor().onAmountChange('1.000,00'); editor().onCountChange('2');
    editor().onFieldChange('startDate', '2028-01-31'); editor().onFieldChange('monthlyValue', '550,00');
    const draft = editor();
    const shell = render(() => InstallmentPlanEditor(draft as Parameters<typeof InstallmentPlanEditor>[0]));
    expect(shell.type).toBe(FinanceFormDialogShell);
    const preview = renderWithIntl(shell.props.children, 'pt');
    for (const part of ['31/01/2028','29/02/2028','1.100,00','100,00']) expect(preview).toContain(part);
    await draft.onSubmit();
    expect(requests.find(([m]) => m === 'POST')?.[2]).toMatchObject({ monthlyValue: 550, totalAmount: 1000 });
  }, '');
});

test('Consórcio: busca por cota mascarada mantém termo original e escopo', async () => {
  await exercise('consortiums', undefined, async ({ props, html }) => {
    expect(html()).toContain('Grupo 022'); expect(html()).not.toMatch(/Grupo Grupo|Cota Cota/);
    useAppStore.getState().setShowValues(false);
    props(QuietFilters)!.onSearchChange('123'); props(QuietFilters)!.onSearchChange('•••4');
    expect(html()).not.toMatch(/1234|Outro/);
    useAppStore.getState().setShowValues(true);
    expect(props(QuietFilters)?.search).toBe('1234'); expect(props(QuietFilters)?.count).toBe(1);
  }, '');
});
