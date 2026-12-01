## MODIFIED Requirements

### Requirement: Conformidade com o gate AST e limite de linhas
A internacionalização MUST manter vazio o baseline vigente em `.zscripts/frontend-architecture-baseline.json`, utilizar `cn()` nas composições condicionais e extrair mapas estáticos de enums para catálogos auxiliares evitando ultrapassar 500 linhas nos arquivos atualmente dentro do limite.

#### Scenario: Execução do gate AST após internacionalização
- **WHEN** `bun --no-env-file run arch:check` avalia os arquivos em `src/components/shared/` e `src/components/finance/`
- **THEN** o gate retorna código 0 com `0` erros, sem ocorrências de `raw-conditional-class-name`, sem entradas no baseline e sem novos avisos `large-tsx-file`
