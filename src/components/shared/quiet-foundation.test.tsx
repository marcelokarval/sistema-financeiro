/// <reference types="bun-types" />
import { afterEach, describe, expect, test } from 'bun:test';
import { act, Children, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { AlertDialogContent, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { DialogContent, DialogFooter } from '@/components/ui/dialog';
import { currencyFmt, dateFmt } from '@/lib/helpers';
import { useAppStore } from '@/lib/store';
import { IntlTestWrapper, renderWithIntl } from '@/test-utils/intl';
import { FinanceConfirmationDialogShell, FinanceFormDialogShell } from './finance-dialog-shell';
import { FinanceMetric } from './finance-metric';
import { FinanceProgress } from './finance-progress';
import { FinanceRow } from './finance-row';
import { QueryPanel } from './query-panel';

afterEach(() => { useAppStore.setState(useAppStore.getInitialState(), true); });

// Radix não monta portais no servidor. Capturar os controles reais antes do portal
// também permite acionar callbacks sem substituir o dispatcher de React.
type Element = ReactElement<Record<string, any>>;
function elements(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap((child): Element[] =>
    isValidElement<Element['props']>(child) ? [child, ...elements(child.props.children)] : []);
}

function controls(render: () => ReactElement, locale = 'pt') {
  let tree: Element[] = [];
  function Probe() {
    const content = render();
    tree = elements(content);
    return content;
  }
  const html = renderWithIntl(<Probe />, locale);
  return { html, tree };
}

function outsidePointerEvent() {
  return new CustomEvent('dismissableLayer.pointerDownOutside', {
    cancelable: true,
    detail: { originalEvent: new Event('pointerdown', { cancelable: true }) },
  });
}

// Apenas o destino das escritas do ReactDOM. O reconciliador, o estado dos
// componentes, as inscrições na store e os portais são os reais do React.
function slotHost() {
  const doc = Object.assign(new EventTarget(), {
    nodeType: 9,
    createElement: (name: string): HostNode => new HostNode(name.toUpperCase()),
  });
  class HostNode extends EventTarget {
    nodeType = 1;
    ownerDocument = doc;
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    attributes = new Map<string, string>();
    children: HostNode[] = [];
    textContent = '';
    constructor(public tagName: string) { super(); }
    get nodeName() { return this.tagName; }
    setAttribute(name: string, value: string) { this.attributes.set(name, String(value)); }
    removeAttribute(name: string) { this.attributes.delete(name); }
    appendChild(child: HostNode) { this.children.push(child); }
    insertBefore(child: HostNode, next: HostNode) { this.children.splice(this.children.indexOf(next), 0, child); }
    removeChild(child: HostNode) {
      const index = this.children.indexOf(child);
      if (index < 0) throw new Error('Nó não encontrado');
      this.children.splice(index, 1);
    }
    descendants(): HostNode[] { return [this, ...this.children.flatMap(child => child.descendants())]; }
  }
  return { doc, container: doc.createElement('ul'), portal: doc.createElement('div') };
}

for (const slot of ['leading', 'actions', 'children'] as const) {
  test(`AC-HIDE: ${slot} não recicla estado privado no controle público nem no portal`, async () => {
    const { doc, container, portal } = slotHost();
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const originalAct = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
    const secret = 'Editar R$ 6.912,75';
    function Atalho({ initialLabel }: { initialLabel: string }) {
      const [label] = useState(initialLabel);
      return <>
        <button title={label} aria-label={label}>{label}</button>
        {createPortal(<span title={label} aria-label={label}>{label}</span>, portal as unknown as HTMLElement)}
      </>;
    }
    const stable = slot === 'children' ? 'actions' : 'children';
    const inspect = (expected: string) => {
      const read = (target: typeof container) => {
        const nodes = target.descendants().filter(node => node.attributes.has('aria-label'));
        return nodes.map(node => [node.textContent, node.attributes.get('title'), node.attributes.get('aria-label')]);
      };
      expect({ row: read(container), portal: read(portal) }).toEqual({
        row: [[expected, expected, expected]], portal: [[expected, expected, expected]],
      });
      if (expected === 'Editar') {
        for (const node of [...container.descendants(), ...portal.descendants()]) {
          expect([node.textContent, ...node.attributes.values()].join(' ')).not.toContain('6.912,75');
        }
      }
    };
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { document: doc, HTMLIFrameElement: class {} } });
    try {
      Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
      const root = createRoot(container as unknown as HTMLElement);
      try {
        await act(() => root.render(<IntlTestWrapper>
          <FinanceRow amount={6912.75} description="Mercado" showValues
            {...{ [slot]: <Atalho key="edit" initialLabel={secret} /> }}
            safeSlots={{ [slot]: <Atalho key="edit" initialLabel="Editar" />, [stable]: <button>Ajuda</button> }} />
        </IntlTestWrapper>));
        const row = container.children[0];
        const help = () => container.descendants().find(node => node.textContent === 'Ajuda');
        const publicButton = help();
        expect(publicButton).toBeDefined();
        expect(row.tagName).toBe('LI');
        inspect(secret);
        for (const visible of [false, true]) {
          await act(() => useAppStore.getState().setShowValues(visible));
          inspect(visible ? secret : 'Editar');
          expect(container.children[0]).toBe(row);
          expect(help()).toBe(publicButton);
        }
      } finally {
        await act(() => root.unmount());
      }
    } finally {
      if (originalAct) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', originalAct);
      else Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
      if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
      else Reflect.deleteProperty(globalThis, 'window');
    }
  });
}

describe('BR-QUIET · privacidade e apresentação', () => {
  test('AC-READBACK: mantém a última leitura identificada e oferece consulta sem reenviar', () => {
    const methods: string[] = [];
    const { html } = controls(() => QueryPanel({
      titleId: 'contas', title: 'Contas', status: 'readback',
      onRetry: () => { methods.push('GET'); }, children: <p>Conta anterior</p>,
    }));
    expect(html).toContain('Gravado');
    expect(html).toContain('última leitura');
    expect(html).toContain('Conta anterior');
    expect(html).toContain('Atualizar lista');
    expect(methods).toEqual([]);
  });

  test('AC-HIDE: a máscara global prevalece sobre a prop local e retira legenda, atributos e progresso', () => {
    useAppStore.getState().setShowValues(false);
    const html = renderWithIntl(<>
      <dl><FinanceMetric label="Saldo" value={<strong title="6912">6.912,75</strong>}
        showValues ariaLabel="Saldo 6912" caption={<em title="6912">6912</em>} /></dl>
      <ul><FinanceRow amount={6912.75} description="Mercado" metadata={<span>R$ 6912</span>}
        ariaLabel="Mercado 6912" safeSlots={{ actions: <button>Editar</button> }} /></ul>
      <FinanceProgress label="Orçamento" value={259.8} valueText="6912 utilizados" description="6912" />
    </>);
    expect(html).not.toMatch(/6\.?912|259|aria-valuenow|progressbar/);
    expect(html).toContain('••••••');
    expect(html).toContain('Mercado');
    expect(html).toContain('Editar');
  });

  test('AC-HIDE: JSX opaco em todos os slots é privado; só as alternativas seguras continuam disponíveis', () => {
    const row = <ul><FinanceRow amount={6912.75} showValues
      description={<span title="6912"><span aria-label="Mercado 6912">Mercado · R$ 6.912,75</span></span>}
      metadata={<span title="6912">nota privada</span>}
      leading={<span aria-label="6912">selo privado</span>}
      actions={<button title="6912">ação privada</button>}
      safeSlots={{ description: 'Mercado', metadata: '13/12/2026', leading: <span>Compra</span>,
        actions: <button aria-label="Editar Mercado">Editar</button>, children: <button>Mais</button> }}>
      <button aria-label="6912">atalho privado</button>
    </FinanceRow></ul>;
    useAppStore.getState().setShowValues(false);
    const hidden = renderWithIntl(row);
    expect(hidden).not.toMatch(/6\.?912|privad[oa]/);
    for (const label of ['Mercado', '13/12/2026', 'Compra', 'aria-label="Editar Mercado"', 'Mais']) {
      expect(hidden).toContain(label);
    }
    const opaque = renderWithIntl(<FinanceRow amount={6912} description={<strong title="6912">6912</strong>}
      actions={<button title="6912">Abrir 6912</button>} />);
    expect(opaque).not.toMatch(/6912|Abrir/);
    expect(opaque).toContain('Valores ocultos');
    useAppStore.getState().setShowValues(true);
    const visible = renderWithIntl(row);
    expect(visible).toContain('Mercado · R$ 6.912,75');
    expect(visible).toContain('aria-label="Mercado 6912"');
    expect(visible).toContain('ação privada');
    expect(visible).toContain('atalho privado');
    expect(visible).not.toContain('Editar Mercado');
  });

  for (const [locale, date, count, money, percent] of [
    ['pt', '13/12/2026', '12.345', 'R$\u00a06.912,75', '41,7%'],
    ['es', '13/12/2026', '12.345', '6912,75\u00a0BRL', '41,7%'],
    ['en', '12/13/2026', '12,345', 'R$6,912.75', '41.7%'],
  ]) {
    test(`AC-SHOW: distingue data, quantidade, percentual e BRL sob máscara em ${locale}`, () => {
      const operational = <dl>
        <FinanceMetric kind="date" label="Data" value={dateFmt('2026-12-13', locale)} />
        <FinanceMetric kind="count" label="Unidades" value={12345} />
        <FinanceMetric kind="percent" label="Uso" value={percent} />
        <FinanceMetric label="Indefinido" value={6912} />
      </dl>;
      const amount = <FinanceMetric kind="currency" label="Saldo" value={currencyFmt(6912.75, locale)} />;
      useAppStore.getState().setShowValues(false);
      const hidden = renderWithIntl(operational, locale);
      expect(hidden).not.toMatch(/R\$|BRL|6912|41[.,]7/);
      expect(hidden).toContain(date);
      expect(hidden).toContain(count);
      expect(hidden).toContain('•••%');
      expect(renderWithIntl(amount, locale)).toContain('R$ ••••••');
      expect(renderWithIntl(<FinanceMetric kind="date" label="Data" value={<span title="6912">6912</span>} />, locale)).not.toContain('6912');
      useAppStore.getState().setShowValues(true);
      const visible = renderWithIntl(operational, locale);
      for (const value of [date, count, percent]) expect(visible).toContain(value);
      expect(renderWithIntl(amount, locale)).toContain(money);
    });
  }

  test('AC-HIDE: omite montantes no rótulo e em máscaras inválidas, sem apagar a data da movimentação', () => {
    const html = renderWithIntl(<>
      <dl><FinanceMetric label="Limite de R$ 6.912,75" value={6912.75} maskedValue="6912" showValues={false} /></dl>
      <ul><FinanceRow description="Mercado · 6.912,75 BRL" metadata="13/12/2026 · R$ 6.912,75"
        amount={6912.75} showValues={false} maskedValue="6912" /></ul>
    </>);
    expect(html).not.toMatch(/6\.?912/);
    expect(html).toContain('13/12/2026');
    expect(html).toContain('Mercado');
  });

  test('AC-SHOW: limita só a barra de orçamento, com percentual localizado no texto e em aria', () => {
    for (const [locale, formatted] of [['pt', '259,8%'], ['es', '259,8%'], ['en', '259.8%']]) {
      const html = renderWithIntl(<FinanceProgress label="Orçamento" value={259.8} unit="%" />, locale);
      expect(html).toContain('aria-valuenow="100"');
      expect(html).toContain(`aria-valuetext="${formatted}"`);
      expect(html).toContain(`>${formatted}</span>`);
    }
  });

  test('AC-SHOW: zero no recorte permite limpar; base vazia não sugere retirar filtros', () => {
    const panel = (filtered: boolean) => renderWithIntl(
      <QueryPanel titleId="lista" title="Compras" status="empty" filtered={filtered}
        onClearFilters={() => {}} emptyMessage="Cadastre uma compra">Saldo anterior</QueryPanel>,
    );
    expect(panel(true)).toContain('Limpar filtros');
    expect(panel(true)).not.toMatch(/Cadastre uma compra|Saldo anterior/);
    expect(panel(false)).toContain('Cadastre uma compra');
    expect(panel(false)).not.toContain('Limpar filtros');
  });

  test('AC-WRITE: formulário em envio não permite fechar nem editar; total e ações fora do corpo', () => {
    let closed = false;
    const { tree } = controls(() => FinanceFormDialogShell({
      open: true, onOpenChange: (open) => { closed = !open; }, onCloseAutoFocus: () => {},
      title: 'Nova compra', description: 'Confira os dados', pending: true,
      children: <input defaultValue="Rascunho" />, footer: <button>Registrar</button>,
    }));
    tree[0].props.onOpenChange(false);
    expect(closed).toBe(false);
    expect(tree.find(e => e.type === DialogContent)?.props['aria-busy']).not.toBe(true);
    const body = tree.find(e => e.props['data-slot'] === 'finance-dialog-body');
    expect(body?.props['aria-busy']).toBe(true);
    expect(body?.props.inert).toBe(true);
    expect(elements(body?.props.children).some(e => e.type === 'input')).toBe(true);
    expect(elements(body?.props.children).some(e => e.type === DialogFooter)).toBe(false);
    expect(tree.find(e => e.type === DialogFooter)?.props.inert).toBe(true);
  });

  for (const kind of ['form', 'confirmation']) {
    test(`AC-WRITE: ${kind} anuncia fora de inert/busy, conserva campos e foco na recusa`, () => {
      const form = kind === 'form';
      let closed = false;
      const draft = <input defaultValue="Rascunho intacto" />;
      const shell = (pending: boolean, rejected = false, locale = 'pt') => controls(() => {
        const props = {
          open: true, pending, rejected, onOpenChange: (open: boolean) => { closed = !open; },
          onCloseAutoFocus: () => {}, title: 'Confirme', description: 'Ação no registro', footer: <button>Confirmar</button>,
        };
        return form ? FinanceFormDialogShell({ ...props, children: draft }) : FinanceConfirmationDialogShell(props);
      }, locale).tree;
      const atRest = shell(false);
      const footer = form ? DialogFooter : AlertDialogFooter;
      expect(atRest.find(e => e.type === footer)?.props.inert).not.toBe(true);
      expect(atRest.some(e => e.props.role === 'status' && e.props.children)).toBe(false);
      const focusLog: string[] = [];
      for (const [locale, message] of [['pt', 'Registrando…'], ['es', 'Guardando…'], ['en', 'Saving…']]) {
        const sending = shell(true, false, locale);
        sending[0].props.onOpenChange(false);
        expect(closed).toBe(false);
        const content = sending.find(e => e.type === (form ? DialogContent : AlertDialogContent))!;
        expect(content.props['aria-busy']).not.toBe(true);
        expect(content.props.inert).not.toBe(true);
        const status = Children.toArray(content.props.children).find(e => isValidElement<Element['props']>(e) && e.props.role === 'status') as Element;
        expect(status?.props.children).toBe(message);
        expect(status.props.inert).not.toBe(true);
        expect(status.props.tabIndex).toBe(0);
        status.props.ref({ focus: () => focusLog.push(locale) });
        expect(sending.find(e => e.type === footer)?.props.inert).toBe(true);
        if (form) expect(sending.find(e => e.props['data-slot'] === 'finance-dialog-body')?.props.children).toBe(draft);
      }
      expect(focusLog).toEqual(['pt', 'es', 'en']);
      const rejected = shell(false, true);
      const alert = rejected.find(e => e.props.role === 'alert');
      expect(alert?.props.children).toContain('Não foi possível gravar');
      alert!.props.ref({ focus: () => focusLog.push('rejected') });
      expect(focusLog.at(-1)).toBe('rejected');
      expect(rejected.find(e => e.type === footer)?.props.inert).not.toBe(true);
      if (form) {
        const body = rejected.find(e => e.props['data-slot'] === 'finance-dialog-body');
        const initialBody = atRest.find(e => e.props['data-slot'] === 'finance-dialog-body');
        if (!initialBody || !body) throw new Error('Corpo ausente no repouso ou após a recusa');
        expect(body.props.children).toBe(draft);
        expect(body.props.inert).not.toBe(true);
        expect(body.key).toBe(initialBody.key);
      }
      rejected[0].props.onOpenChange(false);
      expect(closed).toBe(true);
    });
  }

  test('AC-SAVE-OVERLAY: o segundo pressionamento sobre a sobreposição mantém o anúncio focado após 422', async () => {
    const { createQuietAction } = await import('./quiet-feedback');
    const action = createQuietAction();
    const retryResponse = Promise.withResolvers<Response>();
    const writes: string[] = [];
    const save = () => action.getState().submit({
      write: async () => {
        writes.push('PUT');
        return writes.length === 1 ? new Response(null, { status: 422 }) : retryResponse.promise;
      },
      read: async () => { throw new Error('Recusa não deve reler'); },
      isCurrent: () => true,
    });
    let open = true;
    const draft = <input defaultValue="Rascunho após recusa" />;
    const render = () => {
      const { status } = action.getState();
      return controls(() => FinanceFormDialogShell({
        open, pending: status === 'pending', rejected: status === 'rejected',
        onOpenChange: next => { open = next; }, onCloseAutoFocus: () => {},
        title: 'Editar consórcio', description: 'Dados da cota', children: draft,
        footer: <button type="button" onClick={save}>Salvar</button>,
      })).tree;
    };
    const pressSave = () => elements(render().find(e => e.type === DialogFooter)!.props.children)[0].props.onClick();
    let active = 'body';
    await pressSave();
    render().find(e => e.props.role === 'alert')!.props.ref({ focus: () => { active = 'recusa'; } });
    expect(active).toBe('recusa');

    const retry = pressSave();
    const pending = render();
    const content = pending.find(e => e.type === DialogContent)!;
    const announcement = pending.find(e => e.props.role === 'status')!;
    announcement.props.ref({ focus: () => { active = 'envio'; } });
    expect(active).toBe('envio');
    expect(pending.find(e => e.type === DialogFooter)!.props.inert).toBe(true);

    // A camada decide a dispensa; o navegador decide a perda de foco no evento original.
    const outside = outsidePointerEvent();
    content.props.onPointerDownOutside?.(outside);
    if (!outside.defaultPrevented) pending[0].props.onOpenChange(false);
    if (!outside.detail.originalEvent.defaultPrevented) active = 'body';
    const afterPointer = active;
    const escape = new Event('keydown', { cancelable: true });
    content.props.onEscapeKeyDown?.(escape);
    if (!escape.defaultPrevented) pending[0].props.onOpenChange(false);
    const afterEscape = active;

    retryResponse.resolve(new Response(null, { status: 422 }));
    await retry;
    expect({ afterPointer, afterEscape, open, writes }).toEqual({
      afterPointer: 'envio', afterEscape: 'envio', open: true, writes: ['PUT', 'PUT'],
    });
    const rejected = render();
    rejected.find(e => e.props.role === 'alert')!.props.ref({ focus: () => { active = 'recusa'; } });
    expect(active).toBe('recusa');
    expect(rejected.find(e => e.props['data-slot'] === 'finance-dialog-body')!.props.children).toBe(draft);
  });

  for (const method of ['clique externo', 'Escape', 'Cancelar', 'Cancelar pelo teclado'] as const) {
    test(`AC-NORMAL-DISMISS: ${method} fecha o formulário disponível e devolve foco sem gravar`, () => {
      let open = true;
      let writes = 0;
      let active = 'formulário';
      const close = () => { open = false; };
      const { tree } = controls(() => FinanceFormDialogShell({
        open, rejected: true, onOpenChange: next => { open = next; },
        onCloseAutoFocus: event => { event.preventDefault(); active = 'origem'; },
        title: 'Editar consórcio', description: 'Dados da cota', children: <input />,
        footer: <><button type="button" onClick={close}>Cancelar</button><button onClick={() => { writes++; }}>Salvar</button></>,
      }));
      const content = tree.find(e => e.type === DialogContent)!;
      const footer = tree.find(e => e.type === DialogFooter)!;
      expect(footer.props.inert).not.toBe(true);
      if (method === 'clique externo') {
        const outside = outsidePointerEvent();
        content.props.onPointerDownOutside?.(outside);
        expect(outside.detail.originalEvent.defaultPrevented).toBe(false);
        if (!outside.defaultPrevented) tree[0].props.onOpenChange(false);
      } else if (method === 'Escape') {
        const escape = new Event('keydown', { cancelable: true });
        content.props.onEscapeKeyDown?.(escape);
        if (!escape.defaultPrevented) tree[0].props.onOpenChange(false);
      } else {
        const cancel = elements(footer.props.children).find(e => e.props.children === 'Cancelar')!;
        cancel.props.onClick({ detail: method === 'Cancelar pelo teclado' ? 0 : 1 });
      }
      expect(open).toBe(false);
      const unmount = new Event('focusScope.autoFocusOnUnmount', { cancelable: true });
      content.props.onCloseAutoFocus(unmount);
      expect(unmount.defaultPrevented).toBe(true);
      expect(active).toBe('origem');
      expect(writes).toBe(0);
    });
  }

  test('AC-HIDE: cancelar ou trocar a origem invalida a ação; revelar executa uma única vez', () => {
    const app = useAppStore.getState();
    app.setShowValues(false);
    const exports: boolean[] = [];
    const download = () => { exports.push(useAppStore.getState().showValues); };
    app.guard(download);
    const first = useAppStore.getState().revealRequest;
    expect(first).toBeTruthy();
    app.resolveReveal(first!, false);
    expect(useAppStore.getState().showValues).toBe(false);
    app.guard(download);
    const second = useAppStore.getState().revealRequest!;
    app.navigateTo({ view: 'accounts' });
    app.resolveReveal(second, true);
    app.guard(download);
    app.resolveReveal(first!, true);
    expect(exports).toEqual([]);
    const current = useAppStore.getState().revealRequest!;
    app.resolveReveal(current, true);
    app.resolveReveal(current, true);
    expect(exports).toEqual([true]);
    expect(useAppStore.getState().revealRequest).toBeNull();
    app.guard(download);
    expect(exports).toEqual([true, true]);
  });
});

test('AC-SHOW: interpreta centavos e agrupamento do locale inteiro, nunca o prefixo de um valor', async () => {
  const { parseQuietAmount } = await import('@/lib/quiet-format');
  for (const locale of ['pt', 'pt-BR', 'es']) {
    expect(parseQuietAmount(' 1.234,56 ', locale)).toBe(1234.56);
    expect(parseQuietAmount('1,234.56', locale)).toBeNull();
    expect(parseQuietAmount('0,5', locale)).toBe(0.5);
    for (const invalid of ['', '1.23', '1,', '12.34,56', '1,234', '12reais', '1e3', 'Infinity', '-3', '9'.repeat(400)]) {
      expect(parseQuietAmount(invalid, locale)).toBeNull();
    }
  }
  expect(parseQuietAmount('1,234.56', 'en-US')).toBe(1234.56);
  expect(parseQuietAmount('0.00', 'en')).toBe(0);
  expect(parseQuietAmount('1.234,56', 'en')).toBeNull();
});

test('AC-SHOW / AC-HIDE: cabeçalho, faixa e tabela mantêm o nome da ação e omitem a célula sensível', async () => {
  const { QuietHeading, QuietStrip, QuietTable, QuietAmount } = await import('./quiet-layout');
  const page = <>
    <QuietHeading title="Compras" description="No período" actions={<button>Nova compra</button>} />
    <QuietStrip label="Totais"><FinanceMetric label="Total" value={<QuietAmount value={5432.25} />} /></QuietStrip>
    <QuietTable label="Histórico" rows={[{ id: 'a', total: 5432.25 }]} rowKey={item => item.id} columns={[
      { key: 'name', label: 'Loja', render: () => 'Mercado' },
      { key: 'amount', label: 'Total', sensitive: true, render: item => <span title="5432">{item.total}</span> },
      { key: 'actions', label: 'Ações', render: () => <button>Detalhes de Mercado</button> },
    ]} />
  </>;
  const visible = renderWithIntl(page, 'en');
  expect(visible).toMatch(/<h1[^>]*>Compras<\/h1>/);
  expect(visible).toMatch(/R\$\s*5,432\.25/);
  expect(visible).toContain('scope="col"');
  expect(visible).toContain('aria-label="Histórico"');
  useAppStore.getState().setShowValues(false);
  const hidden = renderWithIntl(page, 'pt');
  expect(hidden).not.toMatch(/5\.?432/);
  expect(hidden).toContain('Detalhes de Mercado');
});

test('AC-SHOW: busca, aba, chip removível, contagem e limpeza usam o mesmo recorte controlado', async () => {
  const { QuietFilters } = await import('./quiet-filters');
  let search = 'loja', tab = 'credit', card = 'Inter';
  const render = () => controls(() => QuietFilters({
    label: 'Buscar compras', search, onSearchChange: value => { search = value; },
    tabs: [{ value: '', label: 'Todos' }, { value: 'credit', label: 'Crédito' }],
    tab, onTabChange: value => { tab = value; },
    chips: card ? [{ key: 'card', label: card, onRemove: () => { card = ''; } }] : [],
    count: card ? 0 : 1, total: 4,
    onClear: () => { search = tab = card = ''; },
  }));
  const first = render();
  expect(first.html).toContain('0 de 4');
  expect(first.tree.find(e => e.props.children === 'Crédito')?.props['aria-pressed']).toBe(true);
  first.tree.find(e => e.props['aria-label'] === 'Remover filtro: Inter')!.props.onClick();
  expect(render().html).toContain('1 de 4');
  expect(render().html).not.toContain('Inter');
  first.tree.find(e => e.props.type === 'search')!.props.onChange({ currentTarget: { value: 'café' } });
  expect(render().html).toContain('café');
  first.tree.find(e => e.props.children === 'Todos')!.props.onClick();
  expect(render().tree.find(e => e.props.children === 'Todos')?.props['aria-pressed']).toBe(true);
  render().tree.find(e => e.props.children === 'Limpar filtros')!.props.onClick();
  expect(render().html).not.toMatch(/Limpar filtros|café/);
});

test('AC-READBACK: grava uma vez e só repete o GET após erro, inclusive sob clique repetido', async () => {
  const { createQuietAction, QuietFeedback } = await import('./quiet-feedback');
  const action = createQuietAction();
  const methods: string[] = [];
  const submit = () => action.getState().submit({
    write: async () => { methods.push('POST'); return new Response(null, { status: 201 }); },
    read: async () => { methods.push('GET'); return methods.length === 3; },
    isCurrent: () => true,
  });
  const pending = submit();
  expect(action.getState().status).toBe('pending');
  await Promise.all([pending, submit()]);
  expect(action.getState().status).toBe('readback');
  await submit();
  const { tree, html } = controls(() => QuietFeedback(action.getState())!);
  expect(html).toContain('Gravado');
  const retry = tree.find(e => e.props.onClick)!.props.onClick;
  await Promise.all([retry(), retry()]);
  expect(methods).toEqual(['POST', 'GET', 'GET']);
  expect(action.getState().status).toBe('saved');
});

test('AC-WRITE: recusa preserva editor e rede incerta orienta conferir sem novo envio', async () => {
  const { createQuietAction, QuietFeedback } = await import('./quiet-feedback');
  const action = createQuietAction();
  const events: string[] = [];
  const options = {
    write: async () => { events.push('PUT'); return new Response(null, { status: 422 }); },
    read: async () => { events.push('GET'); return true; },
    isCurrent: () => true,
    onConfirmed: () => { events.push('close'); },
  };
  await action.getState().submit(options);
  expect(action.getState().status).toBe('rejected');
  expect(renderWithIntl(<QuietFeedback {...action.getState()} />)).toContain('role="alert"');
  await action.getState().submit({ ...options, write: async () => { events.push('PUT'); throw Error('offline'); } });
  expect(action.getState().status).toBe('uncertain');
  expect(renderWithIntl(<QuietFeedback {...action.getState()} />)).toContain('Confira');
  await action.getState().submit(options);
  expect(events).toEqual(['PUT', 'PUT']);
  await action.getState().onReadback();
  expect(action.getState().status).toBe('checked');
  expect(events).toEqual(['PUT', 'PUT', 'GET']);
  expect(renderWithIntl(<QuietFeedback {...action.getState()} />, 'en')).not.toContain('Saved');
});

test('AC-WRITE: resposta tardia não fecha outra abertura nem afirma que os dados foram relidos', async () => {
  const { createQuietAction } = await import('./quiet-feedback');
  const action = createQuietAction();
  let current = true, closed = false;
  const result = action.getState().submit({
    write: async () => new Response(null, { status: 204 }),
    read: async () => { throw Error('offline'); },
    isCurrent: () => current,
    onConfirmed: () => { closed = true; },
  });
  current = false;
  await result;
  expect(closed).toBe(false);
  expect(action.getState().status).toBe('readback');
});

for (const status of [502, 504, 408, 202, 'transport'] as const) {
  test(`AC-WRITE: ${status} bloqueia reenvio até conferir por GET bem-sucedido`, async () => {
    const { createQuietAction } = await import('./quiet-feedback');
    const store = createQuietAction();
    const action = store.getState();
    const events: string[] = [];
    let available = false;
    const submit = () => action.submit({
      write: async () => {
        events.push('POST');
        if (status === 'transport') throw Error('offline');
        return new Response(null, { status });
      },
      read: async () => { events.push('GET'); return available; },
      isCurrent: () => true,
      onConfirmed: () => { events.push('fechar'); },
    });
    await submit();
    expect(store.getState().status).toBe('uncertain');
    action.reset();
    await submit();
    expect(events).toEqual(['POST']);
    await Promise.all([action.onReadback(), action.onReadback(), submit()]);
    expect(store.getState().status).toBe('uncertain');
    await submit();
    expect(events).toEqual(['POST', 'GET']);
    available = true;
    await action.onReadback();
    expect(store.getState().status).toBe('checked');
    expect(events).toEqual(['POST', 'GET', 'GET']);
    await submit();
    expect(events).toEqual(['POST', 'GET', 'GET', 'POST']);
  });
}
