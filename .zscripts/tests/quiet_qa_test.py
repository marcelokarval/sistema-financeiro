"""Provas do protocolo Quiet. A suíte Browser usa apenas fixture própria e fontes Git."""

from hashlib import sha256
import importlib.util
import io
import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / '.zscripts/quiet-qa.py'
HASH = 'ab' * 32
SESSION = 'quiet-i18n-001'


def supervisor():
    if not SCRIPT.is_file():
        raise AssertionError('Falta o supervisor que recusa provas Quiet incompletas')
    spec = importlib.util.spec_from_file_location('quiet_qa', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def example():
    cells = []
    for lang, label, money in [('pt-BR', 'Conta', 'R$ 2,00'), ('es-ES', 'Cuenta', '2,00 BRL'),
                               ('en-US', 'Account', 'R$2.00')]:
        for width in [360, 390, 1440]:
            for theme, bg in [('light', 'rgb(255, 255, 255)'), ('dark', 'rgb(0, 0, 0)')]:
                cells.append(dict(locale=lang[:2], width=width, theme=theme, lang=lang, origin='https://finance-qa.invalid',
                                  background=bg, scrollWidth=width, control={'role': 'button', 'name': label},
                                  focus={'tag': 'button', 'connected': True, 'focused': True}, brl=money,
                                  scenarios=[{'name': 'abrir', 'facts': {'id': 'a'}},
                                             {'name': 'voltar', 'facts': {'writes': 0}}],
                                  skips=0, errors=[], preexistingQuietDivergences=[]))
    return dict(runner='i18n', source=HASH, session=SESSION, closed=True,
                cases=['abrir', 'voltar'], cells=cells, side='candidate')


class Matrix(unittest.TestCase):
    def setUp(self):
        self.qa = supervisor()

    def check(self, report):
        return self.qa.validate_candidate('i18n', report, HASH)

    def test_exact_matrix_with_localized_evidence(self):
        self.check(example())

    def test_focus_requires_a_connected_active_element_other_than_body_or_root(self):
        for change in [{}, {'tag': 'body'}, {'tag': 'html'}, {'tag': 'BODY'}, {'tag': ''},
                       {'tag': 'button', 'connected': False}, {'tag': 'input', 'focused': False},
                       {'tag': 'button', 'text': 'privado'}]:
            report = example()
            for cell in report['cells']:
                cell['focus'] = {'connected': True, 'focused': True, **change}
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.check(report)

    def test_rejects_missing_wrong_or_replayed_report(self):
        for report in [None, {}, {**example(), 'side': 'control'}, {**example(), 'runner': 'journey'},
                       {**example(), 'source': '0' * 64}, {**example(), 'closed': False}]:
            with self.subTest(keys=list(report or {})), self.assertRaises(ValueError):
                self.check(report)

    def test_refuses_duplicate_or_missing_observation_even_if_count_matches(self):
        for mutate in [lambda rows: rows.pop(), lambda rows: rows.__setitem__(1, rows[0]),
                       lambda rows: rows[1]['scenarios'].pop(),
                       lambda rows: rows[0]['scenarios'].__setitem__(1, rows[0]['scenarios'][0]),
                       lambda rows: rows[2]['scenarios'][0]['facts'].update(id='b'),
                       lambda rows: rows[0]['scenarios'][0].update(violations=['foco']),
                       lambda rows: rows[1].update(background=rows[0]['background'])]:
            report = example()
            mutate(report['cells'])
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                self.check(report)

    def test_mixed_reference_and_candidate_sources_cannot_share_a_sandbox(self):
        with self.assertRaises(ValueError):
            self.qa.sandbox('i18n', {'src/components/finance/quiet-i18n.qa.mjs': b'',
                                     'src/components/finance/quiet-journey.qa.mjs': b''}, {}, io.BytesIO())

    def test_has_no_partial_or_unrelated_selection(self):
        for name in ['journey', '../other', 'cards']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.qa.runner_path(name)

    def test_rejects_failures_despite_successful_process(self):
        for field, value in [('skips', 1), ('errors', ['erro']), ('preexistingQuietDivergences', ['x']),
                             ('quietCompliant', False), ('cellParity', False), ('lang', 'en-US'),
                             ('focus', {'connected': False, 'focused': True}), ('control', {}),
                             ('missingMessages', ['shell.title']), ('overflow', True), ('origin', 'https://wrong.invalid'),
                             ('blockedRequests', ['https://wrong.invalid']), ('scenarioCount', 42), ('skips', False),
                             ('scrollWidth', 361), ('brl', 'US$ 1'), ('width', 375)]:
            report = example()
            report['cells'][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.check(report)

    def test_pt_witness_relabelled_as_spanish_does_not_count(self):
        report = example()
        for cell in report['cells'][6:12]:
            cell['brl'] = 'R$ 1,00'
        with self.assertRaises(ValueError):
            self.check(report)

    def test_legacy_denominator_cannot_be_reduced_by_the_runner(self):
        with self.assertRaises(ValueError):
            self.qa.validate_candidate('accounts-cards', {**example(), 'runner': 'accounts-cards'}, HASH)

    def test_final_summary_does_not_override_progress_or_a_warning(self):
        report = example()
        progress = []
        for cell in report['cells']:
            start = {k: cell[k] for k in ['locale', 'width', 'theme', 'lang']}
            progress.extend([{'session': SESSION, 'start': start}, {'session': SESSION, 'cell': cell}])
        progress.append({'session': SESSION, 'closed': True})
        self.qa.parse_candidate('i18n', '\n'.join(map(json.dumps, [*progress, report])), HASH)
        for rows in [[], [report], [*progress, {'preexistingQuietDivergences': ['x']}, report],
                     [*progress[:-1], report], [*progress, report, report],
                     [progress[0], progress[3], *progress[2:], report]]:
            with self.subTest(rows=len(rows)), self.assertRaises(ValueError):
                self.qa.parse_candidate('i18n', '\n'.join(map(json.dumps, rows)), HASH)

    def test_historical_output_rejects_an_open_divergence_or_false_parity(self):
        rows = [{'session': 'quiet-old', 'baseRef': 'f' * 40}]
        rows.extend(dict(width=w, theme=t, scenarios=7, cellParity=True)
                    for w in [360, 390, 1440] for t in ['light', 'dark'])

        def read():
            text = '\n'.join(map(json.dumps, rows))
            return self.qa.validate_control('primary-operations', text + '\n42 cenários pareados; 0 skips.\n'
                                            'Sessão exclusiva encerrada: quiet-old\n', 'f' * 40)

        self.assertEqual(read()['scenarios'], 42)
        rows.append({'preexistingQuietDivergences': [{'scenario': 'testemunha'}]})
        with self.assertRaises(ValueError):
            read()
        rows.pop()
        rows[2]['cellParity'] = False
        with self.assertRaises(ValueError):
            read()

    def test_invalid_hash_on_an_individual_cell_does_not_override_header(self):
        report = example()
        report['cells'][0]['source'] = 'f' * 64
        with self.assertRaises(ValueError):
            self.check(report)

    def test_reference_bytes_checked_against_the_pinned_hash(self):
        with self.assertRaises(ValueError):
            self.qa.check_blob(b'wrong source', HASH)

    def test_read_only_historical_control_reconstructs_all_pins(self):
        references = []
        for name in self.qa.CASES:
            if name == 'i18n':
                continue
            source = self.qa.git('cat-file', 'blob',
                                 '938d867104413d1aec2dc677fafcc91ce7de1aae:' + self.qa.runner_path(name))
            references.extend(self.qa.references(name, source).values())
        self.assertEqual(len(references), 31)
        self.assertEqual(len({ref for ref, *_ in references}), 10)
        for _, _, expected, data in references:
            self.assertEqual(sha256(data).hexdigest(), expected)


FIXTURE = '''
import { runQuiet } from './quiet-qa-support.mjs';
import { readdirSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
assert.deepEqual(readdirSync('src/components/finance').filter(f => f.endsWith('.qa.mjs')), ['quiet-i18n.qa.mjs']);
for (const path of ['.git', 'db', '.env', '/reference']) assert(!existsSync(path));
assert(!process.env.DATABASE_URL);
await runQuiet({
  cases: ['abrir'],
  entry: `
    import { createRoot } from 'react-dom/client';
    import { AppIntlProvider } from '@/i18n/provider';
    import { getMessagesForLocale } from '@/i18n/messages';
    import { currencyFmt } from '@/lib/helpers';
    const { locale } = window.quietCell;
    const name = {pt:'Conta', es:'Cuenta', en:'Account'}[locale];
    createRoot(document.querySelector('#root')).render(
      <AppIntlProvider locale={locale} messages={getMessagesForLocale(locale)}>
        <button id="b">{name}</button><p>{currencyFmt(1, locale)}</p>
      </AppIntlProvider>
    );
  `,
  run: async (page, {locale}, {scenario, control, money, focus}) => {
    await scenario('abrir', async () => {
      const button = await control('button', {pt:'Conta', es:'Cuenta', en:'Account'}[locale]);
      await money(page.locator('p'), 1);
      await page.keyboard.press('Tab');
      await focus(button);
      return {id: await button.getAttribute('id')};
    });
  },
});
'''


class Browser(unittest.TestCase):
    def setUp(self):
        self.qa = supervisor()
        self.assertTrue((ROOT / self.qa.SUPPORT).is_file(), 'Falta o suporte de sessão nomeada, bundle e observações')

    def execute(self, source):
        files = self.qa.product('control')
        files[self.qa.SUPPORT] = (ROOT / self.qa.SUPPORT).read_bytes()
        files[self.qa.runner_path('i18n')] = source.encode()
        output = io.BytesIO()
        status = self.qa.sandbox('i18n', files, {}, output)
        text = output.getvalue().decode()
        print(text, flush=True)
        return status, text

    def test_real_sandbox_bundle_and_named_browser(self):
        status, text = self.execute(FIXTURE)
        self.assertEqual(status, 0)
        report = self.qa.parse_candidate('i18n', text, sha256(FIXTURE.encode()).hexdigest())
        self.assertEqual(len(report['cells']), 18)
        self.assertEqual({cell.get('origin') for cell in report['cells']}, {'https://finance-qa.invalid'})
        self.assertEqual(report['cells'][-1]['scenarios'][0]['facts'], {'id': 'b'})
        for cell in report['cells']:
            self.assertEqual(cell['focus'], {'tag': 'button', 'connected': True, 'focused': True})

    def test_run_cannot_return_an_unobserved_divergence_or_any_value(self):
        for result in ["{preexistingQuietDivergences: ['list/Excluir/late'], skips: 1}", 'false', 'null']:
            with self.subTest(result=result):
                source = FIXTURE.replace('    });\n  },', '    });\n    return ' + result + ';\n  },')
                status, text = self.execute(source)
                self.assertNotEqual(status, 0)
                self.assertIn('run deve retornar apenas undefined', text)
                self.assertIn('"closed":true', text)
                self.assertNotIn('"cell":', text)

    def test_lost_focus_on_body_or_root_is_rejected_even_when_connected_and_active(self):
        for tag in ('body', 'html'):
            with self.subTest(tag=tag):
                source = FIXTURE.replace('await focus(button);', f'''
                  const target = page.locator('{tag}');
                  await button.evaluate(node => node.blur());
                  const active = await target.evaluate(node => {{
                    if (node === document.documentElement) {{
                      node.tabIndex = -1;
                      node.focus();
                    }}
                    return node.isConnected && node === document.activeElement;
                  }});
                  if (!active) throw new Error('Contraste de foco não reproduzido');
                  await focus(target);
                ''')
                status, text = self.execute(source)
                self.assertNotEqual(status, 0)
                self.assertIn(f'Foco no documento: {tag}', text)
                self.assertIn('"closed":true', text)
                self.assertNotIn('"cell":', text)

    def test_rejects_wrong_amount_and_still_closes_session(self):
        status, text = self.execute(FIXTURE.replace('currencyFmt(1,', 'currencyFmt(2,'))
        self.assertNotEqual(status, 0)
        self.assertIn('BRL divergente', text)
        self.assertIn('"closed":true', text)

    def test_uncaught_page_exception_is_not_a_successful_scenario(self):
        status, text = self.execute(FIXTURE.replace('const { locale }',
                                    'setTimeout(() => { throw new Error("sonda-pageerror") }, 0); const { locale }'))
        self.assertNotEqual(status, 0)
        self.assertIn('sonda-pageerror', text)
        self.assertIn('"closed":true', text)


if __name__ == '__main__':
    unittest.main(defaultTest='Matrix')
