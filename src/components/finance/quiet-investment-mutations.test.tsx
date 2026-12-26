/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import React, { type ReactElement, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent } from '@/components/ui/alert-dialog';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Select, SelectItem } from '@/components/ui/select';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { QuietHeading } from '@/components/shared/quiet-layout';
import { QuietFilters } from '@/components/shared/quiet-filters';
import { useAppStore } from '@/lib/store';
import { InvestmentEntries, InvestmentPortfolio, InvestmentsView } from './investments-view';
import { InvestmentDeleteConfirmation } from './investment-delete-confirmation';
import { InvestmentEditor } from './investment-editor';
import { InvestmentEntryEditor } from './investment-entry-editor';
import { InstallmentEntries, InstallmentPortfolio, InstallmentsView } from './installments-view';
import { InstallmentPlanEditor } from './installment-plan-editor';
import { InstallmentDeleteConfirmation } from './installment-delete-confirmation';
import { ConsortiumInstallmentPayment } from './consortium-installment-payment';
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
    useId: () => 'test-id',
    useMemo: (factory: () => unknown) => factory(),
    useCallback: (cb: unknown) => cb,
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
  };
  try {
    return fn();
  } finally {
    internals.H = previous;
  }
}

const a = { id: 'a', name: 'Investimento A', type: 'CDB', investedAmount: 1200, currentBalance: 1350, yieldRate: 0 };
const b = { ...a, id: 'b', name: 'Investimento B' };
const plan = { id: 'p', description: 'Plano sintético', type: 'FINANCING', totalAmount: 900, installmentCount: 2, monthlyValue: 450, paidInstallments: 0, interestRate: 0, startDate: '2026-05-01', status: 'ACTIVE', cardId: null, categoryId: null, installments: [] };
const history = (id: string) => Response.json([{ id, type: 'DIVIDENDO', amount: 12.34, date: '2026-05-01', description: id }]);
type Element = ReactElement<Record<string, any>>;
type Request = { url: string; method: string; body?: string };

function find(node: ReactNode, matches: (element: Element) => boolean): Element | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Record<string, any>>(child)) continue;
    if (matches(child)) return child;
    // Evaluate only the leaf components we own; do not emulate Radix portals or focus.
    const expanded = withPtIntlDispatcher(() =>
      child.type === InvestmentEditor
        ? InvestmentEditor(child.props as Parameters<typeof InvestmentEditor>[0])
        : child.type === InvestmentEntryEditor
          ? InvestmentEntryEditor(child.props as Parameters<typeof InvestmentEntryEditor>[0])
          : child.type === InvestmentDeleteConfirmation
            ? InvestmentDeleteConfirmation(child.props as Parameters<typeof InvestmentDeleteConfirmation>[0])
            : child.type === InstallmentPlanEditor
              ? InstallmentPlanEditor(child.props as Parameters<typeof InstallmentPlanEditor>[0])
              : child.type === InstallmentDeleteConfirmation
                ? InstallmentDeleteConfirmation(child.props as Parameters<typeof InstallmentDeleteConfirmation>[0])
                : child.type === FinanceFormDialogShell
                  ? FinanceFormDialogShell(child.props as Parameters<typeof FinanceFormDialogShell>[0])
                  : child.type === FinanceConfirmationDialogShell
                    ? FinanceConfirmationDialogShell(child.props as Parameters<typeof FinanceConfirmationDialogShell>[0])
                    : child.props.children,
    );
    const nested = find(expanded, matches);
    if (nested) return nested;
  }
}

const byType = (type: Element["type"]) => (element: Element) => element.type === type;
const withText = (label: string) => (element: Element) => React.Children.toArray(element.props.children).some((child) => typeof child === 'string' && child.trim() === label.trim());
const formField = (placeholder: string) => (element: Element) => element.props.placeholder === placeholder && element.props.onChange;
const isOpen = (element: Element) => element.props.open === true && element.props.onOpenChange;
const openDialog = (element: Element) =>
  element.type !== InvestmentEditor
  && element.type !== InvestmentEntryEditor
  && element.type !== InvestmentDeleteConfirmation
  && element.type !== InstallmentPlanEditor
  && element.type !== InstallmentDeleteConfirmation
  && element.type !== FinanceFormDialogShell
  && element.type !== FinanceConfirmationDialogShell
  && isOpen(element);
const trigger = { currentTarget: null };
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Executa a view e seus handlers; substitui apenas o ciclo React/DOM, a rede e os toasts.
async function exercise(
  View: () => Element,
  respond: (request: Request) => Response | Promise<Response>,
  run: (render: () => Element, requests: Request[], feedback: string[]) => Promise<void>,
  options: { locale?: CanonicalLocale; updates?: boolean; layout?: boolean; onCommit?: (view: Element) => void } = {},
) {
  const internals = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const { H } = internals;
  const fetch = globalThis.fetch;
  const { success, error } = toast;
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const requests: Request[] = [];
  const feedback: string[] = [];
  const callbacks: { fn: unknown; inputs: unknown[] }[] = [];
  const deps: (readonly unknown[])[] = [];
  const cleanups: (() => void)[] = [];
  let mounted = false;
  function render() {
    let stateIndex = 0;
    let refIndex = 0;
    let callbackIndex = 0;
    let effectIndex = 0;
    const effects: (() => void)[] = [];
    function schedule(effect: () => void, inputs: readonly unknown[]) {
      const last = deps[effectIndex];
      if (!last || inputs.some((value, index) => !Object.is(last[index], value))) effects.push(effect);
      deps[effectIndex++] = inputs;
    }
    internals.H = {
      useState(initial: unknown) {
        const i = stateIndex++;
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
      },
      useRef: (current: unknown) => (refs[refIndex++] ??= { current }),
      useCallback(fn: unknown, inputs: unknown[]) {
        if (!options.updates) return fn;
        const index = callbackIndex++, previous = callbacks[index];
        if (previous && previous.inputs.length === inputs.length && inputs.every((value, i) => Object.is(value, previous.inputs[i]))) return previous.fn;
        callbacks[index] = { fn, inputs };
        return fn;
      },
      useMemo: (factory: () => unknown) => factory(),
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, options.locale),
      useId: () => 'test-id',
      useEffect: options.updates ? schedule : (effect: () => void) => { if (!mounted) effects.push(effect); },
      useLayoutEffect: options.layout ? schedule : () => {},
      useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
      useDebugValue: () => {},
    };
    try {
      const view = View();
      mounted = true;
      options.onCommit?.(view);
      effects.forEach(effect => {
        const cleanup: unknown = effect();
        if (typeof cleanup === 'function') cleanups.push(() => cleanup());
      });
      return view;
    } finally { internals.H = H; }
  }
  try {
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const request = { url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined };
      requests.push(request);
      return respond(request);
    }) as typeof fetch;
    toast.success = () => { feedback.push('success'); return 'success'; };
    toast.error = () => { feedback.push('error'); return 'error'; };
    render();
    await settle();
    await run(render, requests, feedback);
  } finally {
    cleanups.forEach(cleanup => cleanup());
    globalThis.fetch = fetch;
    toast.success = success;
    toast.error = error;
  }
}

const investmentsUrl = '/api/investments';
const transactionsUrl = `${investmentsUrl}/transactions`;
const installmentsUrl = '/api/installments';
function readFixture({ url }: Request) {
  if (url === investmentsUrl) return Response.json([a, b]);
  if (url === installmentsUrl) return Response.json([plan]);
  if (url === `${installmentsUrl}?id=p`) return Response.json(plan);
  if (url === `${transactionsUrl}?investmentId=a`) return history("Histórico A");
  return Response.json([]);
}

const field = (name: string) => (element: Element) => {
  const id = `investment-form-${name}`;
  return Boolean((element.props.id === id && element.props.onChange) ||
    (element.props.onValueChange && find(element.props.children, (child) => child.props.id === id)));
};
const editor = (view: Element) => find(view, openDialog)!;
const click = (node: ReactNode, label: string) => find(node, (element) => withText(label)(element) && element.props.onClick)!.props.onClick;
const portfolio = (view: Element) => find(view, byType(InvestmentPortfolio))!;
const edit = (view: Element, record: typeof a, detail: boolean) => detail
  ? click(view, ' Editar investimento')(trigger)
  : portfolio(view).props.onEdit(record, trigger);
const confirmDelete = (view: Element, detail: boolean) => detail
  ? click(view, ' Excluir investimento')(trigger)
  : portfolio(view).props.onDelete(a.id, trigger);
const controlledResponse = () => Promise.withResolvers<Response>();
const historyUrl = (id: string) => `${transactionsUrl}?investmentId=${id}`;

function assetControl(view: Element, origin: 'novo' | 'linha' | 'detalhe') {
  if (origin === 'detalhe') return find(view, withText('Editar investimento'))!;
  const props = portfolio(view).props as React.ComponentProps<typeof InvestmentPortfolio>;
  const list = withPtIntlDispatcher(() => InvestmentPortfolio(props));
  if (origin === 'novo') return find(list, byType(QuietHeading))!.props.actions;
  const table = find(list, node => Boolean(node.props.columns))!;
  const row = table.props.rows.find((record: typeof a) => record.id === a.id);
  const actions = table.props.columns.find((column: { key: string }) => column.key === 'actions');
  return find(actions.render(row), node => node.props['aria-label'] === `Editar investimento: ${row.name}`)!;
}

function assetFocusFixture() {
  const body = {};
  const doc = Object.assign(new EventTarget(), {
    body, activeElement: body, modal: false,
    querySelector() { return this.modal ? {} : null; },
    getElementById() { return heading; },
  });
  const button = () => ({ ownerDocument: doc, isConnected: true, disabled: false,
    matches(selector: string) { return selector === ':disabled' && this.disabled; },
    closest() { return null; },
    focus() { if (this.isConnected && !this.disabled) { doc.activeElement = this; doc.dispatchEvent(new Event('focusin')); } },
  });
  const heading = button();
  return { doc, button };
}

for (const flow of ['imediato', 'PUT e carteira retidos', '422 corrigido', 'histórico retido', 'Cancelar', 'incerteza', '503 e recuperação'] as const) {
  const choices = flow === 'histórico retido' ? ['nenhuma', 'outro foco', 'foco retomado', 'roda', 'tecla', 'toque', 'ponteiro', 'modal', 'registro', 'visita'] as const : ['nenhuma'] as const;
  for (const choice of choices) {
    test(`1.8 r2 detalhe 390×844: ${flow} — ${choice}`, async () => {
      const initial = useAppStore.getState();
      const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
      const { doc, button } = assetFocusFixture();
      const deliberate = button();
      const viewport = { top: 64, bottom: 784, width: 390 };
      const main = {
        scrollTop: 0, moves: 0,
        getBoundingClientRect: () => viewport,
        scrollBy({ top = 0 }: ScrollToOptions) { this.moves++; this.scrollTop += top; },
      };
      let position = 631, focusCalls = 0;
      const node = button();
      const source = {
        ...node,
        closest: (selector: string) => selector === 'main' ? main : null,
        contains: (target: unknown): boolean => target === source,
        getBoundingClientRect: () => ({ top: position - main.scrollTop, bottom: position + 44 - main.scrollTop, height: 44 }),
        focus() { focusCalls++; doc.activeElement = source; doc.dispatchEvent(new Event('focusin')); },
      };
      const sample = () => {
        const { top, bottom } = source.getBoundingClientRect();
        return { same: doc.activeElement === source, visible: top >= viewport.top && bottom <= viewport.bottom, top, bottom };
      };
      Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
      initial.setCurrentView('investments');
      const put = controlledResponse(), portfolioRead = controlledResponse(), historyRead = controlledResponse();
      const expandedHistory = () => Response.json(Array.from({ length: 8 }, (_, index) => ({
        id: `tx-a-${index}`, investmentId: 'a', type: 'DIVIDENDO', amount: 12.34, date: '2026-05-01', description: 'Histórico vigente A',
      })));
      let writes = 0, collectionReads = 0;
      try {
        await exercise(InvestmentsView, request => {
          if (request.method === 'PUT') {
            writes++;
            if (flow === 'incerteza') return new Response(null, { status: 503 });
            if (flow === '422 corrigido' && writes === 1) return new Response(null, { status: 422 });
            return flow === 'PUT e carteira retidos' ? put.promise : new Response(null, { status: 200 });
          }
          if (writes && flow !== 'incerteza' && request.url === investmentsUrl) {
            collectionReads++;
            if (flow === 'PUT e carteira retidos') return portfolioRead.promise;
            if (flow === '503 e recuperação' && collectionReads === 1) return new Response(null, { status: 503 });
          }
          if (writes && flow !== 'incerteza' && request.url === historyUrl('a')) {
            return flow === 'histórico retido' ? historyRead.promise : expandedHistory();
          }
          if (request.url === historyUrl('b')) return history('Histórico B');
          return readFixture(request);
        }, async (render, requests) => {
          portfolio(render()).props.onOpen(a); await settle();
          assetControl(render(), 'detalhe').props.onClick({ currentTarget: source });
          const editorProps = () => find(render(), byType(InvestmentEditor))!.props;
          editorProps().onFieldChange('name', 'Rascunho');
          const before = requests.length;
          if (flow === '422 corrigido') {
            await editorProps().onSave();
            expect(editorProps().rejected).toBe(true);
            expect(editorProps().form.name).toBe('Rascunho');
            expect(requests.slice(before).map(r => r.method)).toEqual(['PUT']);
            editorProps().onFieldChange('name', 'Corrigido');
          }
          const modal = editorProps();
          const submission = flow === 'Cancelar' ? Promise.resolve() : modal.onSave();
          if (flow === 'PUT e carteira retidos') {
            render();
            expect(editorProps().saving).toBe(true);
            expect(requests.slice(before).map(r => r.method)).toEqual(['PUT']);
            put.resolve(new Response(null, { status: 200 }));
          }
          await settle();
          if (flow === 'Cancelar' || flow === 'incerteza') modal.onOpenChange(false);
          expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
          doc.activeElement = doc.body;
          modal.onCloseAutoFocus(new Event('close', { cancelable: true }));
          const closed = sample();
          const movesAtClose = main.moves;
          if (choice === 'outro foco' || choice === 'foco retomado') deliberate.focus();
          if (choice === 'foco retomado') source.focus();
          if (choice === 'roda' || choice === 'toque' || choice === 'tecla') {
            doc.dispatchEvent(choice === 'tecla' ? Object.assign(new Event('keydown'), { key: 'PageUp' })
              : new Event(choice === 'roda' ? 'wheel' : 'touchmove'));
            main.scrollTop = 25;
          }
          if (choice === 'ponteiro') doc.dispatchEvent(new Event('pointerdown'));
          if (choice === 'modal') doc.modal = true;
          if (choice === 'registro') { initial.navigateTo({ view: 'investments', id: 'b' }); render(); await settle(); render(); }
          if (choice === 'visita') { initial.setCurrentView('accounts'); initial.setCurrentView('investments'); }
          const chosenFocus = doc.activeElement;
          const manualTop = main.scrollTop;
          const callsBeforeRead = focusCalls;
          if (flow === 'PUT e carteira retidos') portfolioRead.resolve(readFixture({ url: investmentsUrl, method: 'GET' }));
          if (flow === 'histórico retido') historyRead.resolve(expandedHistory());
          await submission; await settle(); render(); render();
          const stable = sample();
          expect(closed).toMatchObject({ same: true, visible: true });
          if (choice === 'nenhuma') expect(stable).toMatchObject({ same: true, visible: true });
          else {
            expect(main.moves).toBe(movesAtClose);
            expect(main.scrollTop).toBe(manualTop);
            expect(doc.activeElement).toBe(chosenFocus);
          }
          expect(focusCalls).toBe(callsBeforeRead);
          if (flow === 'histórico retido') expect(movesAtClose).toBe(0);
          if (flow === 'histórico retido' && choice === 'nenhuma') expect(main.moves).toBe(1);
          if (flow !== 'histórico retido') expect(main.moves).toBe(movesAtClose);
          if (flow === 'Cancelar' || flow === 'incerteza') expect(main.moves).toBe(0);
          const expectedReads = flow === 'Cancelar' || flow === 'incerteza' ? [] : [investmentsUrl, historyUrl('a')];
          if (choice === 'registro') expectedReads.push(historyUrl('b'));
          expect(requests.slice(before).filter(r => r.method === 'GET').map(r => r.url)).toEqual(expectedReads);
          if (flow === 'incerteza' || flow === '503 e recuperação') {
            const notice = find(render(), byType(QuietFeedback))!.props;
            const recovery = button();
            notice.readbackRef.current = recovery;
            recovery.focus();
            const reading = notice.onReadback();
            render();
            recovery.isConnected = false;
            doc.activeElement = doc.body;
            await reading; render();
            expect(sample()).toMatchObject({ same: true, visible: true });
            expect(main.moves).toBe(movesAtClose);
            expect(requests.slice(before).filter(r => r.method === 'GET').map(r => r.url))
              .toEqual([...expectedReads, investmentsUrl, historyUrl('a')]);
          }
          expect(requests.slice(before).filter(r => r.method !== 'GET').map(r => [r.method, JSON.parse(r.body!)]))
            .toEqual(flow === 'Cancelar' ? [] : [['PUT', { id: 'a', name: 'Rascunho' }],
              ...(flow === '422 corrigido' ? [['PUT', { id: 'a', name: 'Corrigido' }]] : [])]);
        }, { updates: true, layout: true, onCommit: view => {
          // A caixa anda quando os lançamentos são substituídos pelo carregamento e voltam.
          const entries = find(view, byType(InvestmentEntries))?.props.transactions as unknown[] | undefined;
          position = entries && entries.length > 1 ? 1348 : entries ? 631 : 530;
        } });
      } finally {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
        useAppStore.setState(initial, true);
      }
    });
  }
}

for (const next of [a, b]) {
  for (const phase of ['uncertain', 'readback'] as const) {
    test(`1.8 r1: callback ${phase} de A não consome a nova recuperação de ${next.id.toUpperCase()}`, async () => {
      const initial = useAppStore.getState();
      const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
      const { doc, button } = assetFocusFixture();
      const originA = button();
      const nextOrigin = next.id === a.id ? originA : button();
      Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
      initial.setCurrentView('investments');
      let failFirstRead = false;
      try {
        await exercise(InvestmentsView, request => {
          if (request.method === 'PUT') {
            failFirstRead = phase === 'readback';
            return new Response(null, { status: failFirstRead ? 200 : 503 });
          }
          if (request.url === investmentsUrl && failFirstRead) {
            failFirstRead = false;
            return new Response(null, { status: 503 });
          }
          if (request.url === historyUrl(b.id)) return history('Histórico B');
          return readFixture(request);
        }, async (render, requests) => {
          const notice = () => find(render(), byType(QuietFeedback))!.props;
          const submit = async (source: typeof originA, name: string) => {
            assetControl(render(), 'detalhe').props.onClick({ currentTarget: source });
            const editorProps = () => find(render(), byType(InvestmentEditor))!.props;
            editorProps().onFieldChange('name', name);
            await editorProps().onSave();
            if (phase === 'uncertain') editorProps().onOpenChange(false);
            expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
            expect(notice().status).toBe(phase);
          };
          const recover = async (control: ReturnType<typeof notice>, recovery: typeof originA, source: typeof originA) => {
            control.readbackRef.current = recovery;
            recovery.focus();
            const reading = control.onReadback();
            render();
            recovery.isConnected = false;
            doc.activeElement = doc.body;
            await reading;
            expect(notice().status).toBe(phase === 'uncertain' ? 'checked' : 'saved');
            expect(doc.activeElement).toBe(source);
          };

          portfolio(render()).props.onOpen(a); await settle();
          await submit(originA, 'Primeira alteração');
          const retired = notice();
          await recover(retired, button(), originA);
          if (next.id !== a.id) {
            click(render(), 'Voltar aos investimentos')();
            render();
            portfolio(render()).props.onOpen(next); await settle();
          }
          await submit(nextOrigin, 'Segunda alteração');
          const current = notice();
          const recovery = button();
          current.readbackRef.current = recovery;
          recovery.focus();
          const before = requests.length;
          await retired.onReadback();
          expect({ requests: requests.slice(before), status: notice().status, focusRetained: doc.activeElement === recovery })
            .toEqual({ requests: [], status: phase, focusRetained: true });

          await recover(current, recovery, nextOrigin);
          expect(requests.slice(before).map(({ method, url }) => [method, url])).toEqual([
            ['GET', investmentsUrl], ['GET', historyUrl(next.id)],
          ]);
          expect(requests.filter(r => r.method !== 'GET').map(r => [r.method, JSON.parse(r.body!)])).toEqual([
            ['PUT', { id: a.id, name: 'Primeira alteração' }], ['PUT', { id: next.id, name: 'Segunda alteração' }],
          ]);
          expect(find(render(), byType(InvestmentEntries))!.props.transactions[0].description)
            .toBe(next.id === a.id ? 'Histórico A' : 'Histórico B');
        }, { updates: true, layout: true });
      } finally {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
        useAppStore.setState(initial, true);
      }
    });
  }
}

for (const origin of ['novo', 'linha', 'detalhe'] as const) {
  for (const flow of ['cancelar', '422', '503 na escrita', 'transporte', '202', 'GET imediato', 'GET retido', 'GET 503'] as const) {
    test(`1.8 ${origin}: conserva o acionador em ${flow} e só recupera por leitura`, async () => {
      const initial = useAppStore.getState();
      const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
      const { doc, button } = assetFocusFixture();
      const source = button();
      const recovery = button();
      Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
      const firstRead = controlledResponse(), recoveryRead = controlledResponse(), detailRead = controlledResponse();
      const candidate = { ...a, name: 'Nome persistido', currentBalance: 1460 };
      const uncertain = flow === '503 na escrita' || flow === 'transporte' || flow === '202';
      const confirmed = flow.startsWith('GET');
      const writes = flow !== 'cancelar';
      let attempted = false, portfolioReads = 0;
      initial.setCurrentView('investments');
      try {
        await exercise(InvestmentsView, request => {
          if (request.method !== 'GET') {
            attempted = true;
            if (flow === 'transporte') throw new Error('Transporte sintético');
            return new Response(null, { status: flow === '422' ? 422 : flow === '202' ? 202 : uncertain ? 503 : 200 });
          }
          if (attempted && request.url === investmentsUrl) {
            portfolioReads++;
            if (confirmed && portfolioReads === 1 && flow !== 'GET imediato') return firstRead.promise;
            if (uncertain || flow === 'GET 503') return recoveryRead.promise;
            return Response.json([b, candidate]);
          }
          if (attempted && flow === 'GET retido' && request.url === historyUrl('a')) return detailRead.promise;
          return readFixture(request);
        }, async (render, requests) => {
          const detail = origin === 'detalhe';
          if (detail) { portfolio(render()).props.onOpen(a); await settle(); }
          const control = () => {
            const element = assetControl(render(), origin);
            source.disabled = Boolean(element.props.disabled);
            return element.props;
          };
          const event = { currentTarget: source, preventDefault() {} };
          const originalClick = control().onClick;
          const before = requests.length;
          source.focus(); originalClick(event);
          const draft = find(render(), byType(InvestmentEditor))!.props;
          doc.activeElement = button();
          draft.onFieldChange('name', 'Nome novo');
          const submit = find(render(), byType(InvestmentEditor))!.props.onSave;
          const submitting = writes ? submit() : Promise.resolve();
          await settle();
          if (flow === '422') {
            const rejected = find(render(), byType(InvestmentEditor))!.props;
            expect(rejected.rejected).toBe(true);
            expect(rejected.blocked).toBe(false);
            expect(rejected.form.name).toBe('Nome novo');
          }
          if (!confirmed) draft.onOpenChange(false);
          expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
          const closed = control();
          doc.activeElement = doc.body;
          draft.onCloseAutoFocus(new Event('close', { cancelable: true }));
          expect(doc.activeElement).toBe(source);
          const locked = () => {
            const current = control();
            expect(Boolean(current.disabled)).toBe(false);
            expect(current['aria-disabled']).toBe(true);
            // Botões nativos encaminham ponteiro, Enter e Espaço ao mesmo onClick.
            for (const detail of [1, 0, 0]) current.onClick?.({ ...event, detail });
            originalClick(event);
            expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
          };
          if (uncertain || flow === 'GET retido' || flow === 'GET 503') locked();
          if (flow === 'GET retido' || flow === 'GET 503') {
            firstRead.resolve(flow === 'GET 503' ? new Response(null, { status: 503 }) : Response.json([b, candidate]));
            if (detail && flow === 'GET retido') {
              await settle();
              locked();
              expect(doc.activeElement).toBe(source);
              detailRead.resolve(history('Histórico da releitura'));
            }
          }
          await submitting; await settle();
          control();
          expect(doc.activeElement).toBe(source);
          const operationReads = confirmed ? [investmentsUrl, ...(detail ? [historyUrl('a')] : [])] : [];
          expect(requests.slice(before).filter(r => r.method === 'GET').map(r => r.url)).toEqual(operationReads);
          if (uncertain || flow === 'GET 503') {
            locked();
            const notice = find(render(), byType(QuietFeedback))!.props;
            expect(notice.status).toBe(uncertain ? 'uncertain' : 'readback');
            if (notice.readbackRef) notice.readbackRef.current = recovery;
            recovery.focus();
            const reading = notice.onReadback();
            render();
            recovery.isConnected = false;
            doc.activeElement = doc.body;
            locked();
            recoveryRead.resolve(Response.json([b, candidate]));
            await reading; await settle(); render();
            expect(find(render(), byType(QuietFeedback))!.props.status).toBe(uncertain ? 'checked' : 'saved');
            expect(doc.activeElement).toBe(source);
            operationReads.push(investmentsUrl, ...(detail ? [historyUrl('a')] : []));
          }
          expect(requests.slice(before).filter(r => r.method === 'GET').map(r => r.url)).toEqual(operationReads);
          if (operationReads.length) {
            const view = render();
            if (detail) {
              expect(find(view, byType(QuietHeading))!.props.title).toBe('Nome persistido');
              expect(renderWithIntl(find(view, node => node.props.label === 'Posição do investimento')!)).toContain('R$ 1.460,00');
              expect(find(view, byType(InvestmentEntries))!.props.transactions[0].description)
                .toBe(flow === 'GET retido' ? 'Histórico da releitura' : 'Histórico A');
            } else {
              expect(portfolio(view).props.records).toEqual([b, candidate]);
            }
          }
          expect(requests.slice(before).filter(r => r.method !== 'GET').map(r => [r.method, JSON.parse(r.body!)])).toEqual(
            !writes ? [] : origin === 'novo' ? [['POST', { name: 'Nome novo', type: 'STOCK', investedAmount: 0, yieldRate: 0 }]]
              : [['PUT', { id: 'a', name: 'Nome novo' }]],
          );
          expect(Boolean(closed.disabled)).toBe(false);
        }, { updates: true, layout: true });
      } finally {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
        useAppStore.setState(initial, true);
      }
    });
  }
}

test('1.8 HTTP 422 permite corrigir e enviar o mesmo ativo sem GET intermediário', async () => {
  let writes = 0;
  await exercise(InvestmentsView, request => {
    if (request.method === 'PUT') return new Response(null, { status: ++writes === 1 ? 422 : 200 });
    return readFixture(request);
  }, async (render, requests) => {
    const before = requests.length;
    edit(render(), a, false);
    const modal = () => find(render(), byType(InvestmentEditor))!.props;
    modal().onFieldChange('name', 'Recusado');
    await modal().onSave();
    expect(modal().form.name).toBe('Recusado');
    expect(modal().blocked).toBe(false);
    expect(requests.slice(before).map(request => request.method)).toEqual(['PUT']);
    modal().onFieldChange('name', 'Corrigido');
    await modal().onSave();
    expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
    expect(requests.slice(before)).toEqual([
      { method: 'PUT', url: investmentsUrl, body: JSON.stringify({ id: 'a', name: 'Recusado' }) },
      { method: 'PUT', url: investmentsUrl, body: JSON.stringify({ id: 'a', name: 'Corrigido' }) },
      { method: 'GET', url: investmentsUrl, body: undefined },
    ]);
  });
});

for (const choice of ['nenhuma', 'outro foco', 'perdeu outro foco', 'outro ponteiro', 'conferência sem foco', 'painel', 'registro', 'privacidade', 'modal', 'visita', 'origem removida', 'GET 503'] as const) {
  test(`1.8 recuperação no detalhe: ${choice}`, async () => {
    const initial = useAppStore.getState();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const { doc, button } = assetFocusFixture();
    const source = button(), recovery = button(), deliberate = button();
    Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
    initial.setCurrentView('investments');
    const reread = controlledResponse();
    let attempted = false;
    try {
      await exercise(InvestmentsView, request => {
        if (request.method === 'PUT') { attempted = true; return new Response(null, { status: 503 }); }
        if (attempted && request.url === investmentsUrl) return reread.promise;
        return readFixture(request);
      }, async (render, requests) => {
        portfolio(render()).props.onOpen(a); await settle();
        assetControl(render(), 'detalhe').props.onClick({ currentTarget: source });
        const operation = find(render(), byType(InvestmentEditor))!.props;
        operation.onFieldChange('name', 'Nome novo');
        await find(render(), byType(InvestmentEditor))!.props.onSave();
        operation.onOpenChange(false);
        const notice = find(render(), byType(QuietFeedback))!.props;
        if (notice.readbackRef) notice.readbackRef.current = recovery;
        if (choice !== 'conferência sem foco') recovery.focus();
        const reading = notice.onReadback();
        render();
        recovery.isConnected = false;
        doc.activeElement = doc.body;
        if (choice === 'outro foco' || choice === 'perdeu outro foco') deliberate.focus();
        if (choice === 'perdeu outro foco') { deliberate.isConnected = false; doc.activeElement = doc.body; }
        if (choice === 'outro ponteiro') doc.dispatchEvent(new Event('pointerdown'));
        if (choice === 'modal') doc.modal = true;
        if (choice === 'painel') { click(render(), 'Voltar aos investimentos')(); render(); }
        if (choice === 'registro') { initial.navigateTo({ view: 'investments', id: 'b' }); render(); }
        if (choice === 'visita') { initial.setCurrentView('accounts'); initial.setCurrentView('investments'); render(); }
        if (choice === 'privacidade') { initial.setShowValues(false); initial.setShowValues(true); render(); }
        if (choice === 'origem removida') source.isConnected = false;
        const afterChoice = doc.activeElement;
        reread.resolve(choice === 'GET 503' ? new Response(null, { status: 503 }) : Response.json([a, b]));
        await reading; await settle(); render(); await settle(); render();
        if (choice === 'nenhuma') expect(doc.activeElement).toBe(source);
        else if (choice === 'registro') expect(doc.activeElement).not.toBe(source);
        else expect(doc.activeElement).toBe(afterChoice);
        expect(requests.filter(r => r.method === 'PUT')).toHaveLength(1);
      }, { updates: true, layout: true });
    } finally {
      if (previous) Object.defineProperty(globalThis, 'document', previous);
      else Reflect.deleteProperty(globalThis, 'document');
      useAppStore.setState(initial, true);
    }
  });
}

test('R8 histórico: reabrir após 503 vigente recupera a confirmação sem repetir GET do histórico ou POST', async () => {
  const initial = useAppStore.getState();
  const old = controlledResponse(), portfolioRetry = controlledResponse();
  let saved = false, portfolioReads = 0, reads = 0;
  try {
    await exercise(InvestmentsView, request => {
      if (request.method === 'POST') { saved = true; return new Response(null, { status: 201 }); }
      if (saved && request.url === investmentsUrl && ++portfolioReads === 2) return portfolioRetry.promise;
      if (saved && request.url === historyUrl(a.id)) {
        if (++reads === 1) return old.promise;
        if (reads === 2) return new Response(null, { status: 503 });
        return history('Confirmado');
      }
      return readFixture(request);
    }, async (render, requests) => {
      const entries = () => find(render(), byType(InvestmentEntries))?.props;
      const notice = () => find(render(), byType(QuietFeedback))!.props.status;
      portfolio(render()).props.onOpen(a); await settle();
      entries()!.onNew(trigger);
      find(render(), formField('0,00'))!.props.onChange({ target: { value: '25' } });
      const writing = click(editor(render()), 'Registrar')(); await settle();
      initial.navigateTo({ view: 'investments', id: a.id }); render(); await settle();
      expect(notice()).toBe('readback');
      click(render(), 'Voltar aos investimentos')(); await settle();
      portfolio(render()).props.onOpen(a); await settle();
      expect(entries()?.transactions[0].description).toBe('Confirmado');
      expect(notice()).toBe('refreshing');
      portfolioRetry.resolve(Response.json([a, b])); await settle();
      expect(entries()?.disabled).toBe(false);
      old.resolve(new Response(null, { status: 503 })); await writing; await settle();
      expect(entries()?.disabled).toBe(false);
      expect(notice()).toBe('saved');
      expect(reads).toBe(3);
      expect(requests.filter(r => r.method !== 'GET')).toHaveLength(1);
    }, { updates: true });
  } finally { useAppStore.setState(initial, true); }
});

for (const source of [investmentsUrl, transactionsUrl]) {
  test(`R8 fechar histórico retido não dispensa ${source} nem bloqueia a carteira após recuperação`, async () => {
    const required = controlledResponse(), old = controlledResponse();
    let posted = false, served = false;
    await exercise(InvestmentsView, request => {
      if (request.method === 'POST') { posted = true; return new Response(null, { status: 201 }); }
      if (posted && request.url === historyUrl(a.id)) return old.promise;
      if (posted && request.url === source && !served) { served = true; return required.promise; }
      return readFixture(request);
    }, async (render, requests) => {
      portfolio(render()).props.onOpen(a); await settle();
      find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
      find(editor(render()), byType(Select))!.props.onValueChange('DIVIDENDO');
      find(render(), formField('0,00'))!.props.onChange({ target: { value: '25' } });
      const writing = click(editor(render()), 'Registrar')(); await settle();
      click(render(), 'Voltar aos investimentos')(); await settle();
      const notice = () => find(render(), byType(QuietFeedback))!.props;
      expect(notice().status).toBe('refreshing');
      required.resolve(new Response(null, { status: 503 })); await settle();
      expect(notice().status).toBe('readback');
      await notice().onReadback();
      expect(portfolio(render()).props.busy).toBe(false);
      old.resolve(new Response(null, { status: 503 })); await writing;
      expect(notice().status).toBe('saved');
      expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
    });
  });
}

for (const via of ['lista', 'intenção']) for (const destination of [a, b]) {
  for (const first of ['antiga', 'vigente']) for (const status of [200, 503]) {
    test(`R8 histórico A → ${destination.id} por ${via}: ${first} primeiro, vigente ${status}`, async () => {
      const initial = useAppStore.getState();
      const old = controlledResponse(), latest = controlledResponse();
      let saved = false, reads = 0;
      const row = (investmentId: string) => ({ id: `tx-${investmentId}`, investmentId, type: 'APORTE', amount: 25,
        date: '2026-12-14', description: `Movimento ${investmentId}` });
      const updated = () => Response.json([row(destination.id)]);
      const failure = () => new Response(null, { status: 503 });
      try {
        await exercise(InvestmentsView, request => {
          if (request.method === 'POST') { saved = true; return Response.json(row(a.id), { status: 201 }); }
          if (saved && request.url.startsWith(`${transactionsUrl}?`)) {
            reads++;
            return reads === 1 ? old.promise : reads === 2 ? latest.promise : updated();
          }
          if (saved && request.url === investmentsUrl) return Response.json([{ ...a, currentBalance: 1375 }, b]);
          return readFixture(request);
        }, async (render, requests) => {
          const entries = () => find(render(), byType(InvestmentEntries))?.props;
          const notice = () => find(render(), byType(QuietFeedback))?.props;
          portfolio(render()).props.onOpen(a); await settle();
          entries()!.onNew(trigger);
          find(render(), formField('0,00'))!.props.onChange({ target: { value: '25' } });
          const writing = click(editor(render()), 'Registrar')(); await settle();
          expect(notice()?.status).toBe('refreshing');
          if (via === 'lista') {
            click(render(), 'Voltar aos investimentos')(); await settle();
            portfolio(render()).props.onOpen(destination);
          } else {
            initial.navigateTo({ view: 'investments', id: destination.id }); render();
          }
          await settle();
          expect(find(render(), byType(QuietHeading))?.props.title).toBe(destination.name);
          expect(requests.filter(r => r.url.startsWith(`${transactionsUrl}?`)).map(r => r.url))
            .toEqual([historyUrl('a'), historyUrl('a'), historyUrl(destination.id)]);
          const obsolete = () => old.resolve(status === 200 ? failure() : Response.json([row('a')]));
          if (first === 'antiga') {
            obsolete(); await settle();
            expect(notice()?.status).not.toBe('readback');
            expect(entries()).toBeUndefined();
          }
          latest.resolve(status === 200 ? updated() : failure()); await settle();
          function verify(ok: boolean) {
            expect(notice()?.status).not.toBe('refreshing');
            if (ok) {
              expect(entries()?.transactions).toEqual([row(destination.id)]);
              expect(entries()?.disabled).toBe(false);
              expect(notice()?.status).not.toBe('readback');
              expect(find(render(), node => node.props.role === 'alert')).toBeUndefined();
            } else {
              expect(entries()).toBeUndefined();
              expect(notice()?.status).not.toBe('saved');
              expect(find(render(), node => node.props.role === 'alert')).toBeDefined();
            }
          }
          verify(status === 200);
          if (first === 'vigente') { obsolete(); await settle(); verify(status === 200); }
          if (status === 503) {
            if (notice()?.status === 'readback') await notice()!.onReadback();
            else await click(render(), 'Tentar novamente')();
            await settle(); verify(true);
          }
          await writing;
          expect(requests.filter(r => r.method !== 'GET').map(r => [r.method, r.url])).toEqual([['POST', transactionsUrl]]);
          expect(reads).toBe(status === 503 ? 3 : 2);
        }, { updates: true });
      } finally { useAppStore.setState(initial, true); }
    });
  }
}

test('R1 edição nominal não reenvia vínculos ou metadados substituídos por GET concorrente', async () => {
  const before = { ...a, accountId: 'old', categoryId: 'old', brokerage: 'Antiga', ticker: 'ABC11', description: 'Original' };
  const after = { ...before, accountId: 'new', categoryId: 'new', brokerage: 'Nova', ticker: 'XYZ12', description: 'Nova descrição', yieldRate: 5 };
  let latest = before;
  await exercise(InvestmentsView, request => request.url === investmentsUrl ? Response.json([latest]) : readFixture(request), async (render, requests) => {
    edit(render(), before, false);
    find(editor(render()), field('name'))!.props.onChange({ target: { value: 'Atualizado' } });
    latest = after;
    await portfolio(render()).props.onRetry();
    expect(portfolio(render()).props.records[0].accountId).toBe('new');
    await click(editor(render()), 'Salvar')();
    const updates = requests.filter(r => r.method === 'PUT').map(r => JSON.parse(r.body!));
    expect(updates).toEqual([{ id: 'a', name: 'Atualizado' }]);
  });
});

test('R1 movimentação: editar a descrição após refresh não restaura notas, data, quantidade ou preço anteriores', async () => {
  const original = { id: 'tx1', investmentId: 'a', type: 'VENDA', date: '2026-05-01', amount: 120, quantity: 2, unitPrice: 60, notes: 'Antiga', description: 'Venda' };
  let latest = original;
  const initial = useAppStore.getState();
  try {
    await exercise(InvestmentsView, request => request.url === historyUrl('a') ? Response.json([latest]) : readFixture(request), async (render, requests) => {
      portfolio(render()).props.onOpen(a);
      await settle();
      find(render(), byType(InvestmentEntries))!.props.onEdit(original, trigger);
      find(editor(render()), node => node.props.id === 'investment-tx-description')!.props.onChange({ target: { value: 'Venda parcial' } });
      latest = { ...original, quantity: 4, unitPrice: 30, notes: 'Nova', date: '2026-05-02' };
      initial.refresh();
      render();
      await settle();
      expect(find(render(), byType(InvestmentEntries))!.props.transactions[0].notes).toBe('Nova');
      await click(editor(render()), 'Salvar')();
      expect(requests.filter(r => r.method === 'PUT').map(r => JSON.parse(r.body!))).toEqual([{ id: 'tx1', description: 'Venda parcial' }]);
    }, { updates: true });
  } finally { useAppStore.setState(initial); }
});

for (const locale of CANONICAL_LOCALES) {
  test(`R2 ${locale}: APORTE → VENDA usa o valor legado exato na prévia e omite amount no PUT`, async () => {
    const asset = { ...a, currentBalance: 500, investedAmount: 300 };
    const tx = { id: 'legacy', investmentId: a.id, type: 'APORTE', amount: 12.345, date: '2026-05-01' };
    await exercise(InvestmentsView, request => {
      if (request.url === investmentsUrl) return Response.json([asset]);
      if (request.url === historyUrl(a.id)) return Response.json([tx]);
      if (request.method === 'PUT') return Response.json({ ...tx, type: 'VENDA' });
      return readFixture(request);
    }, async (render, requests) => {
      portfolio(render()).props.onOpen(asset);
      await settle();
      find(render(), byType(InvestmentEntries))!.props.onEdit(tx, trigger);
      const entry = () => find(render(), byType(InvestmentEntryEditor))!.props as React.ComponentProps<typeof InvestmentEntryEditor>;
      const preview = () => {
        const props = entry();
        const shell = withPtIntlDispatcher(() => InvestmentEntryEditor(props), locale);
        return renderWithIntl(<>{shell.props.children}</>, locale);
      };
      const original = entry().form.amount;
      expect(original).toBe(locale === 'en' ? '12.345' : '12,345');
      entry().onFieldChange('type', 'VENDA');
      // 500 − 12,345 − 12,345 = 475,31; a base perde apenas o aporte.
      const html = preview();
      expect(html.includes(locale === 'en' ? '475.31' : '475,31')).toBe(true);
      expect(html).toContain(locale === 'en' ? '287.66' : '287,66');
      entry().onFieldChange('amount', locale === 'en' ? '12.346' : '12,346');
      expect(preview()).not.toContain(locale === 'en' ? '475.31' : '475,31');
      await entry().onSave();
      expect(requests.filter(r => r.method === 'PUT')).toHaveLength(0);
      entry().onFieldChange('amount', original);
      expect(preview()).toContain(locale === 'en' ? '475.31' : '475,31');
      await entry().onSave();
      expect(requests.filter(r => r.method === 'PUT').map(r => [r.url, JSON.parse(r.body!)])).toEqual([
        [transactionsUrl, { id: 'legacy', type: 'VENDA' }],
      ]);
    }, { locale });
  });

  test(`R1 ${locale}: renomear preserva base Float acumulada sem arredondar ou regravar`, async () => {
    const record = { ...a, investedAmount: 0.1 + 0.2 };
    await exercise(InvestmentsView, request => request.url === investmentsUrl ? Response.json([record]) : readFixture(request), async (render, requests) => {
      edit(render(), record, false);
      find(editor(render()), field('name'))!.props.onChange({ target: { value: 'Novo nome' } });
      await find(render(), byType(InvestmentEditor))!.props.onSave();
      expect(requests.filter(r => r.method === 'PUT').map(r => JSON.parse(r.body!))).toEqual([{ id: 'a', name: 'Novo nome' }]);
    }, { locale });
  });
}

test('R1 digitar ABC11, apagar, substituir e limpar com privacidade preserva o recorte sem exibir dígitos', async () => {
  const initial = useAppStore.getState();
  initial.setShowValues(false);
  const records = [{ ...a, ticker: 'ABC11' }, { ...b, ticker: 'ABC12' }];
  try {
    await exercise(InvestmentsView, request => request.url === investmentsUrl ? Response.json(records) : readFixture(request), async render => {
      const search = () => {
        const props = portfolio(render()).props as React.ComponentProps<typeof InvestmentPortfolio>;
        const view = withPtIntlDispatcher(() => InvestmentPortfolio(props));
        const filters = find(view, byType(QuietFilters))!.props;
        expect(filters.search).not.toMatch(/\d/);
        return filters;
      };
      for (const character of 'ABC11') {
        const control = search();
        control.onSearchChange(control.search + character);
      }
      expect(search().count).toBe(1);
      expect(portfolio(render()).props.search).toBe('ABC11');
      search().onSearchChange(search().search.slice(0, -1));
      expect(search().count).toBe(2);
      search().onSearchChange(search().search + '2');
      expect(portfolio(render()).props.search).toBe('ABC12');
      expect(renderWithIntl(portfolio(render()))).not.toContain('ABC12');
      search().onClear();
      expect(search().search).toBe('');
      expect(search().count).toBe(2);
    });
  } finally { useAppStore.setState(initial); }
});

for (const rowInFilter of [true, false]) {
  test(`R1 voltar da busca global foca ${rowInFilter ? 'a linha correta' : 'o H1 se a linha ficou fora do recorte'}`, async () => {
    const initial = useAppStore.getState();
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
    let focused = '';
    Object.defineProperty(globalThis, 'document', { configurable: true, value: {
      getElementById: (id: string) => !rowInFilter && id === 'investment-row-b' ? null : { focus: () => { focused = id; } },
    } });
    try {
      await exercise(InvestmentsView, readFixture, async render => {
        if (!rowInFilter) portfolio(render()).props.onSearch('Investimento A');
        initial.navigateTo({ view: 'investments', id: b.id });
        initial.setSelectedInvestmentId(b.id);
        render();
        await settle();
        const detail = render();
        expect(find(detail, byType(QuietHeading))?.props.title).toBe(b.name);
        expect(focused).toBe('investment-detail-title');
        expect(useAppStore.getState().target).toBeNull();
        expect(useAppStore.getState().selectedInvestmentId).toBeNull();
        click(detail, 'Voltar aos investimentos')();
        render();
        expect(focused).toBe(rowInFilter ? 'investment-row-b' : 'investments-title');
      }, { updates: true, layout: true });
    } finally {
      if (previous) Object.defineProperty(globalThis, 'document', previous);
      else Reflect.deleteProperty(globalThis, 'document');
      useAppStore.setState(initial);
    }
  });
}

for (const status of [202, 408, 503, 201]) {
  test(`movimentação HTTP ${status}: conferir ou reler sem repetir a gravação`, async () => {
    let reads = 0;
    await exercise(InvestmentsView, (request) => {
      if (request.method === 'POST') return new Response(null, { status });
      if (request.url === investmentsUrl && ++reads === 2 && status === 201) return new Response(null, { status: 503 });
      return readFixture(request);
    }, async (render, requests) => {
      portfolio(render()).props.onOpen(a);
      await settle();
      find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
      find(render(), formField('0,00'))!.props.onChange({ target: { value: '34,50' } });
      const submit = click(editor(render()), 'Registrar');
      await submit();
      await settle();
      const feedback = find(render(), byType(QuietFeedback));
      expect(feedback?.props.status).toBe(status === 201 ? 'readback' : 'uncertain');
      await submit();
      await feedback!.props.onReadback();
      expect(find(render(), byType(QuietFeedback))?.props.status).toBe(status === 201 ? 'saved' : 'checked');
      const posts = requests.filter(request => request.method === 'POST');
      expect(posts).toHaveLength(1);
      expect(JSON.parse(posts[0].body!).amount).toBe(34.5);
      expect(reads).toBe(status === 201 ? 3 : 2);
    });
  });
}

test('cadastro envia posição inicial independente da base e rejeita entrada parcial', async () => {
  await exercise(InvestmentsView, readFixture, async (render, requests) => {
    portfolio(render()).props.onNew(trigger);
    const change = (key: string, value: string) => find(editor(render()), field(key))?.props.onChange({ target: { value } });
    change('name', 'ETF');
    change('investedAmount', '1.200,50');
    change('currentBalance', '13erro');
    await click(editor(render()), 'Criar')();
    expect(requests.some(request => request.method === 'POST')).toBe(false);
    change('currentBalance', '1.250,30');
    await click(editor(render()), 'Criar')();
    expect(JSON.parse(requests.find(request => request.method === 'POST')!.body!)).toMatchObject({ currentBalance: 1250.3, investedAmount: 1200.5 });
  });
});

for (const [mode, detail, method, submit] of [
  ['criação', false, 'POST', 'Criar'],
  ['edição na carteira', false, 'PUT', 'Salvar'],
  ['edição no detalhe', true, 'PUT', 'Salvar'],
] as const) {
  const editMode = method === 'PUT';
  const record = {
    ...a, yieldRate: 4.2, description: 'Descrição A', brokerage: 'Corretora A', ticker: 'QA1',
    accountId: 'conta-a', categoryId: 'categoria-a',
  };
  for (const outcome of ['HTTP 503', 'fetch rejeitado', 'OK, GET 503'] as const) {
    test(`${mode}: campos, validação e payload com ${outcome}`, async () => {
      const reread = controlledResponse();
      let reads = 0;
      await exercise(InvestmentsView, (request) => {
        if (request.method === method) {
          if (outcome === 'fetch rejeitado') return Promise.reject(new Error('Transporte sintético'));
          return outcome === 'HTTP 503' ? Response.json({ error: 'Indisponível' }, { status: 503 }) : Response.json({});
        }
        if (request.url === investmentsUrl) return ++reads === 1 ? Response.json([record, b]) : reread.promise;
        return readFixture(request);
      }, async (render, requests, feedback) => {
        if (detail) { portfolio(render()).props.onOpen(record); await settle(); }
        if (editMode) edit(render(), record, detail);
        else portfolio(render()).props.onNew(trigger);
        const formValues = () => Object.fromEntries([
          'name', 'type', 'description', 'investedAmount', 'yieldRate', 'brokerage', 'ticker', 'accountId', 'categoryId',
        ].map((name) => [name, find(editor(render()), field(name))!.props.value]));
        expect(formValues()).toEqual(editMode ? {
          name: 'Investimento A', type: 'CDB', description: 'Descrição A', investedAmount: '1200', yieldRate: '4,2',
          brokerage: 'Corretora A', ticker: 'QA1', accountId: 'conta-a', categoryId: 'categoria-a',
        } : {
          name: '', type: 'STOCK', description: '', investedAmount: '', yieldRate: '0', brokerage: '', ticker: '',
          accountId: 'none', categoryId: 'none',
        });
        const change = (name: string, value: string) => {
          const props = find(editor(render()), field(name))!.props;
          if (props.onValueChange) props.onValueChange(value);
          else props.onChange({ target: { value } });
        };
        const before = requests.length;
        const save = () => click(editor(render()), submit)();
        change('name', '  ');
        await save();
        expect(feedback).toEqual(['error']);
        expect(requests).toHaveLength(before);
        expect(formValues().name).toBe('  ');
        // Valores exatos: omissão dos opcionais vazios; texto opcional não é normalizado.
        change('name', '  Rascunho QA  ');
        change('type', 'ETF');
        change('investedAmount', '12,75');
        change('yieldRate', '');
        change('description', '   ');
        change('brokerage', '');
        change('ticker', 'QA2');
        change('accountId', 'conta-b');
        change('categoryId', 'categoria-b');
        const draft = formValues();
        const result = save();
        await settle();
        const [mutation, ...gets] = requests.slice(before);
        expect(mutation).toMatchObject({ url: investmentsUrl, method });
        expect(JSON.parse(mutation.body!)).toEqual({
          ...(editMode ? { id: 'a' } : {}), name: 'Rascunho QA', type: 'ETF', description: '   ',
          investedAmount: 12.75, yieldRate: 0, ticker: 'QA2', accountId: 'conta-b', categoryId: 'categoria-b',
        });
        if (outcome === 'OK, GET 503') {
          expect(feedback).toEqual(['error', 'success']);
          expect(find(render(), openDialog)).toBeUndefined();
          expect(gets.map(({ method, url }) => [method, url])).toEqual([
            ['GET', investmentsUrl], ...(detail ? [['GET', historyUrl('a')]] : []),
          ]);
          reread.resolve(Response.json({ error: 'Indisponível' }, { status: 503 }));
          await result;
          expect(find(render(), openDialog)).toBeUndefined();
          expect(feedback).toEqual(['error', 'success']);
          expect(detail ? find(render(), byType(QuietHeading))?.props.title : portfolio(render()).props.loadError)
            .toBe(detail ? a.name : true);
        } else {
          expect(feedback).toEqual(['error', 'error']);
          expect(gets).toEqual([]);
          expect(formValues()).toEqual(draft);
        }
      });
    });
  }
}

for (const detail of [false, true]) {
  for (const outcome of ['OK', 'HTTP 503', 'fetch rejeitado'] as const) {
    test(`${detail ? 'detalhe' : 'carteira'} A→B: a operação de A trava a edição de B até a leitura, sem trocar o registro`, async () => {
      const mutation = controlledResponse();
      const reread = controlledResponse();
      let reads = 0;
      await exercise(InvestmentsView, (request) => {
        if (request.method === 'PUT') return mutation.promise;
        if (request.url === investmentsUrl && ++reads > 1) return reread.promise;
        if (request.url === historyUrl('b')) return history('Histórico B');
        return readFixture(request);
      }, async (render, requests, feedback) => {
        if (detail) { portfolio(render()).props.onOpen(a); await settle(); }
        edit(render(), a, detail);
        find(editor(render()), field('name'))!.props.onChange({ target: { value: 'Rascunho A' } });
        const save = click(editor(render()), 'Salvar');
        const first = save();
        const duplicate = save();
        expect(find(editor(render()), withText('Salvando…'))?.props.disabled).toBe(true);
        click(editor(render()), 'Cancelar')();
        expect(find(render(), openDialog)).toBeUndefined();
        if (detail) {
          click(render(), ' Voltar aos investimentos')();
          portfolio(render()).props.onOpen(b);
          await settle();
        }
        edit(render(), b, detail);
        expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
        const beforeReply = requests.length;
        if (outcome === 'fetch rejeitado') mutation.reject(new Error('Transporte sintético'));
        else mutation.resolve(Response.json({}, { status: outcome === 'OK' ? 200 : 503 }));
        await settle();
        expect(requests.filter((request) => request.method === 'PUT').map((request) => [request.url, JSON.parse(request.body!)])).toEqual([
          [investmentsUrl, { id: 'a', name: 'Rascunho A' }],
        ]);
        if (outcome === 'OK') {
          expect(feedback).not.toContain('error');
          expect(requests.slice(beforeReply).map(({ url }) => url)).toEqual([investmentsUrl]);
        } else {
          expect(feedback).toEqual(['error']);
          expect(requests.slice(beforeReply)).toEqual([]);
        }
        edit(render(), b, detail);
        expect(find(render(), byType(InvestmentEditor))).toBeUndefined();
        const recovering = outcome === 'OK' ? first : find(render(), byType(QuietFeedback))!.props.onReadback();
        reread.resolve(Response.json([{ ...a, name: 'A confirmado' }, b]));
        await recovering;
        await Promise.all([first, duplicate]);
        edit(render(), b, detail);
        const nextEditor = find(render(), byType(InvestmentEditor))!.props;
        expect(nextEditor.form.name).toBe('Investimento B');
        nextEditor.onFieldChange('name', 'Rascunho B');
        await save();
        expect(find(editor(render()), field('name'))?.props.value).toBe('Rascunho B');
        expect(requests.filter(r => r.method === 'PUT')).toHaveLength(1);
        if (detail) {
          expect(find(render(), byType(QuietHeading))?.props.title).toBe(b.name);
          expect(find(render(), byType(InvestmentEntries))?.props.transactions[0]?.description).toBe('Histórico B');
        }
      });
    });
  }
}

test('carteira e detalhe instanciam o mesmo editor e confirmador de domínio, não a primitiva diretamente', async () => {
  await exercise(InvestmentsView, readFixture, async (render) => {
    edit(render(), a, false);
    const listEditor = find(render(), isOpen)!;
    listEditor.props.onOpenChange(false);
    confirmDelete(render(), false);
    const listConfirmation = find(render(), isOpen)!;
    listConfirmation.props.onOpenChange(false);
    portfolio(render()).props.onOpen(a);
    await settle();
    edit(render(), a, true);
    const detailEditor = find(render(), isOpen)!;
    detailEditor.props.onOpenChange(false);
    confirmDelete(render(), true);
    const detailConfirmation = find(render(), isOpen)!;
    expect(detailEditor.type).toBe(listEditor.type);
    expect(detailConfirmation.type).toBe(listConfirmation.type);
    expect(listEditor.type).toBe(InvestmentEditor);
    expect(listConfirmation.type).toBe(InvestmentDeleteConfirmation);
  });
});

for (const [kind, method, failure, url, submitLabel, placeholder, draft] of [
  ['criar investimento', 'POST', 400, investmentsUrl, 'Criar', 'Ex: PETR4, Tesouro IPCA, MXRF11...', 'Novo rascunho'],
  ['editar investimento', 'PUT', 400, investmentsUrl, 'Salvar', 'Ex: PETR4, Tesouro IPCA, MXRF11...', 'Nome editado'],
  ['registrar transação', 'POST', 500, transactionsUrl, 'Registrar', '0,00', '23,5'],
] as const) {
  for (const status of [failure, method === 'PUT' ? 200 : 201]) {
    test(`${kind}: HTTP ${status} determina se o formulário fecha ou mantém o rascunho`, async () => {
      await exercise(InvestmentsView, (request) => request.method === method ? new Response(null, { status }) : readFixture(request), async (render, requests, feedback) => {
        const portfolio = find(render(), byType(InvestmentPortfolio))!;
        if (url === transactionsUrl) {
          portfolio.props.onOpen(a);
          await settle();
          find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
        } else if (method === 'PUT') portfolio.props.onEdit(a, trigger);
        else portfolio.props.onNew(trigger);
        find(render(), formField(placeholder))!.props.onChange({ target: { value: draft } });
        const before = requests.length;
        await find(find(render(), openDialog), withText(submitLabel))!.props.onClick();
        const dialog = find(render(), openDialog);
        expect(Boolean(dialog)).toBe(status === failure);
        expect(feedback).toEqual([status === failure ? 'error' : 'success']);
        const writes = requests.slice(before);
        expect(writes[0]).toMatchObject({ method, url });
        expect(JSON.parse(writes[0].body!)).toMatchObject(url === transactionsUrl
          ? { investmentId: a.id, amount: 23.5, type: "APORTE", quantity: null, unitPrice: null }
          : method === "PUT" ? { id: a.id, name: draft } : { name: draft, investedAmount: 0 });
        if (status === failure) {
          expect(find(dialog, formField(placeholder))?.props.value).toBe(draft);
          expect(writes).toHaveLength(1);
        } else {
          expect(writes.slice(1).map(({ method, url }) => [method, url])).toEqual(url === transactionsUrl
            ? [['GET', `${transactionsUrl}?investmentId=a`], ['GET', investmentsUrl]] : [['GET', investmentsUrl]]);
        }
      });
    });
  }
}

for (const flow of ['carteira', 'detalhe investimento', 'detalhe plano'] as const) {
  for (const status of [500, 204]) {
    test(`excluir (${flow}): HTTP ${status} controla confirmação, detalhe e releitura`, async () => {
      const fromPlan = flow === 'detalhe plano';
      const fromList = flow === 'carteira';
      const url = fromPlan ? installmentsUrl : investmentsUrl;
      await exercise(fromPlan ? InstallmentsView : InvestmentsView, (request) => request.method === 'DELETE' ? new Response(null, { status }) : readFixture(request), async (render, requests, feedback) => {
        const portfolio = find(render(), byType(fromPlan ? InstallmentPortfolio : InvestmentPortfolio))!;
        if (!fromList) {
          portfolio.props.onOpen(fromPlan ? plan : a);
          await settle();
          find(render(), withText(fromPlan ? ' Excluir plano' : ' Excluir investimento'))!.props.onClick(trigger);
        } else portfolio.props.onDelete(a.id, trigger);
        const dialog = find(render(), openDialog)!;
        const before = requests.length;
        const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
        const pending = find(dialog, withText('Excluir'))!.props.onClick(event);
        if (!event.defaultPrevented) dialog.props.onOpenChange(false);
        await pending;
        await settle();
        const view = render();
        expect(Boolean(find(view, openDialog))).toBe(status === 500);
        expect(feedback).toEqual([status === 500 ? 'error' : 'success']);
        if (!fromList) expect(Boolean(find(view, byType(fromPlan ? InstallmentPortfolio : InvestmentPortfolio)))).toBe(status === 204);
        expect(requests.slice(before)).toEqual([
          { method: 'DELETE', url, body: JSON.stringify({ id: fromPlan ? plan.id : a.id }) },
          ...(status === 204 ? [{ method: 'GET', url, body: undefined }] : []),
          ...(!fromPlan && status === 204 ? [{ method: 'GET', url: transactionsUrl, body: undefined }] : []),
        ]);
      });
    });
  }
}

test('ao abrir B, esconde o histórico e os totais de A durante o GET e após erro', async () => {
  let completeB!: (response: Response) => void;
  const pendingB = new Promise<Response>((resolve) => { completeB = resolve; });
  await exercise(InvestmentsView, (request) => request.url === `${transactionsUrl}?investmentId=b` ? pendingB : readFixture(request), async (render) => {
    const open = (record: typeof a) => find(render(), byType(InvestmentPortfolio))!.props.onOpen(record);
    open(a);
    await settle();
    expect(find(render(), byType(InvestmentEntries))?.props.transactions[0]?.description).toBe("Histórico A");
    find(render(), withText(' Voltar aos investimentos'))!.props.onClick();
    open(b);
    expect(find(render(), byType(QuietHeading))?.props.title).toBe(b.name);
    expect(find(render(), byType(InvestmentEntries))).toBeUndefined();
    expect(find(render(), (element) => element.props.label === 'Resumo das transações')).toBeUndefined();
    expect(find(render(), (element) => element.props.role === 'status')).toBeDefined();
    completeB(new Response(null, { status: 503 }));
    await settle();
    expect(find(render(), byType(InvestmentEntries))).toBeUndefined();
    expect(find(render(), (element) => element.props.role === 'alert')).toBeDefined();
  });
});

test('A → B → A só publica o histórico da segunda abertura de A, mesmo se as duas respostas antigas chegarem depois', async () => {
  const complete: ((response: Response) => void)[] = [];
  await exercise(InvestmentsView, (request) => request.url.startsWith(`${transactionsUrl}?`) ? new Promise<Response>((resolve) => { complete.push(resolve); }) : readFixture(request), async (render) => {
    const open = (record: typeof a) => find(render(), byType(InvestmentPortfolio))!.props.onOpen(record);
    const back = () => find(render(), withText(' Voltar aos investimentos'))!.props.onClick();
    open(a); back(); open(b); back(); open(a);
    complete[2](history("A atual"));
    await settle();
    const displayed = () => find(render(), byType(InvestmentEntries))?.props.transactions[0]?.description;
    expect(displayed()).toBe("A atual");
    complete[1](history("B atrasado"));
    await settle();
    const afterB = displayed();
    complete[0](history("A atrasado"));
    await settle();
    expect([afterB, displayed()]).toEqual(["A atual", "A atual"]);
  });
});

for (const [label, View, url, id] of [
  ['investimento', InvestmentsView, investmentsUrl, a.id],
  ['plano', InstallmentsView, installmentsUrl, plan.id],
] as const) {
  test(`a confirmação pendente não reenvia DELETE de ${label}`, async () => {
    let finish!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { finish = resolve; });
    await exercise(View, (request) => request.method === 'DELETE' ? response : readFixture(request), async (render, requests, feedback) => {
      if (View === InvestmentsView) find(render(), byType(InvestmentPortfolio))!.props.onDelete(id, trigger);
      else {
        find(render(), byType(InstallmentPortfolio))!.props.onOpen(plan);
        await settle();
        find(render(), withText(' Excluir plano'))!.props.onClick(trigger);
      }
      const confirm = () => find(find(render(), openDialog), withText('Excluir'))!.props.onClick({ preventDefault() {} });
      const first = confirm();
      const duplicate = confirm();
      finish(new Response(null, { status: 500 }));
      await Promise.all([first, duplicate]);
      expect(requests.filter((request) => request.method === 'DELETE').map((request) => request.url)).toEqual([url]);
      expect(feedback).toEqual(['error']);
      expect(find(render(), openDialog)).toBeDefined();
    });
  });
}

for (const operation of ['edição', 'aporte'] as const) {
  test(`${operation}: sincroniza o detalhe aberto com o registro de mesmo ID na coleção`, async () => {
    let saved = false;
    await exercise(InvestmentsView, (request) => {
      if (request.method === (operation === 'edição' ? 'PUT' : 'POST')) {
        saved = true;
        return new Response(null, { status: operation === 'edição' ? 200 : 201 });
      }
      if (saved && request.url === investmentsUrl) return Response.json([b, { ...a, name: "A confirmado", currentBalance: 1567 }]);
      if (saved && request.url === `${transactionsUrl}?investmentId=a`) return history("Histórico atualizado");
      return readFixture(request);
    }, async (render) => {
      find(render(), byType(InvestmentPortfolio))!.props.onOpen(a);
      await settle();
      if (operation === 'edição') {
        find(render(), withText(' Editar investimento'))!.props.onClick(trigger);
        find(render(), (element) => element.props.id === 'investment-form-name')!.props.onChange({ target: { value: 'A editado' } });
      } else {
        find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
        find(render(), formField('0,00'))!.props.onChange({ target: { value: '217' } });
      }
      await find(find(render(), openDialog), withText(operation === 'edição' ? 'Salvar' : 'Registrar'))!.props.onClick();
      await settle();
      const detail = render();
      const position = find(detail, (element) => element.props.label === 'Posição do investimento');
      expect(find(detail, byType(QuietHeading))?.props.title).toBe("A confirmado");
      expect(renderWithIntl(position!)).toContain('R$ 1.567,00');
      expect(find(detail, byType(InvestmentEntries))?.props.transactions[0]?.description).toBe("Histórico atualizado");
    });
  });
}

test('releitura tardia da edição em A atualiza a coleção sem publicar A no detalhe B', async () => {
  let saved = false;
  let finish!: (response: Response) => void;
  const refreshed = new Promise<Response>((resolve) => { finish = resolve; });
  await exercise(InvestmentsView, (request) => {
    if (request.method === 'PUT') { saved = true; return new Response(null, { status: 200 }); }
    if (saved && request.url === investmentsUrl) return refreshed;
    if (request.url === `${transactionsUrl}?investmentId=b`) return history("Histórico B");
    return readFixture(request);
  }, async (render) => {
    const open = (record: typeof a) => find(render(), byType(InvestmentPortfolio))!.props.onOpen(record);
    const back = () => find(render(), withText(' Voltar aos investimentos'))!.props.onClick();
    open(a);
    await settle();
    find(render(), withText(' Editar investimento'))!.props.onClick(trigger);
    const updating = find(find(render(), openDialog), withText('Salvar'))!.props.onClick();
    await settle();
    back(); open(b);
    await settle();
    finish(Response.json([{ ...a, name: "A confirmado", currentBalance: 1567 }, b]));
    await settle();
    await updating;
    expect(find(render(), byType(QuietHeading))?.props.title).toBe(b.name);
    expect(find(render(), byType(InvestmentEntries))?.props.transactions[0]?.description).toBe("Histórico B");
    back();
    expect(find(render(), byType(InvestmentPortfolio))?.props.records[0].name).toBe("A confirmado");
  });
});

for (const hadFocus of [true, false]) {
  test(`pagamento ${hadFocus ? 'devolve foco à origem ao cancelar' : 'não captura foco de outro controle antes de confirmar'}`, async () => {
    const installment = { id: "p-1", installmentPlanId: plan.id, number: 1, dueDate: plan.startDate, paidDate: null, amount: plan.monthlyValue, status: "PENDING" };
    let paid = false;
    const fallback = { focus: () => { ownerDocument.activeElement = fallback; } };
    const deliberateFocus = {};
    const ownerDocument = { activeElement: deliberateFocus, getElementById: (id: string) => id === "plan-detail-title" ? fallback : null };
    const button = { ownerDocument, isConnected: true, focus() { ownerDocument.activeElement = button; } };
    if (hadFocus) ownerDocument.activeElement = button;
    await exercise(InstallmentsView, (request) => {
      if (request.method === 'POST') { paid = true; return Response.json({}); }
      if (request.url === `${installmentsUrl}?id=p`) return Response.json({ ...plan, installments: [paid ? { ...installment, status: "PAID" } : installment] });
      return readFixture(request);
    }, async (render, requests) => {
      find(render(), byType(InstallmentPortfolio))!.props.onOpen(plan);
      await settle();
      const entries = find(render(), byType(InstallmentEntries))!;
      const buttonElement = find(withPtIntlDispatcher(() => InstallmentEntries(entries.props as Parameters<typeof InstallmentEntries>[0])), (element) => element.props["aria-label"] === "Registrar pagamento da parcela 1 de 2")!;
      buttonElement.props.onClick({ currentTarget: button });
      expect(ownerDocument.activeElement).toBe(hadFocus ? button : deliberateFocus);
      expect(requests.filter(request => request.method === 'POST')).toHaveLength(0);
      const payment = () => find(render(), byType(ConsortiumInstallmentPayment))!.props;
      if (hadFocus) {
        const modal = payment(); modal.onCancel(); ownerDocument.activeElement = fallback;
        modal.onCloseAutoFocus({ preventDefault() {} }); expect(ownerDocument.activeElement).toBe(button);
        buttonElement.props.onClick({ currentTarget: button });
      }
      ownerDocument.activeElement = deliberateFocus;
      payment().onFieldChange('paidDate', '2026-05-01');
      await payment().onConfirm();
      await settle();
      expect(ownerDocument.activeElement).toBe(deliberateFocus);
      expect(requests.find((request) => request.method === "POST")).toEqual({ method: "POST", url: `${installmentsUrl}/pay`, body: JSON.stringify({ installmentId: "p-1", paidDate: '2026-05-01' }) });
      const refreshed = find(render(), byType(InstallmentEntries))!;
      expect(refreshed.props.plan.installments[0].status).toBe("PAID");
    });
  });
}

function elementPath(node: ReactNode, predicate: (element: Element) => boolean): Element[] | undefined {
  for (const element of React.Children.toArray(node)) {
    if (!React.isValidElement<Record<string, any>>(element)) continue;
    if (predicate(element)) return [element];
    const path = elementPath(element.props.children, predicate);
    if (path) return [element, ...path];
  }
}

for (const status of [200, 503]) {
  test(`refresh HTTP ${status} após pagar preserva o controle Excluir e bloqueia ações obsoletas`, async () => {
    const pending = { id: 'p-1', installmentPlanId: plan.id, number: 1, dueDate: plan.startDate, paidDate: null, amount: plan.monthlyValue, status: 'PENDING' };
    let finishPayment!: (response: Response) => void;
    let finishRefresh!: (response: Response) => void;
    const payment = new Promise<Response>((resolve) => { finishPayment = resolve; });
    const refresh = new Promise<Response>((resolve) => { finishRefresh = resolve; });
    let detailReads = 0;
    await exercise(InstallmentsView, (request) => {
      if (request.method === 'POST') return payment;
      if (request.url === `${installmentsUrl}?id=p`) return ++detailReads === 1 ? Response.json({ ...plan, installments: [pending] }) : refresh;
      return readFixture(request);
    }, async (render, requests) => {
      const deletePath = () => elementPath(render(), (element) => withText(' Excluir plano')(element) && !!element.props.onClick);
      const identity = (path: Element[]) => path.map((element) => [element.type, element.key]);
      find(render(), byType(InstallmentPortfolio))!.props.onOpen(plan);
      await settle();
      find(render(), byType(InstallmentEntries))!.props.onPay(pending.id);
      const pay = find(render(), byType(ConsortiumInstallmentPayment))!.props.onConfirm();
      // O navegador pode mover o foco para Excluir enquanto o POST está retido.
      const beforeRefresh = identity(deletePath()!);
      finishPayment(Response.json({}));
      await settle();
      expect(deletePath()).toBeDefined();
      expect(identity(deletePath()!)).toEqual(beforeRefresh);
      expect(deletePath()!.at(-1)?.props.disabled).toBeFalsy();
      expect(deletePath()!.at(-1)?.props['aria-disabled']).toBe(true);
      deletePath()!.at(-1)!.props.onClick(trigger);
      expect(find(render(), openDialog)).toBeUndefined();
      expect(find(render(), byType(InstallmentEntries))).toBeUndefined();
      expect(find(render(), (element) => element.props.role === 'status')).toBeDefined();
      finishRefresh(status === 200 ? Response.json({ ...plan, installments: [{ ...pending, status: "PAID" }] }) : new Response(null, { status }));
      await pay;
      await settle();
      expect(identity(deletePath()!)).toEqual(beforeRefresh);
      expect(Boolean(deletePath()!.at(-1)?.props['aria-disabled'])).toBe(status !== 200);
      expect(find(render(), byType(InstallmentEntries))?.props.plan.installments[0].status).toBe(status === 200 ? 'PAID' : undefined);
      expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);
    });
  });
}

test('createPlan bloqueia envio duplicado enquanto o POST está pendente', async () => {
  let finish!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => { finish = resolve; });
  await exercise(InstallmentsView, (request) => request.method === 'POST' ? response : readFixture(request), async (render, requests) => {
    find(render(), byType(InstallmentPortfolio))!.props.onNew(trigger);
    find(render(), formField('Ex: Financiamento do Apartamento...'))!.props.onChange({ target: { value: 'Financiamento' } });
    find(render(), formField('0,00'))!.props.onChange({ target: { value: '1000' } });
    find(render(), formField('12'))!.props.onChange({ target: { value: '10' } });
    const submitBtn = find(find(render(), openDialog), withText('Criar Plano'))!;
    const first = submitBtn.props.onClick();
    expect(find(find(render(), openDialog), withText('Criando…'))?.props.disabled).toBe(true);
    const second = submitBtn.props.onClick();
    finish(new Response(null, { status: 201 }));
    await Promise.all([first, second]);
    expect(requests.filter((request) => request.method === 'POST' && request.url === installmentsUrl)).toHaveLength(1);
  });
});

test('saveInvestment e saveTransaction validam campos obrigatórios antes de enviar POST', async () => {
  await exercise(InvestmentsView, (request) => readFixture(request), async (render, requests, feedback) => {
    const before = requests.length;
    find(render(), byType(InvestmentPortfolio))!.props.onNew(trigger);
    await find(find(render(), openDialog), withText('Criar'))!.props.onClick();
    expect(feedback).toEqual(['error']);
    expect(requests.slice(before)).toHaveLength(0);

    find(find(render(), openDialog), withText('Cancelar'))!.props.onClick();
    find(render(), byType(InvestmentPortfolio))!.props.onOpen(a);
    await settle();
    find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
    await find(find(render(), openDialog), withText('Registrar'))!.props.onClick();
    expect(feedback).toEqual(['error', 'error']);
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });
});

test('Investimentos calcula dividendos recebidos reais a partir das transações de dividendo', async () => {
  await exercise(InvestmentsView, (request) => {
    if (request.url === transactionsUrl) {
      return Response.json([
        { id: 'd1', investmentId: a.id, type: 'DIVIDENDO', amount: 45.5, date: '2026-05-01' },
        { id: 'd2', investmentId: b.id, type: 'DIVIDENDO', amount: 14.5, date: '2026-05-02' },
        { id: 'x1', investmentId: a.id, type: 'APORTE', amount: 500, date: '2026-05-03' },
      ]);
    }
    return readFixture(request);
  }, async (render) => {
    const portfolio = find(render(), byType(InvestmentPortfolio))!;
    expect(portfolio.props.summary.dividendsReceived).toBe(60);
  });
});

test('dividendo gravado não duplica a posição nem assume zero quando a leitura global falha', async () => {
  let saved = false;
  let failed = true;
  const distribution = { id: 'd1', investmentId: 'a', type: 'DIVIDENDO', amount: 50, date: '2026-05-01' };
  await exercise(InvestmentsView, request => {
    if (request.method === 'POST') { saved = true; return Response.json(distribution, { status: 201 }); }
    if (request.url === investmentsUrl) return Response.json([{ ...a, currentBalance: saved ? 1400 : 1350 }]);
    if (request.url === transactionsUrl && saved && failed) return new Response(null, { status: 503 });
    return Response.json(saved ? [distribution] : []);
  }, async (render, requests) => {
    portfolio(render()).props.onOpen(a);
    await settle();
    find(render(), byType(InvestmentEntries))!.props.onNew(trigger);
    find(editor(render()), byType(Select))!.props.onValueChange('DIVIDENDO');
    find(render(), formField('0,00'))!.props.onChange({ target: { value: '50' } });
    await click(editor(render()), 'Registrar')();
    click(render(), 'Voltar aos investimentos')();
    const partial = portfolio(render());
    expect(partial.props.summary.currentTotal).toBe(1400);
    expect(partial.props.dividendLoadError).toBe(true);
    expect(renderWithIntl(partial)).not.toContain('R$ 0,00');
    failed = false;
    await find(render(), byType(QuietFeedback))!.props.onReadback();
    expect(portfolio(render()).props.summary).toMatchObject({ currentTotal: 1400, dividendsReceived: 50 });
    expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
  });
});

test('InvestmentsView edita e exclui transação individual via PUT/DELETE /api/investments/transactions', async () => {
  const tx = { id: 'tx-edit', type: 'APORTE', amount: 100, date: '2026-05-01', description: 'Aporte inicial' };
  await exercise(InvestmentsView, (request) => {
    if (request.url === `${transactionsUrl}?investmentId=a`) return Response.json([tx]);
    if (request.method === 'PUT' && request.url === transactionsUrl) return Response.json({ ...tx, amount: 250 });
    if (request.method === 'DELETE' && request.url.startsWith(`${transactionsUrl}?id=`)) return Response.json({ success: true });
    return readFixture(request);
  }, async (render, requests, feedback) => {
    find(render(), byType(InvestmentPortfolio))!.props.onOpen(a);
    await settle();
    const entries = find(render(), byType(InvestmentEntries))!;
    entries.props.onEdit(tx, trigger);
    find(render(), formField('0,00'))!.props.onChange({ target: { value: '250' } });
    await find(find(render(), openDialog), withText('Salvar'))!.props.onClick();
    await settle();

    expect(requests.some((r) => r.method === 'PUT' && r.url === transactionsUrl && JSON.parse(r.body!).id === tx.id && JSON.parse(r.body!).amount === 250)).toBe(true);
    expect(feedback).toContain('success');

    find(render(), byType(InvestmentEntries))!.props.onDelete(tx, trigger);
    const deleteDialog = find(render(), openDialog)!;
    await find(deleteDialog, withText('Excluir'))!.props.onClick({ preventDefault() {} });
    await settle();

    expect(requests.some((r) => r.method === 'DELETE' && r.url === `${transactionsUrl}?id=${tx.id}`)).toBe(true);
  });
});

test('InvestmentEditor adota FinanceFormDialogShell com papel dialog, closeLabel e rodapé específico', () => {
  const onOpenChange = () => {};
  const onCloseAutoFocus = () => {};
  const onSave = async () => {};
  const element = withPtIntlDispatcher(() =>
    InvestmentEditor({
      mode: 'create',
      open: true,
      saving: true,
      form: {
        name: '', type: 'STOCK', description: '', investedAmount: '', yieldRate: '0',
        brokerage: '', ticker: '', accountId: '', categoryId: '',
      },
      accounts: [],
      categories: [],
      onFieldChange: () => {},
      onOpenChange,
      onCloseAutoFocus,
      onSave,
    }),
  );

  expect(element.type).toBe(FinanceFormDialogShell);
  expect(element.props.closeLabel).toBe('Fechar formulário');
  expect(element.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(element.props.onOpenChange).toBe(onOpenChange);

  const dialog = find(element, byType(Dialog));
  expect(dialog).toBeDefined();
  expect(find(element, byType(AlertDialog))).toBeUndefined();
  const content = find(element, byType(DialogContent));
  expect(content?.props.showCloseButton).toBe(false);
  expect(content?.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(content?.props.className).toContain('motion-reduce:animate-none');
  const closeButton = find(find(element, byType(DialogClose)), (node) => node.props['aria-label'] === 'Fechar formulário');
  expect(closeButton).toBeDefined();
  expect(find(element, withText('Novo Investimento'))).toBeDefined();
  expect(find(element, withText('Preencha os dados do novo investimento'))).toBeDefined();
  expect(find(element, withText('Cancelar'))).toBeDefined();
  expect(find(element, withText('Salvando…'))?.props.disabled).toBe(true);
});

test('InvestmentDeleteConfirmation adota FinanceConfirmationDialogShell com papel alertdialog, pendência e tokens destrutivos', () => {
  let confirmed = 0;
  const onOpenChange = () => {};
  const onCloseAutoFocus = () => {};
  const element = withPtIntlDispatcher(() =>
    InvestmentDeleteConfirmation({
      open: true,
      deleting: true,
      investmentName: 'Tesouro QA',
      onOpenChange,
      onCloseAutoFocus,
      onConfirm: async () => { confirmed++; },
    }),
  );

  expect(element.type).toBe(FinanceConfirmationDialogShell);
  expect(element.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(element.props.onOpenChange).toBe(onOpenChange);

  const alertDialog = find(element, byType(AlertDialog));
  expect(alertDialog).toBeDefined();
  expect(find(element, byType(Dialog))).toBeUndefined();
  const content = find(element, byType(AlertDialogContent));
  expect(content?.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(content?.props.className).toContain('motion-reduce:animate-none');
  expect(find(element, withText('Excluir Investimento'))).toBeDefined();
  expect(find(element, byType(AlertDialogCancel))?.props.disabled).toBe(true);
  const action = find(element, byType(AlertDialogAction));
  expect(action?.props.disabled).toBe(true);
  expect(action?.props.className).toContain('bg-destructive');
  expect(action?.props.className).toContain('text-[var(--ds-destructive-fg)]');
  expect(action?.props.className).toContain('hover:bg-destructive');
  expect(action?.props.className).toContain('hover:underline');

  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  void action?.props.onClick(event);
  expect(event.defaultPrevented).toBe(true);
  expect(confirmed).toBe(1);
});

test('renderiza InvestmentPortfolio e InstallmentPortfolio em pt, es e en sem chaves cruas', () => {
  const expected = {
    pt: { invest: 'Investimentos', installment: 'Parcelas e financiamentos' },
    es: { invest: 'Inversiones', installment: 'Cuotas y financiamientos' },
    en: { invest: 'Investments', installment: 'Installments &amp; financing' },
  } as const;
  for (const locale of CANONICAL_LOCALES) {
    const invHtml = renderWithIntl(
      <InvestmentPortfolio
        summary={{ totalInvested: 1200, currentTotal: 1350, rentabilidade: 12.5, dividendsReceived: 12.34 }}
        count={1}
        records={[a]}
        filter="all"
        onFilter={() => {}}
        onNew={() => {}}
        onOpen={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
      locale,
    );
    expect(invHtml).toContain(expected[locale].invest);
    expect(invHtml).not.toContain('MISSING_MESSAGE');

    const instHtml = renderWithIntl(
      <InstallmentPortfolio
        count={1}
        records={[plan]}
        summary={{ totalFinanced: 900, totalPaid: 0, remaining: 900, overdueCount: 0 }}
        filter="all"
        onFilter={() => {}}
        onNew={() => {}}
        onOpen={() => {}}
      />,
      locale,
    );
    expect(instHtml).toContain(expected[locale].installment);
    expect(instHtml).not.toContain('MISSING_MESSAGE');
  }
});

test('#21: InvestmentEditor e InstallmentPlanEditor oferecem opção Nenhum(a) nos selects opcionais e limpam vínculos na edição', async () => {
  const expectedNone = { pt: 'Nenhum(a)', es: 'Ninguno(a)', en: 'None' } as const;

  const collectNoneItems = (node: ReactNode, out: string[] = []): string[] => {
    for (const child of React.Children.toArray(node)) {
      if (!React.isValidElement<Record<string, any>>(child)) continue;
      if (child.type === SelectItem && child.props.value === 'none') {
        out.push(String(child.props.children));
      }
      collectNoneItems(child.props.children, out);
    }
    return out;
  };

  for (const locale of CANONICAL_LOCALES) {
    const invChanges: Array<[string, string]> = [];
    const invTree = withPtIntlDispatcher(
      () =>
        InvestmentEditor({
          mode: 'create',
          open: true,
          saving: false,
          form: {
            name: '', type: 'STOCK', description: '', investedAmount: '', yieldRate: '0',
            brokerage: '', ticker: '', accountId: '', categoryId: '',
          },
          accounts: [{ id: 'acc-1', name: 'Conta 1' }],
          categories: [{ id: 'cat-1', name: 'Categoria 1' }],
          onFieldChange: (fieldName, val) => invChanges.push([fieldName, val]),
          onOpenChange: () => {},
          onCloseAutoFocus: () => {},
          onSave: async () => {},
        }),
      locale,
    );
    expect(collectNoneItems(invTree)).toEqual([expectedNone[locale], expectedNone[locale]]);
    const invAccountSelect = find(invTree, (el) => el.type === Select && Boolean(find(el.props.children, (c) => c.props.id === 'investment-form-accountId')))!;
    const invCategorySelect = find(invTree, (el) => el.type === Select && Boolean(find(el.props.children, (c) => c.props.id === 'investment-form-categoryId')))!;
    expect(invAccountSelect.props.value).toBe('none');
    expect(invCategorySelect.props.value).toBe('none');
    invAccountSelect.props.onValueChange('none');
    invCategorySelect.props.onValueChange('none');
    expect(invChanges).toEqual([['accountId', ''], ['categoryId', '']]);

    const planChanges: Array<[string, string]> = [];
    const planTree = withPtIntlDispatcher(
      () =>
        InstallmentPlanEditor({
          open: true,
          creating: false,
          form: {
            description: '', totalAmount: '', installmentCount: '', monthlyValue: '',
            interestRate: '', type: 'FINANCING', startDate: '2026-05-01', cardId: '', categoryId: '',
          },
          cards: [{ id: 'card-1', name: 'Cartão 1', color: '#8b5cf6' }],
          categories: [{ id: 'cat-1', name: 'Categoria 1', type: 'EXPENSE', color: '#22c55e' }],
          planTypes: { FINANCING: { label: 'Financiamento', icon: () => null } },
          onFieldChange: (fieldName, val) => planChanges.push([fieldName, val]),
          onAmountChange: () => {},
          onCountChange: () => {},
          onOpenChange: () => {},
          onCloseAutoFocus: () => {},
          onSubmit: async () => {},
        }),
      locale,
    );
    expect(collectNoneItems(planTree)).toEqual([expectedNone[locale], expectedNone[locale]]);
    const planCardSelect = find(planTree, (el) => el.type === Select && Boolean(find(el.props.children, (c) => c.props.id === 'plan-form-cardId')))!;
    const planCategorySelect = find(planTree, (el) => el.type === Select && Boolean(find(el.props.children, (c) => c.props.id === 'plan-form-categoryId')))!;
    expect(planCardSelect.props.value).toBe('none');
    expect(planCategorySelect.props.value).toBe('none');
    planCardSelect.props.onValueChange('none');
    planCategorySelect.props.onValueChange('none');
    expect(planChanges).toEqual([['cardId', ''], ['categoryId', '']]);
  }

  // Edição de investimento com vínculo prévio: selecionar 'none' envia null no PUT para limpar no banco
  const linked = { ...a, accountId: 'conta-a', categoryId: 'categoria-a' };
  await exercise(InvestmentsView, (request) => {
    if (request.url === investmentsUrl && request.method === 'GET') return Response.json([linked, b]);
    if (request.method === 'PUT') return Response.json({});
    return readFixture(request);
  }, async (render, requests) => {
    edit(render(), linked, false);
    find(editor(render()), field('accountId'))!.props.onValueChange('none');
    find(editor(render()), field('categoryId'))!.props.onValueChange('none');
    expect(find(editor(render()), field('accountId'))!.props.value).toBe('none');
    expect(find(editor(render()), field('categoryId'))!.props.value).toBe('none');

    const before = requests.length;
    await click(editor(render()), 'Salvar')();
    const putReq = requests.slice(before).find((r) => r.method === 'PUT')!;
    expect(JSON.parse(putReq.body!)).toEqual({
      id: 'a',
      accountId: null,
      categoryId: null,
    });
  });
});
