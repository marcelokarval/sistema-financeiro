import { runQuiet } from './quiet-qa-support.mjs';

function installFixture() {
  const accounts = [
    { id: 'a1', name: 'Conta Corrente', type: 'BANK', balance: 5400, color: '#22c55e', icon: 'wallet', isActive: true },
  ];
  const cards = [
    { id: 'c1', name: 'Cartão Principal', type: 'CREDIT', brand: 'VISA', lastFourDigits: '4321', creditLimit: 6000, currentBalance: 750, color: '#8b5cf6', closingDay: 5, dueDay: 15, flag: 'Banco QA' },
    { id: 'c2', name: 'Cartão Débito QA', type: 'DEBIT', brand: 'ELO', lastFourDigits: '9876', creditLimit: 0, currentBalance: 0, color: '#0ea5e9', closingDay: 1, dueDay: 10, flag: 'Banco Débito' },
  ];
  const categories = [
    { id: 'cat1', name: 'Alimentação', type: 'EXPENSE', color: '#22c55e', icon: 'utensils', _count: { transactions: 1, purchases: 1 } },
  ];
  const transactions = [
    { id: 't1', type: 'INCOME', amount: 3000, description: 'Salário QA', date: '2026-11-10T12:00:00.000Z', accountId: 'a1', categoryId: 'cat1' },
  ];
  const purchases = [
    { id: 'p1', merchant: 'Mercado QA', totalAmount: 250, date: '2026-11-12', cardId: 'c1', card: cards[0], categoryId: 'cat1', category: categories[0], items: [{ id: 'i1', name: 'Item QA', quantity: 1, unitPrice: 250, totalPrice: 250 }] },
  ];
  const debitPurchases = [
    { id: 'p2', merchant: 'Padaria Débito QA', totalAmount: 45, date: '2026-11-15', cardId: 'c2', card: cards[1], categoryId: 'cat1', category: categories[0], items: [{ id: 'i2', name: 'Café QA', quantity: 1, unitPrice: 45, totalPrice: 45 }] },
  ];
  const investments = [
    { id: 'inv1', name: 'Tesouro QA', type: 'CDB', investedAmount: 4000, currentBalance: 4400, yieldRate: 10 },
  ];
  const goals = [
    { id: 'g1', name: 'Reserva QA', type: 'EMERGENCY_FUND', targetAmount: 10000, currentAmount: 3500, yieldRate: 12.5, isCompleted: false, color: '#10b981' },
  ];

  const qa = (window.qa = { unexpected: [], calls: [], plans: [] });
  // Uma atualização externa após o caso vazio, sem criar ou pagar pelo formulário.
  qa.receivePlan = () => {
    const dueDate = '2030-06-12T12:00:00.000Z';
    qa.plans = [{
      id: 'plan1', description: 'Plano QA', type: 'FINANCING', status: 'ACTIVE', isActive: true,
      startDate: dueDate, totalAmount: 275, monthlyValue: 275, installmentCount: 1,
      interestRate: 0, paidInstallments: 0, cardId: null, categoryId: null,
      metrics: { paidAmount: 0, remainingAmount: 275, overdueCount: 0 },
      nextInstallment: { id: 'due1', dueDate, amount: 275, installmentNumber: 1 },
      installments: [{ id: 'due1', installmentPlanId: 'plan1', number: 1, dueDate, amount: 275, paidDate: null, status: 'PENDING' }],
    }];
  };

  window.fetch = async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input?.url ?? '';
    const url = rawUrl.replace(/^https:\/\/finance-qa\.invalid/, '');
    const method = (init?.method ?? 'GET').toUpperCase();
    qa.calls.push(`${method} ${url}`);
    if (method !== 'GET') { qa.unexpected.push(`${method} ${url}`); return Response.json({}, { status: 405 }); }
    if (url.startsWith('/api/dashboard')) {
      return Response.json({
        totalBalance: 5400,
        totalCardBalance: 750,
        totalCardLimit: 6000,
        monthIncome: 3000,
        monthExpense: 250,
        monthlyTrend: [{ month: 'nov. de 26', income: 3000, expense: 250 }],
        accountBalances: [{ accountId: 'a1', accountName: 'Conta Corrente', accountColor: '#22c55e', balance: 5400 }],
        expenseByCategory: [{ categoryId: 'cat1', categoryName: 'Alimentação', categoryColor: '#22c55e', total: 250 }],
        recentTransactions: transactions,
        recentPurchases: purchases,
      });
    }
    if (url.startsWith('/api/accounts')) return Response.json(accounts);
    if (url.startsWith('/api/cards')) return Response.json(cards);
    if (url.startsWith('/api/categories')) return Response.json(categories);
    if (url.startsWith('/api/transactions')) return Response.json(transactions);
    if (url.startsWith('/api/purchases')) {
      if (url.includes('cardId=c2')) return Response.json(debitPurchases);
      return Response.json([...purchases, ...debitPurchases]);
    }
    if (url.startsWith('/api/investments/transactions')) return Response.json([]);
    if (url.startsWith('/api/investments')) return Response.json(investments);
    if (url === '/api/installments') return Response.json(qa.plans);
    if (url === '/api/installments?id=plan1' && qa.plans.length) return Response.json(qa.plans[0]);
    if (url.startsWith('/api/consortiums')) return Response.json([]);
    if (url.startsWith('/api/savings-challenge')) {
      return Response.json({
        currentMonthSavings: 2750, dailyAverageExpense: 25, projectedMonthExpense: 750, projectedSavings: 2250,
        savingsRate: 91.7, daysRemaining: 10, daysInMonth: 30, daysElapsed: 20, income: 3000,
        totalExpenses: 250, todaySpending: 0, dailyTarget: 35, challengeTargets: [],
      });
    }
    if (url.startsWith('/api/savings')) return Response.json(goals);
    if (url.startsWith('/api/recurring')) return Response.json([]);
    if (url.startsWith('/api/budget-goals')) return Response.json([]);
    if (url.startsWith('/api/budgets')) return Response.json([]);
    if (url.startsWith('/api/monthly-budgets')) return Response.json({ budgets: [] });
    if (url.startsWith('/api/insights')) return Response.json([]);
    if (url.startsWith('/api/quick-stats')) {
      return Response.json({
        current: { totalBalance: 5400, cardDebt: 750, investments: 4400, savingsGoals: 3500, netWorth: 12550, monthlyIncome: 3000, monthlyExpense: 250, monthlySavings: 2750, savingsRate: 91.7 },
        sparklines: { balance: [5000, 5400], income: [2800, 3000], expense: [200, 250] },
        changes: { incomeVsLastMonth: 7.1, expenseVsLastMonth: 25.0, savingsVsLastMonth: 5.8 },
      });
    }
    if (url.startsWith('/api/upcoming-bills')) {
      return Response.json({ bills: [], summary: { thisMonth: { count: 0, amount: 0 }, thisWeek: { count: 0, amount: 0 }, totalAmount: 0 } });
    }
    if (url.startsWith('/api/forecast')) {
      return Response.json({ forecastMonths: [{ month: 'dez/26', projectedIncome: 3000, projectedExpense: 250, projectedNet: 2750, confidence: 80 }], topExpenseCategories: [], riskAlerts: [], trendDirection: 'improving' });
    }
    if (url.startsWith('/api/balance-projection')) {
      return Response.json({ accounts: [], monthLabels: [], totalCurrentBalance: 5400, totalProjected: 8150, averageMonthlySavings: 2750, savingsRate: 91.7, riskLevel: 'low', months: 6 });
    }
    if (url.startsWith('/api/timeline')) return Response.json([]);
    if (url.startsWith('/api/expense-breakdown')) {
      return Response.json({
        categories: [{ categoryId: 'cat1', categoryName: 'Alimentação', categoryColor: '#22c55e', total: 250, percentage: 100, count: 1 }],
        totalExpense: 250,
        topCategory: { categoryId: 'cat1', categoryName: 'Alimentação', categoryColor: '#22c55e', total: 250, percentage: 100 },
        monthlyData: [],
      });
    }
    if (url.startsWith('/api/networth')) {
      return Response.json({
        monthlyData: [
          { month: 'out', netWorth: 11800, assets: 12550, liabilities: 750, changePercent: 4.5, changeAmount: 500 },
          { month: 'nov', netWorth: 12550, assets: 13300, liabilities: 750, changePercent: 6.4, changeAmount: 750 },
        ],
      });
    }
    if (url.startsWith('/api/debts')) return Response.json({ totalDebt: 750, cardsDebt: 750, installmentDebt: 0, consortiumDebt: 0, debtToIncomeRatio: 25, monthlyIncome: 3000, cards: [], installments: [], consortiums: [] });
    if (url.startsWith('/api/financial-calendar')) return Response.json({ days: [], summary: { totalUpcoming: 0, totalBills: 0, totalIncome: 0, totalExpense: 0, upcomingBiggestExpense: null, nextPaymentDate: null } });
    if (url.startsWith('/api/reports')) {
      return Response.json({
        monthlyData: [
          { month: 'out', income: 2800, expense: 200, net: 2600, transactionCount: 2, purchaseCount: 1, avgDailySpend: 10, savingsRate: 92.8 },
          { month: 'nov', income: 3000, expense: 250, net: 2750, transactionCount: 2, purchaseCount: 1, avgDailySpend: 12.5, savingsRate: 91.7 },
        ],
        topExpenseCategory: { name: 'Alimentação', color: '#22c55e', total: 250, count: 1 },
        topCategories: [{ name: 'Alimentação', color: '#22c55e', total: 250, count: 1 }],
        avgDailySpend: 12.5,
        highestExpense: { id: 'p1', description: 'Mercado QA', amount: 250, date: '2026-11-12' },
        lowestIncome: { id: 't1', description: 'Salário QA', amount: 3000, date: '2026-11-10' },
        savingsRateTrend: [{ month: 'nov', rate: 91.7 }],
        ticketMedio: 250,
      });
    }
    if (url.startsWith('/api/transaction-analytics')) {
      return Response.json({
        overview: { totalTransactions: 1, totalIncome: 3000, totalExpense: 250, averagePerTransaction: 1625, highestTransaction: null, lowestTransaction: null, mostFrequentCategory: null, weekdayBreakdown: [{ day: 'Seg', income: 3000, expense: 250, count: 2 }] },
        monthlyComparison: [
          { month: 'out/26', income: 2800, expense: 200, net: 2600, count: 4, avgPerTx: 750 },
          { month: 'nov/26', income: 3000, expense: 250, net: 2750, count: 2, avgPerTx: 1625 },
        ],
        topMerchants: [{ name: 'Mercado QA', count: 1, total: 250, category: 'Alimentação' }],
        amountDistribution: [{ range: '0-500', count: 1, percentage: 100 }],
        dailyPattern: [{ hour: '10h', count: 2 }],
      });
    }
    if (url.startsWith('/api/goals-dashboard')) return Response.json({ summary: { totalGoals: 0, completedGoals: 0, inProgressGoals: 0, totalTargetAmount: 0, totalCurrentAmount: 0, overallProgress: 0, estimatedCompletion: null }, budgetGoals: [], savingsGoals: [], investments: [] });
    if (url.startsWith('/api/financial-health')) return Response.json({ score: 85, pillars: [] });
    if (url.startsWith('/api/achievements')) return Response.json({ achievements: [] });
    if (url.startsWith('/api/notifications')) return Response.json([]);
    if (url.startsWith('/api/search')) return Response.json({ transactions: [], purchases: [], accounts: [], cards: [], categories: [], investments: [], installmentPlans: [], savingsGoals: [] });
    qa.unexpected.push(`${method} ${url}`);
    return Response.json([]);
  };

}

const entry = `
  import Page from '@/app/page';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { Toaster } from 'sonner';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';

  (${installFixture.toString()})();
  const { theme, locale } = window.quietCell;
  window.qa.view = () => useAppStore.getState().currentView;
  window.qa.refresh = () => useAppStore.getState().refresh();
  createRoot(document.getElementById('root')).render(
    <ThemeProvider attribute="class" forcedTheme={theme} disableTransitionOnChange>
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)} onRefresh={() => {}}>
        <Page /><Toaster theme={theme} />
      </AppIntlProvider>
    </ThemeProvider>
  );
`;

const plugins = [{
  name: 'fixture-quiet-i18n',
  setup(build) {
    build.onLoad({ filter: /\/use-realtime\.ts$/ }, () => ({
      contents: 'export function useRealtime() { return { isConnected: true, refreshCounter: 0, reconnect: () => {} }; }',
      loader: 'ts',
    }));
  },
}];

const cases = [
  'resumo', 'privacidade', 'detalhes', 'padroes', 'periodo', 'relatorios', 'recibos',
  'accounts', 'cards', 'purchases', 'categories', 'investments', 'installments',
  'consortiums', 'savings', 'atividade', 'assistente', 'idioma', 'lancamento',
];

const run = async (page, { locale, lang, width }, { scenario, ensure, control, focus, money }) => {
  const tr = (pt, es, en) => ({ pt, es, en })[locale];
  const mobile = width <= 390;
  if (width === 390) await page.setViewportSize({ width, height: 844 });
  const main = page.getByRole('main');
  const header = page.getByRole('banner');
  const details = main.locator('#summary-details');
  const disclosure = details.locator(':scope > summary');
  const widget = details.locator('[aria-labelledby="quiet-quick-stats"]');
  const button = (name, within = page) => control('button', name, within);
  const text = (within, value) => within.getByText(value, { exact: true }).waitFor({ state: 'visible' });
  const brl = (amount, tag = lang) => new Intl.NumberFormat(tag, { style: 'currency', currency: 'BRL' }).format(amount);
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const calls = () => page.evaluate(() => window.qa.calls.slice());
  const closeForm = tr('Fechar formulário', 'Cerrar formulario', 'Close form');
  const summaryTitle = { pt: 'Resumo financeiro', es: 'Resumen financiero', en: 'Financial overview' };
  const nav = {
    dashboard: ['#resumo', tr('Resumo', 'Resumen', 'Overview'), summaryTitle[locale]],
    accounts: ['#contas', tr('Contas', 'Cuentas', 'Accounts')],
    cards: ['#cartoes', tr('Cartões', 'Tarjetas', 'Cards')],
    purchases: ['#compras', tr('Compras', 'Compras', 'Purchases')],
    categories: ['#categorias', tr('Categorias', 'Categorías', 'Categories')],
    investments: ['#investimentos', tr('Investimentos', 'Inversiones', 'Investments')],
    installments: ['#parcelas', tr('Parcelas', 'Cuotas', 'Installments'), tr('Parcelas e financiamentos', 'Cuotas y financiamientos', 'Installments & financing')],
    consortiums: ['#consorcios', tr('Consórcios', 'Consorcios', 'Consortiums')],
    savings: ['#caixinhas', tr('Caixinhas', 'Ahorros', 'Savings'), tr('Caixinhas', 'Alcancías', 'Savings Boxes')],
  };
  const audit = async () => {
    await frame();
    const probe = await page.evaluate(() => {
      const doc = document.documentElement;
      const containers = [...document.querySelectorAll('main, [role="dialog"], dialog[open], [data-slot="finance-dialog-body"]')];
      return {
        wide: doc.scrollWidth > innerWidth || containers.some(n => n.scrollWidth > n.clientWidth),
        alerts: [...document.querySelectorAll('[role="alert"]')].map(n => n.innerText),
        body: document.body.innerText,
      };
    });
    ensure(!probe.wide, 'Largura excedida');
    ensure(!probe.alerts.length, `Alerta inesperado: ${JSON.stringify(probe.alerts)}`);
    ensure(!/MISSING_MESSAGE|INVALID_MESSAGE|\b(?:shell|shared|dashboard|accounts|cards|purchases|categories|receipts|investments|installments|consortiums|savings|goals|analytics|notifications|advisor)\.[a-zA-Z]+\.[a-zA-Z]+/.test(probe.body), 'Chave sem tradução');
    ensure(!/€|(?:^|\s)\$\s*\d/.test(probe.body), 'Moeda estrangeira');
  };
  const dialog = async name => {
    const portal = await control('dialog', name);
    await portal.locator(':focus').waitFor();
    await audit();
    return portal;
  };
  const closed = async (portal, origin) => {
    await portal.waitFor({ state: 'detached' });
    await origin.and(page.locator(':focus')).waitFor();
    await focus(origin);
    await audit();
  };
  const openMore = async () => {
    const mobileNav = await control('navigation', tr('Navegação móvel', 'Navegación móvil', 'Mobile navigation'));
    const more = mobileNav.locator('button[aria-haspopup="dialog"]');
    const current = await page.evaluate(() => window.qa.view());
    const prefix = tr('Mais', 'Más', 'More');
    const suffix = tr('(página atual)', '(página actual)', '(current page)');
    const expectedName = ['dashboard', 'accounts', 'cards', 'purchases'].includes(current) ? prefix : `${prefix}: ${nav[current][1]} ${suffix}`;
    ensure((await more.textContent()).trim() === expectedName, `Rótulo de Mais: ${await more.textContent()}`);
    await more.click();
    return dialog(tr('Mais destinos', 'Más destinos', 'More destinations'));
  };
  const destination = async (id, navigate = true) => {
    const [hash, name, title = name] = nav[id];
    if (navigate) {
      const menu = mobile ? await openMore() : page.locator('#desktop-navigation');
      const target = await button(name, menu);
      if (mobile) ensure(await target.getAttribute('data-quiet-destination') === id, `Destino ${id}`);
      await target.click();
      if (mobile) await menu.waitFor({ state: 'detached' });
    }
    const heading = main.getByRole('heading', { level: 1, name: title, exact: true });
    await heading.waitFor();
    await frame();
    const observed = await page.evaluate(() => ({ id: window.qa.view(), hash: location.hash, h1: document.querySelectorAll('main h1').length }));
    ensure(observed.id === id && observed.hash === hash && observed.h1 === 1, `Destino incorreto: ${JSON.stringify(observed)}`);
    ensure((await page.title()).startsWith(`${name} · `), `Título do documento: ${await page.title()}`);
    return observed;
  };
  const balance = main.locator('section[aria-busy="false"] dl > dt + dd > span');
  const newEntry = tr('Nova transação', 'Nueva transacción', 'New transaction');
  await scenario('resumo', async () => {
    const observed = await destination('dashboard', false);
    await text(main.locator('#agenda'), tr('Nenhum pagamento pendente no recorte.', 'Ningún pago pendiente en el período.', 'No pending payments in this window.'));
    await text(main.locator('section[aria-busy="false"] dl'), tr('Saldo em contas', 'Saldo en cuentas', 'Account balance'));
    await money(balance, 5400);
    const height = await header.evaluate(el => el.getBoundingClientRect().height);
    ensure(height > 0 && (!mobile || height <= 76), `#7 Cabeçalho: ${height}px`);
    await audit();
    return { ...observed, agenda: (await calls()).filter(c => c === 'GET /api/upcoming-bills') };
  });

  // #3: uma série não pode substituir outra, mesmo com dez wrappers no DOM.
  const captions = {
    balance: tr('Histórico do saldo', 'Historial del saldo', 'Balance history'),
    income: tr('Histórico de receitas', 'Historial de ingresos', 'Income history'),
    expense: tr('Histórico de despesas', 'Historial de gastos', 'Expense history'),
    savings: tr('Variação do saldo (estimativa)', 'Variación del saldo (estimación)', 'Balance change (estimate)'),
    investments: tr('Estimativa sem histórico de investimentos', 'Estimación sin historial de inversiones', 'Estimate without investment history'),
    debt: tr('Proporção das despesas (estimativa da dívida)', 'Proporción de gastos (estimación de deuda)', 'Expense ratio (debt estimate)'),
  };
  const panels = {
    'quiet-forecast': tr('Previsão de fluxo de caixa', 'Previsión de flujo de caja', 'Cash flow forecast'),
    'quiet-expense-breakdown': tr('Detalhamento de despesas', 'Detalle de gastos', 'Expense breakdown'),
    'networth-evolution-heading': tr('Evolução Patrimonial', 'Evolución Patrimonial', 'Net Worth Evolution'),
    'debt-overview-heading': tr('Painel de Dívidas', 'Panel de Deudas', 'Debt Overview'),
  };
  const expected = [...Object.keys(captions), ...Object.keys(panels)].sort();
  const moneyPattern = /(?:R\$|BRL)\s*[+−-]?\s*\d|\d[\d.,]*\s*BRL/;
  const sensitive = /5[.,]?400|12[.,]?550|2[.,]?750|11[.,]?800|91[.,]7|\d[\d.,]*\s*%/;
  const toggle = header.locator('button[aria-keyshortcuts="V"]');
  const inspect = async (visible, open = true) => {
    await widget.waitFor({ state: visible ? 'visible' : 'detached' });
    await audit();
    ensure(await details.evaluate(el => el.open) === open, '#3 Estado dos detalhes');
    const name = visible ? tr('Ocultar valores', 'Ocultar importes', 'Hide amounts') : tr('Mostrar valores', 'Mostrar importes', 'Show amounts');
    ensure(await toggle.isVisible() && await toggle.isEnabled() && await toggle.getAttribute('aria-label') === name, `#3 Controle ${name}`);
    if (!visible) {
      const hidden = await page.evaluate(() => {
        const attrs = ['aria-valuetext', 'aria-label', 'aria-description', 'aria-valuenow', 'title', 'alt'];
        return {
          charts: document.querySelectorAll('.recharts-wrapper').length,
          measurement: document.getElementById('recharts_measurement_span')?.textContent,
          text: document.body.innerText,
          attributes: [...document.querySelectorAll(attrs.map(key => `[${key}]`).join(','))].map(el => attrs.map(key => el.getAttribute(key)).join(' ')).join(' '),
        };
      });
      ensure(hidden.charts === 0 && !hidden.measurement, '#3 Gráfico ou medição sob máscara');
      const tree = await page.locator('body').ariaSnapshot();
      ensure(hidden.text.includes('••••••') && tree.includes('••••••'), '#3 Máscara ausente');
      for (const [surface, value] of Object.entries({ texto: hidden.text, atributos: hidden.attributes, acessibilidade: tree })) {
        ensure(!moneyPattern.test(value) && !sensitive.test(value), `#3 Valor exposto em ${surface}`);
      }
      return { count: hidden.charts, masked: tree.includes('••••••'), measurement: Boolean(hidden.measurement) };
    }
    const wrappers = page.locator('.recharts-wrapper');
    await page.waitForFunction(() => {
      const charts = [...document.querySelectorAll('#summary-details .recharts-wrapper')];
      return charts.length === 10 && charts.every(el => el.clientWidth && el.clientHeight && el.querySelector('svg.recharts-surface')) && !document.querySelector('#summary-details [aria-busy="true"]');
    }).catch(async error => { throw new Error(`#3 Gráficos não estabilizados (${await wrappers.count()}/10): ${error.message}`); });
    const inventory = await wrappers.evaluateAll(nodes => nodes.map(el => ({
      panel: el.closest('section[aria-labelledby]')?.getAttribute('aria-labelledby'),
      caption: el.closest('figure')?.querySelector('figcaption')?.innerText,
    })));
    const ids = inventory.map(({ panel, caption }) => panel === 'quiet-quick-stats'
      ? Object.keys(captions).find(id => captions[id] === caption) : panel).sort();
    ensure(JSON.stringify(ids) === JSON.stringify(expected), `#3 Conjunto incorreto: ${JSON.stringify(inventory)}`);
    const snapshot = async () => {
      await frame();
      return details.ariaSnapshot();
    };
    let tree = await snapshot();
    for (let i = 0; i < 10; i++) {
      const next = await snapshot();
      if (next === tree) break;
      ensure(i !== 9, '#3 Conteúdo acessível instável');
      tree = next;
    }
    for (const title of [...Object.values(captions), ...Object.values(panels)]) ensure(tree.includes(title), `#3 Inacessível: ${title}`);
    ensure(moneyPattern.test(await widget.innerText()) && moneyPattern.test(await widget.ariaSnapshot()), '#3 Valor inacessível');
    return { count: inventory.length, ids, tree };
  };
  await scenario('privacidade', async () => {
    await text(details, tr('Mais detalhes financeiros', 'Más detalles financieros', 'More financial details'));
    await disclosure.click();
    const { tree, ...before } = await inspect(true);
    await toggle.click();
    const hidden = await inspect(false);
    await disclosure.click();
    const collapsed = await inspect(false, false);
    await disclosure.click();
    const reopened = await inspect(false);
    await toggle.click();
    const { tree: after, ...restored } = await inspect(true);
    const sameTree = tree === after;
    ensure(sameTree && JSON.stringify(before) === JSON.stringify(restored), '#3 Restauração parcial dos detalhes');
    await disclosure.click();
    return { before, hidden, collapsed, reopened, restored, sameTree };
  });
  await scenario('detalhes', async () => {
    await disclosure.click();
    const { count, ids } = await inspect(true);
    const goals = details.locator('[data-qa="quiet-goals-dashboard"]');
    await text(widget, tr('Taxa de economia: 91,7%', 'Tasa de ahorro: 91,7%', 'Savings rate: 91.7%'));
    const zeros = goals.getByText(tr('0 metas', '0 metas', '0 goals'), { exact: true });
    ensure(await zeros.count() === 2, '#19 Grupos de metas');
    for (const zero of await zeros.all()) ensure(await zero.isVisible(), '#19 Contagem oculta');
    await text(goals, tr('0 investimentos', '0 inversiones', '0 investments'));
    ensure((await details.innerText()).includes(tr('Metas de orçamento', 'Metas de presupuesto', 'Budget goals')), 'Orçamento ausente');
    return { count, ids, groups: await zeros.count() };
  });
  const tab = async (within, name) => {
    const target = await control('tab', name, within);
    await target.click();
    await focus(target);
    ensure(await target.getAttribute('aria-selected') === 'true', `Aba inativa: ${name}`);
    await audit();
    return control('tabpanel', name, within);
  };
  await scenario('padroes', async () => {
    const analytics = details.locator('[aria-labelledby="transaction-analytics-heading"]');
    await control('tabpanel', tr('Visão Geral', 'Resumen General', 'Overview'), analytics);
    await tab(analytics, tr('Distribuição', 'Distribución', 'Distribution'));
    const patterns = await tab(analytics, tr('Padrões', 'Patrones', 'Patterns'));
    await text(patterns, tr('Comparação Mensal', 'Comparación Mensual', 'Monthly Comparison'));
    const scroll = await control('region', tr('Comparação mensal de transações', 'Comparación mensual de transacciones', 'Monthly transaction comparison'), patterns);
    const table = scroll.locator('table');
    await table.waitFor();
    ensure(await scroll.evaluate(el => el.classList.contains('overflow-x-auto') && getComputedStyle(el).overflowX === 'auto' && el.tabIndex === 0), '#2 Tabela fora da região rolável');
    const rows = table.locator('tbody tr');
    ensure(await rows.count() === 2, '#2 Comparação incompleta');
    await audit();
    await disclosure.click();
    return { rows: await rows.count(), columns: await table.locator('th').count() };
  });
  await scenario('periodo', async () => {
    const picker = main.locator('[data-quiet-focus="period"]');
    const title = tr('Alterar período', 'Cambiar período', 'Change period');
    const month = tr('Este mês', 'Este mes', 'This month');
    const initial = await picker.innerText();
    await picker.click();
    const form = await dialog(title);
    ensure(await (await button(month, form)).getAttribute('aria-pressed') === 'true', 'Mês inicial');
    await form.getByLabel(tr('De', 'Desde', 'From'), { exact: true }).fill('2026-11-02');
    await form.getByLabel(tr('Até', 'Hasta', 'To'), { exact: true }).fill('2026-11-16');
    const offset = (await calls()).length;
    await (await button(tr('Filtrar', 'Filtrar', 'Filter'), form)).click();
    await closed(form, picker);
    const range = (await calls()).slice(offset).filter(call => call.startsWith('GET /api/dashboard?'));
    ensure(range.length === 1 && range[0] === 'GET /api/dashboard?from=2026-11-02&to=2026-11-16', `Intervalo: ${range}`);
    await text(picker, tr('02/11/2026 – 16/11/2026', '02/11/2026 – 16/11/2026', '11/02/2026 – 11/16/2026'));
    await picker.click();
    await (await button(month, await dialog(title))).click();
    await closed(form, picker);
    ensure(await picker.innerText() === initial, 'Mês não restaurado');
    return { range, restored: await picker.innerText() === initial };
  });
  const tool = async (name, title, exercise) => {
    const origin = await button(name, main);
    const id = await origin.getAttribute('data-quiet-focus');
    ensure(!await page.getByRole('heading', { name: title, exact: true, includeHidden: true }).count(), 'Ferramenta antecipada');
    const start = (await calls()).length;
    await origin.click();
    const panel = await dialog(name);
    await control('heading', title, panel);
    const facts = await exercise(panel);
    await audit();
    await (await button(tr('Fechar ferramenta', 'Cerrar herramienta', 'Close tool'), panel)).click();
    await closed(panel, origin);
    return { id, ...facts, reads: (await calls()).slice(start).filter(call => /^GET \/api\/(reports|transactions)\b/.test(call)) };
  };
  await scenario('relatorios', () => tool(tr('Relatórios', 'Informes', 'Reports'), tr('Relatórios Financeiros', 'Informes Financieros', 'Financial Reports'), async panel => {
    const monthly = await control('tabpanel', tr('Visão Mensal', 'Vista Mensual', 'Monthly View'), panel);
    const rows = await monthly.getByRole('listitem').count();
    ensure(rows === 2, 'Relatório mensal incompleto');
    await text(monthly, brl(3000));
    const analysis = await tab(panel, tr('Análise', 'Análisis', 'Analysis'));
    await text(analysis, brl(12.5));
    return { rows };
  }));
  await scenario('recibos', () => tool(tr('Recibos', 'Recibos', 'Receipts'), tr('Gerador de recibos', 'Generador de recibos', 'Receipt generator'), async panel => {
    await control('heading', tr('Origem do recibo', 'Origen del recibo', 'Receipt source'), panel);
    const picker = await control('combobox', tr('Selecionar registro recente', 'Seleccionar registro reciente', 'Select recent record'), panel);
    await picker.click();
    const item = await control('option', `Salário QA · ${brl(3000)}`);
    const record = (await item.innerText()).split(' · ')[0];
    await item.click();
    await focus(picker);
    ensure((await picker.innerText()).startsWith(`${record} · `), 'Recibo selecionado incorreto');
    return { record };
  }));
  // #17: o token e o retângulo são provas independentes. A altura desktop
  // pertence ao desenho Quiet; a exigência móvel de 44×44 não tem tolerância.
  const checkTarget = ({ id, rect, token, root }) => {
    const desktop = width === 1440;
    ensure(root === 16, `#17 raiz ${id}: ${root}px`);
    ensure(token.replace(/\s/g, '') === (desktop ? '2.4375rem' : 'max(44px,2.75rem)'), `#17 token ${id}: ${token}`);
    const message = `${id}: ${rect.width}×${rect.height}, ${token}, raiz ${root}`;
    ensure(rect.width >= 44, `#17 largura ${message}`);
    ensure(rect.height >= (desktop ? 39 : 44), `#17 altura ${message}`);
  };
  const filters = tr('Filtros', 'Filtros', 'Filters');
  const touch = async (state, names) => {
    await audit();
    const { token, root, viewport, targets } = await main.evaluate(el => {
      const css = getComputedStyle(document.documentElement);
      const nodes = [...el.querySelectorAll('button, summary, input[type="search"]')];
      return {
        token: css.getPropertyValue('--ds-target').trim(), root: parseFloat(css.fontSize),
        viewport: [innerWidth, innerHeight],
        targets: nodes.filter(n => n.checkVisibility({ visibilityProperty: true })).map(n => {
          const { width, height } = n.getBoundingClientRect();
          const label = n.getAttribute('aria-label') || n.innerText.trim();
          return { label, rect: { width, height }, tag: n.localName, controls: n.getAttribute('aria-controls') };
        }),
      };
    });
    ensure(viewport[0] === width && viewport[1] === (width === 390 ? 844 : 900), `#17 viewport ${viewport}`);
    const expectedNames = new Map(Object.entries(names).map(([id, name]) => [name, id]));
    ensure(expectedNames.size && expectedNames.size === Object.keys(names).length, `#17 Identidades ambíguas: ${state}`);
    const ids = [];
    for (const { label, rect, tag, controls } of targets) {
      const identity = controls === 'card-purchase-p2' ? controls : label;
      const id = expectedNames.get(identity);
      ensure(id, `#17 Controle inesperado ou duplicado: ${state} ${identity}`);
      const expectedTag = id === 'search' ? 'input' : id.startsWith('more-') || id === 'agenda' ? 'summary' : 'button';
      ensure(tag === expectedTag, `#17 Elemento incorreto: ${state}/${id}`);
      checkTarget({ id: `${state}/${id} (${label})`, rect, token, root });
      ids.push(id);
      expectedNames.delete(identity);
    }
    ensure(!expectedNames.size, `#17 Ausentes em ${state}: ${[...expectedNames.keys()]}`);
    // A largura varia com a tradução. A paridade compara as identidades medidas.
    return { viewport, token, root, ids: ids.sort() };
  };
  const more = async (row, label) => {
    const summary = row.locator('details > summary');
    ensure(await summary.getAttribute('aria-label') === label, `#17 Menu de ações: ${label}`);
    await summary.click();
    await row.locator('details[open]').waitFor();
  };
  const editor = async (trigger, title, optional = []) => {
    const origin = await button(trigger, main);
    await origin.click();
    const form = await dialog(title);
    const close = await button(closeForm, form);
    if (locale !== 'en') ensure(!await form.getByRole('button', { name: 'Close', exact: true }).count(), '#8 Close sem tradução');
    const selected = [];
    for (const id of optional) {
      const field = form.locator(`#${id}`);
      const none = tr('Nenhum(a)', 'Ninguno(a)', 'None');
      await text(field, none);
      await field.click();
      const option = await control('option', none);
      await option.click();
      await option.waitFor({ state: 'detached' });
      await focus(field);
      ensure((await field.innerText()).trim() === none, `#21 Opção incorreta: ${id}`);
      selected.push(await field.getAttribute('id'));
    }
    if (optional.length) await close.click();
    else await page.keyboard.press('Escape');
    await closed(form, origin);
    return { selected, focused: await origin.evaluate(el => el === document.activeElement) };
  };
  const rowFor = (table, name) => table.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
  const records = main.locator('table.quiet-records');
  await scenario('accounts', async () => {
    const observed = await destination('accounts');
    const row = rowFor(records, 'Conta Corrente');
    await money(row.locator('.quiet-amount'), 5400);
    const common = {
      transfer: tr('Transferir', 'Transferir', 'Transfer'),
      edit: tr('Editar conta Conta Corrente', 'Editar cuenta Conta Corrente', 'Edit account Conta Corrente'),
      delete: tr('Excluir conta Conta Corrente', 'Eliminar cuenta Conta Corrente', 'Delete account Conta Corrente'),
      all: tr('Todas', 'Todas', 'All'),
    };
    const list = {
      ...common, filters, search: tr('Buscar em Contas', 'Buscar en cuentas', 'Search accounts'),
      create: tr('Nova conta', 'Nueva cuenta', 'New account'),
      active: tr('Ativa', 'Activa', 'Active'), inactive: tr('Inativa', 'Inactiva', 'Inactive'),
      statement: tr('Extrato de todas as contas', 'Extracto de todas las cuentas', 'Statement for all accounts'),
      csv: tr('CSV de todas as transações', 'CSV de todas las transacciones', 'All transactions as CSV'),
      open: tr('Abrir conta Conta Corrente', 'Abrir cuenta Conta Corrente', 'Open account Conta Corrente'),
    };
    const targets = await touch('accounts/list', list);
    const form = await editor(tr('Nova conta', 'Nueva cuenta', 'New account'), tr('Nova Conta', 'Nueva Cuenta', 'New Account'));
    const open = await button(list.open, row);
    ensure(await open.getAttribute('data-account-detail') === 'a1', '#17 Conta incorreta');
    await open.click();
    await button('Salário QA', main);
    const back = tr('Voltar para contas', 'Volver a cuentas', 'Back to accounts');
    const detail = await touch('accounts/a1', {
      ...common, back, entry: newEntry, transaction: 'Salário QA',
      search: tr('Buscar no extrato', 'Buscar en el extracto', 'Search statement'), filters: `${filters} (1)`,
      income: tr('Receita', 'Ingreso', 'Income'), expense: tr('Despesa', 'Gasto', 'Expense'),
      recorded: tr('Transferência registrada', 'Transferencia registrada', 'Recorded transfer'),
      remove: tr('Remover filtro: Conta: Conta Corrente', 'Quitar filtro: Cuenta: Conta Corrente', 'Remove filter: Account: Conta Corrente'),
      clear: tr('Limpar filtros', 'Limpiar filtros', 'Clear filters'), csv: tr('CSV deste recorte', 'CSV de esta selección', 'CSV for this selection'),
      receipt: tr('Ver recibo de Salário QA', 'Ver recibo de Salário QA', 'View receipt for Salário QA'),
      editEntry: tr('Editar transação Salário QA', 'Editar transacción Salário QA', 'Edit transaction Salário QA'),
      deleteEntry: tr('Excluir transação Salário QA', 'Eliminar transacción Salário QA', 'Delete transaction Salário QA'),
    });
    await (await button(back, main)).click();
    await open.waitFor();
    await focus(open);
    return { ...observed, targets: { list: targets, detail }, ...form };
  });
  await scenario('cards', async () => {
    const observed = await destination('cards');
    const debit = await control('table', tr('Cartões cadastrados · Débito', 'Tarjetas registradas · Débito', 'Registered cards · Debit'), main);
    const row = rowFor(debit, 'Cartão Débito QA');
    const open = await button(tr('Abrir cartão Cartão Débito QA', 'Abrir tarjeta Cartão Débito QA', 'Open card Cartão Débito QA'), row);
    const cardId = await open.getAttribute('data-card-detail');
    ensure(cardId === 'c2', '#6 Identidade do débito');
    await money(row.locator('.quiet-amount'), 45);
    const cardNames = {
      create: tr('Novo cartão', 'Nueva tarjeta', 'New card'), filters,
      search: tr('Buscar em Cartões', 'Buscar en Tarjetas', 'Search cards'),
      all: tr('Todos', 'Todas', 'All'), credit: tr('Crédito', 'Crédito', 'Credit'), debit: tr('Débito', 'Débito', 'Debit'),
    };
    for (const [id, name] of [['c1', 'Cartão Principal'], ['c2', 'Cartão Débito QA']]) {
      const card = rowFor(records, name);
      const moreName = `${tr('Mais ações de', 'Más acciones de', 'More actions for')} ${name}`;
      await more(card, moreName);
      cardNames[`more-${id}`] = moreName;
      cardNames[`open-${id}`] = `${tr('Abrir cartão', 'Abrir tarjeta', 'Open card')} ${name}`;
      cardNames[`copy-${id}`] = `${tr('Copiar final de', 'Copiar los últimos dígitos de', 'Copy last four digits of')} ${name}`;
      cardNames[`edit-${id}`] = `${tr('Editar cartão', 'Editar tarjeta', 'Edit card')} ${name}`;
      cardNames[`delete-${id}`] = `${tr('Excluir cartão', 'Eliminar tarjeta', 'Delete card')} ${name}`;
      ensure(await (await button(cardNames[`open-${id}`], card)).getAttribute('data-card-detail') === id, '#17 Cartão incorreto');
    }
    const targets = await touch('cards/list', cardNames);
    const creditTerms = tr(['Fecha dia', 'Vence dia', 'Fechamento', 'Vencimento', 'Limite', 'Ciclo cadastrado', 'Disponível estimado'],
      ['Cierra día', 'Vence día', 'Cierre', 'Vencimiento', 'Límite', 'Ciclo registrado', 'Disponible estimado'],
      ['Closes day', 'Due day', 'Closing', 'Due', 'Limit', 'Billing cycle', 'Estimated available']);
    const checkDebit = async scope => {
      const content = `${await scope.textContent()} ${await scope.ariaSnapshot()}`;
      ensure(!await scope.locator('[role="progressbar"]').count(), '#6 Progresso no débito');
      for (const term of creditTerms) ensure(!content.includes(term), `#6 Crédito no débito: ${term}`);
      await audit();
    };
    ensure((await debit.textContent()).includes(tr('Compras registradas neste cartão', 'Compras registradas en esta tarjeta', 'Purchases recorded on this card')), '#6 Coluna de débito');
    await checkDebit(debit);
    await open.click();
    await main.getByRole('heading', { level: 1, name: 'Cartão Débito QA', exact: true }).waitFor();
    await text(main, tr('Cartão na modalidade débito: compras registradas diretamente sem ciclo de crédito.', 'Tarjeta en modalidad débito: compras registradas directamente sin ciclo de crédito.', 'Debit mode card: purchases are recorded directly without a credit billing cycle.'));
    await text(main, 'Padaria Débito QA');
    await checkDebit(main);
    const purchase = main.locator('button[aria-controls="card-purchase-p2"]');
    await purchase.click();
    const back = tr('Voltar para cartões', 'Volver a tarjetas', 'Back to cards');
    const detail = await touch('cards/c2', {
      back, purchase: 'card-purchase-p2', openPurchase: tr('Abrir compra', 'Abrir compra', 'Open purchase'),
      history: tr('Ver compras deste cartão', 'Ver compras de esta tarjeta', 'View purchases on this card'),
      copy: tr('Copiar final do cartão', 'Copiar los últimos dígitos', 'Copy last four digits'),
      edit: cardNames['edit-c2'], delete: cardNames['delete-c2'],
    });
    const reads = (await calls()).filter(c => c === 'GET /api/purchases?cardId=c2');
    ensure(reads.length === 1, '#6 Histórico do cartão incorreto');
    await (await button(back, main)).click();
    await open.waitFor();
    await focus(open);
    return { ...observed, cardId, targets: { list: targets, detail }, reads };
  });
  await scenario('purchases', async () => {
    const observed = await destination('purchases');
    const search = await control('searchbox', tr('Buscar por estabelecimento ou cartão', 'Buscar por comercio o tarjeta', 'Search by merchant or card'), main);
    const list = main.locator('[aria-labelledby="purchase-records-heading"]');
    const rows = list.locator('tbody tr');
    const full = async () => {
      await money(rowFor(list, 'Mercado QA').locator('.quiet-amount'), 250);
      await money(rowFor(list, 'Padaria Débito QA').locator('.quiet-amount'), 45);
      await text(list, tr('2 de 2', '2 de 2', '2 of 2'));
      return rows.count();
    };
    const before = await full();
    await search.fill('zzzz-sem-correspondencia');
    await text(list, tr('0 de 2', '0 de 2', '0 of 2'));
    await text(list, tr('Nenhum resultado para estes filtros.', 'No hay resultados para estos filtros.', 'No results match these filters.'));
    const filtered = await rows.count();
    const csv = await button(tr('Exportar CSV', 'Exportar CSV', 'Export CSV'), list);
    ensure(!filtered && await csv.isDisabled(), 'Filtro vazio ainda exportável');
    await focus(search);
    await audit();
    await search.fill('');
    const restored = await full();
    ensure(before === 2 && restored === before && await csv.isEnabled(), 'Compras não restauradas');
    await csv.click();
    const preview = await dialog(tr('Exportar CSV', 'Exportar CSV', 'Export CSV'));
    await text(preview, tr('2 compras encontradas · CSV · BRL', '2 compras encontradas · CSV · BRL', '2 purchases found · CSV · BRL'));
    await page.keyboard.press('Escape');
    await closed(preview, csv);
    return { ...observed, before, filtered, restored };
  });
  await scenario('categories', async () => {
    const observed = await destination('categories');
    const row = rowFor(records, 'Alimentação');
    await row.waitFor();
    await audit();
    return { ...observed, rows: await row.count() };
  });
  await scenario('investments', async () => {
    const observed = await destination('investments');
    const row = rowFor(records, 'Tesouro QA');
    await money(row.getByText(brl(4400), { exact: true }), 4400);
    const form = await editor(tr('Novo investimento', 'Nueva inversión', 'New investment'), tr('Novo Investimento', 'Nueva Inversión', 'New Investment'),
      ['investment-form-accountId', 'investment-form-categoryId']);
    const names = {
      create: tr('Novo investimento', 'Nueva inversión', 'New investment'), filters,
      search: tr('Ativo, ticker ou corretora', 'Activo, ticker o corredora', 'Asset, ticker or brokerage'),
      all: tr('Todos', 'Todos', 'All'), fixed: tr('Toda a renda fixa', 'Toda la renta fija', 'All fixed income'),
      stock: tr('Ações', 'Acciones', 'Stocks'), bond: tr('Renda Fixa', 'Renta Fija', 'Fixed Income'),
      fii: tr('FIIs', 'FIIs', 'REITs'), cdb: 'CDB', lci: 'LCI', lca: 'LCA', etf: 'ETF',
      treasury: tr('Tesouro Direto', 'Tesoro Directo', 'Treasury Direct'), crypto: tr('Cripto', 'Cripto', 'Crypto'),
      other: tr('Outros', 'Otros', 'Other'), formula: tr('Como é calculado?', '¿Cómo se calcula?', 'How is this calculated?'),
      open: tr('Ver movimentações: Tesouro QA', 'Ver movimientos: Tesouro QA', 'View transactions: Tesouro QA'),
      'more-inv1': tr('Mais ações: Tesouro QA', 'Más acciones: Tesouro QA', 'More actions: Tesouro QA'),
      edit: tr('Editar investimento: Tesouro QA', 'Editar inversión: Tesouro QA', 'Edit investment: Tesouro QA'),
      delete: tr('Excluir investimento: Tesouro QA', 'Eliminar inversión: Tesouro QA', 'Delete investment: Tesouro QA'),
    };
    await more(row, names['more-inv1']);
    const list = await touch('investments/list', names);
    const open = await button(names.open, row);
    ensure(await open.getAttribute('id') === 'investment-row-inv1', '#17 Ativo incorreto');
    await open.click();
    await text(main, tr('Nenhuma transação registrada neste investimento.', 'No hay transacciones registradas en esta inversión.', 'No transactions recorded for this investment.'));
    const back = tr('Voltar aos investimentos', 'Volver a inversiones', 'Back to investments');
    const detail = await touch('investments/inv1', {
      back, entry: tr('Nova movimentação', 'Nuevo movimiento', 'New transaction'),
      edit: tr('Editar investimento', 'Editar inversión', 'Edit investment'),
      delete: tr('Excluir investimento', 'Eliminar inversión', 'Delete investment'),
    });
    await (await button(back, main)).click();
    await open.waitFor();
    await focus(open);
    return { ...observed, ...form, targets: { list, detail } };
  });
  await scenario('installments', async () => {
    const observed = await destination('installments');
    await text(main, tr('Nenhum plano cadastrado. Use “Novo plano” para começar.', 'No hay planes registrados. Usa “Nuevo plan” para comenzar.', 'No plans registered. Use "New plan" to get started.'));
    await text(main, tr('0 de 0', '0 de 0', '0 of 0'));
    await text(main, tr('0 em atraso', '0 vencidas', '0 overdue'));
    const amounts = main.locator('.quiet-strip dt + dd');
    ensure(await amounts.count() === 4, 'Posição vazia incompleta');
    for (const value of await amounts.all()) await money(value, 0);
    const form = await editor(tr('Novo plano', 'Nuevo plan', 'New plan'), tr('Novo Plano de Parcelas', 'Nuevo Plan de Cuotas', 'New Installment Plan'),
      ['plan-form-cardId', 'plan-form-categoryId']);
    const emptyCount = await amounts.count();
    const names = {
      create: tr('Novo plano', 'Nuevo plan', 'New plan'), filters,
      search: tr('Buscar em Parcelas', 'Buscar en Cuotas', 'Search installments'),
      all: tr('Todos', 'Todos', 'All'), active: tr('Ativos', 'Activos', 'Active'),
      completed: tr('Concluídos', 'Completados', 'Completed'), overdue: tr('Atrasados', 'Vencidos', 'Overdue'),
      cancelled: tr('Cancelado', 'Cancelado', 'Cancelled'),
    };
    const empty = await touch('installments/empty', names);
    const start = (await calls()).length;
    await page.evaluate(() => { window.qa.receivePlan(); window.qa.refresh(); });
    const label = tr('Abrir plano: Plano QA', 'Abrir plan: Plano QA', 'Open plan: Plano QA');
    const open = await button(label, rowFor(records, 'Plano QA'));
    ensure(await open.getAttribute('id') === 'plan-row-plan1', '#17 Plano incorreto');
    const list = await touch('installments/list', { ...names, open: label });
    await open.click();
    await main.locator('[data-quiet-focus="register-due1"]').waitFor();
    const agenda = tr('Agenda completa', 'Calendario completo', 'Full schedule');
    await main.locator('details > summary').and(main.getByText(agenda, { exact: true })).click();
    await main.locator('[data-quiet-focus="pay-due1"]').waitFor();
    const back = tr('Voltar aos planos', 'Volver a planes', 'Back to plans');
    const detail = await touch('installments/plan1', {
      back, agenda, edit: tr('Editar plano', 'Editar plan', 'Edit plan'), delete: tr('Excluir plano', 'Eliminar plan', 'Delete plan'),
      register: tr('Registrar pagamento já efetuado', 'Registrar un pago ya realizado', 'Record a payment already made'),
      pay: tr('Registrar pagamento da parcela 1 de 1', 'Registrar pago de la cuota 1 de 1', 'Record payment for installment 1 of 1'),
      all: tr('Todas', 'Todas', 'All'), pending: tr('Pendentes', 'Pendientes', 'Pending'),
      paid: tr('Pagas', 'Pagadas', 'Paid'), overdue: tr('Em atraso', 'Vencidas', 'Overdue'),
      jump: tr('Ir para próxima pendente', 'Ir a la próxima pendiente', 'Go to next pending'),
    });
    await (await button(back, main)).click();
    await open.waitFor();
    await focus(open);
    const reads = (await calls()).slice(start).filter(c => c.startsWith('GET /api/installments'));
    ensure(reads.join('|') === 'GET /api/installments|GET /api/installments?id=plan1', `#17 Leitura de plano: ${reads}`);
    return { ...observed, ...form, amounts: emptyCount, targets: { empty, list, detail }, reads };
  });
  await scenario('consortiums', async () => {
    const observed = await destination('consortiums');
    await text(main, tr('Nenhum consórcio cadastrado. Use Novo consórcio para começar.', 'Ningún consorcio registrado. Usa Nuevo consorcio para comenzar.', 'No consortiums registered. Use New consortium to get started.'));
    ensure(!await records.count(), 'Consórcios inesperados');
    await audit();
    return { ...observed, tables: await records.count() };
  });
  await scenario('savings', async () => {
    const observed = await destination('savings');
    const row = rowFor(records, 'Reserva QA');
    await money(row.getByText(brl(3500), { exact: true }), 3500);
    const rate = tr('12,5% a.a.', '12,5% anual', '12.5% p.a.');
    ensure((await row.innerText()).includes(rate), `#20 Taxa ausente: ${rate}`);
    await audit();
    return { ...observed, rate: (await row.innerText()).includes(rate) };
  });
  await scenario('atividade', async () => {
    const observed = await destination('dashboard');
    const name = tr('Atividade recente', 'Actividad reciente', 'Recent activity');
    const trigger = await button(name, header);
    const panel = page.locator('[data-quiet-notifications]');
    await trigger.click();
    await control('heading', name, panel);
    await text(panel, 'Salário QA');
    await text(panel, 'Mercado QA');
    await text(panel, 'Padaria Débito QA');
    const items = await panel.getByRole('listitem').count();
    ensure(items === 3 && await trigger.getAttribute('aria-expanded') === 'true', 'Atividade incompleta');
    await audit();
    await page.keyboard.press('Escape');
    await closed(panel, trigger);
    await trigger.click();
    await control('heading', name, panel);
    await main.click({ position: { x: 8, y: 8 } });
    await panel.waitFor({ state: 'detached' });
    return { ...observed, items, expanded: await trigger.getAttribute('aria-expanded') };
  });
  await scenario('assistente', async () => {
    const name = tr('Assistente financeiro IA', 'Asistente financiero IA', 'AI financial assistant');
    const trigger = await button(name, main);
    await trigger.click();
    const panel = await dialog(name);
    const title = await button(tr('Assistente Financeiro IA', 'Asistente Financiero IA', 'AI Financial Advisor'), panel);
    const expanded = await title.getAttribute('aria-expanded');
    ensure(expanded === 'true' && await panel.getByRole('log').isVisible(), 'Assistente fechado');
    await (await button(tr('Fechar assistente financeiro', 'Cerrar asistente financiero', 'Close financial assistant'), panel)).click();
    const search = await button(tr('Buscar em tudo', 'Buscar en todo', 'Search everything'), header);
    await closed(panel, search);
    return { expanded, focusKey: await search.getAttribute('aria-keyshortcuts') };
  });
  await scenario('idioma', async () => {
    const labels = { pt: 'Selecionar idioma: Português (PT)', es: 'Seleccionar idioma: Español (ES)', en: 'Select language: English (EN)' };
    const tags = { pt: 'pt-BR', es: 'es-ES', en: 'en-US' };
    const names = { pt: 'Português PT', es: 'Español ES', en: 'English EN' };
    const compact = header.locator('[data-language-switcher="compact"]');
    ensure(await compact.isVisible() === !mobile, 'Visibilidade do seletor compacto');
    const menus = { pt: 'Mais destinos', es: 'Más destinos', en: 'More destinations' };
    // O nome acessível do próprio diálogo muda durante a seleção otimista.
    let menu = mobile ? await openMore() : header;
    const change = async (from, to) => {
      const trigger = await button(labels[from], menu);
      const variant = await trigger.getAttribute('data-language-switcher');
      ensure(variant === (mobile ? 'full' : 'compact'), 'Variante incorreta');
      await trigger.click();
      const item = await control('menuitem', names[to]);
      ensure(await item.getAttribute('data-locale') === to, 'Opção de idioma incorreta');
      const start = (await calls()).length;
      await item.click();
      await item.waitFor({ state: 'detached' });
      if (mobile) menu = await control('dialog', menus[to]);
      const target = await button(labels[to], menu);
      await target.and(page.locator(':focus')).waitFor();
      await focus(target);
      await page.waitForFunction(target => document.documentElement.lang === target.tag &&
        document.cookie.split('; ').includes(`NEXT_LOCALE=${target.code}`) &&
        document.querySelector('main h1')?.innerText === target.title,
      { code: to, tag: tags[to], title: summaryTitle[to] });
      await frame();
      const all = await calls();
      const reads = all.slice(start);
      ensure(all.every(c => c.startsWith('GET ') && !c.includes('locale=')), '#5 Escrita ou locale na URL');
      const refreshed = reads.filter(c => /^GET \/api\/(dashboard\?|upcoming-bills$|quick-stats$)/.test(c)).sort();
      ensure(refreshed.length === 3 && refreshed.some(c => c.startsWith('GET /api/dashboard?')) && refreshed.includes('GET /api/upcoming-bills') && refreshed.includes('GET /api/quick-stats'), `#5 Releitura incompleta: ${JSON.stringify(reads)}`);
      await audit();
      return { variant, refreshed };
    };
    const next = { pt: 'es', es: 'en', en: 'pt' }[locale];
    const away = await change(locale, next);
    const back = await change(next, locale);
    if (mobile) {
      await page.keyboard.press('Escape');
      await closed(menu, await button(tr('Mais', 'Más', 'More'), page.getByRole('navigation')));
    }
    await money(balance, 5400);
    return { away, back };
  });
  await scenario('lancamento', async () => {
    const origin = await button(newEntry, header);
    ensure(await origin.getAttribute('aria-label') === newEntry && await origin.getAttribute('aria-keyshortcuts') === 'N', 'Nome do lançamento no cabeçalho');
    await origin.click();
    const picker = await dialog(tr('Novo lançamento', 'Nuevo movimiento', 'New entry'));
    await button('Conta Corrente', picker);
    const accounts = await picker.getByRole('listitem').count();
    await page.keyboard.press('Escape');
    await closed(picker, origin);
    const observed = await destination('accounts', false);
    const requests = await calls();
    ensure(requests.every(c => c.startsWith('GET ') && !c.includes('locale=')), 'Requisição inesperada');
    return { ...observed, accounts, shortcut: await origin.getAttribute('aria-keyshortcuts') };
  });
};

await runQuiet({ cases, entry, plugins, run });
