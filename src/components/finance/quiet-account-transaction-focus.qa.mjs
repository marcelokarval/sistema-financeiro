// A comparação PT de 25b44535 ↔ 938d867, incluindo o hash do shell, pertence a `control`.
import { runQuiet } from './quiet-qa-support.mjs';

const origins = ['criação local', 'edição local', 'edição local sem origem', 'atalho direto / escolha de conta',
  'ações rápidas / seletor', 'ações rápidas / editor', 'ações rápidas sem iniciador', 'sem contas / cadastro'];

const entry = `
  import Page from '@/app/page';
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  const { locale, theme } = window.quietCell;
  const accounts = ['a', 'b'].map(id => ({ id, name: 'Conta ' + id.toUpperCase(), type: 'BANK',
    balance: 20, color: '#22c55e', icon: 'wallet', isActive: true }));
  const rows = [{ id: 'tx-a', accountId: 'a', description: 'Movimento sintético', amount: 7.25, type: 'EXPENSE', date: '2026-02-03' }];
  const qa = window.qa = { calls: [], unexpected: [], refresh: useAppStore.getState().refresh, mode: 'normal' };
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    qa.calls.push({ method, url });
    if (method === 'GET') {
      if (url === '/api/accounts') return Response.json(qa.empty ? [] : accounts);
      if (url === '/api/categories' || url === '/api/transactions?accountId=b' ||
        /^\\/api\\/transactions\\?from=\\d{4}-\\d{2}-\\d{2}&to=\\d{4}-\\d{2}-\\d{2}$/.test(url)) return Response.json([]);
      if (url === '/api/transactions?accountId=a') {
        if (qa.mode === 'hold' && !qa.reply) return new Promise(resolve => {
          qa.reply = () => { delete qa.reply; resolve(Response.json(rows)); };
        });
        if (qa.mode !== 'hold') return Response.json(qa.mode === 'removed' ? [] : rows);
      }
    }
    qa.unexpected.push({method, url});
    throw new Error('Fora da fixture ' + url);
  };
  qa.mount = empty => {
    qa.empty = empty;
    history.replaceState(null, '', '/');
    useAppStore.getState().setCurrentView('accounts');
    createRoot(document.querySelector('#root')).render(<ThemeProvider attribute="class" forcedTheme={theme}>
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}><Page /></AppIntlProvider>
    </ThemeProvider>);
  };
`;

await runQuiet({
  cases: ['Cancelar', 'Escape'].flatMap(how => origins.map(name => `${name} / ${how}`)),
  height: 800, entry,
  plugins: [{ name: 'socket-offline', setup(build) {
    build.onLoad({ filter: /\/use-realtime\.ts$/ }, () => ({ loader: 'ts', contents: 'export function useRealtime(){return {isConnected:false}}' }));
  } }],
  run: async (page, { locale, width }, { scenario, ensure, control, focus, money }) => {
    const t = (pt, es, en) => ({ pt, es, en })[locale];
    const launch = t('Nova transação', 'Nueva transacción', 'New transaction');
    const picker = t('Novo lançamento', 'Nuevo movimiento', 'New entry');
    const newTx = t('Nova Transação', 'Nueva Transacción', 'New Transaction');
    const editTx = t('Editar Transação', 'Editar Transacción', 'Edit Transaction');
    const editLabel = t('Editar transação', 'Editar transacción', 'Edit transaction') + ' Movimento sintético';
    const register = t('Registrar', 'Registrar', 'Record');
    const cancel = t('Cancelar', 'Cancelar', 'Cancel');
    const create = t('Cadastrar conta', 'Registrar cuenta', 'Create account');
    const description = t('Descrição', 'Descripción', 'Description');
    const main = page.locator('main');
    const header = page.locator('header:has([aria-keyshortcuts="N"])');
    const button = (name, within = page) => within.getByRole('button', { name, exact: true });
    const global = button(launch, header);
    const local = button(launch, main);
    const edit = button(editLabel, main);
    const mobile = width < 901;
    const nav = mobile ? page.getByRole('navigation', { name: t('Navegação móvel', 'Navegación móvil', 'Mobile navigation'), exact: true }) : page.locator('#desktop-navigation');
    const quick = mobile ? button(t('Mais', 'Más', 'More'), nav) : button(t('Ações rápidas', 'Acciones rápidas', 'Quick actions'), header);
    const dialog = name => page.getByRole('dialog', { name, exact: true });
    async function ready(title, next) {
      const open = dialog(title);
      await open.waitFor();
      if (next) await control('button', next, open);
      ensure(await open.evaluate(node => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth && node.scrollWidth <= node.clientWidth + 1 &&
          left >= -1 && right <= innerWidth + 1 && top >= -1 && bottom <= innerHeight + 1;
      }), `Janela fora da área visível: ${title}`);
      return open;
    }
    async function detail() {
      await button(t('Contas', 'Cuentas', 'Accounts'), nav).click();
      const open = await control('button', t('Abrir conta', 'Abrir cuenta', 'Open account') + ' Conta A', main);
      ensure(await open.getAttribute('data-account-detail') === 'a', 'Conta A incorreta');
      await open.click();
      await edit.waitFor();
      await money(main.locator('dl.quiet-strip > div:first-child dd'), 20);
    }
    async function choose(viaMenu, empty = false) {
      if (viaMenu) {
        await quick.click();
        if (mobile) await button(t('Atalhos', 'Atajos', 'Shortcuts'), dialog(t('Mais destinos', 'Más destinos', 'More destinations'))).click();
        await (await control('menuitem', `${newTx} N`)).click();
      } else await global.click();
      const chooser = await ready(picker, empty ? create : 'Conta B');
      ensure(await dialog(newTx).count() === 0, 'Escolha de conta implícita');
      return chooser;
    }
    async function pick(chooser, option) {
      const handle = await chooser.elementHandle();
      await button(option, chooser).click();
      await page.waitForFunction(node => !node.isConnected && !document.querySelector('[data-slot="dialog-overlay"][data-state="closed"]'), handle);
      await handle.dispose();
      if (option === create) return ready(t('Nova Conta', 'Nueva Cuenta', 'New Account'));
      const editor = await ready(newTx, register);
      await editor.getByText(t('Registrar nova transação em ', 'Registrar nueva transacción en ', 'Record a new transaction in ') + option, { exact: true }).waitFor();
      const url = '/api/transactions?accountId=' + (option === 'Conta A' ? 'a' : 'b');
      await page.waitForFunction(path => window.qa.calls.some(c => c.url === path), url);
      return editor;
    }
    async function point(target) {
      await target.waitFor();
      const node = await target.elementHandle();
      await page.waitForFunction(el => el.isConnected && document.activeElement === el, node);
      await node.dispose();
      await focus(target);
      return target.evaluate(el => el.closest('li')?.querySelector('[data-quiet-focus]')?.dataset.quietFocus
        ?? el.closest('main,nav,header')?.localName + ':' + (el.getAttribute('aria-keyshortcuts') ?? el.getAttribute('aria-haspopup')));
    }
    for (const how of ['Cancelar', 'Escape']) {
      const test = (name, action, empty = false) => scenario(`${name} / ${how}`, async () => {
        await page.reload();
        await page.evaluate(value => window.qa.mount(value), empty);
        await global.waitFor();
        const points = await action();
        const { calls, pending } = await page.evaluate(() => ({ calls: window.qa.calls, pending: !!window.qa.reply }));
        ensure(!pending && calls.every(c => c.method === 'GET'), `Requisições: ${JSON.stringify(calls)}`);
        // A allowlist valida a janela mensal completa. A assinatura retém as multiplicidades por recurso e ID.
        const reads = calls.map(({ url }) => url.startsWith('/api/transactions?from=') ? 'month' : url.slice(5)).sort();
        return { points, reads: Object.fromEntries([...new Set(reads)].map(key => [key, reads.filter(r => r === key).length])) };
      });
      const close = async editor => {
        if (how === 'Escape') await page.keyboard.press('Escape');
        else await button(cancel, editor).click();
        await page.locator('[data-slot="dialog-content"]').waitFor({ state: 'detached' });
      };
      await test('criação local', async () => {
        await detail();
        await local.click();
        const open = await ready(newTx, register);
        const field = open.getByLabel(description, { exact: true });
        await field.fill('Rascunho sintético');
        ensure(await field.inputValue() === 'Rascunho sintético', 'Rascunho ausente');
        await close(open);
        return [await point(local)];
      });
      for (const removed of [false, true]) await test(removed ? 'edição local sem origem' : 'edição local', async () => {
        await detail();
        const origin = await edit.elementHandle();
        await edit.click();
        const open = await ready(editTx, t('Salvar', 'Guardar', 'Save'));
        ensure(await open.getByLabel(description, { exact: true }).inputValue() === 'Movimento sintético', 'Outra transação');
        if (removed) {
          // A R15 conserva a última leitura no refresh. Retirar a linha por GET antes de reter o GET seguinte.
          await page.evaluate(() => { window.qa.mode = 'removed'; window.qa.refresh(); });
          await page.waitForFunction(el => !el.isConnected, origin);
          await page.evaluate(() => { window.qa.mode = 'hold'; window.qa.refresh(); });
          await page.waitForFunction(() => !!window.qa.reply);
        }
        await origin.dispose();
        await close(open);
        if (!removed) return [await point(edit)];
        const fallback = await point(local);
        await page.evaluate(() => window.qa.reply());
        await edit.waitFor();
        return [fallback, await point(local)];
      });
      await test('atalho direto / escolha de conta', async () => {
        await detail();
        await close(await pick(await choose(false), 'Conta B'));
        return [await point(global)];
      });
      await test('ações rápidas / seletor', async () => {
        await close(await choose(true));
        return [await point(quick)];
      });
      await test('ações rápidas / editor', async () => {
        await close(await pick(await choose(true), 'Conta A'));
        return [await point(quick)];
      });
      await test('ações rápidas sem iniciador', async () => {
        // O atalho ? usa o controle ativo; escolher a conta desmonta a linha da lista naturalmente.
        const row = await control('button', t('Abrir conta', 'Abrir cuenta', 'Open account') + ' Conta B', main);
        const origin = await row.elementHandle();
        await row.focus();
        await page.keyboard.press('?');
        await (await control('menuitem', `${newTx} N`)).click();
        const editor = await pick(await ready(picker, 'Conta A'), 'Conta A');
        ensure(!await origin.evaluate(node => node.isConnected), 'Iniciador ainda conectado');
        await origin.dispose();
        await close(editor);
        return [await point(global)];
      });
      await test('sem contas / cadastro', async () => {
        const chooser = await choose(false, true);
        await chooser.getByText(t('Cadastre uma conta antes de registrar um lançamento.', 'Registra una cuenta antes de crear un movimiento.',
          'Create an account before recording an entry.'), { exact: true }).waitFor();
        await close(await pick(chooser, create));
        return [await point(global)];
      }, true);
    }
  },
});
