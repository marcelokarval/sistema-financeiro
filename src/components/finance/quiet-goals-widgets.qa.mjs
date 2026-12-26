// Comparação PT e59cad8e → 938d867: quiet-qa.py control. Aqui só a UI atual.
import { runQuiet } from './quiet-qa-support.mjs';

const failures = ['http-json', 'transport', 'invalid-json', '422', '202'];
const cases = [
  'testemunha do tema e viewport',
  'metas/Tab-Enter-Escape-Cancelar', 'metas/retry-teclado',
  'orcamento/Tab-Enter-Escape-Cancelar', 'orcamento/retry-teclado',
  ...['metas', 'orcamento'].flatMap(domain => ['POST','PUT'].flatMap(method =>
    failures.map(mode => `${domain}/gravacao/${method}/${mode}`))),
  'metas/exclusao/fallback', 'metas/exclusao/foco-sobrevivente',
  'orcamento/exclusao/fechamento-e-releitura', 'orcamento/exclusao/invalid-json',
  'orcamento/exclusao/destino-mes-ano',
  'metas/gravacao/confirmada-releitura', 'orcamento/gravacao/confirmada-releitura',
];

const entry = `
  import { createRoot } from 'react-dom/client';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { BudgetGoalsWidget } from './budget-goals';
  import { MonthlyBudgetTracker } from './monthly-budget-tracker';
  import { FinanceToaster } from './finance-toaster';
  import { useAppStore } from '@/lib/store';

  const categories = [
    {id:'cat-1', name:'Moradia', color:'#8b5cf6', icon:'home', type:'EXPENSE'},
    {id:'cat-2', name:'Transporte', color:'#0ea5e9', icon:'car', type:'EXPENSE'},
  ];
  const goals = [
    {id:'g-a', name:'Meta A', description:'Reserva inicial', targetAmount:1000, currentAmount:200,
      categoryId:'cat-1', category:categories[0], startDate:'2026-01-01', endDate:null, isCompleted:false},
    {id:'g-b', name:'Meta B', description:'Viagem', targetAmount:2000, currentAmount:500,
      categoryId:null, category:null, startDate:'2026-01-01', endDate:null, isCompleted:false},
  ];
  const budgets = [
    {id:'mb-a', categoryId:'cat-1', categoryName:'Moradia', categoryColor:'#8b5cf6', categoryIcon:'home',
      amount:1000, spent:400, remaining:600, percentage:40, isOverBudget:false},
    {id:'mb-b', categoryId:'cat-2', categoryName:'Transporte', categoryColor:'#0ea5e9', categoryIcon:'car',
      amount:500, spent:100, remaining:400, percentage:20, isOverBudget:false},
  ];
  const qa = window.qa = {calls:[],unexpected:[],pending:{}};
  const periods = {
    'month=1&year=2025': [{...budgets[0],id:'jan-25',categoryName:'Moradia 25'}],
    'month=1&year=2026': [{...budgets[0],id:'jan-26',categoryName:'Moradia 26'}],
    'month=2&year=2026': [{...budgets[1],id:'feb-26',amount:735,remaining:635,percentage:10000/735}],
  };
  const hold = key => new Promise(resolve => {
    if (qa.pending[key]) throw new Error('Resposta duplicada: ' + key);
    qa.pending[key] = resolve;
  });
  qa.reply = (key, result) => {
    const resolve = qa.pending[key];
    delete qa.pending[key];
    resolve(result);
  };
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body && JSON.parse(init.body);
    qa.calls.push([method,url,...(body ? [body] : [])]);
    if (method === 'GET' && url === '/api/categories') return Response.json(categories);
    if (url.split('?')[0] !== qa.endpoint || !['GET','POST','PUT','DELETE'].includes(method)) {
      qa.unexpected.push(method+' '+url);
      throw new Error('Requisição inesperada');
    }
    if (method === 'GET') {
      const mode = qa.readMode;
      qa.readMode = null;
      const result = mode === 'hold' ? await hold('read') : mode;
      if (result === 'fail') return new Response(null,{status:503});
      if (qa.calendar) return Response.json({budgets:periods[url.split('?')[1]]});
      return Response.json(qa.goals ? goals : {budgets});
    }
    const result = await hold('write');
    if (result === 'transport') throw new Error('Falha sintética de transporte');
    if (result === 'invalid-json') return new Response('não JSON',{status:503});
    if (result !== 'ok') return Response.json({error:'Falha HTTP sintética'},{status:result === 'http-json' ? 503 : Number(result)});
    if (method === 'DELETE') {
      const id = body?.id ?? new URL(url,location.origin).searchParams.get('id');
      const list = qa.calendar ? periods['month=1&year=2026'] : qa.goals ? goals : budgets;
      const index = list.findIndex(row => row.id === id);
      if (index < 0) throw new Error('Identidade desconhecida');
      list.splice(index,1);
    } else if (method === 'POST' && qa.goals) {
      goals.push({...body,id:'g-c',startDate:'2026-12-01',category:null,isCompleted:false});
    } else if (method === 'PUT' && !qa.goals) {
      const row = budgets.find(item => item.id === body.id);
      row.amount = body.amount;
      row.remaining = row.amount - row.spent;
      row.percentage = row.spent / row.amount * 100;
    } else throw new Error('Confirmação não prevista');
    return Response.json({success:true},{status:method === 'POST' ? 201 : 200});
  };
  const root = createRoot(document.getElementById('root'));
  qa.mount = (isGoals, readMode, calendar = false, showValues = true) => {
    qa.goals = isGoals;
    qa.calendar = calendar;
    useAppStore.getState().setShowValues(showValues);
    qa.readMode = readMode;
    qa.endpoint = isGoals ? '/api/budgets' : '/api/monthly-budgets';
    const {locale} = window.quietCell;
    root.render(
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
        <main id="fixture" className="min-h-screen bg-background p-3">
          {isGoals ? <BudgetGoalsWidget /> : <MonthlyBudgetTracker showValues={showValues} />}
        </main>
        <FinanceToaster />
      </AppIntlProvider>
    );
  };
`;

await runQuiet({ cases, entry, data:{failures}, run: async (page, {locale, lang, width, theme, data}, {scenario, ensure, control, money, focus}) => {
  const tr = (pt, es, en) => ({pt,es,en})[locale];
  const edit = tr('Editar','Editar','Edit');
  const remove = tr('Excluir','Eliminar','Delete');
  const more = tr('Mais ações de','Más acciones de','More actions for');
  const createGoal = tr('Nova Meta','Nueva Meta','New Goal');
  const createBudget = tr('Novo limite','Nuevo límite','New limit');
  const close = tr('Fechar formulário','Cerrar formulario','Close form');
  const cancel = tr('Cancelar','Cancelar','Cancel');
  const retry = tr('Tentar novamente','Intentar de nuevo','Try again');
  const check = tr('Conferir registro','Comprobar registro','Check record');
  const refresh = tr('Atualizar lista','Actualizar lista','Refresh list');
  const saved = tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.');
  const uncertain = tr('Não foi possível confirmar a gravação. Confira o registro antes de repetir.', 'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.', 'Could not confirm the operation. Check the record before trying again.');
  const rejected = tr('Não foi possível gravar. Confira os dados e tente novamente.', 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.', 'Could not save. Check the details and try again.');
  const checked = tr('Lista atualizada. Confira se a operação foi registrada antes de repetir.', 'Lista actualizada. Comprueba si la operación se registró antes de repetirla.', 'List updated. Check whether the operation was recorded before trying again.');
  const connection = tr('Erro de conexão','Error de conexión','Connection error');
  const total = tr('Orçamento total','Presupuesto total','Total budget');
  const category = tr('Categoria','Categoría','Category');
  const name = tr('Nome da meta *','Nombre de la meta *','Goal name *');
  const goalTarget = tr('Valor alvo (R$) *','Valor objetivo (R$) *','Target amount (R$) *');
  const limit = tr('Valor do Limite (R$)','Valor del Límite (R$)','Limit Amount (R$)');
  const budgetLoading = tr('Carregando orçamento…','Cargando presupuesto…','Loading budget…');
  const goalPath = '/api/budgets';
  const budgetPath = '/api/monthly-budgets';
  const [month,year] = await page.evaluate(() => [new Date().getMonth()+1,new Date().getFullYear()]);
  const budgetRead = ['GET',`${budgetPath}?month=${month}&year=${year}`];
  const goalReads = [['GET',goalPath],['GET','/api/categories']];
  const initial = goals => goals ? goalReads : [budgetRead,['GET','/api/categories']];
  const button = (label, scope = page) => scope.getByRole('button',{name:label,exact:true});
  const text = (label, scope = page) => scope.getByText(label,{exact:true});
  const field = (dialog,label) => dialog.getByLabel(label,{exact:true});
  const same = (actual,expected,label) => ensure(JSON.stringify(actual) === JSON.stringify(expected), `${label}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const calls = () => page.evaluate(() => window.qa.calls);
  const held = key => page.waitForFunction(label => Boolean(window.qa.pending[label]),key);
  const reply = (key,result) => page.evaluate(args => window.qa.reply(...args),[key,result]);
  const setRead = mode => page.evaluate(value => { window.qa.readMode = value; },mode);
  const toast = message => text(message,page.locator('[data-sonner-toast][data-type="error"]')).waitFor({state:'attached'});
  const fixture = page.locator('#fixture');
  const budgetTotal = () => fixture.locator('dl div').filter({has:text(total)}).locator('dd');
  const reflow = async locator => {
    await frame();
    const box = await locator.evaluate(node => {
      const {left,right} = node.getBoundingClientRect();
      return {left,right,viewport:innerWidth,page:document.documentElement.scrollWidth,content:node.scrollWidth,client:node.clientWidth};
    });
    ensure(box.viewport === width && box.page <= width && box.left >= -1 && box.right <= width + 1 && box.content <= box.client + 1, `overflow: ${JSON.stringify(box)}`);
  };
  const ready = async goals => {
    if (goals) {
      for (const id of ['A','B']) await control('button',`${more} Meta ${id}`);
      const current = tr('Atual','Actual','Current');
      const row = fixture.locator('li').filter({has:text('Meta A')});
      await money(row.locator('.quiet-metric').filter({has:text(current)}).locator('dd'),200);
    } else {
      for (const subject of ['Moradia','Transporte']) {
        const row = fixture.locator('li').filter({has:text(subject)});
        await control('button',`${edit}: ${subject}`,row);
        await control('button',`${remove}: ${subject}`,row);
      }
      await money(budgetTotal(),1500);
    }
    await reflow(fixture);
  };
  const start = async (goals, fail = false) => {
    await page.reload();
    await page.evaluate(args => window.qa.mount(...args), [goals,fail ? 'fail' : null]);
    if (fail) {
      const alert = fixture.getByRole('alert');
      await alert.waitFor();
      same(await alert.innerText(),goals ? tr('Não foi possível carregar as metas de orçamento.','No se pudieron cargar las metas de presupuesto.','Could not load budget goals.')
        : tr('Não foi possível carregar o orçamento.','No se pudo cargar el presupuesto.','Could not load budget.'),'Erro de consulta');
    } else await ready(goals);
    same(await calls(),initial(goals),'Consultas iniciais');
  };
  const finish = async (goals,expected) => {
    await reflow(fixture);
    const trace = await calls();
    same(trace,[...initial(goals),...expected],'Sequência de operações');
    same(await page.evaluate(() => [...window.qa.unexpected,...Object.keys(window.qa.pending)]),[],'Pendências');
    // A linha JSON agregada das 18 células precisa caber no pipe de saída.
    // Só projetar os métodos depois de comparar URLs, parâmetros e corpos completos.
    return trace.slice(initial(goals).length).map(([method]) => method).join('+');
  };
  const tabTo = async target => {
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate(node => node === document.activeElement)) {
        await focus(target);
        ensure(await target.evaluate(node => node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'
          && parseFloat(getComputedStyle(node).outlineWidth) > 0),'Tab sem indicador visível');
        return;
      }
    }
    throw new Error('Tab não alcançou o acionador');
  };
  const watch = async (dialog,creator = null) => {
    await dialog.evaluate((node,[loading,target]) => {
      window.qa.closed = null;
      node.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
        const active = document.activeElement;
        window.qa.closed = {
          detached:!node.isConnected, connected:active.isConnected, tag:active.localName,
          original:!target || (target.isConnected && target === active),
          name:(active.getAttribute('aria-label') ?? active.textContent).trim(),
          reading:!!window.qa.pending.read, loading:[...document.querySelectorAll('#budget [role=status]')].some(n => n.textContent === loading),
          categories:[...document.querySelectorAll('#budget li button[aria-label]')].map(n => n.textContent).filter(Boolean),
        };
      }),{once:true});
    },[budgetLoading,creator]);
  };
  const closed = async (dialog,expected,target) => {
    await dialog.waitFor({state:'detached'});
    await page.waitForFunction(() => window.qa.closed);
    await frame();
    const {name,...point} = await page.evaluate(() => window.qa.closed);
    ensure(point.detached && point.connected && point.original && name === expected, `Foco ao fechar: ${name} ≠ ${expected}; ${JSON.stringify(point)}`);
    await focus(target);
    return point;
  };
  const open = async (goals,editing,keyboard = false) => {
    const origin = goals ? editing ? `${more} Meta A` : createGoal : editing ? `${edit}: Moradia` : createBudget;
    const trigger = await control('button',origin);
    const handle = await trigger.elementHandle();
    if (keyboard) {
      await tabTo(trigger);
      await page.keyboard.press('Enter');
    } else await trigger.click();
    if (goals && editing) {
      const option = await control('menuitem',edit);
      await reflow(page.getByRole('menu'));
      if (keyboard) await option.press('Enter');
      else await option.click();
    }
    const title = goals ? editing ? tr('Editar Meta','Editar Meta','Edit Goal') : tr('Nova Meta de Orçamento','Nueva Meta de Presupuesto','New Budget Goal')
      : editing ? tr('Editar Orçamento','Editar Presupuesto','Edit Budget') : tr('Novo Orçamento','Nuevo Presupuesto','New Budget');
    const dialog = await control('dialog',title);
    await reflow(dialog);
    await control('button',close,dialog);
    ensure(await dialog.evaluate(node => node.contains(document.activeElement)), 'Foco inicial fora do diálogo');
    if (editing) same(await field(dialog,goals ? goalTarget : limit).inputValue(),'1000','Origem incorreta');
    return {dialog,origin,handle};
  };

  const deletePending = async dialog => {
    await held('write');
    const status = dialog.locator('p[role=status][aria-atomic=true]');
    await status.waitFor();
    await focus(status);
    same(await status.innerText(),tr('Registrando…','Guardando…','Saving…'),'Anúncio de DELETE');
    ensure(await button(remove,dialog).isDisabled() && await button(cancel,dialog).isDisabled(),'DELETE sem trava');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await frame();
    await focus(status);
    return status.evaluate(node => node.localName);
  };
  await scenario('testemunha do tema e viewport', async () => {
    await start(true);
    const witness = await fixture.evaluate(node => ({width:innerWidth,theme:document.documentElement.className,
      background:getComputedStyle(node).backgroundColor,body:getComputedStyle(document.body).backgroundColor}));
    ensure(witness.width === width && witness.theme === theme && witness.background === witness.body,JSON.stringify(witness));
    await finish(true,[]);
    return {width:witness.width,theme:witness.theme};
  });

  for (const goals of [true,false]) {
    const domain = goals ? 'metas' : 'orcamento';
    await scenario(`${domain}/Tab-Enter-Escape-Cancelar`, async () => {
      await start(goals);
      const returns = [];
      for (const editing of [false,true]) {
        for (const way of ['Escape','Cancelar']) {
          const {dialog,origin,handle} = await open(goals,editing,true);
          await watch(dialog);
          if (way === 'Escape') await page.keyboard.press('Escape');
          else await button(cancel,dialog).click();
          returns.push((await closed(dialog,origin,handle)).tag);
        }
      }
      return {returns,trace:await finish(goals,[])};
    });
    await scenario(`${domain}/retry-teclado`, async () => {
      await start(goals,true);
      await tabTo(await control('button',retry));
      await page.keyboard.press('Enter');
      await ready(goals);
      return {trace:await finish(goals,initial(goals))};
    });
  }

  const draft = dialog => dialog.evaluate(node => [...node.querySelectorAll('input,textarea,[role=combobox]')]
    .map(field => field.getAttribute('role') === 'combobox' ? field.innerText : field.value));
  const prepare = async (goals,method) => {
    const editing = method === 'PUT';
    const opened = await open(goals,editing);
    const {dialog} = opened;
    const action = goals ? editing ? tr('Salvar Alterações','Guardar Cambios','Save Changes') : tr('Criar Meta','Crear Meta','Create Goal')
      : editing ? tr('Atualizar','Actualizar','Update') : tr('Criar','Crear','Create');
    if (goals) {
      await field(dialog,name).fill('Rascunho Meta QA');
      await field(dialog,goalTarget).fill('2500');
    } else {
      if (!editing) {
        await field(dialog,category).click();
        await (await control('option','Moradia')).click();
      }
      same(await field(dialog,category).innerText(),'Moradia','Categoria errada');
      await field(dialog,limit).fill('777');
      const preview = await dialog.locator('p[aria-live=polite]').innerText();
      ensure(preview.includes(new Intl.NumberFormat(lang,{style:'currency',currency:'BRL'}).format(777)),`Prévia divergente: ${preview}`);
    }
    const body = goals ? editing ? {id:'g-a',name:'Rascunho Meta QA',targetAmount:2500}
      : {name:'Rascunho Meta QA',description:'',targetAmount:2500,currentAmount:0,categoryId:null,endDate:null}
      : editing ? {id:'mb-a',amount:777} : {categoryId:'cat-1',amount:777,month,year};
    const operation = [method,goals ? goalPath : budgetPath,body];
    const before = await draft(dialog);
    await button(action,dialog).click();
    await held('write');
    const status = dialog.locator('p[role=status][aria-atomic=true]');
    await focus(status);
    same(await status.innerText(),tr('Registrando…','Guardando…','Saving…'),'Pendência');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await frame();
    await focus(status);
    same(await calls(),[...initial(goals),operation],'Escrita pendente');
    return {...opened,action,operation,before};
  };

  for (const goals of [true,false]) {
    for (const method of ['POST','PUT']) {
      for (const mode of data.failures) {
        await scenario(`${goals ? 'metas' : 'orcamento'}/gravacao/${method}/${mode}`, async () => {
          await start(goals);
          const {dialog,origin,handle,action,operation,before} = await prepare(goals,method);
          await reply('write',mode);
          const refused = mode === '422';
          const fallback = method === 'POST' ? tr('Erro ao criar','Error al crear','Error creating') : tr('Erro ao atualizar','Error al actualizar','Error updating');
          await toast(goals ? refused ? 'Falha HTTP sintética' : connection
            : mode === 'transport' ? connection : mode === 'invalid-json' ? fallback : 'Falha HTTP sintética');
          await text(refused ? rejected : uncertain,dialog).waitFor();
          await reflow(dialog);
          ensure(await dialog.isVisible(),'Editor fechado na falha');
          same(await draft(dialog),before,'Rascunho incompleto');
          same(await field(dialog,goals ? goalTarget : limit).inputValue(),goals ? '2500' : '777','Valor alterado');
          if (goals) same(await field(dialog,name).inputValue(),'Rascunho Meta QA','Nome perdido');
          same(await calls(),[...initial(goals),operation],'GET prematuro ou envio duplicado');
          const active = await dialog.evaluate(node => node.contains(document.activeElement) && document.activeElement.localName);
          ensure(active,'Foco saiu do editor');
          const expected = [operation];
          let point;
          if (refused) {
            await focus(dialog.getByRole('alert'));
            ensure(await button(action,dialog).isEnabled() && !await button(check,dialog).count(),'Correção indisponível');
            await field(dialog,goals ? goalTarget : limit).fill('888');
            same(await field(dialog,goals ? goalTarget : limit).inputValue(),'888','Campo bloqueado na recusa');
            await watch(dialog);
            await button(cancel,dialog).click();
            point = await closed(dialog,origin,handle);
          } else {
            const verify = await control('button',check,dialog);
            if (goals) {
              await focus(verify);
              same(await button(action,dialog).count(),0,'Envio ainda oferecido');
              ensure(await field(dialog,name).evaluate(node => !!node.closest('[inert]')),'Rascunho sem trava');
              await watch(dialog);
            } else {
              ensure(await button(action,dialog).isDisabled() && await field(dialog,limit).isDisabled(),'Limite sem trava');
            }
            await setRead('hold');
            await verify.click();
            await held('read');
            await focus(dialog.locator('p[role=status][aria-atomic=true]'));
            same(await draft(dialog),before,'Rascunho perdido durante conferência');
            await reply('read','ok');
            expected.push(...(goals ? goalReads : [budgetRead]));
            if (goals) {
              point = await closed(dialog,origin,handle);
              await text(checked,fixture).waitFor();
            } else {
              await text(checked,dialog).waitFor();
              same(await draft(dialog),before,'Conferência alterou limite');
              ensure(await button(action,dialog).isDisabled(),'Conferência liberou reenvio');
              await watch(dialog);
              await button(cancel,dialog).click();
              point = await closed(dialog,origin,handle);
            }
          }
          await ready(goals);
          const trace = await finish(goals,expected);
          const body = (await calls())[2][2];
          return {write:[trace,body.targetAmount ?? body.amount,`${active}>${point.tag}`]};
        });
      }
    }
  }

  for (const survivor of [false,true]) {
    await scenario(`metas/exclusao/${survivor ? 'foco-sobrevivente' : 'fallback'}`, async () => {
      await start(true);
      await button(`${more} Meta A`).click();
      await setRead('hold');
      await (await control('menuitem',remove)).click();
      await held('write');
      await page.getByRole('menu').waitFor({state:'detached'});
      const operation = ['DELETE',goalPath,{id:'g-a'}];
      same(await calls(),[...goalReads,operation],'DELETE pendente');
      await reply('write','ok');
      await held('read');
      await frame();
      const previous = await page.evaluate(() => document.activeElement.localName);
      await text('Meta A',fixture).waitFor();
      const target = survivor ? button(tr('Marcar como concluída','Marcar como completada','Mark as completed'),fixture.locator('li').filter({has:text('Meta B')})) : button(createGoal);
      const handle = await target.elementHandle();
      if (survivor) {
        await tabTo(target);
        await focus(handle);
      }
      await reply('read','ok');
      await button(`${more} Meta A`).waitFor({state:'detached'});
      await control('button',`${more} Meta B`);
      await text(saved,fixture).waitFor();
      await frame();
      await focus(handle);
      const names = await fixture.locator('li h3').allTextContents();
      same(names,['Meta B'],'Exclusão de meta incorreta');
      return {previous,names,after:await handle.evaluate(node => node.localName),trace:await finish(true,[operation,...goalReads])};
    });
  }

  const deleteBudget = async mode => {
      const invalid = mode === 'invalid-json';
      await start(false);
      const origin = `${remove}: Moradia`;
      const creator = await button(createBudget).elementHandle();
      const trigger = await button(origin).elementHandle();
      await trigger.click();
      const dialog = await control('alertdialog',tr('Excluir orçamento?','¿Eliminar presupuesto?','Delete budget?'));
      await reflow(dialog);
      ensure((await dialog.innerText()).includes('Moradia'),'Confirmação sem identidade');
      await focus(button(cancel,dialog));
      await watch(dialog,invalid ? null : creator);
      const operation = ['DELETE',`${budgetPath}?id=mb-a`];
      await button(remove,dialog).click();
      const pendingFocus = await deletePending(dialog);
      same(await calls(),[...initial(false),operation],'DELETE mensal pendente');
      if (invalid) {
        await reply('write','invalid-json');
        await toast(tr('Erro ao excluir','Error al eliminar','Error deleting'));
        await text(uncertain,dialog).waitFor();
        ensure(await button(remove,dialog).isDisabled(),'DELETE incerto liberado');
        same(await calls(),[...initial(false),operation],'Releitura automática na falha');
        await button(check,dialog).click();
        await text(checked,dialog).waitFor();
        ensure(await button(remove,dialog).isDisabled(),'Reenvio após conferência');
        await button(cancel,dialog).click();
        const point = await closed(dialog,origin,trigger);
        await ready(false);
        return {after:point.tag,pendingFocus,trace:await finish(false,[operation,budgetRead])};
      }
      if (mode === 'immediate') {
        await reply('write','ok');
        const point = await closed(dialog,createBudget,creator);
        await text(saved,fixture).waitFor();
        await control('button',`${edit}: Transporte`);
        await money(budgetTotal(),500);
        same(await button(origin).count(),0,'Moradia após GET imediato');
        await focus(creator);
        ensure(await creator.isEnabled(),'Criador travado após leitura imediata');
        await finish(false,[operation,budgetRead]);
        return point.tag;
      }
      await setRead('hold');
      await reply('write','ok');
      await held('read');
      const section = fixture.locator('#budget');
      const point = await closed(dialog,createBudget,creator);
      ensure(point.reading && !point.loading,'Releitura não preservou última consulta');
      same(point.categories,['Moradia','Transporte'],'Leitura anterior indisponível');
      await text(tr('Gravado. Atualizando a lista…','Guardado. Actualizando la lista…','Saved. Updating the list…'),section).waitFor();
      ensure(await button(origin).isDisabled(),'Ação disponível na atualização');
      ensure(await creator.evaluate(node => !node.disabled && node.getAttribute('aria-disabled') === 'true'),'Novo limite sem trava focável');
      for (const key of ['Enter','Space','click']) {
        if (key === 'click') {
          await creator.scrollIntoViewIfNeeded();
          const [x,y] = await creator.evaluate(node => {
            const r = node.getBoundingClientRect();
            const x = r.left + r.width/2, y = r.top + r.height/2;
            if (!node.contains(document.elementFromPoint(x,y))) throw new Error('Novo limite não atingível');
            return [x,y];
          });
          await page.mouse.click(x,y);
        } else await page.keyboard.press(key);
        await frame();
        await focus(creator);
        same(await page.getByRole('dialog').count(),0,`Criou limite via ${key}`);
        same(await calls(),[...initial(false),operation,budgetRead],`Tráfego via ${key}`);
      }
      await reply('read','ok');
      await text(saved,section).waitFor();
      await control('button',`${edit}: Transporte`);
      same(await button(origin).count(),0,'Moradia ainda presente');
      await money(budgetTotal(),500);
      await focus(creator);
      await focus(await control('button',createBudget));
      ensure(await creator.isEnabled(),'Criador travado após GET');
      return {pendingFocus,after:point.tag,remaining:await section.locator('li').count(),trace:await finish(false,[operation,budgetRead])};
  };
  await scenario('orcamento/exclusao/fechamento-e-releitura', async () => ({
    ...await deleteBudget('held'), immediate:await deleteBudget('immediate'),
  }));
  await scenario('orcamento/exclusao/invalid-json', () => deleteBudget('invalid-json'));

  for (const goals of [true,false]) {
    await scenario(`${goals ? 'metas' : 'orcamento'}/gravacao/confirmada-releitura`, async () => {
      await start(goals);
      const {dialog,operation,before} = await prepare(goals,goals ? 'POST' : 'PUT');
      await watch(dialog);
      await setRead('fail');
      await reply('write','ok');
      const readback = tr('Gravado. Não foi possível atualizar a lista.','Guardado. No se pudo actualizar la lista.','Saved. Could not update the list.');
      let point;
      if (goals) {
        await text(readback,dialog).waitFor();
        same(await draft(dialog),before,'GET frustrado perdeu rascunho');
        await focus(button(refresh,dialog));
        await page.keyboard.press('Escape');
        point = await closed(dialog,refresh,button(refresh,fixture));
      } else {
        point = await closed(dialog,tr('Orçamento mensal','Presupuesto mensual','Monthly budget'),fixture.locator('#budget'));
        await text(tr('Mostrando a última leitura.','Se muestra la última consulta.','Showing the last available data.'),fixture).waitFor();
        await money(budgetTotal(),1500);
      }
      await text(readback,fixture).waitFor();
      same(await button(check).count(),0,'Confirmação tratada como incerta');
      const reads = goals ? goalReads : [budgetRead];
      same(await calls(),[...initial(goals),operation,...reads],'Consulta frustrada');
      await setRead('hold');
      await (await control('button',refresh)).click();
      await held('read');
      await reply('read','ok');
      await text(saved,fixture).waitFor();
      if (goals) {
        await control('button',`${more} Rascunho Meta QA`);
        await focus(button(createGoal));
      } else {
        await money(budgetTotal(),1277);
        ensure(await button(`${edit}: Moradia`).isEnabled(),'Edição bloqueada após recuperação');
      }
      return {after:point.tag,records:await fixture.locator('li').count(),trace:await finish(goals,[operation,...reads,...reads])};
    });
  }

  await scenario('orcamento/exclusao/destino-mes-ano', async () => {
    // O mesmo tracker atravessa as viradas. Daqui em diante apenas o editor
    // escolhe um período anterior: não navegar de fevereiro de volta a janeiro.
    const january = tr('Janeiro','Enero','January');
    const february = tr('Fevereiro','Febrero','February');
    const monthLabel = tr('Mês','Mes','Month');
    const yearLabel = tr('Ano','Año','Year');
    const submit = tr('Criar','Crear','Create');
    const get = (m,y) => ['GET',`${budgetPath}?month=${m}&year=${y}`];
    const expected = [];
    const exactTraffic = async () => same(await calls(),expected,'Tráfego por período');
    const render = visible => page.evaluate(show => window.qa.mount(false,null,true,show),visible);
    const advance = async (m,y) => {
      await page.clock.setFixedTime(new Date(Date.UTC(y,m-1,15,15)));
      expected.push(get(m,y),['GET','/api/categories']);
      await render(true);
      await control('button',`${edit}: ${m === 2 ? 'Transporte' : `Moradia ${String(y).slice(-2)}`}`);
      await money(budgetTotal(),m === 2 ? 735 : 1000);
      await exactTraffic();
    };
    await page.reload();
    for (const y of [2025,2026]) {
      await advance(1,y);
      const id = `jan-${String(y).slice(-2)}`;
      const creator = await button(createBudget).elementHandle();
      await button(`${remove}: Moradia ${String(y).slice(-2)}`).click();
      const dialog = await control('alertdialog',tr('Excluir orçamento?','¿Eliminar presupuesto?','Delete budget?'));
      await watch(dialog,y === 2026 ? creator : null);
      await button(remove,dialog).click();
      await deletePending(dialog);
      expected.push(['DELETE',`${budgetPath}?id=${id}`]);
      await exactTraffic();
      if (y === 2025) {
        await reply('write','http-json');
        await text(uncertain,dialog).waitFor();
        await button(cancel,dialog).click();
        await dialog.waitFor({state:'detached'});
        await page.waitForFunction(() => window.qa.closed?.detached);
        await control('button',check,fixture);
      } else {
        await setRead('fail');
        await reply('write','ok');
        expected.push(get(1,y));
        await closed(dialog,createBudget,creator);
        await control('button',refresh,fixture);
        await money(budgetTotal(),1000);
      }
      await exactTraffic();
    }
    await advance(2,2026);
    const choose = async (trigger,value) => {
      await trigger.click();
      await (await control('option',value)).click();
      await page.getByRole('listbox').waitFor({state:'detached'});
      await frame();
      same(await trigger.innerText(),value,'Seleção não aplicada');
      await focus(trigger);
      await exactTraffic();
    };
    const begin = async value => {
      const {dialog,handle} = await open(false,false);
      const m = field(dialog,monthLabel), y = field(dialog,yearLabel), input = field(dialog,limit);
      same([await m.innerText(),await y.innerText(),await input.inputValue()],[february,'2026',''],'Nova abertura de fevereiro');
      await choose(field(dialog,category),'Moradia');
      await input.fill(value);
      const create = button(submit,dialog);
      ensure(await create.isEnabled(),'Cadastro de fevereiro indevidamente bloqueado');
      return {dialog,handle,m,y,input,create,notice:dialog.locator('p[id$="-destination-deletion"][role="status"]')};
    };
    const messages = {
      readback:tr('A exclusão de Janeiro de 2026 foi confirmada, mas não foi possível atualizar a lista.', 'La eliminación de Enero de 2026 se confirmó, pero no se pudo actualizar la lista.', 'The deletion for January 2026 was confirmed, but the list could not be refreshed.'),
      refreshing:tr('Atualizando a lista de Janeiro de 2026 após a exclusão.', 'Actualizando la lista de Enero de 2026 tras la eliminación.', 'Refreshing the list for January 2026 after the deletion.'),
      uncertain:tr('A exclusão de Janeiro de 2025 ainda não foi confirmada.', 'La eliminación de Enero de 2025 aún no se ha confirmado.', 'The deletion for January 2025 has not been confirmed.'),
      checking:tr('Conferindo a exclusão de Janeiro de 2025…', 'Comprobando la eliminación de Enero de 2025…', 'Checking the deletion for January 2025…'),
    };
    const editor = await begin('123');
    const {dialog,handle,m,y,input,create,notice} = editor;
    const verify = async status => {
      await notice.waitFor();
      same(await notice.innerText(),messages[status],'Motivo da trava');
      ensure(await create.isDisabled() && await m.isEnabled() && await y.isEnabled() && await button(cancel,dialog).isEnabled(),'Trava de destino incorreta');
      same(await input.inputValue(),'123','Valor perdido na troca');
      same(await field(dialog,category).innerText(),'Moradia','Categoria perdida na troca');
      same(await button(refresh,dialog).count(),Number(status === 'readback'),'Ação de atualização');
      same(await button(check,dialog).count(),Number(status === 'uncertain'),'Ação de conferência');
      await reflow(dialog);
      await exactTraffic();
    };
    const recover = async year => {
      await setRead('hold');
      await button(year === 2026 ? refresh : check,dialog).click();
      await held('read');
      expected.push(get(1,year));
      await verify(year === 2026 ? 'refreshing' : 'checking');
      await focus(m);
    };
    const rejectRead = async year => {
      await input.press('Enter');
      await exactTraffic();
      await recover(year);
      await reply('read','fail');
      await button(year === 2026 ? refresh : check,dialog).waitFor();
      await verify(year === 2026 ? 'readback' : 'uncertain');
      await focus(m);
    };
    await choose(m,january);
    await verify('readback');
    await rejectRead(2026);
    await recover(2026);
    await choose(y,'2025');
    await verify('uncertain');
    const selectedYear = await y.elementHandle();
    await reply('read','ok');
    await frame();
    await verify('uncertain');
    await focus(selectedYear);
    await choose(y,'2026');
    same(await notice.count(),0,'Janeiro de 2026 deveria estar liberado');
    ensure(await create.isEnabled(),'GET válido não liberou o destino');
    await choose(y,'2025');
    await verify('uncertain');
    await rejectRead(2025);
    await recover(2025);
    await watch(dialog,handle);
    await button(cancel,dialog).click();
    await closed(dialog,createBudget,handle);
    await exactTraffic();
    const next = await begin('321');
    const selectedInput = await next.input.elementHandle();
    await focus(selectedInput);
    await reply('read','ok');
    await frame();
    await focus(selectedInput);
    same([await next.m.innerText(),await next.y.innerText(),await next.input.inputValue()],[february,'2026','321'],'Resposta antiga alterou nova abertura');
    await choose(next.m,january);
    await choose(next.y,'2025');
    ensure(await next.create.isEnabled() && !await next.notice.count(),'Conferência não liberou janeiro de 2025');
    await watch(next.dialog,next.handle);
    await button(cancel,next.dialog).click();
    await closed(next.dialog,createBudget,next.handle);
    await money(budgetTotal(),735);
    await control('button',`${edit}: Transporte`);
    await render(false);
    await frame();
    ensure(!/735|321|123|Moradia/.test(await fixture.innerText()),'Vazamento sob máscara');
    await render(true);
    await money(budgetTotal(),735);
    const civil = await page.evaluate(() => [new Date().getFullYear(),new Date().getMonth()+1]);
    same(civil,[2026,2],'Período civil mudou');
    await exactTraffic();
    same(await page.evaluate(() => Object.keys(window.qa.pending)),[],'Pendências por período');
    const trace = await calls();
    return {civil,reads:trace.filter(row => row[0] === 'GET').length,mutations:trace.filter(row => row[0] !== 'GET').length};
  });
} });
