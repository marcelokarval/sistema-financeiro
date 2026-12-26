/// <reference types="bun-types" />

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { isProductionTsx, scanFrontend } from '../../../.zscripts/check-frontend-architecture';

const root = resolve(import.meta.dir, '../../..');
const finance = 'src/components/finance/';
const targets = [
  'global-search.tsx', 'global-search-sources.ts',
  'receipt-generator.tsx', 'receipt-fields.ts',
  'recurring-transactions.tsx', 'recurring-panel.tsx',
].map(name => finance + name);

// Dos cinco excessos em 938d867, só estes ainda existiam na R15. Podem desaparecer.
const legacy = new Set(['accounts-view.tsx', 'investments-view.tsx', 'savings-view.tsx'].map(name => finance + name));

function inspect(path: string, text: string) {
  if (path.endsWith('.ts')) {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const lines = source.getLineStarts().length;
    return lines > 500 ? `${lines} linhas` : null;
  }
  const { files, warnings } = scanFrontend([[path, text]]);
  if (files !== 1) throw new Error(`Arquivo não avaliado: ${path}`);
  return warnings.find(warning => warning.rule === 'large-tsx-file')?.detail ?? null;
}

const evaluated = new Map<string, string | null>();
for (const path of new Bun.Glob('src/**/*.{ts,tsx}').scanSync({ cwd: root, dot: true })) {
  if (isProductionTsx(path) || targets.includes(path)) {
    evaluated.set(path, inspect(path, readFileSync(resolve(root, path), 'utf8')));
  }
}

for (const path of targets) {
  test(`${path} está presente e tem até 500 linhas AST`, () => {
    expect(evaluated.has(path)).toBe(true);
    expect(evaluated.get(path)).toBeNull();
  });
}

test('nenhum novo aviso large-tsx-file no frontend de produção', () => {
  const excess = [...evaluated].filter(([path, warning]) => warning && !legacy.has(path));
  expect(excess).toEqual([]);
});

for (const ext of ['tsx', 'ts']) {
  test(`.${ext}: aceita 500 e recusa 501 contando a linha vazia final`, () => {
    const path = `${finance}novo-modulo.${ext}`;
    const atLimit = '// linha\n'.repeat(499) + 'export {};';
    expect(inspect(path, atLimit)).toBeNull();
    expect(inspect(path, atLimit + '\n')).toBe('501 linhas');
  });
}

test('a ausência de avaliação pelo scanner não equivale a estar dentro do teto', () => {
  expect(() => inspect(`${finance}omitido.test.tsx`, 'export {};')).toThrow('Arquivo não avaliado');
});
