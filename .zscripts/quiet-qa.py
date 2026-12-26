"""Supervisor manual Quiet: controle PT imutável ou candidato trilíngue isolado."""

import argparse
from contextlib import ExitStack
from hashlib import sha256
from itertools import product as combinations
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]
BASE = '938d867104413d1aec2dc677fafcc91ce7de1aae'
FINANCE = 'src/components/finance'
SUPPORT = f'{FINANCE}/quiet-qa-support.mjs'
INPUTS = ('src', 'docs/reference', 'public/locale-flags', 'tsconfig.json', 'package.json')
LANG = {'pt': 'pt-BR', 'es': 'es-ES', 'en': 'en-US'}
BRL = {'pt': r'-?R\$\s?\d[\d.]*,\d{2}', 'es': r'-?\d[\d.]*,\d{2}\s?BRL', 'en': r'-?R\$\d[\d,]*\.\d{2}'}
CELL_KEYS = {'locale', 'lang', 'origin', 'width', 'theme', 'scrollWidth', 'background', 'control',
             'focus', 'brl', 'scenarios', 'errors', 'skips', 'preexistingQuietDivergences'}
GRID = tuple(combinations((360, 390, 1440), ('light', 'dark')))
# Casos distintos mínimos, incluindo detalhes que antes rodavam em apenas uma célula.
CASES = {
    'account-transaction-focus': 16, 'accounts-cards': 30, 'analytics-calendar': 8,
    'cards-purchases-categories': 20, 'componentization': 9, 'consortiums-editor': 18,
    'finance-dialog-shell': 30, 'goals-widgets': 20, 'installments-savings-dialogs': 9,
    'investments-editor': 20, 'keyed-deletion-focus': 13, 'primary-operations': 7,
    'recurring-focus': 7, 'search-parity': 17, 'i18n': 1,
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def runner_path(name):
    require(name in CASES, 'runner desconhecido')
    return f'{FINANCE}/quiet-{name}.qa.mjs'


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], cwd=ROOT,
                                   env={**os.environ, 'GIT_NO_LAZY_FETCH': '1'})


def digest(data):
    return sha256(data).hexdigest()


def check_blob(data, expected):
    require(digest(data) == expected, f'SHA-256 divergente: esperado {expected}')


def references(name, source):
    """O programa no commit, não a cópia corrente, fixa ref, caminhos e hashes."""
    text = source.decode()
    ref = re.search(r"const (?:baseRef|baselineRef) = '([0-9a-f]{40})'", text)
    if not ref:
        require(name in ('accounts-cards', 'componentization'), 'ref ausente')
        return {}
    specs = re.findall(r"env: '(QUIET_QA_BASELINE_\w+)',\s+(?:file|pathSuffix): "
                       r"'([a-z0-9/.-]+\.tsx)',\s+hash: '([a-f0-9]{64})'", text)
    if 'QUIET_QA_BASELINE_VIEW' in text:
        view = {'investments-editor': 'investments', 'consortiums-editor': 'consortiums',
                'account-transaction-focus': 'accounts'}[name]
        expected = re.search(r"const (?:baseHash|baselineHash) = '([0-9a-f]{64})'", text)[1]
        specs = [('QUIET_QA_BASELINE_VIEW', view + '-view.tsx', expected)]
    if name == 'keyed-deletion-focus':
        specs = [('QUIET_QA_BASELINE_' + view.upper(), view + '-view.tsx',
                  re.search(view + r": '([0-9a-f]{64})'", text)[1]) for view in ('accounts', 'cards')]
    blobs = {}
    for key, file, expected in specs:
        path = file if file.startswith('src/') else f'{FINANCE}/{file}'
        data = git('cat-file', 'blob', f'{ref[1]}:{path}')
        check_blob(data, expected)
        blobs[key] = (ref[1], path, expected, data)
    require(blobs and set(blobs) == set(re.findall(r'QUIET_QA_BASELINE_[A-Z_]+', text)),
            f'{name}: referências incompletas')
    return blobs


def current(path):
    file = ROOT / path
    require(file.resolve(strict=True) == file and file.is_file(), f'entrada inválida: {path}')
    return file.read_bytes()


def product(side):
    """Materializar bytes antes de abrir o primeiro browser. Nunca montar o checkout."""
    if side == 'control':
        paths = git('ls-tree', '-r', '-z', '--name-only', BASE, '--', *INPUTS)
    else:
        paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', *INPUTS)
    files = {}
    for path in paths.decode().split('\0'):
        if not path or path.endswith('.qa.mjs') or path == SUPPORT:
            continue
        if Path(path).suffix not in {'.css', '.tsx', '.ts', '.json', '.svg', '.md'}:
            continue
        require(not any(p.startswith('.') for p in Path(path).parts), f'entrada oculta: {path}')
        files[path] = git('cat-file', 'blob', f'{BASE}:{path}') if side == 'control' else current(path)
    if side == 'candidate':
        files[SUPPORT] = current(SUPPORT)
    return files


def sandbox(name, files, refs, output):
    runner = runner_path(name)
    require([p for p in files if p.endswith('.qa.mjs')] == [runner], 'runner não isolado')
    bun = (Path.home() / '.bun/bin/bun').resolve(strict=True)
    node = Path(shutil.which('node')).resolve(strict=True)
    require(shutil.which('playwright-cli') == str(node.parent / 'playwright-cli'), 'CLI fora do Node')
    modules = ROOT / 'node_modules'
    require(modules.resolve(strict=True) == modules, 'node_modules indireto')
    args = ['bwrap', '--tmpfs', '/', '--unshare-net', '--unshare-pid', '--unshare-ipc',
            '--die-with-parent', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/dev/shm',
            '--tmpfs', '/scratch', '--tmpfs', '/tmp', '--clearenv']
    for path in ['/usr', '/etc', '/opt/google/chrome', str(bun.parent), str(node.parent.parent)]:
        args.extend(['--ro-bind', path, path])
    for path in ['/bin', '/lib', '/lib64', '/sbin']:
        args.extend(['--symlink', os.readlink(path), path] if Path(path).is_symlink()
                    else ['--ro-bind', path, path])
    args.extend(['--tmpfs', '/workspace', '--ro-bind', str(modules), '/workspace/node_modules'])
    env = {'PATH': f'{bun.parent}:{node.parent}:/usr/local/bin:/usr/bin:/bin', 'TZ': 'UTC',
           'CI': '1', 'QUIET_QA_SCRATCH': '/scratch', 'LANG': 'C.UTF-8', 'NEXT_TELEMETRY_DISABLED': '1'}
    for key in ['HOME', 'TMPDIR', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_RUNTIME_DIR']:
        env[key] = f'/scratch/{key.lower()}'
        args.extend(['--perms', '0700', '--dir', env[key]])
    with ExitStack() as stack:
        fds = []

        def mount(path, data):
            fd = os.memfd_create('quiet')
            stack.callback(os.close, fd)
            fds.append(fd)
            require(os.write(fd, data) == len(data), 'escrita incompleta')
            os.lseek(fd, 0, 0)
            # O loader do Bun precisa de nomes reais, não de /proc/.../(deleted).
            args.extend(['--file', str(fd), path])

        for path, data in files.items():
            mount('/workspace/' + path, data)
        args.extend(['--remount-ro', '/workspace'])
        if refs:
            args.extend(['--tmpfs', '/reference'])
            for key, (_, path, expected, data) in refs.items():
                check_blob(data, expected)
                env[key] = '/reference/' + path
                mount(env[key], data)
            args.extend(['--remount-ro', '/reference'])
        for key, value in env.items():
            args.extend(['--setenv', key, value])
        args.extend(['--chdir', '/workspace', str(bun), '--no-env-file', runner])
        try:
            proc = subprocess.run(args, pass_fds=fds, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=2700)
            output.write(proc.stdout)
            return proc.returncode
        except subprocess.TimeoutExpired as exc:
            output.write(exc.stdout or b'')
            return 124


def clean(value):
    if isinstance(value, list):
        for entry in value:
            clean(entry)
    if isinstance(value, dict):
        for key, entry in value.items():
            if key in ('errors', 'pageErrors', 'violations', 'preexistingQuietDivergences',
                       'divergences', 'blocked', 'unexpected'):
                require(entry == [], f'{key}: {entry}')
            if key in ('cellParity', 'quietCompliant', 'parityConfirmed'):
                require(entry is True, key)
            if key in ('skips', 'skipped'):
                require(entry == 0, key)
            clean(entry)


def control_grid(name):
    rows = {}
    for width, theme in GRID:
        detailed = (width, theme) == (390, 'light')
        if name == 'analytics-calendar':
            phases = {'witness-calendar': 2, 'analytics-disclosure': 6}
        elif name == 'goals-widgets':
            phases = {'core': 5}
            if detailed or (width, theme) == (1440, 'dark'):
                phases.update({'goals-writes': 6, 'budget-writes': 6, 'deletes': 3})
        elif name in ('finance-dialog-shell', 'investments-editor') and not detailed:
            phases = {'': 5}
        else:
            phases = {'': CASES[name]}
        for phase, count in phases.items():
            rows[width, theme, phase] = count
    return rows


def validate_control(name, text, ref):
    lines = text.strip().splitlines()
    if name == 'accounts-cards':
        require(len(lines) == 1 and lines[0].startswith('30 cenários passaram:'), 'controle sem 30 casos')
        return {'scenarios': 30, 'grid': [], 'paired': False}
    require(len(lines) >= 9, 'controle incompleto')
    header, *rows = [json.loads(line) for line in lines[:-2]]
    clean(header)
    session = header.get('session')
    require(session and lines[-1] == f'Sessão exclusiva encerrada: {session}', 'sessão não encerrada')
    require(header.get('baseRef', header.get('baselineRef')) == ref, 'origem incorreta')
    grid = []
    expected = control_grid(name)
    total = 0
    for row in rows:
        # As violações da versão anterior são parte do contraste histórico.
        clean({k: v for k, v in row.items() if k != 'baseline'})
        if name == 'search-parity' and row == {'totalScenarios': 102}:
            continue
        key = (row.get('width'), row.get('theme'), row.get('phase', ''))
        require(key in expected and row.get('session', session) == session, f'célula inválida: {key}')
        count = expected.pop(key)
        if name in ('account-transaction-focus', 'consortiums-editor', 'keyed-deletion-focus', 'investments-editor'):
            for side in ('baseline', 'candidate'):
                result = row.get(side, {})
                cases = list(result) if name == 'investments-editor' else [r['name'] for r in result.get('results', [])]
                require(len(cases) == len(set(cases)) == count, f'{key}/{side}: casos incompletos')
        else:
            require(row.get('scenarios') == count, f'{key}: contagem inválida')
        if name in ('primary-operations', 'search-parity'):
            require(row.get('cellParity') is True, 'paridade ausente')
        grid.append({'width': key[0], 'theme': key[1], 'phase': key[2], 'scenarios': count})
        total += count
    require(not expected and re.fullmatch(fr'{total} cenários (?:pareados|verificados|executados nas 6 células '
                                          r'\(360/390/1440 × light/dark\))(?:; 0 skips(?:; 0 divergências Quiet abertas)?'
                                          r'|, sem casos pulados)\.', lines[-2]), 'resumo histórico incompleto')
    return {'session': session, 'scenarios': total, 'grid': grid, 'paired': bool(ref)}


def validate_candidate(name, report, source):
    require(isinstance(report, dict) and report.get('runner') == name and report.get('side') == 'candidate'
            and report.get('source') == source, 'origem do relatório inválida')
    require(report.get('closed') is True and report.get('session'), 'sessão não encerrada')
    clean(report)
    cases = report.get('cases')
    require(isinstance(cases, list) and all(isinstance(s, str) and s.strip() for s in cases)
            and len(set(cases)) == len(cases) >= CASES[name], 'cenários insuficientes ou repetidos')
    expected = {(locale, width, theme) for locale in LANG for width, theme in GRID}
    backgrounds, signatures = {}, {}
    require(isinstance(report.get('cells'), list), 'faltam células')
    for cell in report['cells']:
        require(isinstance(cell, dict) and set(cell) == CELL_KEYS, 'estrutura de célula inválida')
        key = locale, width, theme = (cell.get('locale'), cell.get('width'), cell.get('theme'))
        require(key in expected, f'célula repetida ou alheia: {key}')
        require(cell['origin'] == 'https://finance-qa.invalid', f'{key}: origem divergente')
        expected.remove(key)
        require(cell['lang'] == LANG[locale] and type(cell['skips']) is int, f'{key}: evidência incompleta')
        require(type(cell.get('scrollWidth')) is int and 0 < cell['scrollWidth'] <= width, f'{key}: overflow')
        bg = cell.get('background')
        require(bg and bg not in ('transparent', 'rgba(0, 0, 0, 0)') and bg != backgrounds.get((locale, width)),
                f'{key}: tema não comprovado')
        backgrounds[locale, width] = bg
        control = cell.get('control', {})
        require(control.get('role') and control.get('name'), f'{key}: controle ausente')
        focus = cell['focus']
        require(isinstance(focus, dict) and set(focus) == {'tag', 'connected', 'focused'}
                and isinstance(focus['tag'], str) and re.fullmatch(r'[a-z][a-z0-9-]*', focus['tag'])
                and focus['tag'] not in ('body', 'html')
                and focus['connected'] is True and focus['focused'] is True, f'{key}: foco inválido')
        require(re.fullmatch(BRL[locale], cell['brl']), f'{key}: BRL ausente ou mal localizado')
        observed = cell.get('scenarios', [])
        require(sorted(s['name'] for s in observed) == sorted(cases), f'{key}: cenários divergentes')
        for scenario in observed:
            facts = scenario.get('facts')
            require(isinstance(facts, dict) and facts, f'{key}: assinatura vazia')
            signature = json.dumps(facts, sort_keys=True, allow_nan=False)
            previous = signatures.setdefault((width, theme, scenario['name']), signature)
            require(signature == previous, f"{key}/{scenario['name']}: paridade divergente")
    require(not expected, f'células ausentes: {expected}')


def parse_candidate(name, text, source):
    rows = [json.loads(line) for line in text.splitlines()]
    require(rows, 'sem relatório')
    clean(rows)
    report = rows[-1]
    validate_candidate(name, report, source)
    require(len(rows) == 2 * len(report['cells']) + 2, 'sequência de observações incompleta')
    session = report['session']
    require(rows[-2] == {'session': session, 'closed': True}, 'encerramento ausente')
    for i, cell in enumerate(report['cells']):
        start, end = rows[2*i:2*i+2]
        require(start.get('session') == session and all(start.get('start', {}).get(k) == cell[k]
                for k in ('locale', 'width', 'theme', 'lang')), 'origem da célula divergente')
        require(end == {'session': session, 'cell': cell}, 'leitura individual divergente')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('side', choices=['control', 'candidate'], help='control: 14 históricos PT; candidate: 15 × 18 células')
    parser.add_argument('--runner', action='append', choices=CASES, help='nome exato, repetível; padrão: todos do lado')
    parser.add_argument('--out', required=True, type=Path, help='diretório inédito dentro de .tmp/ para logs e JSON')
    args = parser.parse_args()
    control = args.side == 'control'
    names = args.runner or [name for name in CASES if not control or name != 'i18n']
    require(len(set(names)) == len(names) and not (control and 'i18n' in names), 'seleção inválida')
    dest = args.out.absolute()
    require(dest.resolve() == dest and dest.is_relative_to(ROOT / '.tmp'), 'destino fora de .tmp')
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    files = product(args.side)
    index = {p: digest(data) for p, data in files.items()}
    (dest / 'inputs.json').write_text(json.dumps(index, sort_keys=True, indent=2))
    results = {}
    for name in names:
        path = runner_path(name)
        data = git('cat-file', 'blob', f'{BASE}:{path}') if control else current(path)
        refs = references(name, data) if control else {}
        record = results[name] = {'side': args.side, 'source': digest(data), 'base': BASE if control else None,
                                  'references': {key: value[:3] for key, value in refs.items()}}
        print(args.side, name, record['source'], flush=True)
        log = dest / (name + '.log')
        with log.open('xb') as out:
            record['exit'] = sandbox(name, {**files, path: data}, refs, out)
        try:
            require(record['exit'] == 0, f"status {record['exit']}")
            text = log.read_text()
            if control:
                record['report'] = validate_control(name, text, next(iter(refs.values()))[0] if refs else None)
            else:
                check_blob(current(path), record['source'])
                record['report'] = parse_candidate(name, text, record['source'])
            print(name, 'OK', flush=True)
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            record['error'] = str(exc)
            print(name, 'FALHA', exc, flush=True)
        (dest / (name + '.json')).write_text(json.dumps(record, ensure_ascii=False, indent=2))
    if not control:
        require(product(args.side) == files, 'deriva do produto durante a execução')
    return int(any('error' in record for record in results.values()))


if __name__ == '__main__':
    sys.exit(main())
