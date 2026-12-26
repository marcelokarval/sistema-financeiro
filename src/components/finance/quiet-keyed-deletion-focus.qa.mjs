// Executar somente via .zscripts/quiet-qa.py candidate --runner keyed-deletion-focus.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = ['account', 'tx', 'card'].flatMap(entity =>
  ['Escape', 'Cancelar', 'early', 'late'].map(order => `${entity}/Excluir/${order}`));
cases.push('tx/Excluir/A->B');

const entry = `
  import { createRoot } from 'react-dom/client';
  import { FinanceToaster } from './finance-toaster';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  import { AccountsView } from './accounts-view';
  import { CardsView } from './cards-view';

  const { locale } = window.quietCell;
  const ids = ['a', 'b'];
  const accounts = ids.map(id => ({ id, name: 'Conta ' + id.toUpperCase(), type: 'CASH',
    balance: id === 'a' ? 100 : 250, icon: 'wallet', color: '#22c55e', isActive: true,
    _count: { transactions: id === 'a' ? 2 : 0 } }));
  const cards = ids.map(id => ({ id, name: 'Cartão ' + id.toUpperCase(), type: 'CREDIT', brand: 'VISA',
    lastFourDigits: id === 'a' ? '1111' : '2222', creditLimit: 1000, currentBalance: 100,
    color: '#8b5cf6', closingDay: 1, dueDay: 10, flag: '' }));
  const transactions = ids.map(id => ({ id: 'tx-' + id, accountId: 'a', description: 'Transação ' + id.toUpperCase(),
    date: '2026-01-15T00:00:00.000Z', categoryId: null, category: null, notes: '',
    type: id === 'a' ? 'EXPENSE' : 'INCOME', amount: id === 'a' ? 15 : 40 }));
  const lists = { '/api/accounts': accounts, '/api/cards': cards, '/api/transactions?accountId=a': transactions };
  const qa = window.qa = { calls: [], unexpected: [], released: false, early: null };
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    qa.calls.push({ method, url, body: init?.body ?? null });
    if (method === 'DELETE' && !qa.write && !qa.deleted) {
      return new Promise(resolve => {
        qa.write = () => {
          qa.deleted = JSON.parse(init.body).id;
          delete qa.write;
          resolve(new Response(null, { status: 204 }));
        };
      });
    }
    if (method === 'GET') {
      if (url === '/api/categories' || url.startsWith('/api/transactions?from=')) return Response.json([]);
      if (lists[url]) {
        if (!qa.deleted || url !== qa.resource) return Response.json(lists[url]);
        const rows = lists[url].filter(row => row.id !== qa.deleted);
        if (qa.order === 'late' || (qa.order === 'replace' && !qa.read)) return new Promise(resolve => {
          qa.read = () => {
            delete qa.read;
            qa.released = true;
            resolve(Response.json(qa.order === 'replace' ? lists[url].slice(0, 1) : rows));
          };
        });
        const response = Response.json(rows);
        const json = response.json.bind(response);
        response.json = () => { qa.early = qa.portal.isConnected; qa.released = true; return json(); };
        return response;
      }
    }
    qa.unexpected.push(method + ' ' + url);
    throw Error('Fora da fixture: ' + url);
  };
  function Accounts() {
    const refreshCounter = useAppStore(state => state.refreshVersion);
    return <AccountsView refreshCounter={refreshCounter} onLaunchClose={() => {}} />;
  }
  qa.refresh = () => useAppStore.getState().refresh();
  qa.mount = ({ resource, order, selector }) => {
    qa.resource = resource;
    qa.order = order;
    qa.snapshot = () => {
      const active = document.activeElement;
      const survivor = qa.survivor;
      return { rows: Array.from(document.querySelectorAll(selector), n => n.dataset.quietFocus),
        portal: qa.portal.isConnected, origin: qa.origin.isConnected, pendingRead: !!qa.read, released: qa.released,
        early: qa.early, tag: active.localName, connected: active.isConnected, onOrigin: active === qa.origin,
        onFallback: survivor.isConnected && active === survivor, fallbackDisabled: survivor.matches(':disabled, [aria-disabled=true]') };
    };
    const card = resource === '/api/cards';
    useAppStore.getState().setCurrentView(card ? 'cards' : 'accounts');
    createRoot(document.getElementById('root')).render(
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
        {card ? <CardsView /> : <Accounts />}<FinanceToaster />
      </AppIntlProvider>);
  };
`;

await runQuiet({ cases, entry, run: async (page, { locale }, { scenario, control, focus, money, ensure }) => {
  const tr = (pt, es, en) => ({ pt, es, en })[locale];
  const cancel = tr('Cancelar', 'Cancelar', 'Cancel');
  const remove = tr('Excluir', 'Eliminar', 'Delete');
  const openAccount = tr('Abrir conta', 'Abrir cuenta', 'Open account');
  const spec = {
    account: { label: 'Conta', selector: '[data-account-detail]', prefix: 'account', resource: '/api/accounts',
      fallback: tr('Nova conta', 'Nueva cuenta', 'New account'), open: openAccount,
      title: tr('Excluir conta?', '¿Eliminar cuenta?', 'Delete account?'), noun: tr('conta', 'cuenta', 'account') },
    card: { label: 'Cartão', selector: '[data-card-detail]', prefix: 'card', resource: '/api/cards',
      fallback: tr('Novo cartão', 'Nueva tarjeta', 'New card'), open: tr('Abrir cartão', 'Abrir tarjeta', 'Open card'),
      title: tr('Excluir cartão?', '¿Eliminar tarjeta?', 'Delete card?'), noun: tr('cartão', 'tarjeta', 'card') },
    tx: { label: 'Transação', selector: '[data-quiet-focus^="transaction-"]', prefix: 'transaction-tx',
      resource: '/api/transactions?accountId=a', fallback: tr('Nova transação', 'Nueva transacción', 'New transaction'),
      title: tr('Excluir transação?', '¿Eliminar transacción?', 'Delete transaction?'), noun: tr('transação', 'transacción', 'transaction') },
  };
  const btn = (name, root) => control('button', name, root);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const row = (s, id) => page.locator(`[data-quiet-focus="${s.prefix}-${id}"]`);
  async function open(s, id) {
    const name = `${s.label} ${id.toUpperCase()}`;
    const item = row(s, id);
    await item.waitFor();
    const parent = item.locator(s === spec.tx ? 'xpath=ancestor::li' : 'xpath=ancestor::tr');
    await btn(s.open ? `${s.open} ${name}` : name, parent);
    if (s === spec.card) {
      const more = tr('Mais ações de', 'Más acciones de', 'More actions for');
      await parent.locator(`summary[aria-label="${more} ${name}"]`).click();
    }
    const origin = await btn(`${remove} ${s.noun} ${name}`, parent);
    await origin.focus();
    await focus(origin);
    await origin.evaluate(node => { window.qa.origin = node; });
    await page.keyboard.press('Enter');
    const dialog = await control('alertdialog', s.title);
    ensure((await dialog.innerText()).includes(name), `Confirmação de outro registro: ${name}`);
    await dialog.evaluate(portal => {
      const qa = window.qa;
      qa.portal = portal;
      qa.close = null;
      portal.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
        qa.close = qa.snapshot();
      }), { once: true });
    });
    ensure(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow no alerta');
    return { dialog, origin };
  }
  async function reset(s, order) {
    // A ordem early histórica consome JSON durante os 150 ms de saída do Portal.
    // A tardia não pode depender de uma animação para preservar o foco.
    await page.emulateMedia({ reducedMotion: ['early', 'replace'].includes(order) ? 'no-preference' : 'reduce' });
    await page.reload();
    await page.evaluate(args => window.qa.mount(args), { ...s, order });
    const isCard = s === spec.card;
    const a = row(isCard ? spec.card : spec.account, 'a');
    await a.waitFor();
    await money(a.locator('xpath=ancestor::tr').locator(isCard ? 'td:nth-child(3) .quiet-amount' : '.quiet-amount'), 100);
    if (s === spec.tx) {
      await (await btn(`${openAccount} Conta A`)).click();
      const heading = await control('heading', tr('Extrato', 'Extracto', 'Statement'));
      await focus(heading);
      await page.locator('header.quiet-heading').getByText(tr('Conta A · Dinheiro · Ativa', 'Conta A · Efectivo · Activa', 'Conta A · Cash · Active'), { exact: true }).waitFor();
    }
    await row(s, 'b').waitFor();
    await (await btn(s.fallback)).evaluate(node => { window.qa.survivor = node; });
    return open(s, 'a');
  }
  async function closed(dialog) {
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !!window.qa.close);
    const point = await page.evaluate(() => window.qa.close);
    ensure(!point.portal && point.connected && !['html', 'body'].includes(point.tag), `Foco perdido: ${JSON.stringify(point)}`);
    return point;
  }
  async function calls(s, count, replaced = false) {
    const all = await page.evaluate(() => window.qa.calls);
    const reads = all.filter(c => c.method === 'GET' && c.url === s.resource).length;
    const writes = all.filter(c => c.method !== 'GET');
    const url = s === spec.tx ? '/api/transactions?id=tx-a' : s.resource;
    const body = s === spec.tx ? '{"id":"tx-a"}' : '{"id":"a"}';
    ensure(reads === count + 1 + Number(replaced) && same(writes, count ? [{ method: 'DELETE', url, body }] : []), `Chamadas: ${JSON.stringify(all)}`);
    return { reads, writes };
  }
  async function submit(dialog, double = false) {
    const action = await btn(remove, dialog);
    if (double) await action.evaluate(el => { el.click(); el.click(); });
    else await action.click();
    await page.waitForFunction(() => !!window.qa.write);
    const status = dialog.getByText(tr('Registrando…', 'Guardando…', 'Saving…'), { exact: true });
    await status.waitFor();
    await focus(status);
    const pending = await dialog.evaluate(d => ({
      locked: d.querySelector('[data-slot="alert-dialog-footer"]').inert,
      disabled: !!d.querySelector('button[aria-disabled="true"]:disabled'),
      writes: window.qa.calls.filter(c => c.method === 'DELETE').length,
    }));
    ensure(pending.locked && pending.disabled && pending.writes === 1, JSON.stringify(pending));
    return pending;
  }
  // A casca protege o envio em voo. A transição A→B legítima substitui a
  // releitura de A por uma atualização da SPA antes de abrir a confirmação B.
  async function competingRead() {
    const s = spec.tx;
    const a = await reset(s, 'replace');
    await (await btn(cancel, a.dialog)).click();
    const firstClose = await closed(a.dialog);
    ensure(firstClose.onOrigin, JSON.stringify(firstClose));
    await focus(a.origin);
    await calls(s, 0);
    const next = await open(s, 'a');
    const pending = await submit(next.dialog, true);
    await page.keyboard.press('Escape');
    await focus(next.dialog.getByText(tr('Registrando…', 'Guardando…', 'Saving…'), { exact: true }));
    await page.evaluate(() => window.qa.write());
    const confirmed = await closed(next.dialog);
    ensure(confirmed.pendingRead && !confirmed.released && confirmed.origin, JSON.stringify(confirmed));
    await page.getByText(tr('Transação excluída!', '¡Transacción eliminada!', 'Transaction deleted!'), { exact: true }).waitFor();
    await page.evaluate(() => window.qa.refresh());
    await row(s, 'a').waitFor({ state: 'detached' });
    await page.getByText(tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.'), { exact: true }).waitFor();
    const b = await open(s, 'b');
    const dismiss = await btn(cancel, b.dialog);
    await focus(dismiss);
    await page.evaluate(async () => {
      window.qa.read();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    ensure(await b.dialog.isVisible() && (await b.dialog.innerText()).includes('Transação B'), 'A fechou ou alterou B');
    await focus(dismiss);
    await dismiss.click();
    const secondClose = await closed(b.dialog);
    ensure(secondClose.onOrigin && same(secondClose.rows, ['transaction-tx-b']) && !secondClose.pendingRead && secondClose.released,
      `GET obsoleto alterou a confirmação vigente: ${JSON.stringify(secondClose)}`);
    await focus(b.origin);
    return { pending, firstClose, confirmed, secondClose, ...await calls(s, 1, true) };
  }
  const late = {};
  for (const s of [spec.card, spec.account, spec.tx]) {
    const entity = s === spec.tx ? 'tx' : s.prefix;
    const both = [`${s.prefix}-a`, `${s.prefix}-b`];
    for (const how of ['Escape', 'Cancelar']) await scenario(`${entity}/Excluir/${how}`, async () => {
      const { dialog, origin } = await reset(s, how);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else await (await btn(cancel, dialog)).click();
      const point = await closed(dialog);
      await focus(origin);
      ensure(point.onOrigin && point.origin && same(point.rows, both) && !point.released && !point.pendingRead, JSON.stringify(point));
      return { point, ...await calls(s, 0) };
    });
    if (s === spec.tx) await scenario('tx/Excluir/A->B', competingRead);
    for (const order of ['early', 'late']) await scenario(`${entity}/Excluir/${order}`, async () => {
      const { dialog } = await reset(s, order);
      const pending = await submit(dialog);
      await page.evaluate(() => window.qa.write());
      const point = await closed(dialog);
      if (order === 'late') {
        ensure(point.pendingRead && !point.released && point.origin && same(point.rows, both), `GET não retido: ${JSON.stringify(point)}`);
        if (s !== spec.tx) {
          const survivor = await btn(s.fallback);
          ensure(point.onFallback && point.fallbackDisabled, JSON.stringify(point));
          await focus(survivor);
          for (const key of ['Enter', 'Space', 'click']) {
            if (key === 'click') {
              const box = await survivor.boundingBox();
              await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            } else await page.keyboard.press(key);
            ensure(await page.locator('[role="dialog"], [role="alertdialog"]').count() === 0, `Abertura indevida: ${key}`);
            await focus(survivor);
          }
        }
        await page.evaluate(() => window.qa.read());
      } else {
        ensure(point.early && point.released && !point.pendingRead && !point.origin && same(point.rows, both.slice(1)), `GET não antecipado: ${JSON.stringify(point)}`);
      }
      await row(s, 'a').waitFor({ state: 'detached' });
      await row(s, 'b').waitFor();
      await page.getByText(tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.'), { exact: true }).waitFor();
      const after = await page.evaluate(() => window.qa.snapshot());
      const evidence = { pending, point, after, ...await calls(s, 1) };
      ensure(!after.portal && !after.origin && after.released && !after.pendingRead && same(after.rows, both.slice(1)), JSON.stringify(evidence));
      if (order === 'late') late[entity] = evidence;
      ensure(point.onFallback && after.onFallback && after.connected, `Esperado ${s.fallback} no fechamento e após GET: ${JSON.stringify(order === 'late' ? late : evidence)}`);
      await focus(await btn(s.fallback));
      return evidence;
    });
  }
} });
