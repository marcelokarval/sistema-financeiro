## MODIFIED Requirements

### Requirement: Conformidade com o gate AST e limite de linhas
A internacionalização MUST manter vazio o baseline vigente em `.zscripts/frontend-architecture-baseline.json`, utilizar `cn()` nas composições condicionais e extrair mapas estáticos de enums para catálogos auxiliares evitando ultrapassar 500 linhas nos arquivos atualmente dentro do limite.

#### Scenario: Execução do gate AST após internacionalização
- **WHEN** `bun --no-env-file run arch:check` avalia os arquivos em `src/components/shared/` e `src/components/finance/`
- **THEN** o gate retorna código 0 com `0` erros, sem ocorrências de `raw-conditional-class-name`, sem entradas no baseline e sem novos avisos `large-tsx-file`

### Requirement: Formatação decimal localizada de taxas e percentuais
Todas as exibições de taxas de juros, rendimento, variação e participação percentual decimal em `src/components/finance/` MUST utilizar `Intl.NumberFormat` no `locale` ativo via helpers de `src/lib/helpers.ts`, respeitando vírgula em `pt`/`es` e ponto em `en`.

#### Scenario: Taxas e percentuais decimais alternam separador conforme o locale
- **WHEN** planos com taxa de juros (`1.5`), caixinhas com rendimento (`12.5`), projeções, relatórios ou estatísticas exibem percentuais decimais em `pt`, `es` e `en`
- **THEN** os números renderizam com vírgula em `pt` e `es` (`1,5%`, `12,5% a.a.`) e com ponto em `en` (`1.5%`, `12.5% p.a.`); o gate AST permanece sem ocorrências de `raw-conditional-class-name` e com baseline vazio
