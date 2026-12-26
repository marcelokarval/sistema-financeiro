## MODIFIED Requirements

### Requirement: Conformidade com o gate AST e limite de linhas
A internacionalização MUST manter vazio o baseline vigente em `.zscripts/frontend-architecture-baseline.json`, utilizar `cn()` nas composições condicionais e extrair mapas estáticos de enums para catálogos auxiliares evitando ultrapassar 500 linhas nos arquivos atualmente dentro do limite.
Rule: BR-SIZE
Decision: approved
A Lead confirmou a aplicação do limite vigente pela contagem do scanner, não por `wc` nem só pelo código de saída.

#### Scenario: Execução do gate AST após internacionalização
Scenario ID: AC-SIZE
- **WHEN** `bun --no-env-file run arch:check` avalia os arquivos em `src/components/shared/` e `src/components/finance/`
- **THEN** o gate retorna código 0 com `0` erros, sem ocorrências de `raw-conditional-class-name`, sem entradas no baseline e sem novos avisos `large-tsx-file`
- **AND** busca global, gerador de recibos e recorrências estão presentes e são avaliados; eles e suas extrações têm no máximo 500 linhas pelo scanner, sem exigir que arquivos legados continuem grandes.

#### Scenario: Sucesso do comando com aviso novo
Scenario ID: AC-EXCESS
- **WHEN** o scanner registra 501 linhas num caminho novo ou antes dentro do limite, mesmo com saída zero
- **THEN** a prova de conformidade recusa a regressão; 500 é permitido. Omissão de um alvo também invalida a prova.

### Requirement: Cobertura de testes unitários e validação Playwright multi-idioma
As 14 suítes unitárias de `src/components/finance/`, os 14 runners `.qa.mjs` e o novo runner `src/components/finance/quiet-i18n.qa.mjs` MUST validar componentes internacionalizados em `pt`, `es` e `en` nas seis células (`360/390/1440 × light/dark`) com zero overflow horizontal.
Rule: BR-COVERAGE
Decision: approved
A Lead exige execução observada por runner, por idioma e por célula no candidato e controle histórico separado. A jornada de produto é complementar.

#### Scenario: Verificação completa unitária, build e Playwright multi-idioma
Scenario ID: AC-MATRIX
- **WHEN** são executados `bun --no-env-file run check`, `bun --no-env-file run build`, os 14 runners `.qa.mjs` e `quiet-i18n.qa.mjs`
- **THEN** todos concluem com sucesso validando traduções, moeda `BRL`, acessibilidade e ausência de rolagem horizontal em `pt`, `es` e `en`
- **AND** cada um dos 15 relata as 18 células observadas, identidades de cenários, foco, erros e testemunhas reais de tema e largura, sem saltos, mantendo todos os casos e comparações aplicáveis.

#### Scenario: Relatório incompleto ou divergente
Scenario ID: AC-INCOMPLETE
- **WHEN** uma célula falta, se repete, tem salto, erro, origem inválida ou divergência aberta, inclusive em `preexistingQuietDivergences`
- **THEN** o supervisor recusa a execução mesmo com status zero; não contar a referência PT como execução atual.

#### Scenario: Privacidade após montagem completa
Scenario ID: AC-CHARTS
- **WHEN** os dez gráficos da fixture estabilizam e a pessoa oculta e revela valores, inclusive fechando e reabrindo os detalhes
- **THEN** comparar identidades e conteúdo acessível em 10 → 0 → 10 sem vazamento em texto, atributos, árvore acessível ou medição. Uma restauração parcial é erro.

#### Scenario: Falha de escrita no candidato
Scenario ID: AC-WRITE
- **WHEN** há recusa 422, perda de transporte, 503, 202 ou confirmação seguida de GET frustrado
- **THEN** distinguir correção do rascunho na recusa de conferência explícita nos resultados incertos e de releitura apenas por GET na confirmação; comprovar contagem, payload, foco e ausência de reenvio indevido.

#### Scenario: Seleção, exclusão e retorno
Scenario ID: AC-IDENTITY
- **WHEN** busca, vínculos, retorno de diálogo ou exclusão disputam a navegação com leituras tardias
- **THEN** validar identidade do registro, origem conectada e foco em cada fluxo preservado; nenhum clique forçado, substituição por primeiro resultado ou referência histórica tratada como candidato.
