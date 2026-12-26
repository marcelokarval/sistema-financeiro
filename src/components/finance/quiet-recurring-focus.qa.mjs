// Controle PT (70ed5962 → 938d867) executado separadamente por quiet-qa.py control.
import { runQuiet } from './quiet-qa-support.mjs';

const cases = [
  'testemunha do tema e viewport',
  'recorrencias/foco-inicial-escape-cancelar',
  'recorrencias/gravacao/falhas-preservam-rascunho',
  'recorrencias/gravacao/A-tardia-nao-fecha-B',
  'recorrencias/exclusao/falhas',
  'recorrencias/exclusao/early',
  'recorrencias/exclusao/late',
  'recorrencias/gravacao/primeira-criacao-e-releitura',
  'recorrencias/incerteza/cancelar-antes-de-conferir',
  'recorrencias/exclusao/recuperacao-na-ferramenta',
];

const entry = `
  import { createRoot } from 'react-dom/client';
  import { FinanceToaster } from './finance-toaster';
  import { AppIntlProvider } from '@/i18n/provider';
  import { getMessagesForLocale } from '@/i18n/messages';
  import { RecurringTransactionsWidget, createRecurringOperations } from './recurring-transactions';
  import { QuietTools } from './quiet-tools';
  import { useAppStore } from '@/lib/store';

  const category = {id:'cat-1', name:'Serviços', type:'EXPENSE', color:'#888', icon:'Tag'};
  const account = {id:'acc-1', name:'Conta A', color:'#888', icon:'Wallet'};
  const lookups = {
    '/api/categories': [category], '/api/accounts': [account],
    '/api/cards': [{id:'card-1', name:'Cartão A', color:'#888', lastFourDigits:'1234'}],
  };
  const entries = [
    {id:'a', description:'Assinatura A', amount:50, type:'EXPENSE', frequency:'MONTHLY',
      nextDate:'2026-12-01T00:00:00.000Z', isActive:true, categoryId:'cat-1', accountId:'acc-1',
      cardId:null, category, account, card:null},
    {id:'b', description:'Receita B', amount:200, type:'INCOME', frequency:'MONTHLY',
      nextDate:'2026-12-05T00:00:00.000Z', isActive:true, categoryId:null, accountId:null,
      cardId:null, category:null, account:null, card:null},
  ];
  const qa = window.qa = {calls:[], unexpected:[], pending:{}, reads:[], rows:entries};
  function hold(label) {
    if (qa.pending[label]) throw new Error('Duplicidade: ' + label);
    return new Promise(resolve => { qa.pending[label] = resolve; });
  }
  qa.reply = (label, outcome) => {
    const resolve = qa.pending[label];
    delete qa.pending[label];
    resolve(outcome);
  };
  window.fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body && JSON.parse(init.body);
    qa.calls.push([method,url,...(body ? [body] : [])]);
    if (method === 'GET' && lookups[url]) return Response.json(lookups[url]);
    if (url !== '/api/recurring' || !['GET','PUT','POST','DELETE'].includes(method)) {
      qa.unexpected.push(method+' '+url);
      throw new Error('Chamada inesperada');
    }
    if (method === 'GET') {
      const label = qa.reads.shift();
      const result = label ? await hold(label) : 'ok';
      if (result === 'fail') return new Response(null,{status:503});
      return Response.json(result === 'old' ? entries : qa.rows);
    }
    const result = await hold('write');
    if (result === 'transport') throw new Error('Rejeição sintética');
    if (result !== 200 && result !== 201) return Response.json({error:'Falha sintética'},{status:result});
    if (method === 'DELETE') qa.rows = qa.rows.filter(row => row.id !== body.id);
    if (method === 'PUT') qa.rows = qa.rows.map(row => row.id === body.id ? {...row,...body} : row);
    if (method === 'POST') qa.rows = [...qa.rows, {...body,id:'c',isActive:true,category:null,account:null,card:null}];
    return Response.json({success:true},{status:result});
  };
  const root = createRoot(document.getElementById('root'));
  const {locale} = window.quietCell;
  const operations = createRecurringOperations();
  let version = 0;
  qa.mount = (empty = false, tool = false) => {
    if (empty) qa.rows = [];
    if (tool) useAppStore.getState().navigateTo({view:'dashboard',tool:'recurring'});
    root.render(<AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
      <main id="fixture" className="min-h-screen bg-background p-3">
        {tool ? <QuietTools /> : <RecurringTransactionsWidget refreshCounter={++version} operations={operations} />}
      </main>
      <FinanceToaster />
    </AppIntlProvider>);
  };
`;

await runQuiet({ cases, entry, run: async (page, {locale, width, theme}, {scenario, control, focus, money, ensure}) => {
  const tr = (pt, es, en) => ({pt, es, en})[locale];
  const create = tr('Nova transação recorrente', 'Nueva transacción recurrente', 'New recurring transaction');
  const edit = tr('Editar', 'Editar', 'Edit');
  const remove = tr('Excluir', 'Eliminar', 'Delete');
  const cancel = tr('Cancelar', 'Cancelar', 'Cancel');
  const close = tr('Fechar', 'Cerrar', 'Close');
  const save = tr('Salvar', 'Guardar', 'Save');
  const add = tr('Criar', 'Crear', 'Create');
  const title = {
    create: tr('Nova Transação Recorrente', 'Nueva Transacción Recurrente', 'New Recurring Transaction'),
    edit: tr('Editar Transação Recorrente', 'Editar Transacción Recurrente', 'Edit Recurring Transaction'),
    delete: tr('Excluir Transação Recorrente', 'Eliminar Transacción Recurrente', 'Delete Recurring Transaction'),
  };
  const check = tr('Conferir registro', 'Comprobar registro', 'Check record');
  const refresh = tr('Atualizar lista', 'Actualizar lista', 'Refresh list');
  const pending = tr('Registrando…', 'Guardando…', 'Saving…');
  const loading = tr('Carregando recorrências…', 'Cargando recurrencias…', 'Loading recurring transactions…');
  const rejected = tr('Não foi possível gravar. Confira os dados e tente novamente.', 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.', 'Could not save. Check the details and try again.');
  const uncertain = tr('Não foi possível confirmar a gravação. Confira o registro antes de repetir.', 'No se pudo confirmar la operación. Comprueba el registro antes de repetirla.', 'Could not confirm the operation. Check the record before trying again.');
  const checked = tr('Lista atualizada. Confira se a operação foi registrada antes de repetir.', 'Lista actualizada. Comprueba si la operación se registró antes de repetirla.', 'List updated. Check whether the operation was recorded before trying again.');
  const saved = tr('Gravado. Lista atualizada.', 'Guardado. Lista actualizada.', 'Saved. List updated.');
  const valid = locale === 'en' ? '77.50' : '77,50';
  const invalid = locale === 'en' ? '77,50' : '77.50';
  const button = (name, scope = page) => scope.getByRole('button', {name, exact:true});
  const text = (name, scope = page) => scope.getByText(name, {exact:true});
  const field = (dialog, name) => dialog.getByLabel(name, {exact:true});
  const description = dialog => field(dialog, tr('Descrição', 'Descripción', 'Description'));
  const amount = dialog => field(dialog, tr('Valor (R$)', 'Valor (R$)', 'Amount (BRL)'));
  const nextDate = dialog => field(dialog, tr('Próxima Data', 'Próxima Fecha', 'Next Date'));
  const record = dialog => dialog.locator('[data-slot="alert-dialog-description"] strong');
  const same = (actual, expected, label) => ensure(JSON.stringify(actual) === JSON.stringify(expected), `${label}: ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const calls = () => page.evaluate(() => window.qa.calls);
  const read = ['GET','/api/recurring'];
  const initial = [read, ['GET','/api/categories'], ['GET','/api/accounts'], ['GET','/api/cards']];
  const holdReads = (...labels) => page.evaluate(queue => window.qa.reads.push(...queue), labels);
  const held = label => page.waitForFunction(key => Boolean(window.qa.pending[key]), label);
  const reply = (label, result) => page.evaluate(args => window.qa.reply(...args), [label,result]);
  const toast = (type, message) => text(message, page.locator(`[data-sonner-toast][data-type="${type}"]`)).waitFor({state:'attached'});
  const reflow = async locator => {
    await frame();
    const box = await locator.evaluate(node => {
      const {left,right} = node.getBoundingClientRect();
      return {left,right,viewport:innerWidth,page:document.documentElement.scrollWidth,content:node.scrollWidth,client:node.clientWidth};
    });
    ensure(box.viewport === width && box.page <= width && box.left >= -1 && box.right <= width + 1 && box.content <= box.client + 1, `overflow: ${JSON.stringify(box)}`);
  };
  const rows = () => page.locator('[data-quiet-focus]').evaluateAll(nodes => nodes.map(node => node.dataset.quietFocus));
  const panel = page.locator('[data-testid="quiet-recurring"]');
  const listReady = async () => {
    await control('button', `${edit} Assinatura A`, panel.locator('[data-quiet-focus="recurring-a"]'));
    await control('button', `${edit} Receita B`, panel.locator('[data-quiet-focus="recurring-b"]'));
    same(await rows(), ['recurring-a','recurring-b'], 'IDs da lista');
  };
  const start = async (empty = false, tool = false) => {
    await page.reload();
    await page.evaluate(args => window.qa.mount(...args), [empty,tool]);
    await control('button', create);
    if (!empty) await listReady();
    await reflow(panel);
    same(await calls(), initial, 'Leitura inicial');
  };
  const finish = async expected => {
    await frame();
    const trace = await calls();
    same(trace, [...initial,...expected], 'Sequência de operações');
    same(await page.evaluate(() => [...window.qa.unexpected,...Object.keys(window.qa.pending),...window.qa.reads]), [], 'Pendências');
    return trace.slice(initial.length);
  };
  const watch = async (dialog, target) => {
    const handle = target?.elementHandle ? await target.elementHandle() : target;
    await dialog.evaluate((node, origin) => {
      window.qa.closed = null;
      node.addEventListener('focusScope.autoFocusOnUnmount', () => queueMicrotask(() => {
        const panel = document.querySelector('[data-testid="quiet-recurring"]');
        window.qa.closed = {
          detached: !node.isConnected, returned: origin.isConnected && document.activeElement === origin,
          tag: document.activeElement.localName, reading: Boolean(window.qa.pending.read),
          loading: !!panel.querySelector('p[role=status]'),
          ids: [...document.querySelectorAll('[data-quiet-focus]')].map(row => row.dataset.quietFocus),
        };
      }), {once:true});
    }, handle);
    if (handle !== target) await handle.dispose();
  };
  const closed = async (dialog, target) => {
    await dialog.waitFor({state:'detached'});
    await page.waitForFunction(() => window.qa.closed);
    await frame();
    const point = await page.evaluate(() => window.qa.closed);
    ensure(point.detached && point.returned, `Retorno no fechamento: ${JSON.stringify(point)}`);
    await focus(target);
    return point;
  };
  const open = async (flow, name, keyboard = false) => {
    const trigger = await control('button', name);
    const origin = await trigger.elementHandle();
    if (keyboard) {
      await trigger.focus();
      await focus(trigger);
      await page.keyboard.press('Enter');
    } else await trigger.click();
    const dialog = await control(flow === 'delete' ? 'alertdialog' : 'dialog', title[flow]);
    await reflow(dialog);
    const initialFocus = button(flow === 'delete' ? cancel : close, dialog);
    await focus(initialFocus);
    if (flow === 'delete') ensure((await record(dialog).innerText()).startsWith('Assinatura A · '), 'Exclusão sem identidade de A');
    if (flow === 'edit') {
      same(await description(dialog).inputValue(), name.slice(edit.length + 1), 'Origem da edição');
      ensure(await button(save, dialog).isDisabled(), 'Edição sem alterações liberada');
    }
    return {trigger:origin,dialog,initialFocus:await initialFocus.evaluate(node => node.localName)};
  };
  const pendingWrite = async (dialog, action, expected) => {
    await button(action, dialog).click();
    await held('write');
    const status = dialog.locator('p[role="status"]').filter({hasText:pending});
    await status.waitFor();
    same(await status.innerText(), pending, 'Pendência');
    await focus(status);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await frame();
    ensure(await dialog.isVisible(), 'Escape encerrou envio em andamento');
    await focus(status);
    same((await calls()).slice(initial.length), [expected], 'Escrita única pendente');
  };

  await scenario('testemunha do tema e viewport', async () => {
    await start();
    const fixture = page.locator('#fixture');
    await reflow(fixture);
    const witness = await fixture.evaluate(node => ({width:innerWidth,theme:document.documentElement.className,
      background:getComputedStyle(node).backgroundColor,body:getComputedStyle(document.body).backgroundColor}));
    ensure(witness.width === width && witness.theme === theme && witness.background === witness.body, JSON.stringify(witness));
    const expenses = tr('Despesas ativas','Gastos activos','Active expenses');
    await money(panel.locator('.quiet-metric').filter({has:text(expenses)}).locator('dd'), 50);
    return {...witness, ids:await rows(), calls:await finish([])};
  });

  await scenario('recorrencias/foco-inicial-escape-cancelar', async () => {
    await start();
    const actions = [];
    for (const [flow,name,ways] of [
      ['create',create,['Escape',cancel,close]], ['edit',`${edit} Assinatura A`,['Escape',cancel]],
      ['delete',`${remove} Assinatura A`,['Escape',cancel]],
    ]) {
      for (const how of ways) {
        const {dialog,trigger,initialFocus} = await open(flow,name,true);
        await watch(dialog,trigger);
        if (how === 'Escape') await page.keyboard.press(how);
        else await button(how,dialog).click();
        const point = await closed(dialog,trigger);
        actions.push([flow,how === close ? 'X' : how === cancel ? 'cancel' : 'Escape',initialFocus,point.tag]);
      }
    }
    return {actions,trace:await finish([])};
  });

  const draft = async dialog => dialog.evaluate(node => [...node.querySelectorAll('input, [role=combobox]')]
    .map(field => field.tagName === 'INPUT' ? field.value : field.innerText));
  const failure = async (flow, result, cancelFirst = false) => {
    await start();
    const deleting = flow === 'delete';
    const creating = flow === 'create';
    const {dialog,trigger} = await open(flow, creating ? create : `${deleting ? remove : edit} Assinatura A`);
    const action = deleting ? remove : creating ? add : save;
    const method = deleting ? 'DELETE' : creating ? 'POST' : 'PUT';
    const body = deleting ? {id:'a'} : creating ? {
      description:'Rascunho preservado', amount:77.5, type:'EXPENSE', frequency:'MONTHLY',
      nextDate:'2027-02-12', categoryId:null, accountId:null, cardId:null,
    } : {id:'a',description:'Rascunho preservado',amount:77.5};
    const operation = [method,'/api/recurring',body];
    let before;
    if (deleting) before = await record(dialog).innerText();
    else {
      await description(dialog).fill(body.description);
      if (creating) await nextDate(dialog).fill(body.nextDate);
      await amount(dialog).fill(invalid);
      await button(action,dialog).click();
      const validation = tr('Informe descrição, valor positivo e próxima data.', 'Indica la descripción, un importe positivo y la próxima fecha.', 'Enter a description, a positive amount and the next date.');
      await text(validation, dialog).waitFor();
      same(await amount(dialog).getAttribute('aria-invalid'),'true','Separador inválido');
      same(await amount(dialog).inputValue(),invalid,'Entrada inválida alterada');
      same(await calls(),initial,'Envio com separador incorreto');
      await amount(dialog).fill(valid);
      await money(dialog.locator('.quiet-amount'),77.5);
      before = await draft(dialog);
    }
    await pendingWrite(dialog,action,operation);
    await reply('write', result);
    const refused = result === 422;
    await toast('error',refused ? rejected : uncertain);
    await text(refused ? rejected : uncertain,dialog).waitFor();
    await reflow(dialog);
    same(await calls(),[...initial,operation],'GET prematuro');
    const preserved = async () => {
      ensure(await dialog.isVisible(),'Falha fechou editor');
      same(deleting ? await record(dialog).innerText() : await draft(dialog), before, 'Rascunho sobrescrito');
      if (!deleting) {
        same(await amount(dialog).inputValue(),valid,'Decimal alterado');
        same(await description(dialog).inputValue(),body.description,'Descrição perdida');
      }
    };
    await preserved();
    const verifyLock = async () => {
      if (deleting) same(await button(action,dialog).count(),0,'DELETE ainda oferecido');
      else ensure(await button(action,dialog).isDisabled(),'Envio inconclusivo liberado');
    };
    const expected = [operation];
    const active = await dialog.evaluate(node => node.contains(document.activeElement) && document.activeElement.localName);
    ensure(active,'Foco fora do portal em erro');
    if (cancelFirst) {
      await verifyLock();
      const recovery = panel.locator('..').locator('.quiet-feedback button');
      await watch(dialog,recovery);
      await button(cancel,dialog).click();
      const point = await closed(dialog,recovery);
      const verify = await control('button',check);
      await focus(verify);
      ensure(await verify.isEnabled() && point.tag === 'button','Conferência não utilizável');
      for (const name of [create,`${edit} Assinatura A`,`${remove} Assinatura A`,`${edit} Receita B`]) {
        ensure(await button(name,panel).isDisabled(),`Ação liberada sem conferir: ${name}`);
      }
      same(await calls(),[...initial,operation],'Cancelar antes da conferência consultou ou reenviou');
      await holdReads('read');
      await page.keyboard.press('Enter');
      await held('read');
      await text(loading,panel).waitFor();
      same(await calls(),[...initial,operation,read],'Conferência não foi GET único');
      await reply('read','ok');
      await text(checked).waitFor();
      await listReady();
      ensure(await button(create,panel).isEnabled() && await button(`${edit} Assinatura A`,panel).isEnabled(),'Lista ainda bloqueada após conferir');
      const trace = await finish([operation,read]);
      return [trace[0][0],result,point.tag,trace[1][0]];
    }
    if (refused) {
      await focus(dialog.getByRole('alert'));
      ensure(await button(action,dialog).isEnabled() && !await button(check,dialog).count(),'Recusa bloqueou correção');
      if (!deleting) {
        await description(dialog).fill('Correção do rascunho');
        same(await description(dialog).inputValue(),'Correção do rascunho','Recusa impediu correção');
      }
    } else {
      await verifyLock();
      await holdReads('read');
      await button(check,dialog).click();
      await held('read');
      await text(loading,panel).waitFor();
      await focus(dialog.locator('p[role=status][aria-atomic=true]'));
      await reply('read','ok');
      await text(checked,dialog).waitFor();
      await preserved();
      await verifyLock();
      expected.push(read);
    }
    // Após a releitura a lista é remontada: a origem antiga desconectou.
    const target = refused ? trigger : panel.locator('[data-recurring-create]');
    await watch(dialog, target);
    await button(cancel,dialog).click();
    const point = await closed(dialog,target);
    if (!refused) {
      ensure(!await trigger.evaluate(node => node.isConnected),'A consulta não remontou a origem');
      await focus(await control('button',create,panel));
    }
    await listReady();
    const trace = await finish(expected);
    return {result,f:`${active}>${point.tag}`,trace:trace.map(([method]) => method),v:trace[0][2].amount ?? trace[0][2].id};
  };
  await scenario('recorrencias/gravacao/falhas-preservam-rascunho', async () => {
    const points = [];
    for (const flow of ['create','edit']) {
      for (const result of [422,503,'transport',202]) points.push(await failure(flow,result));
    }
    return {points};
  });
  await scenario('recorrencias/incerteza/cancelar-antes-de-conferir', async () => {
    const points = [];
    for (const flow of ['create','edit','delete']) {
      for (const result of [503,'transport']) points.push(await failure(flow,result,true));
    }
    return {points};
  });

  await scenario('recorrencias/gravacao/A-tardia-nao-fecha-B', async () => {
    await start();
    const bAction = panel.locator(`[data-quiet-focus="recurring-b"] button[aria-label="${edit} Receita B"]`);
    ensure(await bAction.isEnabled(),'B já indisponível antes do PUT');
    const {dialog:a} = await open('edit',`${edit} Assinatura A`);
    await description(a).fill('Rascunho A');
    const draftA = await draft(a);
    const put = ['PUT','/api/recurring',{id:'a',description:'Rascunho A'}];
    await pendingWrite(a,save,put);
    same(await description(a).inputValue(),'Rascunho A','Escape perdeu A');
    same(await draft(a),draftA,'Mudança em A durante a escrita');
    ensure(await bAction.evaluate(node => node.isConnected && node.disabled),'B liberada antes de A');
    same(await page.getByRole('dialog').count(),1,'Outra abertura durante PUT');
    await holdReads('old','latest');
    const owner = panel.locator('..');
    await watch(a,owner);
    await reply('write',200);
    await held('old');
    await toast('success',tr('Transação recorrente atualizada!', '¡Transacción recurrente actualizada!', 'Recurring transaction updated!'));
    const closing = await closed(a,owner);
    await text(loading,panel).waitFor();
    // O shell atual impede Escape enquanto o PUT está pendente. Recarregar
    // substitui o GET de A, permitindo abrir B com a resposta antiga em voo.
    await page.evaluate(() => window.qa.mount());
    await held('latest');
    await reply('latest','ok');
    await text(saved).waitFor();
    await control('button',`${edit} Rascunho A`);
    const {dialog:b,trigger} = await open('edit',`${edit} Receita B`);
    const portalB = await b.elementHandle();
    const inputB = await description(b).elementHandle();
    same(await amount(b).inputValue(),'200','Valor de B');
    same(await nextDate(b).inputValue(),'2026-12-05','Data de B');
    await amount(b).fill(locale === 'en' ? '239.78' : '239,78');
    await money(b.locator('.quiet-amount'),239.78);
    await description(b).fill('Rascunho B');
    const before = await draft(b);
    const observeB = async () => {
      await frame();
      ensure(await b.isVisible(),'Resposta de A fechou B');
      same(await description(b).inputValue(),'Rascunho B','B perdeu descrição');
      same(await draft(b),before,'B perdeu rascunho');
      await focus(inputB);
      ensure(await portalB.evaluate(node => node.isConnected && node.contains(document.activeElement)),'Portal de B foi trocado');
      same(await trigger.evaluate(node => node.isConnected && node.closest('li').dataset.quietFocus),'recurring-b','Origem de B substituída');
      same(await rows(),['recurring-a','recurring-b'],'Lista de A/B alterada');
      await money(b.locator('.quiet-amount'),239.78);
      same(await panel.locator('[data-quiet-focus="recurring-a"] p').filter({hasText:/^Rascunho A$/}).count(),1,'Resposta obsoleta substituiu A');
      return {value:await description(b).inputValue(),ids:await rows(),held:await page.evaluate(() => !!window.qa.pending.old)};
    };
    const during = await observeB();
    ensure(during.held,'GET de A já liberado');
    await reply('old','old');
    const after = await observeB();
    await watch(b,trigger);
    await button(cancel,b).click();
    const returned = await closed(b,trigger);
    return {closing:closing.tag,during,after,returned:returned.tag,trace:(await finish([put,read,...initial])).map(([method]) => method)};
  });

  await scenario('recorrencias/exclusao/falhas', async () => {
    const points = [];
    for (const result of [422,503,'transport',202]) points.push(await failure('delete',result));
    return {points};
  });
  const checkLockedCreator = async target => {
    await focus(target);
    ensure(await target.evaluate(node => !node.disabled && node.getAttribute('aria-disabled') === 'true'),'Criador não focável ou sem trava');
    const before = await calls();
    for (const key of ['Enter','Space','click']) {
      if (key === 'click') {
        await target.scrollIntoViewIfNeeded();
        const [x,y] = await target.evaluate(node => {
          const r = node.getBoundingClientRect();
          const x = r.left + r.width/2, y = r.top + r.height/2;
          if (!node.contains(document.elementFromPoint(x,y))) throw new Error('Criador não atingível');
          return [x,y];
        });
        await page.mouse.click(x,y);
      } else await page.keyboard.press(key);
      await frame();
      await focus(target);
      same(await page.getByRole('dialog',{name:title.create,exact:true}).count(),0,`Abriu criação via ${key}`);
      same(await calls(),before,`Tráfego indevido via ${key}`);
    }
  };
  for (const order of ['early','late']) {
    await scenario(`recorrencias/exclusao/${order}`, async () => {
      await start();
      const target = await button(create,panel).elementHandle();
      const {dialog} = await open('delete',`${remove} Assinatura A`);
      const operation = ['DELETE','/api/recurring',{id:'a'}];
      await pendingWrite(dialog,remove,operation);
      const late = order === 'late';
      if (late) await holdReads('read');
      await watch(dialog,target);
      await reply('write',200);
      const point = await closed(dialog,target);
      same(point.reading,late,'Ordem da releitura');
      same(point.ids,point.loading ? [] : ['recurring-b'],'Lista ao fechar');
      same(point.tag,'button','Criador no fechamento');
      if (late) {
        await text(loading,panel).waitFor();
        same(point.ids,[],'Linhas velhas durante atualização');
        await checkLockedCreator(target);
        await reply('read','ok');
      }
      await control('button',`${edit} Receita B`);
      await text(saved).waitFor();
      await frame();
      same(await rows(),['recurring-b'],'Remoção por identidade');
      same(await button(`${edit} Assinatura A`).count(),0,'A sobreviveu');
      await focus(target);
      await focus(await control('button',create,panel));
      ensure(await target.isEnabled(),'Criador continuou travado após GET');
      return {returned:point.returned,tag:point.tag,reading:point.reading,ids:await rows(),trace:await finish([operation,read])};
    });
  }

  await scenario('recorrencias/exclusao/recuperacao-na-ferramenta', async () => {
    const targets = [];
    for (const changeFocus of [false,true]) {
      await start(false,true);
      const creator = await button(create,panel).elementHandle();
      const other = await button(tr('Fechar ferramenta','Cerrar herramienta','Close tool')).elementHandle();
      const {dialog} = await open('delete',`${remove} Assinatura A`);
      const operation = ['DELETE','/api/recurring',{id:'a'}];
      await pendingWrite(dialog,remove,operation);
      await holdReads('read','retry');
      await watch(dialog,creator);
      await reply('write',200);
      await held('read');
      const point = await closed(dialog,creator);
      ensure(point.reading && point.tag === 'button','Criador ausente no portal externo');
      if (changeFocus) {
        await page.keyboard.press('Shift+Tab');
        await focus(other);
      }
      await reply('read','fail');
      const retry = await control('button',refresh);
      await frame();
      ensure(!await creator.evaluate(node => node.isConnected),'Criador sobreviveu a GET frustrado');
      await focus(changeFocus ? other : retry);
      same(await button(create,panel).count(),0,'Recadastro sugerido em erro');
      same(await calls(),[...initial,operation,read],'Consulta de recuperação não solicitada');
      await retry.click();
      await held('retry');
      await reply('retry','ok');
      await text(saved).waitFor();
      await control('button',`${edit} Receita B`);
      same(await rows(),['recurring-b'],'Recuperação não removeu A');
      const trace = await finish([operation,read,read,...initial.slice(1)]);
      targets.push([point.tag,trace.length,await rows()]);
    }
    return {targets};
  });

  await scenario('recorrencias/gravacao/primeira-criacao-e-releitura', async () => {
    await start(true);
    const empty = tr('Nenhuma transação recorrente','Ninguna transacción recurrente','No recurring transactions');
    await text(empty,panel).waitFor();
    const {dialog} = await open('create',create);
    await description(dialog).fill('Academia');
    await amount(dialog).fill(valid);
    await nextDate(dialog).fill('2027-02-12');
    const post = ['POST','/api/recurring',{description:'Academia',amount:77.5,type:'EXPENSE',frequency:'MONTHLY',nextDate:'2027-02-12',categoryId:null,accountId:null,cardId:null}];
    await pendingWrite(dialog,add,post);
    await watch(dialog,panel.locator('..'));
    await holdReads('read','retry');
    await reply('write',201);
    await held('read');
    const point = await closed(dialog,panel.locator('..'));
    const noEmpty = async () => {
      same(await text(empty,panel).count(),0,'Vazio após criação');
      same(await panel.locator('dd,li').count(),0,'Saldos ou registros antigos');
      same(await button(create).count(),0,'Novo cadastro oferecido durante recuperação');
    };
    await text(loading,panel).waitFor();
    await noEmpty();
    await reply('read','fail');
    const retry = await control('button',refresh);
    await noEmpty();
    await text(tr('Gravado. Não foi possível atualizar a lista.', 'Guardado. No se pudo actualizar la lista.', 'Saved. Could not update the list.')).waitFor();
    same(await button(check).count(),0,'Confirmação tratada como incerta');
    await retry.click();
    await held('retry');
    await text(loading,panel).waitFor();
    await noEmpty();
    await reply('retry','ok');
    await text(saved).waitFor();
    await control('button',`${edit} Academia`);
    await money(panel.locator('.quiet-metric').filter({has:text(tr('Despesas ativas','Gastos activos','Active expenses'))}).locator('dd'),77.5);
    ensure(await button(create).isEnabled(),'Ação não liberada após GET');
    same(await rows(),['recurring-c'],'Primeira criação');
    return {returned:point.tag,ids:await rows(),trace:(await finish([post,read,read])).map(([method]) => method)};
  });
} });
