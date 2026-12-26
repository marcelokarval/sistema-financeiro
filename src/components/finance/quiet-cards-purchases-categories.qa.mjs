// .zscripts/quiet-qa.py candidate --runner cards-purchases-categories
// O supervisor executa o par PT de 5ec4d998 e 938d867 separadamente, com as fontes CSS de HEAD.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = [
  'testemunha do tema e viewport',
  'cartoes/novo/Escape', 'cartoes/novo/Cancelar', 'cartoes/editar/Escape', 'cartoes/editar/Cancelar',
  'cartoes/lock-sincrono-e-tardio', 'cartoes/exclusao-matriz-temporal', 'cartoes/troca-detalhe-em-voo',
  'compras/novo/Escape', 'compras/novo/Cancelar', 'compras/editar/Escape', 'compras/editar/Cancelar',
  'compras/delete-releitura-pendente-erro-e-fallback', 'compras/delete-abertura-B',
  'categorias/seletor-e-editor/Escape', 'categorias/seletor-e-editor/Cancelar',
  'categorias/editar/Escape', 'categorias/editar/Cancelar',
  'categorias/delete-releitura-pendente-erro-e-fallback', 'categorias/delete-abertura-B',
];

const entry = `
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { Toaster } from 'sonner';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  import { CardsView } from './cards-view';
  import { PurchasesView } from './purchases-view';
  import { CategoriesView } from './categories-view';

  const { locale, theme } = window.quietCell;
  const views = { cards: CardsView, purchases: PurchasesView, categories: CategoriesView };
  const cards = [
    { id: 'a', name: 'Cartão A', type: 'CREDIT', brand: 'VISA', lastFourDigits: '1111', flag: '',
      creditLimit: 1000, currentBalance: 100, closingDay: 1, dueDay: 10, color: '#8b5cf6',
      _count: { purchases: 1, transactions: 2, installmentPlans: 3, recurringTransactions: 4 } },
    { id: 'b', name: 'Cartão B', type: 'CREDIT', brand: 'MASTERCARD', lastFourDigits: '2222', flag: '',
      creditLimit: 2000, currentBalance: 250, closingDay: 5, dueDay: 15, color: '#3b82f6',
      _count: { purchases: 1, transactions: 0, installmentPlans: 0, recurringTransactions: 0 } },
  ];
  const free = { purchases: 0, transactions: 0, monthlyBudgets: 0, budgetGoals: 0, recurringTransactions: 0,
    investments: 0, installmentPlans: 0, consortiums: 0 };
  const categories = [
    { id: 'cat-a', name: 'Categoria A', icon: 'shopping-bag', type: 'EXPENSE', color: '#22c55e',
      _count: { ...free, transactions: 1, purchases: 1 } },
    { id: 'cat-b', name: 'Categoria B', icon: 'banknote', type: 'INCOME', color: '#3b82f6',
      _count: { ...free, transactions: 2 } },
  ];
  const purchases = [
    { id: 'pur-a', merchant: 'Compra A', totalAmount: 25, date: '2026-11-19T00:00:00.000Z', notes: '',
      cardId: 'a', card: cards[0], categoryId: 'cat-a', category: categories[0],
      items: [{ id: 'item-a', name: 'Item A', quantity: 1, unitPrice: 25, totalPrice: 25 }] },
    { id: 'pur-b', merchant: 'Compra B', totalAmount: 40, date: '2026-11-19T00:00:00.000Z', notes: '',
      cardId: 'b', card: cards[1], categoryId: 'cat-b', category: categories[1],
      items: [{ id: 'item-b', name: 'Item B', quantity: 2, unitPrice: 20, totalPrice: 40 }] },
  ];
  const qa = window.qa = {
    unexpected: [], calls: [], pending: {}, hold: [], store: useAppStore,
    rows: { '/api/cards': cards, '/api/categories': categories, '/api/purchases': purchases },
    freeCategories() { this.rows['/api/categories'] = categories.map(row => ({ ...row, _count: free })); },
    reply(key, status, data) {
      const { resolve, url, body } = this.pending[key];
      delete this.pending[key];
      if (key.startsWith('DELETE ') && status === 200) {
        this.rows[url] = this.rows[url].filter(row => row.id !== body.id);
      }
      resolve(Response.json(data ?? (key.startsWith('GET ') ? this.rows[url] : { success: true }), { status }));
    },
  };
  window.fetch = async (url, { method = 'GET', body } = {}) => {
    const key = method + ' ' + url;
    const request = { method, url, ...(body && { body: JSON.parse(body) }) };
    qa.calls.push(request);
    const index = qa.hold.indexOf(key);
    if (index >= 0 && !qa.pending[key]) {
      qa.hold.splice(index, 1);
      return new Promise(resolve => { qa.pending[key] = { resolve, ...request }; });
    }
    if (method === 'GET' && qa.rows[url]) return Response.json(qa.rows[url]);
    qa.unexpected.push(key);
    throw Error(key);
  };
  function Collections() {
    const View = views[useAppStore(s => s.currentView)];
    return View ? <View /> : null;
  }
  const root = createRoot(document.querySelector('#root'));
  qa.start = (view, deletable) => {
    if (deletable) qa.freeCategories();
    useAppStore.getState().setCurrentView(view);
    root.render(<ThemeProvider attribute="class" forcedTheme={theme} disableTransitionOnChange>
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
        <main className="p-4"><Collections /></main><Toaster theme={theme} />
      </AppIntlProvider>
    </ThemeProvider>);
  };
`;

await runQuiet({ cases, entry, height: 800,
  run: async (page, { locale, width, height, theme }, { scenario, control, money, focus, ensure }) => {
    const tr = (pt, es, en) => ({ pt, es, en })[locale];
    const cancel = tr('Cancelar', 'Cancelar', 'Cancel');
    const remove = tr('Excluir', 'Eliminar', 'Delete');
    const color = tr('Cor', 'Color', 'Color');
    const pending = tr('Registrando…', 'Guardando…', 'Saving…');
    const refreshing = tr('Gravado. Atualizando a lista…', 'Guardado. Actualizando la lista…', 'Saved. Updating the list…');
    const saved = tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.');
    const cards = {
      view: 'cards', title: tr('Cartões', 'Tarjetas', 'Cards'), add: tr('Novo cartão', 'Nueva tarjeta', 'New card'),
      create: tr('Novo Cartão', 'Nueva Tarjeta', 'New Card'), edit: tr('Editar Cartão', 'Editar Tarjeta', 'Edit Card'),
      confirm: tr('Excluir cartão?', '¿Eliminar tarjeta?', 'Delete card?'),
      open: tr('Abrir cartão', 'Abrir tarjeta', 'Open card') + ' Cartão ',
      editA: tr('Editar cartão', 'Editar tarjeta', 'Edit card') + ' Cartão A',
      deleteA: tr('Excluir cartão', 'Eliminar tarjeta', 'Delete card') + ' Cartão A',
    };
    const purchases = {
      view: 'purchases', name: 'compras', title: tr('Compras', 'Compras', 'Purchases'),
      add: tr('Nova compra', 'Nueva compra', 'New purchase'), edit: tr('Editar compra', 'Editar compra', 'Edit purchase'),
      open: tr('Detalhes da compra:', 'Detalles de la compra:', 'Purchase details:') + ' Compra ',
      editA: tr('Editar compra:', 'Editar compra:', 'Edit purchase:') + ' Compra A',
      del: tr('Excluir compra:', 'Eliminar compra:', 'Delete purchase:') + ' Compra ',
      detail: tr('Detalhes', 'Detalles', 'Details'), confirm: tr('Excluir compra?', '¿Eliminar compra?', 'Delete purchase?'),
      empty: tr('Nenhuma compra registrada.', 'No hay compras registradas.', 'No purchases recorded.'),
      label: 'Compra ', prefix: 'pur-',
    };
    const categories = {
      view: 'categories', name: 'categorias', title: tr('Categorias', 'Categorías', 'Categories'),
      add: tr('Nova categoria', 'Nueva categoría', 'New category'), edit: tr('Editar categoria', 'Editar categoría', 'Edit category'),
      open: tr('Vínculos:', 'Vínculos:', 'Links:') + ' Categoria ',
      editA: tr('Editar categoria:', 'Editar categoría:', 'Edit category:') + ' Categoria A',
      del: tr('Excluir categoria:', 'Eliminar categoría:', 'Delete category:') + ' Categoria ',
      detail: tr('Vínculos', 'Vínculos', 'Links'), confirm: tr('Excluir categoria?', '¿Eliminar categoría?', 'Delete category?'),
      empty: tr('Nenhuma categoria cadastrada. Crie a primeira para começar.', 'No hay categorías registradas. Crea la primera para empezar.', 'No categories registered. Create the first one to get started.'),
      label: 'Categoria ', prefix: 'cat-',
    };

    const button = (name, within = page) => control('button', name, within);
    const text = (value, within = page) => within.getByText(value, { exact: true });
    const heading = name => page.getByRole('heading', { name, level: 1, exact: true });
    const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const equal = (actual, expected) => ensure(JSON.stringify(actual) === JSON.stringify(expected),
      `${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
    const get = domain => `GET /api/${domain.view}`;
    const del = domain => `DELETE /api/${domain.view}`;
    const post = 'POST /api/cards';
    const hold = (...keys) => page.evaluate(keys => window.qa.hold.push(...keys), keys);
    const received = key => page.waitForFunction(key => !!window.qa.pending[key], key);
    const reply = (key, status = 200, data) => page.evaluate(args => window.qa.reply(...args), [key, status, data]);
    const waitList = async domain => {
      await heading(domain.title).waitFor();
      await button(domain.open + 'A');
      await button(domain.open + 'B');
      await frame();
      equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    };
    const start = async (domain, deletable = false) => {
      await page.reload();
      await page.evaluate(args => window.qa.start(...args), [domain.view, deletable]);
      await waitList(domain);
    };
    const calls = () => page.evaluate(() => window.qa.calls);
    const writes = async () => (await calls()).filter(c => c.method !== 'GET');
    const finish = async (domain, expected = [], extra = []) => {
      const requests = await calls();
      const initial = domain === purchases ? [get(cards), get(categories), get(purchases)] : [get(domain)];
      equal(requests.map(c => `${c.method} ${c.url}`), [...initial, ...extra]);
      equal(await writes(), expected);
      equal(await page.evaluate(() => [...window.qa.hold, ...Object.keys(window.qa.pending), ...window.qa.unexpected]), []);
      // O resumo das 18 células tem de caber em uma linha de 64 KiB. Conferir aqui
      // a sequência inteira e os corpos; publicar contagem de GET e IDs das escritas.
      return { gets: requests.filter(c => c.method === 'GET').length,
        writes: requests.filter(c => c.method !== 'GET').map(c => c.body.id ?? c.body.lastFourDigits) };
    };
    const focused = async locator => {
      await focus(locator);
      return locator.evaluate(el => el.getAttribute('data-quiet-focus') ?? el.localName);
    };
    const geometry = async dialog => {
      await frame();
      const box = await dialog.evaluate(el => {
        const r = el.getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, scroll: document.documentElement.scrollWidth,
          left: r.left, right: r.right, top: r.top, bottom: r.bottom, overflow: el.scrollWidth - el.clientWidth };
      });
      ensure(box.width === width && box.height === height && box.scroll === width && box.overflow === 0 &&
        box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `Diálogo fora da tela: ${JSON.stringify(box)}`);
    };
    const key = async (locator, press = 'Enter') => {
      await locator.focus();
      await focus(locator);
      await page.keyboard.press(press);
    };
    const enter = async (trigger, title, role = 'dialog') => {
      await key(trigger);
      const dialog = await control(role, title);
      await geometry(dialog);
      return dialog;
    };
    const close = async (dialog, action, origin) => {
      const portal = await dialog.elementHandle();
      try {
        await action();
        await page.waitForFunction(el => !el.isConnected && !document.querySelector('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]'), portal);
        await frame();
        return await focused(origin);
      } finally { await portal.dispose(); }
    };
    const dismiss = async (dialog, how, origin) => {
      await geometry(dialog);
      const cancelButton = await button(cancel, dialog);
      const box = await cancelButton.evaluate(el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const hit = el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        return { x, y, width, height, hit, visible: x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight };
      });
      ensure(box.hit && box.visible && box.width > 0 && box.height > 0, `Cancelar inalcançável: ${JSON.stringify(box)}`);
      const restored = await close(dialog, () => how === 'Escape' ? page.keyboard.press('Escape') : cancelButton.click(), origin);
      return { hit: box.hit && box.visible, restored };
    };

    for (const how of ['Cancelar', 'Escape']) {
      await scenario(`categorias/seletor-e-editor/${how}`, async () => {
        await start(categories);
        const origin = await button(categories.add);
        const dialog = await enter(origin, categories.add);
        const icons = await control('group', tr('Ícone', 'Ícono', 'Icon'), dialog);
        const colors = await control('group', color, dialog);
        const travel = await button(tr('Viagem', 'Viaje', 'Travel'), icons);
        const green = await button(tr('Verde', 'Verde', 'Green'), colors);
        await key(travel);
        equal(await travel.getAttribute('aria-pressed'), 'true');
        await key(green, 'Space');
        const pressed = await Promise.all([travel, green].map(b => b.getAttribute('aria-pressed')));
        equal(pressed, ['true', 'true']);
        await text(tr('DespesaVerde', 'GastoVerde', 'ExpenseGreen'), dialog).waitFor();
        const result = await dismiss(dialog, how, origin);
        equal(result.restored, 'category-new');
        return { ...result, pressed, ...await finish(categories) };
      });
    }

    await scenario('testemunha do tema e viewport', async () => {
      await start(cards);
      const witness = await page.evaluate(() => ({ width: innerWidth, height: innerHeight,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        background: getComputedStyle(document.body).backgroundColor }));
      ensure(witness.width === width && witness.height === height && witness.theme === theme &&
        witness.background !== 'rgba(0, 0, 0, 0)', JSON.stringify(witness));
      await money(page.locator('tbody tr').filter({ has: await button(cards.open + 'A') }).locator('td:has([role="progressbar"]) .quiet-amount'), 100);
      return { ...witness, ...await finish(cards) };
    });

    const cardAction = async name => {
      const more = tr('Mais ações de', 'Más acciones de', 'More actions for') + ' Cartão A';
      const summary = page.locator(`details > summary[aria-label="${more}"]`);
      await key(summary);
      return button(name, summary.locator('..'));
    };
    const inspect = async (domain, letter, free = true) => {
      const origin = await button(domain.open + letter);
      const dialog = await enter(origin, domain.detail);
      await dialog.getByRole('heading', { level: 3, name: domain.label + letter, exact: true }).waitFor();
      if (domain === purchases) {
        await button(`Cartão ${letter}`, dialog);
        await text(`Categoria ${letter}`, dialog).waitFor();
        await text(`Item ${letter}`, dialog).waitFor();
        await money(dialog.locator('li p .quiet-amount'), letter === 'A' ? 25 : 20);
        await money(dialog.locator('li > .quiet-amount'), letter === 'A' ? 25 : 40);
      } else {
        const counts = await dialog.locator('dl dd').allTextContents();
        equal(counts, free ? Array(8).fill('0') : ['1', '1', '0', '0', '0', '0', '0', '0']);
        await text(free ? tr('Sem vínculos. Você pode trocar o tipo ou excluir esta categoria.',
          'Sin vínculos. Puedes cambiar el tipo o eliminar esta categoría.',
          'No linked records. You can change the type or delete this category.') :
          tr('Há vínculos. Ajuste os registros vinculados antes de excluir a categoria ou trocar o tipo.',
            'Hay vínculos. Ajusta los registros vinculados antes de eliminar la categoría o cambiar el tipo.',
            'This category has links. Update the linked records before deleting it or changing its type.'), dialog).waitFor();
        equal(await (await button(domain.del + letter, dialog)).isDisabled(), !free);
      }
      return { origin, dialog };
    };

    for (const how of ['Escape', 'Cancelar']) {
      await scenario(`cartoes/novo/${how}`, async () => {
        await start(cards);
        const origin = await button(cards.add);
        const dialog = await enter(origin, cards.create);
        return { ...await dismiss(dialog, how, origin), ...await finish(cards) };
      });
      await scenario(`cartoes/editar/${how}`, async () => {
        await start(cards);
        const origin = await cardAction(cards.editA);
        const dialog = await enter(origin, cards.edit);
        await control('group', color, dialog);
        const digits = await dialog.locator('#card-digits').inputValue();
        equal(digits, '1111');
        return { digits, ...await dismiss(dialog, how, origin), ...await finish(cards) };
      });
      await scenario(`compras/novo/${how}`, async () => {
        await start(purchases);
        const origin = await button(purchases.add);
        const dialog = await enter(origin, purchases.add);
        await dialog.locator('#purchase-item-name-0').fill('Café');
        await dialog.locator('#purchase-item-quantity-0').fill('2');
        await dialog.locator('#purchase-item-price-0').fill(tr('7,50', '7,50', '7.50'));
        const total = dialog.locator('[data-slot="dialog-footer"] .quiet-amount');
        await money(total, 15);
        await (await button(tr('Adicionar item', 'Agregar ítem', 'Add item'), dialog)).click();
        await frame();
        const item = dialog.locator('#purchase-item-name-1');
        await focus(item);
        await item.fill('Leite');
        await dialog.locator('#purchase-item-price-1').fill('10');
        await money(total, 25);
        await (await button(tr('Remover item 2', 'Eliminar ítem 2', 'Remove item 2'), dialog)).click();
        await frame();
        await focus(dialog.locator('#purchase-item-name-0'));
        await money(total, 15);
        const names = await dialog.locator('[id^="purchase-item-name-"]').evaluateAll(els => els.map(el => el.value));
        equal(names, ['Café']);
        return { names, ...await dismiss(dialog, how, origin), ...await finish(purchases) };
      });
      await scenario(`compras/editar/${how}`, async () => {
        await start(purchases);
        const { origin, dialog } = await inspect(purchases, 'A');
        const editor = await enter(await button(purchases.editA, dialog), purchases.edit);
        const fields = await Promise.all(['merchant', 'item-name-0', 'item-quantity-0', 'item-price-0'].map(id =>
          editor.locator(`#purchase-${id}`).inputValue()));
        equal(fields, ['Compra A', 'Item A', '1', '25']);
        await text('Cartão A •••• 1111', editor.locator('#purchase-card')).waitFor();
        await text('Categoria A', editor.locator('#purchase-category')).waitFor();
        await money(editor.locator('[data-slot="dialog-footer"] .quiet-amount'), 25);
        return { fields, ...await dismiss(editor, how, origin), ...await finish(purchases) };
      });
      await scenario(`categorias/editar/${how}`, async () => {
        await start(categories);
        const { origin, dialog } = await inspect(categories, 'A', false);
        const editor = await enter(await button(categories.editA, dialog), categories.edit);
        const typeLocked = await editor.locator('#category-type').isDisabled();
        ensure(typeLocked, 'Categoria vinculada permite trocar tipo');
        equal(await editor.locator('#category-name').inputValue(), 'Categoria A');
        await editor.locator('#category-name').fill('Nome em edição');
        const result = await dismiss(editor, how, origin);
        await origin.waitFor();
        return { typeLocked, ...result, ...await finish(categories) };
      });
    }

    // O rodapé fica inert durante a escrita. O duplo acionamento síncrono histórico
    // exercita a trava antes do próximo render; os cancelamentos usam clique normal.
    const submit = async (dialog, name, request, double = false) => {
      await hold(request);
      const submitter = await button(name, dialog);
      const submitHandle = await submitter.elementHandle();
      const buttons = [submitHandle, await (await button(cancel, dialog)).elementHandle()];
      try {
        if (double) {
          await submitter.hover();
          await submitter.evaluate(el => { el.click(); el.click(); });
        } else await submitter.click();
        await received(request);
        const state = text(pending, dialog);
        await state.waitFor();
        await focus(state);
        for (const el of buttons) ensure(await el.evaluate(node => node.disabled && !!node.closest('[inert][aria-busy="true"]')),
          'Ação disponível enquanto grava');
        await page.keyboard.press('Escape');
        await frame();
        await focus(state);
        await geometry(dialog);
        if (request === post) equal(await submitHandle.getAttribute('aria-disabled'), 'true');
        return await focused(state);
      } finally { for (const el of buttons) await el.dispose(); }
    };
    // A abertura pendente não aceita Escape/Cancelar. Sair e voltar pela seleção
    // pública da SPA troca a superfície, mantendo vivos o transporte e seu log.
    const revisit = async domain => {
      await page.evaluate(() => window.qa.store.getState().setCurrentView('dashboard'));
      await page.locator('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]').waitFor({ state: 'detached' });
      await page.evaluate(view => window.qa.store.getState().setCurrentView(view), domain.view);
      await waitList(domain);
    };
    await scenario('cartoes/lock-sincrono-e-tardio', async () => {
      await start(cards);
      const dialog = await enter(await button(cards.add), cards.create);
      await dialog.locator('#card-name').fill('Cartão Lock');
      await dialog.locator('#card-digits').fill('1234');
      const add = tr('Adicionar', 'Agregar', 'Add');
      const inFlight = await submit(dialog, add, post, true);
      const expected = [{ method: 'POST', url: '/api/cards', body: { name: 'Cartão Lock', type: 'CREDIT', brand: 'VISA',
        color: '#8b5cf6', flag: '', lastFourDigits: '1234', creditLimit: 0, currentBalance: 0, closingDay: 1, dueDay: 10 } }];
      equal(await writes(), expected);
      await revisit(cards);
      const origin = await cardAction(cards.editA);
      const editor = await enter(origin, cards.edit);
      await editor.locator('#card-name').fill('A vigente');
      await reply(post);
      await frame();
      const draft = await editor.locator('#card-name').inputValue();
      equal(draft, 'A vigente');
      await focus(editor.locator('#card-name'));
      return { inFlight, draft, ...await dismiss(editor, 'Escape', origin), ...await finish(cards, expected, [post, get(cards)]) };
    });

    const deletion = (domain, id) => ({ method: 'DELETE', url: `/api/${domain.view}`, body: { id } });
    const confirmDelete = async (domain, letter) => {
      let trigger, origin;
      if (domain === cards) {
        origin = trigger = await cardAction(cards.deleteA);
      } else {
        const detail = await inspect(domain, letter);
        origin = detail.origin;
        trigger = await button(domain.del + letter, detail.dialog);
      }
      const dialog = await enter(trigger, domain.confirm, 'alertdialog');
      const description = dialog.locator('[data-slot="alert-dialog-description"]');
      const name = domain === cards ? 'Cartão A' : domain.label + letter;
      ensure((await description.innerText()).includes(name), `Confirmação de outro registro: ${name}`);
      if (domain === cards) await text(tr('Compras: 1 · Transações: 2 · Planos: 3 · Recorrências: 4',
        'Compras: 1 · Transacciones: 2 · Planes: 3 · Recurrencias: 4',
        'Purchases: 1 · Transactions: 2 · Plans: 3 · Recurring transactions: 4'), description).waitFor();
      if (domain === purchases) await money(description.locator('.quiet-amount'), letter === 'A' ? 25 : 40);
      return { dialog, origin };
    };
    const escapeDelete = async domain => {
      const { dialog, origin } = await confirmDelete(domain, 'A');
      const result = await dismiss(dialog, 'Escape', origin);
      await finish(domain);
      return result.restored;
    };
    const confirmed = async (domain, dialog) => {
      await hold(get(domain));
      const origin = domain === categories ? heading(domain.title) : page.getByRole('button', { name: domain.add, exact: true });
      const atClose = await close(dialog, () => reply(del(domain)), origin);
      await received(get(domain));
      await text(refreshing).waitFor();
      ensure(await (await button(domain.add)).isDisabled(), 'Criação liberada durante a releitura');
      return atClose;
    };
    const removed = async (domain, letter) => {
      await page.getByRole('button', { name: domain.open + letter, exact: true }).waitFor({ state: 'detached' });
      equal(await page.locator('tbody strong').allTextContents(), letter === 'A' ?
        [domain === cards ? 'Cartão B' : domain.label + 'B'] : []);
    };
    await scenario('cartoes/exclusao-matriz-temporal', async () => {
      await start(cards);
      const escaped = await escapeDelete(cards);
      const dialog = await enter(await button(cards.deleteA), cards.confirm, 'alertdialog');
      const inFlight = await submit(dialog, remove, del(cards), true);
      const expected = [deletion(cards, 'a')];
      equal(await writes(), expected);
      const atClose = await confirmed(cards, dialog);
      await button(cards.open + 'A');
      await reply(get(cards));
      await text(saved).waitFor();
      await removed(cards, 'A');
      const afterGet = await focused(await button(cards.add));
      return { escaped, inFlight, atClose, afterGet, ...await finish(cards, expected, [del(cards), get(cards)]) };
    });
    await scenario('cartoes/troca-detalhe-em-voo', async () => {
      await start(cards);
      const a = 'GET /api/purchases?cardId=a', b = 'GET /api/purchases?cardId=b';
      await hold(a, b);
      await (await button(cards.open + 'A')).click();
      await received(a);
      const back = await button(tr('Voltar para cartões', 'Volver a tarjetas', 'Back to cards'));
      await focus(back);
      await back.click();
      await frame();
      await focus(await button(cards.open + 'A'));
      await (await button(cards.open + 'B')).click();
      await received(b);
      const current = { id: 'pb', merchant: 'Compra B Vigente', totalAmount: 50, date: '2026-11-19', cardId: 'b',
        card: { id: 'b', name: 'Cartão B', lastFourDigits: '2222' }, notes: '', items: [] };
      await page.evaluate(row => window.qa.rows['/api/purchases'].push(row), current);
      await reply(b, 200, [current,
        { id: 'pa', merchant: 'Compra A Alheia', totalAmount: 25, date: '2026-11-19', cardId: 'a', items: [] },
      ]);
      const row = page.locator('button[aria-controls="card-purchase-pb"]');
      await text('Compra B Vigente', row).waitFor();
      await key(row);
      await reply(a, 503, { error: 'Falha tardia' });
      await frame();
      ensure(await text('Compra B Vigente', row).isVisible(), '503 tardio de A ocultou a compra vigente na linha pb');
      await heading('Cartão B').waitFor();
      await money(row.locator('.quiet-amount'), 50);
      equal(await row.getAttribute('aria-expanded'), 'true');
      equal(await text('Compra A Alheia').count(), 0);
      await text(tr('Nenhum item detalhado nesta compra.', 'No hay ítems detallados en esta compra.', 'No itemized details for this purchase.')).waitFor();
      await (await button(tr('Abrir compra', 'Abrir compra', 'Open purchase'))).click();
      const detail = await control('dialog', purchases.detail);
      await geometry(detail);
      const target = await detail.getByRole('heading', { name: 'Compra B Vigente', exact: true, level: 3 }).innerText();
      await money(detail.locator('.quiet-amount'), 50);
      await button('Cartão B', detail);
      return { target, ...await finish(cards, [], [a, b, get(cards), get(categories), get(purchases)]) };
    });

    for (const domain of [purchases, categories]) {
      const writeA = deletion(domain, domain.prefix + 'a');
      const writeB = deletion(domain, domain.prefix + 'b');
      const read = get(domain), write = del(domain);
      await scenario(`${domain.name}/delete-releitura-pendente-erro-e-fallback`, async () => {
        await start(domain, domain === categories);
        const escaped = await escapeDelete(domain);
        const a = await confirmDelete(domain, 'A');
        const pendingA = await submit(a.dialog, remove, write);
        const closeA = await confirmed(domain, a.dialog);
        await button(domain.open + 'A');
        await reply(read, 503, { error: 'Falha sintética' });
        await text(tr('Gravado. Não foi possível atualizar a lista.', 'Guardado. No se pudo actualizar la lista.',
          'Saved. Could not update the list.')).waitFor();
        await text(tr('Mostrando a última leitura.', 'Se muestra la última consulta.', 'Showing the last available data.')).waitFor();
        await button(domain.open + 'A');
        const retry = await button(tr('Atualizar lista', 'Actualizar lista', 'Refresh list'));
        const onError = await focused(domain === categories ? heading(domain.title) : await button(domain.add));
        equal(await writes(), [writeA]);
        await retry.click();
        await text(saved).waitFor();
        await removed(domain, 'A');
        equal(await writes(), [writeA]);
        const b = await confirmDelete(domain, 'B');
        const pendingB = await submit(b.dialog, remove, write);
        const closeB = await confirmed(domain, b.dialog);
        await button(domain.open + 'B');
        await reply(read);
        await text(saved).waitFor();
        await text(domain.empty, domain === purchases ? page.locator('section[aria-labelledby="purchase-records-heading"]') : page.locator('main')).waitFor();
        await removed(domain, 'B');
        const afterGet = await focused(domain === categories ? heading(domain.title) : await button(domain.add));
        return { escaped, pendingA, closeA, onError, pendingB, closeB, afterGet,
          ...await finish(domain, [writeA, writeB], [write, read, read, write, read]) };
      });
      await scenario(`${domain.name}/delete-abertura-B`, async () => {
        await start(domain, domain === categories);
        const a = await confirmDelete(domain, 'A');
        const inFlight = await submit(a.dialog, remove, write);
        equal(await writes(), [writeA]);
        await revisit(domain);
        const b = await confirmDelete(domain, 'B');
        await reply(write);
        await frame();
        await focus(await button(cancel, b.dialog));
        const description = await b.dialog.locator('[data-slot="alert-dialog-description"]').innerText();
        ensure(description.includes(domain.label + 'B'), 'DELETE A substituiu B');
        const restored = await dismiss(b.dialog, 'Escape', b.origin);
        const reads = domain === purchases ? [get(cards), get(categories), read] : [read];
        const previousVisit = await finish(domain, [writeA], [write, ...reads]);

        // Mesma instância: Recarregar substitui o GET pós-DELETE. A resposta
        // obsoleta chega quando a confirmação de B já está aberta.
        await start(domain, domain === categories);
        const first = await confirmDelete(domain, 'A');
        await submit(first.dialog, remove, write);
        await confirmed(domain, first.dialog);
        await page.evaluate(() => window.qa.store.getState().refresh());
        await text(saved).waitFor();
        await removed(domain, 'A');
        const second = await confirmDelete(domain, 'B');
        await reply(read, 200, []);
        await frame();
        await focus(await button(cancel, second.dialog));
        ensure(await (await button(remove, second.dialog)).isEnabled(), 'GET obsoleto invalidou B');
        const afterLateGet = await dismiss(second.dialog, 'Escape', second.origin);
        await removed(domain, 'A');
        return { inFlight, ...restored, previousVisit, afterLateGet: afterLateGet.restored,
          ...await finish(domain, [writeA], [write, read, ...reads]) };
      });
    }
  },
});
