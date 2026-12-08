# Implementation plan

Bridge task contract: 1

**Goal:** Fixar a issue #11 sem alterar a interface efetiva ou a lógica financeira.

**Skill mapping and observed invocation:** `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`, `openspec-apply-change` e `requesting-code-review` no DSH, em execução inline com revisão coordenada por Atlas.

## Task 1.1: Padronizar e reconciliar

- Depends on: none
- Owner/resolver: Engenharia de Produto; Atlas para conflito de escopo e revisão.
- Inputs: base Git, design e deltas da mudança, scanner oficial, AGENTS e contrato Quiet Financial OS.
- Produces: cinco módulos sem as seis ocorrências, regressão estrutural e renderizada, baseline vazio e fontes vigentes atualizadas.
- Write paths: `.zscripts/frontend-architecture-baseline.json`, `docs/reference/frontend-architecture-gate.md`, `docs/reference/frontend-componentization-coverage.md`, `src/components/finance/balance-projection.tsx`, `src/components/finance/dashboard-view.tsx`, `src/components/finance/installments-view.tsx`, `src/components/finance/investments-view.tsx`, `src/components/finance/networth-evolution.tsx`, `src/components/finance/conditional-classes.test.tsx`, `openspec/specs/arquitetura-componentes-frontend/spec.md`, `openspec/specs/internacionalizacao-frontend/spec.md`, `openspec/specs/automacao-ci-e-governanca/spec.md`; artefatos somente desta mudança.
- Exclusions: detector, referência de calibração, arquivos históricos, 57 não rastreados, fórmulas, dados e APIs.
- Resource: checkout existente da branch da issue #11, sem subdelegação ou workspace paralelo.
- Acceptance: `bun --no-env-file test ./src/components/finance/conditional-classes.test.tsx` acusa seis no RED, com comportamento renderizado verde; depois todos passam. Gate: zero ocorrências, zero erros, baseline vazio. Validar specs, `bun --no-env-file run check`, diff seletivo e submeter SHA à revisão independente.
- Stop: mudança de classes efetivas, regressão de gate ou conflito material. Resume: reconciliar branch, artefatos e `instructions apply`, resolver causa e repetir testes afetados.
- RED: `bun --no-env-file test ./src/components/finance/conditional-classes.test.tsx`, exit 1 antes da correção: 1 falha esperada (seis ocorrências reais, zero esperado), 6 casos de paridade passaram.
- GREEN: mesmo comando, exit 0; 7 passaram. `bun --no-env-file run check`, exit 0: typecheck, lint, gate (79 arquivos, 0 ocorrências, 25 avisos, 0 erros), suíte unitária (661 passaram, 41 opt-in), 72 testes de scripts. OpenSpec strict: mudança e 11 specs válidas.
- Review: no head anterior `f247377021460f28c79d265857466afacb90b2c8`, o revisor reproduziu a paridade e o gate, mas apontou contradições documentais. Esta rodada reconcilia o cenário de percentuais localizados, o requisito de governança e o inventário histórico, sem alterar lógica nem detector. Revalidar localmente e solicitar nova revisão vinculada ao novo SHA/digest. Os relatórios excluídos do digest serão preenchidos no checkout com HEAD fixo, não em commit sobre o candidato; a retrospectiva só segue após `verify`.

## Continuidade

Issue #11, ticket tt4uhxrtg, branch fix/11-padronizar-classes-condicionais no checkout existente. Task 1.1 implementada e validada localmente; o SHA publicado e o fingerprint do guard identificam o candidato para a revisão coordenada por Atlas. Sem PASS do bridge, archive ou merge antes dos gates aplicáveis. SQLite opt-in e build são cobertos pela CI remota; a prova local é de marcação renderizada, não uma inspeção em navegador.
