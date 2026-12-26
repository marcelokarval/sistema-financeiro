// Candidato isolado; a referência PT (0e457d17 → 938d867) roda no supervisor control.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = [
  'testemunha do tema e viewport',
  'parcelas/criacao/cancelamento-falhas-sucesso',
  'parcelas/detalhe/confirmed-refresh-error',
  'parcelas/detalhe/exclusao',
  'caixinhas/Cancel-Escape',
  'caixinhas/editores-falhas-e-sucesso',
  'caixinhas/exclusao/late',
  'caixinhas/exclusao/falha-delete',
  'caixinhas/exclusao/early',
];

function install() {
  const plan = (id, totalAmount) => ({
    id, description: `Plano ${id.toUpperCase()}`, type: 'FINANCING', totalAmount,
    installmentCount: 2, monthlyValue: totalAmount / 2, paidInstallments: 0,
    interestRate: 0, startDate: '2026-05-01T12:00:00.000Z', status: 'ACTIVE',
    cardId: null, categoryId: null, card: null, category: null, _count: { installments: 2 },
  });
  const plans = [plan('a', 1000), plan('b', 1000)];
  const account = { id: 'acc-1', name: 'Conta sintética' };
  const goals = ['a', 'b'].map(id => ({
    id, name: `Meta ${id.toUpperCase()}`, type: 'EMERGENCY_FUND', description: `Descrição ${id.toUpperCase()}`,
    targetAmount: 1000, currentAmount: id === 'a' ? 200 : 400, monthlyContribution: 50, yieldRate: 2.5,
    targetDate: '2027-03-05T00:00:00.000Z', accountId: account.id, account, color: '#10b981',
    isCompleted: false, createdAt: '2026-01-01T00:00:00.000Z',
  }));
  const qa = window.qa = { calls: [], unexpected: [], pending: {}, hold: [], result: 200 };
  function unexpected(key) {
    qa.unexpected.push(key);
    throw new Error(`Chamada inesperada: ${key}`);
  }
  qa.reply = (key, status) => {
    const resolve = qa.pending[key];
    if (!resolve) unexpected(key);
    delete qa.pending[key];
    resolve(status);
  };
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const key = `${method} ${url}`;
    const call = { key };
    qa.calls.push(call);
    if (init?.body != null) call.body = JSON.parse(init.body);
    if (qa.pending[key]) unexpected(key);
    const status = qa.hold.includes(key)
      ? await new Promise(resolve => { qa.pending[key] = resolve; })
      : method === 'GET' ? 200 : qa.result;
    call.status = status;
    if (status === 'transport') throw new Error('Rejeição sintética');
    if (status === 202 || status >= 400) return Response.json({}, { status });
    switch (key) {
      case 'GET /api/cards':
      case 'GET /api/categories': return Response.json([]);
      case 'GET /api/accounts': return Response.json([account]);
      case 'GET /api/installments': return Response.json(plans);
      case 'GET /api/savings': return Response.json(goals);
      case 'GET /api/installments?id=a': return Response.json({ ...plans.find(p => p.id === 'a'), installments: [1, 2].map(number => ({
        id: `a-${number}`, installmentPlanId: 'a', number, amount: 500,
        dueDate: `2026-0${4 + number}-01T12:00:00.000Z`,
        status: number === 1 && qa.paidDate ? 'PAID' : 'PENDING', paidDate: number === 1 ? qa.paidDate ?? null : null,
      })) });
      case 'POST /api/installments':
        plans.unshift(plan('c', 600));
        return Response.json(plans[0], { status });
      case 'POST /api/installments/pay':
        qa.paidDate = call.body.paidDate;
        plans[0].paidInstallments = 1;
        return Response.json({ ok: true });
      case 'PUT /api/savings':
        Object.assign(goals[0], call.body);
        return Response.json(goals[0]);
      case 'POST /api/savings/deposit':
        goals[0].currentAmount += call.body.amount;
        return Response.json(goals[0]);
      case 'DELETE /api/installments': plans.shift(); break;
      case 'DELETE /api/savings': goals.shift(); break;
      default: unexpected(key);
    }
    return Response.json({ success: true });
  };
  return goals;
}

const entry = `
  import { createRoot } from 'react-dom/client';
  import { ThemeProvider } from 'next-themes';
  import { FinanceToaster } from './finance-toaster';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { useAppStore } from '@/lib/store';
  import { InstallmentsView } from './installments-view';
  import { SavingsView } from './savings-view';
  const goals = (${install.toString()})();
  const { locale, theme } = window.quietCell;
  window.qa.mount = (domain, completed) => {
    useAppStore.getState().setCurrentView(domain === 'plans' ? 'installments' : 'savings');
    if (completed) Object.assign(goals[0], { currentAmount: 1000, isCompleted: true });
    const View = domain === 'plans' ? InstallmentsView : SavingsView;
    createRoot(document.getElementById('root')).render(
      <ThemeProvider attribute="class" forcedTheme={theme} disableTransitionOnChange>
        <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
          <main className="min-h-screen bg-background p-3"><View /></main><FinanceToaster />
        </AppIntlProvider>
      </ThemeProvider>
    );
  };
`;

async function run(page, { locale, width, theme }, { scenario, control, ensure, money, focus }) {
  const text = (pt, es, en) => ({ pt, es, en })[locale];
  const cancel = text('Cancelar', 'Cancelar', 'Cancel');
  const close = text('Fechar formulário', 'Cerrar formulario', 'Close form');
  const remove = text('Excluir', 'Eliminar', 'Delete');
  const description = text('Descrição', 'Descripción', 'Description');
  const newPlan = text('Novo plano', 'Nuevo plan', 'New plan');
  const planTitle = text('Novo Plano de Parcelas', 'Nuevo Plan de Cuotas', 'New Installment Plan');
  const create = text('Criar Plano', 'Crear Plan', 'Create Plan');
  const deletePlan = text('Excluir plano', 'Eliminar plan', 'Delete plan');
  const openPlan = letter => `${text('Abrir plano', 'Abrir plan', 'Open plan')}: Plano ${letter}`;
  const newGoal = text('Nova meta', 'Nueva meta', 'New goal');
  const menu = text('Mais ações de', 'Más acciones de', 'More actions for');
  const edit = text('Editar', 'Editar', 'Edit');
  const editTitle = text('Editar Meta', 'Editar Meta', 'Edit Goal');
  const save = text('Salvar Alterações', 'Guardar Cambios', 'Save Changes');
  const deposit = text('Registrar aporte', 'Registrar aporte', 'Add contribution');
  const depositTitle = text('Registrar aporte na meta', 'Registrar aporte en la meta', 'Record goal contribution');
  const deleteGoal = text('Excluir meta de poupança?', '¿Eliminar meta de ahorro?', 'Delete savings goal?');
  const check = text('Conferir registro', 'Comprobar registro', 'Check record');
  const refresh = text('Atualizar lista', 'Actualizar lista', 'Refresh list');
  const rejected = text('Não foi possível gravar. Confira os dados e tente novamente.',
    'No se pudo guardar. Revisa los datos e inténtalo de nuevo.', 'Could not save. Check the details and try again.');
  const uncertain = text('Não foi possível confirmar a gravação. Confira o registro antes de repetir.',
    'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.',
    'Could not confirm the operation. Check the record before trying again.');
  const planList = 'GET /api/installments';
  const goalList = 'GET /api/savings';
  const detail = 'GET /api/installments?id=a';
  const get = (key, status = 200) => ({ key, status });
  const button = (name, within) => control('button', name, within);
  const byName = (scope, name) => scope.getByRole('button', { name, exact: true });
  const field = (dialog, name) => dialog.getByLabel(name, { exact: true });
  const exact = (scope, name) => scope.getByText(name, { exact: true });
  const same = (actual, expected, label) => ensure(JSON.stringify(actual) === JSON.stringify(expected),
    `${label}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const trace = () => page.evaluate(() => window.qa.calls);
  const setup = (result, ...hold) => page.evaluate(config => { Object.assign(window.qa, config); }, { result, hold });
  const wait = key => page.waitForFunction(k => !!window.qa.pending[k], key);
  const reply = (key, status = 200) => page.evaluate(args => window.qa.reply(...args), [key, status]);
  const rows = () => page.locator('tbody tr strong').allTextContents();
  const goalRow = letter => page.locator('tbody tr').filter({ has: page.locator(`#goal-${letter}`) });
  const goalMoney = (id, amount) => money(goalRow(id).locator('td:nth-child(3) .quiet-amount.font-semibold'), amount);
  // #17: o token verifica a folha; a geometria verifica o controle. Um não é
  // oráculo do outro. O limite móvel histórico não se aplica ao desktop Quiet.
  function targetProblem(viewport, root, token, w, h) {
    if (root !== '16px') return 'raiz';
    if (token !== (viewport <= 900 ? 'max(44px,2.75rem)' : '2.4375rem')) return 'token';
    if (!(w >= 44)) return 'largura';
    if (!(h >= (viewport <= 900 ? 44 : 39))) return 'altura';
    return null;
  }
  async function targets(names) {
    const controls = Object.entries(names);
    ensure(controls.length > 0 && new Set(Object.values(names)).size === controls.length, 'Inventário ambíguo');
    const measured = {};
    for (const height of width === 390 ? [900, 844] : [900]) {
      if (height === 844) await page.setViewportSize({ width, height });
      await frames();
      await reflow(page.locator('main'));
      const state = await page.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return { width: innerWidth, height: innerHeight, root: style.fontSize,
          token: style.getPropertyValue('--ds-target').replace(/\s/g, '') };
      });
      same([state.width, state.height], [width, height], 'Viewport #17');
      const main = page.locator('main');
      same(await main.locator('button:visible').count(), controls.length, 'Inventário de botões #17');
      const ids = [];
      for (const [id, label] of controls) {
        const node = await button(label, main);
        const rect = await node.evaluate(el => {
          const { width, height } = el.getBoundingClientRect();
          return { width, height, key: el.dataset.quietFocus };
        });
        if (!id.startsWith('filter-')) same(rect.key, id, `Identidade de ${label}`);
        const problem = targetProblem(width, state.root, state.token, rect.width, rect.height);
        ensure(!problem, `#17 ${problem}: ${JSON.stringify({ locale, theme, state, id, label, rect })}`);
        ids.push(id);
      }
      // O protocolo compara os fatos entre idiomas. As dimensões naturais do
      // texto variam: guardar a identidade de cada par de eixos aprovado.
      measured[height] = { token: state.token, root: state.root, ids };
    }
    if (width === 390) await page.setViewportSize({ width, height: 900 });
    return measured;
  }

  async function reflow(surface) {
    const box = await surface.evaluate(node => {
      const { left, right } = node.getBoundingClientRect();
      return { left, right, viewport: innerWidth, page: document.documentElement.scrollWidth,
        width: node.clientWidth, content: node.scrollWidth };
    });
    ensure(box.viewport === width && box.page <= width && box.left >= -1 && box.right <= width + 1 &&
      box.content <= box.width + 1, `Overflow: ${JSON.stringify(box)}`);
  }

  // Uma nova navegação separa intenções. Antes dela confrontar todas as chamadas,
  // inclusive leituras de montagem e requisições que ainda não receberam resposta.
  let expected = [];
  async function settled() {
    await frames();
    const observed = await page.evaluate(() => ({ pending: Object.keys(window.qa.pending),
      unexpected: window.qa.unexpected, calls: window.qa.calls, lang: document.documentElement.lang }));
    same(observed.pending, [], 'Respostas não liberadas');
    same(observed.unexpected, [], 'Rotas imprevistas');
    same(observed.calls, expected, 'Sequência, ID, corpo ou resultado divergente');
    same(observed.lang, text('pt-BR', 'es-ES', 'en-US'), 'Idioma');
    await reflow(page.locator('main'));
    return observed.calls;
  }
  async function mount(domain, completed = false) {
    if (expected.length) await page.reload();
    await page.evaluate(args => window.qa.mount(...args), [domain, completed]);
    if (domain === 'plans') {
      expected = [get('GET /api/cards'), get('GET /api/categories'), get(planList)];
      for (const letter of ['A', 'B']) await button(openPlan(letter));
    } else {
      expected = [get(goalList), get('GET /api/accounts')];
      await button(`${menu} Meta A`);
      if (!completed) await button(`${deposit} · Meta A`);
      await button(`${deposit} · Meta B`);
    }
    await settled();
  }

  // Captura no evento do portal, antes de qualquer ação posterior do roteiro.
  async function opened(title, alert = false) {
    const dialog = await control(alert ? 'alertdialog' : 'dialog', title);
    same(await page.locator(alert ? '[role=dialog]' : '[role=alertdialog]').count(), 0, 'Papel incorreto');
    if (!alert) await button(close, dialog);
    await reflow(dialog);
    await dialog.evaluate(portal => {
      window.qa.closePoint = null;
      portal.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
        const node = document.activeElement;
        window.qa.closePoint = {
          portal: portal.isConnected, connected: node.isConnected, target: node.dataset.quietFocus || node.id,
          tag: node.localName, pending: Object.keys(window.qa.pending),
          sameCreator: node === window.qa.creator,
          rows: [...document.querySelectorAll('tbody tr strong')].map(el => el.textContent),
        };
      }), { once: true });
    });
    return dialog;
  }
  async function closePoint(dialog) {
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !!window.qa.closePoint);
    const point = await page.evaluate(() => window.qa.closePoint);
    ensure(!point.portal && point.connected && !['html', 'body'].includes(point.tag), `Portal: ${JSON.stringify(point)}`);
    await frames();
    return point;
  }
  async function closed(dialog, target, locator) {
    const point = await closePoint(dialog);
    ensure(point.target === target,
      `Foco na desmontagem: ${JSON.stringify(point)}, esperado ${target}; chamadas ${JSON.stringify(await trace())}`);
    await focus(locator);
    return point;
  }
  async function viaMenu(item) {
    const trigger = await button(`${menu} Meta A`);
    await trigger.press('Enter');
    await (await control('menuitem', item)).click();
  }
  async function cancellations(origin, title, target, item) {
    const points = [];
    for (const how of ['Escape', 'Cancelar']) {
      const trigger = await button(origin);
      if (item) await viaMenu(item);
      else await trigger.press('Enter');
      const dialog = await opened(title, item === remove || title === deletePlan);
      if (title === planTitle) {
        await page.keyboard.press('Tab');
        ensure(await dialog.evaluate(node => node.contains(document.activeElement)), 'Tab saiu do diálogo');
      }
      if (how === 'Escape') await page.keyboard.press('Escape');
      else await (await button(cancel, dialog)).click();
      points.push((await closed(dialog, target, trigger)).target);
      await settled();
    }
    return points;
  }

  async function openDetail() {
    await (await button(openPlan('A'))).click();
    await control('heading', 'Plano A');
    await button(deletePlan);
    expected.push(get(detail));
    await settled();
  }
  const planBody = { description: 'Plano C', type: 'FINANCING', totalAmount: 600, installmentCount: 2,
    monthlyValue: 300, interestRate: 0, startDate: '2026-05-01', cardId: null, categoryId: null };
  async function planForm() {
    const origin = await button(newPlan);
    await origin.evaluate(node => { window.qa.creator = node; });
    await origin.click();
    const dialog = await opened(planTitle);
    const total = text('Valor Total (R$)', 'Valor Total (R$)', 'Total Amount (BRL)');
    const count = text('Nº de Parcelas', 'Nº de Cuotas', 'Number of Installments');
    const monthly = text('Valor da Parcela (R$)', 'Valor de la Cuota (R$)', 'Installment Amount (BRL)');
    const date = text('Data de Início', 'Fecha de Inicio', 'Start Date');
    await field(dialog, description).fill('Plano C');
    await field(dialog, total).fill('600');
    await field(dialog, count).fill('2');
    await field(dialog, date).fill('2026-05-01');
    const preview = dialog.locator('[aria-live="polite"]');
    const amounts = preview.locator('.quiet-amount');
    same(await amounts.count(), 4, 'Valores na prévia');
    for (const [index, value] of [600, 300, 600, 0].entries()) await money(amounts.nth(index), value);
    ensure((await preview.innerText()).includes(text('01/05/2026 → 01/06/2026', '01/05/2026 → 01/06/2026',
      '05/01/2026 → 06/01/2026')), 'Intervalo da agenda');
    return { dialog, submit: create, key: 'POST /api/installments', body: planBody, read: planList,
      target: 'plan-new', origin,
      fields: [[description, 'Plano C'], [total, '600'], [count, '2'], [monthly, text('300,00', '300,00', '300.00')], [date, '2026-05-01']] };
  }
  async function editForm() {
    await viaMenu(edit);
    const dialog = await opened(editTitle);
    const name = text('Nome da meta *', 'Nombre de la meta *', 'Goal name *');
    await field(dialog, name).fill('Meta A editada');
    await field(dialog, description).fill('   ');
    return { dialog, submit: save, key: 'PUT /api/savings', body: { id: 'a', name: 'Meta A editada', description: null },
      read: goalList, target: 'more-a', origin: byName(page, `${menu} Meta A`),
      fields: [[name, 'Meta A editada'], [description, '   ']] };
  }
  async function contribution() {
    const origin = await button(`${deposit} · Meta A editada`);
    await origin.click();
    const dialog = await opened(depositTitle);
    const amount = text('Valor do aporte (R$) *', 'Importe del aporte (R$) *', 'Contribution amount (BRL) *');
    await field(dialog, amount).fill('50');
    const amounts = dialog.locator('[aria-live="polite"] .quiet-amount');
    same(await amounts.count(), 2, 'Prévia do aporte');
    await money(amounts.nth(0), 200);
    await money(amounts.nth(1), 250);
    return { dialog, submit: deposit, key: 'POST /api/savings/deposit', body: { savingsGoalId: 'a', amount: 50 },
      read: goalList, target: 'deposit-a', origin, fields: [[amount, '50']] };
  }
  async function deletion(plans) {
    const origin = await button(plans ? deletePlan : `${menu} Meta A`);
    if (plans) await origin.click();
    else await viaMenu(remove);
    const dialog = await opened(plans ? deletePlan : deleteGoal, true);
    ensure((await dialog.innerText()).includes(plans ? 'Plano A' : 'Meta A'), 'Exclusão sem identidade');
    return { dialog, submit: remove, key: plans ? 'DELETE /api/installments' : 'DELETE /api/savings',
      body: { id: 'a' }, read: plans ? planList : goalList, target: plans ? 'plan-delete' : 'more-a', origin, fields: [] };
  }

  // Não reutilizar uma notificação antiga para provar uma falha nova.
  async function failure(operation, status) {
    const { dialog, submit, key, body, fields, read, target, origin } = operation;
    await setup(status, key, read);
    const before = await rows();
    const action = await button(submit, dialog);
    ensure(await action.isEnabled(), `${key}: envio inicial bloqueado`);
    await page.evaluate(() => { window.qa.prior = new Set(document.querySelectorAll('[data-sonner-toast]')); });
    await action.click();
    await wait(key);
    await focus(dialog.locator('p[role=status][aria-atomic=true][tabindex="0"]'));
    await page.keyboard.press('Enter');
    same(await trace(), [...expected, { key, body }], 'Reenvio durante pendência');
    await reply(key, status);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-sonner-toast][data-type=error]')]
      .some(el => !window.qa.prior.has(el)));
    expected.push({ key, body, status });
    ensure(await dialog.isVisible(), `${key} ${status}: diálogo fechado`);
    await reflow(dialog);
    for (const [label, value] of fields) same(await field(dialog, label).inputValue(), value, `Rascunho ${key} ${label}`);
    same(await rows(), before, 'Lista mudou sem confirmação');
    await settled();
    if (status === 422) {
      const alert = dialog.locator('p[role=alert][aria-atomic=true]');
      same(await alert.innerText(), rejected, 'Recusa');
      await focus(alert);
      ensure(await action.isEnabled() && !await byName(dialog, check).count(), 'Recusa confundida com incerteza');
      for (const [label] of fields) ensure(await field(dialog, label).isEditable(), 'Correção bloqueada');
      await (await button(cancel, dialog)).click();
    } else {
      same(await dialog.locator('.quiet-feedback [role=status] strong').innerText(), uncertain, 'Incerteza');
      if (read === planList) ensure(await action.isDisabled(), `${key}: deveria permanecer travado`);
      else same(await action.count(), 0, `${key}: ação de escrita ainda disponível`);
      await (await button(check, dialog)).click();
      await wait(read);
      same(await trace(), [...expected, { key: read }], 'Conferência deve consultar uma única vez');
      await reply(read);
      expected.push(get(read));
    }
    const point = await closed(dialog, target, origin);
    const calls = await settled();
    same(await rows(), before, 'Registro alterado após erro');
    const attempt = calls.slice(status === 422 ? -1 : -2);
    return [attempt[0].status, attempt.length, point.target];
  }

  async function success({ dialog, submit, key, body, read, target, origin }, status = 200) {
    await setup(status);
    await (await button(submit, dialog)).click();
    expected.push({ key, body, status }, get(read));
    const point = await closed(dialog, target, origin);
    return { focus: point.target, calls: (await settled()).slice(-2) };
  }

  async function removeConfirmed(plans, late) {
    const { dialog, key, body, read } = await deletion(plans);
    await setup(200, ...(late ? [key, read] : []));
    await (await button(remove, dialog)).click();
    if (late) {
      await wait(key);
      await focus(dialog.locator('p[aria-atomic=true][tabindex="0"]'));
      await page.keyboard.press('Escape');
      ensure(await dialog.isVisible(), 'Fechamento antes da confirmação');
      same(await trace(), [...expected, { key, body }], 'DELETE pendente');
      await reply(key);
      await wait(read);
    }
    const target = plans ? 'installments-title' : 'savings-create';
    const fallback = page.locator(`#${target}`);
    const point = await closed(dialog, target, fallback);
    const original = plans ? ['Plano A', 'Plano B'] : ['Meta A', 'Meta B'];
    if (late) {
      same(point.pending, [read], 'GET deve estar retido na desmontagem');
      same(point.rows, original, 'Linhas na desmontagem');
      same(await rows(), original, 'Remoção antes da liberação do GET');
      await focus(fallback);
      await reply(read);
    } else same(point.pending, [], 'GET rápido ainda pendente');
    expected.push({ key, body, status: 200 }, get(read));
    await page.locator(plans ? '#plan-row-a' : '#goal-a').waitFor({ state: 'detached' });
    await button(plans ? openPlan('B') : `${deposit} · Meta B`);
    same(await byName(page, plans ? openPlan('A') : `${deposit} · Meta A`).count(), 0, 'Ação removida ainda presente');
    const calls = await settled();
    same(await rows(), [original[1]], 'Lista final');
    await focus(plans ? fallback : await button(newGoal));
    return { close: point.target, pending: point.pending, before: late ? point.rows : undefined,
      rows: await rows(), after: await fallback.getAttribute('id'), calls: calls.slice(-2) };
  }

  async function confirmedPlan(mode) {
    const { dialog, origin, key } = await planForm();
    const held = mode !== 'natural';
    await setup(201, ...(held ? [planList] : []));
    await (await button(create, dialog)).click();
    expected.push({ key, body: planBody, status: 201 });
    const point = await closed(dialog, 'plan-new', origin);
    ensure(point.sameCreator, 'Outro nó substituiu Novo plano na desmontagem');
    if (held) {
      same(point.pending, [planList], 'GET não retido no fechamento');
      same(point.rows, ['Plano A', 'Plano B'], 'Plano publicado sem leitura');
      same(await origin.getAttribute('aria-disabled'), 'true', 'Trava ausente');
      await origin.evaluate(node => {
        window.qa.activations = [];
        node.addEventListener('click', event => {
          if (event.isTrusted && event.currentTarget === window.qa.creator) window.qa.activations.push(event.detail);
        });
      });
      for (const input of ['Enter', 'Space', 'click']) {
        await focus(origin);
        if (input === 'click') {
          // Playwright não clica por locator em aria-disabled. Exigir hit test e
          // entrega real do ponteiro ao mesmo nó, sem ignorar uma sobreposição.
          const center = await origin.evaluate(node => {
            const rect = node.getBoundingClientRect();
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            return node.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
          });
          ensure(center, 'Novo plano inacessível ao ponteiro');
          await page.mouse.click(center.x, center.y);
        } else await page.keyboard.press(input);
        await frames();
        same(await page.locator('[role=dialog]').count(), 0, `Reabertura por ${input}`);
        same(await trace(), [...expected, { key: planList }], `Reenvio por ${input}`);
      }
      same(await page.evaluate(() => window.qa.activations), [0, 0, 1], 'Ativações reais no acionador');
      await focus(origin);
      if (mode === 'tab') {
        await page.keyboard.press('Tab');
        await focus(await control('searchbox', text('Buscar em Parcelas', 'Buscar en Cuotas', 'Search installments')));
      }
      await reply(planList, mode === 'retry' ? 503 : 200);
      if (mode === 'retry') {
        expected.push(get(planList, 503));
        const retry = await button(refresh);
        await settled();
        await focus(origin);
        same(await origin.getAttribute('aria-disabled'), 'true', 'Falha de leitura liberou nova criação');
        await retry.click();
        await wait(planList);
        same(await trace(), [...expected, { key: planList }], 'Recuperação deve apenas reler');
        await reply(planList);
      }
    }
    expected.push(get(planList));
    await button(openPlan('C'));
    const calls = await settled();
    same(await rows(), ['Plano C', 'Plano A', 'Plano B'], 'Plano criado');
    same(await origin.getAttribute('aria-disabled'), 'false', 'Origem ainda travada');
    ensure(await origin.evaluate(node => node === window.qa.creator && node.isConnected), 'Origem recriada no GET');
    if (mode === 'tab') await focus(await control('searchbox', text('Buscar em Parcelas', 'Buscar en Cuotas', 'Search installments')));
    else if (mode !== 'retry') await focus(origin);
    return { close: point.target, statuses: calls.slice(3).map(call => call.status),
      active: await page.evaluate(() => document.activeElement.dataset.quietFocus || document.activeElement.localName) };
  }

  await scenario('testemunha do tema e viewport', async () => {
    // Controles negativos isolam cada eixo e o token; não são observações de UI.
    for (const [viewport, min, token] of [[360, 44, 'max(44px,2.75rem)'], [390, 44, 'max(44px,2.75rem)'], [1440, 39, '2.4375rem']]) {
      for (const [error, w, h, observed] of [[null, 44, min, token], ['largura', 43.99, min, token],
        ['altura', 44, min - 0.01, token], ['token', 44, min, '1rem']]) {
        same(targetProblem(viewport, '16px', observed, w, h), error, `Contraprova #17 ${viewport}`);
      }
    }
    await mount('plans');
    const witness = await page.locator('main').evaluate(node => ({ width: innerWidth, theme: document.documentElement.className,
      color: getComputedStyle(node).backgroundColor, background: getComputedStyle(document.body).backgroundColor }));
    same(witness.width, width, 'Viewport');
    same(witness.theme, theme, 'Tema');
    same(witness.color, witness.background, 'Fundo da superfície');
    await money(page.locator('tr').filter({ has: page.locator('#plan-row-a') }).locator('td:first-child .quiet-amount'), 1000);
    const list = await targets({
      'plan-new': newPlan, 'plan-row-a': openPlan('A'), 'plan-row-b': openPlan('B'),
      'filter-panel': text('Filtros', 'Filtros', 'Filters'), 'filter-all': text('Todos', 'Todos', 'All'),
      'filter-active': text('Ativos', 'Activos', 'Active'), 'filter-completed': text('Concluídos', 'Completados', 'Completed'),
      'filter-overdue': text('Atrasados', 'Vencidos', 'Overdue'), 'filter-cancelled': text('Cancelado', 'Cancelado', 'Cancelled'),
    });
    return { width: witness.width, rows: await rows(), list };
  });

  const failures = [503, 'transport', 202, 422];
  await scenario('parcelas/criacao/cancelamento-falhas-sucesso', async () => {
    const points = await cancellations(newPlan, planTitle, 'plan-new');
    const attempts = [];
    for (const status of failures) {
      attempts.push(await failure(await planForm(), status));
      await mount('plans');
    }
    const created = { natural: await confirmedPlan('natural') };
    for (const mode of ['held', 'tab', 'retry']) {
      await mount('plans');
      created[mode] = await confirmedPlan(mode);
    }
    return { points, attempts, created, rows: await rows() };
  });

  await scenario('parcelas/detalhe/confirmed-refresh-error', async () => {
    await mount('plans');
    await openDetail();
    const agenda = text('Agenda completa', 'Calendario completo', 'Full schedule');
    await page.locator('summary').and(exact(page, agenda)).click();
    const entries = await control('region', text('Parcelas', 'Cuotas', 'Installments'));
    const sizes = await targets({
      'plans-back': text('Voltar aos planos', 'Volver a planes', 'Back to plans'),
      'plan-edit': text('Editar plano', 'Editar plan', 'Edit plan'), 'plan-delete': deletePlan,
      'register-a-1': text('Registrar pagamento já efetuado', 'Registrar un pago ya realizado', 'Record a payment already made'),
      'filter-all': text('Todas', 'Todas', 'All'), 'filter-pending': text('Pendentes', 'Pendientes', 'Pending'),
      'filter-paid': text('Pagas', 'Pagadas', 'Paid'), 'filter-overdue': text('Em atraso', 'Vencidas', 'Overdue'),
      'filter-jump': text('Ir para próxima pendente', 'Ir a la próxima pendiente', 'Go to next pending'),
      'pay-a-1': text('Registrar pagamento da parcela 1 de 2', 'Registrar pago de la cuota 1 de 2', 'Record payment for installment 1 of 2'),
      'pay-a-2': text('Registrar pagamento da parcela 2 de 2', 'Registrar pago de la cuota 2 de 2', 'Record payment for installment 2 of 2'),
    });
    await (await button(text('Pendentes', 'Pendientes', 'Pending'), entries)).click();
    const ids = () => entries.locator('li').evaluateAll(nodes => nodes.map(n => n.id));
    same(await ids(), ['entry-a-1', 'entry-a-2'], 'Ordem de pendências');
    await (await button(text('Pagas', 'Pagadas', 'Paid'), entries)).click();
    await exact(entries, text('Nenhuma parcela neste filtro.', 'No hay cuotas en este filtro.', 'No installments in this filter.')).waitFor();
    same(await ids(), [], 'Filtro Pagas');
    await (await button(text('Ir para próxima pendente', 'Ir a la próxima pendiente', 'Go to next pending'), entries)).click();
    same(await (await button(text('Todas', 'Todas', 'All'), entries)).getAttribute('aria-pressed'), 'true', 'Salto para Todas');
    const first = entries.locator('#entry-a-1');
    await focus(first);
    const order = await ids();
    same(order, ['entry-a-1', 'entry-a-2'], 'Ordem após salto');
    await money(first.locator('.quiet-amount'), 500);
    const pay = text('Registrar pagamento da parcela 1 de 2', 'Registrar pago de la cuota 1 de 2', 'Record payment for installment 1 of 2');
    await (await button(pay, first)).click();
    const dialog = await opened(text('Registrar pagamento já efetuado', 'Registrar un pago ya realizado', 'Record a payment already made'));
    await exact(dialog, 'Plano A').waitFor();
    await field(dialog, text('Data do Pagamento', 'Fecha de Pago', 'Payment Date')).fill('2026-05-01');
    await settled();
    await setup(200, detail);
    await (await button(text('Confirmar Pagamento', 'Confirmar Pago', 'Confirm Payment'), dialog)).click();
    await wait(detail);
    await closed(dialog, 'plan-detail-title', page.locator('#plan-detail-title'));
    expected.push({ key: 'POST /api/installments/pay', body: { installmentId: 'a-1', paidDate: '2026-05-01' }, status: 200 },
      { key: detail }, get(planList));
    const back = await button(text('Voltar aos planos', 'Volver a planes', 'Back to plans'));
    const del = await button(deletePlan);
    async function guarded() {
      await back.focus();
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab');
        if (await del.evaluate(el => el === document.activeElement)) break;
      }
      await focus(del);
      ensure(await del.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none' &&
        parseFloat(getComputedStyle(el).outlineWidth) > 0), 'Excluir sem foco visível');
      same(await del.getAttribute('aria-disabled'), 'true', 'Excluir não bloqueado');
      same(await page.locator('details, #selected-payment, #entry-a-1').count(), 0, 'Detalhe obsoleto');
      await page.keyboard.press('Enter');
      await frames();
      same(await page.locator('[role=alertdialog]').count(), 0, 'Enter abriu alerta');
      same(await trace(), expected, 'Enter gerou chamada');
      return del.getAttribute('data-quiet-focus');
    }
    const pending = await guarded();
    await reply(detail, 503);
    expected[expected.length - 2] = get(detail, 503);
    await exact(page, text('Não foi possível carregar os detalhes do plano.', 'No fue posible cargar los detalles del plan.',
      'Could not load plan details.')).waitFor();
    const failed = await guarded();
    await setup(200);
    await (await button(refresh)).click();
    expected.push(get(planList), get(detail));
    await page.locator('[data-quiet-focus="register-a-2"]').waitFor();
    ensure(await del.isEnabled(), 'Detalhe não recuperado');
    const calls = (await settled()).slice(3);
    return { order, pending, failed, targets: sizes, paid: calls[1].body, statuses: calls.map(call => call.status) };
  });

  await scenario('parcelas/detalhe/exclusao', async () => {
    await mount('plans');
    await openDetail();
    const points = await cancellations(deletePlan, deletePlan, 'plan-delete');
    const attempts = [];
    for (const status of failures) {
      attempts.push(await failure(await deletion(true), status));
      await mount('plans');
      await openDetail();
    }
    return { points, attempts, late: await removeConfirmed(true, true) };
  });

  await scenario('caixinhas/Cancel-Escape', async () => {
    await mount('goals');
    const createTitle = text('Nova Meta de Poupança', 'Nueva Meta de Ahorro', 'New Savings Goal');
    return {
      create: await cancellations(newGoal, createTitle, 'savings-create'),
      contribution: await cancellations(`${deposit} · Meta A`, depositTitle, 'deposit-a'),
      edit: await cancellations(`${menu} Meta A`, editTitle, 'more-a', edit),
      remove: await cancellations(`${menu} Meta A`, deleteGoal, 'more-a', remove),
      calls: await settled(),
    };
  });

  await scenario('caixinhas/editores-falhas-e-sucesso', async () => {
    const edits = [], contributions = [];
    for (const status of failures) {
      await mount('goals');
      edits.push(await failure(await editForm(), status));
    }
    await mount('goals');
    const updated = await success({ ...await editForm(), origin: byName(page, `${menu} Meta A editada`) });
    same(await rows(), ['Meta A editada', 'Meta B'], 'Edição por identidade');
    for (const status of failures) {
      contributions.push(await failure(await contribution(), status));
      await goalMoney('a', 200);
    }
    const saved = await success(await contribution());
    await goalMoney('a', 250);
    await goalMoney('b', 400);
    await mount('goals', true);
    const trigger = await button(`${menu} Meta A`);
    await trigger.click();
    await control('menuitem', edit);
    const available = await page.getByRole('menuitem', { name: deposit, exact: true }).count();
    same(available, 0, 'Meta concluída com aporte no menu');
    await page.keyboard.press('Escape');
    await page.getByRole('menu').waitFor({ state: 'detached' });
    await settled();
    await focus(trigger);
    same(await byName(page, `${deposit} · Meta A`).count(), 0, 'Meta concluída com aporte direto');
    return { edits, updated, contributions, saved, available };
  });

  await scenario('caixinhas/exclusao/late', async () => {
    await mount('goals');
    return removeConfirmed(false, true);
  });
  await scenario('caixinhas/exclusao/falha-delete', async () => {
    const attempts = [];
    for (const status of failures) {
      await mount('goals');
      attempts.push(await failure(await deletion(false), status));
      await goalMoney('a', 200);
    }
    return { attempts, rows: await rows() };
  });
  await scenario('caixinhas/exclusao/early', async () => {
    await mount('goals');
    return removeConfirmed(false, false);
  });
}

await runQuiet({ cases, entry, run });
