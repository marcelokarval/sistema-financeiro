// Controle PT de 55fa76d7 ↔ 938d867 pelo supervisor; aqui só o shell e os módulos atuais.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = [
  'testemunha-viewport-tema', 'navegacao-nove-destinos', 'busca-accounts-existente',
  'busca-transactions-accountId-valido', 'busca-cards-existente', 'busca-purchases-existente',
  'busca-categories-somente-destino', 'busca-accounts-inexistente', 'busca-transactions-accountId-inexistente',
  'busca-cards-inexistente', 'busca-purchases-inexistente', 'busca-escape-origem-conectada',
  'busca-escape-origem-body', 'busca-escape-origem-ausente', 'busca-escape-origem-desconectada',
  'notificacoes-retry-e-sem-dialog', 'assistente-ia-sob-demanda',
  'busca-investments', 'busca-installments', 'busca-consortiums', 'busca-savings', 'busca-recurring',
  'busca-destino-e-tab', 'busca-fontes-e-cancelamento', 'busca-identidade-apos-refresh',
  'busca-transferencia-neutra', 'busca-filho-ausente', 'busca-categoria-ausente',
];

function install(store) {
  const account = { id: 'acc-1', name: 'Conta Principal', type: 'BANK', balance: 2500, color: '#22c55e', icon: 'wallet', isActive: true };
  const card = { id: 'card-1', name: 'Cartão Violeta', type: 'CREDIT', brand: 'VISA', lastFourDigits: '4321',
    creditLimit: 5000, currentBalance: 750, closingDay: 5, dueDay: 15, color: '#8b5cf6', flag: 'Nubank' };
  const category = { id: 'cat-1', name: 'Alimentação', icon: 'utensils', type: 'EXPENSE', color: '#f97316',
    _count: { transactions: 1, purchases: 1, monthlyBudgets: 0, budgetGoals: 0, recurringTransactions: 0, investments: 0, installmentPlans: 0, consortiums: 0 } };
  const purchase = { id: 'pur-1', merchant: 'Mercado Central', totalAmount: 180.5, date: '2026-11-10', cardId: 'card-1', card,
    categoryId: 'cat-1', category, notes: 'Compra mensal sintética', items: [{ id: 'item-1', name: 'Arroz integral', quantity: 2, unitPrice: 90.25, totalPrice: 180.5 }] };
  const salary = { id: 'tx-1', description: 'Salário sintético', amount: 4500, type: 'INCOME', date: '2026-11-05', accountId: 'acc-1', categoryId: 'cat-1', category };
  const move = { id: 'tx-transfer', description: 'Movimento interno', type: 'TRANSFER', amount: 43, date: '2026-11-07T00:00:00Z', civilDay: '2026-11-07', accountId: 'acc-1' };
  const due = { id: 'due-1', number: 1, amount: 250, dueDate: '2026-12-01', status: 'PENDING', paidDate: null };
  const plan = { id: 'plan-1', description: 'Notebook parcelado', type: 'FINANCING', status: 'ACTIVE', totalAmount: 500,
    installmentCount: 2, paidInstallments: 0, monthlyValue: 250, interestRate: 0, startDate: '2026-12-01', cardId: null, categoryId: null, isActive: true };
  const collections = {
    accounts: [{ ...account, id: 'acc-2', name: 'Conta Reserva', balance: 1200 }, account],
    cards: [{ ...card, type: 'DEBIT', id: 'card-2', name: 'Cartão Azul', lastFourDigits: '1234', currentBalance: 888 }, card],
    transactions: [move, salary, { ...salary, id: 'tx-missing-acc', description: 'Lançamento conta ausente', accountId: 'acc-missing', categoryId: null, category: null }],
    purchases: [{ ...purchase, id: 'pur-2', merchant: 'Padaria', category: null, categoryId: null, card: null, cardId: null, items: [] }, purchase],
    categories: [{ ...category, id: 'cat-2', name: 'Outros' }, category],
    investments: [{ id: 'inv-1', name: 'Posição especial', type: 'CDB', currentBalance: 1200, investedAmount: 1000, yieldRate: 2 }],
    installments: [plan],
    consortiums: [{ id: 'con-1', description: 'Cota especial', group: '10', quota: '01', administrator: 'Adm A', totalAmount: 500,
      fundedAmount: 0, monthlyPayment: 250, installmentCount: 2, paidInstallments: 0, startDate: '2026-12-01', status: 'ACTIVE', isActive: true, assembliesAttended: 0 }],
    savings: [{ id: 'goal-1', name: 'Viagem especial', type: 'SAVINGS', targetAmount: 500, currentAmount: 75, isActive: true, priority: 1 }],
    recurring: [{ id: 'rec-1', description: 'Mensalidade especial', frequency: 'MONTHLY', type: 'EXPENSE', nextDate: '2026-12-23', amount: 125, isActive: true }],
  };
  const ghosts = {
    accounts: { ...account, id: 'acc-missing', name: 'Conta Fantasma' },
    cards: { ...card, id: 'card-missing', name: 'Cartão Fantasma', lastFourDigits: '9999' },
    purchases: { ...purchase, id: 'pur-missing', merchant: 'Loja Fantasma' },
    categories: { ...category, id: 'cat-missing', name: 'Categoria Fantasma' },
    transactions: { ...salary, id: 'tx-missing', description: 'Filho Fantasma' },
  };
  const qa = window.qa = { store, calls: [], unexpected: [], targets: [], aborted: false };
  store.subscribe((s, before) => { if (s.target && s.target !== before.target) qa.targets.push(s.target); });
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    qa.calls.push({ method, url, body: init?.body && JSON.parse(init.body) });
    if (method === 'POST' && url === '/api/advisor' && qa.transport) throw new TypeError('Failed to fetch');
    if (method === 'GET') {
      const key = url.slice(5);
      if (url.startsWith('/api/') && Object.hasOwn(collections, key)) {
        if (key === 'transactions' && qa.failOnce) { qa.failOnce = false; return new Response(null, { status: 503 }); }
        if (key === 'savings' && qa.badSources) return Response.json([collections.savings[0], collections.savings[0]]);
        if (key === 'recurring' && qa.badSources) return new Response(null, { status: 503 });
        if (key === 'accounts' && qa.hold) {
          qa.hold = false;
          return new Promise(resolve => {
            init.signal.addEventListener('abort', () => { qa.aborted = true; });
            qa.release = () => { delete qa.release; resolve(Response.json([{ ...account, name: 'Obsoleta' }])); };
          });
        }
        if (key === 'accounts' && qa.order === 'reverse') return Response.json([...collections.accounts].reverse());
        if (key === 'accounts' && qa.order === 'removed') return Response.json([collections.accounts[0]]);
        return Response.json(qa.ghost === key ? [...collections[key], ghosts[key]] : collections[key]);
      }
      if (url === '/api/transactions?accountId=acc-1') return Response.json([move, salary]);
      if (url === '/api/transactions?accountId=acc-2') return Response.json([]);
      if (url === '/api/purchases?cardId=card-1') return Response.json([purchase]);
      if (url === '/api/investments/transactions' || url === '/api/investments/transactions?investmentId=inv-1') return Response.json([]);
      if (url === '/api/installments?id=plan-1') return Response.json({ ...plan, installments: [{ ...due, installmentPlanId: 'plan-1' }] });
      if (url === '/api/consortiums/installments?consortiumId=con-1') return Response.json([{ ...due, consortiumId: 'con-1', notes: '', assemblyDate: null, assemblyResult: '' }]);
      if (/^\/api\/(transactions|purchases)\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/.test(url)) return Response.json([]);
      if (url === '/api/dashboard' || url.startsWith('/api/dashboard?from=')) return Response.json({ totalBalance: 3700, totalCardBalance: 750,
        totalCardLimit: 5000, monthIncome: 0, monthExpense: 0, recentTransactions: [], recentPurchases: [], expenseByCategory: [], monthlyTrend: [],
        accountBalances: collections.accounts.map(a => ({ accountId: a.id, accountName: a.name, accountColor: a.color, balance: a.balance })) });
      if (url === '/api/upcoming-bills') return Response.json({ bills: [], summary: { totalAmount: 0, thisWeek: { count: 0, amount: 0 }, thisMonth: { count: 0, amount: 0 } } });
      if (url.startsWith('/api/monthly-budgets?month=')) return Response.json({ budgets: [] });
      if (url === '/api/budgets' || url === '/api/insights' || url.startsWith('/api/timeline?days=')) return Response.json([]);
      if (url === '/api/achievements') return Response.json({ achievements: [] });
      if (url.startsWith('/api/networth?months=')) return Response.json({ monthlyData: [] });
      if (url.startsWith('/api/forecast?months=')) return Response.json({ forecastMonths: [], topExpenseCategories: [], riskAlerts: [], trendDirection: 'stable' });
      if (url.startsWith('/api/expense-breakdown?months=')) return Response.json({ categories: [], monthlyData: [], totalExpense: 0 });
      // Relatórios auxiliares fechados, com indisponibilidade explícita e independente das dez fontes.
      if (/^\/api\/(quick-stats|debts|savings-challenge|goals-dashboard|transaction-analytics)(\?|$)/.test(url)) return new Response(null, { status: 503 });
    }
    qa.unexpected.push({ method, url });
    throw new Error('Fora da fixture: ' + url);
  };
}

const entry = `
  import Page from '@/app/page';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  const { locale, theme } = window.quietCell;
  history.replaceState(null, '', '/');
  localStorage.removeItem('finance-notifications-read-at');
  (${install.toString()})(useAppStore);
  createRoot(document.querySelector('#root')).render(<ThemeProvider attribute="class" forcedTheme={theme}>
    <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}><Page /></AppIntlProvider>
  </ThemeProvider>);`;

await runQuiet({
  cases, data: cases, height: 800, entry,
  plugins: [{ name: 'socket', setup(build) {
    build.onLoad({ filter: /\/use-realtime\.ts$/ }, () => ({ loader: 'ts', contents: 'export function useRealtime(){return {isConnected:true}}' }));
  } }],
  run: async (page, { locale, width, lang, data: ids }, { scenario, ensure, control, focus, money }) => {
    const t = (pt, es, en) => ({ pt, es, en })[locale];
    const mobile = width < 901;
    const labels = {
      dashboard: t('Resumo', 'Resumen', 'Overview'), accounts: t('Contas', 'Cuentas', 'Accounts'),
      cards: t('Cartões', 'Tarjetas', 'Cards'), purchases: t('Compras', 'Compras', 'Purchases'),
      categories: t('Categorias', 'Categorías', 'Categories'), investments: t('Investimentos', 'Inversiones', 'Investments'),
      installments: t('Parcelas', 'Cuotas', 'Installments'), consortiums: t('Consórcios', 'Consorcios', 'Consortiums'),
      savings: t('Caixinhas', 'Ahorros', 'Savings'),
    };
    const headings = { ...labels, dashboard: t('Resumo financeiro', 'Resumen financiero', 'Financial overview'),
      installments: t('Parcelas e financiamentos', 'Cuotas y financiamientos', 'Installments & financing'),
      savings: t('Caixinhas', 'Alcancías', 'Savings Boxes') };
    const groups = { ...labels, transactions: t('Transações', 'Transacciones', 'Transactions'),
      recurring: t('Recorrências', 'Transacciones recurrentes', 'Recurring transactions'), destinations: t('Destinos', 'Destinos', 'Destinations') };
    const sources = ['transactions', 'purchases', 'accounts', 'cards', 'categories', 'investments', 'installments', 'consortiums', 'savings', 'recurring'];
    const searchName = t('Buscar em tudo', 'Buscar en todo', 'Search everything');
    const x = t('Fechar busca', 'Cerrar búsqueda', 'Close search');
    const notices = t('Atividade recente', 'Actividad reciente', 'Recent activity');
    const retry = t('Tentar novamente', 'Intentar de nuevo', 'Try again');
    const more = t('Mais', 'Más', 'More');
    const moreTitle = t('Mais destinos', 'Más destinos', 'More destinations');
    const main = page.locator('main');
    const header = page.locator('header:has([aria-keyshortcuts="N"])');
    const btn = (name, within = page) => within.getByRole('button', { name, exact: true });
    const text = (name, root = page) => root.getByText(name, { exact: true });
    const heading = (name, level = 1, within = main) => within.getByRole('heading', { level, name, exact: true });
    const trigger = btn(searchName, header);
    const activity = btn(notices, header);
    const search = page.getByRole('dialog', { name: searchName, exact: true });
    const input = search.getByLabel(t('Buscar nas finanças', 'Buscar en finanzas', 'Search finances'), { exact: true });
    const announcement = search.locator('[role="status"][aria-atomic="true"]');
    const mobileNav = page.locator(`nav[aria-label="${t('Navegação móvel', 'Navegación móvil', 'Mobile navigation')}"]`);
    const nav = mobile ? mobileNav : page.locator('#desktop-navigation');
    const backAccount = btn(t('Voltar para contas', 'Volver a cuentas', 'Back to accounts'), main);
    const backCard = btn(t('Voltar para cartões', 'Volver a tarjetas', 'Back to cards'), main);
    const statement = heading(t('Extrato', 'Extracto', 'Statement'));
    const missing = t('Registro indisponível. Confira a seleção.', 'Registro no disponible. Revisa la selección.', 'Record unavailable. Check your selection.');
    const calls = () => page.evaluate(() => window.qa.calls);
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const closed = async () => { await page.locator('[data-quiet-search]').waitFor({ state: 'detached' }); await frames(); };
    async function focused(target) {
      await target.waitFor();
      const node = await target.elementHandle();
      await page.waitForFunction(el => el.isConnected && document.activeElement === el, node);
      await node.dispose();
      await focus(target);
      return target.evaluate(el => el.dataset.quietFocus || el.id || el.localName);
    }
    async function fit(locator) {
      ensure(await locator.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth + 1 && rect.left >= -1 && rect.right <= innerWidth + 1;
      }), 'Overflow em painel');
    }
    async function test(index, run) {
      await scenario(ids[index], async () => {
        if (index) await page.reload();
        await trigger.waitFor();
        await heading(headings.dashboard).waitFor();
        const display = await mobileNav.evaluate(el => getComputedStyle(el).display);
        ensure((display !== 'none') === mobile, `MobileNav: ${display}`);
        await fit(main);
        const result = await run(display);
        const writes = (await calls()).filter(c => c.method !== 'GET');
        ensure(writes.length === (index === 16 ? 1 : 0) && !await page.evaluate(() => !!window.qa.release), JSON.stringify(writes));
        return result;
      });
    }
    async function open() {
      const start = (await calls()).length;
      await trigger.click();
      await focused(input);
      await fit(search);
      await control('button', x, search);
      ensure(!await btn('Close', search).count(), 'Fechamento sem localização');
      const requested = (await calls()).slice(start).map(c => c.url);
      ensure(requested.length === sources.length && sources.every(s => requested.includes('/api/' + s)), `Fontes: ${JSON.stringify(requested)}`);
    }
    function row(group, name) {
      return search.locator('section').filter({ has: page.getByRole('heading', { level: 3, name: groups[group], exact: true }) })
        .locator('button[data-result-index]').filter({ has: page.getByText(name, { exact: true }) });
    }
    async function target(expected) {
      await page.waitForFunction(view => window.qa.store.getState().currentView === view, expected.view);
      const observed = await page.evaluate(() => window.qa.targets.at(-1));
      ensure(observed && Object.keys(expected).length === Object.keys(observed).length && Object.entries(expected).every(([k,v]) => observed[k] === v),
        `Destino ${JSON.stringify(observed)} ≠ ${JSON.stringify(expected)}`);
      return observed;
    }
    async function pick(group, name, expected, { ghost = false, enter = false, term = name } = {}) {
      if (ghost) await page.evaluate(source => { window.qa.ghost = source; }, group);
      await open();
      await input.fill(term);
      const item = row(group, name);
      await item.waitFor();
      ensure(!await search.getByRole('alert').count(), 'Fonte indisponível');
      await page.evaluate(() => { window.qa.ghost = null; });
      if (enter) {
        ensure(await item.getAttribute('data-active') === 'true', `Resultado inativo: ${name}`);
        await input.press('Enter');
      } else await item.click();
      await closed();
      return target(expected);
    }
    async function detail() {
      await backAccount.waitFor();
      await statement.waitFor();
      await text(t('Conta Principal · Banco · Ativa', 'Conta Principal · Banco · Activa', 'Conta Principal · Bank · Active'), main.locator('.quiet-heading')).waitFor();
      await money(main.locator('dl.quiet-strip > div:first-child dd'), 2500);
      ensure((await calls()).some(c => c.url === '/api/transactions?accountId=acc-1'), 'Conta incorreta');
    }
    await test(0, async display => {
      await money(main.locator('section[aria-busy="false"] dl dt + dd > span'), 3700);
      return { display, width: await page.evaluate(() => innerWidth) };
    });
    await test(1, async () => {
      const views = [];
      for (const [i, [view, name]] of Object.entries(labels).entries()) {
        if (mobile && i >= 4) {
          const suffix = t('(página atual)', '(página actual)', '(current page)');
          const opener = i === 4 ? more : `${more} : ${labels[views.at(-1)]} ${suffix}`;
          await btn(opener, nav).click();
          const sheet = await control('dialog', moreTitle);
          await fit(sheet);
          await btn(name, sheet).click();
          await sheet.waitFor({ state: 'detached' });
        } else await btn(name, nav).click();
        await heading(headings[view]).waitFor();
        ensure(await main.locator('h1').count() === 1, 'H1 não é único');
        await fit(main);
        views.push((await target({ view })).view);
      }
      ensure(new Set(views).size === 9, 'Nove destinos incompletos');
      return { views };
    });
    await test(2, async () => {
      const choice = await pick('accounts', 'Conta Principal', { view: 'accounts', id: 'acc-1' });
      await detail();
      await focused(statement);
      return choice;
    });
    await test(3, async () => {
      const choice = await pick('transactions', 'Salário sintético', { view: 'accounts', id: 'acc-1', childId: 'tx-1' });
      await detail();
      await focused(btn('Salário sintético', main).and(page.locator('[data-quiet-focus="transaction-tx-1"]')));
      return choice;
    });
    await test(4, async () => {
      await open();
      await input.fill('Cartão');
      const credit = row('cards', 'Cartão Violeta · •••• 4321');
      const debit = row('cards', 'Cartão Azul · •••• 1234');
      const amount = new Intl.NumberFormat(lang, { style: 'currency', currency: 'BRL' }).format(750);
      const label = t('Saldo informado: ', 'Saldo informado: ', 'Reported balance: ');
      ensure((await credit.innerText()).replace(/\s+/g, ' ').includes((label + amount).replace(/\s+/g, ' ')), 'Saldo de crédito ausente');
      ensure(!/888|R\$|BRL/.test(await debit.innerText()) && !(await debit.innerText()).includes(label), 'Saldo informado em débito');
      await input.fill('Cartão Violeta');
      await credit.click();
      await closed();
      const choice = await target({ view: 'cards', id: 'card-1' });
      await heading('Cartão Violeta').waitFor();
      await focused(backCard);
      await main.locator('[data-quiet-focus="card-history-card-1"]').waitFor();
      ensure((await calls()).some(c => c.url === '/api/purchases?cardId=card-1'), 'Histórico incorreto');
      return choice;
    });
    await test(5, async () => {
      const choice = await pick('purchases', 'Mercado Central', { view: 'purchases', id: 'pur-1' });
      const modal = await control('dialog', t('Detalhes', 'Detalles', 'Details'));
      await fit(modal);
      await heading('Mercado Central', 3, modal).waitFor();
      await heading(t('Itens da compra (1)', 'Ítems de la compra (1)', 'Purchase items (1)'), 3, modal).waitFor();
      await text('Arroz integral', modal).waitFor();
      await money(modal.locator('li > .quiet-amount'), 180.5);
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'detached' });
      await focused(main.locator('[data-quiet-focus="purchase-pur-1"]'));
      return choice;
    });
    // ID histórico mantido: na R15 a seleção abre vínculos, em vez de parar na lista.
    await test(6, async () => {
      const destinations = [];
      for (const view of ['accounts', 'purchases']) {
        await pick('categories', 'Alimentação', { view: 'categories', id: 'cat-1' });
        const modal = await control('dialog', t('Vínculos', 'Vínculos', 'Links'));
        await heading('Alimentação', 3, modal).waitFor();
        await fit(modal);
        ensure(await modal.locator('dl dt').count() === 8 && await modal.evaluate(el => el.contains(document.activeElement)), 'Vínculos sem foco ou contagens');
        await btn(view === 'accounts' ? t('Ver transações', 'Ver transacciones', 'View transactions') : t('Ver compras', 'Ver compras', 'View purchases'), modal).click();
        await modal.waitFor({ state: 'detached' });
        destinations.push((await target({ view, categoryId: 'cat-1' })).view);
        if (view === 'accounts') {
          await statement.waitFor();
          await main.locator('[data-quiet-focus="transaction-tx-1"]').waitFor();
          ensure(!await main.locator('[data-quiet-focus="transaction-tx-transfer"]').count(), 'Extrato de outra categoria');
        } else {
          await heading(headings.purchases).waitFor();
          await main.locator('[data-quiet-focus="purchase-pur-1"]').waitFor();
          ensure(!await main.locator('[data-quiet-focus="purchase-pur-2"]').count(), 'Compra de outra categoria');
        }
        await page.goBack();
        await heading(headings.categories).waitFor();
        await focused(main.locator('[data-quiet-focus="category-links-cat-1"]'));
      }
      return { destinations };
    });
    for (const [index, group, name, expected, message, survivor] of [
      [7, 'accounts', 'Conta Fantasma', { view: 'accounts', id: 'acc-missing' }, missing, 'account-acc-1'],
      [8, 'transactions', 'Lançamento conta ausente', { view: 'accounts', id: 'acc-missing', childId: 'tx-missing-acc' }, missing, 'account-acc-1'],
      [9, 'cards', 'Cartão Fantasma · •••• 9999', { view: 'cards', id: 'card-missing' }, t('Cartão não encontrado.', 'Tarjeta no encontrada.', 'Card not found.'), 'card-card-1'],
      [10, 'purchases', 'Loja Fantasma', { view: 'purchases', id: 'pur-missing' }, t('Compra não encontrada.', 'Compra no encontrada.', 'Purchase not found.'), 'purchase-pur-1'],
      [27, 'categories', 'Categoria Fantasma', { view: 'categories', id: 'cat-missing' }, t('Categoria não encontrada. Confira a lista atualizada.',
        'Categoría no encontrada. Consulta la lista actualizada.', 'Category not found. Check the updated list.'), 'category-links-cat-1'],
    ]) await test(index, async () => {
      const choice = await pick(group, name, expected, { ghost: index !== 8, term: name.split(' · ')[0] });
      await text(message, main).waitFor();
      await heading(headings[expected.view]).waitFor();
      await main.locator(`[data-quiet-focus="${survivor}"]`).waitFor();
      ensure(!await backAccount.count() && !await backCard.count() && !await page.getByRole('dialog').count(), 'ID inexistente abriu outro registro');
      return choice;
    });
    await test(26, async () => {
      const choice = await pick('transactions', 'Filho Fantasma', { view: 'accounts', id: 'acc-1', childId: 'tx-missing' }, { ghost: true });
      await detail();
      await text(missing, main).waitFor();
      await focused(statement);
      ensure(!await main.locator('[data-quiet-focus^="transaction-"][aria-expanded="true"]').count(), 'Filho inexistente substituído');
      return choice;
    });
    for (const [index, source, name, id] of [[17, 'investments', 'Posição especial', 'inv-1'], [18, 'installments', 'Notebook parcelado', 'plan-1'],
      [19, 'consortiums', 'Cota especial', 'con-1'], [20, 'savings', 'Viagem especial', 'goal-1'], [21, 'recurring', 'Mensalidade especial', 'rec-1']]) {
      await test(index, async () => {
        const choice = await pick(source, name, source === 'recurring' ? { view: 'dashboard', tool: 'recurring', id } : { view: source, id }, { enter: true });
        if (source === 'savings') {
          const modal = await control('dialog', name);
          await money(modal.locator('dl > div:first-child .quiet-amount'), 75);
          await page.keyboard.press('Escape');
          await focused(main.locator('[data-quiet-focus="goal-goal-1"]'));
        } else if (source === 'recurring') {
          const selected = page.locator('[data-quiet-focus="recurring-rec-1"][aria-current="true"]');
          await text(name, selected).waitFor();
          await focused(selected);
        } else {
          await focused(heading(name));
          const endpoint = { investments: '/api/investments/transactions?investmentId=inv-1', installments: '/api/installments?id=plan-1', consortiums: '/api/consortiums/installments?consortiumId=con-1' }[source];
          ensure((await calls()).some(c => c.url === endpoint), `Detalhe não consultado: ${endpoint}`);
          if (source !== 'investments') await money(main.locator('[data-quiet-focus="due-due-1"] .quiet-amount'), 250);
        }
        return choice;
      });
    }
    const activeMessage = (position, count, name) => t(`Resultado ${position} de ${count}: ${name}`,
      `Resultado ${position} de ${count}: ${name}`, `Result ${position} of ${count}: ${name}`);
    async function announced(message) {
      await page.waitForFunction(value => document.querySelector('[data-quiet-search] [role="status"][aria-atomic]')?.textContent === value, message);
    }
    await test(22, async () => {
      await open();
      await input.fill('salario sintetico');
      const salary = row('transactions', 'Salário sintético');
      await salary.waitFor();
      await input.press('ArrowDown');
      await announced(activeMessage(1, 1, 'Salário sintético'));
      await input.press('Tab');
      await focused(salary);
      await btn(x, search).click();
      await closed();
      await focused(trigger);
      await open();
      await row('destinations', labels.accounts).waitFor();
      await input.press('ArrowDown');
      await announced(activeMessage(2, 9, labels.accounts));
      await input.press('Enter');
      await closed();
      await heading(headings.accounts).waitFor();
      return target({ view: 'accounts' });
    });
    await test(23, async () => {
      await page.evaluate(() => { window.qa.badSources = true; });
      await open();
      const warning = t('Fontes indisponíveis:', 'Fuentes no disponibles:', 'Unavailable sources:');
      await text(`${warning} ${groups.savings}, ${groups.recurring}`, search).waitFor();
      await input.fill('Salário sintético');
      await row('transactions', 'Salário sintético').waitFor();
      await page.evaluate(() => { window.qa.hold = true; window.qa.badSources = false; });
      await btn(retry, search).click();
      const loading = text(t('Buscando dados...', 'Buscando datos...', 'Searching data...'), search);
      await loading.waitFor();
      ensure(!await search.locator('[data-result-index]').count() && !await announcement.textContent(), 'Resultado antigo durante atualização');
      await input.press('Enter');
      ensure(await search.isVisible(), 'Enter selecionou resultado invisível');
      await page.keyboard.press('Escape');
      await closed();
      await focused(trigger);
      await open();
      await row('destinations', labels.accounts).waitFor();
      const aborted = await page.evaluate(() => { window.qa.release(); return window.qa.aborted; });
      await input.fill('Conta Principal');
      await row('accounts', 'Conta Principal').waitFor();
      ensure(aborted && !await search.getByRole('alert').count(), 'Consulta substituída venceu a reabertura');
      return { aborted };
    });
    await test(24, async () => {
      await open();
      await input.fill(t('Banco', 'Banco', 'Bank'));
      await row('accounts', 'Conta Reserva').waitFor();
      await input.press('ArrowDown');
      await announced(activeMessage(2, 2, 'Conta Principal'));
      await page.evaluate(() => { window.qa.order = 'reverse'; window.qa.store.getState().refresh(); });
      await announced(activeMessage(1, 2, 'Conta Principal'));
      await page.evaluate(() => { window.qa.order = 'removed'; window.qa.store.getState().refresh(); });
      await announced(t('O resultado selecionado não está mais disponível. Escolha outro resultado.', 'El resultado seleccionado ya no está disponible. Elige otro resultado.',
        'The selected result is no longer available. Choose another result.'));
      await input.press('Enter');
      ensure(await search.isVisible() && !await search.locator('[data-active]').count(), 'Seleção ausente substituída');
      await input.press('ArrowUp');
      await announced(activeMessage(1, 1, 'Conta Reserva'));
      await input.press('Enter');
      await closed();
      await focused(statement);
      await money(main.locator('dl.quiet-strip > div:first-child dd'), 1200);
      return target({ view: 'accounts', id: 'acc-2' });
    });
    await test(25, async () => {
      await open();
      await input.fill('Movimento interno');
      const result = row('transactions', 'Movimento interno');
      const secondary = await result.locator('p.font-mono').innerText();
      const amount = new Intl.NumberFormat(lang, { style: 'currency', currency: 'BRL' }).format(43);
      ensure(secondary.replace(/\s+/g, ' ').startsWith(`${amount} · ${t('Transferência', 'Transferencia', 'Transfer')} · `.replace(/\s+/g, ' ')) &&
        await result.locator('svg.lucide-arrow-left-right.text-muted-foreground').count() === 1, `Transferência com sinal ou tom incorreto: ${secondary}`);
      await input.press('Enter');
      await closed();
      await detail();
      await focused(main.locator('[data-quiet-focus="transaction-tx-transfer"]'));
      return target({ view: 'accounts', id: 'acc-1', childId: 'tx-transfer' });
    });
    for (const index of [11, 12, 13, 14]) await test(index, async () => {
      if (index === 11) await activity.focus();
      if (index === 12) ensure(await page.evaluate(() => { document.activeElement.blur(); return document.activeElement === document.body; }), 'Origem não é body');
      // Apenas durante o atalho: representar a ausência de activeElement, nunca o retorno.
      if (index === 13) await page.evaluate(() => Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null }));
      if (index === 14) {
        await activity.click();
        await btn(t('Marcar todas como lidas', 'Marcar todo como leído', 'Mark all as read'), page.locator('[data-quiet-notifications]')).focus();
      }
      await page.keyboard.press('Control+k');
      if (index === 13) await page.evaluate(() => { delete document.activeElement; });
      await focused(input);
      if (index === 14) ensure(!await page.locator('[data-quiet-notifications]').count(), 'Origem ainda montada');
      await page.keyboard.press('Escape');
      await closed();
      const origin = index === 11 ? activity : trigger;
      await focused(origin);
      return { active: await origin.evaluate(el => el === document.activeElement && el.isConnected) };
    });
    await test(15, async () => {
      await page.evaluate(() => { window.qa.failOnce = true; });
      const panel = page.locator('[data-quiet-notifications]');
      await activity.click();
      await panel.waitFor();
      await fit(panel);
      ensure(!await panel.evaluate(el => !!el.closest('[role="dialog"], dialog')), 'Atividade com papel de diálogo');
      await text(t('Não foi possível carregar as notificações.', 'No fue posible cargar las notificaciones.', 'Could not load notifications.'), panel).waitFor();
      await btn(retry, panel).click();
      const label = text('Salário sintético', panel);
      await label.waitFor();
      await btn(t('Marcar todas como lidas', 'Marcar todo como leído', 'Mark all as read'), panel).focus();
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      await focused(activity);
      await activity.click();
      await label.waitFor();
      await trigger.click();
      await panel.waitFor({ state: 'detached' });
      await focused(input);
      await page.keyboard.press('Escape');
      await closed();
      await activity.click();
      await label.click();
      await detail();
      await focused(main.locator('[data-quiet-focus="transaction-tx-1"]'));
      return target({ view: 'accounts', id: 'acc-1', childId: 'tx-1' });
    });
    await test(16, async () => {
      const advisor = page.locator('dialog[open]');
      const opener = mobile ? btn(more, nav) : btn(t('Ações rápidas', 'Acciones rápidas', 'Quick actions'), header);
      const show = async () => {
        await opener.click();
        if (mobile) await btn(t('Atalhos', 'Atajos', 'Shortcuts'), await control('dialog', moreTitle)).click();
        await (await control('menuitem', t('Assistente financeiro IA', 'Asistente financiero IA', 'AI financial assistant'))).click();
        await advisor.locator('[data-quiet-advisor]').waitFor();
        await fit(advisor);
      };
      ensure(!await page.locator('[data-quiet-advisor]').count() && !await advisor.count(), 'Assistente montado antes da demanda');
      await show();
      await page.keyboard.press('Control+k');
      ensure(!await search.count() && !(await calls()).some(c => c.url === '/api/advisor'), 'Busca sobre assistente ou consulta automática');
      await page.keyboard.press('Escape');
      await page.locator('dialog[inert]:not([open])').waitFor({ state: 'attached' });
      await focused(opener);
      await page.evaluate(() => { window.qa.transport = true; });
      await show();
      const question = t('Como economizar mais?', '¿Cómo ahorrar más?', 'How can I save more?');
      await btn(question, advisor).click();
      await text(t('Erro ao conectar com o assistente.', 'Error al conectar con el asistente.', 'Failed to connect to the advisor.'), advisor).waitFor();
      ensure(!(await advisor.innerText()).includes('Failed to fetch'), 'Erro bruto no assistente');
      const posts = (await calls()).filter(c => c.method === 'POST' && c.url === '/api/advisor');
      ensure(posts.length === 1 && posts[0].body.message === question, 'Pergunta divergente');
      const box = await advisor.boundingBox();
      ensure(box.x > 0, 'Sem área de backdrop');
      await page.mouse.click(box.x / 2, box.y + box.height / 2);
      await advisor.waitFor({ state: 'detached' });
      await focused(opener);
      return { posts: posts.length };
    });
  },
});
