import { runQuiet } from './quiet-qa-support.mjs';

function installFixture(
  Page,
  FinancialCalendar,
  CashFlowForecastContent,
  CashFlowForecastTooltip,
  ThemeProvider,
  AppIntlProvider,
  getMessagesForLocale,
  Toaster,
  Fragment,
  createElement,
  createRoot,
  useAppStore,
) {
  const { locale, theme } = window.quietCell;
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const day10 = `${ym}-10`;
  const day15 = `${ym}-15`;

  const accounts = [
    {
      id: 'acc-a',
      name: 'Conta Principal QA',
      type: 'BANK',
      balance: 9876.54,
      color: '#22c55e',
      icon: 'wallet',
      isActive: true,
      _count: { transactions: 1 },
    },
  ];

  const cards = [
    {
      id: 'card-a',
      name: 'Cartão A',
      type: 'CREDIT',
      brand: 'VISA',
      lastFourDigits: '4321',
      creditLimit: 5000,
      currentBalance: 320.24,
      closingDay: 5,
      dueDay: 15,
      color: '#8b5cf6',
      flag: 'QA',
    },
  ];

  const categories = [
    { id: 'cat-1', name: 'Alimentação', icon: 'utensils', type: 'EXPENSE', color: '#f97316', _count: { transactions: 1, purchases: 1 } },
  ];

  const investments = [
    {
      id: 'inv-a',
      name: 'Tesouro QA',
      type: 'TESOURO',
      description: 'Reserva sintética',
      investedAmount: 1000,
      currentBalance: 1120,
      yieldRate: 12,
      brokerage: 'Corretora QA',
      ticker: 'TD2029',
      accountId: 'acc-a',
      categoryId: 'cat-1',
      _count: { transactions: 1 },
    },
  ];

  const planSummary = {
    id: 'plan-a',
    description: 'Plano A',
    type: 'FINANCING',
    totalAmount: 1200,
    installmentCount: 4,
    monthlyValue: 300,
    paidInstallments: 0,
    interestRate: 0,
    startDate: '2026-01-10',
    status: 'ACTIVE',
    cardId: 'card-a',
    categoryId: 'cat-1',
    card: { id: 'card-a', name: 'Cartão A', lastFourDigits: '4321' },
    category: { id: 'cat-1', name: 'Alimentação', color: '#f97316' },
    isActive: true,
    metrics: { paidAmount: 0, remainingAmount: 1200, overdueCount: 0 },
    nextInstallment: { id: 'inst-1', installmentNumber: 1, dueDate: day10, amount: 300 },
    _count: { installments: 4 },
  };
  const planDetail = {
    ...planSummary,
    installments: [day10, day15, `${ym}-20`, `${ym}-25`].map((dueDate, i) => ({
      id: `inst-${i + 1}`, installmentPlanId: 'plan-a', number: i + 1, dueDate, paidDate: null, amount: 300, status: 'PENDING',
    })),
  };

  const dashboardData = {
    totalBalance: 9876.54,
    totalCardBalance: 320.24,
    totalCardLimit: 5000,
    monthIncome: 1100,
    monthExpense: 350,
    monthlyTrend: [{ month: 'nov. de 26', income: 1100, expense: 350 }],
    accountBalances: [{ accountId: 'acc-a', accountName: 'Conta Principal QA', accountColor: '#22c55e', balance: 9876.54 }],
    expenseByCategory: [{ categoryId: 'cat-1', categoryName: 'Alimentação', categoryColor: '#f97316', total: 350 }],
    recentTransactions: [{ id: 'tx-1', accountId: 'acc-a', type: 'INCOME', description: 'Entrada sintética QA', amount: 1100, date: `${ym}-12` }],
    recentPurchases: [{
      id: 'pur-1',
      merchant: 'Mercado QA',
      totalAmount: 123.45,
      date: '2026-11-13',
      items: [{ id: 'it-1', name: 'Item QA', quantity: 1, unitPrice: 123.45, totalPrice: 123.45 }],
    }],
  };

  const upcomingBillsData = {
    bills: [
      { id: 'card-card-a', recordId: 'card-a', type: 'card', title: 'Cartão A', amount: 320.24, dueDate: `${day15}T00:00:00.000Z`, daysUntilDue: 2, status: 'urgent', source: 'VISA ****4321' },
    ],
    summary: { thisWeek: { count: 1, amount: 320.24 }, thisMonth: { count: 1, amount: 320.24 }, totalAmount: 320.24 },
  };

  const monthlyBudgetsData = {
    budgets: [
      {
        id: 'mb-1',
        categoryId: 'cat-1',
        categoryName: 'Alimentação',
        categoryColor: '#f97316',
        categoryIcon: 'utensils',
        amount: 800,
        spent: 350,
        remaining: 450,
        percentage: 43.75,
        isOverBudget: false,
      },
    ],
  };

  const calendarData = {
    days: [
      {
        date: day10,
        dayOfWeek: 'ter',
        income: 500,
        expense: 120,
        events: [
          { id: 'ev-1', type: 'transaction', description: 'Freela QA', amount: 500, category: 'Renda', isRecurring: false },
        ],
      },
      {
        date: day15,
        dayOfWeek: 'dom',
        income: 0,
        expense: 300,
        events: [
          { id: 'ev-2', type: 'recurring', description: 'Energia QA', amount: -300, category: 'Moradia', isRecurring: true },
        ],
      },
    ],
    summary: {
      totalUpcoming: 80,
      totalBills: 2,
      totalIncome: 500,
      totalExpense: 420,
      upcomingBiggestExpense: { description: 'Energia QA', amount: 300, date: day15 },
      nextPaymentDate: day10,
    },
  };

  const forecastData = {
    forecastMonths: [
      { month: 'dezembro', projectedIncome: 4500, projectedExpense: 1800, projectedNet: 2700, confidence: 85 },
      { month: 'janeiro', projectedIncome: 4600, projectedExpense: 1900, projectedNet: 2700, confidence: 80 },
      { month: 'fevereiro', projectedIncome: 4700, projectedExpense: 2000, projectedNet: 2700, confidence: 75 },
    ],
    topExpenseCategories: [{ name: 'Alimentação', color: '#f97316', averageMonthly: 1800 }],
    riskAlerts: [],
    trendDirection: 'improving',
  };

  const qa = window.qa = {
    calls: [],
    mutations: [],
    unexpected: [],
    installmentDetailMode: 'ok',
    rootInstance: null,
    day10,
    day15,
    view: () => useAppStore.getState().currentView,
  };

  window.fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : input, location.href);
    const url = target.origin === location.origin ? target.pathname + target.search : target.href;
    const method = (init?.method ?? input.method ?? 'GET').toUpperCase();
    qa.calls.push({ method, url });

    // A aplicação pode tratar o erro de transporte. Mesmo assim toda tentativa
    // precisa sobreviver na prova, inclusive DELETE sem corpo e JSON inválido.
    const reject = () => {
      qa.unexpected.push(`${method} ${url}`);
      throw new Error(`Fetch fora da fixture: ${method} ${url}`);
    };
    if (method !== 'GET') {
      const mutation = { method, url };
      qa.mutations.push(mutation);
      if (method !== 'POST' || url !== '/api/installments/pay' || !qa.expectedPayment) return reject();
      const expected = qa.expectedPayment;
      qa.expectedPayment = null;
      try {
        mutation.body = await new Request(input, init).json();
      } catch {
        return reject();
      }
      if (JSON.stringify(mutation.body) !== JSON.stringify(expected)) return reject();
      return Response.json({ success: true });
    }

    if (method === 'GET') {
      if (url.startsWith('/api/dashboard')) return Response.json(dashboardData);
      if (url === '/api/upcoming-bills') return Response.json(upcomingBillsData);
      if (url.startsWith('/api/monthly-budgets')) return Response.json(monthlyBudgetsData);
      if (url === '/api/categories') return Response.json(categories);
      if (url === '/api/accounts') return Response.json(accounts);
      if (url === '/api/transactions' || url.startsWith('/api/transactions?')) return Response.json(dashboardData.recentTransactions);
      if (url === '/api/cards') return Response.json(cards);
      if (url.startsWith('/api/purchases')) return Response.json([]);
      if (url === '/api/investments') return Response.json(investments);
      if (url.startsWith('/api/investments/transactions')) return Response.json([]);
      if (url === '/api/installments') return Response.json([planSummary]);
      if (url === '/api/installments?id=plan-a') {
        if (qa.installmentDetailMode === '503') {
          return Response.json({ error: 'Falha sintética na releitura' }, { status: 503 });
        }
        return Response.json(planDetail);
      }
      if (url.startsWith('/api/financial-calendar')) return Response.json(calendarData);
      if (url.startsWith('/api/forecast')) return Response.json(forecastData);
      if (url === '/api/quick-stats') {
        return Response.json({
          current: {
            totalBalance: 9876.54, cardDebt: 320.24, investments: 1120, savingsGoals: 500,
            netWorth: 11176.3, monthlyIncome: 1100, monthlyExpense: 350, monthlySavings: 750, savingsRate: 68.2,
          },
          sparklines: { balance: [9000, 9876.54], income: [1000, 1100], expense: [300, 350] },
          monthlySavingsHistory: [600, 750],
          investmentsHistory: [1000, 1120],
          cardDebtHistory: [200, 320.24],
          changes: { incomeVsLastMonth: 10, expenseVsLastMonth: 16.7, savingsVsLastMonth: 25 },
        });
      }
      if (url === '/api/insights') return Response.json([]);
      if (url.startsWith('/api/timeline')) return Response.json([]);
      if (url === '/api/savings-challenge') {
        return Response.json({
          currentMonthSavings: 750, dailyAverageExpense: 25, projectedMonthExpense: 750, projectedSavings: 350,
          savingsRate: 68.2, daysRemaining: 10, daysInMonth: 30, daysElapsed: 20, income: 1100,
          totalExpenses: 350, todaySpending: 0, dailyTarget: 35, challengeTargets: [],
        });
      }
      if (url.startsWith('/api/expense-breakdown')) {
        return Response.json({ categories: [], totalExpense: 0, topCategory: null, monthlyData: [] });
      }
      if (url.startsWith('/api/balance-projection')) {
        return Response.json({
          accounts: [], monthLabels: ['dez'], totalCurrentBalance: 9876.54, totalProjected: 10500,
          averageMonthlySavings: 750, savingsRate: 68.2, riskLevel: 'low', months: 6,
        });
      }
      if (url.startsWith('/api/networth')) return Response.json({ monthlyData: [] });
      if (url === '/api/debts') {
        return Response.json({
          totalDebt: 320.24, cardDebt: 320.24, installmentDebt: 0, consortiumDebt: 0,
          debtToIncomeRatio: 29.1, monthlyIncome: 1100, cards: [], installments: [], consortiums: [],
        });
      }
      if (url.startsWith('/api/reports')) {
        return Response.json({
          monthlyData: [], topExpenseCategory: null, topCategories: [], avgDailySpend: 0,
          highestExpense: null, lowestIncome: null, savingsRateTrend: [], ticketMedio: 0,
        });
      }
      if (url.startsWith('/api/transaction-analytics')) {
        return Response.json({
          overview: {
            totalTransactions: 1, totalIncome: 1100, totalExpense: 350, averagePerTransaction: 725,
            highestTransaction: null, lowestTransaction: null, mostFrequentCategory: null, weekdayBreakdown: [],
          },
          monthlyComparison: [], topMerchants: [], amountDistribution: [], dailyPattern: [],
        });
      }
      if (url === '/api/goals-dashboard') {
        return Response.json({
          summary: {
            totalGoals: 0, completedGoals: 0, inProgressGoals: 0, totalTargetAmount: 0,
            totalCurrentAmount: 0, overallProgress: 0, estimatedCompletion: null,
          },
          budgetGoals: [], savingsGoals: [], investments: [],
        });
      }
      if (url === '/api/achievements') return Response.json({ achievements: [] });
      if (['/api/consortiums', '/api/savings', '/api/recurring', '/api/budgets'].includes(url)) return Response.json([]);
    }

    return reject();
  };

  function ForecastHarness({ showValues }) {
    const tooltipPayload = [
      { dataKey: 'Receita', name: 'Receita', value: 4500, color: 'var(--ds-accent-positive)' },
      { dataKey: 'Despesa', name: 'Despesa', value: 1800, color: 'var(--ds-accent-warning)' },
      { dataKey: 'Saldo', name: 'Saldo', value: 2700, color: 'var(--primary)' },
    ];
    return createElement(
      'div',
      { id: 'forecast-harness', className: 'space-y-4 bg-background p-3' },
      createElement(CashFlowForecastContent, {
        data: forecastData,
        loading: false,
        error: false,
        onRetry: () => {},
        showValues,
      }),
      createElement('div', { id: 'tooltip-inactive' }, createElement(CashFlowForecastTooltip, { active: false, payload: tooltipPayload, label: 'dezembro', showValues })),
      createElement('div', { id: 'tooltip-active' }, createElement(CashFlowForecastTooltip, { active: true, payload: tooltipPayload, label: 'dezembro', showValues })),
    );
  }

  qa.mountShell = () => {
    window.localStorage.removeItem('finance-notifications-read-at');
    useAppStore.setState({
      currentView: 'dashboard',
      selectedAccountId: null,
      selectedCardId: null,
      selectedPurchaseId: null,
      selectedInvestmentId: null,
      selectedInstallmentPlanId: null,
      selectedConsortiumId: null,
      sidebarOpen: false,
      aiAssistantVisible: false,
      newTransactionRequested: false,
      newGoalRequested: false,
    });
    const host = document.getElementById('root');
    if (qa.rootInstance) qa.rootInstance.unmount();
    qa.rootInstance = createRoot(host);
    qa.rootInstance.render(
      createElement(
        ThemeProvider,
        { attribute: 'class', forcedTheme: theme, disableTransitionOnChange: true },
        createElement(
          AppIntlProvider,
          { locale, messages: getMessagesForLocale(locale) },
          createElement(Fragment, null, createElement(Page), createElement(Toaster, { theme })),
        ),
      ),
    );
  };

  qa.mountSurface = (surface, options = {}) => {
    const host = document.getElementById('root');
    if (qa.rootInstance) qa.rootInstance.unmount();
    qa.rootInstance = createRoot(host);
    const body = surface === 'calendar'
      ? createElement('main', { id: 'fixture', className: 'min-h-screen bg-background p-3' }, createElement(FinancialCalendar))
      : createElement('main', { id: 'fixture', className: 'min-h-screen bg-background p-3' }, createElement(ForecastHarness, { showValues: options.showValues ?? true }));
    qa.rootInstance.render(
      createElement(
        ThemeProvider,
        { attribute: 'class', forcedTheme: theme, disableTransitionOnChange: true },
        createElement(
          AppIntlProvider,
          { locale, messages: getMessagesForLocale(locale) },
          body,
        ),
      ),
    );
  };

}

const entry = `
  import Page from '@/app/page.tsx';
  import { FinancialCalendar } from './financial-calendar.tsx';
  import { CashFlowForecastContent, CashFlowForecastTooltip } from './cash-flow-forecast.tsx';
  import { Fragment, createElement } from 'react';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { Toaster } from 'sonner';
  import { AppIntlProvider } from '@/i18n/provider.tsx';
  import { getMessagesForLocale } from '@/i18n/messages.ts';
  import { useAppStore } from '@/lib/store.ts';
  (${installFixture.toString()})(
    Page,
    FinancialCalendar,
    CashFlowForecastContent,
    CashFlowForecastTooltip,
    ThemeProvider,
    AppIntlProvider,
    getMessagesForLocale,
    Toaster,
    Fragment,
    createElement,
    createRoot,
    useAppStore,
  );
`;

await runQuiet({
  entry,
  cases: [
    'testemunha-css-breakpoint-tema',
    'resumo-hierarquia-e-mascara',
    'busca-tab-e-escape',
    'contas-criacao-cancelar-e-foco',
    'cartoes-confirmacao-e-foco',
    'investimentos-editor-e-foco',
    'parcelas-indisponivel-focavel-e-inacionavel',
    'calendario-navegacao-dia-teclado',
    'previsao-tooltip-ponto-e-mascara',
  ],
  plugins: [{
    name: 'transport-realtime',
    setup(build) {
      build.onLoad({ filter: /\/use-realtime\.ts$/ }, () => ({
        contents: 'export function useRealtime() { return { isConnected: true, refreshCounter: 0, reconnect: () => {} }; }', loader: 'ts',
      }));
    },
  }],
  run: async (page, { locale, lang, width, theme }, { scenario, control, money, focus, ensure }) => {
    const tr = (pt, es, en) => ({ pt, es, en })[locale];
    const mobile = width <= 900;
    const mobileNav = tr('Navegação móvel', 'Navegación móvil', 'Mobile navigation');
    const navName = mobile ? mobileNav : tr('Navegação principal', 'Navegación principal', 'Main navigation');
    const overview = tr('Resumo financeiro', 'Resumen financiero', 'Financial overview');
    const search = tr('Buscar em tudo', 'Buscar en todo', 'Search everything');
    const cancel = tr('Cancelar', 'Cancelar', 'Cancel');
    const mask = 'R$ ••••••';
    const button = (name, root) => control('button', name, root);
    const exact = (name, root = page) => root.getByText(name, { exact: true });
    const same = (actual, expected, label) => ensure(JSON.stringify(actual) === JSON.stringify(expected), `${label}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
    const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const layout = async (locator = page.locator('main')) => {
      await frame();
      const box = await locator.evaluate(el => {
        const r = el.getBoundingClientRect();
        return { viewport: innerWidth, height: innerHeight, scroll: document.documentElement.scrollWidth,
          left: r.left, right: r.right, client: el.clientWidth, content: el.scrollWidth };
      });
      ensure(box.viewport === width && box.height === 900 && box.scroll <= width && box.client > 0 && box.content <= box.client + 1 &&
        box.left >= -1 && box.right <= width + 1, `Overflow em ${locator}: ${JSON.stringify(box)}`);
    };
    const tabTo = async (node, limit, key = 'Tab') => {
      const path = [];
      for (let step = 0; step < limit; step++) {
        await page.keyboard.press(key);
        if (await node.evaluate(el => el === document.activeElement)) return focus(node);
        path.push(await page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.localName));
      }
      throw new Error(`${key} não alcançou ${node} em ${limit} passos: ${path.join(' → ')}`);
    };
    const heading = async title => {
      const h1 = page.locator('main').getByRole('heading', { level: 1, name: title, exact: true });
      await h1.waitFor();
      same(await page.locator('h1').count(), 1, 'H1 único');
      same(await h1.getAttribute('tabindex'), '-1', 'Destino de foco');
      await layout();
      return h1;
    };
    const shell = async () => {
      // Uma navegação nova descarta o fragmento e o estado do caso anterior.
      await page.goto('https://finance-qa.invalid/');
      await page.evaluate(() => window.qa.mountShell());
      const h1 = await heading(overview);
      await page.locator('main section[aria-busy="false"] dl dd.text-4xl').waitFor();
      await focus(h1);
      same(await page.evaluate(() => location.hash), '#resumo', 'Rota inicial');
    };
    // O shell entra no H1, depois da barra. Voltar até o primeiro controle
    // pelo teclado e testar a ordem direta de Tab a partir dali.
    const headerStart = async () => {
      const skip = await button(tr('Ir para o conteúdo', 'Saltar al contenido', 'Skip to content'));
      await tabTo(skip, 25, 'Shift+Tab');
    };
    const closed = async () => {
      await page.locator('[role="dialog"], [role="alertdialog"], [data-slot="sheet-content"]').waitFor({ state: 'detached' });
      await frame();
    };
    const route = async (view, hash, label, title = label) => {
      await shell();
      const nav = await control('navigation', navName);
      if (mobile && ['installments', 'investments'].includes(view)) {
        await (await button(tr('Mais', 'Más', 'More'), nav)).click();
        const sheet = await control('dialog', tr('Mais destinos', 'Más destinos', 'More destinations'));
        await layout(sheet);
        const target = await button(label, sheet);
        same(await target.getAttribute('data-quiet-destination'), view, 'Destino móvel');
        await target.click();
        await closed();
      } else {
        await (await button(label, nav)).click();
      }
      await heading(title);
      const observed = await page.evaluate(() => [window.qa.view(), location.hash]);
      same(observed, [view, hash], 'Rota');
      await control('main', label);
      return observed;
    };
    const observedWrites = async () => {
      const { attempts, mutations } = await page.evaluate(() => ({
        attempts: window.qa.calls.filter(call => call.method !== 'GET'), mutations: window.qa.mutations,
      }));
      same(mutations.map(({ method, url }) => ({ method, url })), attempts, 'Diário de mutações incompleto');
      return mutations;
    };
    const noWrites = async () => {
      await layout();
      const writes = await observedWrites();
      same(writes, [], 'Escritas inesperadas');
      return writes.length;
    };
    const returned = async origin => {
      await closed();
      await origin.and(page.locator(':focus')).waitFor();
      await focus(origin);
      return origin.evaluate(el => ({ tag: el.localName, key: el.dataset.quietFocus, connected: el.isConnected, focused: document.activeElement === el }));
    };
    const dialog = async (name, role = 'dialog') => {
      const node = await control(role, name);
      await layout(node);
      return node;
    };
    const privateText = async (node, pattern) => {
      const content = await node.evaluate(el => [el.textContent, ...[el, ...el.querySelectorAll('*')].flatMap(n => [...n.attributes]
        .filter(a => /^(aria-|title|alt|value)/.test(a.name)).map(a => a.value))].join(' '));
      const snapshot = await node.ariaSnapshot();
      ensure(content.includes(mask) && snapshot.includes(mask) && !pattern.test(`${content} ${snapshot}`), `Máscara ou vazamento em ${node}: ${snapshot}`);
      return content.split(mask).length - 1;
    };
    await scenario('testemunha-css-breakpoint-tema', async () => {
      await shell();
      const nav = await control('navigation', navName);
      await layout(nav);
      const witness = await page.evaluate(name => ({
        color: getComputedStyle(document.querySelector('#root > .bg-background')).backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
        mobileNavDisplay: getComputedStyle(document.querySelector(`nav[aria-label="${name}"]`)).display,
        width: innerWidth, theme: document.documentElement.className,
        h1: document.querySelectorAll('main h1').length,
      }), mobileNav);
      same(witness.color, witness.body, 'Fundo do shell e token');
      same(witness.theme, theme, 'Tema');
      same(witness.mobileNavDisplay, mobile ? 'block' : 'none', 'Breakpoint');
      same(await page.locator('#desktop-navigation').isVisible(), !mobile, 'Navegação desktop');
      return { witness, writes: await noWrites() };
    });

    await scenario('resumo-hierarquia-e-mascara', async () => {
      await shell();
      const region = name => control('region', name);
      const main = await region(tr('Indicadores principais', 'Indicadores principales', 'Key metrics'));
      const period = page.locator('main section').filter({ has: page.getByRole('heading', { name: tr('No período', 'En el período', 'In this period'), level: 2, exact: true }) });
      const flow = period.locator(`dl[aria-label="${tr('Entradas e saídas', 'Ingresos y gastos', 'Income and expenses')}"]`);
      const activity = await region(tr('Atividade do período', 'Actividad del período', 'Activity for this period'));
      const bills = await region(tr('Próximos vencimentos', 'Próximos vencimientos', 'Upcoming bills'));
      const budget = await region(tr('Orçamento mensal', 'Presupuesto mensual', 'Monthly budget'));
      const dominant = main.locator('dl dd.text-4xl');
      const balance = async () => {
        await money(dominant, 9876.54);
        await money(flow.locator('dd > span').nth(0), 1100);
        await money(flow.locator('dd > span').nth(1), 350);
        await money(bills.locator('[data-quiet-focus="due-card-card-card-a"] .quiet-amount'), 320.24);
        await money(budget.locator('dl dd').nth(0), 800);
        await money(budget.locator('dl dd').nth(1), 450);
        same(await activity.getByRole('listitem').count(), 2, 'Atividade');
        await exact('Entrada sintética QA', activity).waitFor();
      };
      await balance();
      const hide = await button(tr('Ocultar valores', 'Ocultar importes', 'Hide amounts'), page.locator('header').filter({ has: page.locator('[aria-keyshortcuts="V"]') }));
      await headerStart();
      await tabTo(hide, 25);
      await page.keyboard.press('Enter');
      const show = await button(tr('Mostrar valores', 'Mostrar importes', 'Show amounts'), page.locator('header').filter({ has: page.locator('[aria-keyshortcuts="V"]') }));
      await focus(show);
      await layout();
      same(await dominant.innerText(), mask, 'Saldo dominante');
      const masks = [];
      for (const node of [main, period, activity, bills, budget]) {
        await layout(node);
        masks.push(await privateText(node, /9[.,]?876[.,]54|1[.,]?100[.,]00|(?:350|800|450|750)[.,]00|320[.,]24|123[.,]45/));
      }
      same(await period.getByRole('progressbar').count(), 0, 'Medições de fluxo expostas');
      same(await budget.getByRole('progressbar').count(), 0, 'Medições de orçamento expostas');
      await page.keyboard.press('Enter');
      await hide.waitFor();
      await focus(hide);
      await balance();
      return { masks, rows: await activity.getByRole('listitem').count(), writes: await noWrites() };
    });

    await scenario('busca-tab-e-escape', async () => {
      await shell();
      const trigger = await button(search);
      const open = async () => {
        const modal = await dialog(search);
        const input = await control('textbox', tr('Buscar nas finanças', 'Buscar en finanzas', 'Search finances'), modal);
        await focus(input);
        same(await modal.getByRole('alert').count(), 0, 'Falha de busca');
        return modal;
      };
      await headerStart();
      await tabTo(trigger, 20);
      await page.keyboard.press('Enter');
      const modal = await open();
      await page.keyboard.press('Tab');
      ensure(await modal.evaluate(el => el.contains(document.activeElement)), 'Tab saiu da busca');
      await page.keyboard.press('Escape');
      const focusAfterBtn = await returned(trigger);
      await page.evaluate(() => document.activeElement.blur());
      ensure(await page.evaluate(() => document.activeElement === document.body), 'Sem origem body para o atalho');
      await page.keyboard.press('Control+k');
      await open();
      await page.keyboard.press('Escape');
      return { focusAfterBtn, focusAfterBody: await returned(trigger), writes: await noWrites() };
    });

    await scenario('contas-criacao-cancelar-e-foco', async () => {
      const destination = await route('accounts', '#contas', tr('Contas', 'Cuentas', 'Accounts'));
      const trigger = await button(tr('Nova conta', 'Nueva cuenta', 'New account'));
      const title = tr('Nova Conta', 'Nueva Cuenta', 'New Account');
      await tabTo(trigger, 30);
      await page.keyboard.press('Enter');
      await (await button(cancel, await dialog(title))).click();
      const focusCancel = await returned(trigger);
      await page.keyboard.press('Enter');
      await dialog(title);
      await page.keyboard.press('Escape');
      return { destination, focusCancel, focusEscape: await returned(trigger), writes: await noWrites() };
    });

    await scenario('cartoes-confirmacao-e-foco', async () => {
      const destination = await route('cards', '#cartoes', tr('Cartões', 'Tarjetas', 'Cards'));
      const more = page.locator(`summary[aria-label="${tr('Mais ações de', 'Más acciones de', 'More actions for')} Cartão A"]`);
      await more.waitFor();
      await tabTo(more, 35);
      await page.keyboard.press('Enter');
      const trigger = await button(tr('Excluir cartão Cartão A', 'Eliminar tarjeta Cartão A', 'Delete card Cartão A'));
      await tabTo(trigger, 35);
      await page.keyboard.press('Enter');
      const alert = await dialog(tr('Excluir cartão?', '¿Eliminar tarjeta?', 'Delete card?'), 'alertdialog');
      ensure((await alert.innerText()).includes('Cartão A'), 'Cartão divergente');
      await (await button(cancel, alert)).click();
      return { destination, focusReturn: await returned(trigger), writes: await noWrites() };
    });

    await scenario('investimentos-editor-e-foco', async () => {
      const destination = await route('investments', '#investimentos', tr('Investimentos', 'Inversiones', 'Investments'));
      const trigger = await button(tr('Novo investimento', 'Nueva inversión', 'New investment'));
      await tabTo(trigger, 30);
      await page.keyboard.press('Enter');
      await dialog(tr('Novo Investimento', 'Nueva Inversión', 'New Investment'));
      await page.keyboard.press('Escape');
      return { destination, focusReturn: await returned(trigger), writes: await noWrites() };
    });

    await scenario('parcelas-indisponivel-focavel-e-inacionavel', async () => {
      const destination = await route('installments', '#parcelas', tr('Parcelas', 'Cuotas', 'Installments'),
        tr('Parcelas e financiamentos', 'Cuotas y financiamientos', 'Installments & financing'));
      await (await button(tr('Abrir plano: Plano A', 'Abrir plan: Plano A', 'Open plan: Plano A'))).click();
      await heading('Plano A');
      await exact(tr('Agenda completa', 'Calendario completo', 'Full schedule')).click();
      const register = await button(tr('Registrar pagamento da parcela 1 de 4', 'Registrar pago de la cuota 1 de 4', 'Record payment for installment 1 of 4'), page.locator('#entry-inst-1'));
      await register.click();
      const modal = await dialog(tr('Registrar pagamento já efetuado', 'Registrar un pago ya realizado', 'Record a payment already made'));
      const paidDate = await modal.locator('input[type="date"]').inputValue();
      ensure(/^\d{4}-\d{2}-\d{2}$/.test(paidDate), 'Data inválida');
      same(await observedWrites(), [], 'Baixa antes da confirmação');
      await page.evaluate(date => {
        window.qa.installmentDetailMode = '503';
        window.qa.expectedPayment = { installmentId: 'inst-1', paidDate: date };
      }, paidDate);
      await (await button(tr('Confirmar Pagamento', 'Confirmar Pago', 'Confirm Payment'), modal)).click();
      await closed();
      const message = tr('Não foi possível carregar os detalhes do plano.', 'No fue posible cargar los detalles del plan.', 'Could not load plan details.');
      await page.getByRole('alert').filter({ hasText: message }).waitFor();
      const remove = await button(tr('Excluir plano', 'Eliminar plan', 'Delete plan'));
      await tabTo(remove, 25);
      const disabled = await remove.getAttribute('aria-disabled');
      same(disabled, 'true', 'Exclusão indisponível');
      const writes = await observedWrites();
      same(writes, [{ method: 'POST', url: '/api/installments/pay', body: { installmentId: 'inst-1', paidDate } }], 'Registro da parcela');
      await page.keyboard.press('Enter');
      await layout();
      await focus(remove);
      same(await page.getByRole('alertdialog').count(), 0, 'Confirmação indevida');
      same(await observedWrites(), writes, 'DELETE ou reenvio');
      const calls = await page.evaluate(() => window.qa.calls.filter(c => c.url.startsWith('/api/installments')));
      same(calls.filter(c => c.url === '/api/installments?id=plan-a').length, 2, 'Abertura e releitura do detalhe');
      return { destination, disabled, writes, calls, focus: await remove.getAttribute('data-quiet-focus') };
    });

    await scenario('calendario-navegacao-dia-teclado', async () => {
      await page.goto('https://finance-qa.invalid/');
      await page.evaluate(() => window.qa.mountSurface('calendar'));
      const agenda = page.locator('[role="region"][aria-labelledby="calendar-agenda-heading"]');
      await exact('Freela QA', agenda).waitFor();
      await exact('Energia QA', agenda).waitFor();
      await layout(page.locator('#fixture'));
      const [date, date15] = await page.evaluate(() => [window.qa.day10, window.qa.day15]);
      const full = iso => new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(iso));
      const day = await button(full(date) + tr(', receitas e despesas', ', ingresos y gastos', ', income and expenses'));
      const other = await button(full(date15) + tr(', despesas', ', gastos', ', expenses'));
      const targets = [];
      const checkBox = (box, viewport) => {
        ensure(box.viewport === viewport && box.scrollWidth <= viewport && box.width >= 44 && box.height >= 44 && box.visible,
          `Alvo de calendário pequeno ou recortado: ${JSON.stringify(box)}`);
      };
      const select = async (node, number, key, viewport) => {
        same(await node.getAttribute('aria-disabled'), 'false', 'Dia indisponível');
        await focus(node);
        // A interseção inclui o recorte da grade rolável, além do viewport.
        const box = await node.evaluate(el => new Promise(resolve => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect();
            const { width, height } = el.getBoundingClientRect();
            resolve({ width, height, viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
              visible: el === document.activeElement && entry.intersectionRatio === 1 });
          }, { threshold: 1 });
          observer.observe(el);
        }));
        checkBox(box, viewport);
        await page.keyboard.press(key);
        await frame();
        await focus(node);
        const pressed = await node.getAttribute('aria-pressed');
        same(pressed, 'true', 'Dia selecionado');
        same(await (number === 10 ? other : day).getAttribute('aria-pressed'), 'false', 'Outro dia selecionado');
        await exact(number === 10 ? 'Freela QA' : 'Energia QA', agenda).waitFor();
        same(await exact(number === 10 ? 'Energia QA' : 'Freela QA', agenda).count(), 0, 'Evento de outro dia');
        same(await agenda.getByRole('listitem').count(), 1, 'Lista filtrada');
        targets.push({ ...box, day: number, key, pressed });
      };
      await tabTo(day, 50);
      await select(day, 10, 'Enter', width);
      await layout(page.locator('#fixture'));
      await tabTo(other, 5);
      await select(other, 15, 'Space', width);
      await layout(page.locator('#fixture'));
      if (width === 360) {
        await page.setViewportSize({ width: 320, height: 900 });
        await tabTo(day, 5, 'Shift+Tab');
        await select(day, 10, 'Enter', 320);
        await tabTo(other, 5);
        await select(other, 15, 'Space', 320);
        await page.setViewportSize({ width, height: 900 });
        await layout(page.locator('#fixture'));
      }
      const calls = await page.evaluate(() => window.qa.calls);
      same(calls, [{ method: 'GET', url: '/api/financial-calendar?days=30' }], 'Leitura do calendário');
      return { date, pressed: targets[0].pressed, targets, calls, tag: await day.evaluate(el => el.localName), writes: await noWrites() };
    });

    await scenario('previsao-tooltip-ponto-e-mascara', async () => {
      await page.goto('https://finance-qa.invalid/');
      const harness = page.locator('#forecast-harness');
      const active = page.locator('#tooltip-active');
      const figures = [];
      const series = [tr('Receita:', 'Ingresos:', 'Income:'), tr('Despesa:', 'Gastos:', 'Expenses:'), tr('Saldo:', 'Saldo:', 'Balance:')];
      for (const showValues of [true, false, true]) {
        await page.evaluate(show => window.qa.mountSurface('forecast', { showValues: show }), showValues);
        await page.waitForFunction(() => document.querySelectorAll('#forecast-harness .recharts-wrapper svg path.recharts-area-curve[d]').length === 3);
        await layout(page.locator('#fixture'));
        const chart = harness.locator('figure .recharts-wrapper');
        await layout(chart);
        await exact(tr('Receita, despesa e saldo projetados por mês', 'Ingresos, gastos y saldo proyectados por mes', 'Projected income, expenses, and balance by month'), harness).waitFor();
        same(await page.locator('#tooltip-inactive').textContent(), '', 'Tooltip inativo');
        const rows = active.locator('span.tabular-nums');
        same(await rows.count(), 3, 'Séries');
        for (const [i, name] of series.entries()) {
          const value = exact(name, active).locator('..').locator('+ span');
          if (showValues) await money(value, [4500, 1800, 2700][i]);
          else same(await value.innerText(), mask, name);
        }
        if (!showValues) await privateText(harness, /(?:4[.,]?[567]00|1[.,]?[89]00|2[.,]?[07]00)(?:[.,]00)?/);
        figures.push({ curves: await chart.locator('path.recharts-area-curve').count(), maskedRows: await rows.filter({ hasText: mask }).count() });
      }
      same(figures[0], figures[2], 'Restauração do gráfico');
      return { figures, writes: await noWrites() };
    });
  },
});
