## MODIFIED Requirements

### Requirement: OpenSpec Governance Default and Active Documentation Reconciliation
`openspec/config.yaml` SHALL configure `schema: superpowers-bridge`, and active documentation (`download/README.md`, `docs/reference/design-system.contract.md`, `docs/reference/frontend-componentization-coverage.md`, and `AGENTS.md`) SHALL resolve archived links, separate measured and historical AST warnings, remove banned `framer-motion` import guidance, and document the active `main-ci-protection` branch ruleset while keeping `db/custom.db` and `docs/operacao-empacotamento.md` untouched.

#### Scenario: Broken archive links and AST warning counts are reconciled
- **WHEN** checking links and counts in `download/README.md`, `docs/reference/design-system.contract.md`, and `docs/reference/frontend-componentization-coverage.md`
- **THEN** all 3 links resolve to `openspec/changes/archive/2026-11-23-recriar-interface-quiet-financial-os/...` and the AST section identifies `34 avisos` (including `balance-projection.tsx` at 503 lines) as the Task 0023 snapshot and `25 avisos` as the measurement for issue #11; neither count is a limit or changes the blocking gate criteria

#### Scenario: AGENTS.md reflects Quiet conventions and post-CI GitHub governance
- **WHEN** an agent reads `AGENTS.md` and `openspec/config.yaml`
- **THEN** `openspec/config.yaml` declares `schema: superpowers-bridge`, `AGENTS.md` omits `framer-motion` and references to `agent-ctx/`, `worklog.md`, `docs/helm`, `docs/prompts`, and `docs/research`, documents that the `main-ci-protection` ruleset on `main` is already active, and `docs/operacao-empacotamento.md` remains unmodified
