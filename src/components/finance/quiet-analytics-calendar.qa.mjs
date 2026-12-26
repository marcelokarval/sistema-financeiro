import { runQuiet } from './quiet-qa-support.mjs';

function installFixture(
  DebtOverview,
  FinancialCalendar,
  FinancialReportsWidget,
  ExpenseBreakdown,
  SpendingTimeline,
  TransactionAnalytics,
  UpcomingBills,
  AppIntlProvider,
  getMessagesForLocale,
  createElement,
  createRoot,
  ThemeProvider,
  AppHeader,
  useAppStore,
) {
  const { locale, theme } = window.quietCell;
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const day10 = `${ym}-10`;
  const day15 = `${ym}-15`;

  const calendar30 = {
    days: [
      {
        date: day10,
        dayOfWeek: 'ter',
        income: 500,
        expense: 120,
        events: [
          { id: 'ev-1', type: 'transaction', description: 'Freela QA', amount: 500, category: 'Renda', isRecurring: false },
          { id: 'ev-2', type: 'purchase', description: 'Mercado QA', amount: -120, category: 'Casa', isRecurring: false },
        ],
      },
      {
        date: day15,
        dayOfWeek: 'dom',
        income: 0,
        expense: 300,
        events: [
          { id: 'ev-3', type: 'recurring', description: 'Energia QA', amount: -300, category: 'Moradia', isRecurring: true },
        ],
      },
    ],
    summary: {
      totalUpcoming: 80,
      totalBills: 3,
      totalIncome: 500,
      totalExpense: 420,
      upcomingBiggestExpense: { description: 'Energia QA', amount: 300, date: day15 },
      nextPaymentDate: day10,
    },
  };

  const calendar7 = {
    days: [],
    summary: {
      totalUpcoming: 0,
      totalBills: 0,
      totalIncome: 0,
      totalExpense: 0,
      upcomingBiggestExpense: null,
      nextPaymentDate: null,
    },
  };

  const debtsData = {
    totalDebt: 2500,
    cardDebt: 1500,
    installmentDebt: 1000,
    consortiumDebt: 0,
    debtToIncomeRatio: 25,
    monthlyIncome: 10000,
    cards: [
      {
        id: 'card-a',
        name: 'Cartão A',
        brand: 'VISA',
        lastFourDigits: '1111',
        creditLimit: 5000,
        currentBalance: 1500,
        utilizationRate: 30,
        color: '#8b5cf6',
        dueDay: 10,
      },
    ],
    installments: [
      {
        id: 'inst-a',
        description: 'Plano A',
        totalAmount: 2000,
        paidAmount: 1000,
        remaining: 1000,
        installmentCount: 10,
        paidInstallments: 5,
        monthlyValue: 200,
        interestRate: 0,
        type: 'CARD_INSTALLMENT',
        status: 'ACTIVE',
        cardName: 'Cartão A',
        nextPaymentDate: day15,
      },
    ],
    consortiums: [],
  };

  const reportsData = {
    monthlyData: [
      { month: 'jan', income: 4000, expense: 2000, net: 2000, transactionCount: 8, purchaseCount: 4, avgDailySpend: 66.7, savingsRate: 50 },
      { month: 'fev', income: 4500, expense: 1800, net: 2700, transactionCount: 9, purchaseCount: 3, avgDailySpend: 60.0, savingsRate: 60 },
    ],
    topExpenseCategory: { name: 'Moradia', color: '#8b5cf6', total: 1200, count: 3 },
    topCategories: [
      { name: 'Moradia', color: '#8b5cf6', total: 1200, count: 3 },
      { name: 'Alimentação', color: '#0ea5e9', total: 600, count: 5 },
    ],
    avgDailySpend: 63.3,
    highestExpense: { id: 'e1', description: 'Aluguel QA', amount: 1200, date: '2026-02-05' },
    lowestIncome: { id: 'i1', description: 'Freela QA', amount: 500, date: '2026-02-10' },
    savingsRateTrend: [
      { month: 'jan', rate: 50 },
      { month: 'fev', rate: 60 },
    ],
    ticketMedio: 250,
  };

  const expense6 = {
    categories: [
      { categoryId: 'cat-1', categoryName: 'Moradia', categoryColor: '#8b5cf6', total: 1200, percentage: 66.7, transactionCount: 2, purchaseCount: 1 },
      { categoryId: 'cat-2', categoryName: 'Alimentação', categoryColor: '#0ea5e9', total: 600, percentage: 33.3, transactionCount: 3, purchaseCount: 2 },
    ],
    totalExpense: 1800,
    topCategory: { categoryId: 'cat-1', categoryName: 'Moradia', categoryColor: '#8b5cf6', total: 1200, percentage: 66.7, transactionCount: 2, purchaseCount: 1 },
    monthlyData: [
      { month: 'jan', monthKey: '2026-01', total: 900 },
      { month: 'fev', monthKey: '2026-02', total: 900 },
    ],
  };

  const expense1 = {
    categories: [],
    totalExpense: 0,
    topCategory: null,
    monthlyData: [],
  };

  const timelineData = [
    {
      date: day10,
      income: 500,
      expense: 120,
      net: 380,
      count: 2,
      runningBalance: 1380,
      items: [
        { type: 'transaction', description: 'Freela Timeline', amount: 500, category: 'Renda' },
        { type: 'purchase', description: 'Padaria Timeline', amount: -120, category: 'Alimentação' },
      ],
    },
    {
      date: day15,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
      runningBalance: 1380,
      items: [],
    },
  ];

  const analyticsAll = {
    overview: {
      totalTransactions: 12,
      totalIncome: 4500,
      totalExpense: 1800,
      averagePerTransaction: 525,
      highestTransaction: { description: 'Salário QA', amount: 4000, date: '2026-02-01', categoryName: 'Renda', type: 'INCOME' },
      lowestTransaction: { description: 'Café QA', amount: 15, date: '2026-02-03', categoryName: 'Alimentação', type: 'EXPENSE' },
      mostFrequentCategory: { categoryName: 'Alimentação', categoryColor: '#0ea5e9', count: 5, total: 600 },
      weekdayBreakdown: [{ day: 'Seg', income: 500, expense: 120, count: 2 }],
    },
    monthlyComparison: [{ month: 'fev', income: 4500, expense: 1800, net: 2700, count: 12, avgPerTx: 525 }],
    topMerchants: [{ name: 'Mercado QA', count: 4, total: 600, category: 'Alimentação' }],
    amountDistribution: [{ range: '0-100', count: 4, percentage: 33.3 }],
    dailyPattern: [{ hour: '10h', count: 3 }],
  };

  const analyticsExpense = {
    ...analyticsAll,
    overview: { ...analyticsAll.overview, totalTransactions: 6, totalIncome: 0, totalExpense: 1800, averagePerTransaction: 300 },
  };

  const billsData = {
    bills: [
      { id: 'b-1', recordId: 'b-1', type: 'recurring', title: 'Conta Vencida QA', amount: 100, dueDate: '2026-11-10T00:00:00.000Z', daysUntilDue: -2, status: 'overdue', source: { pt: 'Recorrente', es: 'Recurrente', en: 'Recurring' }[locale] },
      { id: 'card-b-2', recordId: 'b-2', type: 'card', title: 'Fatura Cartão QA', amount: 250, dueDate: '2026-11-14T00:00:00.000Z', daysUntilDue: 2, status: 'urgent', source: 'VISA ****4321' },
    ],
    summary: { thisWeek: { count: 2, amount: 350 }, thisMonth: { count: 2, amount: 350 }, totalAmount: 350 },
  };

  const qa = window.qa = {
    calls: [],
    unexpected: [],
    target: () => useAppStore.getState().target,
    day10,
    day15,
  };

  window.fetch = async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input.url;
    const url = rawUrl.replace(/^https?:\/\/[^/]+/, '');
    const method = init?.method ?? 'GET';
    qa.calls.push({ method, url });

    if (method === 'GET') {
      if (url === '/api/financial-calendar?days=7') return Response.json(calendar7);
      if (url.startsWith('/api/financial-calendar')) return Response.json(calendar30);
      if (url === '/api/debts') return Response.json(debtsData);
      if (url.startsWith('/api/reports')) return Response.json(reportsData);
      if (url === '/api/expense-breakdown?months=1') return Response.json(expense1);
      if (url.startsWith('/api/expense-breakdown')) return Response.json(expense6);
      if (url.startsWith('/api/timeline')) return Response.json(timelineData);
      if (url === '/api/transaction-analytics?months=6&type=EXPENSE') return Response.json(analyticsExpense);
      if (url.startsWith('/api/transaction-analytics')) return Response.json(analyticsAll);
      if (url === '/api/upcoming-bills') return qa.unavailable ? Response.json({}, { status: 503 }) : Response.json(billsData);
    }

    qa.unexpected.push(`${method} ${url}`);
    throw new Error(`Fetch fora da fixture: ${method} ${url}`);
  };

  function BillsHarness() {
    const showValues = useAppStore(state => state.showValues);
    return createElement(
      'div',
      { className: 'space-y-3' },
      createElement(AppHeader, { currentView: 'dashboard', isConnected: true, darkTheme: theme === 'dark' }),
      createElement(UpcomingBills, { showValues }),
    );
  }

  function SuiteView({ domain }) {
    if (domain === 'calendar') return createElement(FinancialCalendar);
    if (domain === 'debt') return createElement(DebtOverview);
    if (domain === 'reports') return createElement(FinancialReportsWidget);
    if (domain === 'expense') return createElement(ExpenseBreakdown);
    if (domain === 'timeline') return createElement(SpendingTimeline);
    if (domain === 'analytics') return createElement(TransactionAnalytics);
    return createElement(BillsHarness);
  }

  qa.mount = domain => {
    createRoot(document.getElementById('root')).render(
      createElement(
        ThemeProvider,
        { attribute: 'class', forcedTheme: theme, disableTransitionOnChange: true },
        createElement(
          AppIntlProvider,
          { locale, messages: getMessagesForLocale(locale) },
          createElement('main', { id: 'fixture', className: 'min-h-screen bg-background p-3' }, createElement(SuiteView, { domain })),
        ),
      ),
    );
  };

}

const entry = `
  import { DebtOverview } from './debt-overview.tsx';
  import { FinancialCalendar } from './financial-calendar.tsx';
  import { FinancialReportsWidget } from './financial-reports.tsx';
  import { ExpenseBreakdown } from './expense-breakdown.tsx';
  import { SpendingTimeline } from './spending-timeline.tsx';
  import { TransactionAnalytics } from './transaction-analytics.tsx';
  import { UpcomingBills } from './upcoming-bills.tsx';
  import { AppIntlProvider } from '@/i18n/provider.tsx';
  import { getMessagesForLocale } from '@/i18n/messages.ts';
  import { AppHeader } from './app-header';
  import { useAppStore } from '@/lib/store';
  import { createElement } from 'react';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  (${installFixture.toString()})(
    DebtOverview,
    FinancialCalendar,
    FinancialReportsWidget,
    ExpenseBreakdown,
    SpendingTimeline,
    TransactionAnalytics,
    UpcomingBills,
    AppIntlProvider,
    getMessagesForLocale,
    createElement,
    createRoot,
    ThemeProvider,
    AppHeader,
    useAppStore,
  );
`;

await runQuiet({
  entry,
  cases: [
    'testemunha do tema e viewport',
    'calendario/teclado-dia-mes-recorte',
    'dividas/expansao-teclado',
    'relatorios/abas-teclado',
    'despesas/periodo-categoria-zero',
    'timeline/dia-expansao',
    'analises/abas-filtro',
    'vencimentos/disclosure-mascara',
  ],
  run: async (page, { locale, lang, width, theme }, { scenario, control, money, focus, ensure }) => {
    const tr = (pt, es, en) => ({ pt, es, en })[locale];
    const button = (name, within) => control('button', name, within);
    const text = (name, within = page) => within.getByText(name, { exact: true });
    const fixture = page.locator('#fixture');
    const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const same = (actual, expected, label) => ensure(JSON.stringify(actual) === JSON.stringify(expected), `${label}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
    const attr = async (node, key, expected) => {
      const value = await node.getAttribute(`aria-${key}`);
      same(value, String(expected), key);
      return value;
    };
    const reflow = async (surface = fixture) => {
      await frame();
      const box = await surface.evaluate(el => {
        const { left, right } = el.getBoundingClientRect();
        return { viewport: innerWidth, page: document.documentElement.scrollWidth, left, right, width: el.clientWidth, content: el.scrollWidth };
      });
      ensure(box.viewport === width && box.page <= width && box.left >= -1 && box.right <= width + 1 && box.content <= box.width + 1,
        `Overflow: ${JSON.stringify(box)}`);
    };
    const tabTo = async (node, max = 20, key = 'Tab') => {
      for (let i = 0; i < max; i++) {
        await page.keyboard.press(key);
        if (await node.evaluate(el => el === document.activeElement)) return focus(node);
      }
      throw new Error(`Tab não alcançou ${node}`);
    };
    const mount = async (domain, title) => {
      await page.reload();
      await page.evaluate(id => window.qa.mount(id), domain);
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      await reflow();
    };
    const calls = async (...paths) => {
      await reflow();
      const requests = await page.evaluate(() => window.qa.calls.map(c => `${c.method} ${c.url}`));
      same(requests, paths.map(path => `GET /api/${path}`), 'Leituras');
      same(await page.getByRole('alert').count(), 0, 'Alerta inesperado');
      return requests;
    };
    const charts = async (...types) => {
      await page.waitForFunction(expected => {
        const nodes = [...document.querySelectorAll('#fixture .recharts-wrapper')];
        return nodes.length === expected.length && nodes.every((node, i) => node.clientWidth && node.clientHeight && node.querySelector(`svg .recharts-${expected[i]} path[d]`));
      }, types);
      await reflow();
      return fixture.locator('.recharts-wrapper').count();
    };
    const selected = async name => {
      const tab = await control('tab', name);
      await focus(tab);
      await attr(tab, 'selected', true);
      const panel = await control('tabpanel', name);
      same(await tab.getAttribute('aria-controls'), await panel.getAttribute('id'), 'Painel da aba');
      same(await panel.getAttribute('aria-labelledby'), await tab.getAttribute('id'), 'Rótulo do painel');
      await reflow();
      return panel.getAttribute('data-state');
    };
    const calendar = tr('Calendário Financeiro', 'Calendario Financiero', 'Financial Calendar');
    const calendar30 = 'financial-calendar?days=30';
    await scenario('testemunha do tema e viewport', async () => {
      await mount('calendar', calendar);
      const witness = await fixture.evaluate(el => ({
        color: getComputedStyle(el).backgroundColor, body: getComputedStyle(document.body).backgroundColor,
        theme: document.documentElement.className, width: innerWidth, height: innerHeight,
      }));
      same(witness.color, witness.body, 'Token de fundo');
      same(witness.theme, theme, 'Tema');
      same(witness.height, 900, 'Altura');
      return { witness, calls: await calls(calendar30) };
    });

    await scenario('calendario/teclado-dia-mes-recorte', async () => {
      await mount('calendar', calendar);
      const agenda = page.locator('[role="region"][aria-labelledby="calendar-agenda-heading"]');
      const events = agenda.getByRole('listitem');
      const summary = page.locator(`dl[aria-label="${tr('Resumo do intervalo', 'Resumen del intervalo', 'Interval summary')}"]`);
      const expense = summary.locator('dt', { hasText: tr('Despesas do intervalo', 'Gastos del intervalo', 'Interval expenses') }).locator('+ dd');
      const interval = days => button(`${days} ${tr('dias', 'días', 'days')}`);
      await text('Freela QA', agenda).waitFor();
      same(await events.count(), 3, 'Agenda completa');
      await money(expense, 420);
      await tabTo(await interval(7));
      await page.keyboard.press('Enter');
      await text(tr('Nenhum evento nos próximos dias', 'Sin eventos en los próximos días', 'No events in the coming days'), agenda).waitFor();
      const zeroPressed = await attr(await interval(7), 'pressed', true);
      same(await summary.locator('dt + dd').allTextContents().then(values => values[0]), '0', 'Eventos zerados');
      await money(expense, 0);
      await reflow();
      await (await interval(30)).click();
      await text('Freela QA', agenda).waitFor();
      await money(expense, 420);
      await attr(await interval(30), 'pressed', true);
      const [date, date15] = await page.evaluate(() => [window.qa.day10, window.qa.day15]);
      const full = iso => new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(iso));
      const day = await button(full(date) + tr(', receitas e despesas', ', ingresos y gastos', ', income and expenses'));
      const other = await button(full(date15) + tr(', despesas', ', gastos', ', expenses'));
      const heading = page.locator('#calendar-agenda-heading');
      const targets = [];
      const checkBox = (box, viewport) => {
        ensure(box.viewport === viewport && box.scrollWidth <= viewport && box.width >= 44 && box.height >= 44 && box.visible,
          `Alvo de calendário pequeno ou recortado: ${JSON.stringify(box)}`);
      };
      const select = async (node, number, key, viewport) => {
        await attr(node, 'disabled', false);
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
        const pressed = await attr(node, 'pressed', true);
        await attr(number === 10 ? other : day, 'pressed', false);
        ensure((await heading.textContent()).includes(String(number)), 'Data divergente');
        same(await events.count(), number === 10 ? 2 : 1, `Agenda do dia ${number}`);
        for (const name of ['Freela QA', 'Mercado QA', 'Energia QA']) {
          same(await text(name, agenda).isVisible(), (name === 'Energia QA') === (number === 15), `Dia ${number}: ${name}`);
        }
        targets.push({ ...box, day: number, key, pressed });
      };
      await tabTo(day, 45);
      await select(day, 10, 'Enter', width);
      await reflow();
      await tabTo(other, 5);
      await select(other, 15, 'Space', width);
      await reflow();
      if (width === 360) {
        await page.setViewportSize({ width: 320, height: 900 });
        await tabTo(day, 5, 'Shift+Tab');
        await select(day, 10, 'Enter', 320);
        await tabTo(other, 5);
        await select(other, 15, 'Space', 320);
        await page.setViewportSize({ width, height: 900 });
        await reflow();
      }
      await tabTo(day, 5, 'Shift+Tab');
      await page.keyboard.press('Space');
      await frame();
      await focus(day);
      const dayPressed = await attr(day, 'pressed', true);
      const dayTitle = await heading.textContent();
      ensure(dayTitle.includes('10'), `Data da agenda: ${dayTitle}`);
      same(await events.count(), 2, 'Agenda do dia 10');
      for (const name of ['Freela QA', 'Mercado QA']) await text(name, agenda).waitFor();
      same(await text('Energia QA', agenda).count(), 0, 'Evento de outro dia');
      const prev = await button(tr('Mês anterior', 'Mes anterior', 'Previous month'));
      const next = await button(tr('Próximo mês', 'Próximo mes', 'Next month'));
      const month = prev.locator('+ span');
      const initial = await month.textContent();
      await prev.focus();
      await page.keyboard.press('Enter');
      await frame();
      await focus(prev);
      ensure(await month.textContent() !== initial, 'Mês anterior não mudou');
      await reflow();
      await page.keyboard.press('Tab');
      await focus(next);
      await page.keyboard.press('Enter');
      await frame();
      await focus(next);
      same(await month.textContent(), initial, 'Mês restaurado');
      await attr(day, 'pressed', true);
      // O dia 11 não tem atividade. Clique físico no centro, após conferir o hit-test.
      const empty = page.locator('button[aria-disabled="true"][aria-pressed]').filter({ has: text('11') });
      await attr(empty, 'pressed', false);
      const before = await events.allTextContents();
      const unchanged = async action => {
        await frame();
        await focus(empty);
        await attr(empty, 'disabled', true);
        const pressed = await attr(empty, 'pressed', false);
        await attr(day, 'pressed', true);
        const selected = await fixture.locator('button[aria-disabled][aria-pressed="true"] > span:first-child').allTextContents();
        same(selected, ['10'], `Seleção após ${action}`);
        same(await heading.textContent(), dayTitle, `Título após ${action}`);
        const rows = await events.allTextContents();
        same(rows, before, `Eventos após ${action}`);
        return { pressed, selected: selected[0], events: rows.length };
      };
      await empty.scrollIntoViewIfNeeded();
      const point = await empty.evaluate(el => {
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        if (!el.contains(document.elementFromPoint(x, y))) throw new Error('Dia vazio encoberto');
        return { x, y };
      });
      await page.mouse.click(point.x, point.y);
      const emptyActions = { click: await unchanged('click') };
      await page.keyboard.press('Enter');
      emptyActions.Enter = await unchanged('Enter');
      await reflow();
      return { zeroPressed, dayPressed, emptyPressed: emptyActions.Enter.pressed, emptyActions, targets,
        date, events: await events.count(), calls: await calls(calendar30, 'financial-calendar?days=7', calendar30) };
    });

    await scenario('dividas/expansao-teclado', async () => {
      await mount('debt', tr('Painel de Dívidas', 'Panel de Deudas', 'Debt Overview'));
      const chart = await charts('pie');
      const toggle = label => page.locator('button[aria-expanded]').filter({ has: text(label) });
      const cards = toggle(tr('Cartões de Crédito', 'Tarjetas de Crédito', 'Credit Cards'));
      await money(cards.locator('p.tabular-nums'), 1500);
      await tabTo(cards);
      await page.keyboard.press('Enter');
      await text('Cartão A').waitFor();
      await focus(cards);
      const expanded = await attr(cards, 'expanded', true);
      await reflow();
      await page.keyboard.press('Enter');
      await text('Cartão A').waitFor({ state: 'detached' });
      await focus(cards);
      const collapsed = await attr(cards, 'expanded', false);
      const disabled = await attr(toggle(tr('Consórcios', 'Consorcios', 'Consortiums')), 'disabled', true);
      return { chart, expanded, collapsed, disabled, calls: await calls('debts') };
    });

    await scenario('relatorios/abas-teclado', async () => {
      await mount('reports', tr('Relatórios Financeiros', 'Informes Financieros', 'Financial Reports'));
      const month = tr('Visão Mensal', 'Vista Mensual', 'Monthly View');
      const list = await control('list', tr('Detalhamento mensal', 'Detalle mensual', 'Monthly breakdown'));
      const before = await charts('bar');
      await tabTo(await control('tab', month), 15);
      await page.keyboard.press('ArrowRight');
      await text(tr('Top Categorias de Despesa', 'Top Categorías de Gasto', 'Top Expense Categories')).waitFor();
      const analysis = await selected(tr('Análise', 'Análisis', 'Analysis'));
      const metrics = page.locator(`dl[aria-label="${tr('Indicadores do relatório', 'Indicadores del informe', 'Report indicators')}"]`);
      await money(text(tr('Ticket médio', 'Ticket promedio', 'Average ticket'), metrics).locator('+ dd'), 250);
      await page.keyboard.press('ArrowLeft');
      await list.waitFor();
      const monthly = await selected(month);
      const rows = await list.getByRole('listitem').count();
      same(rows, 2, 'Meses do relatório');
      return { before, after: await charts('bar'), rows, analysis, monthly, calls: await calls('reports?months=6') };
    });

    await scenario('despesas/periodo-categoria-zero', async () => {
      await mount('expense', tr('Detalhamento de despesas', 'Detalle de gastos', 'Expense breakdown'));
      const total = text(tr('Total de despesas', 'Total de gastos', 'Total expenses')).locator('+ p');
      await money(total, 1800);
      const chart = await charts('pie');
      const housing = page.locator('button[aria-expanded]').filter({ has: text('Moradia') });
      await tabTo(housing);
      await page.keyboard.press('Enter');
      await text(tr('Estimativa mensal pela participação da categoria', 'Estimación mensual por participación de la categoría', 'Monthly estimate by category share')).waitFor();
      await focus(housing);
      const expanded = await attr(housing, 'expanded', true);
      const detail = await charts('pie', 'bar');
      const month = await button(tr('Mês atual', 'Mes actual', 'Current month'));
      await month.click();
      await text(tr('Nenhuma categoria com despesas para exibir.', 'Ninguna categoría con gastos para mostrar.', 'No categories with expenses to display.')).waitFor();
      const pressed = await attr(month, 'pressed', true);
      await money(total, 0);
      return { chart, detail, expanded, pressed, emptyCharts: await charts(), calls: await calls('expense-breakdown?months=6', 'expense-breakdown?months=1') };
    });

    await scenario('timeline/dia-expansao', async () => {
      await mount('timeline', tr('Linha do tempo', 'Línea de tiempo', 'Spending timeline'));
      const days = page.locator('li > button[aria-expanded]');
      same(await days.count(), 2, 'Dias na linha do tempo');
      const day = days.filter({ has: text(tr('2 movimentos', '2 movimientos', '2 entries')) });
      await tabTo(day);
      await page.keyboard.press('Enter');
      await text('Freela Timeline').waitFor();
      await text('Padaria Timeline').waitFor();
      await focus(day);
      const expanded = await attr(day, 'expanded', true);
      const empty = days.filter({ has: text(tr('Sem movimentações', 'Sin movimientos', 'No activity')) });
      await empty.waitFor();
      const points = await fixture.locator('div[title][style*="height"]').count();
      same(points, 2, 'Barras diárias');
      return { expanded, points, empty: await attr(empty, 'expanded', false), calls: await calls('timeline?days=30') };
    });

    await scenario('analises/abas-filtro', async () => {
      await mount('analytics', tr('Análise de Transações', 'Análisis de Transacciones', 'Transaction Analytics'));
      const total = text(tr('Total de Transações', 'Total de Transacciones', 'Total Transactions')).locator('+ dd');
      same(await total.innerText(), '12', 'Todas as transações');
      const expenses = await button(tr('Despesas', 'Gastos', 'Expenses'));
      await expenses.click();
      await total.filter({ hasText: /^6$/ }).waitFor();
      const pressed = await attr(expenses, 'pressed', true);
      await money(text(tr('Ticket Médio', 'Ticket Promedio', 'Average Ticket')).locator('+ dd'), 300);
      const overview = tr('Visão Geral', 'Resumen General', 'Overview');
      await tabTo(await control('tab', overview));
      await selected(overview);
      await page.keyboard.press('ArrowRight');
      await text(tr('Distribuição por Valor', 'Distribución por Monto', 'Distribution by Amount')).waitFor();
      const distribution = await selected(tr('Distribuição', 'Distribución', 'Distribution'));
      const weekday = await charts('bar');
      await page.keyboard.press('ArrowRight');
      await text(tr('Top 5 Estabelecimentos', 'Top 5 Establecimientos', 'Top 5 Merchants')).waitFor();
      const patterns = await selected(tr('Padrões', 'Patrones', 'Patterns'));
      await text('Mercado QA').waitFor();
      return { pressed, distribution, patterns, weekday, daily: await charts('bar'), calls: await calls('transaction-analytics?months=6', 'transaction-analytics?months=6&type=EXPENSE') };
    });

    await scenario('vencimentos/disclosure-mascara', async () => {
      const due = tr('A pagar', 'Por pagar', 'To pay');
      await mount('bills', due);
      const region = await control('region', tr('Próximos vencimentos', 'Próximos vencimientos', 'Upcoming bills'));
      await region.getByRole('heading', { level: 2, name: due, exact: true }).waitFor();
      const trigger = await button(tr('Ver agenda', 'Ver agenda', 'View schedule'), region);
      const open = async () => {
        await trigger.click();
        const dialog = await control('dialog', tr('Agenda', 'Agenda', 'Schedule'));
        await reflow(dialog);
        return dialog;
      };
      const close = async () => {
        await page.keyboard.press('Escape');
        await page.locator('[role="dialog"]').waitFor({ state: 'detached' });
        await frame();
        await focus(trigger);
      };
      const rows = [
        ['due-recurring-b-1', 'Conta Vencida QA', '2026-11-10', 100, { view: 'dashboard', tool: 'recurring', id: 'b-1' }],
        ['due-card-card-b-2', 'Fatura Cartão QA', '2026-11-14', 250, { view: 'cards', id: 'b-2' }],
      ];
      const row = (root, id) => root.locator(`li button[data-quiet-focus="${id}"]:visible`);
      const mask = 'R$ ••••••';
      const audit = async (root, hidden) => {
        same(await root.getByRole('listitem').count(), 2, 'Linhas visíveis');
        for (const [id, title, date, amount] of rows) {
          const item = row(root, id);
          ensure(await item.isEnabled() && (await item.innerText()).includes(title), `Origem indisponível: ${id}`);
          same(await item.locator('time').getAttribute('datetime'), date, id);
          const value = item.locator('.quiet-amount');
          if (hidden) same(await value.textContent(), mask, id);
          else await money(value, amount);
        }
        if (hidden) {
          const content = await root.evaluate(el => [el.textContent, ...[...el.querySelectorAll('*')].flatMap(n => [...n.attributes].filter(a => /^(aria-|title|value|alt)/.test(a.name)).map(a => a.value))].join(' '));
          const snapshot = await root.ariaSnapshot();
          ensure(!/(?:100|250|350)[.,]00|4321/.test(content + snapshot) && snapshot.includes(mask), `Vazamento na agenda: ${snapshot}`);
          ensure((await root.locator('.quiet-amount').allTextContents()).every(v => v === mask), 'Total não mascarado');
        }
        await reflow(root);
        return root.getByRole('listitem').count();
      };
      const totals = [tr('Até o fim da semana, incluindo atrasados', 'Hasta el fin de semana, incluyendo atrasados', 'Through end of week, including overdue'),
        tr('Até o fim do mês, incluindo atrasados', 'Hasta el fin de mes, incluyendo atrasados', 'Through end of month, including overdue'),
        tr('Atrasados e próximos 30 dias', 'Atrasados y próximos 30 días', 'Overdue and next 30 days')];
      const phases = [];
      for (const hidden of [false, true, false]) {
        const preview = await audit(region, hidden);
        const dialog = await open();
        const details = await audit(dialog, hidden);
        await dialog.getByRole('heading', { name: tr('Totais de vencimentos', 'Totales de vencimientos', 'Bill totals'), level: 3, exact: true }).waitFor();
        for (const label of totals) {
          const amount = text(`${label} (2)`, dialog).locator('+ dd');
          await amount.waitFor();
          if (hidden) same(await amount.innerText(), mask, label);
          else await money(amount, 350);
        }
        phases.push({ preview, details, masked: await dialog.locator('dd').filter({ hasText: mask }).count() });
        await close();
        if (phases.length < 3) await (await button(hidden ? tr('Mostrar valores', 'Mostrar importes', 'Show amounts') : tr('Ocultar valores', 'Ocultar importes', 'Hide amounts'))).click();
      }
      const dialog = await open();
      const refresh = await button(tr('Atualizar vencimentos', 'Actualizar vencimientos', 'Refresh bills'), dialog);
      await page.evaluate(() => { window.qa.unavailable = true; });
      await refresh.click();
      await text(tr('Não foi possível carregar os próximos pagamentos.', 'No fue posible cargar los próximos pagos.', 'Could not load upcoming payments.'), dialog.getByRole('alert')).waitFor();
      same(await dialog.getByRole('listitem').count(), 0, 'Dados antigos após 503');
      await reflow(dialog);
      await page.evaluate(() => { window.qa.unavailable = false; });
      await (await button(tr('Tentar novamente', 'Intentar de nuevo', 'Try again'), dialog)).click();
      await row(dialog, rows[0][0]).waitFor();
      await audit(dialog, false);
      await close();
      const targets = [];
      for (const [id, , , , expected] of rows) {
        await row(await open(), id).click();
        await page.locator('[role="dialog"]').waitFor({ state: 'detached' });
        await frame();
        const target = await page.evaluate(() => window.qa.target());
        same(target, expected, 'Destino do vencimento');
        targets.push(target);
      }
      return { phases, targets, calls: await calls('upcoming-bills', 'upcoming-bills', 'upcoming-bills') };
    });
  },
});
