// O controle PT (528e83f6 ↔ 938d867) roda separadamente. Importar a árvore inteira,
// inclusive os consumidores de useObligationList e usePaymentFocus.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = [
  'testemunha-e-teclado-seletor-transferencia',
  'seletor-alvo-conta-b',
  'transferencia-rascunho-trava-erro-e-sucesso',
  'investimentos-movimentacao-teclado-foco-e-gravacao',
  'investimentos-exclusao-movimentacao-matriz-temporal',
  'consorcios-baixa-teclado-e-a-b-antes-post',
  'consorcios-baixa-a-b-durante-post-e-finally-503',
];

function transport(store) {
  const accounts = [1500, 800].map((balance, i) => ({ id: i ? 'b' : 'a', name: i ? 'Conta B' : 'Conta A',
    balance, type: 'BANK', color: '#22c55e', icon: 'wallet', isActive: true }));
  const investments = [
    { id: 'a', name: 'Investimento A', type: 'CDB', investedAmount: 1200, currentBalance: 1350, yieldRate: 5 },
    { id: 'b', name: 'Investimento B', type: 'STOCK', investedAmount: 2000, currentBalance: 2200, yieldRate: 10 },
  ];
  const historyA = [{ id: 'hist-a', investmentId: 'a', type: 'APORTE', amount: 120, date: '2026-05-01', description: 'Aporte inicial A' }];
  const entries = [125, 250].map((amount, i) => ({ id: i ? 'inst-b-1' : 'inst-a-1', number: i ? 10 : 1,
    amount, dueDate: '2026-05-01', paidDate: null, status: 'PENDING', notes: '', assemblyDate: null,
    assemblyResult: '', consortiumId: i ? 'c2' : 'c1' }));
  const groups = entries.map((row, i) => ({ id: row.consortiumId, description: i ? 'Cota B' : 'Cota A',
    group: i ? '20' : '10', quota: i ? '02' : '01', administrator: i ? 'Adm B' : 'Adm A',
    totalAmount: i ? 2000 : 1000, fundedAmount: i ? 500 : 250, monthlyPayment: row.amount,
    installmentCount: i ? 12 : 8, paidInstallments: 2, startDate: '2026-01-01', endDate: null,
    nextAssemblyDate: i ? '2026-07-15' : '2026-06-15', assembliesAttended: i + 1, nextInstallment: row,
    status: 'ACTIVE', categoryId: null, category: null, accountId: null, isActive: true,
    createdAt: '2026-01-01', updatedAt: '2026-01-01' }));
  const qa = window.qa = { store, calls: [], unexpected: [], pending: {}, holdHistory: false };
  function held(label, apply) {
    if (qa.pending[label]) throw new Error(`Repetição de ${label}`);
    return new Promise((resolve, reject) => {
      qa.pending[label] = status => {
        delete qa.pending[label];
        if (status === 'transport') return reject(new TypeError('Failed to fetch'));
        if (status === 503) return resolve(new Response('indisponível', { status }));
        if (status === 422) return resolve(Response.json({ error: 'Falha sintética' }, { status }));
        resolve(Response.json(status === 202 ? { accepted: true } : apply(), { status }));
      };
    });
  }
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body && JSON.parse(init.body);
    qa.calls.push({ method, url, body });
    if (method === 'GET') {
      if (url === '/api/accounts') {
        if (!qa.holdAccounts) return Response.json(accounts);
        qa.holdAccounts = false;
        return held('accounts', () => accounts);
      }
      if (url === '/api/categories' || /^\/api\/transactions\?(accountId=[ab]|from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2})$/.test(url)) return Response.json([]);
      if (url === '/api/investments') return Response.json(investments);
      if (url === '/api/investments/transactions') return Response.json([]);
      if (url === '/api/investments/transactions?investmentId=a') {
        if (!qa.holdHistory) return Response.json(historyA);
        qa.holdHistory = false;
        return held('history', () => historyA);
      }
      if (url === '/api/consortiums') return Response.json(groups);
      const selected = entries.find(row => url === '/api/consortiums/installments?consortiumId=' + row.consortiumId);
      if (selected) return Response.json([selected]);
    }
    if (method === 'POST' && url === '/api/transfer') return held('transfer', () => {
      accounts[0].balance -= body.amount;
      accounts[1].balance += body.amount;
      return { ok: true };
    });
    if (method === 'POST' && url === '/api/investments/transactions') return held('entry', () => {
      historyA.push({ id: 'hist-new', ...body });
      investments[0].currentBalance += body.amount;
      investments[0].investedAmount += body.amount;
      return historyA.at(-1);
    });
    if (method === 'DELETE' && url === '/api/investments/transactions?id=hist-a') return held('delete', () => {
      historyA.pop();
      investments[0].currentBalance -= 120;
      investments[0].investedAmount -= 120;
      return { success: true };
    });
    if (method === 'POST' && url === '/api/consortiums/installments') return held('payment', () => {
      entries[0].status = 'PAID';
      entries[0].paidDate = body.paidDate;
      groups[0].paidInstallments++;
      groups[0].fundedAmount += 125;
      groups[0].nextInstallment = null;
      return { ok: true };
    });
    qa.unexpected.push({ method, url });
    throw new Error(`Fora da fixture: ${method} ${url}`);
  };
}

const entry = `
  import Page from '@/app/page';
  import { Toaster } from 'sonner';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  (${transport.toString()})(useAppStore);
  window.qa.mount = view => {
    const { locale, theme } = window.quietCell;
    history.replaceState(null, '', '/');
    useAppStore.getState().setCurrentView(view);
    createRoot(document.querySelector('#root')).render(<ThemeProvider attribute="class" forcedTheme={theme}>
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}><Page /><Toaster theme={theme} /></AppIntlProvider>
    </ThemeProvider>);
  };`;

await runQuiet({
  cases, entry, data: cases, height: 820,
  plugins: [{ name: 'socket', setup(build) {
    build.onLoad({ filter: /\/use-realtime\.ts$/ }, () => ({ loader: 'ts', contents: 'export function useRealtime(){return {isConnected:true}}' }));
  } }],
  run: async (page, { locale, width, lang, data: ids }, { scenario, focus, money, control, ensure }) => {
    const t = (pt, es, en) => ({ pt, es, en })[locale];
    const main = page.locator('main');
    const header = page.locator('header:has([aria-keyshortcuts="N"])');
    const btn = (label, root = page) => root.getByRole('button', { name: label, exact: true });
    const title = name => main.getByRole('heading', { name, level: 1, exact: true });
    const modal = page.getByRole('dialog');
    const alert = page.getByRole('alertdialog');
    const action = label => btn(label, modal);
    const cancel = t('Cancelar', 'Cancelar', 'Cancel');
    const closeLabel = t('Fechar formulário', 'Cerrar formulario', 'Close form');
    const picker = t('Novo lançamento', 'Nuevo movimiento', 'New entry');
    const launch = btn(t('Nova transação', 'Nueva transacción', 'New transaction'), header);
    const transferLabel = t('Transferir', 'Transferir', 'Transfer');
    const transfer = btn(transferLabel, main);
    const transferTitle = t('Transferir entre Contas', 'Transferir entre Cuentas', 'Transfer between Accounts');
    const uncertain = t('Não foi possível confirmar a gravação. Confira o registro antes de repetir.',
      'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.', 'Could not confirm the operation. Check the record before trying again.');
    const check = t('Conferir registro', 'Comprobar registro', 'Check record');
    const getHistory = '/api/investments/transactions?investmentId=a';
    const entries = '/api/investments/transactions';
    const payments = '/api/consortiums/installments';
    const calls = () => page.evaluate(() => window.qa.calls);
    const writes = requests => requests.filter(c => c.method !== 'GET');
    const read = (requests, path) => requests.some(c => c.method === 'GET' && c.url === path);
    // Os asserts conferem a rota e os campos antes da projeção. Manter sequência e
    // multiplicidade dos GETs e os valores dos POSTs sem repetir chaves no JSON final.
    const trace = requests => requests.map(({ method, url, body }) => {
      if (method === 'GET') return url.startsWith('/api/transactions?from=') ? 'month' : url.slice(5);
      if (url === '/api/transfer') return [method, 'transfer', body.fromAccountId, body.toAccountId, body.amount, body.date, body.description];
      return [method, url, body];
    });
    const pending = key => page.waitForFunction(label => !!window.qa.pending[label], key);
    const reply = (key, status) => page.evaluate(([k, s]) => window.qa.pending[k](s), [key, status]);
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const toast = (kind, message) => page.locator(`[data-sonner-toast][data-type=${kind}]`).getByText(message, { exact: true }).waitFor();
    async function clean() {
      const state = await page.evaluate(() => ({ network: window.qa.unexpected, pending: Object.keys(window.qa.pending) }));
      ensure(!state.network.length && !state.pending.length, JSON.stringify(state));
    }
    async function mount(view) {
      await page.reload();
      await page.evaluate(v => window.qa.mount(v), view);
      await launch.waitFor();
      const nav = page.locator('nav').and(page.locator(`[aria-label="${t('Navegação móvel', 'Navegación móvil', 'Mobile navigation')}"]`));
      const display = await nav.evaluate(el => getComputedStyle(el).display);
      ensure((display !== 'none') === (width < 901), `Navegação móvel: ${display}`);
      ensure(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow no shell');
      return display;
    }
    const test = (id, view, fn) => scenario(ids[id], async () => {
      const display = await mount(view);
      const result = await fn();
      await clean();
      return { display, ...result };
    });
    async function geometry(name, role = 'dialog') {
      const open = await control(role, name);
      ensure(await open.evaluate(el => {
        const box = el.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth && box.left >= -1 && box.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
      }), `Overflow: ${name}`);
    }
    async function closed(role = 'dialog') {
      await page.locator(`[role=${role}]`).waitFor({ state: 'detached' });
      await frames();
    }
    async function point(locator) {
      await locator.waitFor();
      await focus(locator);
      return locator.evaluate(el => el.dataset.quietFocus || el.id || el.getAttribute('aria-keyshortcuts') || el.localName);
    }
    async function keyboard(origin, target, name, max, methods = ['Escape', cancel, closeLabel]) {
      const results = [];
      for (const method of methods) {
        await origin.focus();
        for (let i = 0; i < max; i++) {
          await page.keyboard.press('Tab');
          if (await target.evaluate(el => el === document.activeElement)) break;
        }
        await focus(target);
        ensure(await target.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none' &&
          parseFloat(getComputedStyle(el).outlineWidth) > 0), `Tab sem contorno: ${name}`);
        await page.keyboard.press('Enter');
        await geometry(name);
        if (method === 'Escape') await page.keyboard.press('Escape');
        else await action(method).click();
        await closed();
        results.push(await point(target));
      }
      ensure(!writes(await calls()).length, 'Fechamento gravou');
      return results;
    }
    await test(0, 'accounts', async () => {
      await transfer.waitFor();
      const notices = btn(t('Atividade recente', 'Actividad reciente', 'Recent activity'), header);
      const selector = await keyboard(notices, launch, picker, 6, ['Escape', cancel]);
      return { selector, transfer: await keyboard(launch, transfer, transferTitle, 6) };
    });
    await test(1, 'accounts', async () => {
      await launch.click();
      await geometry(picker);
      await action('Conta B').click();
      await modal.getByText(t('Registrar nova transação em Conta B', 'Registrar nueva transacción en Conta B', 'Record a new transaction in Conta B'), { exact: true }).waitFor();
      await action(cancel).click();
      await closed();
      const requests = await calls();
      ensure(read(requests, '/api/transactions?accountId=b') && !read(requests, '/api/transactions?accountId=a') && !writes(requests).length, 'Seletor não respeitou Conta B');
      return { selection: requests.filter(c => c.url.includes('accountId=')), after: await point(launch) };
    });

    const investment = title('Investimento A');
    async function openAsset() {
      await btn(t('Ver movimentações: Investimento A', 'Ver movimientos: Investimento A', 'View transactions: Investimento A')).click();
      await investment.waitFor();
      await main.getByText('Aporte inicial A', { exact: true }).waitFor();
      ensure(read(await calls(), getHistory), 'Histórico de A não consultado');
    }
    await test(3, 'investments', async () => {
      await openAsset();
      const trigger = btn(t('Nova movimentação', 'Nuevo movimiento', 'New transaction'), main);
      const returns = await keyboard(investment, trigger, t('Nova Transação', 'Nueva Transacción', 'New Transaction'), 4);
      const field = modal.getByLabel(t('Valor (R$)', 'Valor (R$)', 'Amount (BRL)'), { exact: true });
      const submit = action(t('Registrar', 'Registrar', 'Record'));
      await trigger.click();
      const start = (await calls()).length;
      await field.fill('0');
      await submit.click();
      await toast('error', t('Informe um valor maior que zero', 'Ingresa un monto mayor que cero', 'Enter an amount greater than zero'));
      ensure((await calls()).length === start, 'Validação emitiu requisição');
      const operations = [];
      for (const status of [503, 422, 201]) {
        if (status === 422) await trigger.click();
        await field.fill('150');
        await modal.locator('#investment-tx-description').fill('Novo aporte A');
        await money(modal.locator('[aria-live="polite"] .quiet-amount').nth(0), 1500);
        const before = (await calls()).length;
        await submit.click();
        await pending('entry');
        ensure(await action(t('Salvando…', 'Guardando…', 'Saving…')).isDisabled(), 'POST sem trava');
        await reply('entry', status);
        if (status === 201) {
          await toast('success', t('Transação registrada!', '¡Transacción registrada!', 'Transaction recorded!'));
          await closed();
          await main.getByText('Aporte inicial A', { exact: true }).waitFor();
          await main.getByText('Novo aporte A', { exact: true }).waitFor();
          await point(investment);
        } else {
          await toast('error', status === 503 ? uncertain : t('Erro ao registrar transação', 'Error al registrar la transacción', 'Error recording transaction'));
          ensure(await modal.isVisible() && await field.inputValue() === '150' && (await calls()).length === before + 1, 'Rascunho ou leitura prematura');
          if (status === 503) {
            ensure(await submit.isDisabled(), 'Reenvio após 503');
            await action(check).click();
            await closed();
          } else ensure(await submit.isEnabled(), 'Recusa sem correção');
        }
        const delta = (await calls()).slice(before);
        const [post] = writes(delta);
        ensure(writes(delta).length === 1 && post.method === 'POST' && post.url === entries && post.body.amount === 150 && post.body.type === 'APORTE' &&
          post.body.investmentId === 'a' && post.body.description === 'Novo aporte A', JSON.stringify(delta));
        if (status !== 422) ensure(read(delta, getHistory) && read(delta, '/api/investments'), 'Faltou reler carteira e histórico');
        operations.push(trace(delta));
      }
      return { returns, operations, after: await point(investment) };
    });
    await test(4, 'investments', async () => {
      await openAsset();
      const trigger = btn(t('Excluir transação: Aporte inicial A', 'Eliminar transacción: Aporte inicial A', 'Delete transaction: Aporte inicial A'));
      await trigger.click();
      await geometry(t('Excluir Transação', 'Eliminar Transacción', 'Delete Transaction'), 'alertdialog');
      await btn(cancel, alert).click();
      await closed('alertdialog');
      const canceled = await point(trigger);
      await trigger.click();
      await page.evaluate(() => { window.qa.holdHistory = true; });
      const remove = btn(t('Excluir', 'Eliminar', 'Delete'), alert);
      await remove.click();
      await pending('delete');
      ensure(await remove.isDisabled(), 'DELETE sem trava');
      await reply('delete', 200);
      await pending('history');
      await closed('alertdialog');
      const atClose = await point(investment);
      await reply('history', 200);
      await main.getByText(t('Nenhuma transação registrada neste investimento.', 'No hay transacciones registradas en esta inversión.',
        'No transactions recorded for this investment.'), { exact: true }).waitFor();
      await frames();
      const sent = writes(await calls());
      ensure(sent.length === 1 && sent[0].method === 'DELETE' && sent[0].url === `${entries}?id=hist-a` && !await trigger.count(), JSON.stringify(sent));
      return { canceled, atClose, afterGet: await point(investment), sent };
    });

    const register = t('Registrar pagamento já efetuado', 'Registrar un pago ya realizado', 'Record a payment already made');
    const payA = main.locator('[data-quiet-focus="register-inst-a-1"]').and(btn(register));
    const payB = main.locator('[data-quiet-focus="register-inst-b-1"]').and(btn(register));
    const confirm = action(t('Confirmar Pagamento', 'Confirmar Pago', 'Confirm Payment'));
    async function openGroup() {
      await btn(t('Abrir consórcio Cota A', 'Abrir consorcio Cota A', 'Open consortium Cota A')).click();
      await title('Cota A').waitFor();
      await payA.waitFor();
      await money(main.locator('[data-quiet-focus="due-inst-a-1"] .quiet-amount'), 125);
    }
    async function payment() {
      await payA.click();
      await geometry(register);
      const value = new Intl.NumberFormat(lang, { style: 'currency', currency: 'BRL' }).format(125);
      await modal.getByText(t('Parcela', 'Cuota', 'Installment') + ` 1 — ${value}`, { exact: true }).waitFor();
      await modal.getByText('Cota A', { exact: true }).waitFor();
    }
    async function switchToB() {
      await page.evaluate(() => window.qa.store.getState().setSelectedConsortiumId('c2'));
      await closed();
      await title('Cota B').waitFor();
      await payB.waitFor();
      await money(main.locator('[data-quiet-focus="due-inst-b-1"] .quiet-amount'), 250);
      ensure(!await payA.count() && !await title('Cota A').count(), 'Filho de A em B');
      return payB.getAttribute('data-quiet-focus');
    }
    await test(5, 'consortiums', async () => {
      await openGroup();
      const returns = await keyboard(title('Cota A'), payA, register, 10);
      await payment();
      const selected = await switchToB();
      ensure(!writes(await calls()).length, 'Troca antes da confirmação gravou');
      return { returns, selected };
    });
    await test(6, 'consortiums', async () => {
      const results = [];
      for (const status of [200, 503]) {
        if (status === 503) { await clean(); await mount('consortiums'); }
        await openGroup();
        await payment();
        const before = (await calls()).length;
        await confirm.click();
        await pending('payment');
        ensure(await confirm.isDisabled(), 'Pagamento sem trava');
        if (status === 200) await switchToB();
        await reply('payment', status);
        if (status === 503) {
          await toast('error', uncertain);
          ensure(await confirm.isDisabled() && (await calls()).length === before + 1, '503 não aguardou conferência');
          await action(check).click();
          await closed();
          await payA.waitFor();
        } else {
          await page.waitForFunction(n => window.qa.calls.slice(n).some(c => c.url === '/api/consortiums'), before);
          await frames();
          ensure(await payB.isVisible() && !await payA.count(), 'Resposta de A substituiu B');
        }
        const delta = (await calls()).slice(before);
        const [post] = writes(delta);
        ensure(writes(delta).length === 1 && post.method === 'POST' && post.url === payments && post.body.installmentId === 'inst-a-1' &&
          read(delta, '/api/consortiums') && read(delta, `${payments}?consortiumId=c1`) === (status === 503) &&
          read(delta, `${payments}?consortiumId=c2`) === (status === 200), JSON.stringify(delta));
        results.push(trace(delta));
      }
      return { results };
    });

    await test(2, 'accounts', async () => {
      const field = modal.getByLabel(t('Valor (R$)', 'Monto (BRL)', 'Amount (BRL)'), { exact: true });
      const submit = action(transferLabel);
      const date = modal.locator('#transfer-date');
      const description = modal.locator('#transfer-description');
      const preview = async () => {
        await money(modal.locator('dl > div:first-child dd span:last-child'), 1450);
        await money(modal.locator('dl > div:last-child dd span:last-child'), 850);
      };
      const balances = async () => {
        await money(main.locator('.quiet-feedback p').filter({ hasText: 'Conta A' }).locator('.quiet-amount'), 1450);
        await money(main.locator('.quiet-feedback p').filter({ hasText: 'Conta B' }).locator('.quiet-amount'), 850);
      };
      const empty = async () => {
        ensure(await field.inputValue() === '' && await description.inputValue() === '' &&
          !await modal.locator('#transfer-from, #transfer-to').filter({ hasText: /Conta [AB]/ }).count() &&
          !await modal.locator('dl').count() && await submit.isDisabled(), 'Transferência anterior reutilizada');
      };
      const fill = async () => {
        await transfer.click();
        await geometry(transferTitle);
        await empty();
        for (const [side, name] of [['from', 'Conta A'], ['to', 'Conta B']]) {
          await modal.locator(`#transfer-${side}`).click();
          await page.getByRole('option').filter({ has: page.getByText(name, { exact: true }) }).click();
        }
        await field.fill('50');
        await date.fill('2026-12-05');
        await preview();
      };
      const attempts = [];
      const original = await transfer.elementHandle();
      for (const status of [503, 'transport', 202, 422, 200]) {
        if (status !== 200) await fill();
        else await description.fill('Correção após recusa');
        const before = (await calls()).length;
        await submit.click();
        await pending('transfer');
        ensure(await submit.isDisabled() && await submit.getAttribute('aria-disabled') === 'true', 'Transferência sem trava');
        await submit.evaluate(el => el.click());
        await reply('transfer', status);
        if (status === 200) {
          await toast('success', t('Transferência registrada.', 'Transferencia registrada.', 'Transfer recorded.'));
          await closed();
          await focus(original);
          await balances();
        } else {
          if (status === 422) {
            await toast('error', 'Falha sintética');
            ensure(await submit.isEnabled() && await submit.getAttribute('aria-disabled') === 'false', 'Recusa não liberou correção');
          } else {
            await modal.getByText(uncertain, { exact: true }).waitFor();
            ensure(!await submit.count() && await field.isDisabled(), 'Resultado incerto permitiu reenvio');
          }
          ensure(await field.inputValue() === '50' && (await calls()).length === before + 1, 'Rascunho ou releitura prematura');
          if (status !== 422) { await action(check).click(); await closed(); }
        }
        const delta = (await calls()).slice(before);
        const [post] = writes(delta);
        ensure(writes(delta).length === 1 && post.method === 'POST' && post.url === '/api/transfer' && post.body.fromAccountId === 'a' &&
          post.body.toAccountId === 'b' && post.body.amount === 50 && post.body.date === '2026-12-05' &&
          post.body.description === (status === 200 ? 'Correção após recusa' : undefined) &&
          read(delta, '/api/accounts') === (status !== 422), JSON.stringify(delta));
        attempts.push(trace(delta));
      }
      await frames();
      await focus(original);
      await original.dispose();
      const after = await point(transfer);
      ensure(await transfer.isEnabled(), 'Transferir indisponível após a releitura');
      await transfer.click();
      await empty();
      await action(cancel).click();
      await closed();
      await clean();

      // Visita nova e independente: cancelar antes do primeiro envio, reabrir pelo
      // mesmo nó e só então registrar uma única transferência com GET retido.
      await mount('accounts');
      const origin = await transfer.elementHandle();
      await fill();
      await description.fill('Rascunho da visita');
      await action(cancel).click();
      await closed();
      await focus(origin);
      await point(transfer);
      await transfer.click();
      await geometry(transferTitle);
      const draft = await field.inputValue();
      const sent = writes(await calls());
      ensure(draft === '50' && !sent.length && await date.inputValue() === '2026-12-05' &&
        await description.inputValue() === 'Rascunho da visita', `Cancelar e reabrir: ${JSON.stringify({ draft, sent })}`);
      await modal.locator('#transfer-from').getByText('Conta A', { exact: true }).waitFor();
      await modal.locator('#transfer-to').getByText('Conta B', { exact: true }).waitFor();
      await preview();
      await page.evaluate(() => { window.qa.holdAccounts = true; });
      const before = (await calls()).length;
      await submit.click();
      await pending('transfer');
      ensure(await submit.isDisabled(), 'Rascunho sem trava de envio');
      await reply('transfer', 201);
      await pending('accounts');
      await closed();
      await focus(origin);
      ensure(await transfer.getAttribute('aria-disabled') === 'true', 'Origem habilitada durante a consulta');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      ensure(!await modal.count(), 'Reabertura durante o GET');
      await reply('accounts', 200);
      await balances();
      await focus(origin);
      await origin.dispose();
      const heldReturn = await point(transfer);
      await transfer.click();
      await empty();
      await action(cancel).click();
      await closed();
      const confirmed = writes(await calls());
      ensure(confirmed.length === 1 && confirmed[0].url === '/api/transfer' && confirmed[0].method === 'POST' &&
        confirmed[0].body.fromAccountId === 'a' && confirmed[0].body.toAccountId === 'b' && confirmed[0].body.amount === 50,
        `Transferência explícita do rascunho reaberto: esperado um POST A→B de 50; obtido ${JSON.stringify(confirmed)}`);
      const [post] = confirmed;
      const delta = (await calls()).slice(before);
      ensure(post.body.date === '2026-12-05' && post.body.description === 'Rascunho da visita' &&
        delta[0].method === 'POST' && delta.filter(c => c.url === '/api/accounts').length === 1, JSON.stringify(delta));
      return { attempts, after, draft, heldReturn, sent: sent.length, confirmed: trace(delta) };
    });
  },
});
