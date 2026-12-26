// Executado pelo supervisor .zscripts/quiet-qa.py, nunca importado pelo produto.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const languages = { pt: 'pt-BR', es: 'es-ES', en: 'en-US' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const log = row => console.log(JSON.stringify(row));

async function buildFixture(entry, plugins) {
  const { default: postcss } = await import('postcss');
  const { default: tailwindcss } = await import('@tailwindcss/postcss');
  const from = join(process.cwd(), 'src/app/globals.css');
  const { css } = await postcss([tailwindcss({ base: process.cwd() })])
    .process(await readFile(from, 'utf8'), { from, map: false });
  assert(css.includes('--ds-focus') && css.includes('.bg-background'), 'CSS incompleto');
  const bundle = await Bun.build({
    entrypoints: [Bun.main], target: 'browser', format: 'iife', minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'quiet-fixture',
      setup(build) {
        build.onLoad({ filter: /\.qa\.mjs$/ }, ({ path }) => {
          assert.equal(path, Bun.main);
          return { contents: entry, loader: 'tsx' };
        });
      },
    }, ...plugins],
  });
  assert(bundle.success && bundle.outputs.length === 1, 'Bundle incompleto');
  const script = (await bundle.outputs[0].text()).replace(/<\/script/gi, '<\\/script');
  const html = cell => `<!doctype html><html class="${cell.theme}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">
    <style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>
    <body class="antialiased bg-background text-foreground"><div id="root"></div>
    <script>window.quietCell=${JSON.stringify(cell)};</script><script>${script}</script></body></html>`;
  const flags = {};
  for (const locale of Object.keys(languages)) {
    flags[`/locale-flags/${locale}.svg`] = await readFile(`public/locale-flags/${locale}.svg`, 'utf8');
  }
  return { html, flags, cssHash: digest(css), bundleHash: digest(script) };
}

// Serializada para a VM do Playwright CLI. Toda leitura é feita no documento da célula.
async function observe(page, cell, html, flags, run) {
  const url = 'https://finance-qa.invalid/';
  const errors = [];
  const scenarios = [];
  const evidence = {};
  const ensure = (value, message) => { if (!value) throw new Error(message); };
  const onError = error => errors.push(error.message);
  const onConsole = message => {
    if (message.type() === 'error' || /MISSING_MESSAGE|INVALID_MESSAGE/.test(message.text())) errors.push(message.text());
  };
  const routeAll = route => {
    const req = route.request();
    const target = req.url();
    if (req.method() === 'GET' && target === url && req.isNavigationRequest()) {
      return route.fulfill({ path: html, contentType: 'text/html; charset=utf-8' });
    }
    const path = target.slice(url.length - 1);
    if (req.method() === 'GET' && target.startsWith(url) && Object.hasOwn(flags, path)) {
      return route.fulfill({ body: flags[path], contentType: 'image/svg+xml' });
    }
    errors.push(`Rede não autorizada: ${req.method()} ${target}`);
    return route.abort();
  };

  async function control(role, name, within = page) {
    ensure(typeof name === 'string' && name.trim(), 'Nome acessível ausente');
    const locator = within.getByRole(role, { name, exact: true });
    await locator.waitFor({ state: 'visible' });
    evidence.control = { role, name };
    return locator;
  }

  async function money(locator, value) {
    ensure(Number.isFinite(value), 'Valor BRL inválido');
    await locator.waitFor({ state: 'visible' });
    const expected = new Intl.NumberFormat(cell.lang, { style: 'currency', currency: 'BRL' }).format(value);
    const spaces = text => text.trim().replace(/\s+/g, ' ');
    const actual = spaces(await locator.innerText());
    ensure(actual === spaces(expected), `BRL divergente: ${actual} ≠ ${expected}`);
    evidence.brl = actual;
  }

  async function focus(locator) {
    const observed = await locator.evaluate(node => ({
      tag: node.localName,
      connected: node.isConnected,
      focused: document.activeElement === node,
    }));
    ensure(observed.tag !== 'body' && observed.tag !== 'html', `Foco no documento: ${observed.tag}`);
    ensure(observed.connected && observed.focused, 'Alvo de foco desconectado ou inativo');
    evidence.focus = observed;
  }

  async function scenario(name, action) {
    try {
      const facts = await action();
      ensure(facts && typeof facts === 'object' && !Array.isArray(facts) && Object.keys(facts).length,
        'Assinatura de paridade ausente');
      const dom = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const root = document.documentElement;
        const probe = document.createElement('i');
        probe.style.backgroundColor = 'var(--background)';
        document.body.appendChild(probe);
        const token = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          origin: location.origin, width: innerWidth, scrollWidth: root.scrollWidth, lang: root.lang,
          theme: ['light', 'dark'].filter(t => root.classList.contains(t)).join(' '),
          background: getComputedStyle(document.body).backgroundColor, token,
          missing: /MISSING_MESSAGE|INVALID_MESSAGE/.test(document.body.innerText),
          unexpected: window.qa?.unexpected ?? [],
        };
      });
      ensure(`${dom.origin}/` === url && dom.width === cell.width && dom.scrollWidth <= dom.width && dom.lang === cell.lang &&
        dom.theme === cell.theme && dom.background === dom.token && !dom.missing &&
        Array.isArray(dom.unexpected) && !dom.unexpected.length, `DOM inválido: ${JSON.stringify(dom)}`);
      ensure(!errors.length, JSON.stringify(errors));
      evidence.origin = dom.origin;
      evidence.width = dom.width;
      evidence.scrollWidth = Math.max(evidence.scrollWidth ?? 0, dom.scrollWidth);
      evidence.lang = dom.lang;
      evidence.theme = dom.theme;
      evidence.background = dom.background;
      scenarios.push({ name, facts });
    } catch (e) {
      throw new Error(`${name}: ${e.message}; ${JSON.stringify(errors)}`);
    }
  }

  page.on('pageerror', onError);
  page.on('console', onConsole);
  try {
    page.setDefaultTimeout(5000);
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await page.emulateMedia({ colorScheme: cell.theme, reducedMotion: 'reduce' });
    await page.context().clearCookies();
    await page.route('**/*', routeAll);
    await page.goto(url);
    const result = await run(page, cell, { scenario, control, money, focus, ensure });
    ensure(result === undefined, 'run deve retornar apenas undefined');
    ensure(evidence.control && evidence.brl && evidence.focus, 'Falta controle, BRL ou foco observado');
    ensure(!errors.length, JSON.stringify(errors));
    return { locale: cell.locale, ...evidence, scenarios, errors, skips: 0, preexistingQuietDivergences: [] };
  } finally {
    await page.unroute('**/*', routeAll);
    page.off('pageerror', onError);
    page.off('console', onConsole);
  }
}

async function withSession(session, dir, exercise) {
  const deadline = Date.now() + 2_400_000;
  async function cli(...args) {
    const timeout = ['close', 'list'].includes(args[0]) ? 8000 : Math.min(240_000, deadline - Date.now());
    assert(timeout > 0, 'Prazo da sessão encerrado');
    const cmd = Bun.spawn(['playwright-cli', `-s=${session}`, ...args], {
      cwd: dir, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout,
    });
    const [stdout, stderr, status] = await Promise.all([
      new Response(cmd.stdout).text(), new Response(cmd.stderr).text(), cmd.exited,
    ]);
    assert(status === 0 && !/^### Error\b/m.test(stdout), `${args[0]} (${status}): ${stdout.slice(0, 3000)} ${stderr}`);
    return stdout;
  }
  assert.equal(JSON.parse(await cli('--version', '--json')).version, '0.1.22');
  assert.match(await cli('open', '--help'), /--idle-timeout/);
  let pid;
  try {
    const opened = JSON.parse(await cli('open', 'about:blank', '--browser=chrome', '--idle-timeout=300000', '--json'));
    assert.equal(opened.session, session);
    pid = opened.pid;
    assert(Number.isInteger(pid) && pid > 1);
    await cli('snapshot');
    await exercise(cli);
  } finally {
    const closed = JSON.parse(await cli('close', '--json'));
    assert.equal(closed.session, session);
    assert.equal(closed.status, 'closed');
    const { browsers } = JSON.parse(await cli('list', '--json'));
    assert(!browsers.some(browser => browser.name === session));
    for (let i = 0; i < 40; i++) {
      try { await access(`/proc/${pid}`); } catch (e) {
        if (e.code === 'ENOENT') break;
        throw e;
      }
      await delay(50);
    }
    await assert.rejects(access(`/proc/${pid}`), { code: 'ENOENT' });
    log({ session, closed: true });
  }
}

/** Um bundle por runner. `run` é uma função autocontida; `cases` enumera os IDs antes do browser. */
export async function runQuiet({ cases, entry, run, data = {}, plugins = [], height = 900 }) {
  assert(process.cwd() === '/workspace' && process.env.QUIET_QA_SCRATCH === '/scratch' &&
    process.env.CI === '1' && !('DATABASE_URL' in process.env), 'Use .zscripts/quiet-qa.py candidate');
  for (const path of ['.git', '.env', 'db', '/reference']) await assert.rejects(access(path), { code: 'ENOENT' });
  assert(Array.isArray(cases) && cases.length && new Set(cases).size === cases.length);
  const runner = basename(Bun.main).match(/^quiet-(.+)\.qa\.mjs$/)[1];
  const source = digest(await readFile(Bun.main));
  const session = `quiet-${runner}-${randomUUID()}`;
  const { html, flags, cssHash, bundleHash } = await buildFixture(entry, plugins);
  const cells = [];
  const dir = await mkdtemp('/scratch/quiet-');
  try {
    await withSession(session, dir, async cli => {
      for (const [locale, lang] of Object.entries(languages)) {
        for (const width of [360, 390, 1440]) {
          for (const theme of ['light', 'dark']) {
            const cell = { locale, lang, width, theme, height };
            log({ session, start: cell });
            const path = join(dir, 'fixture.html');
            await writeFile(path, html(cell));
            const args = JSON.stringify([{ ...cell, data }, path, flags]);
            const code = `(page) => (${observe.toString()})(page, ...${args}, (${run.toString()}))`;
            const filename = join(dir, 'cell.js');
            await writeFile(filename, code);
            const outcome = await cli('run-code', `--filename=${filename}`);
            const line = outcome.match(/^### Result\s*\n([^\n]+)/m)?.[1];
            assert(line, 'Resultado do DOM ausente');
            const observed = JSON.parse(line);
            assert.deepEqual(observed.scenarios.map(s => s.name).sort(), [...cases].sort(), 'Casos incompletos');
            log({ session, cell: observed });
            cells.push(observed);
          }
        }
      }
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  log({ runner, source, session, side: 'candidate', closed: true, cssHash, bundleHash, cases, cells });
}
