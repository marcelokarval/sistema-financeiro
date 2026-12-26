async page => {
  const timeout = 8000;
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const visible = locator => locator.waitFor({ state: 'visible', timeout });
  const focused = locator => locator.evaluate(node => node === document.activeElement);
  const waitFocus = selector => page.waitForFunction(s => document.activeElement?.matches(s), selector, { timeout });
  const key = value => page.keyboard.press(value);
  const main = page.locator('main');
  const destination = async (hash, title) => {
    await page.waitForFunction(([route, name]) => location.hash === route && document.querySelectorAll('h1').length === 1
      && document.querySelector('main h1')?.textContent.trim() === name, [hash, title], { timeout });
  };
  const search = page.locator('[data-quiet-search]');
  const input = search.getByRole('textbox', { name: 'Buscar nas finanças' });
  const active = search.locator('[role="status"][aria-atomic="true"]');
  const openSearch = async () => {
    await key('Control+k');
    await visible(input);
    await waitFocus('[data-quiet-search] input');
    await visible(search.locator('[data-result-index="0"]'));
    assert(!await search.getByRole('alert').count(), 'A busca não carregou todas as fontes');
  };
  const noAmounts = async locator => locator.evaluate(root => {
    const text = [root.innerText, ...Array.from(root.querySelectorAll('[aria-label],[title],[alt]'), el =>
      ['aria-label', 'title', 'alt'].map(attr => el.getAttribute(attr)).join(' '))].join(' ');
    return !/(?:R\$|BRL)\s*[-+]?\s*\d|\d[\d.]*,\d{2}\b/.test(text);
  });
  assert(await page.evaluate(() => ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
    && ['http:', 'https:'].includes(location.protocol) && location.pathname === '/' && !location.search
    && document.documentElement.lang === 'pt-BR' && innerWidth === 1440 && innerHeight === 900),
  'Use a raiz do FinanceApp em loopback, pt-BR, 1440 × 900 e seed isolado');

  let stage = 'Resumo inicial, com valores visíveis';
  try {
    await destination('#resumo', 'Resumo financeiro');
    await visible(page.getByRole('button', { name: 'Ocultar valores', exact: true }));
    const home = page.locator('#desktop-navigation').getByRole('button', { name: 'Resumo', exact: true });
    await home.focus();
    stage = 'Ctrl+K, seta, anúncio, Tab, Escape e foco de origem';
    await openSearch();
    await key('ArrowDown');
    await active.filter({ hasText: 'Resultado 2 de 9: Contas' }).waitFor({ state: 'attached', timeout });
    await key('Tab');
    // Firefox inclui a área rolável na ordem nativa antes do primeiro resultado.
    if (await search.locator('[data-slot="scroll-area-viewport"]:focus').count() === 1) await key('Tab');
    await waitFocus('[data-quiet-search] button[data-result-index="0"]');
    await key('Escape');
    await waitFocus('#desktop-navigation [aria-current="page"]');
    assert(await focused(home), stage);

    stage = 'busca por Compras e Enter';
    await openSearch();
    await input.fill('compras');
    await active.filter({ hasText: /Resultado 1 de \d+: Compras$/ }).waitFor({ state: 'attached', timeout });
    await key('Enter');
    await destination('#compras', 'Compras');
    await page.locator('[role="dialog"]').waitFor({ state: 'hidden', timeout });

    stage = 'filtro por cartão e percurso por Tab até a compra histórica do seed';
    const query = main.getByRole('searchbox', { name: 'Buscar por estabelecimento ou cartão' });
    const rows = main.locator('tbody tr');
    const origin = '[data-quiet-focus="purchase-hist-pur-5-carrefour"]';
    const target = main.locator(origin);
    await visible(target);
    await visible(main.locator('[data-quiet-focus="purchase-cur-pur-amazon-brasil"]'));
    const before = await rows.count();
    await query.fill('Nubank Platinum');
    await main.locator('[data-quiet-focus="purchase-cur-pur-amazon-brasil"]').waitFor({ state: 'detached', timeout });
    await visible(target);
    const count = await rows.count();
    assert(count > 1 && count < before && await rows.filter({ hasText: 'Nubank Platinum' }).count() === count, stage);
    for (let n = 0; n < count + 8 && !await focused(target); n++) await key('Tab');
    assert(await focused(target), stage);
    const offset = await main.evaluate(node => node.scrollTop);
    assert(offset > 0, 'O recorte precisa ultrapassar a área visível de main');

    stage = 'compra → cartão vinculado';
    await key('Enter');
    const detail = page.getByRole('dialog', { name: 'Detalhes', exact: true });
    await visible(detail.getByRole('heading', { name: 'Carrefour', exact: true }));
    await detail.getByRole('button', { name: 'Nubank Platinum', exact: true }).press('Enter', { timeout });
    await destination('#cartoes', 'Nubank Platinum');
    await visible(main.locator('[data-quiet-focus="card-history-card-nubank"]'));

    stage = 'Voltar → mesma compra, recorte, foco e rolagem';
    await page.goBack({ timeout });
    await destination('#compras', 'Compras');
    await waitFocus(origin);
    assert(await query.inputValue() === 'Nubank Platinum' && await rows.count() === count
      && await rows.filter({ hasText: 'Nubank Platinum' }).count() === count, stage);
    assert(await target.evaluate((node, expected) => {
      const region = node.closest('main');
      const box = node.getBoundingClientRect(), viewport = region.getBoundingClientRect();
      return node === document.activeElement && box.top >= viewport.top && box.bottom <= viewport.bottom
        && Math.abs(region.scrollTop - expected) <= 1;
    }, offset), stage);

    stage = 'agenda com parcela do seed nos próximos 30 dias';
    await home.press('Enter', { timeout });
    await destination('#resumo', 'Resumo financeiro');
    await main.locator('[data-quiet-focus="jump-agenda"]').press('Enter', { timeout });
    const bill = page.locator('[role="dialog"] details[open] [data-quiet-focus^="due-installment-inst-"]').first();
    await visible(bill);
    const child = (await bill.getAttribute('data-quiet-focus')).slice('due-installment-'.length);
    assert(/^inst-(fin|loan|card)-1-parc-\d+$/.test(child), 'Identidade fora do seed');
    const name = await bill.locator('time + span').evaluate(node => node.firstChild?.textContent.trim());
    const [, number, total] = (await bill.innerText()).match(/Parcela (\d+)\/(\d+)/) ?? [];
    assert(name && child.endsWith(`-parc-${number}`) && total, stage);
    const day = await bill.locator('time').getAttribute('datetime');
    stage = 'agenda → pai, filho, vencimento e foco exatos';
    await bill.press('Enter', { timeout });
    await destination('#parcelas', name);
    const selector = `[data-quiet-focus="due-${child}"]`;
    const selected = main.locator(selector);
    await waitFocus(selector);
    await visible(selected.getByRole('heading', { name: 'Parcela selecionada' }));
    await visible(selected.locator(`[data-quiet-focus="register-${child}"]`));
    const caption = await selected.innerText();
    assert(caption.includes(`Parcela ${number} de ${total}`) && caption.includes(day.split('-').reverse().join('/')), stage);

    stage = 'ocultar valores no detalhe e na busca';
    const amount = selected.locator('.quiet-amount');
    assert(/R\$\s*\d/.test(await amount.innerText()), stage);
    await key('v');
    await visible(page.getByRole('button', { name: 'Mostrar valores', exact: true }));
    assert((await amount.innerText()).includes('•••') && await noAmounts(main), stage);
    await openSearch();
    await input.fill('carrefour');
    await visible(search.locator('[data-result-index]').filter({ hasText: 'Carrefour' }).first());
    assert(await noAmounts(search), stage);
    await key('Escape');
    await waitFocus(selector);
    await key('v');
    await visible(page.getByRole('button', { name: 'Ocultar valores', exact: true }));
    assert(/R\$\s*\d/.test(await amount.innerText()), 'Revelação não restaurou o valor');
    return { teclado: true, busca: true, recorte: true, foco: true, rolagem: true, agendaExata: true, mascara: true };
  } catch {
    // Erros do Playwright podem incluir dumps do DOM. Devolver somente a etapa.
    throw new Error(`Jornada Quiet falhou: ${stage}`);
  }
}
