/// <reference types="bun-types" />

import { describe, expect, setSystemTime, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AchievementBadges } from './achievement-badges';
import { BudgetGoalsWidget } from './budget-goals';
import { FinancialHealthScore } from './financial-health-score';
import { GoalsDashboard } from './goals-dashboard';
import * as SavingsUI from './savings-challenge';
import * as BudgetUI from './budget-goals';
import * as AchievementUI from './achievement-badges';
import * as HealthUI from './financial-health-score';
import * as GoalsUI from './goals-dashboard';
import { SavingsChallenge } from './savings-challenge';

describe('acompanhamento financeiro', () => {
  const panels = [
    ['Desafios de economia', SavingsChallenge],
    ['Central de metas', GoalsDashboard],
    ['Metas de orçamento', BudgetGoalsWidget],
    ['Conquistas', AchievementBadges],
    ['Saúde financeira', FinancialHealthScore],
  ] as const;

  for (const [name, Panel] of panels) {
    test(`${name}: região nomeada sinaliza carregamento sem exibir dados fictícios`, () => {
      const html = renderToStaticMarkup(<Panel />);
      expect(html).toContain(`aria-label="${name}"`);
      expect(html).toContain('aria-busy="true"');
      expect(html).not.toMatch(/gradient|card-glow|R\$/);
    });
  }
});

test('desafio mantém a ação local e expõe progresso, estado e limite', () => {
  expect(SavingsUI).toHaveProperty('ChallengeRow');
  const html = renderToStaticMarkup(<SavingsUI.ChallengeRow challenge={{ id: 'daily-spend', title: 'Gasto sintético', description: 'Descrição', current: 20, target: 50, progress: 40, unit: 'currency' }} />);
  expect(hasProgressBar(html, '40', 'Progresso de Gasto sintético')).toBe(true);
  expect(html).toContain('Precisa melhorar');
  expect(html).toContain('R$ 50,00');
  expect(html).toContain('Iniciar Desafio');
  expect(html).not.toMatch(/gradient|card-glow/);
});

const hasProgressBar = (html: string, value: string, label?: string) => {
  const labelPart = label ? `(?=[^>]*\\baria-label="${label}")` : '';
  return new RegExp(`<div\\b(?=[^>]*\\brole="progressbar")${labelPart}(?=[^>]*\\baria-valuenow="${value}")[^>]*>`).test(html);
};

test('meta ativa tem menu nomeado e concluída permite reabrir', () => {
  expect(BudgetUI).toHaveProperty('BudgetGoalRow');
  const goal = { id: 'g', name: 'Meta sintética', description: 'Descrição', targetAmount: 100, currentAmount: 25, categoryId: null, category: null, startDate: '2026-01-01', endDate: null, isCompleted: false };
  const noop = () => {};
  const row = (isCompleted: boolean) => renderToStaticMarkup(<BudgetUI.BudgetGoalRow goal={{ ...goal, isCompleted }} onEdit={noop} onDelete={noop} onToggle={noop} />);
  const active = row(false);
  expect(active).toContain('aria-label="Mais ações de Meta sintética"');
  expect(active).toContain('Marcar como concluída');
  expect(active).toContain('R$ 75,00');
  expect(hasProgressBar(active, '25', 'Progresso da meta Meta sintética')).toBe(true);
  expect(row(true)).toContain('Reabrir meta');
  expect(row(true)).not.toContain('Mais ações de Meta sintética');
});

test('cor configurada acompanha o nome da categoria na meta de orçamento', () => {
  const goal = { id: 'g', name: 'Meta sintética', description: '', targetAmount: 100, currentAmount: 25, categoryId: 'c', category: { id: 'c', name: 'Moradia', color: '#8b5cf6' }, startDate: '2026-01-01', endDate: null, isCompleted: false };
  const noop = () => {};
  const html = renderToStaticMarkup(<BudgetUI.BudgetGoalRow goal={goal} onEdit={noop} onDelete={noop} onToggle={noop} />);
  expect(html).toMatch(/aria-hidden="true"[^>]*background-color:#8b5cf6[^>]*><\/span><span[^>]*>Moradia<\/span>/);
});

test('central de metas mostra a cor configurada como marcador junto ao texto', () => {
  expect(GoalsUI).toHaveProperty('GoalCategoryLabel');
  const html = renderToStaticMarkup(<GoalsUI.GoalCategoryLabel color="#1a2b3c" label="Reserva" />);
  expect(html).toMatch(/aria-hidden="true"[^>]*background-color:#1a2b3c[^>]*><\/span><span[^>]*>Reserva<\/span>/);
  expect(renderToStaticMarkup(<GoalsUI.GoalCategoryLabel color={null} label="Orçamento" />)).not.toContain('background-color');
});

test('restauração de foco prioriza o acionador conectado e usa Nova Meta se ele saiu', () => {
  expect(BudgetUI).toHaveProperty('restoreBudgetGoalFocus');
  let focused = '';
  const origin = { isConnected: true, focus: () => { focused = 'acionador'; } };
  const create = { isConnected: true, focus: () => { focused = 'Nova Meta'; } };
  BudgetUI.restoreBudgetGoalFocus(origin, create);
  expect(focused).toBe('acionador');
  origin.isConnected = false;
  BudgetUI.restoreBudgetGoalFocus(origin, create);
  expect(focused).toBe('Nova Meta');
});

test('exclusão rápida encaminha foco só após a remoção e não interrompe outro controle', () => {
  expect(BudgetUI).toHaveProperty('restoreBudgetGoalFocusAfterDeletion');
  let focusCount = 0;
  const create = { isConnected: true, focus: () => { focusCount++; } };
  const body = { isConnected: true };
  const otherControl = { isConnected: true };
  const deletedId = 'meta-excluida';
  BudgetUI.restoreBudgetGoalFocusAfterDeletion(deletedId, [{ id: deletedId }], body, body, create);
  expect(focusCount).toBe(0);
  BudgetUI.restoreBudgetGoalFocusAfterDeletion(deletedId, [], otherControl, body, create);
  expect(focusCount).toBe(0);
  BudgetUI.restoreBudgetGoalFocusAfterDeletion(deletedId, [], body, body, create);
  expect(focusCount).toBe(1);
});

test('conquista bloqueada mantém categoria e progresso legíveis', () => {
  expect(AchievementUI).toHaveProperty('AchievementRow');
  const html = renderToStaticMarkup(<AchievementUI.AchievementRow achievement={{ id: 'a', title: 'Medalha sintética', description: 'Descrição', icon: 'Target', category: 'controle', unlocked: false, progress: 67, currentValue: 67, targetValue: 100, unlockedAt: null }} />);
  expect(html).toContain('Bloqueada');
  expect(html).toContain('Controle');
  expect(hasProgressBar(html, '67', 'Progresso de Medalha sintética')).toBe(true);
  expect(html).not.toMatch(/gradient|blur/);
});

test('saúde financeira mostra critérios do score e valores BRL da consulta', () => {
  expect(HealthUI).toHaveProperty('HealthBreakdown');
  const html = renderToStaticMarkup(<HealthUI.HealthBreakdown data={{ totalBalance: 2000, totalCardBalance: 0, totalCardLimit: 0, monthIncome: 1000, monthExpense: 800, recentTransactions: [], recentPurchases: [], expenseByCategory: [], monthlyTrend: [], accountBalances: [] }} />);
  expect(hasProgressBar(html, '61', 'Pontuação de saúde financeira')).toBe(true);
  expect(html).toContain('Regular');
  expect(html).toContain('Dados insuficientes');
  expect(html).toContain('R$ 200,00');
  expect(html).not.toMatch(/gradient|card-glow/);
});

test('visão geral identifica avanço, acumulado, alvo e restante das metas', () => {
  expect(GoalsUI).toHaveProperty('GoalsProgress');
  const html = renderToStaticMarkup(<GoalsUI.GoalsProgress summary={{ totalGoals: 2, completedGoals: 0, inProgressGoals: 2, totalTargetAmount: 250, totalCurrentAmount: 100, overallProgress: 40, estimatedCompletion: null }} />);
  expect(hasProgressBar(html, '40', 'Progresso geral das metas')).toBe(true);
  expect(html).toContain('Em andamento');
  expect(html).toContain('R$ 150,00');
  expect(html).not.toMatch(/gradient|card-glow/);
});

import { readFileSync } from 'node:fs';
import { UpcomingBillsPanel } from './upcoming-bills';
import * as MonthlyBudgetUI from './monthly-budget-tracker';

test('upcoming-bills remove texto interno de auditoria e alinha rounded-lg e h2', () => {
  const fixture = [
    { id: 'u1', type: 'card' as const, title: 'Fatura', amount: 50, dueDate: '2026-01-03', daysUntilDue: 2, status: 'urgent' as const, source: 'Cartão' },
  ];
  const html = renderToStaticMarkup(
    <UpcomingBillsPanel
      query={{ status: 'ready', data: { bills: fixture, summary: { thisWeek: { count: 1, amount: 50 }, thisMonth: { count: 1, amount: 50 }, totalAmount: 50 } } }}
      refresh={() => {}}
      showValues
    />,
  );
  expect(html).not.toContain('Agrupamento original por status');
  expect(html).toContain('<h2');
  expect(html).toContain('rounded-lg');
  expect(html).not.toContain('rounded-xl');
});

test('monthly-budget-tracker exige AlertDialog para exclusão, w-full nos SelectTrigger e alinha rounded-lg/h2', () => {
  const src = readFileSync(new URL('./monthly-budget-tracker.tsx', import.meta.url), 'utf8');
  expect(src).toContain('AlertDialogAction');
  expect(src).toContain('text-[var(--ds-destructive-fg)]');
  expect(src).not.toContain('rounded-xl');
  for (const match of src.matchAll(/<SelectTrigger\b[^>]*>/g)) {
    expect(match[0]).toContain('w-full');
  }
  const headerHtml = renderToStaticMarkup(
    <MonthlyBudgetUI.BudgetHeader status="ready" monthLabel="janeiro 2026" openCreateDialog={() => {}} refreshBudgets={() => {}} />,
  );
  expect(headerHtml).toContain('<h2');
});

test('budget-goals remove emoji do toast, usa grid responsivo e exibe retry em erro', () => {
  const src = readFileSync(new URL('./budget-goals.tsx', import.meta.url), 'utf8');
  expect(src).not.toContain('🎉');
  expect(src).not.toContain('grid-cols-2 gap-3');
  const Content = (BudgetUI as Record<string, any>).BudgetGoalsContent;
  expect(typeof Content).toBe('function');
  const errHtml = renderToStaticMarkup(
    <Content goals={[]} loading={false} error onCreate={() => {}} onEdit={() => {}} onDelete={() => {}} onToggle={() => {}} onRetry={() => {}} />,
  );
  expect(errHtml).toContain('Tentar novamente');
});

test('savings-challenge remove emojis mortos, exibe retry em erro e persiste desafio em localStorage', () => {
  const src = readFileSync(new URL('./savings-challenge.tsx', import.meta.url), 'utf8');
  expect(src).not.toMatch(/emoji:|🚀|💪|🎯|💡|⚠️/);
  const Content = SavingsUI.SavingsChallengeContent;
  expect(typeof Content).toBe('function');
  const errHtml = renderToStaticMarkup(<Content data={null} loading={false} onRetry={() => {}} />);
  expect(errHtml).toContain('Tentar novamente');

  const store = new Map<string, string>();
  const origStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  });
  try {
    expect(typeof (SavingsUI as Record<string, any>).acceptChallengeInStorage).toBe('function');
    (SavingsUI as Record<string, any>).acceptChallengeInStorage('daily-spend');
    const html = renderToStaticMarkup(
      <SavingsUI.ChallengeRow challenge={{ id: 'daily-spend', title: 'Gasto', description: 'Desc', current: 10, target: 50, progress: 20, unit: 'currency' }} />,
    );
    expect(html).toContain('Desafio aceito!');
  } finally {
    if (origStorage) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: origStorage });
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('goals-dashboard, financial-health-score e achievement-badges exibem retry em erro, distinguem vazio de falha e evitam any[]', () => {
  const healthSrc = readFileSync(new URL('./financial-health-score.tsx', import.meta.url), 'utf8');
  expect(healthSrc).not.toContain('any[]');

  const GoalsContent = (GoalsUI as Record<string, any>).GoalsDashboardContent;
  expect(typeof GoalsContent).toBe('function');
  expect(renderToStaticMarkup(<GoalsContent data={null} loading={false} expandedGoal={null} onToggleExpand={() => {}} onRetry={() => {}} />)).toContain('Tentar novamente');

  const HealthContent = (HealthUI as Record<string, any>).FinancialHealthContent;
  expect(typeof HealthContent).toBe('function');
  expect(renderToStaticMarkup(<HealthContent data={null} loading={false} onRetry={() => {}} />)).toContain('Tentar novamente');

  const AchContent = (AchievementUI as Record<string, any>).AchievementBadgesContent;
  expect(typeof AchContent).toBe('function');
  const achErr = renderToStaticMarkup(<AchContent achievements={[]} loading={false} error activeFilter="todas" onFilterChange={() => {}} onRetry={() => {}} />);
  const achEmpty = renderToStaticMarkup(<AchContent achievements={[]} loading={false} error={false} activeFilter="todas" onFilterChange={() => {}} onRetry={() => {}} />);
  expect(achErr).toContain('Tentar novamente');
  expect(achErr).toContain('Não foi possível carregar');
  expect(achEmpty).toContain('Nenhuma conquista disponível');
});

import { FinanceProgress } from '@/components/shared/finance-progress';

test('FinanceProgress expõe descrição, faixa/unidade e valor acessível determinado em 0 e em valor não nulo', () => {
  const zeroHtml = renderToStaticMarkup(
    <FinanceProgress
      label="Progresso da meta"
      description="Reserva de emergência"
      value={0}
      min={0}
      max={100}
      unit="%"
      showRange
    />,
  );
  expect(zeroHtml).toContain('data-slot="progress"');
  expect(zeroHtml).toContain('data-slot="progress-indicator"');
  expect(zeroHtml).toContain('Progresso da meta');
  expect(zeroHtml).toContain('Reserva de emergência');
  expect(zeroHtml).toContain('0%');
  expect(zeroHtml).toContain('100%');
  expect(hasProgressBar(zeroHtml, '0', 'Progresso da meta')).toBe(true);
  expect(zeroHtml).toContain('aria-valuemin="0"');
  expect(zeroHtml).toContain('aria-valuemax="100"');

  const partialHtml = renderToStaticMarkup(
    <FinanceProgress
      label="Pontuação de saúde financeira"
      value={78}
      min={0}
      max={100}
      unit="pontos"
      valueText="78 de 100 pontos"
      showRange
    />,
  );
  expect(partialHtml).toContain('Pontuação de saúde financeira');
  expect(partialHtml).toContain('0 pontos');
  expect(partialHtml).toContain('100 pontos');
  expect(hasProgressBar(partialHtml, '78', 'Pontuação de saúde financeira')).toBe(true);
  expect(partialHtml).toContain('aria-valuetext="78 de 100 pontos"');
  expect(partialHtml).toContain('aria-valuemin="0"');
  expect(partialHtml).toContain('aria-valuemax="100"');
});

test('budget-goals e financial-health-score usam FinanceProgress com valor determinado em 0 e não nulo', () => {
  const budgetSrc = readFileSync(new URL('./budget-goals.tsx', import.meta.url), 'utf8');
  const healthSrc = readFileSync(new URL('./financial-health-score.tsx', import.meta.url), 'utf8');
  expect(budgetSrc).toContain("from '@/components/shared/finance-progress'");
  expect(healthSrc).toContain("from '@/components/shared/finance-progress'");

  const noop = () => {};
  const zeroGoal = {
    id: 'g0',
    name: 'Meta zerada',
    description: '',
    targetAmount: 200,
    currentAmount: 0,
    categoryId: null,
    category: null,
    startDate: '2026-01-01',
    endDate: null,
    isCompleted: false,
  };
  const zeroRowHtml = renderToStaticMarkup(<BudgetUI.BudgetGoalRow goal={zeroGoal} onEdit={noop} onDelete={noop} onToggle={noop} />);
  expect(hasProgressBar(zeroRowHtml, '0', 'Progresso da meta Meta zerada')).toBe(true);
  expect(zeroRowHtml).toContain('aria-valuemin="0"');
  expect(zeroRowHtml).toContain('aria-valuemax="100"');

  const partialRowHtml = renderToStaticMarkup(
    <BudgetUI.BudgetGoalRow goal={{ ...zeroGoal, currentAmount: 90 }} onEdit={noop} onDelete={noop} onToggle={noop} />,
  );
  expect(hasProgressBar(partialRowHtml, '45', 'Progresso da meta Meta zerada')).toBe(true);

  const zeroScoreHtml = renderToStaticMarkup(
    <HealthUI.HealthBreakdown
      data={{
        totalBalance: 0,
        totalCardBalance: 100,
        totalCardLimit: 100,
        monthIncome: 0,
        monthExpense: 500,
        recentTransactions: [],
        recentPurchases: [],
        expenseByCategory: [],
        monthlyTrend: [
          { month: 'jan', income: 0, expense: 100 },
          { month: 'fev', income: 0, expense: 100 },
          { month: 'mar', income: 0, expense: 200 },
        ],
        accountBalances: [],
      }}
    />,
  );
  expect(hasProgressBar(zeroScoreHtml, '0', 'Pontuação de saúde financeira')).toBe(true);
  expect(zeroScoreHtml).toContain('aria-valuemin="0"');
  expect(zeroScoreHtml).toContain('aria-valuemax="100"');
});

import type { ReactElement, ReactNode } from 'react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Select, SelectTrigger } from '@/components/ui/select';
import { FinanceFormDialogShell } from '@/components/shared/finance-dialog-shell';
import { QuietFeedback } from '@/components/shared/quiet-feedback';
import { BudgetGoalEditor } from './budget-goal-editor';
import { MonthlyBudgetEditor } from './monthly-budget-editor';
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
    useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, locale),
    useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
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

type ViewElement = ReactElement<Record<string, any>>;
const findElement = (node: ReactNode, matches: (element: ViewElement) => boolean): ViewElement | undefined => {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<Record<string, any>>(child)) continue;
    if (matches(child)) return child;
    let content = child.props.children;
    if (child.type === BudgetGoalEditor) {
      content = withPtIntlDispatcher(() => BudgetGoalEditor((child as ReactElement<React.ComponentProps<typeof BudgetGoalEditor>>).props));
    } else if (child.type === MonthlyBudgetEditor) {
      content = withPtIntlDispatcher(() => MonthlyBudgetEditor((child as ReactElement<React.ComponentProps<typeof MonthlyBudgetEditor>>).props));
    } else if (child.type === FinanceFormDialogShell) {
      content = withPtIntlDispatcher(() => FinanceFormDialogShell((child as ReactElement<React.ComponentProps<typeof FinanceFormDialogShell>>).props));
    } else if (child.type === BudgetUI.BudgetGoalsContent) {
      content = withPtIntlDispatcher(() => BudgetUI.BudgetGoalsContent((child as ReactElement<React.ComponentProps<typeof BudgetUI.BudgetGoalsContent>>).props));
    } else if (child.type === MonthlyBudgetUI.BudgetHeader) {
      content = withPtIntlDispatcher(() => MonthlyBudgetUI.BudgetHeader((child as ReactElement<React.ComponentProps<typeof MonthlyBudgetUI.BudgetHeader>>).props));
    }
    const nested = findElement(content, matches);
    if (nested) return nested;
  }
  return undefined;
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function exerciseWidget<T>(
  renderComponent: () => ReactNode,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  run: (render: () => ReactNode, requests: [string, string, BodyInit | null | undefined][], feedback: Array<{ kind: 'success' | 'error'; message: string }>) => Promise<T>,
  commit?: (view: ReactNode) => void,
) {
  const dispatcher = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const { H } = dispatcher;
  const { success, error } = toast;
  const originalFetch = globalThis.fetch;
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const callbacksState: Array<{ deps?: readonly unknown[]; fn: unknown }> = [];
  const effectsState: Array<{ deps?: readonly unknown[]; cleanup?: () => void }> = [];
  const requests: [string, string, BodyInit | null | undefined][] = [];
  const feedback: Array<{ kind: 'success' | 'error'; message: string }> = [];

  function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined) {
    return !prev || !next || prev.length !== next.length || next.some((d, j) => !Object.is(d, prev[j]));
  }

  function render() {
    let stateIndex = 0;
    let refIndex = 0;
    let callbackIndex = 0;
    let effectIndex = 0;
    const pendingEffects: Array<{ index: number; effect: () => void | (() => void); deps?: readonly unknown[] }> = [];
    dispatcher.H = {
      useId: () => ':qa-budget:',
      useDebugValue() {},
      useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
      useState(initial: unknown) {
        const i = stateIndex++;
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
      },
      useRef: (current: unknown) => (refs[refIndex++] ??= { current }),
      useCallback: (fn: unknown, deps?: readonly unknown[]) => {
        const idx = callbackIndex++;
        const prev = callbacksState[idx];
        if (!prev || depsChanged(prev.deps, deps)) {
          callbacksState[idx] = { deps, fn };
        }
        return callbacksState[idx].fn;
      },
      useMemo: (factory: () => unknown) => factory(),
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx),
      useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
        const idx = effectIndex++;
        const prev = effectsState[idx];
        if (!prev || depsChanged(prev.deps, deps)) {
          pendingEffects.push({ index: idx, effect, deps });
        }
      },
    };
    try {
      const view = renderComponent();
      commit?.(view);
      for (const { index, effect, deps } of pendingEffects) {
        effectsState[index]?.cleanup?.();
        const cleanup = effect();
        effectsState[index] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
      }
      return view;
    } finally {
      dispatcher.H = H;
    }
  }

  try {
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      requests.push([method, url, init?.body]);
      return fetchImpl(url, init);
    }) as typeof fetch;
    toast.success = (msg: unknown) => { feedback.push({ kind: 'success', message: String(msg) }); return 'success'; };
    toast.error = (msg: unknown) => { feedback.push({ kind: 'error', message: String(msg) }); return 'error'; };
    render();
    await settle();
    return await run(render, requests, feedback);
  } finally {
    effectsState.forEach((entry) => entry?.cleanup?.());
    globalThis.fetch = originalFetch;
    toast.success = success;
    toast.error = error;
  }
}

test('BudgetGoalEditor adota FinanceFormDialogShell preservando retorno de foco, rascunho e pendência sem AlertDialog', () => {
  let cancelled = 0;
  let fieldChanged = null as [string, string] | null;
  const onCloseAutoFocus = () => {};
  const onSubmit = async () => {};
  const element = withPtIntlDispatcher(() =>
    BudgetGoalEditor({
      mode: 'edit',
      open: true,
      submitting: true,
      form: {
        name: 'Reserva',
        description: 'Fundo de emergência',
        targetAmount: '5000',
        currentAmount: '1200',
        categoryId: 'cat-1',
        endDate: '2026-12-31',
      },
      categories: [{ id: 'cat-1', name: 'Moradia', color: '#8b5cf6' }],
      onFieldChange: (field, value) => { fieldChanged = [field, value]; },
      onOpenChange: (open) => { if (!open) cancelled++; },
      onCloseAutoFocus,
      onSubmit,
    }),
  );

  expect(element.type).toBe(FinanceFormDialogShell);
  expect(element.props.closeLabel).toBe('Fechar formulário');
  expect(element.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(findElement(element, (e) => e.type === AlertDialog)).toBeUndefined();
  const dialog = findElement(element, (e) => e.type === Dialog);
  expect(dialog).toBeDefined();
  const content = findElement(element, (e) => e.type === DialogContent);
  expect(content?.props.showCloseButton).toBe(false);
  expect(content?.props.onCloseAutoFocus).toBe(onCloseAutoFocus);
  expect(findElement(element, (e) => React.Children.toArray(e.props.children).includes('Editar Meta'))).toBeDefined();
  const submitBtn = findElement(element, (e) => e.props.onClick === onSubmit);
  expect(submitBtn?.props.disabled).toBe(true);

  const nameInput = findElement(element, (e) => e.props.id === 'goal-name');
  nameInput?.props.onChange({ target: { value: 'Nova Reserva' } });
  expect(fieldChanged).toEqual(['name', 'Nova Reserva']);

  dialog?.props.onOpenChange(false);
  expect(cancelled).toBe(0);
  expect(findElement(element, e => e.props['aria-label'] === 'Fechar formulário')?.props.disabled).toBe(true);
  expect(findElement(element, e => e.props['data-slot'] === 'finance-dialog-body')?.props.inert).toBe(true);
});

test('MonthlyBudgetEditor adota FinanceFormDialogShell com closeLabel localizado, sem bloquear autoFocus padrão e com w-full nos triggers', () => {
  let closed = 0;
  const onSubmit = async () => {};
  const createEl = withPtIntlDispatcher(() =>
    MonthlyBudgetEditor({
      mode: 'create',
      open: true,
      submitting: false,
      fieldId: ':qa:',
      form: { categoryId: '', amount: '', month: '11', year: '2026' },
      categories: [{ id: 'cat-food', name: 'Alimentação', color: '#22c55e', icon: 'utensils' }],
      years: ['2025', '2026', '2027'],
      onFieldChange: () => {},
      onOpenChange: (open) => { if (!open) closed++; },
      onSubmit,
    }),
  );

  expect(createEl.type).toBe(FinanceFormDialogShell);
  expect(createEl.props.closeLabel).toBe('Fechar formulário');
  const content = findElement(createEl, (e) => e.type === DialogContent);
  expect(content?.props.showCloseButton).toBe(false);
  const fakeEvent = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  content?.props.onCloseAutoFocus(fakeEvent);
  expect(fakeEvent.defaultPrevented).toBe(false);

  const disabledSubmit = findElement(createEl, (e) => e.props.onClick === onSubmit);
  expect(disabledSubmit?.props.disabled).toBe(true);

  const editEl = withPtIntlDispatcher(() =>
    MonthlyBudgetEditor({
      mode: 'edit',
      open: true,
      submitting: false,
      fieldId: ':qa:',
      form: { categoryId: 'cat-food', amount: '500', month: '11', year: '2026' },
      categories: [{ id: 'cat-food', name: 'Alimentação', color: '#22c55e', icon: 'utensils' }],
      years: ['2025', '2026', '2027'],
      onFieldChange: () => {},
      onOpenChange: (open) => { if (!open) closed++; },
      onSubmit,
    }),
  );
  expect(findElement(editEl, (e) => e.props.onClick === onSubmit)?.props.disabled).toBe(false);
  findElement(editEl, (e) => e.type === Dialog)?.props.onOpenChange(false);
  expect(closed).toBe(1);

  const editorSrc = readFileSync(new URL('./monthly-budget-editor.tsx', import.meta.url), 'utf8');
  for (const match of editorSrc.matchAll(/<SelectTrigger\b[^>]*>/g)) {
    expect(match[0]).toContain('w-full');
  }
});

const goalEditor = (render: () => ReactNode) => findElement(render(), e => e.type === BudgetGoalEditor)!.props;
const goalPanel = (render: () => ReactNode) => findElement(render(), e => e.type === BudgetUI.BudgetGoalsContent)!.props;
function createDraft(render: () => ReactNode) {
  goalPanel(render).onCreate({ currentTarget: null });
  const editor = goalEditor(render);
  editor.onFieldChange('name', 'Viagem');
  editor.onFieldChange('targetAmount', '1.234,56');
  editor.onFieldChange('currentAmount', '10,21');
  return goalEditor(render);
}

test('F2 POST retido impede fechar, abrir outro rascunho e duplicar, inclusive no mesmo tick', async () => {
  const held = Promise.withResolvers<Response>();
  await exerciseWidget(() => BudgetGoalsWidget(), async (_, init) => init?.method ? held.promise : Response.json([]), async (render, requests) => {
    const editor = createDraft(render);
    const sending = editor.onSubmit();
    editor.onOpenChange(false);
    goalPanel(render).onCreate({ currentTarget: null });
    const duplicate = editor.onSubmit();
    expect(goalEditor(render).form.name).toBe('Viagem');
    expect(goalEditor(render).open).toBe(true);
    expect(requests.filter(([m]) => m === 'POST')).toHaveLength(1);
    expect(JSON.parse(String(requests.at(-1)?.[2]))).toMatchObject({ targetAmount: 1234.56, currentAmount: 10.21 });
    held.resolve(Response.json({}, { status: 201 }));
    await Promise.all([sending, duplicate]);
    expect(goalEditor(render).open).toBe(false);
    createDraft(render);
    await editor.onSubmit();
    editor.onOpenChange(false);
    expect(goalEditor(render).open).toBe(true);
    expect(requests.filter(([m]) => m === 'POST')).toHaveLength(1);
  });
});

for (const mode of ['503', 'transporte', 'GET após 201'] as const) {
  test(`F2 ${mode}: somente releitura recupera a operação`, async () => {
    let reads = 0;
    await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => {
      if (init?.method) {
        if (mode === 'transporte') throw new Error('offline');
        return new Response(null, { status: mode === '503' ? 503 : 201 });
      }
      if (url === '/api/budgets' && ++reads === 2) return new Response(null, { status: 503 });
      return Response.json([]);
    }, async (render, requests) => {
      const before = createDraft(render);
      await before.onSubmit();
      await before.onSubmit();
      expect(requests.filter(([m]) => m === 'POST')).toHaveLength(1);
      expect(reads).toBe(mode === 'GET após 201' ? 2 : 1);
      const feedback = () => findElement(render(), e => e.type === QuietFeedback)!.props;
      expect(feedback().status).toBe(mode === 'GET após 201' ? 'readback' : 'uncertain');
      if (reads === 1) await feedback().onReadback();
      expect(goalEditor(render).form.name).toBe('Viagem');
      await feedback().onReadback();
      expect(reads).toBe(3);
      expect(goalEditor(render).open).toBe(false);
      expect(requests.filter(([m]) => m !== 'GET')).toHaveLength(1);
    });
  });
}

const goalF2 = { id: 'g', name: 'Reserva', description: 'Teste', targetAmount: 50.555, currentAmount: 1.235,
  categoryId: null, category: null, startDate: '2026-01-01', endDate: null, isCompleted: false };

for (const order of ['antes', 'depois'] as const) {
  test.each([200, 503])(`R5 AC-READBACK: Atualizar lista termina ${order} de Recarregar (GET %i), só a leitura vigente resolve o POST`, async status => {
    const initial = Array.from({ length: 6 }, (_, i) => ({ ...goalF2, id: `g${i}`, name: `Reserva ${i}` }));
    const created = { ...goalF2, name: 'Viagem', targetAmount: 1234.56, currentAmount: 10.21 };
    const updated = [created, ...initial];
    const stale = Promise.withResolvers<Response>();
    const latest = Promise.withResolvers<Response>();
    let refreshCounter = 0, reads = 0;
    await exerciseWidget(() => BudgetGoalsWidget({ refreshCounter }), async (url, init) => {
      if (url === '/api/categories') return Response.json([]);
      if (init?.method) return Response.json(created, { status: 201 });
      // O transporte não respeita abort: as duas respostas continuam controláveis.
      switch (++reads) {
        case 1: return Response.json(initial);
        case 2: return new Response(null, { status: 503 });
        case 3: return stale.promise;
        case 4: return latest.promise;
        default: return Response.json(updated);
      }
    }, async (render, requests) => {
      const html = () => renderWithIntl(<>{render()}</>, 'pt');
      const retry = () => findElement(render(), e => e.type === QuietFeedback)!.props.onReadback();
      const methods = () => requests.filter(([, url]) => url === '/api/budgets').map(([method]) => method);
      await createDraft(render).onSubmit();
      goalEditor(render).onOpenChange(false);
      expect(html()).toContain('Atualizar lista');
      const recovering = retry();
      refreshCounter++;
      render();
      expect(methods()).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
      const finishStale = async () => {
        stale.resolve(status === 200 ? new Response(null, { status: 503 }) : Response.json(initial));
        await settle();
      };
      if (order === 'antes') await finishStale();
      expect(html()).toContain('Gravado. Atualizando a lista');
      expect(goalPanel(render).blocked).toBe(true);
      latest.resolve(status === 200 ? Response.json(updated) : new Response(null, { status: 503 }));
      await settle();
      const assertCurrent = () => {
        const content = html();
        if (status === 200) {
          expect(content.match(/<li\b/g)).toHaveLength(7);
          expect(content).toContain('Viagem');
          expect(content).toContain('Gravado. Lista atualizada.');
          expect(content).not.toMatch(/Atualizar lista|Não foi possível/);
          expect(goalPanel(render).blocked).toBe(false);
        } else {
          expect(content).toContain('Não foi possível carregar as metas de orçamento.');
          expect(content).toContain('Atualizar lista');
          expect(content).not.toMatch(/Lista atualizada|Nova Meta|Reserva 0/);
          expect(goalPanel(render).blocked).toBe(true);
        }
      };
      assertCurrent(); // Não aguardar o transporte obsoleto para liberar a operação.
      if (order === 'depois') {
        await finishStale();
        assertCurrent();
      }
      await recovering;
      expect(methods()).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
      if (status === 503) {
        await retry();
        expect(methods()).toEqual(['GET', 'POST', 'GET', 'GET', 'GET', 'GET']);
        expect(html()).toContain('Gravado. Lista atualizada.');
        expect(html()).toContain('Viagem');
      }
      goalPanel(render).onCreate({ currentTarget: null });
      expect(goalEditor(render).open).toBe(true);
      expect(requests.filter(([method]) => method !== 'GET')).toHaveLength(1);
    });
  });
}

test('R5 AC-WRITE: Recarregar não confirma POST incerto e só conclui a conferência iniciada pela pessoa', async () => {
  let refreshCounter = 0, reads = 0;
  const held = Promise.withResolvers<Response>();
  await exerciseWidget(() => BudgetGoalsWidget({ refreshCounter }), async (url, init) => {
    if (url === '/api/categories') return Response.json([]);
    if (init?.method) return new Response(null, { status: 503 });
    if (++reads === 3) return held.promise;
    return Response.json([goalF2]);
  }, async (render, requests) => {
    const html = () => renderWithIntl(<>{render()}</>, 'pt');
    await createDraft(render).onSubmit();
    goalEditor(render).onOpenChange(false);
    refreshCounter++;
    render(); await settle();
    expect(html()).toContain('Conferir registro');
    expect(goalPanel(render).blocked).toBe(true);
    const checking = findElement(render(), e => e.type === QuietFeedback)!.props.onReadback();
    refreshCounter++;
    render(); await settle();
    expect(html()).toContain('Lista atualizada. Confira');
    expect(html()).not.toContain('Gravado.');
    expect(goalPanel(render).blocked).toBe(false);
    held.resolve(new Response(null, { status: 503 }));
    await checking;
    expect(html()).toContain('Lista atualizada. Confira');
    expect(requests.filter(([, url]) => url === '/api/budgets').map(([method]) => method)).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
  });
});

test.each([200, 503])('R4 AC-READBACK: nova atualização após PUT %i resolvido substitui a confirmação desde o início da consulta', async status => {
  let refreshCounter = 0;
  const next = Promise.withResolvers<Response>();
  await exerciseWidget(() => BudgetGoalsWidget({ refreshCounter }), async (url, init) => {
    if (url === '/api/categories') return Response.json([]);
    if (init?.method) return new Response(null, { status });
    return refreshCounter ? next.promise : Response.json([goalF2]);
  }, async render => {
    await goalPanel(render).onToggle(goalF2);
    if (status === 503) await findElement(render(), e => e.type === QuietFeedback)!.props.onReadback();
    expect(renderWithIntl(<>{render()}</>, 'pt')).toContain('Lista atualizada.');
    refreshCounter++;
    render();
    expect(renderWithIntl(<>{render()}</>, 'pt')).not.toContain('Lista atualizada.');
    next.resolve(Response.json([{ ...goalF2, name: 'Reserva atual' }]));
    await settle();
    const html = renderWithIntl(<>{render()}</>, 'pt');
    expect(html).toContain('Reserva atual');
    expect(html).not.toContain('Lista atualizada.');
  });
});

// O host liga apenas os botões externos realmente renderizados antes dos efeitos.
// A entrega dos eventos de Escape e X ao Dialog é verificada nos dois navegadores.
function budgetFocusHost() {
  const body = { name: 'BODY' };
  const doc = { body, activeElement: body };
  const button = (name: string) => ({ name, isConnected: true, ownerDocument: doc, focus() { doc.activeElement = this; } });
  const create = button('Nova Meta'), retry = button('Atualizar lista'), other = button('Outro controle');
  const connected = new Map<typeof create, React.Ref<typeof create>>();
  const attach = (ref: React.Ref<typeof create> | undefined, node: typeof create | null) => {
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  };
  const bind = (node: typeof create, control?: ViewElement) => {
    const previous = connected.get(node);
    const ref = control?.props.ref;
    if (previous !== ref) attach(previous, null);
    node.isConnected = !!control;
    if (!control && doc.activeElement === node) doc.activeElement = body;
    if (previous !== ref) attach(ref, node);
    connected.set(node, ref);
  };
  const commit = (tree: ReactNode) => {
    const feedback = React.Children.toArray((tree as ViewElement).props.children).find(
      (child): child is ViewElement => React.isValidElement(child) && child.type === QuietFeedback);
    const content = feedback && withPtIntlDispatcher(() => QuietFeedback(feedback.props as React.ComponentProps<typeof QuietFeedback>));
    bind(retry, findElement(content, e => e.type === Button) ?? findElement(tree, e => e.type === Button && e.props.children === 'Tentar novamente'));
    bind(create, findElement(tree, e => e.type === Button && React.Children.toArray(e.props.children).includes('Nova Meta')));
  };
  return { doc, create, retry, other, commit };
}

test('R4 AC-READBACK: Tentar novamente após erro na nova consulta mantém o foco na lista recuperada', async () => {
  const { doc, create, retry, commit } = budgetFocusHost();
  let failed = true;
  await exerciseWidget(() => BudgetGoalsWidget(), async url => {
    if (url === '/api/categories') return Response.json([]);
    return failed ? new Response(null, { status: 503 }) : Response.json([goalF2]);
  }, async render => {
    expect(renderWithIntl(<>{render()}</>, 'pt')).toContain('Tentar novamente');
    retry.focus();
    failed = false;
    await goalPanel(render).onRetry();
    expect(goalPanel(render).goals).toEqual([goalF2]);
    expect(doc.activeElement).toBe(create);
  }, commit);
});

for (const exit of ['Escape', 'X'] as const) {
  test(`R4 AC-READBACK: POST 201 → GET 503 → ${exit} transfere o foco à recuperação, inclusive após novo erro`, async () => {
    const { doc, create, retry, other, commit } = budgetFocusHost();
    let reads = 0;
    const last = Promise.withResolvers<Response>();
    await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => {
      if (url === '/api/categories') return Response.json([]);
      if (init?.method) return Response.json(goalF2, { status: 201 });
      if (++reads === 1) return Response.json([]);
      return reads < 4 ? new Response(null, { status: 503 }) : last.promise;
    }, async (render, requests) => {
      goalPanel(render).onCreate({ currentTarget: create });
      goalEditor(render).onFieldChange('name', 'Reserva');
      goalEditor(render).onFieldChange('targetAmount', '150');
      await goalEditor(render).onSubmit();
      const tree = render();
      const dialog = findElement(tree, e => e.type === Dialog)!.props;
      const content = findElement(tree, e => e.type === DialogContent)!.props;
      expect(dialog.open).toBe(true);
      expect(create.isConnected).toBe(false);
      if (exit === 'X') {
        const close = findElement(tree, e => e.type === DialogClose)!;
        expect(close.props.children.props['aria-label']).toBe('Fechar formulário');
        expect(close.props.children.props.disabled).toBe(false);
      } else {
        const escape = new Event('keydown', { cancelable: true });
        content.onEscapeKeyDown?.(escape);
        expect(escape.defaultPrevented).toBe(false);
      }
      dialog.onOpenChange(false);
      const feedback = () => findElement(render(), e => e.type === QuietFeedback)!.props;
      expect(renderWithIntl(<>{render()}</>, 'pt')).toContain('Atualizar lista');
      expect(retry.isConnected).toBe(true);
      content.onCloseAutoFocus(new Event('close', { cancelable: true }));
      expect(doc.activeElement).toBe(retry);
      const again = feedback().onReadback();
      render();
      await again;
      expect(feedback().status).toBe('readback');
      expect(doc.activeElement).toBe(retry);
      const reading = feedback().onReadback();
      render();
      if (exit === 'X') other.focus();
      last.resolve(Response.json([goalF2]));
      await reading;
      expect(feedback().status).toBe('saved');
      expect(retry.isConnected).toBe(false);
      expect(create.isConnected).toBe(true);
      expect(doc.activeElement).toBe(exit === 'X' ? other : create);
      expect(goalPanel(render).goals).toEqual([goalF2]);
      expect(requests.filter(([, url]) => url === '/api/budgets').map(([method]) => method)).toEqual(['GET', 'POST', 'GET', 'GET', 'GET']);
    }, commit);
  });
}

test.each([200, 503])('R4 AC-READBACK: após fechar o editor, GET %i devolve foco a um controle conectado', async status => {
  const { doc, create, retry, commit } = budgetFocusHost();
  let reads = 0;
  await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => {
    if (url === '/api/categories') return Response.json([]);
    if (init?.method) return new Response(null, { status: 201 });
    if (++reads === 1) return Response.json([]);
    return reads === 2 || status === 503 ? new Response(null, { status: 503 }) : Response.json([goalF2]);
  }, async render => {
    await createDraft(render).onSubmit();
    goalEditor(render).onOpenChange(false);
    const feedback = findElement(render(), e => e.type === QuietFeedback)!;
    expect(retry.isConnected).toBe(true);
    retry.focus();
    const reading = feedback.props.onReadback();
    render();
    await reading;
    render();
    const target = status === 503 ? retry : create;
    expect(target.isConnected).toBe(true);
    expect(doc.activeElement).toBe(target);
  }, commit);
});

test('R4 AC-READBACK: o retorno normal respeita outra escolha e a reabertura do editor', async () => {
  const { doc, create, other, commit } = budgetFocusHost();
  await exerciseWidget(() => BudgetGoalsWidget(), async () => Response.json([]), async render => {
    const close = () => {
      goalPanel(render).onCreate({ currentTarget: create });
      const editor = goalEditor(render);
      editor.onOpenChange(false);
      render();
      return () => editor.onCloseAutoFocus(new Event('close', { cancelable: true }));
    };
    close()();
    expect(doc.activeElement).toBe(create);
    const delayed = close();
    other.focus();
    delayed();
    expect(doc.activeElement).toBe(other);
    const previous = close();
    goalPanel(render).onCreate({ currentTarget: create });
    doc.activeElement = doc.body;
    previous();
    expect(doc.activeElement).toBe(doc.body);
    expect(goalEditor(render).open).toBe(true);
  }, commit);
});

test('F2 o editor ativo tem prioridade sobre ações da lista e a conferência recebe foco', async () => {
  await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => init?.method
    ? new Response(null, { status: 503 }) : Response.json(url === '/api/budgets' ? [goalF2] : []), async (render, requests) => {
    const draft = createDraft(render);
    await goalPanel(render).onToggle(goalF2);
    await goalPanel(render).onDelete(goalF2);
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
    await draft.onSubmit();
    const footer = findElement(render(), e => e.type === FinanceFormDialogShell)!.props.footer;
    expect(findElement(footer, e => e.type === QuietFeedback)?.props.status).toBe('uncertain');
    let focused = false;
    footer.props.ref?.({ querySelector: () => ({ focus: () => { focused = true; } }) });
    expect(focused).toBe(true);
  });
});

for (const operation of ['onDelete', 'onToggle'] as const) {
  test(`F2 ${operation}: trava durante envio e conferência, não repete mutação`, async () => {
    const held = Promise.withResolvers<Response>();
    await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => init?.method ? held.promise : Response.json(url === '/api/budgets' ? [goalF2] : []), async (render, requests) => {
      const invoke = goalPanel(render)[operation];
      const sending = invoke(goalF2);
      const duplicate = invoke(goalF2);
      held.resolve(new Response(null, { status: 503 }));
      await Promise.all([sending, duplicate]);
      await invoke(goalF2);
      expect(requests.filter(([m]) => m !== 'GET').map(([m]) => m)).toEqual([operation === 'onDelete' ? 'DELETE' : 'PUT']);
      await findElement(render(), e => e.type === QuietFeedback)!.props.onReadback();
      expect(requests.filter(([m, url]) => m === 'GET' && url === '/api/budgets')).toHaveLength(2);
    });
  });
}

test('F2 rejeita decimais parciais e preserva as casas não editadas no PUT nominal', async () => {
  await exerciseWidget(() => BudgetGoalsWidget(), async (url, init) => init?.method ? Response.json({ error: 'Recusa' }, { status: 422 }) : Response.json(url === '/api/budgets' ? [goalF2] : []), async (render, requests) => {
    const draft = createDraft(render);
    draft.onFieldChange('currentAmount', '3,22x');
    await goalEditor(render).onSubmit();
    expect(requests.filter(([m]) => m !== 'GET')).toHaveLength(0);
    draft.onOpenChange(false);
    goalPanel(render).onEdit(goalF2, null);
    goalEditor(render).onFieldChange('name', 'Praia');
    await goalEditor(render).onSubmit();
    expect(JSON.parse(String(requests.at(-1)?.[2]))).toEqual({ id: 'g', name: 'Praia' });
    expect(goalEditor(render).form.name).toBe('Praia');
    goalEditor(render).onFieldChange('name', 'Casa');
    await goalEditor(render).onSubmit();
    expect(JSON.parse(String(requests.at(-1)?.[2]))).toEqual({ id: 'g', name: 'Casa' });
  });
});

test('BudgetGoalsWidget relê metas sem perder rascunho e uma resposta antiga não reverte o evento', async () => {
  const base = { id: 'g1', name: 'Reserva', description: 'Inicial', targetAmount: 100, currentAmount: 30,
    categoryId: null, category: null, startDate: '2026-01-01', endDate: null, isCompleted: false };
  const previous = Promise.withResolvers<Response>();
  let refreshCounter = 0;
  let reads = 0;
  await exerciseWidget(() => BudgetGoalsWidget({ refreshCounter }), async url => {
    if (url === '/api/categories') return Response.json([]);
    if (++reads === 2) return previous.promise;
    return Response.json([{ ...base, currentAmount: reads === 1 ? 30 : 70 }]);
  }, async (render, requests) => {
    const row = () => findElement(render(), node => node.type === BudgetUI.BudgetGoalRow)!;
    const editor = () => findElement(render(), node => node.type === BudgetGoalEditor)!;
    row().props.onEdit(base, null);
    editor().props.onFieldChange('name', 'Minha reserva');
    editor().props.onFieldChange('targetAmount', '350');
    refreshCounter++;
    render();
    expect(editor().props.open).toBe(true);
    refreshCounter++;
    render();
    await settle();
    expect(row().props.goal.currentAmount).toBe(70);
    previous.resolve(Response.json([{ ...base, currentAmount: 40 }]));
    await settle();
    expect(row().props.goal.currentAmount).toBe(70);
    expect(editor().props.open).toBe(true);
    expect(editor().props.form).toMatchObject({ name: 'Minha reserva', targetAmount: '350' });
    expect(requests.filter(([method, url]) => method === 'GET' && url === '/api/budgets')).toHaveLength(3);
    expect(requests.every(([method]) => method === 'GET')).toBe(true);
  });
});

test('BudgetGoalsWidget preserva diálogo, rascunho e ausência de GET em POST/PUT para 3 classes de falha', async () => {
  const sampleGoal = {
    id: 'g1',
    name: 'Reserva',
    description: 'Inicial',
    targetAmount: 1000,
    currentAmount: 200,
    categoryId: null,
    category: null,
    startDate: '2026-01-01',
    endDate: null,
    isCompleted: false,
  };

  for (const method of ['POST', 'PUT'] as const) {
    for (const failureMode of ['http-json', 'transport', 'invalid-json'] as const) {
      let currentMode = failureMode;
      await exerciseWidget(
        () => BudgetGoalsWidget(),
        async (url, init) => {
          if (!init?.method || init.method === 'GET') {
            if (url === '/api/budgets') return Response.json([sampleGoal]);
            return Response.json([]);
          }
          if (currentMode === 'transport') throw new Error('Falha de rede');
          if (currentMode === 'invalid-json') return new Response('não JSON', { status: 503 });
          return Response.json({ error: 'Erro específico da API' }, { status: 422 });
        },
        async (render, requests, feedback) => {
          const initialGets = requests.filter(([m]) => m === 'GET').length;
          if (method === 'POST') {
            findElement(render(), (e) => e.props.onClick && React.Children.toArray(e.props.children).some((c) => typeof c === 'string' && c.trim() === 'Nova Meta'))!.props.onClick({ currentTarget: null });
          } else {
            findElement(render(), (e) => e.type === BudgetUI.BudgetGoalRow)!.props.onEdit(sampleGoal, null);
          }

          const editor = findElement(render(), (e) => e.type === BudgetGoalEditor)!;
          expect(editor.props.open).toBe(true);
          editor.props.onFieldChange('name', 'Rascunho Meta');
          editor.props.onFieldChange('targetAmount', '2500');

          await findElement(render(), (e) => e.type === BudgetGoalEditor)!.props.onSubmit();
          const afterFail = findElement(render(), (e) => e.type === BudgetGoalEditor)!;
          expect(afterFail.props.open).toBe(true);
          expect(afterFail.props.form.name).toBe('Rascunho Meta');
          expect(afterFail.props.form.targetAmount).toBe('2500');
          expect(requests.filter(([m]) => m === 'GET').length).toBe(initialGets);
          expect(requests.filter(([m]) => m === method).length).toBe(1);
          expect(feedback).toEqual([
            {
              kind: 'error',
              message: failureMode === 'http-json' ? 'Erro específico da API' : 'Erro de conexão',
            },
          ]);
        },
      );
    }
  }
});

test.each([
  ['igual', 0.10 + 0.20, 'R$ 0,00 de folga', false],
  ['abaixo', 0.29, 'R$ 0,01 de folga', false],
  ['acima', 0.31, 'R$ 0,01 acima do limite', true],
] as const)('orçamento soma e compara centavos na categoria e no mês: %s', async (_, spent, label, exceeded) => {
  const item = { id: 'b', categoryId: 'c', categoryName: 'Livros', categoryColor: '', categoryIcon: '', amount: 0.30,
    spent, remaining: 0.30 - spent, percentage: 100, isOverBudget: spent > 0.30 };
  const other = { ...item, id: 'b2', categoryId: 'c2', categoryName: 'Outra', amount: 0.30, spent: 0.30, remaining: 0, isOverBudget: false };
  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(),
    async url => Response.json(url === '/api/categories' ? [] : { budgets: [item, other] }),
    async render => {
      const html = renderWithIntl(<>{render()}</>, 'pt');
      expect(html).toContain(label);
      expect(html).not.toMatch(/0,00 acima|ultrapassado em R\$\s0,00|-R\$\s0,00/);
      expect(html.includes('ultrapassado em R$ 0,01')).toBe(exceeded);
    });
});

test.each([
  ['gasto fracionário', 1.005, 1, '101% utilizado', 'R$ 0,01 acima do limite', '1,01', '1,00', true],
  ['limite fracionário', 1, 1.005, '99% utilizado', 'R$ 0,01 de folga', '1,00', '1,01', false],
  ['iguais após arredondamento', 1.005, 1.01, '100% utilizado', 'R$ 0,00 de folga', '1,01', '1,01', false],
] as const)('orçamento compara o BRL exibido na linha e no total: %s', async (_, spent, amount, percent, difference, totalSpent, totalLimit, exceeded) => {
  const item = { id: 'b', categoryId: 'c', categoryName: 'Livros', categoryColor: '', categoryIcon: '', amount,
    spent, remaining: amount - spent, percentage: 100, isOverBudget: spent > amount };
  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(),
    async url => Response.json(url === '/api/categories' ? [] : { budgets: [item] }),
    async render => {
      const html = renderWithIntl(<>{render()}</>, 'pt').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      expect(html).toContain(`R$ ${totalSpent} / R$ ${totalLimit}`);
      expect(html).toContain(percent);
      expect(html).toContain(difference.replace(' ', ' '));
      expect(html).toContain(`Gasto nas categorias R$ ${totalSpent}`);
      expect(html).toContain(`Orçamento total R$ ${totalLimit}`);
      expect(html.includes('ultrapassado em R$ 0,01')).toBe(exceeded);
    });
});

test('MonthlyBudgetTracker retém diálogo e rascunho sem GET em HTTP não OK (JSON ou não-JSON) e erro de transporte em POST/PUT', async () => {
  const sampleBudget = {
    id: 'mb-1',
    categoryId: 'cat-food',
    categoryName: 'Alimentação',
    categoryColor: '#22c55e',
    categoryIcon: 'utensils',
    amount: 500,
    spent: 100,
    remaining: 400,
    percentage: 20,
    isOverBudget: false,
  };

  for (const method of ['POST', 'PUT'] as const) {
    for (const failureMode of ['http-json', 'transport', 'invalid-json'] as const) {
      await exerciseWidget(
        () => MonthlyBudgetUI.MonthlyBudgetTracker({ showValues: true, refreshCounter: 0 }),
        async (url, init) => {
          if (!init?.method || init.method === 'GET') {
            if (url.startsWith('/api/monthly-budgets')) return Response.json({ budgets: [sampleBudget] });
            if (url === '/api/categories') return Response.json([{ id: 'cat-food', name: 'Alimentação', color: '#22c55e', icon: 'utensils', type: 'EXPENSE' }]);
            return Response.json([]);
          }
          if (failureMode === 'transport') throw new Error('Falha de rede');
          if (failureMode === 'invalid-json') return new Response('não JSON', { status: 503 });
          return Response.json({ error: 'Limite inválido' }, { status: 400 });
        },
        async (render, requests, feedback) => {
          const initialBudgetGets = requests.filter(([m, u]) => m === 'GET' && u.startsWith('/api/monthly-budgets')).length;
          if (method === 'POST') {
            findElement(render(), (e) => e.type === MonthlyBudgetUI.BudgetHeader)!.props.openCreateDialog();
          } else {
            findElement(render(), (e) => e.props.onEdit && e.props.budget?.id === 'mb-1')!.props.onEdit();
          }

          const editor = findElement(render(), (e) => e.type === MonthlyBudgetEditor)!;
          expect(editor.props.open).toBe(true);
          editor.props.onFieldChange('categoryId', 'cat-food');
          editor.props.onFieldChange('amount', '750');

          await findElement(render(), (e) => e.type === MonthlyBudgetEditor)!.props.onSubmit();
          await settle();

          const after = findElement(render(), (e) => e.type === MonthlyBudgetEditor)!;
          const budgetGets = requests.filter(([m, u]) => m === 'GET' && u.startsWith('/api/monthly-budgets')).length;
          const expectedMessage =
            failureMode === 'http-json'
              ? 'Limite inválido'
              : failureMode === 'invalid-json'
                ? method === 'POST'
                  ? 'Erro ao criar'
                  : 'Erro ao atualizar'
                : 'Erro de conexão';

          expect(after.props.open).toBe(true);
          expect(after.props.form.amount).toBe('750');
          expect(budgetGets).toBe(initialBudgetGets);
          expect(feedback).toEqual([{ kind: 'error', message: expectedMessage }]);
          expect(requests.filter(([m]) => m === method).length).toBe(1);
        },
      );
    }
  }
});

test('GoalsDashboard, SavingsChallenge e AchievementBadges adotam FinanceProgress e preservam critérios, vazio e zero', () => {
  for (const file of ['./goals-dashboard.tsx', './savings-challenge.tsx', './achievement-badges.tsx']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(src).toContain("from '@/components/shared/finance-progress'");
  }

  const zeroGoalsHtml = renderToStaticMarkup(
    <GoalsUI.GoalsProgress
      summary={{
        totalGoals: 0,
        completedGoals: 0,
        inProgressGoals: 0,
        totalTargetAmount: 0,
        totalCurrentAmount: 0,
        overallProgress: 0,
        estimatedCompletion: null,
      }}
    />,
  );
  expect(zeroGoalsHtml).toContain('data-slot="progress"');
  expect(hasProgressBar(zeroGoalsHtml, '0', 'Progresso geral das metas')).toBe(true);
  expect(zeroGoalsHtml).toContain('R$ 0,00');

  const savingsZeroHtml = renderToStaticMarkup(
    <SavingsUI.SavingsChallengeContent
      loading={false}
      onRetry={() => {}}
      data={{
        activeMonthKey: '2027-02', localCutoffDay: '2027-02-20', recurringCutoffDay: '2027-02-20', otherMonth: null,
        currentMonthSavings: 0,
        dailyAverageExpense: 0,
        projectedMonthExpense: 0,
        projectedSavings: 0,
        savingsRate: 0,
        daysRemaining: 10,
        daysInMonth: 30,
        daysElapsed: 20,
        income: 0,
        totalExpenses: 0,
        todaySpending: 0,
        dailyTarget: 50,
        challengeTargets: [
          { id: 'c1', title: 'Desafio', description: 'Desc', current: 0, target: 100, progress: 0, unit: 'currency' },
        ],
      }}
    />,
  );
  expect(savingsZeroHtml).toContain('data-slot="progress"');
  expect(savingsZeroHtml).toContain('Nenhum gasto ainda');
  expect(hasProgressBar(savingsZeroHtml, '0', 'Uso da meta diária')).toBe(true);
});

test('Task 1.3: MonthlyBudgetTracker handleDelete trata resposta 503 não-JSON com fallback seguro sem releitura', async () => {
  const sampleBudget = {
    id: 'mb-1',
    categoryId: 'cat-food',
    categoryName: 'Alimentação',
    categoryColor: '#22c55e',
    categoryIcon: 'utensils',
    amount: 500,
    spent: 100,
    remaining: 400,
    percentage: 20,
    isOverBudget: false,
  };

  await exerciseWidget(
    () => MonthlyBudgetUI.MonthlyBudgetTracker({ showValues: true, refreshCounter: 0 }),
    async (url, init) => {
      if (!init?.method || init.method === 'GET') {
        if (url.startsWith('/api/monthly-budgets')) return Response.json({ budgets: [sampleBudget] });
        if (url === '/api/categories') return Response.json([{ id: 'cat-food', name: 'Alimentação', color: '#22c55e', icon: 'utensils', type: 'EXPENSE' }]);
        return Response.json([]);
      }
      return new Response('não JSON', { status: 503 });
    },
    async (render, requests, feedback) => {
      const initialGets = requests.filter(([m, u]) => m === 'GET' && u.startsWith('/api/monthly-budgets')).length;
      findElement(render(), (e) => e.props.onDelete && e.props.budget?.id === 'mb-1')!.props.onDelete();

      const deleteDialog = findElement(render(), (e) => e.type === AlertDialog)!;
      expect(deleteDialog.props.open).toBe(true);

      await findElement(render(), (e) => e.type === AlertDialogAction)!.props.onClick({ preventDefault() {} });
      await settle();

      const afterFailDialog = findElement(render(), (e) => e.type === AlertDialog)!;
      expect(afterFailDialog.props.open).toBe(true);
      expect(feedback).toEqual([{ kind: 'error', message: 'Erro ao excluir' }]);
      expect(requests.filter(([m]) => m === 'DELETE')).toHaveLength(1);
      expect(requests.filter(([m, u]) => m === 'GET' && u.startsWith('/api/monthly-budgets')).length).toBe(initialGets);
    },
  );
});

const monthlyLimit = { id: 'limite/1', categoryId: 'cat-casa', categoryName: 'Aluguel R$ 1.234,56',
  categoryColor: '', categoryIcon: '', amount: 1234.56, spent: 100, remaining: 1134.56, percentage: 8, isOverBudget: false };

function monthlyFocusHost() {
  const body = { name: 'body' };
  const doc = { body, activeElement: body, querySelector: () => null };
  const control = (name: string) => ({ name, isConnected: false, disabled: false, ownerDocument: doc,
    focus() { if (this.isConnected && !this.disabled) doc.activeElement = this; } });
  const create = control('Novo limite');
  const origin = control('Excluir da linha');
  const section = control('Orçamento mensal');
  const confirm = control('Excluir da confirmação');
  const pending = control('Anúncio interno');
  const other = control('Outra escolha');
  other.isConnected = true;
  let pendingRef: ((node: typeof pending | null) => void) | undefined;

  function bind(node: typeof create, element?: ViewElement) {
    node.isConnected = !!element;
    node.disabled = !!element?.props.disabled;
    if ((!node.isConnected || node.disabled) && doc.activeElement === node) doc.activeElement = body;
    const ref = element?.props.ref;
    if (ref && typeof ref !== 'function') ref.current = node;
  }

  function commit(tree: ReactNode) {
    bind(section, findElement(tree, e => e.type === 'section'));
    bind(create, findElement(tree, e => e.type === Button && React.Children.toArray(e.props.children).includes('Novo limite')));
    bind(origin, findElement(tree, e => e.type === MonthlyBudgetUI.BudgetRow));
    const dialog = findElement(tree, e => e.type === AlertDialog && e.props.open);
    bind(confirm, findElement(dialog, e => e.type === AlertDialogAction));
    const announcement = findElement(dialog, e => e.props.role === 'status' && typeof e.props.tabIndex === 'number');
    bind(pending, announcement);
    if (pendingRef !== announcement?.props.ref) {
      pendingRef?.(null);
      pendingRef = announcement?.props.ref;
      pendingRef?.(pending);
    }
  }

  const dialog = (tree: ReactNode) => findElement(tree, e => e.type === AlertDialog)!;
  const content = (tree: ReactNode) => findElement(dialog(tree), e => e.type === AlertDialogContent)!;
  const remove = (render: () => ReactNode) => {
    origin.focus();
    findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)!.props.onDelete(origin);
    const tree = render();
    expect(dialog(tree).props.open).toBe(true);
    return tree;
  };
  const submit = (tree: ReactNode) => {
    confirm.focus();
    findElement(dialog(tree), e => e.type === AlertDialogAction)!.props.onClick(new Event('click', { cancelable: true }));
  };
  const restore = (tree: ReactNode) => content(tree).props.onCloseAutoFocus(new Event('close', { cancelable: true }));
  return { doc, create, origin, confirm, pending, other, commit, dialog, remove, submit, restore };
}

test('1.6 AC-BUDGET-RETURN: o anúncio focável da confirmação recebe o foco durante DELETE retido', async () => {
  const host = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => init?.method === 'DELETE'
    ? write.promise : Response.json(url === '/api/categories' ? [] : { budgets: [monthlyLimit] }), async (render, requests) => {
    const opened = host.remove(render);
    host.submit(opened);
    const blocked = render();
    expect(host.confirm.disabled).toBe(true);
    expect(findElement(blocked, e => e.type === AlertDialogCancel)?.props.disabled).toBe(true);
    expect(host.doc.activeElement).toBe(host.pending);
    expect(host.pending.isConnected).toBe(true);
    const announcement = findElement(host.dialog(blocked), e => e.props.role === 'status' && e.props.tabIndex === 0)!;
    expect(renderWithIntl(announcement, 'pt')).toContain('Registrando…');
    host.dialog(blocked).props.onOpenChange(false); // Escape entregue pelo Radix.
    host.submit(opened); // Mesmo acionador, callback anterior ao bloqueio do DOM.
    expect(host.dialog(render()).props.open).toBe(true);
    expect(host.doc.activeElement).toBe(host.pending);
    write.resolve(new Response(null, { status: 422 }));
    await settle();
    expect(host.dialog(render()).props.open).toBe(true);
    expect(host.confirm.disabled).toBe(false);
    expect(requests.filter(([method]) => method !== 'GET').map(([method, url]) => [method, url])).toEqual([
      ['DELETE', '/api/monthly-budgets?id=limite%2F1'],
    ]);
  }, host.commit);
});

test.each(['imediato', 'retido', 'outra escolha no fechamento', 'outra escolha após fechar', 'erro'] as const)(
  '1.6 AC-BUDGET-RETURN: Novo limite continua conectado e preserva a escolha com GET %s', async mode => {
    const host = monthlyFocusHost();
    const read = Promise.withResolvers<Response>();
    let reads = 0;
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      if (url === '/api/categories') return Response.json([]);
      if (++reads === 1) return Response.json({ budgets: [monthlyLimit] });
      return reads === 2 && mode !== 'imediato' ? read.promise : Response.json({ budgets: [] });
    }, async (render, requests) => {
      const opened = host.remove(render);
      host.submit(opened);
      await settle();
      const closed = render();
      expect(host.dialog(closed).props.open).toBe(false);
      const create = () => findElement(render(), e => e.type === Button && React.Children.toArray(e.props.children).includes('Novo limite'))!;
      const assertBlocked = () => {
        const button = create();
        expect(button.props['aria-disabled']).toBe(true);
        for (const detail of [0, 0, 1]) {
          // Enter e Espaço nativos culminam em click com detail=0; ponteiro usa detail=1.
          button.props.onClick({ detail, currentTarget: host.create, preventDefault() {} });
        }
        expect(findElement(render(), e => e.type === MonthlyBudgetEditor)?.props.open).toBe(false);
      };
      expect(host.create.isConnected).toBe(true);
      expect(host.create.disabled).toBe(false);
      if (mode === 'outra escolha no fechamento') host.other.focus();
      host.restore(opened);
      expect(host.doc.activeElement).toBe(mode === 'outra escolha no fechamento' ? host.other : host.create);
      if (mode !== 'imediato') assertBlocked();
      if (mode === 'outra escolha após fechar') host.other.focus();
      read.resolve(mode === 'erro' ? new Response('corpo privado', { status: 503 }) : Response.json({ budgets: [] }));
      await settle();
      if (mode === 'erro') {
        expect(host.doc.activeElement).toBe(host.create);
        assertBlocked();
        const tree = render();
        const html = renderWithIntl(<>{tree}</>, 'pt');
        expect(html).toContain('Atualizar lista');
        expect(html).not.toMatch(/Nenhum orçamento definido|Defina limites de gastos|corpo privado/);
        await findElement(tree, e => e.type === QuietFeedback && e.props.status === 'readback')!.props.onReadback();
        expect(reads).toBe(3);
      }
      expect(create().props['aria-disabled']).not.toBe(true);
      expect(host.create.isConnected).toBe(true);
      expect(host.doc.activeElement).toBe(mode.startsWith('outra escolha') ? host.other : host.create);
      expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)).toBeUndefined();
      expect(requests.filter(([method]) => method !== 'GET')).toHaveLength(1);
    }, host.commit);
  },
);

test('1.6 AC-BUDGET-RETURN: Cancelar retorna à linha, sem gravação; callback antigo respeita outra abertura', async () => {
  const host = monthlyFocusHost();
  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async url => Response.json(url === '/api/categories' ? [] : { budgets: [monthlyLimit] }), async (render, requests) => {
    const opened = host.remove(render);
    host.dialog(opened).props.onOpenChange(false);
    render();
    host.doc.activeElement = host.doc.body;
    host.restore(opened);
    expect(host.doc.activeElement).toBe(host.origin);
    const old = host.remove(render);
    host.dialog(old).props.onOpenChange(false);
    render();
    host.remove(render);
    host.other.focus();
    host.restore(old);
    expect(host.doc.activeElement).toBe(host.other);
    expect(host.dialog(render()).props.open).toBe(true);
    expect(requests.filter(([method]) => method !== 'GET')).toHaveLength(0);
  }, host.commit);
});

test('1.6 AC-BUDGET-RETURN: ocultar durante o DELETE não restaura a confirmação nem transfere o foco', async () => {
  const host = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  const before = useAppStore.getState();
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker({ showValues: useAppStore.getState().showValues }), async (url, init) => {
      if (init?.method === 'DELETE') return write.promise;
      return Response.json(url === '/api/categories' ? [] : { budgets: [monthlyLimit] });
    }, async (render, requests) => {
      const opened = host.remove(render);
      host.submit(opened);
      useAppStore.getState().setShowValues(false);
      const masked = render();
      expect(host.dialog(masked).props.open).toBe(false);
      expect(renderWithIntl(<>{masked}</>, 'pt')).not.toMatch(/1\.234,56|Aluguel R\$ 1/);
      host.other.focus();
      host.restore(opened);
      expect(host.doc.activeElement).toBe(host.other);
      useAppStore.getState().setShowValues(true);
      expect(host.dialog(render()).props.open).toBe(false);
      write.resolve(new Response('resposta privada', { status: 503 }));
      await settle();
      const afterUncertain = render();
      expect(host.dialog(afterUncertain).props.open).toBe(false);
      expect(host.doc.activeElement).toBe(host.other);
      const recovery = findElement(afterUncertain, e => e.type === QuietFeedback && e.props.status === 'uncertain')!;
      expect(renderWithIntl(<>{afterUncertain}</>, 'pt')).toContain('Conferir registro');
      expect(requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method]) => method)).toEqual(['GET', 'DELETE']);
      await recovery.props.onReadback();
      expect(host.doc.activeElement).toBe(host.other);
      expect(requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method]) => method)).toEqual(['GET', 'DELETE', 'GET']);
    }, host.commit);
  } finally {
    useAppStore.setState(before, true);
  }
});

test('1.6 AC-BUDGET-RETURN: confirmação tardia do mês anterior não toma foco nem substitui o orçamento atual', async () => {
  const host = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  const february = { ...monthlyLimit, id: 'limite-2', categoryName: 'Fevereiro' };
  setSystemTime(new Date('2026-01-15T12:00:00Z'));
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
      if (init?.method === 'DELETE') return write.promise;
      if (url === '/api/categories') return Response.json([]);
      return Response.json({ budgets: url.includes('month=2&') ? [february] : [monthlyLimit] });
    }, async (render, requests) => {
      const opened = host.remove(render);
      host.submit(opened);
      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      expect(host.dialog(render()).props.open).toBe(false);
      write.resolve(new Response(null, { status: 204 }));
      await settle();
      host.restore(opened);
      expect(host.doc.activeElement).toBe(host.doc.body);
      expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)?.props.budget.id).toBe('limite-2');
      expect(renderWithIntl(<>{render()}</>, 'pt')).not.toContain('Limite não encontrado na consulta.');
      expect(requests.filter(([method]) => method !== 'GET')).toHaveLength(1);
    }, host.commit);
  } finally {
    setSystemTime();
  }
});

test.each([
  { scenario: 'GET de janeiro bem-sucedido, fevereiro indisponível', outcome: 'saved', februaryFailed: true },
  { scenario: 'GET de janeiro frustrado, fevereiro vazio válido', outcome: 'readback', februaryFailed: false },
  { scenario: 'DELETE de janeiro inconclusivo, fevereiro vazio válido', outcome: 'uncertain', februaryFailed: false },
  { scenario: 'troca durante GET de janeiro retido, fevereiro vazio válido', outcome: 'held', februaryFailed: false },
] as const)('1.6 r1 AC-BUDGET-RETURN: $scenario', async ({ outcome, februaryFailed }) => {
  const host = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  const heldJanuary = Promise.withResolvers<Response>();
  const january = '/api/monthly-budgets?month=1&year=2026';
  const february = '/api/monthly-budgets?month=2&year=2026';
  const januaryDate = new Date('2026-01-15T12:00:00Z');
  let januaryReads = 0;
  let recoveryReady = false;
  setSystemTime(januaryDate);
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
      if (init?.method === 'DELETE') return write.promise;
      if (url === '/api/categories') return Response.json([]);
      if (url === february) return februaryFailed ? new Response(null, { status: 503 }) : Response.json({ budgets: [] });
      if (url !== january) throw new Error(`Consulta fora da fixture: ${url}`);
      if (++januaryReads === 1) return Response.json({ budgets: [monthlyLimit] });
      if (outcome === 'held' && januaryReads === 2) return heldJanuary.promise; // Transporte ignora cancelamento.
      if ((outcome === 'held' || outcome === 'readback') && !recoveryReady) return new Response(null, { status: 503 });
      return Response.json({ budgets: [] });
    }, async (render, requests) => {
      const calls = () => requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method, url]) => [method, url]);
      const html = () => renderWithIntl(<>{render()}</>, 'pt');
      const create = () => findElement(render(), e => e.type === Button && React.Children.toArray(e.props.children).includes('Novo limite'))!;
      const editor = () => findElement(render(), e => e.type === MonthlyBudgetEditor)!;
      const opened = host.remove(render);
      host.submit(opened);
      const deletion = ['DELETE', '/api/monthly-budgets?id=limite%2F1'];
      if (outcome === 'held') {
        write.resolve(new Response(null, { status: 204 }));
        await settle();
        expect(html()).toContain('Gravado. Atualizando a lista…');
        expect(calls()).toEqual([['GET', january], deletion, ['GET', january]]);
      }

      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      expect(host.dialog(render()).props.open).toBe(false);
      host.other.focus();
      host.restore(opened);
      expect(host.doc.activeElement).toBe(host.other);

      if (outcome === 'held') heldJanuary.resolve(Response.json({ budgets: [] }));
      else write.resolve(new Response(null, { status: outcome === 'uncertain' ? 503 : 204 }));
      await settle();
      const current = html();
      expect(current).not.toMatch(/Gravado\.|Lista atualizada|Atualizar lista|Conferir registro|Registrando…|Aluguel|1\.234,56/);
      if (februaryFailed) {
        expect(current).toContain('Não foi possível carregar o orçamento.');
        expect(current).not.toContain('Nenhum orçamento definido.');
        expect(current).toContain('Tentar novamente');
      } else {
        expect(current).toContain('Nenhum orçamento definido.');
        expect(current).not.toContain('Não foi possível carregar o orçamento.');
      }
      expect(host.doc.activeElement).toBe(host.other);
      expect(host.create.disabled).toBe(false);
      expect(create().props['aria-disabled']).not.toBe(true);
      create().props.onClick({ currentTarget: host.create });
      expect(editor().props.open).toBe(true);
      expect(editor().props.form.month).toBe('2');
      editor().props.onOpenChange(false);

      const februaryCalls = outcome === 'held' ? [['GET', january], deletion, ['GET', january], ['GET', february]]
        : [['GET', january], deletion, ['GET', february], ...(outcome === 'uncertain' ? [] : [['GET', january]])];
      expect(calls()).toEqual(februaryCalls);
      setSystemTime(januaryDate);
      render(); await settle();
      expect(calls()).toEqual([...februaryCalls, ['GET', january]]);
      if (outcome === 'saved') {
        expect(html()).toContain('Nenhum orçamento definido.');
      } else {
        const expected = outcome === 'uncertain' ? 'uncertain' : 'readback';
        expect(html()).toContain(outcome === 'uncertain' ? 'Conferir registro' : 'Atualizar lista');
        expect(html()).not.toMatch(/Nenhum orçamento definido|Defina limites de gastos/);
        create().props.onClick({ currentTarget: host.create });
        expect(editor().props.open).toBe(false);
        findElement(render(), e => e.type === AlertDialogAction)!.props.onClick(new Event('click', { cancelable: true }));
        recoveryReady = true;
        const feedback = findElement(render(), e => e.type === QuietFeedback && e.props.status === expected)!;
        await feedback.props.onReadback();
        expect(calls()).toEqual([...februaryCalls, ['GET', january], ['GET', january]]);
        expect(html()).toContain('Nenhum orçamento definido.');
        expect(html()).not.toMatch(/Atualizar lista|Conferir registro/);
      }
      expect(calls().filter(([method]) => method !== 'GET')).toEqual([deletion]);
      expect(host.doc.activeElement).toBe(host.other);
    }, host.commit);
  } finally {
    setSystemTime();
  }
});

test('1.6 r1 AC-BUDGET-RETURN: uma exclusão de fevereiro não descarta a conferência de janeiro', async () => {
  const host = monthlyFocusHost();
  const january = '/api/monthly-budgets?month=1&year=2026';
  const february = '/api/monthly-budgets?month=2&year=2026';
  const januaryDate = new Date('2026-01-15T12:00:00Z');
  const februaryLimit = { ...monthlyLimit, id: 'limite-2', categoryName: 'Fevereiro' };
  setSystemTime(januaryDate);
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 503 });
      if (url === '/api/categories') return Response.json([]);
      return Response.json({ budgets: [url === january ? monthlyLimit : februaryLimit] });
    }, async (render, requests) => {
      host.submit(host.remove(render));
      await settle();
      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)?.props.disabled).toBe(false);
      const februaryDialog = host.remove(render);
      host.submit(februaryDialog);
      await settle();
      host.dialog(render()).props.onOpenChange(false);

      setSystemTime(januaryDate);
      render(); await settle();
      expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)?.props.disabled).toBe(true);
      await findElement(render(), e => e.type === QuietFeedback && e.props.status === 'uncertain')!.props.onReadback();
      expect(findElement(render(), e => e.type === QuietFeedback && e.props.status === 'checked')).toBeDefined();

      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)?.props.disabled).toBe(true);
      await findElement(render(), e => e.type === QuietFeedback && e.props.status === 'uncertain')!.props.onReadback();
      expect(requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method, url]) => [method, url])).toEqual([
        ['GET', january], ['DELETE', '/api/monthly-budgets?id=limite%2F1'],
        ['GET', february], ['DELETE', '/api/monthly-budgets?id=limite-2'],
        ['GET', january], ['GET', january], ['GET', february], ['GET', february],
      ]);
    }, host.commit);
  } finally {
    setSystemTime();
  }
});

test('1.6 r1 AC-BUDGET-RETURN: o editor de fevereiro não grava no mês ainda bloqueado de janeiro', async () => {
  const host = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  setSystemTime(new Date('2026-01-15T12:00:00Z'));
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
      if (init?.method === 'DELETE') return write.promise;
      if (init?.method === 'POST') return new Response(null, { status: 422 });
      if (url === '/api/categories') return Response.json([{ id: 'cat-casa', name: 'Aluguel', color: '', icon: '', type: 'EXPENSE' }]);
      return Response.json({ budgets: url.includes('month=1&') ? [monthlyLimit] : [] });
    }, async (render, requests) => {
      host.submit(host.remove(render));
      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      findElement(render(), e => e.type === MonthlyBudgetUI.BudgetHeader)!.props.openCreateDialog(host.create);
      const editor = () => findElement(render(), e => e.type === MonthlyBudgetEditor)!.props;
      expect(editor().open).toBe(true);
      editor().onFieldChange('categoryId', 'cat-casa');
      editor().onFieldChange('amount', '200');
      editor().onFieldChange('month', '1');
      await editor().onSubmit();
      expect(requests.filter(([method]) => method !== 'GET').map(([method]) => method)).toEqual(['DELETE']);
      expect(editor().open).toBe(true);
      host.other.focus();
      write.resolve(new Response(null, { status: 503 }));
      await settle();
      expect(editor().open).toBe(true);
      expect(editor().status).toBe('idle');
      expect(editor().form.amount).toBe('200');
      expect(host.doc.activeElement).toBe(host.other);
      editor().onFieldChange('month', '2');
      await editor().onSubmit();
      expect(requests.filter(([method]) => method !== 'GET').map(([method]) => method)).toEqual(['DELETE', 'POST']);
      expect(JSON.parse(String(requests.find(([method]) => method === 'POST')?.[2]))).toEqual({ categoryId: 'cat-casa', amount: 200, month: 2, year: 2026 });
    }, host.commit);
  } finally {
    setSystemTime();
  }
});

test('1.6 AC-BUDGET-RETURN: concluir DELETE depois de desmontar não consulta nem interfere na nova visita', async () => {
  const first = monthlyFocusHost();
  const next = monthlyFocusHost();
  const write = Promise.withResolvers<Response>();
  const reads = (url: string) => Response.json(url === '/api/categories' ? [] : { budgets: [monthlyLimit] });
  let previousDialog: ReactNode;
  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => init?.method === 'DELETE' ? write.promise : reads(url), async render => {
    previousDialog = first.remove(render);
    first.submit(previousDialog);
    render();
    first.commit(null); // Desmontagem do host e do portal da primeira visita.
  }, first.commit);

  await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async url => reads(url), async (render, requests) => {
    next.remove(render);
    next.confirm.focus();
    write.resolve(new Response(null, { status: 204 }));
    await settle();
    first.restore(previousDialog);
    expect(first.doc.activeElement).toBe(first.doc.body);
    expect(next.doc.activeElement).toBe(next.confirm);
    expect(next.dialog(render()).props.open).toBe(true);
    expect(requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method]) => method)).toEqual(['GET']);
  }, next.commit);
});

const destinationLabels = {
  pt: { create: 'Criar', cancel: 'Cancelar', uncertain: 'A exclusão de Janeiro de 2026 ainda não foi confirmada.', readback: 'A exclusão de Janeiro de 2026 foi confirmada, mas não foi possível atualizar a lista.', check: 'Conferir registro', refresh: 'Atualizar lista' },
  es: { create: 'Crear', cancel: 'Cancelar', uncertain: 'La eliminación de Enero de 2026 aún no se ha confirmado.', readback: 'La eliminación de Enero de 2026 se confirmó, pero no se pudo actualizar la lista.', check: 'Comprobar registro', refresh: 'Actualizar lista' },
  en: { create: 'Create', cancel: 'Cancel', uncertain: 'The deletion for January 2026 has not been confirmed.', readback: 'The deletion for January 2026 was confirmed, but the list could not be refreshed.', check: 'Check record', refresh: 'Refresh list' },
} as const;

function budgetCreateUi(render: () => ReactNode, locale: CanonicalLocale = 'pt') {
  const editor = () => (findElement(render(), e => e.type === MonthlyBudgetEditor) as ReactElement<React.ComponentProps<typeof MonthlyBudgetEditor>>).props;
  const shell = () => {
    const props = editor();
    return withPtIntlDispatcher(() => MonthlyBudgetEditor(props), locale);
  };
  const select = (field: 'category' | 'month' | 'year') => findElement(shell().props.children, e => e.type === Select &&
    !!findElement(e.props.children, node => node.type === SelectTrigger && node.props.id.endsWith(`-${field}`)))!;
  const entry = (name: string) => findElement(shell().props.footer, e => e.type === Button && e.props.children === name)!;
  const feedback = (name: string) => findElement(shell().props.children, e => e.type === Button && React.Children.toArray(e.props.children).includes(name));
  const text = () => renderWithIntl(<>{shell().props.children}</>, locale);
  return { editor, shell, select, entry, feedback, text };
}

const january26 = '/api/monthly-budgets?month=1&year=2026';
const january25 = '/api/monthly-budgets?month=1&year=2025';
const february26 = '/api/monthly-budgets?month=2&year=2026';
const budgetDeleteCall = ['DELETE', '/api/monthly-budgets?id=limite%2F1'];
const fixtureCategory = { id: 'cat-casa', name: 'Moradia', type: 'EXPENSE', color: '', icon: '' };
const februaryFixture = { ...monthlyLimit, id: 'limite-fev', categoryName: 'Só fevereiro' };
const budgetCalls = (requests: [string, string, BodyInit | null | undefined][]) =>
  requests.filter(([, url]) => url.startsWith('/api/monthly-budgets')).map(([method, url]) => [method, url]);

for (const mode of ['uncertain', 'readback'] as const) {
  test.each(CANONICAL_LOCALES.map(locale => [locale] as const))(`1.6 r2 AC-BUDGET-DESTINATION: recupera ${mode} pelo mês e ano no editor (%s)`, async locale => {
    const host = monthlyFocusHost();
    const write = Promise.withResolvers<Response>();
    const labels = destinationLabels[locale];
    let januaryReads = 0;
    setSystemTime(new Date('2026-01-15T12:00:00Z'));
    try {
      await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker(), async (url, init) => {
        if (init?.method === 'DELETE') return write.promise;
        if (url === '/api/categories') return Response.json([fixtureCategory]);
        if (url === february26) return Response.json({ budgets: [februaryFixture] });
        if (url !== january26) throw new Error(`Consulta não esperada: ${url}`);
        if (++januaryReads === 1) return Response.json({ budgets: [monthlyLimit] });
        return januaryReads <= (mode === 'readback' ? 3 : 2)
          ? new Response('corpo privado', { status: 503 }) : Response.json({ budgets: [] });
      }, async (render, requests) => {
        host.submit(host.remove(render));
        setSystemTime(new Date('2026-02-15T12:00:00Z'));
        render(); await settle();
        write.resolve(new Response(null, { status: mode === 'uncertain' ? 503 : 204 }));
        await settle();
        findElement(render(), e => e.type === MonthlyBudgetUI.BudgetHeader)!.props.openCreateDialog(host.create);
        const ui = budgetCreateUi(render, locale);
        expect(ui.editor().open).toBe(true);
        ui.select('category').props.onValueChange('cat-casa');
        findElement(ui.shell().props.children, e => typeof e.props.id === 'string' && e.props.id.endsWith('-amount'))!
          .props.onChange({ target: { value: '200' } });
        ui.select('month').props.onValueChange('1');
        const before = [['GET', january26], budgetDeleteCall, ['GET', february26], ...(mode === 'readback' ? [['GET', january26]] : [])];
        expect(budgetCalls(requests)).toEqual(before);
        await ui.entry(labels.create).props.onClick(); // Exercita a guarda mesmo chamando o callback do botão desabilitado.
        expect(budgetCalls(requests)).toEqual(before);
        expect(ui.entry(labels.create).props.disabled).toBe(true);
        expect(ui.text()).toContain(labels[mode]);
        expect(ui.entry(labels.cancel).props.disabled).toBe(false);
        expect(ui.select('month').props.disabled).toBe(false);
        expect(ui.select('year').props.disabled).toBe(false);
        const recover = mode === 'uncertain' ? labels.check : labels.refresh;
        expect(ui.feedback(mode === 'uncertain' ? labels.refresh : labels.check)).toBeUndefined();
        ui.select('year').props.onValueChange('2025');
        expect(ui.entry(labels.create).props.disabled).toBe(false);
        expect(ui.feedback(recover)).toBeUndefined();
        ui.select('year').props.onValueChange('2026');
        const controls = ui.shell().props.children;
        findElement(controls, e => e.type === SelectTrigger && e.props.id.endsWith('-month'))!.props.ref.current = host.other;
        const recoveryButton = findElement(controls, e => e.type === Button && React.Children.toArray(e.props.children).includes(recover))!;
        host.create.focus();
        const retry = recoveryButton.props.onClick({ currentTarget: host.create });
        expect(host.doc.activeElement).toBe(host.other); // O mês permanece focável enquanto o botão de recuperação sai.
        await retry;
        expect(budgetCalls(requests)).toEqual([...before, ['GET', january26]]);
        expect(ui.text()).toContain(labels[mode]);
        expect(ui.text()).not.toContain('corpo privado');
        expect(ui.entry(labels.create).props.disabled).toBe(true);
        await ui.feedback(recover)!.props.onClick({ currentTarget: host.create });
        expect(budgetCalls(requests)).toEqual([...before, ['GET', january26], ['GET', january26]]);
        expect(ui.entry(labels.create).props.disabled).toBe(false);
        expect(ui.feedback(recover)).toBeUndefined();
        expect(ui.editor().form).toEqual({ amount: '200', categoryId: 'cat-casa', month: '1', year: '2026' });
        expect(host.doc.activeElement).toBe(host.other);
        expect(findElement(render(), e => e.type === MonthlyBudgetUI.BudgetRow)?.props.budget.id).toBe(februaryFixture.id);
        expect(new Date().getMonth()).toBe(1);
      }, host.commit);
    } finally {
      setSystemTime();
    }
  });
}

test('1.6 r2 AC-BUDGET-DESTINATION-SCOPE: leitura retida não libera outro ano nem toma foco da nova abertura', async () => {
  const host = monthlyFocusHost();
  const oldRead = Promise.withResolvers<Response>();
  const actualWrite = Promise.withResolvers<Response>();
  const previousStore = useAppStore.getState();
  let januaryReads = 0;
  setSystemTime(new Date('2025-01-15T12:00:00Z'));
  try {
    await exerciseWidget(() => MonthlyBudgetUI.MonthlyBudgetTracker({ showValues: useAppStore.getState().showValues }), async (url, init) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 503 });
      if (init?.method === 'POST') return actualWrite.promise;
      if (url === '/api/categories') return Response.json([fixtureCategory]);
      if (url === january26 && ++januaryReads === 2) return oldRead.promise;
      if (url === january25) return Response.json({ budgets: [{ ...monthlyLimit, id: 'limite-25' }] });
      return Response.json({ budgets: url === february26 ? [februaryFixture] : [monthlyLimit] });
    }, async (render, requests) => {
      host.submit(host.remove(render));
      await settle();
      setSystemTime(new Date('2026-01-15T12:00:00Z'));
      render(); await settle();
      host.submit(host.remove(render));
      await settle();
      setSystemTime(new Date('2026-02-15T12:00:00Z'));
      render(); await settle();
      const begin = () => findElement(render(), e => e.type === MonthlyBudgetUI.BudgetHeader)!.props.openCreateDialog(host.create);
      const ui = budgetCreateUi(render);
      begin();
      ui.select('month').props.onValueChange('1');
      expect(ui.text()).toContain(destinationLabels.pt.uncertain);
      const oldControls = ui.shell().props.children;
      findElement(oldControls, e => e.type === SelectTrigger && e.props.id.endsWith('-month'))!.props.ref.current = host.other;
      const stale = findElement(oldControls, e => e.type === Button && e.props.children === 'Conferir registro')!.props.onClick;
      const read = stale({ currentTarget: host.create });
      expect(ui.text()).toMatch(/Conferindo a exclusão.*2026/);
      expect(ui.entry('Cancelar').props.disabled).toBe(false);
      ui.select('year').props.onValueChange('2025');
      ui.select('category').props.onValueChange('cat-casa');
      findElement(ui.shell().props.children, e => typeof e.props.id === 'string' && e.props.id.endsWith('-amount'))!
        .props.onChange({ target: { value: '719,35' } });
      expect(ui.text()).toMatch(/exclusão de Janeiro de 2025/);
      expect(ui.entry('Criar').props.disabled).toBe(true);
      useAppStore.getState().setShowValues(false);
      expect(ui.editor().open).toBe(false);
      expect(ui.editor().form.amount).toBe('');
      expect(ui.text()).not.toMatch(/719,35|exclusão de Janeiro/);
      expect(renderWithIntl(<>{render()}</>, 'pt')).not.toMatch(/719,35|1\.234,56|exclusão de Janeiro/);
      useAppStore.getState().setShowValues(true);
      expect(ui.editor().form.amount).toBe('719,35');
      ui.entry('Cancelar').props.onClick();
      expect(ui.editor().open).toBe(false);
      begin();
      ui.select('month').props.onValueChange('1');
      ui.select('year').props.onValueChange('2025');
      host.other.focus();
      oldRead.resolve(new Response(null, { status: 503 }));
      await read;
      expect(host.doc.activeElement).toBe(host.other);
      host.create.focus();
      await stale({ currentTarget: host.create });
      expect(host.doc.activeElement).toBe(host.create);
      expect(ui.editor().open).toBe(true);
      expect(ui.editor().form).toEqual({ categoryId: '', amount: '', month: '1', year: '2025' });
      expect(ui.text()).toMatch(/exclusão de Janeiro de 2025/);
      expect(ui.feedback('Conferir registro')).toBeDefined();
      const reads = [['GET', january25], ['DELETE', '/api/monthly-budgets?id=limite-25'], ['GET', january26], budgetDeleteCall, ['GET', february26], ['GET', january26]];
      expect(budgetCalls(requests)).toEqual(reads);

      ui.select('month').props.onValueChange('2');
      ui.select('year').props.onValueChange('2026');
      ui.select('category').props.onValueChange('cat-casa');
      findElement(ui.shell().props.children, e => typeof e.props.id === 'string' && e.props.id.endsWith('-amount'))!
        .props.onChange({ target: { value: '200' } });
      expect(ui.entry('Criar').props.disabled).toBe(false);
      const sent = ui.entry('Criar').props.onClick();
      expect(ui.select('month').props.disabled).toBe(true);
      expect(ui.select('year').props.disabled).toBe(true);
      expect(ui.entry('Cancelar').props.disabled).toBe(true);
      ui.entry('Cancelar').props.onClick();
      expect(ui.editor().open).toBe(true);
      expect(budgetCalls(requests)).toEqual([...reads, ['POST', '/api/monthly-budgets']]);
      actualWrite.resolve(new Response(null, { status: 422 }));
      await sent;
      expect(ui.editor().form.amount).toBe('200');
      expect(new Date().getMonth()).toBe(1);
    }, host.commit);
  } finally {
    setSystemTime();
    useAppStore.setState(previousStore, true);
  }
});

test('renderiza orçamento, metas e saúde financeira em pt, es e en sem chaves cruas', () => {
  const expected = {
    pt: { monthlyTitle: 'Orçamento mensal', goals: 'Metas de orçamento' },
    es: { monthlyTitle: 'Presupuesto mensual', goals: 'Metas de presupuesto' },
    en: { monthlyTitle: 'Monthly budget', goals: 'Budget goals' },
  } as const;

  for (const locale of CANONICAL_LOCALES) {
    const budgetHtml = renderWithIntl(<MonthlyBudgetUI.MonthlyBudgetTracker showValues refreshCounter={0} />, locale);
    expect(budgetHtml).toContain(expected[locale].monthlyTitle);
    expect(budgetHtml).not.toContain('MISSING_MESSAGE');

    const goalsHtml = renderWithIntl(
      <BudgetUI.BudgetGoalsContent
        goals={[]}
        loading={false}
        error={false}
        onRetry={() => {}}
        onCreate={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
        onToggle={() => {}}
      />,
      locale,
    );
    expect(goalsHtml).toContain(expected[locale].goals);
  }
});

test('desafios, metas, conquistas, saúde financeira e orçamento mascaram valores/percentuais com showValues=false', () => {
  const challengeRowHtml = renderToStaticMarkup(
    <SavingsUI.ChallengeRow
      showValues={false}
      challenge={{
        id: 'daily-spend',
        title: 'Meta R$500.00 / R$ 1.000,00 (0.0%)',
        description: 'Saldo atual R$0.00 de R$1,000.00 com 0.0% concluído',
        current: 20,
        target: 50,
        progress: 40,
        unit: 'currency',
      }}
    />,
  );
  const challengeVisible = challengeRowHtml.replace(/<[^>]+>/g, ' ');
  const challengeAriaLabels = [...challengeRowHtml.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]).join(' ');
  expect(challengeRowHtml).toContain('R$ ••••••');
  expect(challengeRowHtml).toContain('aria-valuetext="•••"');
  expect(challengeVisible).not.toMatch(/20|50|40|500|1\.000|1,000|0\.0|%/);
  expect(challengeAriaLabels).toContain('R$ ••••••');
  expect(challengeAriaLabels).not.toMatch(/\d|%/);

  const challengeVisibleHtml = renderToStaticMarkup(
    <SavingsUI.ChallengeRow
      showValues
      challenge={{
        id: 'daily-spend-visible',
        title: 'Meta R$500.00',
        description: 'Atual R$0.00 (0.0%) até R$1,000.00',
        current: 20,
        target: 50,
        progress: 40,
        unit: 'currency',
      }}
    />,
  );
  expect(challengeVisibleHtml).toContain('Meta R$500.00');
  expect(challengeVisibleHtml).toContain('Atual R$0.00 (0.0%) até R$1,000.00');

  const ChallengeContent = SavingsUI.SavingsChallengeContent;
  const challengeHtml = renderToStaticMarkup(
    <ChallengeContent
      loading={false}
      onRetry={() => {}}
      showValues={false}
      data={{
        activeMonthKey: '2027-02', localCutoffDay: '2027-02-20', recurringCutoffDay: '2027-02-20', otherMonth: null,
        currentMonthSavings: 1500, dailyAverageExpense: 45.5, projectedMonthExpense: 1365,
        projectedSavings: 1800, savingsRate: 33, daysRemaining: 10, daysInMonth: 30, daysElapsed: 20,
        income: 3000, totalExpenses: 910, todaySpending: 25, dailyTarget: 60, challengeTargets: [],
      }}
    />,
  );
  expect(challengeHtml).toContain('R$ ••••••');
  expect(challengeHtml).toContain('•••');
  expect(challengeHtml.replace(/<[^>]+>/g, ' ')).not.toMatch(/1\.500|45,50|1\.800|33|25|60/);

  const goalHtml = renderToStaticMarkup(
    <BudgetUI.BudgetGoalRow
      showValues={false}
      goal={{
        id: 'g1', name: 'Meta sintética', description: '', targetAmount: 500, currentAmount: 125,
        categoryId: null, category: null, startDate: '2026-01-01', endDate: null, isCompleted: false,
      }}
      onEdit={() => {}}
      onDelete={() => {}}
      onToggle={() => {}}
    />,
  );
  expect(goalHtml).toContain('R$ ••••••');
  expect(goalHtml).toContain('aria-valuetext="•••"');
  expect(goalHtml.replace(/<[^>]+>/g, ' ')).not.toMatch(/500|125|375|25%/);

  const goalsProgressHtml = renderToStaticMarkup(
    <GoalsUI.GoalsProgress
      showValues={false}
      summary={{ totalGoals: 2, completedGoals: 0, inProgressGoals: 2, totalTargetAmount: 250, totalCurrentAmount: 100, overallProgress: 40, estimatedCompletion: null }}
    />,
  );
  expect(goalsProgressHtml).toContain('R$ ••••••');
  expect(goalsProgressHtml).toContain('aria-valuetext="•••"');
  expect(goalsProgressHtml.replace(/<[^>]+>/g, ' ')).not.toMatch(/250|100|150|40%/);

  const achHtml = renderToStaticMarkup(
    <AchievementUI.AchievementRow
      showValues={false}
      achievement={{
        id: 'a',
        title: 'Reserva R$ 1.000,00 / R$500.00 (0.0%)',
        description: 'Acumulado R$0.00 de R$1,000.00 — 0.0% atingido',
        icon: 'Target',
        category: 'controle',
        unlocked: false,
        progress: 67,
        currentValue: 67,
        targetValue: 100,
        unlockedAt: null,
      }}
    />,
  );
  const achVisible = achHtml.replace(/<[^>]+>/g, ' ');
  const achAriaLabels = [...achHtml.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]).join(' ');
  expect(achHtml).toContain('aria-valuetext="•••"');
  expect(achHtml).toContain('R$ ••••••');
  expect(achVisible).not.toMatch(/67|100|500|1\.000|1,000|0\.0|%/);
  expect(achAriaLabels).toContain('R$ ••••••');
  expect(achAriaLabels).not.toMatch(/\d|%/);

  const achVisibleHtml = renderToStaticMarkup(
    <AchievementUI.AchievementRow
      showValues
      achievement={{
        id: 'a-visible',
        title: 'Reserva R$ 1.000,00',
        description: 'Atual R$0.00 de R$500.00 (0.0%) / R$1,000.00',
        icon: 'Target',
        category: 'controle',
        unlocked: false,
        progress: 67,
        currentValue: 67,
        targetValue: 100,
        unlockedAt: null,
      }}
    />,
  );
  expect(achVisibleHtml).toContain('Reserva R$ 1.000,00');
  expect(achVisibleHtml).toContain('Atual R$0.00 de R$500.00 (0.0%) / R$1,000.00');

  const healthHtml = renderToStaticMarkup(
    <HealthUI.HealthBreakdown
      showValues={false}
      data={{
        totalBalance: 2000, totalCardBalance: 500, totalCardLimit: 2500,
        monthIncome: 3000, monthExpense: 1800,
        recentTransactions: [], recentPurchases: [], expenseByCategory: [], monthlyTrend: [], accountBalances: [],
      }}
    />,
  );
  expect(healthHtml).toContain('R$ ••••••');
  expect(healthHtml).toContain('aria-valuetext="•••"');
  expect(healthHtml.replace(/<[^>]+>/g, ' ')).not.toMatch(/2\.000|3\.000|1\.800|1\.200/);

  const monthlyBudgetMasked = renderToStaticMarkup(<MonthlyBudgetUI.MonthlyBudgetTracker showValues={false} refreshCounter={0} />);
  expect(monthlyBudgetMasked).not.toContain('MISSING_MESSAGE');
});

test('widgets de metas e saúde financeira refazem fetch ao trocar locale sem adicionar ?locale=', async () => {
  const internals = (React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const previous = internals.H;
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  let activeLocale: CanonicalLocale = 'pt';
  const states: unknown[] = [];
  const callbacks: Array<{ deps?: readonly unknown[]; fn: unknown }> = [];
  const effects: Array<{ deps?: readonly unknown[]; cleanup?: () => void }> = [];
  const sameDeps = (a?: readonly unknown[], b?: readonly unknown[]) =>
    Boolean(a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

  const renderHealth = () => {
    let s = 0, c = 0, e = 0;
    const pending: Array<{ idx: number; fn: () => void | (() => void); deps?: readonly unknown[] }> = [];
    internals.H = {
      useState(initial: unknown) {
        const i = s++;
        if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
        return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
      },
      useCallback: (fn: unknown, deps?: readonly unknown[]) => {
        const i = c++;
        if (!callbacks[i] || !sameDeps(callbacks[i].deps, deps)) callbacks[i] = { deps, fn };
        return callbacks[i].fn;
      },
      useMemo: (f: () => unknown) => f(),
      useContext: (ctx: React.Context<unknown>) => ptUseContext(ctx, activeLocale),
      useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
        const i = e++;
        if (!effects[i] || !sameDeps(effects[i].deps, deps)) pending.push({ idx: i, fn, deps });
      },
    };
    const tree = FinancialHealthScore({ showValues: true });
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
      return Response.json({
        totalBalance: 1000, totalCardBalance: 0, totalCardLimit: 0, monthIncome: 500, monthExpense: 200,
        recentTransactions: [], recentPurchases: [], expenseByCategory: [], monthlyTrend: [], accountBalances: [],
      });
    }) as typeof fetch;

    renderHealth();
    await settle();
    expect(requested).toEqual(['/api/dashboard']);

    activeLocale = 'es';
    renderHealth();
    await settle();
    expect(requested).toEqual(['/api/dashboard', '/api/dashboard']);
    expect(requested.every((url) => !url.includes('locale='))).toBe(true);
  } finally {
    effects.forEach((entry) => entry?.cleanup?.());
    internals.H = previous;
    globalThis.fetch = originalFetch;
  }
});

test('#8 e #13: BudgetGoalEditor e MonthlyBudgetEditor localizam closeLabel nos 3 idiomas e MonthlyBudgetTracker restaura foco no fechamento', async () => {
  const expectedClose = {
    pt: 'Fechar formulário',
    es: 'Cerrar formulario',
    en: 'Close form',
  } as const;

  for (const locale of CANONICAL_LOCALES) {
    const goalEl = withPtIntlDispatcher(
      () =>
        BudgetGoalEditor({
          mode: 'create',
          open: true,
          submitting: false,
          form: { name: '', description: '', targetAmount: '', currentAmount: '0', categoryId: '', endDate: '' },
          categories: [],
          onFieldChange: () => {},
          onOpenChange: () => {},
          onCloseAutoFocus: () => {},
          onSubmit: async () => {},
        }),
      locale,
    );
    expect(goalEl.props.closeLabel).toBe(expectedClose[locale]);

    const budgetEl = withPtIntlDispatcher(
      () =>
        MonthlyBudgetEditor({
          mode: 'create',
          open: true,
          submitting: false,
          fieldId: ':qa:',
          form: { categoryId: '', amount: '', month: '11', year: '2026' },
          categories: [],
          years: ['2026'],
          onFieldChange: () => {},
          onOpenChange: () => {},
          onSubmit: async () => {},
        }),
      locale,
    );
    expect(budgetEl.props.closeLabel).toBe(expectedClose[locale]);
  }

  let focusCalls: string[] = [];
  const createBtn = { isConnected: true, focus: () => focusCalls.push('create') } as unknown as HTMLButtonElement;
  const rowMenuBtn = { isConnected: true, focus: () => focusCalls.push('row') } as unknown as HTMLButtonElement;
  const disconnectedBtn = { isConnected: false, focus: () => focusCalls.push('disconnected') } as unknown as HTMLButtonElement;

  await exerciseWidget(
    () => MonthlyBudgetUI.MonthlyBudgetTracker({ showValues: true, refreshCounter: 0 }),
    async (url) => {
      if (String(url).startsWith('/api/monthly-budgets')) {
        return Response.json({
          budgets: [
            { id: 'mb-1', categoryId: 'cat-1', categoryName: 'Moradia', categoryColor: '#8b5cf6', categoryIcon: 'home', amount: 1000, spent: 200, remaining: 800, percentage: 20, isOverBudget: false },
          ],
        });
      }
      if (String(url).startsWith('/api/categories')) {
        return Response.json([{ id: 'cat-1', name: 'Moradia', color: '#8b5cf6', icon: 'home', type: 'EXPENSE' }]);
      }
      throw new Error(`Unexpected GET ${url}`);
    },
    async (render) => {
      await settle();
      const tree = render();
      const header = findElement(tree, (e) => e.type === MonthlyBudgetUI.BudgetHeader)!;
      const createRef = header.props.createButtonRef as { current: HTMLButtonElement | null };
      createRef.current = createBtn;

      // 1) Abrir pelo gatilho da linha -> restaura foco ao gatilho da linha conectado
      const row = findElement(tree, (e) => typeof e.type === 'function' && e.type.name === 'BudgetRow')!;
      row.props.onEdit(rowMenuBtn);
      const editorAfterRow = findElement(render(), (e) => e.type === MonthlyBudgetEditor)!;
      expect(typeof editorAfterRow.props.onCloseAutoFocus).toBe('function');
      const rowEvt = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      editorAfterRow.props.onCloseAutoFocus(rowEvt);
      expect(rowEvt.defaultPrevented).toBe(true);
      expect(focusCalls).toEqual(['row']);

      // 2) Se gatilho desconectado, faz fallback ao createButtonRef conectado
      focusCalls = [];
      row.props.onEdit(disconnectedBtn);
      const editorAfterDisconnect = findElement(render(), (e) => e.type === MonthlyBudgetEditor)!;
      const fallbackEvt = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      editorAfterDisconnect.props.onCloseAutoFocus(fallbackEvt);
      expect(fallbackEvt.defaultPrevented).toBe(true);
      expect(focusCalls).toEqual(['create']);
    },
  );
});
