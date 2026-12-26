// Candidato isolado (.zscripts/quiet-qa.py). Os pares PT permanecem no modo control.
import { runQuiet } from './quiet-qa-support.mjs';

const scenarios = [
  'testemunha do tema e viewport',
  ...['carteira', 'detalhe'].map(origin => `investimentos/${origin}/Tab-Escape-Cancelar`),
  ...['list', 'detail'].map(origin => `consorcios/${origin}/Tab-Escape-Cancelar`),
  ...['criação', 'carteira', 'detalhe'].flatMap(origin => ['http', 'transport', 'http após OK', '422', '202'].map(result =>
    `investimentos/${origin}/gravação/${result}`)),
  ...['carteira', 'detalhe'].flatMap(origin => [
    `investimentos/${origin}/exclusão/GET imediato`, `investimentos/${origin}/exclusão/GET retido`,
    `investimentos/${origin}/editor-A-B`, `investimentos/${origin}/cancelar-A-B`,
  ]),
  ...['list', 'detail'].flatMap(origin => [
    `${origin}/Excluir/early`, `${origin}/Excluir/late`,
    ...['http', 'invalid-json', 'transport', '422', '202'].map(mode => `${origin}/Editar/${mode}+retry`),
  ]),
];

// IDs compactos: o resumo das 18 células trafega em uma linha. Preservar list/Excluir/late.
const ids = Object.fromEntries(scenarios.map(name => [name, name
  .replace('testemunha do tema e viewport', 'tema')
  .replace('investimentos/', 'I/').replace('consorcios/', 'C/')
  .replace('criação/', 'nova/').replace('carteira/', 'L/').replace('detalhe/', 'D/')
  .replace('gravação/', '').replace('http após OK', 'ok-503').replace('transport', 'rede')
  .replace('Tab-Escape-Cancelar', 'Tab').replace('exclusão/GET imediato', 'del/early').replace('exclusão/GET retido', 'del/late')
  .replace('Editar/', 'put/').replace('invalid-json', 'bad').replace('+retry', '+')
]));

// Apenas transporte. As promessas pertencem à requisição, não ao diálogo aberto.
function transport(domain) {
  const qa = window.qa = { calls: [], pending: {}, unexpected: [], replies: [], timing: [], attempts: [] };
  const collection = `/api/${domain}`;
  const hold = key => new Promise((resolve, reject) => {
    if (qa.pending[key]) qa.unexpected.push(`duplicada: ${key}`);
    qa.pending[key] = { resolve, reject };
  });
  const investments = ['a', 'b'].map(id => ({ id, name: `Investimento ${id.toUpperCase()}`,
    type: 'CDB', investedAmount: 1200, currentBalance: 1350, yieldRate: 0 }));
  const history = (id, description) => Response.json([{ id: `hist-${id}`, investmentId: id,
    description, type: 'APORTE', amount: 12, date: '2026-05-01' }]);
  const consortiums = ['a', 'b'].map(id => ({ id, description: `Cota ${id.toUpperCase()}`, group: '9', quota: id,
    administrator: 'Administradora sintética', totalAmount: 900, fundedAmount: 300, monthlyPayment: 300,
    installmentCount: 3, paidInstallments: 1, startDate: '2026-01-01', nextAssemblyDate: '2026-05-15T00:00:00.000Z',
    assembliesAttended: 1, status: 'CONTEMPLATED', categoryId: null, category: null, accountId: null, isActive: true }));
  const rows = domain === 'investments' ? investments : consortiums;
  qa.reply = (key, result) => {
    const { resolve, reject } = qa.pending[key];
    delete qa.pending[key];
    qa.replies.push([key, result]);
    if (result === 'transport') return reject(new Error('Transporte interrompido'));
    if (result === 'invalid-json') return resolve(new Response('não JSON', { status: 503 }));
    if (result === 'http' || result === '422') return resolve(Response.json({ error: 'Falha sintética' },
      { status: result === 'http' ? 503 : 422 }));
    if (key === 'write') return resolve(new Response(null, { status: result === '202' ? 202 : 204 }));
    if (key === 'history') return resolve(history('a', 'Histórico A atrasado'));
    if (result === 'antiga') return resolve(Response.json([{ ...rows[0], name: 'A obsoleto' }, rows[1]]));
    if (result === 'delete') qa.released = true;
    resolve(Response.json(result === 'delete' ? rows.slice(1) : rows));
  };
  let initial = true;
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    qa.calls.push({ method, url, ...(init?.body ? { body: init.body } : {}) });
    if (url === collection && ['POST', 'PUT', 'DELETE'].includes(method)) return hold('write');
    if (method === 'GET') {
      if (url === '/api/accounts') return Response.json([{ id: 'qa-account', name: 'Conta sintética' }]);
      if (url === '/api/categories') return Response.json([{ id: 'qa-category', name: 'Categoria sintética', type: 'EXPENSE' }]);
      if (url === '/api/investments/transactions') return Response.json([]);
      if (url === '/api/investments/transactions?investmentId=a' && qa.holdHistory) {
        qa.holdHistory = false;
        return hold('history');
      }
      if (['/api/investments/transactions?investmentId=a', '/api/investments/transactions?investmentId=b'].includes(url)) {
        return history(url.at(-1), `Histórico ${url.at(-1).toUpperCase()}`);
      }
      if (url === '/api/consortiums/installments?consortiumId=a') return Response.json(qa.installments ?? []);
      if (url === collection) {
        if (initial) { initial = false; return Response.json(rows); }
        if (qa.immediate) return Response.json(rows);
        if (qa.failRead) {
          qa.failRead = false;
          qa.refreshStatus = 503;
          return new Response(null, { status: 503 });
        }
        if (qa.replaceRead) return Response.json([{ ...rows[0], name: 'A confirmado' }, rows[1]]);
        if (qa.early) {
          qa.released = true;
          const sample = phase => qa.timing.push({ phase, connected: qa.portal.isConnected,
            rowA: !!document.querySelector('#investment-row-a, #consortium-open-a') });
          sample('GET iniciado');
          const response = Response.json(rows.slice(1));
          response.json = async () => {
            sample('corpo do GET decodificado');
            return rows.slice(1);
          };
          return response;
        }
        return hold('read');
      }
    }
    qa.unexpected.push(`${method} ${url}`);
    throw new Error(`Requisição inesperada: ${method} ${url}`);
  };
}

const entry = `
  import { createRoot } from 'react-dom/client';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { FinanceToaster } from './finance-toaster';
  import { ThemeProvider } from 'next-themes';
  import { InvestmentsView } from './investments-view';
  import { useAppStore } from '@/lib/store';
  import { ConsortiumsView } from './consortiums-view';
  const {locale, theme} = window.quietCell;
  window.mount = domain => {
    (${transport.toString()})(domain);
    window.qa.reload = () => useAppStore.getState().refresh();
    const View = domain === 'investments' ? InvestmentsView : ConsortiumsView;
    createRoot(document.getElementById('root')).render(
      <ThemeProvider attribute="class" forcedTheme={theme} disableTransitionOnChange>
        <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
          <main id="fixture" tabIndex={-1} className="h-dvh overflow-y-auto bg-background p-3"><View /><FinanceToaster /></main>
        </AppIntlProvider>
      </ThemeProvider>);
  };
`;

await runQuiet({ cases: Object.values(ids), data: ids, entry, height: 900,
  run: async (page, { locale, width, data }, { scenario, control, focus: verifyFocus, money, ensure }) => {
    async function focus(locator) {
      try { await verifyFocus(locator); }
      catch (error) {
        const context = await page.evaluate(() => {
          const el = document.activeElement;
          return { tag: el.localName, id: el.id, role: el.getAttribute('role'), slot: el.getAttribute('data-slot'),
            point: window.qa.point, calls: window.qa.calls, attempts: window.qa.attempts };
        });
        throw new Error(`${error.message}: ${locator} ${JSON.stringify(context)}`);
      }
    }
    const label = (pt, es, en) => ({ pt, es, en })[locale];
    const cancel = label('Cancelar', 'Cancelar', 'Cancel');
    const close = label('Fechar formulário', 'Cerrar formulario', 'Close form');
    const save = label('Salvar', 'Guardar', 'Save');
    const remove = label('Excluir', 'Eliminar', 'Delete');
    const check = label('Conferir registro', 'Comprobar registro', 'Check record');
    const refresh = label('Atualizar lista', 'Actualizar lista', 'Refresh list');
    const readback = label('Gravado. Não foi possível atualizar a lista.', 'Guardado. No se pudo actualizar la lista.', 'Saved. Could not update the list.');
    const uncertain = label('Não foi possível confirmar a gravação. Confira o registro antes de repetir.',
      'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.', 'Could not confirm the operation. Check the record before trying again.');
    const rejected = label('Não foi possível gravar. Confira os dados e tente novamente.',
      'No se pudo guardar. Revisa los datos e inténtalo de nuevo.', 'Could not save. Check the details and try again.');
    const equal = (got, expected, why) => ensure(JSON.stringify(got) === JSON.stringify(expected),
      `${why}: ${JSON.stringify(got)} ≠ ${JSON.stringify(expected)}`);
    const button = (name, root = page) => root.getByRole('button', { name, exact: true });
    const text = (name, root = page) => root.getByText(name, { exact: true });
    const toast = (kind, message) => text(message, page.locator(`[data-sonner-toast][data-type="${kind}"]`)).waitFor();
    const calls = () => page.evaluate(() => window.qa.calls);
    const get = url => ({ method: 'GET', url });
    const write = (method, url, body) => ({ method, url, body: JSON.stringify(body) });
    const wait = key => page.waitForFunction(k => !!window.qa.pending[k], key);
    const reply = (key, result) => page.evaluate(args => window.qa.reply(...args), [key, result]);
    const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    async function reflow(node) {
      const box = await node.evaluate(el => {
        const { left, right } = el.getBoundingClientRect();
        return { left, right, inner: el.clientWidth, content: el.scrollWidth, doc: document.documentElement.scrollWidth };
      });
      ensure(box.doc <= width && box.left >= -1 && box.right <= width + 1 && box.content <= box.inner + 1,
        `overflow: ${JSON.stringify(box)}`);
    }
    async function observe(domain, action, variation) {
        await page.reload();
        await page.evaluate(key => window.mount(key), domain.key);
        for (const letter of ['A', 'B']) {
          const row = await control('button', domain.open(letter));
          equal(await row.getAttribute('id'), domain.row + letter.toLowerCase(), 'identidade da linha');
        }
        await control('heading', domain.title);
        await money(page.locator('dt').and(text(domain.metric)).locator('xpath=following-sibling::dd[1]'), domain.amount);
        await reflow(page.locator('#fixture'));
        const observations = await action(variation);
        const facts = await page.evaluate(() => {
          const { pending, calls, replies, timing, attempts, unexpected } = window.qa;
          return { pending: Object.keys(pending), calls, replies, timing, attempts, unexpected };
        });
        equal(facts.pending, [], 'requisição sem resposta');
        equal(facts.unexpected, [], 'chamadas imprevistas');
        await reflow(page.locator('#fixture'));
        return { ...facts, ...observations, active: await page.evaluate(() => document.activeElement.localName) };
    }
    async function exercise(id, domain, action, variations = ['original']) {
      await scenario(data[id], async () => {
        const cases = [];
        for (const variant of variations) cases.push(await observe(domain, action, variant));
        // r: métodos e foco final por subcaso; s: assinatura dos URLs, corpos,
        // intercalamentos, estados do portal e rascunhos após as asserções diretas.
        return page.evaluate(async traces => {
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(traces))));
          const methods = { GET: 'G', PUT: 'U', POST: 'P', DELETE: 'D' };
          const r = traces.map(({ calls, active }) => calls.map(c => methods[c.method]).join('') + ':' +
            (({ button: 'B', h1: 'H', body: 'D' })[active] ?? active)).join('/');
          return { r, s: btoa(String.fromCharCode(...digest.slice(0, 9))) };
        }, cases);
      });
    }
    // Aguardar estabilidade sem rolar, corrigir foco ou posicionar o ponteiro.
    async function stable() {
      await page.evaluate(async () => {
        const main = document.querySelector('main');
        let frames = 0;
        const observer = new MutationObserver(() => { frames = 0; });
        observer.observe(main, { subtree: true, childList: true, characterData: true });
        try {
          for (let i = 0; i < 60; i++) {
            const active = document.activeElement;
            const y = main.scrollTop;
            await new Promise(resolve => requestAnimationFrame(resolve));
            frames = active === document.activeElement && y === main.scrollTop ? frames + 1 : 0;
            if (frames >= 4) return;
          }
          throw new Error('sem estabilização de conteúdo, rolagem e foco');
        } finally { observer.disconnect(); }
      });
    }
    async function originVisible(trigger) {
      const state = await trigger.evaluate(el => {
        const { top, bottom, left, right, width, height } = el.getBoundingClientRect();
        const main = el.closest('main').getBoundingClientRect();
        const visible = top >= Math.max(0, main.top) && bottom <= Math.min(innerHeight, main.bottom)
          && left >= Math.max(0, main.left) && right <= Math.min(innerWidth, main.right) && width > 0 && height > 0;
        return { top, bottom, left, right, visible, same: el === window.qa.origin && el === document.activeElement };
      });
      ensure(state.same && state.visible, `acionador original fora de main ou inativo ${JSON.stringify(state)}`);
      await focus(trigger);
    }
    async function guard(trigger) {
      const before = await calls();
      equal(await trigger.getAttribute('aria-disabled'), 'true', 'trava acessível');
      for (const gesture of ['Enter', 'Space', 'click']) {
        await originVisible(trigger);
        if (gesture === 'click') {
          const [x, y] = await trigger.evaluate(el => {
            const box = el.getBoundingClientRect();
            const x = box.left + box.width / 2, y = box.top + box.height / 2;
            if (!el.contains(document.elementFromPoint(x, y))) throw new Error('acionador coberto durante trava');
            return [x, y];
          });
          await page.mouse.click(x, y);
        } else await page.keyboard.press(gesture);
        await frame();
        await originVisible(trigger);
        equal(await page.locator('[role="dialog"],[role="alertdialog"]').count(), 0, `${gesture} reabriu editor`);
        equal(await calls(), before, `${gesture} repetiu chamada`);
      }
    }
    async function recover(trigger, name) {
      const source = await control('button', name);
      await source.hover();
      await page.mouse.down();
      await focus(source);
      await page.mouse.up();
      await wait('read');
      await source.waitFor({ state: 'detached' });
      ensure(await trigger.isDisabled(), 'reabertura antes de terminar o GET');
      await reply('read', 'ok');
      await page.waitForFunction(() => window.qa.origin.getAttribute('aria-disabled') !== 'true');
      await stable();
      await originVisible(trigger);
    }
    async function chooseOther() {
      // No detalhe o botão de edição pode ser a última parada habilitada.
      const detail = await page.locator('#investment-detail-title, #consortium-detail-title').count();
      await page.keyboard.press(detail ? 'Shift+Tab' : 'Tab');
      const chosen = await page.evaluate(() => {
        const el = document.activeElement;
        window.qa.chosen = el;
        return el.isConnected && ![window.qa.origin, document.body, document.documentElement].includes(el);
      });
      ensure(chosen, 'Tab não alcançou outro controle');
    }
    async function keptChoice() {
      await stable();
      ensure(await page.evaluate(() => window.qa.chosen.isConnected && window.qa.chosen === document.activeElement),
        'resposta capturou foco após escolha voluntária');
    }
    async function tabTo(start, target) {
      await start.focus();
      await focus(start);
      for (let step = 0; step < 6; step++) {
        await page.keyboard.press('Tab');
        if (await target.evaluate(el => el === document.activeElement)) {
          await focus(target);
          ensure(await target.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'
            && parseFloat(getComputedStyle(el).outlineWidth) > 0), 'Tab sem contorno visível');
          return;
        }
      }
      throw new Error(`Tab não alcançou ${target}`);
    }
    async function openDialog(domain, origin, action, letter = 'A', keyboard = false) {
      const list = origin === 'carteira' || origin === 'list';
      const name = list ? domain.action(action, letter) : domain[action];
      let previous;
      if (list) {
        const summary = page.locator(`summary[aria-label="${domain.more(letter)}"]`);
        const expanded = () => summary.evaluate(el => el.parentElement.open);
        if (!await expanded()) {
          equal(await button(name).count(), 0, 'ação exposta com menu fechado');
          if (keyboard) {
            await tabTo(button(domain.open(letter)), summary);
            await page.keyboard.press('Enter');
          } else await summary.click();
        }
        ensure(await expanded(), 'Mais ações não expandiu');
        await reflow(summary.locator('..'));
        previous = action === 'edit' ? summary : button(domain.action('edit', letter));
      } else if (keyboard) previous = button(action === 'edit' ? domain.back : domain.edit);
      const trigger = await control('button', name);
      if (keyboard) await tabTo(previous, trigger);
      else await trigger.focus();
      await focus(trigger);
      await trigger.evaluate(el => {
        window.qa.origin = el;
        window.qa.point = null;
      });
      if (keyboard) await page.keyboard.press('Enter');
      else await trigger.click();
      const deleting = action === 'delete';
      const role = deleting ? 'alertdialog' : 'dialog';
      const portal = await control(role, domain[`${action}Title`]);
      equal(await page.locator('[role="dialog"], [role="alertdialog"]').count(), 1, 'papel modal duplicado');
      if (!deleting) await control('button', close, portal);
      else ensure((await portal.innerText()).includes(domain.record(letter)), 'identidade ausente na exclusão');
      await reflow(portal);
      await portal.evaluate(node => {
        const qa = window.qa;
        qa.portal = node;
        node.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
          const active = document.activeElement;
          qa.point = { portal: node.isConnected, origin: qa.origin.isConnected, returned: active === qa.origin,
            tag: active.localName, connected: active.isConnected, fallback: active === document.getElementById('consortium-create'),
            list: !!document.getElementById('consortium-list-title'), a: !!document.getElementById('consortium-open-a'),
            b: !!document.getElementById('consortium-open-b'), released: !!qa.released, waiting: !!qa.pending.read };
        }), { once: true });
      });
      return { trigger, portal };
    }
    async function closed(target, returns = false) {
      await page.waitForFunction(() => window.qa.point !== null);
      const point = await page.evaluate(() => window.qa.point);
      ensure(!point.portal && point.connected && !['body', 'html'].includes(point.tag), `desmonte: ${JSON.stringify(point)}`);
      equal(await page.locator('[role="dialog"], [role="alertdialog"]').count(), 0, 'portal residual');
      if (returns) {
        ensure(point.origin && point.returned, `origem trocada: ${JSON.stringify(point)}`);
        await originVisible(target);
        await stable();
        await originVisible(target);
      } else await focus(target);
      return point;
    }
    async function cancelDialog(domain, origin, action, how, keyboard) {
      const before = await calls();
      const { portal, trigger } = await openDialog(domain, origin, action, 'A', keyboard);
      await page.keyboard.press('Tab');
      ensure(await portal.evaluate(node => node.contains(document.activeElement)), 'Tab escapou da casca');
      if (how === 'outside') {
        const slot = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, 3)?.dataset.slot);
        equal(slot, action === 'delete' ? 'alert-dialog-overlay' : 'dialog-overlay', 'alvo fora do portal');
        await page.mouse.click(width / 2, 3);
        if (action === 'delete') {
          await frame();
          ensure(await portal.isVisible(), 'clique externo dispensou confirmação');
          await button(cancel, portal).click();
        }
      } else if (how === 'teclado') {
        const target = button(cancel, portal);
        for (let step = 0; step < 15 && !await target.evaluate(el => el === document.activeElement); step++) {
          await page.keyboard.press('Tab');
        }
        await focus(target);
        await page.keyboard.press('Enter');
      } else if (how === 'Escape') await page.keyboard.press('Escape');
      else await button(cancel, portal).click();
      const point = await closed(trigger, true);
      equal(await calls(), before, 'cancelamento consultou ou gravou');
      return point;
    }
    async function send(portal, name, pendingName = name, double = false) {
      const submit = await control('button', name, portal);
      const status = portal.locator('p[aria-atomic="true"]');
      await submit.evaluate(button => {
        const qa = window.qa;
        const status = qa.portal.querySelector('p[aria-atomic="true"]');
        const attempt = { announced: false, submits: 0 };
        qa.attempts.push(attempt);
        qa.status = status;
        qa.down = [];
        const events = new AbortController();
        qa.endCapture = () => events.abort();
        const options = { signal: events.signal, capture: true };
        status.addEventListener('focusin', () => { attempt.announced = status.getAttribute('role') === 'status'; }, options);
        button.addEventListener('click', () => attempt.submits++, options);
        document.addEventListener('pointerdown', event => {
          qa.down.push({ trusted: event.isTrusted, submit: button.contains(event.target), slot: event.target.dataset.slot,
            x: event.clientX, y: event.clientY, bottom: qa.portal.getBoundingClientRect().bottom,
            focused: status.isConnected && document.activeElement === status && status.getAttribute('role') === 'status' });
        }, options);
      });
      if (double) {
        // O segundo pressionamento ocorre no mesmo pixel, após o alerta sair do layout.
        // Usar o centro no contraste original; na barra desktop, a borda interna inferior.
        const box = await submit.boundingBox();
        await submit.dblclick({ position: { x: box.width / 2, y: width === 360 ? box.height / 2 : box.height - 5 } });
      } else await submit.click();
      await wait('write');
      const down = await page.evaluate(() => { window.qa.endCapture(); return window.qa.down; });
      ensure(down.length === (double ? 2 : 1) && down.every(e => e.trusted) && down[0].submit,
        `pointerdown inválido: ${JSON.stringify(down)}`);
      if (double) {
        const [first, second] = down;
        ensure(second.slot === 'dialog-overlay' && second.focused && second.y > second.bottom && first.bottom > second.bottom
          && first.x === second.x && first.y === second.y, `segundo pressionamento sem sobreposição ou foco: ${JSON.stringify(down)}`);
      }
      const attempt = await page.evaluate(() => window.qa.attempts.at(-1));
      ensure(attempt.announced && attempt.submits === 1, `ativação: ${JSON.stringify(attempt)}`);
      await frame();
      ensure(await status.evaluate(el => el === window.qa.status && el.getAttribute('role') === 'status'), 'anúncio substituído');
      await focus(status);
      equal(await status.innerText(), label('Registrando…', 'Guardando…', 'Saving…'), 'anúncio de envio');
      const footer = portal.locator('[inert][aria-busy="true"]').filter({ has: text(pendingName) });
      ensure(await footer.locator('button').and(text(pendingName)).isDisabled(), 'confirmação pendente habilitada');
      ensure(await text(cancel, footer).isVisible(), 'Cancelar não protegido pelo rodapé inerte');
      await page.keyboard.press('Escape');
      await frame();
      ensure(await portal.isVisible(), 'Escape fechou envio em voo');
      ensure(await status.evaluate(el => el === window.qa.status && el.isConnected && el.getAttribute('role') === 'status'),
        'Escape substituiu o anúncio');
      await focus(status);
    }
    async function refusal(portal, message) {
      await text(message, page.locator('[data-sonner-toast][data-type="error"][data-front="true"]')).waitFor();
      const alert = portal.locator('p[role="alert"][aria-atomic="true"]');
      equal(await alert.innerText(), rejected, 'recusa não anunciada');
      await focus(alert);
      ensure(await button(check, portal).count() === 0, '422 exigiu conferência');
    }
    async function locked(portal, name) {
      await toast('error', uncertain);
      await text(uncertain, portal).waitFor();
      ensure(await button(name, portal).isDisabled(), 'reenvio liberado sem conferência');
      await control('button', check, portal);
      ensure(await portal.evaluate(node => node.contains(document.activeElement)), 'foco escapou na incerteza');
    }
    const inv = {
      key: 'investments', title: label('Investimentos', 'Inversiones', 'Investments'), row: 'investment-row-',
      metric: label('Posição registrada', 'Posición registrada', 'Recorded position'), amount: 2700,
      record: id => `Investimento ${id}`,
      open: id => `${label('Ver movimentações', 'Ver movimientos', 'View transactions')}: Investimento ${id}`,
      more: id => `${label('Mais ações', 'Más acciones', 'More actions')}: Investimento ${id}`,
      action: (kind, id) => `${inv[kind]}: Investimento ${id}`,
      edit: label('Editar investimento', 'Editar inversión', 'Edit investment'),
      delete: label('Excluir investimento', 'Eliminar inversión', 'Delete investment'),
      editTitle: label('Editar Investimento', 'Editar Inversión', 'Edit Investment'),
      deleteTitle: label('Excluir Investimento', 'Eliminar Inversión', 'Delete Investment'),
      back: label('Voltar aos investimentos', 'Volver a inversiones', 'Back to investments'),
      create: label('Novo investimento', 'Nueva inversión', 'New investment'),
      createTitle: label('Novo Investimento', 'Nueva Inversión', 'New Investment'),
    };
    const invUrl = '/api/investments';
    const dividends = `${invUrl}/transactions`;
    const history = id => `${dividends}?investmentId=${id}`;
    const saving = label('Salvando…', 'Guardando…', 'Saving…');
    const saveError = label('Erro ao salvar investimento', 'Error al guardar la inversión', 'Error saving investment');
    const updated = label('Investimento atualizado!', '¡Inversión actualizada!', 'Investment updated!');
    const nameField = portal => portal.getByRole('textbox', { name: label('Nome', 'Nombre', 'Name'), exact: true });
    const invTitle = origin => page.locator(origin === 'detalhe' ? '#investment-detail-title' : '#investments-title');
    const invStart = async (origin, letter = 'A', defer = false) => {
      if (origin === 'detalhe') {
        if (defer) await page.evaluate(() => { window.qa.holdHistory = true; });
        await button(inv.open(letter)).click();
        await focus(await control('heading', inv.record(letter)));
        if (defer) await wait('history');
        else await text(`Histórico ${letter}`).waitFor();
      }
      return calls();
    };
    await exercise('testemunha do tema e viewport', inv, async () => {
      const witness = await page.locator('#fixture').evaluate(el => ({
        width: innerWidth, painted: getComputedStyle(el).backgroundColor === getComputedStyle(document.body).backgroundColor,
        rows: [...el.querySelectorAll('[id^="investment-row-"]')].map(n => n.id),
      }));
      equal(witness, { width, painted: true, rows: ['investment-row-a', 'investment-row-b'] }, 'tema ou carteira');
      return witness;
    });
    for (const origin of ['carteira', 'detalhe']) {
      await exercise(`investimentos/${origin}/Tab-Escape-Cancelar`, inv, async () => {
        await invStart(origin);
        const points = [];
        for (const action of ['edit', 'delete']) for (const how of ['Escape', 'Cancelar']) {
          points.push(await cancelDialog(inv, origin, action, how, true));
        }
        return { points };
      });
    }
    for (const origin of ['criação', 'carteira', 'detalhe']) {
      const create = origin === 'criação';
      const submit = create ? label('Criar', 'Crear', 'Create') : save;
      const reads = [get(invUrl), ...(origin === 'detalhe' ? [get(history('a'))] : [])];
      for (const result of ['http', 'transport', 'http após OK', '422', '202']) {
        await exercise(`investimentos/${origin}/gravação/${result}`, inv, async variant => {
          const before = await invStart(origin);
          const { portal, trigger } = await openDialog(inv, origin, create ? 'create' : 'edit');
          const name = nameField(portal);
          equal(await name.inputValue(), create ? '' : 'Investimento A', 'cadastro incorreto');
          await name.fill('  ');
          await button(submit, portal).click();
          await toast('error', label('Informe o nome do investimento', 'Ingresa el nombre de la inversión', 'Enter the investment name'));
          equal(await calls(), before, 'nome inválido enviou mutação');
          await name.fill('  Rascunho sintético  ');
          const mutation = create
            ? write('POST', invUrl, { name: 'Rascunho sintético', type: 'STOCK', investedAmount: 0, yieldRate: 0 })
            : write('PUT', invUrl, { id: 'a', name: 'Rascunho sintético' });
          await send(portal, submit, saving);
          const expected = [...before, mutation];
          equal(await calls(), expected, 'método/destino/payload');
          const confirmed = result === 'http após OK';
          await reply('write', confirmed ? 'ok' : result);
          if (confirmed) {
            await wait('read');
            await toast('success', create ? label('Investimento criado!', '¡Inversión creada!', 'Investment created!') : updated);
            const point = await closed(trigger, true);
            ensure(point.origin && point.waiting && await trigger.isDisabled(), 'origem ou trava de releitura ausente');
            await guard(trigger);
            expected.push(...reads);
            equal(await calls(), expected, 'GETs após confirmação');
            if (variant !== 'original') {
              if (variant === 'tab') await chooseOther();
              await reply('read', 'ok');
              await text(label('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.')).waitFor();
              if (variant === 'tab') await keptChoice();
              else { await stable(); await originVisible(trigger); }
              ensure(await trigger.isEnabled(), 'trava após GET');
              equal(await calls(), expected, 'GET repetido');
              return { point };
            }
            await reply('read', 'http');
            await text(readback).waitFor();
            if (origin !== 'detalhe') await text(label('Não foi possível carregar os investimentos.',
              'No fue posible cargar las inversiones.', 'Could not load investments.')).waitFor();
            const after = await trigger.evaluate(el => ({ connected: el.isConnected, returned: el === document.activeElement,
              tag: document.activeElement.localName, same: el === window.qa.origin }));
            ensure(point.returned && after.returned && after.connected && after.same,
              `origem antes/depois do GET 503: ${JSON.stringify({ point, after })}`);
            await stable();
            await originVisible(trigger);
            ensure(await trigger.isDisabled() && !await page.getByRole('dialog').count(), '503 reabriu ou liberou editor');
            await recover(trigger, refresh);
            await text(label('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.')).waitFor();
            equal(await calls(), [...expected, ...reads], 'recuperação sem nova escrita');
            ensure(await trigger.isEnabled(), 'origem não liberada');
            return { point };
          }
          if (result === '422') await refusal(portal, saveError);
          else await locked(portal, submit);
          const draft = await name.inputValue();
          equal(draft, '  Rascunho sintético  ', 'rascunho alterado');
          equal(await calls(), expected, 'falha disparou GET');
          const failureFocus = await page.evaluate(() => document.activeElement.localName);
          if (result === '422') {
            ensure(await button(submit, portal).isEnabled(), 'recusa bloqueou correção');
            await name.fill('Corrigido');
            if (variant === 'imediato') {
              await page.evaluate(() => { window.qa.immediate = true; });
              await send(portal, submit, saving);
              await reply('write', 'ok');
              const point = await closed(trigger, true);
              await text(label('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.')).waitFor();
              await originVisible(trigger);
              const correction = create
                ? write('POST', invUrl, { name: 'Corrigido', type: 'STOCK', investedAmount: 0, yieldRate: 0 })
                : write('PUT', invUrl, { id: 'a', name: 'Corrigido' });
              equal(await calls(), [...expected, correction, ...reads], 'correção após 422');
              return { point, draft, failureFocus };
            }
            await button(cancel, portal).click();
            const point = await closed(trigger, true);
            equal(await calls(), expected, 'Cancelar reenviou');
            return { point, draft, failureFocus };
          }
          await button(cancel, portal).click();
          const point = await closed(trigger, true);
          ensure(point.origin && await trigger.isDisabled(), 'cancelamento perdeu a trava');
          equal(await calls(), expected, 'Cancelar consultou ou gravou');
          await guard(trigger);
          await recover(trigger, check);
          await text(label('Lista atualizada. Confira se a operação foi registrada antes de repetir.',
            'Lista actualizada. Comprueba si la operación se registró antes de repetirla.',
            'List updated. Check whether the operation was recorded before trying again.')).waitFor();
          equal(await calls(), [...expected, ...reads], 'conferência repetiu escrita');
          ensure(await trigger.isEnabled(), 'trava persistiu após conferência');
          return { point, draft, failureFocus };
        }, result === 'http após OK' ? ['original', 'retido', 'tab'] : result === '422' ? ['original', 'imediato'] : ['original']);
      }
    }
    for (const origin of ['carteira', 'detalhe']) {
      for (const order of ['GET imediato', 'GET retido']) {
        await exercise(`investimentos/${origin}/exclusão/${order}`, inv, async () => {
          const before = await invStart(origin);
          const { portal } = await openDialog(inv, origin, 'delete');
          const deletion = write('DELETE', invUrl, { id: 'a' });
          await send(portal, remove);
          await reply('write', '422');
          await refusal(portal, label('Erro ao excluir investimento', 'Error al eliminar la inversión', 'Error deleting investment'));
          equal(await calls(), [...before, deletion], 'DELETE recusado');
          await page.evaluate(early => { window.qa.early = early; }, order === 'GET imediato');
          await send(portal, remove);
          await reply('write', 'ok');
          const title = invTitle('carteira');
          const point = await closed(title);
          if (order === 'GET retido') {
            ensure(point.waiting && !point.released, 'GET não retido ao fechar');
            await control('button', inv.open('A'));
            await reply('read', 'delete');
          } else {
            const timing = await page.evaluate(() => window.qa.timing);
            equal(timing.map(t => t.phase), ['GET iniciado', 'corpo do GET decodificado'], 'GET imediato');
            ensure(point.released && !point.waiting, 'GET imediato retido');
          }
          await page.locator('#investment-row-a').waitFor({ state: 'detached' });
          await control('button', inv.open('B'));
          await frame();
          await focus(title);
          const after = await page.evaluate(() => ({ active: document.activeElement.id, origin: window.qa.origin.isConnected }));
          equal(after, { active: 'investments-title', origin: false }, 'foco após remoção');
          equal(await calls(), [...before, deletion, deletion, get(invUrl), get(dividends)], 'sequência de exclusão');
          return { point, after };
        });
      }

      // Durante o PUT o rodapé é inerte. Na recusa, cancelar A e abrir B;
      // no sucesso, substituir a releitura de A e entregar a antiga com B aberto.
      for (const canceled of [false, true]) {
        await exercise(`investimentos/${origin}/${canceled ? 'cancelar-A-B' : 'editor-A-B'}`, inv, async () => {
          const detail = origin === 'detalhe';
          const before = await invStart(origin, 'A', true);
          const a = await openDialog(inv, origin, 'edit');
          await nameField(a.portal).fill('Rascunho A');
          await send(a.portal, save, saving);
          const expected = [...before, write('PUT', invUrl, { id: 'a', name: 'Rascunho A' })];
          equal(await calls(), expected, 'PUT de A');
          let first;
          if (canceled) {
            await reply('write', '422');
            await refusal(a.portal, saveError);
            await button(cancel, a.portal).click();
            first = await closed(a.trigger, true);
          } else {
            await reply('write', 'ok');
            await wait('read');
            await toast('success', updated);
            first = await closed(a.trigger, true);
            ensure(first.waiting && await a.trigger.isDisabled(), 'origem liberada com GET pendente');
            expected.push(get(invUrl), ...(detail ? [get(history('a'))] : []));
            equal(await calls(), expected, 'releitura de A');
            await page.evaluate(() => { window.qa.replaceRead = true; window.qa.reload(); });
            expected.push(get(invUrl), get(dividends), ...(detail ? [get(history('a'))] : []), get('/api/accounts'), get('/api/categories'));
            await text('A confirmado').waitFor();
            await text(label('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.')).waitFor();
          }
          if (detail) {
            await button(inv.back).click();
            await focus(page.locator('#investment-row-a'));
            await invStart(origin, 'B');
            expected.push(get(history('b')));
          }
          const b = await openDialog(inv, origin, 'edit', 'B');
          const field = nameField(b.portal);
          equal(await field.inputValue(), 'Investimento B', 'identidade trocada');
          await field.fill('Rascunho B');
          if (!canceled) await reply('read', 'antiga');
          if (detail) await reply('history', 'ok');
          await frame();
          const draft = await field.inputValue();
          equal(draft, 'Rascunho B', 'resposta antiga sobrescreveu B');
          await focus(field);
          ensure(await button(save, b.portal).isEnabled(), 'leitura obsoleta bloqueou B');
          await button(cancel, b.portal).click();
          const second = await closed(b.trigger, true);
          if (detail) {
            await control('heading', 'Investimento B');
            await text('Histórico B').waitFor();
            equal(await text('Histórico A atrasado').count(), 0, 'histórico A em B');
          } else await text(canceled ? 'Investimento A' : 'A confirmado').waitFor();
          equal(await calls(), expected, 'escrita duplicada ou consulta de outra abertura');
          return { first, second, draft };
        });
      }
    }
    const con = {
      key: 'consortiums', title: label('Consórcios', 'Consorcios', 'Consortiums'), row: 'consortium-open-',
      metric: label('Valor cadastrado', 'Valor registrado', 'Recorded value'), amount: 1800,
      record: id => `Cota ${id}`,
      open: id => `${label('Abrir consórcio', 'Abrir consorcio', 'Open consortium')} Cota ${id}`,
      more: id => `${label('Mais ações de', 'Más acciones de', 'More actions for')} Cota ${id}`,
      action: (kind, id) => `${con[kind]} ${label('consórcio', 'consorcio', 'consortium')} Cota ${id}`,
      edit: label('Editar', 'Editar', 'Edit'), delete: remove,
      editTitle: label('Editar Consórcio', 'Editar Consorcio', 'Edit Consortium'),
      deleteTitle: label('Excluir Consórcio', 'Eliminar Consorcio', 'Delete Consortium'),
      back: label('Voltar aos consórcios', 'Volver a consorcios', 'Back to consortiums'),
      create: label('Novo consórcio', 'Nuevo consorcio', 'New consortium'),
      createTitle: label('Novo Consórcio', 'Nuevo Consorcio', 'New Consortium'),
    };
    const conUrl = '/api/consortiums';
    const conStart = async origin => {
      if (origin === 'detail') {
        await button(con.open('A')).click();
        await focus(await control('heading', 'Cota A'));
        await text(label('Agenda completa', 'Calendario completo', 'Full schedule')).waitFor();
      }
      const before = await calls();
      equal(before.filter(r => r.url.startsWith(conUrl)), [get(conUrl),
        ...(origin === 'detail' ? [get(`${conUrl}/installments?consortiumId=a`)] : [])], 'leitura da cota');
      return before;
    };
    for (const origin of ['list', 'detail']) {
      await exercise(`consorcios/${origin}/Tab-Escape-Cancelar`, con, async () => {
        await conStart(origin);
        const points = [];
        for (const action of ['edit', 'delete']) for (const how of ['Escape', 'Cancelar', 'outside', 'teclado']) {
          points.push(await cancelDialog(con, origin, action, how, true));
        }
        return { points };
      });
      for (const order of ['early', 'late']) {
        await exercise(`${origin}/Excluir/${order}`, con, async () => {
          const before = await conStart(origin);
          const { portal } = await openDialog(con, origin, 'delete');
          await page.evaluate(early => { window.qa.early = early; }, order === 'early');
          await send(portal, remove);
          const deletion = write('DELETE', conUrl, { id: 'a' });
          equal(await calls(), [...before, deletion], 'DELETE em voo');
          await reply('write', 'ok');
          const create = button(con.create);
          const point = await closed(create);
          ensure(point.list && point.b && point.fallback, `lista/foco no fechamento: ${JSON.stringify(point)}`);
          equal(point.origin, order === 'late' && origin === 'list', 'conexão da origem ao fechar');
          if (order === 'early') {
            ensure(!point.waiting && point.released && !point.a, `remoção antecipada: ${JSON.stringify(point)}`);
            const timing = await page.evaluate(() => window.qa.timing);
            ensure(timing.length === 2 && timing[1].connected, 'JSON não chegou durante o portal');
          } else {
            ensure(point.waiting && !point.released && point.a, `GET livre cedo: ${JSON.stringify(point)}`);
            await control('button', con.open('A'));
            await focus(create);
            await reply('read', 'delete');
          }
          await page.locator('#consortium-open-a').waitFor({ state: 'detached' });
          await control('button', con.open('B'));
          await frame();
          await focus(create);
          const after = await page.evaluate(() => ({ origin: window.qa.origin.isConnected, released: window.qa.released,
            active: document.activeElement.id, detail: !!document.querySelector('#consortium-detail-title'),
            list: !!document.querySelector('#consortium-list-title'), ids: [...document.querySelectorAll('[id^="consortium-open-"]')].map(n => n.id) }));
          equal(after, { origin: false, released: true, active: 'consortium-create', detail: false,
            list: true, ids: ['consortium-open-b'] }, 'identidade ou foco após GET');
          equal(await calls(), [...before, deletion, get(conUrl)], 'exclusão duplicada ou releitura divergente');
          return { point, after };
        });
      }
      for (const mode of ['http', 'invalid-json', 'transport', '422', '202']) {
        const variants = mode === '422' ? ['duplo', 'simples', 'imediato', 'retido', 'tab', 'original']
          : mode === 'http' ? ['original', 'cancelar'] : ['original'];
        await exercise(`${origin}/Editar/${mode}+retry`, con, async variant => {
          const before = await conStart(origin);
          const dateLabel = label('Próxima Data de Assembleia', 'Próxima Fecha de Asamblea', 'Next Assembly Date');
          const countLabel = label('Assembleias Assistidas', 'Asambleas Asistidas', 'Assemblies Attended');
          async function draft(portal) {
            const date = portal.getByLabel(dateLabel, { exact: true });
            const count = await control('spinbutton', countLabel, portal);
            equal([await date.inputValue(), await count.inputValue()], ['2026-05-15', '1'], 'rascunho inicial');
            await date.fill('2027-01-02');
            await count.fill('0');
            return async () => [await date.inputValue(), await count.inputValue()];
          }
          let editor = await openDialog(con, origin, 'edit');
          const readDraft = await draft(editor.portal);
          const put = write('PUT', conUrl, { id: 'a', nextAssemblyDate: '2027-01-02', assembliesAttended: 0 });
          const expected = [...before, put];
          await send(editor.portal, save);
          await reply('write', mode);
          if (mode === '422') {
            await refusal(editor.portal, label('Erro ao atualizar consórcio', 'Error al actualizar el consorcio', 'Error updating consortium'));
            ensure(await button(save, editor.portal).isEnabled(), 'recusa não liberou correção');
          } else await locked(editor.portal, save);
          const retained = await readDraft();
          equal(retained, ['2027-01-02', '0'], 'perdeu dia civil ou zero');
          equal(await calls(), expected, 'PUT incorreto ou GET prematuro');
          const failureFocus = await page.evaluate(() => document.activeElement.localName);
          const points = [];
          if (variant === 'duplo' || variant === 'simples') {
            await stable();
            await send(editor.portal, save, save, variant === 'duplo');
            equal(await calls(), [...expected, put], 'mais de um PUT na segunda intenção');
            await reply('write', '422');
            await refusal(editor.portal, label('Erro ao atualizar consórcio', 'Error al actualizar el consorcio', 'Error updating consortium'));
            equal(await readDraft(), retained, 'nova recusa perdeu rascunho');
            await button(cancel, editor.portal).click();
            points.push(await closed(editor.trigger, true));
            equal(await calls(), [...expected, put], 'nova recusa ou cancelamento alterou chamadas');
            return { retained, failureFocus, points };
          }
          if (variant === 'cancelar') {
            await button(cancel, editor.portal).click();
            points.push(await closed(editor.trigger, true));
            equal(await calls(), expected, 'Cancelar na incerteza consultou ou gravou');
            await guard(editor.trigger);
            await recover(editor.trigger, check);
            equal(await calls(), [...expected, get(conUrl)], 'conferência externa repetiu PUT');
            return { retained, failureFocus, points };
          }
          if (mode !== '422') {
            // Somente uma conferência positiva permite uma NOVA intenção explícita.
            await button(check, editor.portal).click();
            await wait('read');
            expected.push(get(conUrl));
            equal(await calls(), expected, 'conferência reenviou PUT');
            ensure(await button(save, editor.portal).isDisabled(), 'salvar liberado durante GET');
            await reply('read', 'ok');
            points.push(await closed(editor.trigger, true));
            editor = await openDialog(con, origin, 'edit');
            await draft(editor.portal);
          }
          if (variant !== 'original') {
            await editor.portal.getByLabel(dateLabel, { exact: true }).fill('2027-01-03');
            const correction = write('PUT', conUrl, { id: 'a', nextAssemblyDate: '2027-01-03', assembliesAttended: 0 });
            await page.evaluate(immediate => { window.qa.immediate = immediate; }, variant === 'imediato');
            await send(editor.portal, save);
            await reply('write', 'ok');
            const point = await closed(editor.trigger, true);
            equal(point.waiting, variant !== 'imediato', 'ordem de resposta do GET');
            if (variant !== 'imediato') {
              await guard(editor.trigger);
              if (variant === 'tab') await chooseOther();
              await reply('read', 'ok');
            }
            await page.waitForFunction(() => window.qa.origin.getAttribute('aria-disabled') !== 'true');
            if (variant === 'tab') await keptChoice();
            else { await stable(); await originVisible(editor.trigger); }
            equal(await calls(), [...expected, correction, get(conUrl)], 'correção ou leitura da cota');
            return { retained, failureFocus, point };
          }
          await page.evaluate(() => { window.qa.failRead = true; });
          await send(editor.portal, save);
          await reply('write', 'ok');
          await toast('success', label('Consórcio atualizado!', '¡Consorcio actualizado!', 'Consortium updated!'));
          points.push(await closed(editor.trigger, true));
          await text(readback).waitFor();
          const refreshStatus = await page.evaluate(() => window.qa.refreshStatus);
          equal(refreshStatus, 503, 'falha de releitura');
          if (origin === 'list') {
            await control('button', con.open('A'));
            await control('button', con.open('B'));
          } else await control('heading', 'Cota A');
          expected.push(put, get(conUrl));
          equal(await calls(), expected, 'reenvio sem confirmação ou payload alterado');
          await guard(editor.trigger);
          await recover(editor.trigger, refresh);
          ensure(await editor.trigger.isEnabled(), 'releitura não liberou editor');
          equal(await calls(), [...expected, get(conUrl)], 'recuperação reenviou PUT');
          return { retained, failureFocus, points, refreshStatus };
        }, variants);
      }
    }
  },
});
