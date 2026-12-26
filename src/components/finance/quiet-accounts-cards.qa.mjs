// Executar somente via .zscripts/quiet-qa.py candidate --runner accounts-cards.
import { runQuiet } from './quiet-qa-support.mjs';

const operations = ['POST lançamento', 'POST transferência', 'POST cartão', 'PUT cartão',
  'DELETE conta', 'DELETE cartão', 'POST conta', 'PUT conta'];
const cases = [
  ...operations.map(op => `${op} 503`),
  ...['conta', 'cartão'].flatMap(kind => [
    ...['POST', 'PUT', 'DELETE'].map(method => `${method} ${kind} pendente não duplica`),
    ...['A', 'B'].flatMap(id => [`PUT ${kind} A→${id} preserva a edição`, `DELETE ${kind} A→${id} preserva a confirmação`]),
  ]),
  'Transferência pendente não duplica', 'Transferência tardia preserva formulário reaberto',
  'Transferência confirmada após cancelar limpa apenas o rascunho enviado', 'Lançamento pendente não duplica',
  ...['A', 'B'].map(id => `POST lançamento A→${id} preserva rascunho e relê detalhe vigente`),
  'GET compras A→B: renderização por ID e atraso', 'GET compras: reabertura A ignora sua consulta anterior',
];

const entry = `
  import { createRoot } from 'react-dom/client';
  import { FinanceToaster } from './finance-toaster';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  import { AccountsView } from './accounts-view';
  import { CardsView } from './cards-view';

  const { locale } = window.quietCell;
  const qa = window.qa = { gets: [], writes: [], purchases: [], unexpected: [] };
  const ids = ['a', 'b'];
  const accounts = ids.map(id => ({ id, name: 'Conta ' + id.toUpperCase(), type: 'CASH',
    balance: id === 'a' ? 100 : 250, icon: 'wallet', color: '#22c55e', isActive: true }));
  const cards = ids.map(id => ({ id, name: 'Cartão ' + id.toUpperCase(), type: 'CREDIT', brand: 'VISA',
    lastFourDigits: id === 'a' ? '1111' : '2222', creditLimit: 1000, currentBalance: 100,
    color: '#8b5cf6', closingDay: 1, dueDay: 10, flag: '' }));
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    if (method !== 'GET') {
      const write = { method, url, body: JSON.parse(init.body) };
      qa.writes.push(write);
      if (!qa.reply) return new Promise((resolve, reject) => {
        qa.reply = status => {
          delete qa.reply;
          write.result = status;
          if (status === 'transport') reject(new TypeError('Rede indisponível'));
          else resolve(new Response(null, { status }));
        };
      });
    } else {
      qa.gets.push(url);
      if (url === qa.failNext) { delete qa.failNext; return new Response(null, { status: 503 }); }
      if (url === qa.hold) {
        delete qa.hold;
        return new Promise(resolve => {
          qa.release = () => {
            delete qa.release;
            const list = url === '/api/cards' ? cards : accounts;
            resolve(Response.json(qa.stale ? [] : list));
          };
        });
      }
      if (url === '/api/accounts') return Response.json(accounts);
      if (url === '/api/cards') return Response.json(cards);
      if (url === '/api/categories' || url.startsWith('/api/transactions?from=') ||
        ids.some(id => url === '/api/transactions?accountId=' + id)) return Response.json([]);
      if (ids.some(id => url === '/api/purchases?cardId=' + id)) return new Promise(resolve => {
        const cardId = url.split('=')[1];
        const request = { cardId, reply: merchant => {
          delete request.reply;
          resolve(Response.json([{ id: 'p-' + cardId, cardId, merchant, totalAmount: 2, date: '2026-01-15', items: [] }]));
        } };
        qa.purchases.push(request);
      });
    }
    qa.unexpected.push(method + ' ' + url);
    throw Error('Requisição inesperada: ' + url);
  };
  function Accounts() {
    const refreshCounter = useAppStore(state => state.refreshVersion);
    return <AccountsView refreshCounter={refreshCounter} onLaunchClose={() => {}} />;
  }
  qa.refresh = () => useAppStore.getState().refresh();
  qa.mount = card => {
    useAppStore.getState().setCurrentView(card ? 'cards' : 'accounts');
    createRoot(document.getElementById('root')).render(
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
        {card ? <CardsView /> : <Accounts />}<FinanceToaster />
      </AppIntlProvider>);
  };
`;

await runQuiet({ cases, entry, data: { operations }, run: async (page, { locale, data }, { control, focus: witnessFocus, money, scenario, ensure }) => {
  const tr = (pt, es, en) => ({ pt, es, en })[locale];
  const decimal = value => String(value).replace('.', locale === 'en' ? '.' : ',');
  const text = (value, root = page) => root.getByText(value, { exact: true });
  const button = (name, root) => control('button', name, root);
  const field = id => page.locator(`#${id}`);
  const date = '2026-01-15';
  const cancel = tr('Cancelar', 'Cancelar', 'Cancel');
  const remove = tr('Excluir', 'Eliminar', 'Delete');
  const update = tr('Atualizar', 'Actualizar', 'Update');
  const transfer = tr('Transferir', 'Transferir', 'Transfer');
  const newTx = tr('Nova transação', 'Nueva transacción', 'New transaction');
  const newCard = tr('Novo cartão', 'Nueva tarjeta', 'New card');
  const newAccount = tr('Nova conta', 'Nueva cuenta', 'New account');
  const saved = tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.');
  const pending = tr('Registrando…', 'Guardando…', 'Saving…');
  const rejected = tr('Não foi possível gravar. Confira os dados e tente novamente.', 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.', 'Could not save. Check the details and try again.');
  const uncertain = tr('Não foi possível confirmar a gravação. Confira o registro antes de repetir.', 'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.', 'Could not confirm the operation. Check the record before trying again.');
  const checked = tr('Lista atualizada. Confira se a operação foi registrada antes de repetir.', 'Lista actualizada. Comprueba si la operación se registró antes de repetirla.', 'List updated. Check whether the operation was recorded before trying again.');
  const check = tr('Conferir registro', 'Comprobar registro', 'Check record');
  const accountLabel = tr('Abrir conta', 'Abrir cuenta', 'Open account');
  const cardLabel = tr('Abrir cartão', 'Abrir tarjeta', 'Open card');
  const txDescription = 'Lançamento QA';
  const transferDescription = 'Transferência QA';
  const cardBody = { name: 'Cartão QA', lastFourDigits: '1234', creditLimit: 1500.25 };
  const accountBody = { name: 'Conta QA', balance: 10.35 };
  const txBody = { type: 'EXPENSE', description: txDescription, amount: 7.25, date, categoryId: '', notes: '', accountId: 'a' };
  const transferBody = { fromAccountId: 'a', toAccountId: 'b', amount: 2.75, date, description: transferDescription };
  const specs = {
    'POST lançamento': { url: '/api/transactions', body: txBody, action: tr('Registrar', 'Registrar', 'Record'),
      title: tr('Nova Transação', 'Nueva Transacción', 'New Transaction'),
      error: tr('Erro ao registrar transação', 'Error al registrar la transacción', 'Error recording transaction'),
      success: tr('Transação registrada!', '¡Transacción registrada!', 'Transaction recorded!') },
    'POST transferência': { url: '/api/transfer', body: transferBody, action: transfer,
      title: tr('Transferir entre Contas', 'Transferir entre Cuentas', 'Transfer between Accounts'),
      error: tr('Erro na transferência', 'Error en la transferencia', 'Transfer error'),
      success: tr('Transferência registrada.', 'Transferencia registrada.', 'Transfer recorded.') },
    'POST conta': { url: '/api/accounts', action: tr('Criar', 'Crear', 'Create'),
      body: { ...accountBody, type: 'CASH', color: '#22c55e', icon: 'wallet', isActive: true },
      title: tr('Nova Conta', 'Nueva Cuenta', 'New Account'),
      error: tr('Erro ao criar conta', 'Error al crear la cuenta', 'Error creating account'),
      success: tr('Conta criada!', '¡Cuenta creada!', 'Account created!') },
    'PUT conta': { url: '/api/accounts', action: update, body: { id: 'a', ...accountBody },
      title: tr('Editar Conta', 'Editar Cuenta', 'Edit Account'),
      error: tr('Erro ao atualizar conta', 'Error al actualizar la cuenta', 'Error updating account'),
      success: tr('Conta atualizada!', '¡Cuenta actualizada!', 'Account updated!') },
    'DELETE conta': { url: '/api/accounts', action: remove, body: { id: 'a' },
      title: tr('Excluir conta?', '¿Eliminar cuenta?', 'Delete account?'),
      error: tr('Erro ao excluir conta', 'Error al eliminar la cuenta', 'Error deleting account'),
      success: tr('Conta excluída!', '¡Cuenta eliminada!', 'Account deleted!') },
    'POST cartão': { url: '/api/cards', action: tr('Adicionar', 'Agregar', 'Add'),
      body: { ...cardBody, type: 'CREDIT', brand: 'VISA', currentBalance: 0, closingDay: 1, dueDay: 10, color: '#8b5cf6', flag: '' },
      title: tr('Novo Cartão', 'Nueva Tarjeta', 'New Card'),
      error: tr('Erro ao salvar cartão', 'Error al guardar la tarjeta', 'Error saving card'),
      success: tr('Cartão adicionado!', '¡Tarjeta añadida!', 'Card added!') },
    'PUT cartão': { url: '/api/cards', action: update, body: { id: 'a', ...cardBody },
      title: tr('Editar Cartão', 'Editar Tarjeta', 'Edit Card'),
      error: tr('Erro ao salvar cartão', 'Error al guardar la tarjeta', 'Error saving card'),
      success: tr('Cartão atualizado!', '¡Tarjeta actualizada!', 'Card updated!') },
    'DELETE cartão': { url: '/api/cards', action: remove, body: { id: 'a' },
      title: tr('Excluir cartão?', '¿Eliminar tarjeta?', 'Delete card?'),
      error: tr('Erro ao excluir cartão', 'Error al eliminar la tarjeta', 'Error deleting card'),
      success: tr('Cartão excluído!', '¡Tarjeta eliminada!', 'Card deleted!') },
  };
  const state = () => page.evaluate(() => {
    const { gets, writes, reply, unexpected, purchases, release } = window.qa;
    return { gets, writes, waiting: !!reply, heldRead: !!release, extra: unexpected, outstanding: purchases.filter(p => p.reply).length };
  });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function focus(target) {
    // O retorno de foco do Radix acontece depois da remoção do Portal.
    try {
      await target.and(page.locator(':focus')).waitFor({ state: 'attached' });
      await witnessFocus(target);
    } catch (error) {
      const active = await page.evaluate(() => document.activeElement.outerHTML.slice(0, 240));
      throw Error(`Foco esperado em ${target}; ativo ${active}; ${JSON.stringify(await state())}; ${error.message}`);
    }
  }
  const fit = async () => ensure(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow horizontal');
  async function reset(card) {
    await page.reload();
    await page.evaluate(value => window.qa.mount(value), card);
    await control('heading', card ? tr('Cartões', 'Tarjetas', 'Cards') : tr('Contas', 'Cuentas', 'Accounts'));
    const a = await button(card ? `${cardLabel} Cartão A` : `${accountLabel} Conta A`);
    const row = a.locator('xpath=ancestor::tr');
    await money(row.locator(card ? 'td:nth-child(3) .quiet-amount' : '.quiet-amount'), 100);
    await fit();
  }
  async function originFor(kind, method, id) {
    if (kind === 'transferência') return button(transfer);
    if (kind === 'lançamento') {
      const account = await button(`${accountLabel} Conta ${id}`);
      ensure(await account.getAttribute('data-account-detail') === id.toLowerCase(), 'Conta trocada');
      await account.click();
      const h = await control('heading', tr('Extrato', 'Extracto', 'Statement'));
      await focus(h);
      await text(`Conta ${id} · ${tr('Dinheiro · Ativa', 'Efectivo · Activa', 'Cash · Active')}`, page.locator('header.quiet-heading')).waitFor();
      return button(newTx);
    }
    const card = kind === 'cartão';
    if (method === 'POST') return button(card ? newCard : newAccount);
    const name = `${card ? 'Cartão' : 'Conta'} ${id}`;
    const row = page.locator('tbody tr').filter({ has: page.locator(`[data-${card ? 'card' : 'account'}-detail="${id.toLowerCase()}"]`) });
    if (card) {
      const menu = row.locator(`summary[aria-label="${tr('Mais ações de', 'Más acciones de', 'More actions for')} ${name}"]`);
      if (!await menu.evaluate(el => el.parentElement.open)) await menu.click();
    }
    const verb = method === 'DELETE' ? remove : tr('Editar', 'Editar', 'Edit');
    return button(`${verb} ${card ? tr('cartão', 'tarjeta', 'card') : tr('conta', 'cuenta', 'account')} ${name}`, row);
  }
  async function open(op, id = 'A', draft = {}) {
    const before = await state();
    const [method, kind] = op.split(' ');
    const spec = specs[op];
    const origin = await originFor(kind, method, id);
    await origin.evaluate(node => { window.qa.trigger = node; });
    await origin.click();
    const deleting = method === 'DELETE';
    const card = kind === 'cartão';
    const dialog = await control(deleting ? 'alertdialog' : 'dialog', spec.title);
    await trackClose(dialog);
    const body = { ...spec.body, ...draft };
    const fields = {};
    if (deleting) {
      const name = `${card ? 'Cartão' : 'Conta'} ${id}`;
      ensure((await dialog.innerText()).includes(name), `Confirmação incorreta: ${name}`);
    } else if (kind === 'lançamento') {
      Object.assign(fields, { 'tx-description': body.description, 'tx-amount': decimal(body.amount), 'tx-date': date });
    } else if (kind === 'transferência') {
      await selectPair();
      Object.assign(fields, { 'transfer-amount': decimal(body.amount), 'transfer-date': date, 'transfer-description': body.description });
    } else if (card) {
      Object.assign(fields, { 'card-name': body.name, 'card-digits': body.lastFourDigits, 'card-limit': decimal(body.creditLimit) });
    } else Object.assign(fields, { 'account-name': body.name, 'account-balance': decimal(body.balance) });
    for (const [key, value] of Object.entries(fields)) await field(key).fill(value);
    await fit();
    const initial = await state();
    ensure(same(initial.writes, before.writes), 'Escrita ao abrir');
    return { ...spec, method, kind, card, deleting, origin, dialog, fields, body, initial, id };
  }
  async function trackClose(dialog) {
    await dialog.evaluate(portal => {
      const qa = window.qa;
      const trigger = qa.trigger;
      qa.closed = null;
      portal.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
        qa.closed = { portal: portal.isConnected, sameNode: trigger.isConnected && document.activeElement === trigger,
          connected: trigger.isConnected, disabled: trigger.disabled,
          tag: document.activeElement.localName, held: !!qa.release };
      }), { once: true });
    });
  }
  async function selectPair() {
    for (const [key, name, balance] of [['from', 'Conta A', 100], ['to', 'Conta B', 250]]) {
      const select = field(`transfer-${key}`);
      await select.click();
      const option = page.getByRole('option').filter({ has: text(name) });
      await money(option.locator('.whitespace-nowrap'), balance);
      await option.click();
      await text(name, select).waitFor();
    }
  }
  async function assertDraft(ctx) {
    ensure(await ctx.dialog.isVisible(), 'Diálogo fechado sem confirmação');
    for (const [key, value] of Object.entries(ctx.fields)) ensure(await field(key).inputValue() === value, `Perda do campo ${key}`);
    if (ctx.deleting) ensure((await ctx.dialog.innerText()).includes(`${ctx.card ? 'Cartão' : 'Conta'} ${ctx.id}`), 'Confirmação perdeu o registro');
    if (ctx.kind === 'transferência') {
      await text('Conta A', field('transfer-from')).waitFor();
      await text('Conta B', field('transfer-to')).waitFor();
    }
    await fit();
  }
  async function checkCalls(ctx, count, reads = 0, target = 'a') {
    const actual = await state();
    const { writes, gets, extra } = actual;
    ensure(writes.length === count && !extra.length, `Contagem inválida: ${JSON.stringify(actual)}`);
    for (const [index, write] of writes.entries()) {
      const body = index === 0 && ctx.refused ? ctx.refused : ctx.body;
      ensure(write.url === ctx.url && write.method === ctx.method &&
        same(Object.keys(write.body).sort(), Object.keys(body).sort()) &&
        Object.entries(body).every(([key, value]) => write.body[key] === value), `Payload: ${JSON.stringify(write)} ≠ ${JSON.stringify(body)}`);
    }
    const month = ctx.initial.gets.find(url => url.startsWith('/api/transactions?from='));
    const cycle = ctx.card ? ['/api/cards'] : ['/api/accounts', month];
    if (ctx.kind === 'lançamento') cycle.push(`/api/transactions?accountId=${target}`);
    const expected = [...ctx.initial.gets, ...Array.from({ length: reads }, () => cycle).flat()];
    ensure(same(gets, expected), `Releitura: ${JSON.stringify(gets)} ≠ ${JSON.stringify(expected)}`);
    return actual;
  }
  const respond = (result, failNext) => page.evaluate(([code, failed]) => {
    window.qa.failNext = failed;
    window.qa.reply(code);
  }, [result, failNext]);
  async function submit(ctx, double = false, count = 1) {
    const send = await button(ctx.action, ctx.dialog);
    ensure(await send.isEnabled(), `Envio indisponível: ${ctx.action}`);
    if (double) await send.evaluate(el => { el.click(); el.click(); });
    else await send.click();
    const status = text(pending, ctx.dialog);
    await status.waitFor();
    await focus(status);
    ensure(await ctx.dialog.evaluate(d => d.querySelector('[data-slot$="-footer"]').inert), 'Rodapé ativo durante o envio');
    await assertDraft(ctx);
    const actual = await checkCalls(ctx, count);
    ensure(actual.waiting, 'Escrita não ficou retida');
    return actual.writes.length;
  }
  const localEntry = ctx => ctx.kind === 'transferência' || ctx.kind === 'lançamento';
  async function closed(ctx) {
    await ctx.dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !!window.qa.closed);
    const point = await page.evaluate(() => window.qa.closed);
    if (point.portal || ['body', 'html'].includes(point.tag)) {
      // A captura de fechamento é obrigatória. Registrar também o estado
      // terminal para distinguir um intervalo transitório de perda persistente.
      const after = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const el = window.qa.trigger;
        return { tag: document.activeElement.localName, sameNode: el === document.activeElement,
          connected: el.isConnected, disabled: el.disabled, name: el.getAttribute('aria-label'),
          notice: document.querySelector('.quiet-feedback [role="status"]')?.innerText };
      });
      throw Error(`Perda de foco no fechamento: ${JSON.stringify({ point, after, ...await state() })}`);
    }
    return point;
  }
  async function complete(ctx, count = 1, retryRead = false, held = false) {
    if (held) await page.evaluate(() => { window.qa.hold = '/api/accounts'; });
    await respond(204, retryRead ? '/api/accounts' : null);
    await text(ctx.success, page.locator('[data-sonner-toast][data-type="success"]')).waitFor();
    const point = await closed(ctx);
    if (localEntry(ctx)) ensure(point.sameNode && point.held === held, `Origem incorreta ao fechar: ${JSON.stringify(point)}`);
    if (held) {
      await focus(ctx.origin);
      ensure(await ctx.origin.getAttribute('aria-disabled') === 'true', 'Reativação durante o GET');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      ensure(!await ctx.dialog.isVisible(), 'Reabertura durante o GET');
      await checkCalls(ctx, count, 1);
      await page.evaluate(() => window.qa.release());
    }
    if (retryRead) {
      await text(tr('Gravado. Não foi possível atualizar a lista.', 'Guardado. No se pudo actualizar la lista.', 'Saved. Could not update the list.')).waitFor();
      await checkCalls(ctx, count, 1);
      const retry = await button(tr('Atualizar lista', 'Actualizar lista', 'Refresh list'));
      ensure(await ctx.origin.isDisabled(), 'Reenvio disponível sem recuperar a lista');
      await retry.click();
    }
    await text(saved).waitFor();
    const state = await checkCalls(ctx, count, retryRead ? 2 : 1);
    ensure(!state.waiting && !state.heldRead, 'Confirmação não resolvida');
    if (!retryRead) await focus(ctx.deleting ? await button(ctx.card ? newCard : newAccount) : ctx.origin);
    if (localEntry(ctx) && !retryRead) ensure(await ctx.origin.evaluate(node => node === window.qa.trigger && node.isConnected && node === document.activeElement), 'Origem substituída após GET');
    return { ...state, point };
  }
  async function inconclusive(ctx, code) {
    await submit(ctx);
    await respond(code);
    await text(uncertain, ctx.dialog).waitFor();
    await assertDraft(ctx);
    const action = ctx.dialog.getByRole('button', { name: ctx.action, exact: true });
    ensure(ctx.card ? await action.isDisabled() : await action.count() === 0, 'Reenvio liberado antes de conferir');
    ensure(await page.locator('[data-sonner-toast]').count() === 0, 'Toast conclusivo indevido');
    await checkCalls(ctx, 1);
    await (await button(check, ctx.dialog)).click();
    await text(checked).waitFor();
    if (ctx.card) {
      await assertDraft(ctx);
      ensure(await action.isDisabled(), 'Mesmo envio liberado após conferência');
      await (await button(cancel, ctx.dialog)).click();
    }
    await ctx.dialog.waitFor({ state: 'detached' });
    await focus(ctx.origin);
    const result = await checkCalls(ctx, 1, 1);
    ensure(!result.waiting && result.writes[0].result === code, 'Resposta não processada');
    return result;
  }
  async function refusal(ctx, correct = false) {
    await submit(ctx);
    await respond(422);
    const alert = text(rejected, ctx.dialog);
    await alert.waitFor();
    await focus(alert);
    await text(ctx.error, page.locator('[data-sonner-toast][data-type="error"]')).waitFor();
    await checkCalls(ctx, 1);
    await assertDraft(ctx);
    ensure(await (await button(ctx.action, ctx.dialog)).isEnabled(), '422 reteve a trava');
    if (correct) {
      const key = ctx.kind === 'lançamento' ? 'tx-description' : 'transfer-description';
      ctx.refused = ctx.body;
      ctx.body = { ...ctx.body, description: 'Correção QA' };
      ctx.fields[key] = 'Correção QA';
      await field(key).fill('Correção QA');
    }
    await submit(ctx, false, 2);
    return complete(ctx, 2, false, correct);
  }
  for (const op of data.operations) await scenario(`${op} 503`, async () => {
    const start = async () => { await reset(op.endsWith('cartão')); return open(op); };
    const outcomes = { uncertain503: await inconclusive(await start(), 503), refusal422: await refusal(await start()) };
    if (op === 'POST lançamento' || op === 'POST transferência') outcomes.corrected422 = await refusal(await start(), true);
    if (op === 'POST transferência') {
      outcomes.transport = await inconclusive(await start(), 'transport');
      outcomes.accepted202 = await inconclusive(await start(), 202);
      const ctx = await start();
      await field('transfer-amount').fill(decimal(100.01));
      await text(tr('Saldo insuficiente na conta de origem.', 'Saldo insuficiente en la cuenta de origen.', 'Insufficient funds in the source account.'), ctx.dialog).waitFor();
      ensure(await (await button(transfer, ctx.dialog)).isDisabled(), 'Saldo insuficiente não bloqueou');
      await checkCalls(ctx, 0);
      await field('transfer-amount').fill(decimal(2.75));
      for (const [account, amount] of [['Conta A', 97.25], ['Conta B', 252.75]]) {
        await money(ctx.dialog.locator('dl > div').filter({ has: text(account) }).locator('dd span:last-child'), amount);
      }
      await submit(ctx);
      outcomes.readFailure = await complete(ctx, 1, true);
    }
    return outcomes;
  });

  async function openCard(id, index) {
    const origin = await button(`${cardLabel} Cartão ${id.toUpperCase()}`);
    ensure(await origin.getAttribute('data-card-detail') === id, `Cartão incorreto: ${id}`);
    await origin.click();
    await page.waitForFunction(([key, i]) => window.qa.purchases[i]?.cardId === key, [id, index]);
    const back = await button(tr('Voltar para cartões', 'Volver a tarjetas', 'Back to cards'));
    await focus(back);
    return async () => { await back.click(); await focus(origin); };
  }
  async function purchase(index, merchant) {
    await page.evaluate(async ([i, name]) => {
      window.qa.purchases[i].reply(name);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, [index, merchant]);
  }
  async function verifyPurchases(ids, current, stale) {
    await text(current).waitFor();
    ensure(!await text(stale).isVisible(), `Compra antiga: ${stale}`);
    const result = await state();
    ensure(!result.outstanding && !result.extra.length && !result.writes.length &&
      same(result.gets, ['/api/cards', ...ids.map(id => `/api/purchases?cardId=${id}`)]), JSON.stringify(result));
    return { ...result, merchant: await text(current).innerText() };
  }
  await scenario('GET compras A→B: renderização por ID e atraso', async () => {
    await reset(true);
    const back = await openCard('a', 0);
    await purchase(0, 'Compra A anterior');
    await text('Compra A anterior').waitFor();
    await back();
    await (await openCard('a', 1))();
    await openCard('b', 2);
    ensure(!await text('Compra A anterior').isVisible(), 'Vazamento de A antes da resposta de B');
    await purchase(2, 'Compra B vigente');
    await text('Compra B vigente').waitFor();
    await purchase(1, 'Compra A atrasada');
    return verifyPurchases(['a', 'a', 'b'], 'Compra B vigente', 'Compra A atrasada');
  });
  await scenario('GET compras: reabertura A ignora sua consulta anterior', async () => {
    await reset(true);
    await (await openCard('a', 0))();
    await openCard('a', 1);
    await purchase(1, 'Compra A vigente');
    await text('Compra A vigente').waitFor();
    await purchase(0, 'Compra A obsoleta');
    return verifyPurchases(['a', 'a'], 'Compra A vigente', 'Compra A obsoleta');
  });

  function previous(op) {
    if (op === 'POST transferência') return { amount: 1.25 };
    if (op === 'POST lançamento') return { amount: 3.25, description: 'Lançamento anterior' };
    return op.startsWith('DELETE') ? {} : { name: 'Rascunho anterior' };
  }
  for (const op of data.operations) {
    const label = op === 'POST transferência' ? 'Transferência' : op === 'POST lançamento' ? 'Lançamento' : op;
    await scenario(`${label} pendente não duplica`, async () => {
      await reset(op.endsWith('cartão'));
      const ctx = await open(op, 'A', previous(op));
      const sent = await submit(ctx, true);
      await page.keyboard.press('Escape');
      await assertDraft(ctx);
      await focus(text(pending, ctx.dialog));
      return { sent, ...await complete(ctx) };
    });
  }

  async function close(ctx) {
    const footer = await ctx.dialog.evaluate(d => {
      const el = d.querySelector('[data-slot$="-footer"]');
      return { inert: el.inert, busy: el.getAttribute('aria-busy'), focus: document.activeElement.innerText };
    });
    ensure(!footer.inert, `Cancelar inacessível durante envio: ${JSON.stringify({ footer, ...await state() })}`);
    await (await button(cancel, ctx.dialog)).click();
    const point = await closed(ctx);
    ensure(point.sameNode, `Cancelamento fora da origem: ${JSON.stringify(point)}`);
    await focus(ctx.origin);
  }
  // O browser protege o envio pendente. Exercitar o cancelamento antes de
  // gravar e entregar o GET substituído com a nova abertura já em primeiro plano.
  async function late(op, id, reopen = true) {
    await reset(op.endsWith('cartão'));
    const old = await open(op, 'A', previous(op));
    await close(old);
    await checkCalls(old, 0);
    if (old.kind === 'transferência') {
      await old.origin.click();
      await old.dialog.waitFor();
      await trackClose(old.dialog);
      await assertDraft(old);
      for (const [name, amount] of [['Conta A', 98.75], ['Conta B', 251.25]]) {
        await money(old.dialog.locator('dl > div').filter({ has: text(name) }).locator('dd span:last-child'), amount);
      }
    } else {
      if (old.kind === 'lançamento') await (await button(tr('Voltar para contas', 'Volver a cuentas', 'Back to accounts'))).click();
      Object.assign(old, await open(op, 'A', previous(op)));
    }
    await submit(old);
    await page.keyboard.press('Escape');
    await assertDraft(old);
    await focus(text(pending, old.dialog));
    if (!reopen) {
      const result = await complete(old);
      await old.origin.click();
      await old.dialog.waitFor();
      const amount = await field('transfer-amount').inputValue();
      ensure(amount === '' && await field('transfer-description').inputValue() === '' &&
        !await text('Conta A', field('transfer-from')).isVisible() && !await text('Conta B', field('transfer-to')).isVisible(), 'Transferência já registrada reapareceu');
      await (await button(cancel, old.dialog)).click();
      await old.dialog.waitFor({ state: 'detached' });
      await focus(old.origin);
      await checkCalls(old, 1, 1);
      return { ...result, amount };
    }
    await page.evaluate(card => { window.qa.stale = true; window.qa.hold = card ? '/api/cards' : '/api/accounts'; }, old.card);
    await respond(204);
    await text(old.success, page.locator('[data-sonner-toast][data-type="success"]')).waitFor();
    await old.dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !!window.qa.release);
    const prior = await checkCalls(old, 1, 1);
    await page.evaluate(() => window.qa.refresh());
    await text(saved).waitFor();
    const month = prior.gets.find(url => url.startsWith('/api/transactions?from='));
    const detail = old.kind === 'lançamento';
    const expected = [...prior.gets, ...(old.card ? ['/api/cards'] : ['/api/accounts', '/api/categories', month]),
      ...(detail ? ['/api/transactions?accountId=a'] : [])];
    ensure(same((await state()).gets, expected), 'O refresh não substituiu as fontes da abertura anterior');
    if (old.kind === 'lançamento') await (await button(tr('Voltar para contas', 'Volver a cuentas', 'Back to accounts'))).click();
    const current = await open(op, id, old.kind === 'lançamento' ? { description: 'Lançamento vigente' } :
      old.deleting || old.kind === 'transferência' ? {} : { name: 'Rascunho vigente' });
    if (detail) expected.push(`/api/transactions?accountId=${id.toLowerCase()}`);
    await assertDraft(current);
    ensure(same(current.initial.gets, expected) && current.initial.heldRead, 'Detalhe ou leitura retida incorretos');
    const active = current.dialog.locator(':focus');
    await focus(active);
    await active.evaluate(node => { window.qa.active = node; });
    await page.evaluate(async () => {
      window.qa.release();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await assertDraft(current);
    ensure(await active.evaluate(node => window.qa.active === node && node.isConnected), 'GET anterior roubou o foco');
    await focus(active);
    await close(current);
    const result = await checkCalls({ ...old, initial: current.initial }, 1);
    ensure(!result.heldRead && !result.waiting, 'Resposta pendente após a disputa');
    return { ...result, heldAtOpen: current.initial.heldRead, focused: await current.origin.evaluate(el => el.isConnected && el === document.activeElement) };
  }
  for (const kind of ['conta', 'cartão']) for (const id of ['A', 'B']) {
    await scenario(`PUT ${kind} A→${id} preserva a edição`, () => late(`PUT ${kind}`, id));
    await scenario(`DELETE ${kind} A→${id} preserva a confirmação`, () => late(`DELETE ${kind}`, id));
  }
  await scenario('Transferência tardia preserva formulário reaberto', () => late('POST transferência', 'A'));
  await scenario('Transferência confirmada após cancelar limpa apenas o rascunho enviado', () => late('POST transferência', 'A', false));
  for (const id of ['A', 'B']) await scenario(`POST lançamento A→${id} preserva rascunho e relê detalhe vigente`, () => late('POST lançamento', id));
} });
