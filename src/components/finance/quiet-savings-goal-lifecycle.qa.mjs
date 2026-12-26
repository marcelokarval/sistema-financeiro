// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI run-code recebe uma expressão de função.
async (page) => {
  const fixtureName = 'Caixinha QA 1.1';
  const timeout = 8000;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const home = new URL(page.url());
  assert(home.protocol === 'http:' && home.hostname === '127.0.0.1', 'Usar apenas o stand sintético privado em loopback');
  page.setDefaultTimeout(timeout);
  const read = async (path) => {
    const response = await page.request.get(new URL(path, home).href, { timeout: 45000 });
    assert(response.ok(), `Leitura ${path}: HTTP ${response.status()}`);
    return response.json();
  };
  await page.context().addCookies([{ name: 'NEXT_LOCALE', value: 'pt', url: home.origin }]);
  await page.reload({ waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => /^pt\b/.test(document.documentElement.lang), null, { timeout });
  const before = await read('/api/savings');
  const fixture = before.find(goal => goal.id === 'qa-savings-11' && goal.name === fixtureName);
  assert(fixture?.currentAmount === 60 && fixture.targetAmount === 100 && fixture.isCompleted === false,
    'Stand exige a fixture identificada qa-savings-11 em 60/100');
  const balanceBefore = await read('/api/accounts');
  const transactionsBefore = await read('/api/transactions');
  await read('/api/goals-dashboard');
  const calls = [];
  const writeStatuses = [];
  const observe = (request) => {
    const url = new URL(request.url());
    if (url.origin === home.origin && /^\/api\/(savings(?:\/deposit)?|goals-dashboard)$/.test(url.pathname)) {
      calls.push({ method: request.method(), path: url.pathname, body: request.postDataJSON() });
    }
  };
  const observeResponse = response => {
    const request = response.request();
    const url = new URL(request.url());
    if (url.origin === home.origin && /^\/api\/savings(?:\/deposit)?$/.test(url.pathname) && request.method() !== 'GET') {
      writeStatuses.push(response.status());
    }
  };
  page.on('request', observe);
  page.on('response', observeResponse);
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const main = page.locator('main');
  const nav = page.locator('#desktop-navigation');
  const row = main.getByRole('row').filter({ hasText: fixtureName });
  const confirmEdit = page.getByRole('dialog', { name: 'Editar Meta' });
  const deposit = page.getByRole('dialog', { name: 'Registrar aporte na meta' });
  const waitRows = async (balance, target, completed) => {
    await page.waitForFunction(async ({ balance, target, completed }) => {
      const response = await fetch('/api/savings');
      if (!response.ok) return false;
      return (await response.json()).some(item => item.id === 'qa-savings-11'
        && item.currentAmount === balance && item.targetAmount === target && item.isCompleted === completed);
    }, { balance, target, completed }, { timeout });
  };
  const contribute = async (value) => {
    await row.getByRole('button', { name: `Registrar aporte · ${fixtureName}`, exact: true }).press('Enter');
    await deposit.getByLabel('Valor do aporte (R$) *', { exact: true }).fill(value);
    await button(deposit, 'Registrar aporte').press('Enter');
    await deposit.waitFor({ state: 'hidden', timeout });
  };
  const edit = async () => {
    await row.getByRole('button', { name: `Mais ações de ${fixtureName}`, exact: true }).press('Enter');
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).press('Enter');
    await confirmEdit.waitFor({ timeout });
  };
  const mutations = () => calls.filter(({ method }) => method !== 'GET');
  const central = main.getByRole('region', { name: 'Central de metas', exact: true });
  const revealCentral = async () => {
    const disclosure = main.locator('#summary-details');
    await disclosure.locator('summary').waitFor({ state: 'visible', timeout });
    if (await disclosure.getAttribute('open') === null) await disclosure.locator('summary').press('Enter');
    await page.waitForFunction(() => document.querySelector('#summary-details')?.open === true, null, { timeout });
    await central.getByText(fixtureName, { exact: true }).waitFor({ timeout: 25000 });
  };
  const checkAmounts = async (surface, current, target, status) => {
    await surface.getByText(status, { exact: true }).waitFor({ timeout });
    const text = (await surface.innerText()).replace(/\s+/g, ' ');
    assert(text.includes(`R$ ${current},00`) && text.includes(`R$ ${target},00`), `Saldos renderizados: ${current}/${target}`);
  };
  const layouts = [];
  const validateLayouts = async (name, surface, status) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark']) {
        const dark = await page.locator('html').evaluate(element => element.classList.contains('dark'));
        if (dark !== (theme === 'dark')) {
          await page.getByRole('button', { name: dark ? /tema claro/i : /tema escuro/i }).first().press('Enter');
          await page.waitForFunction(expected => document.documentElement.classList.contains('dark') === expected,
            theme === 'dark', { timeout });
        }
        const fits = await surface.evaluate(element => element.scrollWidth <= element.clientWidth + 1
          && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
        const contrast = await status.evaluate(element => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d');
          const layers = [];
          for (let node = element; node; node = node.parentElement) layers.push(getComputedStyle(node).backgroundColor);
          ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1, 1);
          for (const color of layers.reverse()) { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); }
          const background = ctx.getImageData(0, 0, 1, 1).data;
          ctx.fillStyle = getComputedStyle(element).color; ctx.fillRect(0, 0, 1, 1);
          const foreground = ctx.getImageData(0, 0, 1, 1).data;
          const luminance = pixels => [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
            const channel = pixels[index] / 255;
            return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
          }, 0);
          const levels = [luminance(background), luminance(foreground)];
          return (Math.max(...levels) + 0.05) / (Math.min(...levels) + 0.05);
        });
        assert(fits && contrast >= 4.5, `${name} ${width}px/${theme}: reflow=${fits}, contraste=${contrast.toFixed(2)}`);
        layouts.push({ name, width, theme, contrast: Number(contrast.toFixed(2)) });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  let phase = 'Resumo inicial';
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    // A aplicação toda pode compilar endpoints ao hidratar o Resumo. Aqueça o
    // widget real e observe sua linha antes de tocar no SQLite por mutação.
    await button(nav, 'Resumo').press('Enter');
    await revealCentral();
    assert(mutations().length === 0, 'Resumo inicial hidratado sem mutação');
    phase = 'Caixinhas: saldo, edição e foco';
    await button(nav, 'Caixinhas').press('Enter');
    await row.waitFor({ timeout });
    await contribute('40');
    await waitRows(100, 100, true);
    await button(main, 'Alcançada').press('Enter');
    await row.waitFor({ timeout });
    await checkAmounts(row, 100, 100, 'Alcançada');
    assert(await row.getByRole('button', { name: /Registrar aporte/ }).count() === 0, 'Meta alcançada não oferece aporte');
    await edit();
    await button(confirmEdit, 'Cancelar').press('Enter');
    await confirmEdit.waitFor({ state: 'hidden', timeout });
    assert(mutations().length === 1, 'Cancelar não envia gravação');
    await edit();
    await confirmEdit.getByLabel('Valor alvo (R$) *', { exact: true }).fill('200');
    await button(confirmEdit, 'Salvar Alterações').press('Enter');
    await row.waitFor({ state: 'detached', timeout });
    await page.locator('#savings-create').waitFor({ state: 'visible', timeout });
    await page.waitForFunction(() => document.activeElement?.id === 'savings-create'
      && document.activeElement.matches(':focus-visible'), null, { timeout });
    await waitRows(100, 200, false);
    await button(main, 'Em andamento').press('Enter');
    await row.waitFor({ timeout });
    await checkAmounts(row, 100, 200, 'Em andamento');
    await contribute('40');
    await waitRows(140, 200, false);
    await checkAmounts(row, 140, 200, 'Em andamento');
    phase = 'Caixinhas: dimensões e contraste';
    await validateLayouts('Caixinhas', main, row.getByText('Em andamento', { exact: true }));

    phase = 'Central: saldo e detalhe após retorno';
    await button(nav, 'Resumo').press('Enter');
    await revealCentral();
    const snapshot = await read('/api/goals-dashboard');
    const savings = snapshot.savingsGoals.find(item => item.id === fixture.id);
    assert(savings?.currentAmount === 140 && savings.targetAmount === 200 && savings.isCompleted === false,
      'Central e Caixinhas devem concordar no mesmo ID');
    const openCentralRow = async () => {
      await central.getByRole('tab', { name: 'Metas e Economias', exact: true }).press('Enter');
      const summary = button(central, fixtureName);
      await summary.press('Enter');
      await central.getByRole('button', { name: fixtureName, exact: true, expanded: true }).waitFor({ timeout });
      const centralRow = central.getByRole('listitem').filter({
        has: page.getByRole('button', { name: fixtureName, exact: true }),
      });
      await checkAmounts(centralRow, 140, 200, 'Em andamento');
      return centralRow;
    };
    await openCentralRow();
    phase = 'Central: ocultar e revelar';
    await button(page, 'Ocultar valores').press('Enter');
    await central.waitFor({ state: 'detached', timeout });
    assert(await main.locator('[data-qa="quiet-goals-dashboard"]').count() === 0, 'Resumo mascarado desmonta a Central');
    await button(page.locator('header').filter({ has: page.getByRole('button', { name: 'Mostrar valores', exact: true }) }).first(), 'Mostrar valores').press('Enter');
    await revealCentral();
    const centralRow = await openCentralRow();
    phase = 'Central: dimensões e contraste';
    await validateLayouts('Central', central, centralRow.getByText('Em andamento', { exact: true }));
    phase = 'Readback final de conta, extrato e sequência HTTP';
    const writes = mutations();
    assert(JSON.stringify(writes) === JSON.stringify([
      { method: 'POST', path: '/api/savings/deposit', body: { savingsGoalId: fixture.id, amount: 40 } },
      { method: 'PUT', path: '/api/savings', body: { id: fixture.id, targetAmount: 200 } },
      { method: 'POST', path: '/api/savings/deposit', body: { savingsGoalId: fixture.id, amount: 40 } },
    ]), 'POST/PUT/POST e nenhum replay, sempre no mesmo ID');
    assert(JSON.stringify(writeStatuses) === JSON.stringify([200, 200, 200]), 'As três gravações retornaram HTTP 200');
    assert(JSON.stringify(await read('/api/accounts')) === JSON.stringify(balanceBefore), 'Contas preservadas');
    assert(JSON.stringify(await read('/api/transactions')) === JSON.stringify(transactionsBefore), 'Lançamentos preservados');
    return { id: fixture.id, saldo: 140, alvo: 200, layouts, writes, writeStatuses, foco: 'savings-create', mascara: 'montada → ausente → remontada' };
  } catch (error) {
    throw new Error(`${phase}: ${error.message}`);
  } finally {
    page.off('request', observe);
    page.off('response', observeResponse);
  }
}
